// A troca dos dois lados (o C122; o plano em foundry-sistema/trocas-plano/PLANO.md, seções 3.2, 5 e 7): o estado, o
// socket e a execução. A janela fica em trocas/janela.mjs.
//
// O estado vive numa configuração do mundo (`trocas`), que só o mestre ativo escreve; o onChange redesenha as janelas
// em todos os clientes. O jogador pede pelo socket, e o mestre confere quem pediu pelo remetente (o C56): cada um só
// mexe no lado do personagem de que é dono. A versão sobe a cada mudança de oferta e solta as duas travas; travar e
// fechar valem só para a versão de agora (as regras puras do C119). Com os dois fechados, o mestre executa pelo executor
// do C120, uma vez, na fila das trocas. Sem o mestre, a troca espera (a decisão 6). O convite vale 60 s; a troca, até um
// dos dois sair do mundo (a decisão 7). Em combate, não começa nem executa (a decisão 4). O outro vê só a oferta (a
// decisão 8): o mestre guarda na troca o que se mostra de cada item (o nome, a imagem e o detalhe).
//
// O Balcão (o C123): a configuração guarda também o registro das trocas feitas (as últimas 200). A troca que passa do
// limite, leva cyberware ou um item de trama, ou qualquer uma com a chave "Só com o mestre", fecha e espera na fila
// (pronta, com os itens presos) até o mestre aprovar ou recusar (reabre com o motivo). "Travadas" não deixa propor nem
// fechar. O "Estornar" do registro desfaz a troca feita, uma vez.
//
// A banca do NPC (o C124): o negócio com a banca é uma troca já pronta (o lado a é quem compra, o b é o contêiner da
// banca), que o mestre monta pela conta de agora (trocas/regras-banca.mjs). A banca "com o mestre" e o item de trama
// esperam na fila; o balcão aberto fecha sozinho. Recusado, desistido ou desfeito, o negócio termina (não reabre: a cesta
// fica na janela de quem negocia). O estoque infinito dá sem perder.
//
// A pechincha e a contraproposta (o C125): o Fixer rola a pechincha (a mensagem do teste vai junto, e o mestre a confere:
// de quem, de qual personagem, usada uma vez só) e o negócio vai para a fila, sempre. O mestre rola o vendedor e
// contrapropõe um preço (ou aprova pela tabela, ou recusa); quem negocia aceita (o negócio fecha pelo preço novo) ou
// desiste. A contraproposta sai da fila e espera o jogador.
//
// A troca da wiki (o C126): os dois combinaram na página da wiki, com a mesa fechada, e a troca chegou pronta (a fila do
// trocas/wiki-trocas.mjs). O mestre ativo a faz como as outras (o Balcão, o executor, o recibo e o registro), pelo mesmo
// id da wiki. Sem ninguém conectado de nenhum lado: ela não espera os donos. A conferência que falha ou o mestre que
// recusa termina a troca (não reabre: quem combinou mexe de novo na wiki).
import { SISTEMA } from '../config.mjs';
import { CANAL, esc, souOMestreAtivo } from '../combate/apoio.mjs';
import { EMPILHAVEIS } from '../compartilhado/regras-grade.mjs';
import * as R from '../compartilhado/regras-troca.mjs';
import * as B from './regras-balcao.mjs';
import * as N from './regras-banca.mjs';
import { atorPuro, estaEmCombate, executarTroca } from './executar.mjs';

const TIPO = 'troca';
export const CONFIGURACAO = 'trocas';
export const CHAVE = 'modoDasTrocas';
export const ESPERA_DO_CONVITE = 60000;
const ESPERA_DA_RESPOSTA = 10000;
const FINAIS_GUARDADAS = 20;
export const SEM_MESTRE = 'Nenhum mestre conectado: a troca espera o mestre (o Foundry não deixa mexer na ficha do outro).';

// ---------------- O estado ----------------
export const todasAsTrocas = () => foundry.utils.deepClone(game.settings.get(SISTEMA, CONFIGURACAO)?.trocas ?? []);
export const trocaPorId = id => todasAsTrocas().find(troca => troca.id === id) ?? null;
export const ativa = troca => troca && !R.FINAIS.includes(troca.estado);

// As trocas de um ator (as que não terminaram).
export const trocasDoAtor = atorId => todasAsTrocas().filter(troca => ativa(troca) && R.ladoDoAtor(troca, atorId));

// Os itens presos agora (os dois travaram, pronta ou executando): "ator.item".
export const itensPresosAgora = () => R.itensPresos(todasAsTrocas());

// O registro das trocas feitas (a mais nova no fim) e a chave do Balcão.
export const registroDasTrocas = () => foundry.utils.deepClone(game.settings.get(SISTEMA, CONFIGURACAO)?.registro ?? []);
export const modoDasTrocas = () => (Object.hasOwn(B.MODOS, game.settings.get(SISTEMA, CHAVE)) ? game.settings.get(SISTEMA, CHAVE) : B.MODO_PADRAO);
// As que esperam o mestre na fila do Balcão.
export const naFila = () => todasAsTrocas().filter(troca => troca.estado === 'pronta' && troca.balcao && !troca.loja?.contra);

// Guarda só as ativas e as últimas finais (a janela mostra o fim; o que foi feito fica no registro).
function podar(trocas) {
  const finais = trocas.filter(troca => !ativa(troca)).sort((x, y) => (y.atualizada ?? 0) - (x.atualizada ?? 0)).slice(0, FINAIS_GUARDADAS);
  return [...trocas.filter(ativa), ...finais];
}

// Grava as trocas e o registro (o que não vier fica como está).
function gravar({ trocas = null, registro = null }) {
  if (!trocas && !registro) return null;
  return game.settings.set(SISTEMA, CONFIGURACAO, { trocas: podar(trocas ?? todasAsTrocas()), registro: B.podarRegistro(registro ?? registroDasTrocas()) });
}

// No mestre: as mudanças, uma depois da outra (a fila das trocas). A tarefa recebe a lista e o registro e devolve
// { trocas, registro, resposta }.
let filaDoMestre = Promise.resolve();
function naFilaDasTrocas(tarefa) {
  const atual = filaDoMestre.then(async () => {
    const { trocas = null, registro = null, resposta } = await tarefa(todasAsTrocas(), registroDasTrocas());
    await gravar({ trocas, registro });
    return resposta;
  });
  filaDoMestre = atual.then(() => {}, () => {});
  return atual;
}
const trocar = (trocas, nova) => trocas.map(troca => (troca.id === nova.id ? nova : troca));
const carimbar = troca => ({ ...troca, atualizada: Date.now() });

// ---------------- O que se mostra de cada item ----------------
function vitrineDoItem(item, itens) {
  const s = item.system ?? {};
  const partes = [];
  if (s.pente?.max) partes.push(`pente ${s.pente.value}/${s.pente.max}`);
  const instalados = R.arvoreDoItem(item, itens).slice(1).map(parte => parte.name);
  if (instalados.length) partes.push(`com ${instalados.join(', ')}`);
  return { nome: item.name, img: item.img ?? '', tipo: item.type, empilha: EMPILHAVEIS.includes(item.type), detalhe: partes.join('; ') };
}

// ---------------- As ações (no mestre ativo) ----------------
const donoDe = (usuario, atorId) => Boolean(usuario && game.actors.get(atorId)?.testUserPermission(usuario, 'OWNER'));
const ladoDoUsuario = (troca, usuario) => R.LADOS.find(lado => donoDe(usuario, troca.lados[lado].ator)) ?? null;
const temDonoConectado = ator => game.users.some(usuario => usuario.active && !usuario.isGM && ator?.testUserPermission(usuario, 'OWNER'));
const recusar = motivo => ({ resposta: { ok: false, motivo } });
// A banca como a regra pura a lê: o ator puro, com as permissões e a compra.
const bancaPura = banca => ({ ...atorPuro(banca), permissoes: banca.system.permissoes, compra: banca.system.compra });
const nomeDoTipo = tipo => game.i18n.localize(`TYPES.Item.${tipo}`).toLowerCase();
const pedidos = lista => (Array.isArray(lista) ? lista.slice(0, 50).map(o => ({ id: String(o?.id ?? ''), quantidade: Number(o?.quantidade) })) : []);
// O negócio da banca e a troca da wiki terminam (a recusa, a desistência, a execução desfeita); a troca entre jogadores
// reabre. A execução desfeita (nada mudou) volta a pronta antes: o cancelar não termina a que está sendo feita.
const voltar = (troca, motivo) => {
  const antes = troca.estado === 'executando' ? { ...troca, estado: 'pronta' } : troca;
  const fim = troca.loja || troca.origem === 'wiki' ? R.cancelar(antes, motivo).troca : R.reabrir(antes, motivo).troca;
  delete fim.balcao;
  return fim;
};

const ACOES = {
  // Propor: de um personagem seu para o de um colega conectado (não seu). Abre como convite, por 60 s.
  async propor(trocas, { a, b }, usuario) {
    const atorA = game.actors.get(String(a ?? '')), atorB = game.actors.get(String(b ?? ''));
    if (!atorA || atorA.type !== 'personagem' || !donoDe(usuario, atorA.id)) return recusar('Proponha a troca do seu personagem.');
    if (!atorB || atorB.type !== 'personagem' || atorB.id === atorA.id || donoDe(usuario, atorB.id)) return recusar('Escolha o personagem de um colega.');
    if (!temDonoConectado(atorB)) return recusar(`Ninguém conectado joga com ${atorB.name}: a troca precisa dos dois.`);
    if (modoDasTrocas() === 'travadas') return recusar(B.TRAVADAS);
    if (estaEmCombate(atorA) || estaEmCombate(atorB)) return recusar(R.MOTIVO_DO_COMBATE);
    const aberta = trocas.find(troca => ativa(troca) && R.ladoDoAtor(troca, atorA.id) && R.ladoDoAtor(troca, atorB.id));
    if (aberta) return { resposta: { ok: true, motivo: '', id: aberta.id } };
    const agora = Date.now();
    const troca = { ...R.novaTroca({ id: foundry.utils.randomID(), a: { id: atorA.id, nome: atorA.name }, b: { id: atorB.id, nome: atorB.name }, criador: usuario.id, agora }), convite: true };
    for (const lado of R.LADOS) troca.lados[lado].vitrine = {};
    setTimeout(() => expirarConvite(troca.id), ESPERA_DO_CONVITE);
    return { trocas: [...trocas, troca], resposta: { ok: true, motivo: '', id: troca.id } };
  },
  async aceitar(trocas, { id }, usuario) {
    const troca = trocas.find(t => t.id === id);
    if (!ativa(troca) || !troca.convite) return recusar('Este convite não vale mais.');
    if (ladoDoUsuario(troca, usuario) !== 'b') return recusar('Só quem foi convidado aceita.');
    return { trocas: trocar(trocas, carimbar({ ...troca, convite: false })), resposta: { ok: true, motivo: '' } };
  },
  // Recusar o convite ou sair da troca: qualquer um dos dois (e o mestre).
  async sair(trocas, { id }, usuario) {
    const troca = trocas.find(t => t.id === id);
    if (!ativa(troca)) return recusar('A troca já terminou.');
    const lado = ladoDoUsuario(troca, usuario);
    if (!lado && !usuario?.isGM) return recusar('Você não está nesta troca.');
    const quem = lado ? troca.lados[lado].nome : 'O mestre';
    const texto = troca.loja ? `${quem} desistiu do negócio.` : troca.convite && lado === 'b' ? `${quem} recusou o convite.` : `${quem} saiu da troca.`;
    const { troca: cancelada, motivo } = R.cancelar(troca, texto);
    if (motivo) return recusar(motivo);
    return { trocas: trocar(trocas, carimbar(cancelada)), resposta: { ok: true, motivo: '' } };
  },
  // A oferta do seu lado (os itens pelo id e a quantidade, e os eb). O mestre põe o nome, a assinatura e o que se mostra,
  // e confere antes (a recusa volta com o motivo, e nada muda).
  async oferta(trocas, { id, oferta }, usuario) {
    const troca = trocas.find(t => t.id === id);
    if (!ativa(troca) || troca.estado !== 'aberta') return recusar('A troca não está aberta.');
    if (troca.convite) return recusar('Espere o convite ser aceito.');
    const lado = ladoDoUsuario(troca, usuario);
    if (!lado) return recusar('Você não está nesta troca.');
    const ator = game.actors.get(troca.lados[lado].ator);
    const puro = atorPuro(ator);
    const itens = (Array.isArray(oferta?.itens) ? oferta.itens : []).slice(0, 50).map(o => {
      const item = puro.itens.find(i => i.id === String(o?.id ?? ''));
      return { id: String(o?.id ?? ''), quantidade: Number(o?.quantidade), ...(item ? { nome: item.name, assinatura: R.assinaturaDoItem(item, puro.itens) } : {}) };
    });
    const limpa = { itens, eb: Number(oferta?.eb ?? 0) };
    const motivos = R.conferirOferta(puro, limpa, { emCombate: estaEmCombate(ator) });
    if (motivos.length) return recusar(motivos.join(' '));
    const { troca: nova, motivo } = R.mudarOferta(troca, lado, limpa);
    if (motivo) return recusar(motivo);
    nova.lados[lado].vitrine = Object.fromEntries(itens.map(o => [o.id, vitrineDoItem(puro.itens.find(i => i.id === o.id), puro.itens)]));
    nova.motivo = '';
    return { trocas: trocar(trocas, carimbar(nova)), resposta: { ok: true, motivo: '' } };
  },
  // Travar a oferta da versão que a pessoa viu (o mestre confere de novo os dois lados antes).
  async travar(trocas, { id, versao }, usuario) {
    const troca = trocas.find(t => t.id === id);
    const lado = troca && ladoDoUsuario(troca, usuario);
    if (!lado) return recusar('Você não está nesta troca.');
    if (troca.convite) return recusar('Espere o convite ser aceito.');
    const a = game.actors.get(troca.lados.a.ator), b = game.actors.get(troca.lados.b.ator);
    const motivos = R.conferirTroca(troca, { a: atorPuro(a), b: atorPuro(b) }, { emCombate: estaEmCombate(a) || estaEmCombate(b) });
    if (motivos.length) return recusar(motivos.join(' '));
    const { troca: nova, motivo } = R.travar(troca, lado, Number(versao));
    if (motivo) return recusar(motivo);
    return { trocas: trocar(trocas, carimbar(nova)), resposta: { ok: true, motivo: '' } };
  },
  async destravar(trocas, { id }, usuario) {
    const troca = trocas.find(t => t.id === id);
    const lado = troca && ladoDoUsuario(troca, usuario);
    if (!lado) return recusar('Você não está nesta troca.');
    const { troca: nova, motivo } = R.destravar(troca, lado);
    if (motivo) return recusar(motivo);
    return { trocas: trocar(trocas, carimbar(nova)), resposta: { ok: true, motivo: '' } };
  },
  // Fechar negócio na versão que a pessoa viu; com os dois fechados, o mestre executa, uma vez. A que pede o mestre (o
  // limite, o cyberware, o item de trama ou a chave "Só com o mestre") fica na fila do Balcão, pronta, com o motivo.
  async fechar(trocas, { id, versao }, usuario, registro) {
    const troca = trocas.find(t => t.id === id);
    const lado = troca && ladoDoUsuario(troca, usuario);
    if (!lado) return recusar('Você não está nesta troca.');
    if (modoDasTrocas() === 'travadas') return recusar(B.TRAVADAS);
    const { troca: nova, motivo } = R.fechar(troca, lado, Number(versao));
    if (motivo) return recusar(motivo);
    if (nova.estado !== 'pronta') return { trocas: trocar(trocas, carimbar(nova)), resposta: { ok: true, motivo: '' } };
    const atores = { a: atorPuro(game.actors.get(nova.lados.a.ator)), b: atorPuro(game.actors.get(nova.lados.b.ator)) };
    const motivos = B.motivosDoBalcao(nova, atores, { modo: modoDasTrocas(), sistema: SISTEMA });
    if (motivos.length) {
      const naFilaDoMestre = carimbar({ ...nova, balcao: { motivos, pedida: Date.now() } });
      return { trocas: trocar(trocas, naFilaDoMestre), resposta: { ok: true, motivo: `A troca espera o mestre: ${motivos.join(' ')}`, balcao: true } };
    }
    return executar(trocas, registro, nova);
  },
  // O negócio com a banca (o C124): um personagem seu, a banca aberta, o que leva e o que dá, e o total que a pessoa viu.
  // O mestre refaz a conta com as fichas de agora: o preço que ela viu é o que paga, ou nada fecha.
  async negociar(trocas, { loja, ator, leva, da, total, pechincha: rolou = null }, usuario, registro) {
    const comprador = game.actors.get(String(ator ?? '')), banca = game.actors.get(String(loja ?? ''));
    if (comprador?.type !== 'personagem' || !donoDe(usuario, comprador.id)) return recusar('Negocie com o seu personagem.');
    if (banca?.type !== 'conteiner' || !banca.system.comercio.banca || banca.system.permissoes.deGraca) return recusar('Esta banca está fechada.');
    if (modoDasTrocas() === 'travadas') return recusar(B.TRAVADAS);
    if (estaEmCombate(comprador)) return recusar(R.MOTIVO_DO_COMBATE);
    if (trocas.some(t => ativa(t) && t.loja && t.lados.a.ator === comprador.id && t.lados.b.ator === banca.id)) return recusar('Você já tem um negócio esperando nesta banca: espere o mestre ou desista dele.');
    const puros = { a: atorPuro(comprador), b: bancaPura(banca) };
    const conta = N.contaDoNegocio({ leva: pedidos(leva), da: pedidos(da) }, { loja: puros.b, comprador: puros.a, nomeDoTipo });
    if (conta.motivos.length) return recusar(conta.motivos.join(' '));
    if (Number(total) !== conta.total) return recusar(N.PRECO_MUDOU);
    // A pechincha (o C125): só o Fixer, com a rolagem dele, uma vez.
    let pechincha = null;
    if (rolou) {
      if (!comprador.rolagemDeRole?.('pechinchar')) return recusar(N.SO_DO_FIXER);
      const mensagem = game.messages.get(String(rolou.mensagem ?? ''));
      const teste = mensagem?.getFlag(SISTEMA, 'teste');
      // A última pechincha que esta pessoa rolou com este personagem (não se escolhe a melhor do chat).
      const ultima = game.messages.contents.findLast(m => m.author?.id === usuario.id && m.speaker?.actor === comprador.id && m.getFlag(SISTEMA, 'teste')?.rotulo === 'Pechinchar');
      if (!mensagem || mensagem.id !== ultima?.id || teste?.rotulo !== 'Pechinchar') return recusar('Role a pechincha pela janela Negociar.');
      if (trocas.some(t => t.loja?.pechincha?.mensagem === mensagem.id)) return recusar(N.ROLAGEM_USADA);
      if (N.pechinchaRepetida(trocas, comprador.id, banca.id)) return recusar(N.JA_PECHINCHOU);
      pechincha = { mensagem: mensagem.id, total: Number(teste.total) };
    }
    const vendedor = game.actors.get(banca.system.comercio.vendedor)?.name ?? '';
    const troca = N.negocioComoTroca(conta, {
      id: foundry.utils.randomID(), comprador: { id: comprador.id, nome: comprador.name }, loja: { id: banca.id, nome: vendedor || banca.name },
      criador: usuario.id, agora: Date.now(), jeito: banca.system.comercio.jeito, vendedor
    });
    if (pechincha) troca.loja.pechincha = pechincha;
    for (const lado of R.LADOS) troca.lados[lado].vitrine = Object.fromEntries(troca.lados[lado].oferta.itens.map(o => [o.id, vitrineDoItem(puros[lado].itens.find(i => i.id === o.id), puros[lado].itens)]));
    const motivos = N.motivosDaBanca(troca, puros, { modo: modoDasTrocas(), sistema: SISTEMA });
    if (motivos.length) {
      const naFilaDoMestre = carimbar({ ...troca, balcao: { motivos, pedida: Date.now() } });
      return { trocas: [...trocas, naFilaDoMestre], resposta: { ok: true, motivo: `O negócio espera o mestre: ${motivos.join(' ')}`, balcao: true, id: troca.id } };
    }
    const feito = await executar([...trocas, carimbar(troca)], registro, troca);
    return { ...feito, resposta: { ...feito.resposta, id: troca.id } };
  },
  // A troca da wiki (o C126), já pronta: o mestre põe o que se mostra de cada item e a faz, ou a põe na fila do Balcão.
  // A que já está aqui (ou no registro) não entra de novo. Espera (nada muda) com as trocas travadas ou em combate.
  async daWiki(trocas, { troca: daWiki }, usuario, registro) {
    if (!usuario?.isGM) return recusar('Só o mestre faz a troca da wiki.');
    const id = String(daWiki?.id ?? '');
    if (!id || daWiki.origem !== 'wiki' || daWiki.estado !== 'pronta') return recusar('Esta não é uma troca pronta da wiki.');
    if (trocas.some(t => t.id === id) || registro.some(linha => linha.id === id)) return { resposta: { ok: true, motivo: '', ja: true } };
    const a = game.actors.get(daWiki.lados?.a?.ator), b = game.actors.get(daWiki.lados?.b?.ator);
    if (a?.type !== 'personagem' || b?.type !== 'personagem' || a.id === b.id) return recusar('Faltam os personagens da troca.');
    if (modoDasTrocas() === 'travadas') return { resposta: { ok: false, motivo: B.TRAVADAS, espera: true } };
    if (estaEmCombate(a) || estaEmCombate(b)) return { resposta: { ok: false, motivo: R.MOTIVO_DO_COMBATE, espera: true } };
    const puros = { a: atorPuro(a), b: atorPuro(b) };
    const troca = structuredClone(daWiki);
    for (const lado of R.LADOS) {
      troca.lados[lado].nome = lado === 'a' ? a.name : b.name;
      troca.lados[lado].vitrine = Object.fromEntries(troca.lados[lado].oferta.itens.filter(o => puros[lado].itens.some(i => i.id === o.id))
        .map(o => [o.id, vitrineDoItem(puros[lado].itens.find(i => i.id === o.id), puros[lado].itens)]));
    }
    const motivos = B.motivosDoBalcao(troca, puros, { modo: modoDasTrocas(), sistema: SISTEMA });
    if (motivos.length) {
      const naFilaDoMestre = carimbar({ ...troca, balcao: { motivos, pedida: Date.now() } });
      return { trocas: [...trocas, naFilaDoMestre], resposta: { ok: true, motivo: `A troca espera o mestre: ${motivos.join(' ')}`, balcao: true } };
    }
    return executar([...trocas, carimbar(troca)], registro, troca);
  },
  // O Balcão (só o mestre): aprovar a troca da fila (executa), recusar (reabre com o motivo, que chega aos dois) e
  // estornar a troca feita (uma vez).
  async aprovar(trocas, { id }, usuario, registro) {
    if (!usuario?.isGM) return recusar('Só o mestre aprova.');
    const troca = trocas.find(t => t.id === id);
    if (troca?.estado !== 'pronta' || !troca.balcao || troca.loja?.contra) return recusar('Esta troca não está esperando o mestre.');
    return executar(trocas, registro, troca);
  },
  // O vendedor rolou contra a pechincha (o mestre rola no Balcão): o resultado fica no negócio.
  async vendedorRolou(trocas, { id, total }, usuario) {
    if (!usuario?.isGM) return recusar('Só o mestre rola o vendedor.');
    const troca = trocas.find(t => t.id === id);
    if (troca?.estado !== 'pronta' || !troca.loja?.pechincha) return recusar('Este negócio não tem pechincha.');
    const vendedor = Number(total);
    const nova = structuredClone(troca);
    nova.loja.pechincha = { ...nova.loja.pechincha, vendedor, resultado: N.resultadoDaPechincha(nova.loja.pechincha.total, vendedor) };
    return { trocas: trocar(trocas, carimbar(nova)), resposta: { ok: true, motivo: '', resultado: nova.loja.pechincha.resultado } };
  },
  // A contraproposta do mestre (um total inteiro: positivo, quem negocia paga; negativo, a banca paga) e a fala: sai da
  // fila e espera quem negocia.
  async contrapropor(trocas, { id, total, frase = '' }, usuario) {
    if (!usuario?.isGM) return recusar('Só o mestre contrapropõe.');
    const troca = trocas.find(t => t.id === id);
    if (troca?.estado !== 'pronta' || !troca.balcao || !troca.loja || troca.loja.contra) return recusar('Este negócio não está esperando o mestre.');
    if (!Number.isSafeInteger(Number(total))) return recusar('O preço precisa ser um número inteiro.');
    const nova = structuredClone(troca);
    nova.loja.contra = { total: Number(total), frase: String(frase ?? '').trim().slice(0, 200) };
    return { trocas: trocar(trocas, carimbar(nova)), resposta: { ok: true, motivo: '' } };
  },
  // Quem negocia aceita a contraproposta: o negócio fecha pelo total novo (o executor confere o dinheiro dos dois).
  async aceitarContra(trocas, { id }, usuario, registro) {
    const troca = trocas.find(t => t.id === id);
    if (troca?.estado !== 'pronta' || !troca.loja?.contra) return recusar('Não há contraproposta neste negócio.');
    if (ladoDoUsuario(troca, usuario) !== 'a') return recusar('Só quem negocia aceita.');
    return executar(trocas, registro, N.contraComoTroca(troca, troca.loja.contra.total));
  },
  async recusarNoBalcao(trocas, { id, frase = '' }, usuario) {
    if (!usuario?.isGM) return recusar('Só o mestre recusa.');
    const troca = trocas.find(t => t.id === id);
    if (troca?.estado !== 'pronta' || !troca.balcao) return recusar('Esta troca não está esperando o mestre.');
    const texto = String(frase ?? '').trim().slice(0, 200);
    const reaberta = voltar(troca, texto ? `O mestre recusou: ${texto}` : `O mestre recusou ${troca.loja ? 'o negócio' : 'a troca'}.`);
    return { trocas: trocar(trocas, carimbar(reaberta)), resposta: { ok: true, motivo: '' } };
  },
  async estornar(trocas, { id }, usuario, registro) {
    if (!usuario?.isGM) return recusar('Só o mestre estorna.');
    const linha = registro.find(l => l.id === id);
    if (!linha) return recusar('Esta troca não está no registro.');
    if (linha.estornada) return recusar('Esta troca já foi estornada.');
    const a = game.actors.get(linha.a.ator), b = game.actors.get(linha.b.ator);
    if (!a || !b) return recusar('Um dos personagens desta troca não existe mais.');
    const motivo = `Troca desfeita pelo mestre (recibo ${linha.numero})`;
    const feito = await executarTroca(B.estornoComoTroca(linha, { id: foundry.utils.randomID(), criador: usuario.id, agora: Date.now() }), { a, b }, { motivos: { [a.id]: motivo, [b.id]: motivo }, travarNoCombate: false });
    if (!feito.ok) return recusar(`Não foi possível estornar: ${feito.motivo}`);
    await ChatMessage.implementation.create({
      speaker: { alias: 'Troca desfeita' },
      content: `<div class="${SISTEMA} cartao troca estorno"><p class="quem"><b>${esc(linha.a.nome)}</b> ⇄ <b>${esc(linha.b.nome)}</b> <small>recibo ${esc(linha.numero)}</small></p>`
        + '<p>O mestre desfez a troca: o que cada um deu voltou para ele.</p></div>',
      flags: { [SISTEMA]: { estorno: { id: linha.id } } }
    });
    return { registro: registro.map(l => (l.id === id ? { ...l, estornada: Date.now() } : l)), resposta: { ok: true, motivo: '' } };
  }
};

// A execução: marca "executando" (os itens ficam presos), executa pelo C120 e grava o fim e a linha do registro. A
// conferência que falha (o item mudou na mesa, o combate, o saldo) reabre a troca com o motivo; o executor que não
// desfaz tudo deixa "falhou".
async function executar(trocas, registro, pronta) {
  const { troca: executando } = R.comecarExecucao(pronta);
  await gravar({ trocas: trocar(trocas, carimbar(executando)) });
  const a = game.actors.get(executando.lados.a.ator), b = game.actors.get(executando.lados.b.ator);
  // Na banca: o extrato diz "Negócio com", e o estoque infinito dá sem perder. A da wiki diz de onde veio.
  let opcoes = {};
  if (executando.loja && a && b) opcoes = { motivos: { [a.id]: `Negócio com ${executando.lados.b.nome}`, [b.id]: `Negócio com ${a.name}` }, manter: b.system.permissoes?.estoqueInfinito ? [b.id] : [] };
  else if (executando.origem === 'wiki' && a && b) opcoes = { motivos: { [a.id]: `Troca com ${b.name} (pela wiki)`, [b.id]: `Troca com ${a.name} (pela wiki)` } };
  const feito = await executarTroca(executando, { a, b }, opcoes);
  let fim;
  if (feito.ok) fim = R.terminarExecucao(executando, { ok: true }).troca;
  else if (feito.desfeita) fim = voltar(executando, feito.motivo);
  else fim = R.terminarExecucao(executando, { ok: false, motivo: feito.motivo }).troca;
  if (!feito.ok) return { trocas: trocar(todasAsTrocas(), carimbar(fim)), resposta: { ok: false, motivo: feito.motivo } };
  await recibo(fim);
  const linha = B.linhaDoRegistro(fim, { numero: numeroDoRecibo(fim), quando: Date.now(), criados: feito.criados, descrever: doLado });
  return { trocas: trocar(todasAsTrocas(), carimbar(fim)), registro: [...registro, linha], resposta: { ok: true, motivo: '' } };
}

// O recibo no chat: "Negócio fechado", o número curto da troca e o que cada um deu.
const doLado = lado => [...lado.oferta.itens.map(o => `${lado.vitrine?.[o.id]?.nome ?? o.nome ?? 'item'}${lado.vitrine?.[o.id]?.empilha ? ` ×${o.quantidade}` : ''}`), ...(lado.oferta.eb ? [`${lado.oferta.eb}eb`] : [])].join(', ') || 'nada';
export { doLado as descreverLado };
export const numeroDoRecibo = troca => troca.id.slice(0, 6).toUpperCase();
async function recibo(troca) {
  const { a, b } = troca.lados;
  await ChatMessage.implementation.create({
    speaker: { alias: 'Negócio fechado' },
    content: `<div class="${SISTEMA} cartao troca"><p class="quem"><b>${esc(a.nome)}</b> ⇄ <b>${esc(b.nome)}</b> <small>recibo ${numeroDoRecibo(troca)}</small></p>`
      + `<p><b>${esc(a.nome)}</b> deu: ${esc(doLado(a))}</p><p><b>${esc(b.nome)}</b> deu: ${esc(doLado(b))}</p></div>`,
    flags: { [SISTEMA]: { troca: { id: troca.id, a: a.ator, b: b.ator } } }
  });
}

// O convite sem resposta em 60 s sai.
function expirarConvite(id) {
  if (!souOMestreAtivo()) return null;
  return naFilaDasTrocas(trocas => {
    const troca = trocas.find(t => t.id === id);
    if (!ativa(troca) || !troca.convite) return {};
    return { trocas: trocar(trocas, carimbar(R.cancelar(troca, `${troca.lados.b.nome} não respondeu ao convite.`).troca)) };
  });
}

// No mestre: aplica a ação de quem pediu (o usuário vem do remetente do socket, ou é o próprio mestre).
export function aplicarNoMestre(acao, dados, usuario) {
  if (!souOMestreAtivo()) return Promise.resolve({ ok: false, motivo: SEM_MESTRE });
  if (!Object.hasOwn(ACOES, acao) || !usuario) return Promise.resolve({ ok: false, motivo: 'Pedido desconhecido.' });
  return naFilaDasTrocas((trocas, registro) => ACOES[acao](trocas, dados ?? {}, usuario, registro));
}

// ---------------- O pedido (em qualquer cliente) ----------------
const esperando = new Map();
export async function pedir(acao, dados = {}) {
  if (souOMestreAtivo()) return aplicarNoMestre(acao, dados, game.user);
  if (!game.users.activeGM) return { ok: false, motivo: SEM_MESTRE };
  const pedido = foundry.utils.randomID();
  return new Promise(resolve => {
    const relogio = setTimeout(() => { esperando.delete(pedido); resolve({ ok: false, motivo: 'O mestre não respondeu: confira a troca de novo.' }); }, ESPERA_DA_RESPOSTA);
    esperando.set(pedido, resposta => { clearTimeout(relogio); esperando.delete(pedido); resolve(resposta); });
    game.socket.emit(CANAL, { tipo: TIPO, acao, pedido, dados });
  });
}

// Propor a troca e devolver o id dela (ou null, com o aviso).
export async function proporTroca(de, para) {
  const resposta = await pedir('propor', { a: de?.id, b: para?.id });
  if (!resposta.ok) { ui.notifications.warn(resposta.motivo); return null; }
  return resposta.id;
}

// ---------------- Os itens presos ----------------
// Preso (os dois travaram, pronta ou executando), o item não muda o que a troca leva nem sai da ficha, até a troca acabar
// ou alguém destravar. O lugar na grade muda (a assinatura não o lê). O mestre sempre pode (e a execução roda nele).
function presoParaOJogador(item, mudancas = null) {
  if (game.user.isGM || !item?.parent || item.parent.documentName !== 'Actor') return false;
  if (mudancas && !('system' in mudancas) && !('name' in mudancas)) return false;
  return itensPresosAgora().has(`${item.parent.id}.${item.id}`);
}
// A marca de trama (o C123) é do mestre: o jogador não a põe nem a tira.
const mexeNaTrama = mudancas => Object.keys(mudancas?.flags?.[SISTEMA] ?? {}).some(chave => chave.replace(/^-=/, '') === 'trama');
function aoMudarItem(item, mudancas) {
  if (!game.user.isGM && mexeNaTrama(mudancas)) {
    ui.notifications.warn('Só o mestre marca o item de trama.');
    return false;
  }
  if (!presoParaOJogador(item, mudancas)) return undefined;
  ui.notifications.warn(`${item.name} está numa troca travada: destrave a oferta para mexer nele.`);
  return false;
}
function aoApagarItem(item) {
  if (!presoParaOJogador(item)) return undefined;
  ui.notifications.warn(`${item.name} está numa troca travada: destrave a oferta antes de tirar.`);
  return false;
}

// ---------------- O registro ----------------
// No init: a configuração (o onChange redesenha as janelas) e os itens presos.
export function registrarTrocas({ aoMudarAsTrocas }) {
  game.settings.register(SISTEMA, CONFIGURACAO, { scope: 'world', config: false, type: Object, default: { trocas: [], registro: [] }, onChange: () => aoMudarAsTrocas() });
  // A chave do Balcão (o C123): Livres, Só com o mestre ou Travadas.
  game.settings.register(SISTEMA, CHAVE, { scope: 'world', config: false, type: String, default: B.MODO_PADRAO, choices: B.MODOS, onChange: () => aoMudarAsTrocas() });
  Hooks.on('preUpdateItem', aoMudarItem);
  Hooks.on('preDeleteItem', aoApagarItem);
}

// No ready: o socket, a saída de quem desconecta e a arrumação do mestre que chega.
export function registrarSocketDasTrocas() {
  game.socket.on(CANAL, (mensagem, remetente) => {
    if (mensagem?.tipo !== TIPO || typeof mensagem.pedido !== 'string') return;
    if (mensagem.acao === 'resposta') {
      if (mensagem.usuario === game.user.id && remetente === game.users.activeGM?.id) esperando.get(mensagem.pedido)?.(mensagem.resposta);
      return;
    }
    if (!souOMestreAtivo()) return;
    const quem = game.users.get(remetente);
    aplicarNoMestre(String(mensagem.acao), mensagem.dados, quem)
      .catch(erro => { console.error(`${SISTEMA} | troca`, erro); return { ok: false, motivo: 'A troca falhou no mestre.' }; })
      .then(resposta => game.socket.emit(CANAL, { tipo: TIPO, acao: 'resposta', pedido: mensagem.pedido, usuario: remetente, resposta }));
  });
  // Quem sai do mundo leva as trocas em que ninguém mais joga com o personagem dele (a decisão 7).
  Hooks.on('userConnected', (usuario, conectado) => { if (!conectado) arrumar(); });
  arrumar();
}

// O mestre ativo arruma: o convite vencido, a troca sem ninguém de um lado e a que ficou "executando" (o mestre saiu no
// meio: falhou, e o motivo pede para conferir as fichas).
function arrumar() {
  if (!souOMestreAtivo()) return null;
  return naFilaDasTrocas(trocas => {
    let mudou = false;
    const agora = Date.now();
    const novas = trocas.map(troca => {
      if (!ativa(troca)) return troca;
      if (troca.estado === 'executando') { mudou = true; return carimbar(R.terminarExecucao(troca, { ok: false, motivo: 'O mestre saiu durante a troca: confira as duas fichas.' }).troca); }
      if (troca.convite && agora - (troca.criada ?? 0) > ESPERA_DO_CONVITE) { mudou = true; return carimbar(R.cancelar(troca, `${troca.lados.b.nome} não respondeu ao convite.`).troca); }
      // A banca não precisa de ninguém conectado (só quem negocia), e a troca da wiki, de ninguém.
      if (troca.origem === 'wiki') return troca;
      const saiu = R.LADOS.find(lado => !(troca.loja && lado === 'b') && !temDonoConectado(game.actors.get(troca.lados[lado].ator)));
      if (saiu) { mudou = true; return carimbar(R.cancelar(troca, `${troca.lados[saiu].nome} saiu do mundo.`).troca); }
      return troca;
    });
    return mudou ? { trocas: novas } : {};
  });
}

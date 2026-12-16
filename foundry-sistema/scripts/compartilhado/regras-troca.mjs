// As trocas entre os jogadores (o C119; o plano em foundry-sistema/trocas-plano/PLANO.md): as regras puras, sem o
// Foundry e sem a página. O Foundry usa (o mestre ativo executa) e, depois, o servidor da wiki e a página.
//
// Os três jeitos de passar uma coisa usam o mesmo plano: o Entregar e o Pagar são uma troca com um lado vazio, que não
// precisa de aceite (as decisões 1 e 2 do usuário, 2026-12-03); a troca tem os dois lados, cada um trava a oferta, e
// qualquer mudança solta as duas travas (a trava vale para uma versão); depois os dois fecham o negócio.
//
// Os itens aqui são objetos simples, como o toObject do Foundry: { id, type, name, system }. O ator:
// { id, nome, dinheiro, itens }. Nenhuma função muda o que recebe.
import { ARMAS_NATURAIS, conteudoDaMochila, copiaDaMochilaCheia, copiaDeDentro, EMPILHAVEIS, mochilaNasCostas } from './regras-grade.mjs';

// ---------------- O estado ----------------
// aberta (os dois mexem e travam) → pronta (os dois fecharam a mesma versão) → executando → concluida. A conferência
// que falha antes de executar, ou a execução desfeita, reabre (aberta, com o motivo). A cancelada e a falhou (o desfazer
// que não conseguiu voltar tudo) são finais.
export const ESTADOS = ['aberta', 'pronta', 'executando', 'concluida', 'cancelada', 'falhou'];
export const FINAIS = ['concluida', 'cancelada', 'falhou'];
export const LADOS = ['a', 'b'];
export const outroLado = lado => (lado === 'a' ? 'b' : 'a');

const copia = valor => structuredClone(valor);
const idDe = item => item?.id ?? item?._id ?? '';
const inteiro = valor => Number.isSafeInteger(valor);
export const quantidadeDoItem = item => (EMPILHAVEIS.includes(item?.type) ? Math.max(0, Math.trunc(Number(item.system?.quantidade) || 0)) : 1);

export function novaTroca({ id, a, b, criador = '', agora = 0 }) {
  const lado = ator => ({ ator: ator.id, nome: ator.nome ?? '', oferta: { itens: [], eb: 0 }, travou: null, fechou: null });
  return { id, versao: 0, estado: 'aberta', criador, criada: agora, atualizada: agora, lados: { a: lado(a), b: lado(b) }, motivo: '' };
}

export const ladoDoAtor = (troca, atorId) => LADOS.find(lado => troca?.lados?.[lado]?.ator === atorId) ?? null;
const recusa = (troca, motivo) => ({ troca, motivo });
const soltarAsTravas = troca => { for (const lado of LADOS) { troca.lados[lado].travou = null; troca.lados[lado].fechou = null; } };

// A oferta normalizada: os itens pelo id, a quantidade inteira, os eb inteiros. A assinatura vem de quem montou (o
// Foundry, pelo assinaturaDoItem) e é conferida na execução.
const ofertaLimpa = (oferta = {}) => ({
  itens: (oferta.itens ?? []).map(item => ({ id: String(item.id ?? ''), quantidade: Number(item.quantidade), ...(item.assinatura ? { assinatura: item.assinatura } : {}), ...(item.nome ? { nome: String(item.nome) } : {}) })),
  eb: Number(oferta.eb ?? 0)
});

// Mudar a oferta de um lado: a versão sobe e as duas travas saem. A mesma oferta não muda nada (não solta as travas à
// toa). Com a versão, recusa o pedido feito sobre uma oferta velha.
export function mudarOferta(troca, lado, oferta, { versao = null } = {}) {
  if (troca.estado !== 'aberta') return recusa(troca, 'A troca não está aberta.');
  if (!LADOS.includes(lado)) return recusa(troca, 'Lado desconhecido.');
  if (versao !== null && versao !== troca.versao) return recusa(troca, 'A oferta mudou enquanto você mexia: confira de novo.');
  const nova = ofertaLimpa(oferta);
  if (JSON.stringify(nova) === JSON.stringify(troca.lados[lado].oferta)) return recusa(troca, '');
  const resultado = copia(troca);
  resultado.lados[lado].oferta = nova;
  resultado.versao += 1;
  soltarAsTravas(resultado);
  return recusa(resultado, '');
}

// Travar a oferta ("é isso"): vale para a versão de agora. Travar de novo não muda nada.
export function travar(troca, lado, versao) {
  if (troca.estado !== 'aberta') return recusa(troca, 'A troca não está aberta.');
  if (versao !== troca.versao) return recusa(troca, 'A oferta mudou: confira de novo antes de travar.');
  if (troca.lados[lado]?.travou === versao) return recusa(troca, '');
  const resultado = copia(troca);
  resultado.lados[lado].travou = versao;
  return recusa(resultado, '');
}

// Destravar o seu lado: o "fechar negócio" dos dois sai junto (ninguém fecha uma oferta que voltou a mexer).
export function destravar(troca, lado) {
  if (troca.estado !== 'aberta') return recusa(troca, 'A troca não está aberta.');
  if (troca.lados[lado]?.travou === null) return recusa(troca, '');
  const resultado = copia(troca);
  resultado.lados[lado].travou = null;
  for (const l of LADOS) resultado.lados[l].fechou = null;
  return recusa(resultado, '');
}

export const osDoisTravaram = troca => LADOS.every(lado => troca.lados[lado].travou === troca.versao);

// Fechar negócio: só com os dois lados travados na versão de agora. Com os dois fechados, a troca fica pronta para o
// mestre executar.
export function fechar(troca, lado, versao) {
  if (troca.estado !== 'aberta') return recusa(troca, 'A troca não está aberta.');
  if (versao !== troca.versao) return recusa(troca, 'A oferta mudou: confira de novo antes de fechar.');
  if (!osDoisTravaram(troca)) return recusa(troca, 'Os dois lados precisam travar a oferta antes de fechar o negócio.');
  const resultado = copia(troca);
  resultado.lados[lado].fechou = versao;
  if (LADOS.every(l => resultado.lados[l].fechou === versao)) resultado.estado = 'pronta';
  return recusa(resultado, '');
}

export function cancelar(troca, motivo = 'A troca foi cancelada.') {
  if (FINAIS.includes(troca.estado) || troca.estado === 'executando') return recusa(troca, 'A troca já terminou ou está sendo feita.');
  return recusa({ ...copia(troca), estado: 'cancelada', motivo }, '');
}

// A conferência que falhou na hora de executar, ou a execução desfeita: a troca volta a aberta com o motivo, a versão
// sobe e as travas saem (os dois conferem de novo).
export function reabrir(troca, motivo) {
  if (FINAIS.includes(troca.estado)) return recusa(troca, 'A troca já terminou.');
  const resultado = { ...copia(troca), estado: 'aberta', motivo, versao: troca.versao + 1 };
  soltarAsTravas(resultado);
  return recusa(resultado, '');
}

export function comecarExecucao(troca) {
  if (troca.estado !== 'pronta') return recusa(troca, 'A troca não está pronta.');
  return recusa({ ...copia(troca), estado: 'executando' }, '');
}
export function terminarExecucao(troca, { ok, motivo = '' }) {
  if (troca.estado !== 'executando') return recusa(troca, 'A troca não está sendo feita.');
  return recusa({ ...copia(troca), estado: ok ? 'concluida' : 'falhou', motivo }, '');
}

// ---------------- Os itens ----------------
// O item e tudo o que está instalado nele, nos andares de baixo (o upgrade na arma, o programa no deck), como o arvoreDe
// do conteiner.mjs; a mochila vai com o que está dentro (o C161).
export function arvoreDoItem(item, itens) {
  const arvore = [item, ...conteudoDaMochila(item, itens)];
  for (let i = 0; i < arvore.length; i++) arvore.push(...itens.filter(outro => outro.system?.instaladoEm && outro.system.instaladoEm === idDe(arvore[i])));
  return arvore;
}

// A assinatura: o que, se mudar fora da janela (a bala atirada, o upgrade tirado), faz a troca parar. A posição na grade
// não entra (arrumar a mochila não desfaz a troca).
export function assinaturaDoItem(item, itens = []) {
  const s = item.system ?? {};
  const dentro = new Set(conteudoDaMochila(item, itens));
  const instalados = arvoreDoItem(item, itens).slice(1).map(parte => `${idDe(parte)}:${parte.name}${dentro.has(parte) ? `:${quantidadeDoItem(parte)}` : ''}`).sort();
  return JSON.stringify([item.type, item.name, quantidadeDoItem(item), s.pente?.value ?? null, s.carregada ?? null, instalados]);
}

export const MOTIVO_DO_COMBATE = 'Em combate, a troca espera: passe o item pelo Entregar (o mestre decide se custa a Ação).';

// Por que este item não entra numa troca (ou '').
export function motivoDoItem(item, itens = []) {
  const s = item.system ?? {};
  if (item.type === 'cyberware' && s.instalado) return `${item.name}: cyberware instalado não se troca. Peça ao ripperdoc para tirar antes.`;
  if (item.type === 'lesao') return `${item.name}: uma lesão não se troca.`;
  if (item.type === 'arma' && ARMAS_NATURAIS.includes(s.tipo)) return `${item.name}: é parte do corpo.`;
  if (item.type === 'veiculo') return `${item.name}: o veículo não passa pela troca; o mestre muda o dono.`;
  if (item.type === 'arquitetura') return `${item.name}: a arquitetura da NET é do mestre.`;
  if (s.instaladoEm) {
    const suporte = itens.find(outro => idDe(outro) === s.instaladoEm);
    return `${item.name}: está instalado${suporte ? ` em ${suporte.name}` : ''} e vai junto com ele.`;
  }
  return '';
}

// A conferência de uma oferta contra o ator de agora: os motivos da recusa (vazio = vale).
export function conferirOferta(ator, oferta, { emCombate = false } = {}) {
  const motivos = [];
  const eb = oferta?.eb ?? 0;
  if (!inteiro(eb) || eb < 0) motivos.push('Os eurodólares precisam ser um número inteiro, sem sinal.');
  else if (eb > (Number(ator.dinheiro) || 0)) motivos.push(`${ator.nome || 'O personagem'} tem ${Math.trunc(Number(ator.dinheiro) || 0)}eb; a oferta pede ${eb}eb.`);
  const vistos = new Set();
  // O que está dentro de uma mochila que também está na oferta vai com ela, uma vez só.
  const comAMochila = new Map((oferta?.itens ?? []).flatMap(({ id }) => {
    const mochila = ator.itens.find(outro => idDe(outro) === id);
    return mochila ? conteudoDaMochila(mochila, ator.itens).map(item => [idDe(item), mochila.name]) : [];
  }));
  for (const oferecido of oferta?.itens ?? []) {
    const item = ator.itens.find(outro => idDe(outro) === oferecido.id);
    if (!item) { motivos.push(`${oferecido.nome || 'Um item'} não está mais com ${ator.nome || 'o personagem'}.`); continue; }
    if (vistos.has(oferecido.id)) { motivos.push(`${item.name} está duas vezes na oferta.`); continue; }
    vistos.add(oferecido.id);
    if (comAMochila.has(oferecido.id)) motivos.push(`${item.name} já vai dentro de ${comAMochila.get(oferecido.id)}: tire um dos dois da oferta.`);
    const pilha = quantidadeDoItem(item), quantidade = oferecido.quantidade;
    // O que não empilha tem a pilha de 1: vai inteiro.
    if (!inteiro(quantidade) || quantidade < 1 || quantidade > pilha) motivos.push(`${item.name}: escolha uma quantidade entre 1 e ${pilha}.`);
    const motivo = motivoDoItem(item, ator.itens);
    if (motivo) motivos.push(motivo);
    if (oferecido.assinatura && oferecido.assinatura !== assinaturaDoItem(item, ator.itens)) motivos.push(`${item.name} mudou na mesa enquanto vocês trocavam: confira a oferta e trave de novo.`);
  }
  if (emCombate && (oferta?.itens?.length || eb)) motivos.push(MOTIVO_DO_COMBATE);
  return motivos;
}

// A troca inteira: os dois atores são os dos lados, são diferentes, algo muda de mão, e cada oferta vale.
export function conferirTroca(troca, atores, { emCombate = false } = {}) {
  const { a, b } = atores;
  if (!a || !b || a.id !== troca.lados.a.ator || b.id !== troca.lados.b.ator) return ['Os personagens da troca não são estes.'];
  if (a.id === b.id) return ['Ninguém troca consigo mesmo.'];
  const vazia = LADOS.every(lado => !troca.lados[lado].oferta.itens.length && !troca.lados[lado].oferta.eb);
  if (vazia) return ['Nada na troca.'];
  return [...conferirOferta(a, troca.lados.a.oferta, { emCombate }), ...conferirOferta(b, troca.lados.b.oferta, { emCombate })];
}

// Os itens presos: os das trocas em que os dois travaram, as prontas e as que estão sendo feitas. Preso, o item não se
// muda nem se apaga até a troca acabar (o gancho do Foundry, no C122), e não entra em outra troca.
export function itensPresos(trocas) {
  const presos = new Set();
  for (const troca of trocas) {
    const prende = troca.estado === 'executando' || (['aberta', 'pronta'].includes(troca.estado) && osDoisTravaram(troca));
    if (!prende) continue;
    for (const lado of LADOS) for (const item of troca.lados[lado].oferta.itens) presos.add(`${troca.lados[lado].ator}.${item.id}`);
  }
  return presos;
}

// Quanto cada lado ganha (ou perde) em eb.
export const saldoDaTroca = troca => ({ a: troca.lados.b.oferta.eb - troca.lados.a.oferta.eb, b: troca.lados.a.oferta.eb - troca.lados.b.oferta.eb });

// O Entregar e o Pagar como troca: o lado b não oferece nada. Já vem pronta (sem aceite: a decisão 1).
export function entregaComoTroca({ id, de, para, itens = [], eb = 0, criador = '', agora = 0 }) {
  const troca = novaTroca({ id, a: de, b: para, criador, agora });
  troca.lados.a.oferta = ofertaLimpa({ itens, eb });
  troca.estado = 'pronta';
  for (const lado of LADOS) { troca.lados[lado].travou = 0; troca.lados[lado].fechou = 0; }
  return troca;
}

// ---------------- O plano ----------------
// A ordem de propósito: descarregar as armas (as balas voltam para quem deu), criar as cópias em quem recebe, acertar o
// dinheiro, e só então tirar de quem deu. No meio, os dois lados têm o item, nunca nenhum. Os ids novos vêm de fora (o
// Foundry gera com o randomID; o teste, com um contador), para rodar de novo sem criar em dobro.
// manter: os atores que dão sem perder (a banca de estoque infinito, o C124): o item vai e fica também com quem deu.
export function planoDaTroca(troca, atores, novoId, { manter = [] } = {}) {
  const passos = [];
  const tirar = [];
  // Duas mochilas cheias na mesma troca: só uma vai para as costas.
  const chegouMochila = new Set();
  for (const lado of LADOS) {
    const de = atores[lado], para = atores[outroLado(lado)];
    const mantem = manter.includes(de.id);
    for (const oferecido of troca.lados[lado].oferta.itens) {
      const item = de.itens.find(outro => idDe(outro) === oferecido.id);
      const pilha = quantidadeDoItem(item);
      const parte = EMPILHAVEIS.includes(item.type) && oferecido.quantidade < pilha;
      const arvore = parte ? [item] : arvoreDoItem(item, de.itens);
      const dentro = parte ? [] : conteudoDaMochila(item, de.itens);
      // A arma oferecida, e a que está dentro da mochila, vão descarregadas; a que tem a munição na mesma mochila vai como está.
      const municoes = new Map([item, ...dentro].filter(arma => arma.type === 'arma' && arma.system?.carregada)
        .map(arma => [arma, de.itens.find(outro => idDe(outro) === arma.system.carregada)]).filter(([, municao]) => municao && !arvore.includes(municao)));
      for (const [arma, municao] of municoes) {
        if (!mantem && Number(arma.system.pente?.value) > 0) passos.push({ tipo: 'descarregar', ator: de.id, arma: idDe(arma), municao: idDe(municao), balas: Number(arma.system.pente.value) });
      }
      const ids = new Map(arvore.map(parteDaArvore => [idDe(parteDaArvore), novoId()]));
      const itens = arvore.map((parteDaArvore, i) => {
        const d = copia(parteDaArvore);
        delete d.id;
        d._id = ids.get(idDe(parteDaArvore));
        d.system ??= {};
        if ('instaladoEm' in d.system) d.system.instaladoEm = i === 0 ? '' : ids.get(d.system.instaladoEm) ?? '';
        if ('equipada' in d.system) d.system.equipada = false;
        if (i === 0 && EMPILHAVEIS.includes(item.type)) d.system.quantidade = oferecido.quantidade;
        // A arma vai descarregada (a decisão 5): o pente vazio e sem a munição, que ficou com quem deu.
        if (d.type === 'arma' && 'carregada' in d.system) {
          const comigo = dentro.includes(parteDaArvore) && ids.get(d.system.carregada);
          d.system.carregada = comigo || '';
          if ((dentro.includes(parteDaArvore) ? municoes.has(parteDaArvore) : municoes.has(item)) && d.system.pente) d.system.pente.value = 0;
        }
        if (dentro.includes(parteDaArvore)) return copiaDeDentro(d, ids.get(idDe(item)));
        return i === 0 && dentro.length ? copiaDaMochilaCheia(d, { costasLivres: !mochilaNasCostas(para.itens) && !chegouMochila.has(para.id) && Boolean(chegouMochila.add(para.id)) }) : d;
      });
      passos.push({ tipo: 'criar', ator: para.id, de: de.id, itens });
      if (!mantem) tirar.push(parte
        ? { tipo: 'tirar', ator: de.id, item: idDe(item), quantidade: oferecido.quantidade }
        : { tipo: 'tirar', ator: de.id, item: idDe(item), apagar: arvore.map(idDe) });
    }
  }
  const saldo = saldoDaTroca(troca);
  for (const lado of LADOS) if (saldo[lado]) passos.push({ tipo: 'dinheiro', ator: atores[lado].id, delta: saldo[lado] });
  return [...passos, ...tirar];
}

// ---------------- O plano em memória (o G3 prova o tudo ou nada; o executor do Foundry segue o mesmo passo a passo) ----
const doAtor = (estados, id) => {
  if (!estados[id]) throw new Error(`Ator desconhecido no plano: ${id}`);
  return estados[id];
};
const achar = (ator, id) => ator.itens.find(item => idDe(item) === id);

// Aplica um passo; devolve o desfazer dele. Criar o que já existe não cria de novo (o passo repetido).
function aplicarPasso(estados, passo) {
  const ator = doAtor(estados, passo.ator);
  if (passo.tipo === 'descarregar') {
    const arma = achar(ator, passo.arma), municao = achar(ator, passo.municao);
    if (!arma || !municao || Number(arma.system.pente?.value) !== passo.balas) throw new Error('A arma mudou antes de descarregar.');
    arma.system.pente.value = 0;
    arma.system.carregada = '';
    municao.system.quantidade = quantidadeDoItem(municao) + passo.balas;
    return { ...passo, tipo: 'recarregar' };
  }
  if (passo.tipo === 'criar') {
    const novos = passo.itens.filter(d => !achar(ator, d._id));
    ator.itens.push(...novos.map(d => ({ ...copia(d), id: d._id })));
    return { tipo: 'apagarCriados', ator: passo.ator, ids: novos.map(d => d._id) };
  }
  if (passo.tipo === 'dinheiro') {
    const novo = (Number(ator.dinheiro) || 0) + passo.delta;
    if (!inteiro(novo) || novo < 0) throw new Error('O dinheiro não basta.');
    ator.dinheiro = novo;
    return { tipo: 'dinheiro', ator: passo.ator, delta: -passo.delta };
  }
  if (passo.tipo === 'tirar') {
    const item = achar(ator, passo.item);
    if (!item) throw new Error('O item já não está com quem deu.');
    if (passo.quantidade) {
      const pilha = quantidadeDoItem(item);
      if (passo.quantidade >= pilha) throw new Error('A pilha mudou antes de tirar.');
      item.system.quantidade = pilha - passo.quantidade;
      return { tipo: 'devolverQuantidade', ator: passo.ator, item: passo.item, quantidade: pilha };
    }
    // Com o lugar de cada um na lista, para o desfazer voltar exatamente ao que era.
    const originais = ator.itens.map((outro, indice) => ({ indice, item: copia(outro) })).filter(({ item: outro }) => passo.apagar.includes(idDe(outro)));
    ator.itens = ator.itens.filter(outro => !passo.apagar.includes(idDe(outro)));
    return { tipo: 'recriar', ator: passo.ator, itens: originais };
  }
  throw new Error(`Passo desconhecido: ${passo.tipo}`);
}
function desfazerPasso(estados, desfazer) {
  const ator = doAtor(estados, desfazer.ator);
  if (desfazer.tipo === 'recarregar') {
    const arma = achar(ator, desfazer.arma), municao = achar(ator, desfazer.municao);
    arma.system.pente.value = desfazer.balas;
    arma.system.carregada = desfazer.municao;
    municao.system.quantidade = quantidadeDoItem(municao) - desfazer.balas;
  } else if (desfazer.tipo === 'apagarCriados') ator.itens = ator.itens.filter(item => !desfazer.ids.includes(idDe(item)));
  else if (desfazer.tipo === 'dinheiro') ator.dinheiro = (Number(ator.dinheiro) || 0) + desfazer.delta;
  else if (desfazer.tipo === 'devolverQuantidade') achar(ator, desfazer.item).system.quantidade = desfazer.quantidade;
  else if (desfazer.tipo === 'recriar') {
    for (const { indice, item } of desfazer.itens) if (!achar(ator, idDe(item))) ator.itens.splice(indice, 0, copia(item));
  }
}

// Aplica o plano inteiro ou nada: o passo que falha desfaz os anteriores, na ordem inversa. Devolve { estados, ok,
// motivo, feitos }. Os estados de entrada não mudam.
export function aplicarPlano(estados, plano) {
  const atual = copia(estados);
  const desfazeres = [];
  try {
    for (const passo of plano) desfazeres.push(aplicarPasso(atual, passo));
    return { estados: atual, ok: true, motivo: '', feitos: desfazeres.length };
  } catch (erro) {
    for (const desfazer of desfazeres.reverse()) desfazerPasso(atual, desfazer);
    return { estados: atual, ok: false, motivo: erro.message, feitos: 0 };
  }
}

// O retrato de um estado para conferir a conservação: os eb somados e cada item (tipo e nome) com a quantidade somada.
// As balas no pente contam na munição que está nele (descarregar não cria nem some bala).
export function retratoDosBens(estados) {
  let eb = 0;
  const itens = {};
  const somar = (chave, quantidade) => { itens[chave] = (itens[chave] ?? 0) + quantidade; };
  for (const ator of Object.values(estados)) {
    eb += Number(ator.dinheiro) || 0;
    for (const item of ator.itens) {
      somar(`${item.type}:${item.name}`, quantidadeDoItem(item));
      const municao = item.type === 'arma' && item.system?.carregada ? achar(ator, item.system.carregada) : null;
      if (municao) somar(`${municao.type}:${municao.name}`, Number(item.system.pente?.value) || 0);
    }
  }
  return { eb, itens };
}

// ---------------- A wiki (o C126) ----------------
// A troca pela wiki entre as sessões: o servidor confere a oferta com a ficha da mesa que o Foundry 14 mandou (o
// doc.mesa do personagem), sem a ficha inteira. Cada linha leva o id do item no Foundry, o nome, o tipo da wiki, a
// quantidade, onde está instalado, o cyberware instalado e a regra da grade (com o tipo do Foundry e o tipo da arma). O
// Foundry confere de novo com o item de verdade na hora de fazer.
const TIPO_DO_FOUNDRY = {
  weapon: 'arma', armor: 'armadura', ammo: 'municao', cyberware: 'cyberware', gear: 'equipamento', clothing: 'roupa', drug: 'droga',
  cyberdeck: 'cyberdeck', program: 'programa', itemUpgrade: 'upgrade', vehicle: 'veiculo'
};
export function atorDaFichaDaMesa(mesa, { id = '', nome = '' } = {}) {
  const linhas = Array.isArray(mesa?.itens) ? mesa.itens : [];
  const itens = linhas.filter(linha => linha && linha.id).map(linha => {
    const regra = linha.regra && typeof linha.regra === 'object' ? linha.regra : {};
    return {
      id: String(linha.id), name: String(linha.nome ?? ''), type: regra.type || TIPO_DO_FOUNDRY[linha.tipo] || String(linha.tipo ?? ''),
      system: { tipo: regra.system?.tipo ?? '', quantidade: Number(linha.qtd) || 1, instaladoEm: String(linha.instaladoEm ?? ''), instalado: Boolean(linha.instalado ?? regra.system?.instalado) },
      ...(linha.grade && typeof linha.grade === 'object' ? { grade: linha.grade } : {})
    };
  });
  return { id, nome, dinheiro: Math.max(0, Math.trunc(Number(mesa?.dinheiro) || 0)), itens };
}

// Os eurodólares que um personagem já prometeu nas outras trocas da wiki ainda abertas (o que sobra para a nova).
export function ebPrometidos(trocas, personagem, { menos = '' } = {}) {
  let soma = 0;
  for (const troca of trocas) {
    if (troca.id === menos || FINAIS.includes(troca.estado)) continue;
    const lado = ladoDoAtor(troca, personagem);
    if (lado) soma += Number(troca.lados[lado].oferta.eb) || 0;
  }
  return soma;
}

// Os itens que um personagem já ofereceu nas outras trocas da wiki ainda abertas (reservados: não entram noutra, e a fila
// do inventário não os mexe).
export function itensReservados(trocas, personagem, { menos = '' } = {}) {
  const reservados = new Set();
  for (const troca of trocas) {
    if (troca.id === menos || FINAIS.includes(troca.estado)) continue;
    const lado = ladoDoAtor(troca, personagem);
    if (lado) for (const item of troca.lados[lado].oferta.itens) reservados.add(item.id);
  }
  return reservados;
}

// A troca da wiki como o Foundry a faz: os atores ligados no lugar dos personagens, já pronta (os dois aceitaram a mesma
// versão na wiki), com os itens e os eb de cada lado. A conferência é a do executor, com os itens de verdade.
export function trocaDaWikiNoFoundry(daWiki, { a, b, criador = '', agora = 0 }) {
  const troca = novaTroca({ id: daWiki.id, a, b, criador, agora });
  for (const lado of LADOS) troca.lados[lado].oferta = ofertaLimpa(daWiki.lados?.[lado]?.oferta);
  troca.estado = 'pronta';
  troca.origem = 'wiki';
  for (const lado of LADOS) { troca.lados[lado].travou = 0; troca.lados[lado].fechou = 0; }
  return troca;
}

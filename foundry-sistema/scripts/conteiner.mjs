// O contêiner (o container do CORE 0.92.4): levar um item de um ator para outro (arrastar entre as fichas, pegar do
// saque ou do esconderijo), pegar com quem a ficha troca e a trava (o jogador só move o token do contêiner com a
// permissão "Mover o contêiner", o players-move do CORE).
import { SISTEMA, TIPOS_QUE_A_LOJA_COMPRA } from './config.mjs';
import { conteudoDaMochila, copiaDaMochilaCheia, copiaDeDentro, mochilaDoLugar, mochilaNasCostas } from './compartilhado/regras-grade.mjs';
import { temGrade } from './regras-grade-ator.mjs';
import { custoDaCompra, EMPILHAVEIS, ofertaDaLoja, quantidadeDe } from './regras.mjs';
import { mesmaPilha } from './regras-inventario.mjs';
import { naFilaDoInventario, upgradesDaPilha } from './pilhas.mjs';

// O item e tudo o que está instalado nele, nos andares de baixo (o upgrade na arma, a arma no veículo, o programa no
// deck, a opção na fundação), e o que está dentro da mochila, com o que está instalado em cada um (o C161).
const dentroDe = item => (item.parent ? conteudoDaMochila(item, item.parent.items.contents) : []);
function arvoreDe(item) {
  const ator = item.parent;
  const arvore = [item, ...dentroDe(item)];
  for (let i = 0; i < arvore.length; i++) arvore.push(...(ator?.items.filter(outro => outro.system.instaladoEm === arvore[i].id) ?? []));
  return arvore;
}
// A linha da pergunta de apagar a mochila com coisas: elas ficam na ficha.
export const avisoDaMochila = item => {
  const dentro = dentroDe(item);
  return dentro.length ? `<p class="dica">O que está dentro fica, em "Para organizar": ${dentro.map(outro => foundry.utils.escapeHTML(outro.name)).join(', ')}.</p>` : '';
};
// A loja é uma vitrine, sem grade: a mochila se vende vazia.
export function motivoDaMochilaCheia(item, destino) {
  return destino?.type === 'conteiner' && !temGrade(destino) && dentroDe(item).length ? `${item.name} tem coisas dentro: esvazie antes de pôr na loja.` : '';
}

// Leva o item (com o que está instalado nele) para o destino, como o CORE quando um item vai de uma ficha para outra:
// cria no destino e tira da origem. O item em pilha (regras.EMPILHAVEIS) soma no mesmo item do destino (o tipo e o
// nome), e "quantidade" leva só uma parte da pilha. Com manterNaOrigem (o estoque infinito, ou o item que veio do
// diretório ou de um compêndio), a origem fica como estava. O que chega vem guardado (equipada = false): quem recebe
// equipa pela conferência das mãos. O cyberware instalado não sai (como no CORE): desinstale antes. A mochila vai com o que
// está dentro (o C161), e chega nas costas, se quem recebe não tem outra nelas.
export function levarItem(item, destino, opcoes = {}) {
  return naFilaDoInventario([item.parent, destino], () => transferirItem(item, destino, opcoes));
}
async function transferirItem(item, destino, { quantidade = null, manterNaOrigem = false } = {}) {
  const origem = item.parent ?? null;
  if (!destino.isOwner || origem?.uuid === destino.uuid) return null;
  if (origem && !origem.items.has(item.id)) return null;
  if (item.type === 'cyberware' && item.system.instalado) { ui.notifications.warn(`${item.name}: cyberware instalado não sai da ficha; desinstale antes.`); return null; }
  if (origem && !manterNaOrigem && !origem.isOwner) { ui.notifications.warn(`${item.name}: sem permissão para tirar da ficha de ${origem.name}.`); return null; }
  const cheia = motivoDaMochilaCheia(item, destino);
  if (cheia) { ui.notifications.warn(cheia); return null; }
  const pilha = quantidadeDe(item.type, item.system);
  if (quantidade !== null && (!EMPILHAVEIS.includes(item.type) || !Number.isSafeInteger(quantidade) || quantidade < 1 || quantidade > pilha)) {
    ui.notifications.warn('Escolha uma quantidade inteira disponível na pilha.'); return null;
  }
  const parte = quantidade !== null && quantidade < pilha;
  const levar = parte ? quantidade : pilha;
  const arvore = parte ? [item] : arvoreDe(item);
  const dentro = parte ? [] : dentroDe(item);
  // O CORE examina só o primeiro homônimo, mesmo quando a condição dos upgrades o impede de juntar.
  const candidato = destino.items.find(outro => outro.type === item.type && outro.name === item.name);
  const mesmo = candidato && !dentro.length && mesmaPilha(item, { type: candidato.type, name: candidato.name, upgrades: upgradesDaPilha(candidato) }) ? candidato : null;
  const originais = arvore.map(parteDaArvore => parteDaArvore.toObject());
  const quantidadeAnterior = mesmo?.system.quantidade;
  let criado, dados = [], retirando = false;
  try {
    if (mesmo) {
      const novaQuantidade = quantidadeAnterior + levar;
      if (!Number.isSafeInteger(novaQuantidade)) throw new Error('A quantidade da pilha excede o limite seguro.');
      await mesmo.update({ 'system.quantidade': novaQuantidade });
      if (destino.items.get(mesmo.id)?.system.quantidade !== novaQuantidade) throw new Error('Não foi possível somar os itens na pilha do destino.');
      criado = mesmo;
    } else {
      // Ids novos, com a montagem (o instaladoEm) apontando para eles; o item de cima sai do que o segurava na origem.
      const ids = new Map(arvore.map(parteDaArvore => [parteDaArvore.id, foundry.utils.randomID()]));
      const dona = ids.get(item.id);
      dados = arvore.map((parteDaArvore, i) => {
        const d = parteDaArvore.inCompendium ? game.items.fromCompendium(parteDaArvore, { clearFolder: true }) : parteDaArvore.toObject();
        d._id = ids.get(parteDaArvore.id);
        if ('instaladoEm' in d.system) d.system.instaladoEm = i === 0 ? '' : ids.get(d.system.instaladoEm) ?? '';
        if ('equipada' in d.system) d.system.equipada = false;
        if (i === 0 && EMPILHAVEIS.includes(item.type)) d.system.quantidade = levar;
        if (dentro.length) {
          // A arma dentro da mochila acha a munição que veio junto.
          if (ids.has(d.system.carregada)) d.system.carregada = ids.get(d.system.carregada);
          if (dentro.includes(parteDaArvore)) return copiaDeDentro(d, dona);
          if (i === 0 && destino.type === 'personagem') return copiaDaMochilaCheia(d, { costasLivres: !mochilaNasCostas(destino.items.contents) });
        // O que sai de uma mochila guardada para a mão de outro chega com ele, e não no esconderijo dele.
        } else if (i === 0 && destino.type === 'personagem' && mochilaDoLugar(parteDaArvore.getFlag(SISTEMA, 'grade')?.lugar) && 'uso' in d.system) d.system.uso = 'carregando';
        return d;
      });
      const criados = await destino.createEmbeddedDocuments('Item', dados, { keepId: true });
      criado = destino.items.get(dados[0]._id);
      if (criados.length !== dados.length || dados.some(d => !destino.items.has(d._id))) throw new Error('Não foi possível criar todos os itens no destino.');
    }
    if (origem && !manterNaOrigem) {
      // Consumo ou outro cliente podem mudar o estoque enquanto o destino aguarda o servidor.
      const atual = origem.items.get(item.id);
      if (!atual || quantidadeDe(atual.type, atual.system) !== pilha) throw new Error('O estoque da origem mudou; confira a quantidade antes de transferir novamente.');
      retirando = true;
      if (parte) {
        await atual.update({ 'system.quantidade': pilha - levar });
        if (origem.items.get(item.id)?.system.quantidade !== pilha - levar) throw new Error('Não foi possível retirar a quantidade da origem.');
      } else {
        await origem.deleteEmbeddedDocuments('Item', originais.map(d => d._id));
        if (originais.some(d => origem.items.has(d._id))) throw new Error('Não foi possível retirar todos os itens da origem.');
      }
    }
    return criado;
  } catch (erro) {
    // Uma remoção pode ter apagado só parte da árvore: recupere a origem antes de desfazer a cópia.
    if (retirando) {
      const faltantes = originais.filter(d => !origem.items.has(d._id));
      if (faltantes.length) await origem.createEmbeddedDocuments('Item', faltantes, { keepId: true });
      if (originais.some(d => !origem.items.has(d._id))) throw new Error('Não foi possível restaurar a origem; os itens do destino foram mantidos.', { cause: erro });
      if (parte && origem.items.get(item.id).system.quantidade !== pilha) {
        await origem.updateEmbeddedDocuments('Item', [{ _id: item.id, 'system.quantidade': pilha }]);
        if (origem.items.get(item.id)?.system.quantidade !== pilha) throw new Error('Não foi possível restaurar a quantidade da origem; os itens do destino foram mantidos.', { cause: erro });
      }
    }
    if (mesmo) {
      if (destino.items.get(mesmo.id)?.system.quantidade !== quantidadeAnterior) {
        await destino.updateEmbeddedDocuments('Item', [{ _id: mesmo.id, 'system.quantidade': quantidadeAnterior }]);
        if (destino.items.get(mesmo.id)?.system.quantidade !== quantidadeAnterior) throw new Error('Não foi possível desfazer a soma na pilha do destino.', { cause: erro });
      }
    } else {
      const ids = dados.filter(d => destino.items.has(d._id)).map(d => d._id);
      if (ids.length) await destino.deleteEmbeddedDocuments('Item', ids);
      if (ids.some(id => destino.items.has(id))) throw new Error('Não foi possível apagar os itens criados no destino.', { cause: erro });
    }
    throw erro;
  }
}

// Os personagens com quem o usuário pode trocar (o "Trocar com" do CORE): os dele; o do usuário vem primeiro.
export const parceirosDoUsuario = () => game.actors.filter(ator => ator.type === 'personagem' && ator.isOwner);

// Pegar ou comprar do contêiner (o "Pegar" e o "Comprar" do CORE, o _purchaseItem): o item vai para o personagem com
// quem a ficha troca, inteiro ou só uma parte da pilha (quantidade), e sai do contêiner, menos no estoque infinito. De
// graça (o saque, o esconderijo), só vai. Na loja, custa o preço (regras.custoDaCompra): sem o dinheiro, avisa e não vai;
// com ele, sai de quem compra e entra na loja, com a linha no extrato dos dois. Como no CORE, quem pega precisa ser dono
// do contêiner (todos os jogadores são, desde a criação).
// A conferência do dinheiro, a entrega e o pagamento vão juntos na fila do inventário dos dois (o C57, da auditoria de
// 2026-11-16): com dois cliques rápidos, a segunda compra conferia o saldo antes de a primeira descontar, e o saldo ficava
// negativo. Na fila, o item e o dinheiro são lidos de novo.
export async function pegarDoConteiner(conteiner, item, { para = null, quantidade = null } = {}) {
  if (!conteiner.isOwner) { ui.notifications.warn(`${conteiner.name}: sem permissão para mexer neste contêiner.`); return null; }
  if (!para) { ui.notifications.warn('Escolha com quem trocar: o personagem que recebe o item.'); return null; }
  if (!para.isOwner) { ui.notifications.warn(`${para.name}: sem permissão para pôr itens nesta ficha.`); return null; }
  return naFilaDoInventario([conteiner, para], async () => {
    const atual = conteiner.items.get(item.id);
    if (!atual) return null;
    const levar = quantidade ?? quantidadeDe(atual.type, atual.system);
    const custo = conteiner.system.permissoes.deGraca ? 0 : custoDaCompra(atual.type, atual.system, levar);
    if (custo > para.system.dinheiro) { ui.notifications.warn(`${para.name}: ${para.system.dinheiro}eb não pagam ${atual.name} (${custo}eb).`); return null; }
    const nome = `${levar > 1 ? `${levar}× ` : ''}${atual.name}`;
    // O transferirItem, e não o levarItem: este entraria na mesma fila, atrás desta tarefa, e esperaria para sempre.
    const criado = await transferirItem(atual, para, { quantidade, manterNaOrigem: conteiner.system.permissoes.estoqueInfinito });
    if (!criado || !custo) return criado;
    await para.mudarComExtrato('dinheiro', { acao: 'subtrair', valor: custo, motivo: `Comprou ${nome} em ${conteiner.name}` });
    await conteiner.mudarComExtrato('dinheiro', { acao: 'somar', valor: custo, motivo: `Vendeu ${nome} para ${para.name}` });
    return criado;
  });
}

// Vender para a loja (o _sellItemTo do CORE): o jogador arrasta o item da ficha dele para a loja, que oferece o preço da
// pilha vezes a porcentagem do tipo, até o dinheiro dela (regras.ofertaDaLoja). Aceita, a arma vai descarregada (as balas
// do pente voltam para a munição dela), o item vai com o que está instalado nele, e os eb saem da loja e entram na ficha,
// com a linha no extrato dos dois. Com o estoque infinito, a loja que já tem o item (pelo nome) não fica com outro.
export async function venderParaALoja(loja, item) {
  const vendedor = item.parent?.documentName === 'Actor' ? item.parent : null;
  if (!loja.isOwner || !vendedor?.isOwner) { ui.notifications.warn(`${item.name}: só se vende o que está na sua ficha.`); return null; }
  if (!loja.system.permissoes.vender) { ui.notifications.warn(`${loja.name}: esta loja não compra dos jogadores.`); return null; }
  const regra = TIPOS_QUE_A_LOJA_COMPRA.includes(item.type) ? loja.system.compra[item.type] : null;
  if (!regra?.compra) { ui.notifications.warn(`${loja.name}: esta loja não compra ${game.i18n.localize(`TYPES.Item.${item.type}`).toLowerCase()}.`); return null; }
  if (item.type === 'cyberware' && item.system.instalado) { ui.notifications.warn(`${item.name}: cyberware instalado não sai da ficha; desinstale antes.`); return null; }
  const cheia = motivoDaMochilaCheia(item, loja);
  if (cheia) { ui.notifications.warn(cheia); return null; }
  const quantidade = quantidadeDe(item.type, item.system);
  const nome = `${quantidade > 1 ? `${quantidade}× ` : ''}${item.name}`;
  const oferta = ofertaDaLoja(item.type, item.system, regra.porcentagem, loja.system.dinheiro);
  const esc = texto => foundry.utils.escapeHTML(String(texto));
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: `Vender para ${loja.name}` }, classes: [SISTEMA, 'vender-para-a-loja'], rejectClose: false,
    content: `<p>${esc(loja.name)} oferece <b>${oferta}eb</b> (${regra.porcentagem}%) por ${esc(nome)}.${oferta < ofertaDaLoja(item.type, item.system, regra.porcentagem, Infinity) ? ' É todo o dinheiro da loja.' : ''} Fechado?</p>`
  });
  if (!ok || !vendedor.items.has(item.id)) return null;
  if (item.type === 'arma' && item.system.pente.value && item.municaoCarregada) {
    await item.municaoCarregada.update({ 'system.quantidade': item.municaoCarregada.system.quantidade + item.system.pente.value });
    await item.update({ 'system.pente.value': 0, 'system.carregada': '' });
  }
  const repetido = loja.system.permissoes.estoqueInfinito && loja.items.some(outro => outro.type === item.type && outro.name === item.name);
  if (repetido) await vendedor.deleteEmbeddedDocuments('Item', arvoreDe(item).map(parte => parte.id));
  else if (!(await levarItem(item, loja))) return null;
  if (oferta) {
    await loja.mudarComExtrato('dinheiro', { acao: 'subtrair', valor: oferta, motivo: `Comprou ${nome} de ${vendedor.name}` });
    await vendedor.mudarComExtrato('dinheiro', { acao: 'somar', valor: oferta, motivo: `Vendeu ${nome} para ${loja.name}` });
  }
  return { oferta, nome };
}

// A trava: o jogador que tenta mover o token de um contêiner sem a permissão "Mover o contêiner" ganha o aviso, e o
// token fica onde está (o warn-on-moving-locked-container do CORE). O mestre move sempre.
export function registrarConteiner() {
  Hooks.on('preMoveToken', token => {
    if (token.actor?.type !== 'conteiner' || game.user.isGM || token.actor.system.permissoes.mover) return;
    ui.notifications.warn(`${token.name}: o contêiner está travado no lugar; só o mestre o move (a permissão "Mover o contêiner").`);
    return false;
  });
}

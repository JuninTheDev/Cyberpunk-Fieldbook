// O executor das trocas (o C120; o plano em foundry-sistema/trocas-plano/PLANO.md, seção 7): o plano da regra pura
// (compartilhado/regras-troca.mjs) nos atores de verdade. Quem chama é o mestre ativo (o jogador não muda a ficha do outro;
// o pedido chega pelo socket, no C121 e no C122).
//
// Tudo ou nada: o Foundry não tem transação entre documentos, então cada passo se confere logo depois, e o passo que
// falha desfaz os anteriores, na ordem inversa (como o transferirItem do contêiner, para uma árvore só). A ordem do plano
// deixa, no meio, os dois lados com o item, nunca nenhum. A troca roda na fila do inventário dos dois atores, e a
// conferência é refeita lá dentro, com os atores de agora (a lição do C57).
import { SISTEMA } from '../config.mjs';
import { naFilaDoInventario, upgradesDaPilha } from '../pilhas.mjs';
import { FLAG_DA_GRADE } from '../regras-grade-ator.mjs';
import { mesmaPilha } from '../regras-inventario.mjs';
import { conteudoDaMochila, EMPILHAVEIS, gradeDoItem, mochilaDoLugar } from '../compartilhado/regras-grade.mjs';
import { conferirTroca, LADOS, outroLado, planoDaTroca, quantidadeDoItem } from '../compartilhado/regras-troca.mjs';

// O ator como a regra pura o lê: os itens pelo toObject, com o id.
export const atorPuro = ator => ({ id: ator.id, nome: ator.name, dinheiro: Number(ator.system.dinheiro) || 0, itens: ator.items.map(item => ({ ...item.toObject(), id: item.id })) });

// O combate que já começou com o ator nele (o mesmo do C114).
export const estaEmCombate = ator => Boolean(game.combats?.some(combate => combate.started && combate.combatants.some(dele => dele.actorId === ator.id)));

// O que chega dentro de uma mochila que chega junto.
const vemDentro = (dados, itens) => { const dona = mochilaDoLugar(gradeDoItem(dados)?.lugar); return dona !== null && itens.some(outro => outro._id === dona); };

const falhou = mensagem => { throw new Error(mensagem); };

// Cada passo nos documentos: faz, confere e devolve o desfazer dele.
async function aplicar(atores, passo, motivos) {
  const ator = atores[passo.ator];
  if (passo.tipo === 'descarregar') {
    const arma = ator.items.get(passo.arma), municao = ator.items.get(passo.municao);
    if (!arma || !municao || arma.system.pente.value !== passo.balas) falhou(`${arma?.name ?? 'A arma'} mudou antes de descarregar.`);
    const quantidade = municao.system.quantidade;
    await ator.updateEmbeddedDocuments('Item', [{ _id: arma.id, 'system.pente.value': 0, 'system.carregada': '' }, { _id: municao.id, 'system.quantidade': quantidade + passo.balas }]);
    const descarregada = ator.items.get(arma.id)?.system;
    if (descarregada?.pente.value !== 0 || descarregada.carregada !== '' || ator.items.get(municao.id)?.system.quantidade !== quantidade + passo.balas) {
      await ator.updateEmbeddedDocuments('Item', [{ _id: arma.id, 'system.pente.value': passo.balas, 'system.carregada': municao.id }, { _id: municao.id, 'system.quantidade': quantidade }]);
      falhou(`Não foi possível descarregar ${arma.name}.`);
    }
    return { tipo: 'recarregar', ator: passo.ator, arma: arma.id, municao: municao.id, balas: passo.balas, quantidade };
  }
  if (passo.tipo === 'criar') {
    // Sem o lugar da grade de quem deu: a cópia ganha o primeiro lugar livre do uso em quem recebe (o aoCriar da grade). A
    // mochila cheia e o que está dentro dela (o C161) já vêm com o lugar certo da regra pura.
    const dados = passo.itens.filter(d => !ator.items.has(d._id)).map(d => {
      const copia = foundry.utils.deepClone(d);
      if (copia.flags?.[SISTEMA] && !vemDentro(d, passo.itens) && !conteudoDaMochila(d, passo.itens).length) delete copia.flags[SISTEMA][FLAG_DA_GRADE];
      return copia;
    });
    if (dados.length) await ator.createEmbeddedDocuments('Item', dados, { keepId: true });
    const ids = dados.map(d => d._id);
    if (passo.itens.some(d => !ator.items.has(d._id))) {
      const criados = ids.filter(id => ator.items.has(id));
      if (criados.length) await ator.deleteEmbeddedDocuments('Item', criados);
      falhou(`Não foi possível criar os itens em ${ator.name}.`);
    }
    return { tipo: 'apagarCriados', ator: passo.ator, ids };
  }
  if (passo.tipo === 'dinheiro') {
    const antes = Number(ator.system.dinheiro) || 0;
    if (antes + passo.delta < 0) falhou(`${ator.name} tem ${antes}eb; a troca pede ${-passo.delta}eb.`);
    await ator.mudarComExtrato('dinheiro', { acao: passo.delta > 0 ? 'somar' : 'subtrair', valor: Math.abs(passo.delta), motivo: motivos[passo.ator] ?? 'Troca' });
    if (ator.system.dinheiro !== antes + passo.delta) falhou(`Não foi possível mudar os eurodólares de ${ator.name}.`);
    return { tipo: 'dinheiro', ator: passo.ator, delta: -passo.delta };
  }
  if (passo.tipo === 'tirar') {
    const item = ator.items.get(passo.item);
    if (!item) falhou(`O item já não está com ${ator.name}.`);
    if (passo.quantidade) {
      const pilha = quantidadeDoItem(item);
      if (passo.quantidade >= pilha) falhou(`${item.name}: a pilha de ${ator.name} mudou.`);
      await item.update({ 'system.quantidade': pilha - passo.quantidade });
      if (ator.items.get(item.id)?.system.quantidade !== pilha - passo.quantidade) falhou(`Não foi possível tirar ${item.name} de ${ator.name}.`);
      return { tipo: 'devolverQuantidade', ator: passo.ator, item: item.id, quantidade: pilha };
    }
    const originais = passo.apagar.map(id => ator.items.get(id)?.toObject()).filter(Boolean);
    await ator.deleteEmbeddedDocuments('Item', originais.map(d => d._id));
    const desfazer = { tipo: 'recriar', ator: passo.ator, itens: originais };
    if (originais.some(d => ator.items.has(d._id))) {
      await desfazerPasso(atores, desfazer);
      falhou(`Não foi possível tirar ${item.name} de ${ator.name}.`);
    }
    return desfazer;
  }
  falhou(`Passo desconhecido: ${passo.tipo}`);
}

async function desfazerPasso(atores, desfazer) {
  const ator = atores[desfazer.ator];
  if (desfazer.tipo === 'recarregar') {
    await ator.updateEmbeddedDocuments('Item', [{ _id: desfazer.arma, 'system.pente.value': desfazer.balas, 'system.carregada': desfazer.municao }, { _id: desfazer.municao, 'system.quantidade': desfazer.quantidade }]);
    if (ator.items.get(desfazer.arma)?.system.pente.value !== desfazer.balas) falhou('Não foi possível recarregar a arma.');
  } else if (desfazer.tipo === 'apagarCriados') {
    const ids = desfazer.ids.filter(id => ator.items.has(id));
    if (ids.length) await ator.deleteEmbeddedDocuments('Item', ids);
    if (desfazer.ids.some(id => ator.items.has(id))) falhou(`Não foi possível apagar as cópias em ${ator.name}.`);
  } else if (desfazer.tipo === 'dinheiro') {
    const antes = Number(ator.system.dinheiro) || 0;
    await ator.mudarComExtrato('dinheiro', { acao: desfazer.delta > 0 ? 'somar' : 'subtrair', valor: Math.abs(desfazer.delta), motivo: 'Troca desfeita' });
    if (ator.system.dinheiro !== antes + desfazer.delta) falhou(`Não foi possível devolver os eurodólares de ${ator.name}.`);
  } else if (desfazer.tipo === 'devolverQuantidade') {
    await ator.updateEmbeddedDocuments('Item', [{ _id: desfazer.item, 'system.quantidade': desfazer.quantidade }]);
    if (ator.items.get(desfazer.item)?.system.quantidade !== desfazer.quantidade) falhou(`Não foi possível devolver a pilha de ${ator.name}.`);
  } else if (desfazer.tipo === 'recriar') {
    const faltam = desfazer.itens.filter(d => !ator.items.has(d._id));
    if (faltam.length) await ator.createEmbeddedDocuments('Item', faltam, { keepId: true });
    if (desfazer.itens.some(d => !ator.items.has(d._id))) falhou(`Não foi possível devolver os itens de ${ator.name}.`);
  }
}

// Executa a troca (ou o Entregar e o Pagar, que são uma troca com um lado vazio). Devolve { ok, motivo, desfeita }, e,
// feita, criados: [{ ator, id, quantidade }] (o que chegou a cada um, para o Desfazer do cartão):
// recusada pela conferência, nada muda; falhou no meio, desfaz e diz por quê (desfeita); se nem o desfazer volta tudo,
// desfeita: false e o motivo diz o que ficou.
// travarNoCombate: a troca dos dois lados trava em combate; o Entregar vale (a decisão 4: o mestre decide se custa a Ação).
// manter: os atores que dão sem perder (a banca de estoque infinito, o C124).
export function executarTroca(troca, { a, b }, { motivos = null, travarNoCombate = true, manter = [] } = {}) {
  if (!a || !b) return Promise.resolve({ ok: false, motivo: 'Faltam os personagens da troca.', desfeita: true });
  return naFilaDoInventario([a, b], async () => {
    const atores = { a: atorPuro(a), b: atorPuro(b) };
    const emCombate = travarNoCombate && (estaEmCombate(a) || estaEmCombate(b));
    const recusas = conferirTroca(troca, atores, { emCombate });
    if (recusas.length) return { ok: false, motivo: recusas.join(' '), desfeita: true };
    const plano = planoDaTroca(troca, atores, () => foundry.utils.randomID(), { manter });
    const documentos = { [a.id]: a, [b.id]: b };
    const nomes = { a: a.name, b: b.name };
    const texto = motivos ?? Object.fromEntries(LADOS.map(lado => [troca.lados[lado].ator, `Troca com ${nomes[outroLado(lado)]}`]));
    const desfazeres = [];
    try {
      for (const passo of plano) desfazeres.push(await aplicar(documentos, passo, texto));
    } catch (erro) {
      try {
        for (const desfazer of desfazeres.reverse()) await desfazerPasso(documentos, desfazer);
      } catch (erroAoDesfazer) {
        console.error(`${SISTEMA} | a troca não se desfez inteira`, erro, erroAoDesfazer);
        return { ok: false, motivo: `${erro.message} E não foi possível desfazer tudo: ${erroAoDesfazer.message} Confira as duas fichas.`, desfeita: false };
      }
      return { ok: false, motivo: `Nada foi trocado: ${erro.message}`, desfeita: true };
    }
    // Feita a troca: o que chegou, de cima (o que está instalado vai junto), com a quantidade que chegou, já junto da pilha
    // igual de quem recebe (o id passa a ser o da pilha).
    const criados = [];
    for (const passo of plano.filter(p => p.tipo === 'criar')) {
      const ids = new Set(passo.itens.map(d => d._id));
      for (const d of passo.itens.filter(d => !ids.has(d.system?.instaladoEm) && !vemDentro(d, passo.itens))) {
        const quantidade = quantidadeDoItem(documentos[passo.ator].items.get(d._id));
        criados.push({ ator: passo.ator, id: await juntarNaPilha(documentos[passo.ator], d._id), quantidade });
      }
    }
    return { ok: true, motivo: '', desfeita: false, criados };
  });
}

// A cópia empilhável junta com a pilha igual de quem recebe (o mesmo tipo e o mesmo nome, com os mesmos upgrades: a
// conferência do levarItem). Soma, confere e só então apaga a cópia; se o apagar falha, a soma volta. Devolve o id que
// ficou com as unidades.
async function juntarNaPilha(ator, id) {
  const copia = ator.items.get(id);
  if (!copia || !EMPILHAVEIS.includes(copia.type) || conteudoDaMochila(copia, ator.items.contents).length) return id;
  const candidato = ator.items.find(outro => outro.id !== id && outro.type === copia.type && outro.name === copia.name);
  if (!candidato || !mesmaPilha(copia, { type: candidato.type, name: candidato.name, upgrades: upgradesDaPilha(candidato) })) return id;
  const antes = candidato.system.quantidade, soma = antes + copia.system.quantidade;
  if (!Number.isSafeInteger(soma)) return id;
  try {
    await candidato.update({ 'system.quantidade': soma });
    if (ator.items.get(candidato.id)?.system.quantidade !== soma) return id;
    await ator.deleteEmbeddedDocuments('Item', [id]);
    if (!ator.items.has(id)) return candidato.id;
    await candidato.update({ 'system.quantidade': antes });
  } catch (erro) {
    console.error(`${SISTEMA} | a pilha não juntou`, erro);
    if (ator.items.has(id) && ator.items.get(candidato.id)?.system.quantidade === soma) await candidato.update({ 'system.quantidade': antes });
  }
  return id;
}

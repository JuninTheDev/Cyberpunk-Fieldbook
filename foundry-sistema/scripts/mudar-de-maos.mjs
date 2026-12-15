// Levar itens de vários atores para um só, tudo ou nada (o C152, o saque da cena; o C154, a revista): o plano é da regra pura
// (regras-saque.planoDeMudanca). Cria no destino (um ator que já existe, ou um contêiner novo), confere, e só então tira das
// origens; se a retirada falha no meio, devolve o que saiu e apaga o que criou. Só o mestre.
import { SISTEMA } from './config.mjs';
import { naFilaDoInventario } from './pilhas.mjs';
import { planoDeMudanca } from './regras-saque.mjs';

const falhou = texto => { throw new Error(texto); };

// origens: [{ ator, itens: [ids] }]; destino: o ator, ou criar(novos): os dados do ator novo. Devolve { ok, motivo, destino }.
export function mudarDeMaos({ origens, destino = null, criar = null, ...opcoes }) {
  if (!game.user.isGM) return Promise.resolve({ ok: false, motivo: 'Só o mestre faz isso.', destino: null });
  return naFilaDoInventario([...origens.map(origem => origem.ator), destino], async () => {
    for (const { ator, itens } of origens) {
      if (itens.some(id => !ator.items.has(id))) return { ok: false, motivo: `Os itens de ${ator.name} mudaram: confira de novo.`, destino: null };
    }
    const { novos, tirar } = planoDeMudanca(origens.map(({ ator, itens }) => ({ id: ator.uuid, itens: ator.items.map(item => item.toObject()), escolhidos: itens })), { novoId: () => foundry.utils.randomID(), ...opcoes });
    if (!novos.length) return { ok: false, motivo: 'Nenhum item escolhido.', destino: null };
    let alvo = destino;
    const tirados = [];
    try {
      if (alvo) await alvo.createEmbeddedDocuments('Item', novos, { keepId: true });
      else alvo = await Actor.implementation.create({ ...criar(novos), items: novos }, { keepEmbeddedIds: true });
      if (!alvo || novos.some(dados => !alvo.items.has(dados._id))) falhou('nem todos os itens chegaram.');
      for (const { ator } of origens) {
        const ids = tirar[ator.uuid].filter(id => ator.items.has(id));
        tirados.push({ ator, dados: ids.map(id => ator.items.get(id).toObject()) });
        await ator.deleteEmbeddedDocuments('Item', ids);
        if (ids.some(id => ator.items.has(id))) falhou(`os itens de ${ator.name} não saíram.`);
      }
      return { ok: true, motivo: '', destino: alvo };
    } catch (erro) {
      console.error(`${SISTEMA} | mudar de mãos`, erro);
      for (const { ator, dados } of tirados) {
        const faltam = dados.filter(item => !ator.items.has(item._id));
        if (faltam.length) await ator.createEmbeddedDocuments('Item', faltam, { keepId: true });
      }
      if (alvo && !destino) await alvo.delete();
      else if (alvo) await alvo.deleteEmbeddedDocuments('Item', novos.map(dados => dados._id).filter(id => alvo.items.has(id)));
      return { ok: false, motivo: `Nada mudou de mãos: ${erro.message}`, destino: null };
    }
  });
}

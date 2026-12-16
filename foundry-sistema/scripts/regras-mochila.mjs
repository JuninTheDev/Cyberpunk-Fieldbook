// A mochila criada no Foundry (o C160; decisão do usuário, 2026-12-16), a parte pura: o campo Mochila da ficha do equipamento
// e o item novo do "Criar item > Mochila". Qualquer equipamento vira mochila pelo tamanho gravado nele (a flag mochila).
import { SISTEMA } from './config.mjs';
import { conteudoDaMochila, ehCarryall, LADO_DA_MOCHILA, medidaDoTamanho, tamanhoDaMochila, TAMANHOS_DA_MOCHILA } from './compartilhado/regras-grade.mjs';
import { nomeDoItemNovo } from './regras-inventario.mjs';

const NOMES = { P: 'Pequena', M: 'Média', G: 'Grande' };
export const PROPRIA = 'propria';

// Os dados do item novo: a mochila é um equipamento com o tamanho gravado; o resto, só o tipo.
export const ehTipoMochila = tipo => tipo === 'mochila';
export const dadosDoItemNovo = (tipo, rotulo) => (ehTipoMochila(tipo)
  ? { name: 'Mochila nova', type: 'equipamento', flags: { [SISTEMA]: { mochila: 'P' } } } : { name: nomeDoItemNovo(tipo, rotulo), type: tipo });

// O campo da ficha: { opcoes, escolhido, propria: { l, a } ou null, medida, limite, dentro: [nomes] }. item: o da regra
// (itemNaRegra); itens: os do mesmo dono, com o qtd. A que é mochila pelo catálogo ou pelo nome não tem o "Não é mochila".
export function campoDaMochila(item, itens = []) {
  if (item?.type !== 'equipamento') return null;
  const tamanho = ehCarryall(item) ? tamanhoDaMochila(item) : '';
  const medida = tamanho ? medidaDoTamanho(tamanho) : null;
  const fixa = ehCarryall({ ...item, mochila: null });
  return {
    opcoes: { ...(fixa ? {} : { '': 'Não é mochila' }), ...Object.fromEntries(Object.entries(TAMANHOS_DA_MOCHILA).map(([id, { l, a }]) => [id, `${NOMES[id]} (${l}×${a})`])), [PROPRIA]: 'Tamanho próprio' },
    escolhido: !tamanho || Object.hasOwn(TAMANHOS_DA_MOCHILA, tamanho) ? tamanho : PROPRIA,
    propria: tamanho && !Object.hasOwn(TAMANHOS_DA_MOCHILA, tamanho) ? medida : null,
    medida, limite: LADO_DA_MOCHILA,
    dentro: medida ? conteudoDaMochila(item, itens).map(outro => (Number(outro.qtd) > 1 ? `${outro.qtd}× ${outro.name}` : outro.name)) : []
  };
}

// O que a ficha grava: o tamanho novo, null (deixou de ser mochila) ou undefined (nada mudou). pedido: { tamanho, l, a }, os
// campos do formulário. O tamanho próprio começa no de agora, e fica dentro do limite.
export function mudancaDaMochila(item, pedido) {
  if (!pedido || typeof pedido.tamanho !== 'string') return undefined;
  const agora = ehCarryall(item) ? tamanhoDaMochila(item) : '';
  const lado = (valor, qual) => Math.max(1, Math.min(LADO_DA_MOCHILA[qual], Math.trunc(Number(valor)) || (medidaDoTamanho(agora) ?? TAMANHOS_DA_MOCHILA.P)[qual]));
  const novo = pedido.tamanho === PROPRIA ? `${lado(pedido.l, 'l')}x${lado(pedido.a, 'a')}` : pedido.tamanho;
  if (novo === agora || (novo && !medidaDoTamanho(novo))) return undefined;
  return novo || null;
}

// A mochila média e a grande (o C115): a regra da casa da mesa (o usuário deixou comigo o preço e o tamanho: "Vc decide").
// O CORE só tem o Carryall (20eb, Everyday), a mochila P; a M e a G são o mesmo Carryall, com outro nome, outro preço e
// outro tamanho nas costas: 50eb (Costly) e 100eb (Premium). O tamanho da grade vem da regra
// (scripts/compartilhado/regras-grade.mjs: TAMANHOS_DA_MOCHILA, MOCHILAS_DO_CATALOGO), e a loja as vende pelo loja-do-14.mjs.
// Uso: chamado por build/conteudo.mjs, depois dos itens do CORE.
import { MOCHILAS_DO_CATALOGO, TAMANHOS_DA_MOCHILA } from '../scripts/compartilhado/regras-grade.mjs';

const SISTEMA = 'cpr-fieldbook';
export const LIVRO_DAS_MOCHILAS = 'Regra da casa (Night City Fieldbook)';

export const MOCHILAS_DA_CASA = [
  { id: 'casa:carryall-media', nome: 'Carryall (média)', preco: 50, texto: 'Mochila média de náilon resistente, de viagem ou de trabalho' },
  { id: 'casa:carryall-grande', nome: 'Carryall (grande)', preco: 100, texto: 'Mochilão de expedição, com armação e alças acolchoadas' }
];

// Os itens das mochilas da casa, feitos do Carryall do CORE (itens['core_gear:carryall']).
export function converterMochilas(itens) {
  const base = itens['core_gear:carryall'];
  if (!base) throw new Error('O Carryall do CORE (core_gear:carryall) não está no catálogo: as mochilas da casa saem dele.');
  const resultado = {};
  for (const { id, nome, preco, texto } of MOCHILAS_DA_CASA) {
    const mochila = MOCHILAS_DO_CATALOGO[id];
    const { l, a } = TAMANHOS_DA_MOCHILA[mochila];
    const item = structuredClone(base);
    item.name = nome;
    item.system.preco = preco;
    item.system.descricao = `<p>${texto}. Nas costas, uma mochila de ${l}×${a} quadrados.</p>`;
    item.system.fonte = { livro: LIVRO_DAS_MOCHILAS, pagina: 0 };
    item.flags = { [SISTEMA]: { catalogo: id, mochila, origem: { fonte: 'wiki', livro: LIVRO_DAS_MOCHILAS } } };
    resultado[id] = item;
  }
  return resultado;
}

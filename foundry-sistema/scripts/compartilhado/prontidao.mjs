// O quadro de prontidão do inventário (o C133): o que importa ao arrumar antes de sair. Cada arma que vai junto (o uso
// equipado ou carregando, pelo lugar dela na grade) com o pente, a munição carregada, a munição compatível à mão e a
// guardada, as recargas e o aviso da que fica sem munição. Puro (sem o game): serve à ficha do Foundry e à da wiki, com os
// itens do modelo da grade-ui (id, name, tipo ou type, qtd, grade, detalhe e compat).
import { usoDoLugar } from './regras-grade.mjs';

const esc = texto => String(texto ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tipoDe = item => item?.tipo ?? item?.type ?? '';
const qtdDe = item => Math.max(0, Number(item?.qtd) || 0);

// À mão: o que vai com o personagem (o corpo, o coldre, as costas, os bolsos, o cinto, a mochila). O esconderijo, o
// porta-malas e "Para organizar" (o item ainda sem lugar) não.
export function estaAMao(lugar) {
  return Boolean(lugar) && lugar !== 'organizar' && usoDoLugar(lugar) !== 'guardado';
}

// A munição serve na arma? A mesma conta do municaoCompativel do documento: o tipo que a arma aceita (nenhum: qualquer
// um) e, na que só aceita a Smart melhorada, só essa. arma e municao: o compat de cada um (o compatDoItem).
export function municaoServe(arma, municao) {
  if (!arma || !municao) return false;
  const aceita = arma.aceita ?? [];
  return (!aceita.length || aceita.includes(municao.calibre)) && (!arma.soSmart || Boolean(municao.smart));
}

// A ordem das armas no quadro: as mãos, o coldre e as costas primeiro; o resto na ordem dos itens.
const ORDEM = ['corpo:maoPrincipal', 'corpo:maoSecundaria', 'coldre', 'costas'];
const posicao = lugar => (ORDEM.includes(lugar) ? ORDEM.indexOf(lugar) : ORDEM.length);

// O resumo: { armas: [{ id, nome, lugar, pente, municao, aMao, guardada, recargas, aviso }], paraOrganizar }. A arma sem
// pente (a corpo a corpo, a arremessável) vem com o pente null e nada de munição. O aviso: 'vazia' (o pente vazio e nada
// à mão), 'sem-reserva' (só o que está no pente) ou null. lugares: os do modelo, para o nome do lugar.
export function prontidaoDoInventario(itens = [], lugares = []) {
  const nomeDo = id => lugares.find(lugar => lugar.id === id)?.nome ?? id;
  const municoes = itens.filter(item => tipoDe(item) === 'municao' && item.compat && qtdDe(item) > 0);
  const armas = itens
    .map((item, indice) => ({ item, indice }))
    .filter(({ item }) => tipoDe(item) === 'arma' && estaAMao(item.grade?.lugar))
    .sort((a, b) => posicao(a.item.grade.lugar) - posicao(b.item.grade.lugar) || a.indice - b.indice)
    .map(({ item }) => {
      const base = { id: item.id, nome: item.name ?? '', lugar: nomeDo(item.grade.lugar) };
      const pente = item.detalhe?.pente ?? null;
      if (!pente || !(Number(pente.max) > 0)) return { ...base, pente: null, municao: '', aMao: 0, guardada: 0, recargas: 0, aviso: null };
      const servem = municoes.filter(municao => municaoServe(item.compat, municao.compat));
      const aMao = servem.filter(municao => estaAMao(municao.grade?.lugar)).reduce((soma, municao) => soma + qtdDe(municao), 0);
      const guardada = servem.filter(municao => !estaAMao(municao.grade?.lugar)).reduce((soma, municao) => soma + qtdDe(municao), 0);
      const atual = Number(pente.atual) || 0;
      return {
        ...base, pente: { atual, max: Number(pente.max) }, municao: item.detalhe?.municao ?? '', aMao, guardada,
        recargas: Math.floor(aMao / Number(pente.max)), aviso: aMao ? null : atual ? 'sem-reserva' : 'vazia'
      };
    });
  return { armas, paraOrganizar: itens.filter(item => item.grade?.lugar === 'organizar').length };
}

const AVISOS = { vazia: 'Sem munição: o pente vazio e nada à mão', 'sem-reserva': 'Sem recarga à mão: só o que está no pente' };
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// O HTML do quadro (a mesma marcação nas duas fichas; o grade.css o desenha).
export function htmlDaProntidao({ armas = [], paraOrganizar = 0 } = {}) {
  const linha = arma => {
    const classe = ['grade-pronta', arma.pente ? '' : 'corpo-a-corpo', arma.aviso ?? ''].filter(Boolean).join(' ');
    const partes = [`<b class="nome">${esc(arma.nome)}</b>`, `<span class="onde">${esc(arma.lugar)}</span>`];
    if (!arma.pente) partes.push('<span class="reserva">Sem pente</span>');
    else {
      partes.push(`<span class="pente" aria-label="Pente: ${arma.pente.atual} de ${arma.pente.max}">${arma.pente.atual}/${arma.pente.max}</span>`);
      if (arma.municao) partes.push(`<span class="carregada">${esc(arma.municao)}</span>`);
      if (arma.aMao) partes.push(`<span class="reserva">${arma.aMao} à mão · ${plural(arma.recargas, 'recarga', 'recargas')}</span>`);
      if (arma.guardada) partes.push(`<span class="guardada">+${arma.guardada} guardada${arma.guardada === 1 ? '' : 's'}</span>`);
      if (arma.aviso) partes.push(`<span class="aviso">${AVISOS[arma.aviso]}</span>`);
    }
    return `<li class="${classe}" data-item-id="${esc(arma.id)}">${partes.join('')}</li>`;
  };
  const lista = armas.length ? `<ul class="grade-prontas">${armas.map(linha).join('')}</ul>` : '<p class="grade-prontidao-vazio">Nenhuma arma à mão.</p>';
  const organizar = paraOrganizar ? `<p class="grade-prontidao-organizar">${plural(paraOrganizar, 'item', 'itens')} para organizar</p>` : '';
  return `<div class="grade-prontidao"><div class="titulo">PRONTIDÃO<span>${plural(armas.length, 'ARMA', 'ARMAS')} À MÃO</span></div>${lista}${organizar}</div>`;
}

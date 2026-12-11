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

// O nome curto do tipo de munição (o C142): o que está entre parênteses ("Heavy Pistol (Armor-Piercing)" → "Armor-Piercing");
// sem parênteses, o nome inteiro.
export const rotuloDaMunicao = nome => /\(([^()]+)\)\s*$/.exec(String(nome ?? ''))?.[1] ?? String(nome ?? '');
// Os consumíveis à mão (o C141): as drogas e as granadas que vão com o personagem, somadas pelo nome.
const ehConsumivel = item => tipoDe(item) === 'droga' || (tipoDe(item) === 'municao' && item.compat?.calibre === 'grenade');
// Soma por nome: [{ nome, qtd }], na ordem em que aparecem.
function somarPorNome(itens, nomeDe) {
  const somas = [];
  for (const item of itens) {
    const nome = nomeDe(item);
    const soma = somas.find(outra => outra.nome === nome);
    if (soma) soma.qtd += qtdDe(item); else somas.push({ nome, qtd: qtdDe(item) });
  }
  return somas.filter(soma => soma.qtd > 0);
}

// O resumo: { armas: [{ id, nome, lugar, pente, municao, aMao, guardada, recargas, aviso, porTipo, servem }], consumiveis,
// paraOrganizar }. A arma sem pente (a corpo a corpo, a arremessável) vem com o pente null e nada de munição. O aviso:
// 'vazia' (o pente vazio e nada à mão), 'sem-reserva' (só o que está no pente) ou null. porTipo (o C142): a munição à mão
// por tipo, [{ nome, qtd }]. servem (o C140): onde está a munição que serve, à mão ou guardada, [{ id, qtd, lugar }].
// consumiveis (o C141): [{ nome, qtd }]. lugares: os do modelo, para o nome do lugar.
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
      if (!pente || !(Number(pente.max) > 0)) return { ...base, pente: null, municao: '', aMao: 0, guardada: 0, recargas: 0, aviso: null, porTipo: [], servem: [] };
      const servem = municoes.filter(municao => municaoServe(item.compat, municao.compat));
      const aMao = servem.filter(municao => estaAMao(municao.grade?.lugar)).reduce((soma, municao) => soma + qtdDe(municao), 0);
      const guardada = servem.filter(municao => !estaAMao(municao.grade?.lugar)).reduce((soma, municao) => soma + qtdDe(municao), 0);
      const atual = Number(pente.atual) || 0;
      return {
        ...base, pente: { atual, max: Number(pente.max) }, municao: item.detalhe?.municao ?? '', aMao, guardada,
        recargas: Math.floor(aMao / Number(pente.max)), aviso: aMao ? null : atual ? 'sem-reserva' : 'vazia',
        porTipo: somarPorNome(servem.filter(municao => estaAMao(municao.grade?.lugar)), municao => rotuloDaMunicao(municao.name)),
        servem: servem.filter(municao => municao.grade?.lugar).map(municao => ({ id: municao.id, qtd: qtdDe(municao), lugar: nomeDo(municao.grade.lugar) }))
      };
    });
  const consumiveis = somarPorNome(itens.filter(item => ehConsumivel(item) && estaAMao(item.grade?.lugar)), item => item.name ?? '');
  return { armas, consumiveis, paraOrganizar: itens.filter(item => item.grade?.lugar === 'organizar').length };
}

const AVISOS = { vazia: 'Sem munição: o pente vazio e nada à mão', 'sem-reserva': 'Sem recarga à mão: só o que está no pente' };
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// O HTML do quadro (a mesma marcação nas duas fichas; o grade.css o desenha). recarregar (o C139): o botão ↻ na arma
// com o pente incompleto e munição à mão (a ficha do Foundry, pela ação "recarregar" dela; a wiki não recarrega).
export function htmlDaProntidao({ armas = [], consumiveis = [], paraOrganizar = 0 } = {}, { recarregar = false } = {}) {
  const linha = arma => {
    const classe = ['grade-pronta', arma.pente ? '' : 'corpo-a-corpo', arma.aviso ?? ''].filter(Boolean).join(' ');
    const partes = [`<b class="nome">${esc(arma.nome)}</b>`, `<span class="onde">${esc(arma.lugar)}</span>`];
    if (!arma.pente) partes.push('<span class="reserva">Sem pente</span>');
    else {
      partes.push(`<span class="pente" aria-label="Pente: ${arma.pente.atual} de ${arma.pente.max}">${arma.pente.atual}/${arma.pente.max}</span>`);
      if (arma.municao) partes.push(`<span class="carregada">${esc(arma.municao)}</span>`);
      if (arma.aMao) partes.push(`<span class="reserva">${arma.aMao} à mão · ${plural(arma.recargas, 'recarga', 'recargas')}</span>`);
      // Mais de um tipo à mão (o C142): cada um, porque a recarga usa um tipo só.
      if ((arma.porTipo ?? []).length > 1) partes.push(`<span class="tipos">${arma.porTipo.map(tipo => `${tipo.qtd} ${esc(tipo.nome)}`).join(' · ')}</span>`);
      if (arma.guardada) partes.push(`<span class="guardada">+${arma.guardada} guardada${arma.guardada === 1 ? '' : 's'}</span>`);
      if (arma.aviso) partes.push(`<span class="aviso">${AVISOS[arma.aviso]}</span>`);
    }
    // Onde está a munição que serve (o C140): o botão acende os itens na grade, e a linha diz os lugares.
    const servem = arma.servem ?? [];
    const onde = somarPorNome(servem.map(municao => ({ ...municao, name: municao.lugar })), municao => municao.name);
    if (servem.length) partes.push(`<span class="servem" hidden>Munição que serve: ${onde.map(lugar => `${lugar.qtd} em ${esc(lugar.nome)}`).join(' · ')}</span>`);
    const botoes = [
      servem.length ? `<button type="button" class="acender" data-acender aria-pressed="false" aria-label="Mostrar na grade a munição de ${esc(arma.nome)}" title="Onde está a munição">⌖</button>` : '',
      recarregar && arma.pente && arma.pente.atual < arma.pente.max && arma.aMao > 0 ? `<button type="button" class="recarregar" data-action="recarregar" aria-label="Recarregar ${esc(arma.nome)}" data-tooltip="Recarregar">↻</button>` : ''
    ].join('');
    if (botoes) partes.push(`<span class="botoes">${botoes}</span>`);
    return `<li class="${classe}" data-item-id="${esc(arma.id)}"${servem.length ? ` data-servem="${esc(servem.map(municao => municao.id).join(' '))}"` : ''}>${partes.join('')}</li>`;
  };
  const lista = armas.length ? `<ul class="grade-prontas">${armas.map(linha).join('')}</ul>` : '<p class="grade-prontidao-vazio">Nenhuma arma à mão.</p>';
  const organizar = paraOrganizar ? `<p class="grade-prontidao-organizar">${plural(paraOrganizar, 'item', 'itens')} para organizar</p>` : '';
  // As drogas e as granadas à mão (o C141), numa linha.
  const aMao = consumiveis.length ? `<p class="grade-prontidao-consumiveis"><b>À mão:</b> ${consumiveis.map(item => `${item.qtd} ${esc(item.nome)}`).join(' · ')}</p>` : '';
  return `<div class="grade-prontidao"><div class="titulo">PRONTIDÃO<span>${plural(armas.length, 'ARMA', 'ARMAS')} À MÃO</span></div>${lista}${aMao}${organizar}</div>`;
}

// O botão ⌖ do quadro (o C140): acende na grade (raiz) a munição que serve na arma (o atributo data-serve no item), e
// mostra os lugares; de novo, apaga. Um por vez. quadro: o elemento com o HTML do quadro.
export function ligarProntidao(quadro, raiz) {
  if (!quadro) return;
  quadro.onclick = evento => {
    const botao = evento.target.closest?.('[data-acender]');
    if (!botao) return;
    const ligar = botao.getAttribute('aria-pressed') !== 'true';
    for (const outro of quadro.querySelectorAll('[data-acender][aria-pressed="true"]')) {
      outro.setAttribute('aria-pressed', 'false');
      outro.closest('li')?.querySelector('.servem')?.setAttribute('hidden', '');
    }
    for (const el of raiz?.querySelectorAll('.grade-item[data-serve]') ?? []) el.removeAttribute('data-serve');
    if (!ligar) return;
    const linha = botao.closest('[data-servem]');
    botao.setAttribute('aria-pressed', 'true');
    linha?.querySelector('.servem')?.removeAttribute('hidden');
    const ids = new Set((linha?.dataset.servem ?? '').split(' ').filter(Boolean));
    for (const el of raiz?.querySelectorAll('.grade-item[data-item-id]') ?? []) if (ids.has(el.dataset.itemId)) el.setAttribute('data-serve', '');
  };
}

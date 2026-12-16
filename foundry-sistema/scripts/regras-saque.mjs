// O saque da cena (o C152; a escolha 14B do usuário, 2026-12-15), a parte pura: o que um NPC derrotado deixa para trás, e o
// plano que leva os itens de vários atores para um só (também o da revista, o C154). Os itens são os dados do toObject().
import { ehArmaMontadaEmItem } from './armas-cyberware.mjs';
import { estaAMao } from './compartilhado/prontidao.mjs';
import { conteudoDaMochila, copiaDeDentro, gradeDoItem, mochilaDoLugar, mochilaNasCostas } from './compartilhado/regras-grade.mjs';
import { CATEGORIAS_DO_CONTEINER, SISTEMA } from './config.mjs';
import { ehDesarmada, EMPILHAVEIS } from './regras.mjs';
import { mesmaPilha } from './regras-inventario.mjs';
import { arrumarDadosDoAtor, FLAG_DA_GRADE } from './regras-grade-ator.mjs';

const doSistema = item => item.flags?.[SISTEMA] ?? {};
// O item e tudo o que está instalado nele, nos andares de baixo, e o que está dentro da mochila (o C161).
export function arvoreDosDados(item, itens) {
  const arvore = [item, ...conteudoDaMochila(item, itens)];
  for (let i = 0; i < arvore.length; i++) arvore.push(...itens.filter(outro => outro.system?.instaladoEm === arvore[i]._id && !arvore.includes(outro)));
  return arvore;
}

// A mochila em que o item está (a das costas, ou a que está à parte), ou null.
export function mochilaDe(item, itens) {
  const lugar = gradeDoItem(item)?.lugar;
  if (lugar === 'mochila') return mochilaNasCostas(itens);
  const id = mochilaDoLugar(lugar);
  return id === null ? null : itens.find(outro => (outro._id ?? outro.id) === id) ?? null;
}

// Sai do corpo? Fica de fora o cyberware instalado, com o que está nele (a decisão do usuário), a arma que sai dele, as
// mãos nuas, a lesão, o veículo e a arquitetura, o que está dentro de outro item (vai com ele) e o que o personagem deixou
// em casa ou no porta-malas. O que está na mochila vai com ela.
export function saiDoCorpo(item, itens) {
  const ids = new Set(itens.map(outro => outro._id));
  if (!CATEGORIAS_DO_CONTEINER.includes(item.type) || ['veiculo', 'arquitetura'].includes(item.type)) return false;
  if (ids.has(item.system?.instaladoEm) || ehArmaMontadaEmItem(item)) return false;
  if (item.type === 'cyberware' && item.system.instalado) return false;
  if (item.type === 'arma' && ehDesarmada(item.system.tipo)) return false;
  if (mochilaDe(item, itens)) return false;
  const lugar = doSistema(item)[FLAG_DA_GRADE]?.lugar;
  return !lugar || lugar === 'organizar' || estaAMao(lugar);
}

// O que o NPC deixa, para a lista: [{ id, nome, tipo, quantidade, dentro }]. A pilha vazia não aparece.
export function despojos(itens) {
  return itens.filter(item => saiDoCorpo(item, itens) && !(EMPILHAVEIS.includes(item.type) && Number(item.system.quantidade) < 1))
    .map(item => ({ id: item._id, nome: item.name, tipo: item.type, quantidade: EMPILHAVEIS.includes(item.type) ? Number(item.system.quantidade) || 1 : 1, dentro: arvoreDosDados(item, itens).slice(1).map(outro => outro.name) }));
}

// O plano: os escolhidos de cada origem viram itens novos (ids novos: dois tokens do mesmo capanga têm os mesmos), com o que
// está instalado neles. A arma carregada acha a munição dela também no destino: a pilha dela que está vazia (as últimas
// balas estão no pente) vai junto. juntar: as pilhas iguais viram uma (a regra do mesmaPilha). voltar: cada item de cima
// guarda como estava (o lugar, o uso), para a devolução (o C154). devolver: o item volta a como estava ao ser apreendido.
// O que está na mochila que muda de mãos vai dentro dela, no mesmo quadrado (o C161).
// origens: [{ id, itens, escolhidos: [ids] }]. Devolve { novos, tirar: { [id da origem]: [ids] } }.
export function planoDeMudanca(origens, { novoId, juntar = false, voltar = false, devolver = false } = {}) {
  const novos = [], tirar = {};
  for (const { id, itens, escolhidos } of origens) {
    const de = new Map(itens.map(item => [item._id, item]));
    const raizes = [...new Set(escolhidos)].map(um => de.get(um)).filter(Boolean);
    const vazias = raizes.flatMap(item => arvoreDosDados(item, itens)).filter(item => item.type === 'arma' && Number(item.system.pente?.value) > 0).map(item => de.get(item.system.carregada))
      .filter(municao => municao && Number(municao.system.quantidade) < 1);
    const levados = [...new Set([...raizes, ...vazias].flatMap(item => arvoreDosDados(item, itens)))];
    const ids = new Map(levados.map(item => [item._id, novoId()]));
    for (const item of levados) novos.push(copiar(item, ids, { voltar, devolver, dona: ids.get(mochilaDe(item, itens)?._id) }));
    tirar[id] = levados.map(item => item._id);
  }
  return { novos: juntar ? juntarIguais(novos) : novos, tirar };
}

// A cópia de um item, com os ids novos. O de cima chega guardado (ou, devolvido, como estava).
function copiar(item, ids, { voltar, devolver, dona = null }) {
  const dados = structuredClone(item);
  const { [FLAG_DA_GRADE]: grade = null, apreensao = null, ...flags } = doSistema(dados);
  dados._id = ids.get(item._id);
  if ('instaladoEm' in dados.system) dados.system.instaladoEm = ids.get(item.system.instaladoEm) ?? '';
  if ('carregada' in dados.system) dados.system.carregada = ids.get(item.system.carregada) ?? '';
  // A arma que sai do acessório (a baioneta) aponta para ele também pela flag: ela segue o id novo.
  for (const chave of Object.keys(flags)) if (ids.has(flags[chave])) flags[chave] = ids.get(flags[chave]);
  if (dona) {
    if ('equipada' in dados.system) dados.system.equipada = false;
    dados.flags = { ...dados.flags, [SISTEMA]: { ...flags, [FLAG_DA_GRADE]: grade } };
    return copiaDeDentro(dados, dona);
  }
  if (!ids.has(item.system.instaladoEm)) {
    const antes = devolver ? apreensao : null;
    if (voltar) flags.apreensao = { grade, ...('equipada' in item.system ? { equipada: Boolean(item.system.equipada) } : {}), ...('uso' in item.system ? { uso: item.system.uso } : {}) };
    if ('equipada' in dados.system) dados.system.equipada = antes?.equipada ?? false;
    if ('uso' in dados.system) dados.system.uso = antes?.uso ?? 'guardado';
    if (antes?.grade) flags[FLAG_DA_GRADE] = antes.grade;
  }
  if (dados.flags?.[SISTEMA] || Object.keys(flags).length) dados.flags = { ...dados.flags, [SISTEMA]: flags };
  return dados;
}

// As pilhas iguais viram uma; a arma carregada com a que saiu passa a apontar para a que ficou.
function juntarIguais(novos) {
  const upgrades = item => novos.filter(outro => outro.type === 'upgrade' && outro.system.instaladoEm === item._id).length;
  const ficam = [], passou = new Map();
  // A mochila cheia e o que está dentro dela ficam como estão.
  const naMochila = item => mochilaDe(item, novos) !== null || conteudoDaMochila(item, novos).length > 0;
  for (const item of novos) {
    const solto = !naMochila(item) && !item.system.instaladoEm && EMPILHAVEIS.includes(item.type) && !upgrades(item);
    const igual = solto ? ficam.find(outro => !naMochila(outro) && !outro.system.instaladoEm && mesmaPilha(item, { type: outro.type, name: outro.name, upgrades: upgrades(outro) })) : null;
    if (!igual) { ficam.push(item); continue; }
    igual.system.quantidade += item.system.quantidade;
    passou.set(item._id, igual._id);
  }
  for (const item of ficam) if (passou.has(item.system.carregada)) item.system.carregada = passou.get(item.system.carregada);
  return ficam;
}

// A altura da grade do contêiner novo em que tudo cabe (de 8 a 20 quadrados; a largura é 10): com a maior, o que sobra fica
// em "Para organizar".
export function alturaQueCabe(itens, { l = 10, min = 8, max = 20 } = {}) {
  for (let a = min; a < max; a++) {
    const dados = { type: 'conteiner', system: { tipo: 'saque', grade: { l, a } }, items: structuredClone(itens) };
    arrumarDadosDoAtor(dados);
    if (!dados.items.some(item => doSistema(item)[FLAG_DA_GRADE]?.lugar === 'organizar')) return a;
  }
  return max;
}

// Os eddies divididos por igual (o C155): a sobra vai 1eb para cada um dos primeiros, e nada se perde.
export function dividirEddies(total, quantos) {
  if (!Number.isSafeInteger(total) || total < 1 || quantos < 1) return [];
  const cada = Math.floor(total / quantos), sobra = total % quantos;
  return Array.from({ length: quantos }, (_, i) => cada + (i < sobra ? 1 : 0));
}

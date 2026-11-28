// A grade antes da importação (o C113, parte 2; a decisão 10 do plano em inventario-plano/PLANO.md): o personagem ainda no
// criador da wiki já tem a grade dele, como vai chegar na mesa. Puro: o servidor da wiki (que mostra e guarda) e a
// importação do Foundry (que leva o lugar de cada item) usam o mesmo arquivo, com os mesmos dados, e chegam à mesma grade.
//
// Os itens são montados como a importação os cria (o catálogo do sistema e o resultado da criação: a quantidade, o uso, o
// cyberware instalado, o que a montagem põe dentro de outro); o lugar que o jogador escolheu fica salvo por uid
// (doc.inventarioCriacao) e vale enquanto couber (a criação mudou, a mochila saiu: o item volta a ser arrumado); o resto se
// arruma com a regra do Foundry (o arrumarDadosDoAtor da migração 11). O lugar muda o uso, como no Foundry (a pistola no
// esconderijo fica guardada). O porta-malas do veículo leva o uid dele (veiculo:<uid>): a importação troca pelo id do item.
import { SISTEMA } from './config.mjs';
import { mudancasDoUso, reconciliar, tamanhoDoItem, usoDoLugar } from './compartilhado/regras-grade.mjs';
import { arrumarDadosDoAtor, bodyDoAtor, itemNaRegra, lugaresDoAtor, usoNoAtor } from './regras-grade-ator.mjs';
import { moradiaDaWiki } from './regras.mjs';

const EM_PILHA = ['municao', 'equipamento', 'roupa', 'droga'];
const USOS_DA_CRIACAO = ['equipado', 'carregando', 'guardado'];
const slug = texto => String(texto).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// O catálogo do veículo da família, como na importação (veiculosDaWiki).
export const catalogoDoVeiculo = veiculo => `core_vehicles:${slug(veiculo?.foundry?.nome || veiculo?.nome || '')}`;

// O lugar no item (os dados, como no toObject): a flag da grade e o uso que o lugar dá.
export function porNoLugar(dados, grade) {
  const item = itemNaRegra(dados);
  const uso = usoDoLugar(grade.lugar, grade.uso ?? usoNoAtor({ type: 'personagem' }, item));
  for (const [caminho, valor] of Object.entries(mudancasDoUso(item, uso))) dados.system[caminho.replace(/^system\./, '')] = valor;
  dados.flags ??= {};
  dados.flags[SISTEMA] ??= {};
  dados.flags[SISTEMA].grade = { lugar: grade.lugar, x: Number(grade.x) || 0, y: Number(grade.y) || 0, girado: Boolean(grade.girado), ...(grade.lugar === 'organizar' ? { uso } : {}), rev: 1 };
  return dados;
}

// Os dados do personagem como a importação os criaria, com a grade: { dados (o ator, com os itens; o _id de cada item é
// o uid da wiki), lugares, body }. salvos: { [uid]: { lugar, x, y, girado } }, o que o jogador mexeu.
export function gradeDaCriacao(resultado, catalogo, salvos = {}) {
  const r = resultado ?? {};
  const items = [];
  for (const entrada of r.itens ?? []) {
    const base = catalogo?.[entrada.id];
    if (!base || !entrada.uid) continue;
    const pilha = EM_PILHA.includes(base.type);
    const copias = pilha ? 1 : Math.max(1, Number(entrada.qtd) || 1);
    for (let i = 0; i < copias; i++) {
      const system = structuredClone(base.system ?? {});
      if (base.type === 'municao') system.quantidade = Number(entrada.qtd) || 0;
      else if (pilha) system.quantidade = Math.max(1, Number(entrada.qtd) || 1);
      if (base.type === 'arma' || base.type === 'armadura') system.equipada = entrada.uso ? entrada.uso === 'equipado' : true;
      else if ('uso' in system && USOS_DA_CRIACAO.includes(entrada.uso)) system.uso = entrada.uso;
      if (base.type === 'cyberware') system.instalado = true;
      // O que a montagem põe dentro de outro (o programa no deck, o acessório na arma) vai com ele.
      if (entrada.em && entrada.em !== '-' && 'instaladoEm' in system) system.instaladoEm = entrada.em;
      items.push({ _id: i === 0 ? entrada.uid : `${entrada.uid}#${i}`, name: entrada.renomear || base.name, type: base.type, system, flags: { [SISTEMA]: { catalogo: entrada.id, wikiUid: entrada.uid } } });
    }
  }
  for (const veiculo of r.veiculos ?? []) {
    const id = catalogoDoVeiculo(veiculo);
    if (!catalogo?.[id] || !veiculo.uid) continue;
    items.push({ _id: veiculo.uid, name: catalogo[id].name, type: 'veiculo', system: structuredClone(catalogo[id].system ?? {}), flags: { [SISTEMA]: { catalogo: id, wikiUid: veiculo.uid } } });
  }
  const dados = { type: 'personagem', system: { ...moradiaDaWiki(r.moradia), atributos: { body: { valor: Number(r.stats?.BODY) || 0 } } }, items };
  const body = bodyDoAtor(dados);
  // O que o jogador mexeu, por item (o uid, ou o uid#1 da segunda cópia); o que não cabe mais (a criação mudou) volta a ser
  // arrumado.
  for (const item of items) {
    const salvo = salvos?.[item._id];
    if (salvo?.lugar && tamanhoDoItem(itemNaRegra(item))) porNoLugar(item, salvo);
  }
  const naRegra = () => items.map(item => itemNaRegra(item));
  const foraDoLugar = reconciliar(naRegra(), lugaresDoAtor(dados, naRegra(), { previsto: true }), { body });
  for (const item of items) if (foraDoLugar[item._id]) delete item.flags[SISTEMA].grade;
  arrumarDadosDoAtor(dados);
  return { dados, lugares: lugaresDoAtor(dados, naRegra()), body };
}

// A grade da criação como a wiki a desenha e confere: os itens com lugar e tamanho, no formato da regra (o id é o uid).
export function itensDaGradeDaCriacao(dados) {
  return dados.items.map(item => ({ ...itemNaRegra(item), qtd: Number(item.system.quantidade) || 1 })).filter(item => item.grade && tamanhoDoItem(item));
}

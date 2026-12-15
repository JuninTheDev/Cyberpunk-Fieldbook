// O painel Grupo do mestre (o C151; a escolha 13B do usuário, 2026-12-15): os personagens lado a lado, com a arma na mão, a
// munição, as curas, as granadas, os eddies e os avisos. Puro (sem o game): a mesma conta e a mesma marcação na mesa (a
// janela Grupo, grupo-mesa.mjs) e na wiki (a página Personagens do mestre, com a última ficha que a mesa mandou).
import { estaAMao, prontidaoDoInventario } from './prontidao.mjs';

const esc = texto => String(texto ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tipoDe = item => item?.tipo ?? item?.type ?? '';
const qtdDe = item => Math.max(0, Number(item?.qtd) || 0);
const MAOS = ['corpo:maoPrincipal', 'corpo:maoSecundaria'];

// Os remédios do Medtech (a wiki, Equipamento médico, "Farmacêuticos do Medtech"): as curas do painel. Pelo id do catálogo
// ou, no item que veio sem ele, pelo nome.
export const REMEDIOS = { antibiotic: 'Antibiotic', rapidetox: 'Rapidetox', speedheal: 'Speedheal', stim: 'Stim', surge: 'Surge' };
export function remedioDoItem({ catalogo = '', name = '' } = {}) {
  const doCatalogo = /^core_drugs:([a-z-]+)$/.exec(catalogo ?? '')?.[1];
  if (doCatalogo) return Object.hasOwn(REMEDIOS, doCatalogo) ? doCatalogo : null;
  return Object.keys(REMEDIOS).find(id => REMEDIOS[id].toLowerCase() === String(name).trim().toLowerCase()) ?? null;
}

// As linhas da ficha da mesa (doc.mesa.itens, na wiki) como os itens do modelo da grade, para a mesma conta.
const TIPOS_DA_WIKI = { weapon: 'arma', armor: 'armadura', ammo: 'municao', cyberware: 'cyberware', gear: 'equipamento', clothing: 'roupa', drug: 'droga', cyberdeck: 'cyberdeck', program: 'programa', itemUpgrade: 'upgrade', vehicle: 'veiculo' };
export const itensDaMesa = (linhas = []) => linhas.map(linha => ({
  id: String(linha.id ?? ''), name: linha.nome ?? '', tipo: TIPOS_DA_WIKI[linha.tipo] ?? linha.tipo ?? '', qtd: linha.qtd ?? 1, catalogo: linha.catalogo ?? '',
  grade: linha.grade ?? null, compat: linha.compat ?? null,
  detalhe: { pente: linha.pente && Number(linha.pente.max) > 0 ? { atual: Number(linha.pente.atual) || 0, max: Number(linha.pente.max) } : null, municao: linha.municao ?? '' }
}));

const somar = (itens, nomeDe) => {
  const somas = [];
  for (const item of itens) {
    const nome = nomeDe(item), soma = somas.find(outra => outra.nome === nome);
    if (soma) soma.qtd += qtdDe(item); else somas.push({ nome, qtd: qtdDe(item) });
  }
  return somas.filter(soma => soma.qtd > 0);
};
// "Grenade (Flashbang)" → "Flashbang".
const semParenteses = nome => /\(([^()]+)\)\s*$/.exec(String(nome))?.[1] ?? String(nome);

// O resumo de um personagem: { id, nome, hp, dinheiro, maos, outras, curas, granadas, avisos }. maos: [{ nome, pente,
// recargas, aviso, aberta }]; avisos: [{ tom: 'ruim' ou 'fraco', texto }]. O estado do ferimento é o das regras (abaixo da
// metade do HP, arredondada para cima; abaixo de 1).
export function resumoDoPersonagem({ id = '', nome = '', hp = null, dinheiro = 0, itens = [], lugares = [], lesoes = [], rodape = '' } = {}) {
  const pronta = prontidaoDoInventario(itens, lugares);
  const lugarDe = arma => itens.find(item => item.id === arma.id)?.grade?.lugar;
  const maos = pronta.armas.filter(arma => MAOS.includes(lugarDe(arma))).map(({ nome: dela, pente, recargas, aviso }) => ({ nome: dela, pente, recargas, aviso, aberta: false }));
  for (const lugar of lugares) if (lugar.aberta) maos.push({ nome: lugar.aberta.nome, pente: null, recargas: 0, aviso: null, aberta: true });
  const aMao = itens.filter(item => estaAMao(item.grade?.lugar));
  const curas = somar(aMao.filter(item => tipoDe(item) === 'droga' && remedioDoItem(item)), item => item.name);
  const granadas = somar(aMao.filter(item => tipoDe(item) === 'municao' && item.compat?.calibre === 'grenade'), item => semParenteses(item.name));
  const avisos = [];
  const atual = Number(hp?.atual), max = Number(hp?.max);
  if (hp && atual < 1) avisos.push({ tom: 'ruim', texto: 'Mortalmente ferido' });
  else if (hp && atual < Math.ceil(max / 2)) avisos.push({ tom: 'ruim', texto: 'Gravemente ferido' });
  if (lesoes.length) avisos.push({ tom: 'ruim', texto: `Lesões: ${lesoes.join(', ')}` });
  for (const arma of pronta.armas) if (arma.aviso) avisos.push({ tom: 'ruim', texto: `${arma.nome}: ${arma.aviso === 'vazia' ? 'sem munição' : 'sem recarga'}` });
  if (!pronta.armas.length && !maos.length) avisos.push({ tom: 'fraco', texto: 'Nenhuma arma à mão' });
  if (!curas.length) avisos.push({ tom: 'fraco', texto: 'Sem cura à mão' });
  if (pronta.paraOrganizar) avisos.push({ tom: 'fraco', texto: `${pronta.paraOrganizar} para organizar` });
  return { id, nome, hp: hp ? { atual, max } : null, dinheiro: Number(dinheiro) || 0, maos, outras: pronta.armas.length - maos.filter(arma => !arma.aberta).length, curas, granadas, avisos, rodape };
}

// O personagem da wiki (o documento dele): o resumo pela última ficha que a mesa mandou, ou null se ela ainda não mandou.
export function resumoDaWiki(doc, rodape = '') {
  const mesa = doc?.mesa;
  if (!mesa || !Array.isArray(mesa.itens)) return null;
  return resumoDoPersonagem({ id: doc.id, nome: doc.nome || mesa.nomeAtor || 'Sem nome', hp: mesa.hp ?? null, dinheiro: mesa.dinheiro, itens: itensDaMesa(mesa.itens), lugares: mesa.lugares ?? [], lesoes: mesa.lesoes ?? [], rodape });
}

const lista = (itens, vazio) => (itens.length ? itens.map(item => `${item.qtd}× ${esc(item.nome)}`).join('<br>') : `<span class="nada">${vazio}</span>`);
// O HTML: uma coluna por personagem. botoes(resumo): o HTML dos botões de cada um (a mesa tem o Revistar).
export function htmlDoGrupo(resumos = [], { botoes = () => '' } = {}) {
  if (!resumos.length) return '<div class="grupo-painel"><p class="nada">Nenhum personagem.</p></div>';
  const ficha = r => {
    const barra = r.hp && r.hp.max > 0 ? Math.max(0, Math.min(100, Math.round((r.hp.atual / r.hp.max) * 100))) : 0;
    const ferido = r.avisos.some(aviso => /ferido$/.test(aviso.texto));
    const mao = arma => `<span class="arma${arma.aviso ? ' falta' : ''}"><b>${esc(arma.nome)}</b> ${arma.pente ? `${arma.pente.atual}/${arma.pente.max} · ${arma.recargas} ${arma.recargas === 1 ? 'recarga' : 'recargas'}` : arma.aberta ? 'aberta no braço' : ''}</span>`;
    return `<article class="grupo-ficha${ferido ? ' ferido' : ''}" data-personagem="${esc(r.id)}">
      <header><button type="button" class="nome" data-grupo-abrir="${esc(r.id)}">${esc(r.nome)}</button><span class="eddies">${r.dinheiro.toLocaleString('pt-BR')}eb</span></header>
      ${r.hp ? `<p class="hp" style="--hp: ${barra}%" aria-label="HP: ${r.hp.atual} de ${r.hp.max}"><span>HP</span> <b>${r.hp.atual}/${r.hp.max}</b></p>` : ''}
      <dl><dt>Na mão</dt><dd>${r.maos.map(mao).join('') || '<span class="nada">Nada</span>'}${r.outras > 0 ? `<small>+${r.outras} com o personagem</small>` : ''}</dd>
      <dt>Curas</dt><dd>${lista(r.curas, 'Nenhuma')}</dd><dt>Granadas</dt><dd>${lista(r.granadas, 'Nenhuma')}</dd></dl>
      ${r.avisos.length ? `<ul class="avisos">${r.avisos.map(aviso => `<li class="${aviso.tom}">${esc(aviso.texto)}</li>`).join('')}</ul>` : ''}
      ${botoes(r)}${r.rodape ? `<footer>${esc(r.rodape)}</footer>` : ''}</article>`;
  };
  return `<div class="grupo-painel">${resumos.map(ficha).join('')}</div>`;
}

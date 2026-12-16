// Os planos que mexem em vários itens de uma vez (o C147 e o C149): empunhar trocando com o que está na mão e aplicar um
// kit de missão. Só a conta: cada função devolve para onde vai cada item, sem mexer em nada; quem aplica (o moverVarios do
// inventario-grade.mjs) confere de novo. Sem o Foundry, para o G3 rodar.
import { arrumar, conferirLugar, EMPILHAVEIS, encaixesDoItem, lugarDentro, mochilaNasCostas, quantidadeDaPilha, tamanhoDoItem, usoDoItem } from './regras-grade.mjs';

const MAOS = ['corpo:maoPrincipal', 'corpo:maoSecundaria'];
const noEncaixe = lugar => ({ lugar, x: 0, y: 0, girado: false });
const igual = (a, b) => Boolean(a && b) && a.lugar === b.lugar && (a.x ?? 0) === (b.x ?? 0) && (a.y ?? 0) === (b.y ?? 0) && Boolean(a.girado) === Boolean(b.girado);
const semRev = ({ lugar, x = 0, y = 0, girado = false, uso }) => ({ lugar, x: Number(x) || 0, y: Number(y) || 0, girado: Boolean(girado), ...(lugar === 'organizar' && uso ? { uso } : {}) });
const naGrade = itens => itens.filter(item => item.grade && tamanhoDoItem(item));

// ---------------- Empunhar ----------------
// Pôr a arma (ou o escudo) na mão com um toque: numa mão livre ou, com as mãos ocupadas, no lugar do que está nelas, que
// vai para onde a arma estava ou, se não serve ali, para o primeiro lugar carregado em que cabe. Devolve { grades: { [id]:
// grade }, sai: [nomes] }, ou { motivo }.
export function planoDeEmpunhar(item, itens, lugares, { body = 0 } = {}) {
  if (!encaixesDoItem(item, MAOS[0], body)) return { motivo: `${item.name} não vai na mão.` };
  const outros = naGrade(itens).filter(outro => outro.id !== item.id);
  const estado = outros.map(outro => ({ item: outro, grade: outro.grade }));
  if (MAOS.includes(item.grade?.lugar)) return { motivo: `${item.name} já está na mão.` };
  for (const mao of MAOS) if (!conferirLugar(lugares, estado, item, noEncaixe(mao), { body })) return { grades: { [item.id]: noEncaixe(mao) }, sai: [] };
  // A mão com a arma de cyberware aberta (o C150) não troca: vai a outra.
  const aberta = mao => encaixesDoItem(item, mao, body).some(id => lugares.find(lugar => lugar.id === id)?.aberta);
  const mao = MAOS.find(uma => !aberta(uma));
  if (!mao) return { motivo: conferirLugar(lugares, [], item, noEncaixe(MAOS[0]), { body }) ?? conferirLugar(lugares, [], item, noEncaixe(MAOS[1]), { body }) };
  const precisa = encaixesDoItem(item, mao, body);
  const saem = outros.filter(outro => (encaixesDoItem(outro, outro.grade.lugar, body) ?? [outro.grade.lugar]).some(lugar => precisa.includes(lugar)));
  const ficam = estado.filter(({ item: outro }) => !saem.includes(outro));
  const grades = { [item.id]: noEncaixe(mao) };
  ficam.push({ item, grade: grades[item.id] });
  for (const sai of saem) {
    const ondeEstava = item.grade && item.grade.lugar !== 'organizar' ? semRev(item.grade) : null;
    const destino = ondeEstava && !conferirLugar(lugares, ficam, sai, ondeEstava, { body }) ? ondeEstava
      : arrumar([{ ...sai, uso: 'carregando' }], lugares, { body, fixos: ficam })[sai.id];
    if (!destino || destino.lugar === 'organizar') return { motivo: `Sem lugar para guardar ${sai.name}: libere o coldre, as costas ou a mochila.` };
    grades[sai.id] = semRev(destino);
    ficam.push({ item: sai, grade: grades[sai.id] });
  }
  return { grades, sai: saem.map(sai => sai.name) };
}

// ---------------- Os kits ----------------
export const MAXIMO_DE_KITS = 8;
export const MAXIMO_DO_NOME = 40;
const comEle = item => item.grade && item.grade.lugar !== 'organizar' && usoDoItem(item) !== 'guardado';

// O kit como a ficha o guarda: o que está com o personagem agora, cada item com o lugar dele. O id acha o mesmo item; o
// catálogo, o nome e o tipo acham outro igual, se aquele não existe mais (a munição gasta e comprada de novo).
export function kitDoInventario(itens) {
  return naGrade(itens).filter(comEle).map(item => ({
    item: item.id, catalogo: item.catalogo ?? '', nome: item.name, tipo: item.type, qtd: quantidadeDaPilha(item.qtd), grade: semRev(item.grade)
  }));
}
const serve = (linha, item) => item.type === linha.tipo && item.name === linha.nome && (item.catalogo ?? '') === (linha.catalogo ?? '');

// A mochila das costas cabe em casa ou no carro, do jeito que está? Null quando cabe.
function conferirGuardar(mochila, itens, lugaresDe, body) {
  const outros = itens.map(item => (item.id === mochila.id ? { ...item, grade: null } : item));
  const destino = arrumar([{ ...mochila, uso: 'guardado' }], lugaresDe(outros), { body, fixos: naGrade(outros).map(item => ({ item, grade: item.grade })) })[mochila.id];
  return destino && destino.lugar !== 'organizar' ? null : 'sem espaço';
}

// O que muda para o personagem ficar com o kit. kit: as linhas do kitDoInventario; itens: os de agora, com a grade e o qtd;
// lugaresDe(itens): os lugares com os itens assim (a mochila do kit faz o lugar dela). O que é do kit vai para o lugar
// guardado nele, ou para outro do mesmo uso; o que está com o personagem e não é do kit vai para o esconderijo ou o
// porta-malas. A mochila que sai das costas guarda o que está nela (o C161); a que volta com o kit se esvazia do que não é
// do kit. Devolve { grades, vao: [{ nome, para }], guardam: [{ nome, para }], naoCabem: [{ nome, motivo }], faltam:
// [{ nome, qtd }] }: o que não cabe fica onde está, e a conta diz.
export function planoDoKit(kit, itens, lugaresDe, { body = 0 } = {}) {
  const comTamanho = naGrade(itens);
  const usados = new Map();
  const faltam = [];
  const livres = () => comTamanho.filter(item => !usados.has(item.id));
  // Primeiro os do próprio id, para um igual não tomar o lugar de outro.
  const doId = new Map(kit.map(linha => [linha, comTamanho.find(item => item.id === linha.item && serve(linha, item))]).filter(([, item]) => item));
  for (const [linha, item] of doId) usados.set(item.id, linha);
  for (const linha of kit) {
    const item = doId.get(linha) ?? livres().filter(outro => serve(linha, outro)).sort((a, b) => quantidadeDaPilha(b.qtd) - quantidadeDaPilha(a.qtd))[0];
    if (item) usados.set(item.id, linha);
    const tem = item ? quantidadeDaPilha(item.qtd) : 0;
    const falta = EMPILHAVEIS.includes(linha.tipo) ? Math.max(0, (Number(linha.qtd) || 1) - tem) : item ? 0 : 1;
    if (falta) faltam.push({ nome: linha.nome, qtd: falta });
  }
  const doKit = comTamanho.filter(item => usados.has(item.id));
  const antes = mochilaNasCostas(itens)?.id ?? null;
  const depois = doKit.find(item => usados.get(item.id).grade.lugar === 'corpo:mochila')?.id ?? null;
  const sai = antes !== null && antes !== depois && !conferirGuardar(itens.find(item => item.id === antes), itens, lugaresDe, body) ? antes : null;
  const dentro = item => sai !== null && !usados.has(item.id) && item.grade.lugar === 'mochila';
  const volta = item => depois !== null && depois !== antes && item.grade.lugar === lugarDentro(depois);
  const sobra = comTamanho.filter(item => !usados.has(item.id) && (comEle(item) || volta(item)) && !dentro(item));
  // Os lugares de depois: com os itens do kit já no lugar deles (a mochila nas costas, ou fora delas).
  const imaginado = itens.map(item => (usados.has(item.id) ? { ...item, grade: usados.get(item.id).grade } : sobra.includes(item) ? { ...item, grade: null }
    : item.grade && dentro(item) ? { ...item, grade: { ...semRev(item.grade), lugar: lugarDentro(sai) } } : item));
  const lugares = lugaresDe(imaginado);
  const nomeDe = lugar => lugares.find(outro => outro.id === lugar)?.nome ?? lugar;
  const noLugarDeDepois = new Map(imaginado.map(item => [item.id, item]));
  const estado = comTamanho.filter(item => !usados.has(item.id) && !sobra.includes(item)).map(item => ({ item, grade: noLugarDeDepois.get(item.id).grade }));
  const grades = {};
  for (const { item, grade } of estado) if (!igual(item.grade, grade)) grades[item.id] = semRev(grade);
  const [vao, guardam, naoCabem] = [[], [], []];
  const por = (item, grade, lista) => {
    estado.push({ item, grade });
    if (igual(item.grade, grade)) return;
    grades[item.id] = semRev(grade);
    lista?.push({ nome: item.name, para: nomeDe(grade.lugar) });
  };
  // Sem lugar: fica onde está, se ali ainda está livre; senão, "Para organizar", com o uso que tinha.
  const fica = (item, motivo) => {
    naoCabem.push({ nome: item.name, motivo });
    const livre = item.grade.lugar === 'organizar' || !conferirLugar(lugares, estado, item, item.grade, { body });
    por(item, livre ? item.grade : { lugar: 'organizar', uso: usoDoItem(item) }, null);
  };
  const tentarOutro = [];
  for (const item of doKit) {
    const { grade } = usados.get(item.id);
    if (conferirLugar(lugares, estado, item, grade, { body })) tentarOutro.push(item); else por(item, grade, vao);
  }
  for (const item of tentarOutro) {
    const { grade } = usados.get(item.id);
    const uso = String(grade.lugar).startsWith('corpo:') ? 'equipado' : 'carregando';
    const outro = arrumar([{ ...item, uso }], lugares, { body, fixos: estado })[item.id];
    if (outro && outro.lugar !== 'organizar') por(item, outro, vao);
    else fica(item, conferirLugar(lugares, estado, item, grade, { body }) ?? 'sem espaço');
  }
  const ordem = item => { const t = tamanhoDoItem(item); return t.l * t.a; };
  // A mochila que sai vai primeiro: o espaço dela em casa já foi conferido.
  for (const item of [...sobra].sort((a, b) => (b.id === sai) - (a.id === sai) || ordem(b) - ordem(a))) {
    const longe = arrumar([{ ...item, uso: 'guardado' }], lugares, { body, fixos: estado })[item.id];
    if (longe && longe.lugar !== 'organizar') por(item, longe, guardam);
    else fica(item, 'não é do kit, e não há espaço no esconderijo nem no porta-malas');
  }
  return { grades, vao, guardam, naoCabem, faltam };
}

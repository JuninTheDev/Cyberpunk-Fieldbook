// O inventário em grade nos dados do ator (o C108; a regra em compartilhado/regras-grade.mjs): como o item e o ator do
// Foundry viram o que a regra lê, e a arrumação que a migração 11 faz nos atores de hoje. Puro: serve ao documento (pelo
// _source) e aos dados do toObject, sem o game.
import { ehArmaMontadaEmItem } from './armas-cyberware.mjs';
import { SISTEMA } from './config.mjs';
import { armasAbertas } from './regras-armas-abertas.mjs';
import { estaAMao } from './compartilhado/prontidao.mjs';
import { arrumar, conteinerTemGrade, conteudoDaMochila, ehCarryall, ENCAIXES, encaixesDoItem, levarOConteudo, lugaresDoConteiner, lugaresDoPersonagem, mochilaNasCostas, regraDoItem, tamanhoDaMochila, tamanhoDoItem, usoDoItem, vaiDobrada } from './compartilhado/regras-grade.mjs';

// A grade do item: flags.cpr-fieldbook.grade = { lugar, x, y, girado, rev } (e o uso, em "Para organizar"). O tamanho da
// mochila: flags.cpr-fieldbook.mochila ('P', 'M', 'G' ou o próprio, "5x7"; sem nada, o do catálogo, ou a P no Carryall).
export const FLAG_DA_GRADE = 'grade';
export const FLAG_DA_MOCHILA = 'mochila';

// O item como a regra o lê, do documento ou dos dados. montada: o que está dentro de outro item (o instaladoEm, a arma do
// cyberware, do acessório e da Combinação) e vai com ele.
export function itemNaRegra(item) {
  const fonte = item?._source ?? item ?? {};
  const flags = fonte.flags?.[SISTEMA] ?? {};
  const system = fonte.system ?? {};
  return {
    id: fonte._id ?? item?.id ?? '', name: fonte.name ?? '', type: fonte.type ?? '', catalogo: flags.catalogo ?? '', system,
    montada: Boolean(system.instaladoEm) || ehArmaMontadaEmItem(fonte), grade: flags[FLAG_DA_GRADE] ?? null, mochila: flags[FLAG_DA_MOCHILA] ?? null,
    ...(flags.aberta ? { aberta: true } : {})
  };
}

// O que o painel do item escolhido mostra (o C130; grade-ui.htmlDoPainel): da arma, o dano (o do documento, com os
// upgrades, quando há), o CDT, as mãos, o pente e a munição carregada; da armadura, o SP de cada parte que ela cobre. Do
// documento ou dos dados (sem o documento, o dano é o dos dados e a munição, só se for dada).
export function detalheDoItem(item) {
  const x = (item?._source ? item.system : item?.system) ?? {};
  const tipo = item?.type ?? '';
  if (tipo === 'arma') {
    return {
      dano: item.danoDaArma ?? x.dano ?? '', cdt: x.cdt ?? '', maos: x.maos ?? '',
      pente: x.aDistancia !== false && Number(x.pente?.max) > 0 ? { atual: Number(x.pente.value) || 0, max: Number(x.pente.max) } : null,
      municao: item.municaoCarregada?.name ?? ''
    };
  }
  if (tipo === 'armadura') return { sp: { cabeca: x.sp?.cabeca?.max ? x.sp.cabeca.value : 0, corpo: x.sp?.corpo?.max ? x.sp.corpo.value : 0 } };
  return {};
}

// A munição que o item aceita ou é (o C133, o quadro de prontidão; compartilhado/prontidao.mjs): da arma com pente, os
// tipos que ela aceita (nenhum: qualquer um) e se só aceita a Smart melhorada (a Zhuo); da munição, o tipo e se é a Smart
// melhorada; o resto, null. Os mesmos campos do municaoCompativel do documento. Do documento ou dos dados (sem o
// documento, o "só a Smart" não se sabe e fica falso).
export function compatDoItem(item) {
  const fonte = item?._source ?? item ?? {};
  const x = (item?._source ? item.system : item?.system) ?? {};
  const tipo = item?.type ?? '';
  if (tipo === 'arma') {
    if (x.aDistancia === false || !(Number(x.pente?.max) > 0)) return null;
    return { aceita: Array.isArray(x.municoes) ? [...x.municoes] : [], soSmart: Boolean(item.perfil2077?.soSmartMelhorada) };
  }
  if (tipo === 'municao') return { calibre: x.tipo ?? '', smart: Boolean(fonte.flags?.[SISTEMA]?.arma2077?.smartMelhorada) };
  return null;
}

// A munição que o recarregar usa (o C135, a decisão do mestre de 2026-12-10): só a que está com o personagem, a mesma
// conta do quadro de prontidão (o estaAMao): nem o esconderijo, nem o porta-malas, nem "Para organizar". O item sem lugar
// (o ator sem grade, como o NPC) vale, como antes.
export function estaComOPersonagem(item) {
  const lugar = itemNaRegra(item).grade?.lugar;
  return !lugar || estaAMao(lugar);
}

export const motivoDeLonge = item => `${item.name} não está com o personagem (está em "Para organizar" ou guardado): pegue antes de usar.`;

// Quem tem grade: o personagem e o contêiner que não é loja (o C109, parte 2). Do documento ou dos dados.
export function temGrade(ator) {
  const fonte = ator?._source ?? ator ?? {};
  return fonte.type === 'personagem' || (fonte.type === 'conteiner' && conteinerTemGrade(fonte.system?.tipo ?? 'loja'));
}
// O uso que o lugar do item deve dar: no contêiner, tudo está guardado; no personagem, o do item (usoDoItem).
export const usoNoAtor = (ator, item) => ((ator?._source ?? ator)?.type === 'conteiner' ? 'guardado' : usoDoItem(item));

// Os lugares do ator pelos itens dele. No contêiner, o "Conteúdo" do tamanho que o mestre escolheu. No personagem, os
// veículos (cada um, um porta-malas) e a mochila do Carryall que está no encaixe das costas. previsto: o Carryall equipado
// que ainda não tem lugar (a migração) conta como posto. Cada mochila fora das costas, e não dobrada, é um lugar também (o
// C161); a que ainda não tem lugar, só se já traz coisas dentro.
export function lugaresDoAtor(ator, itens, { previsto = false } = {}) {
  const fechadas = menos => itens.filter(item => item.type === 'equipamento' && !item.montada && item !== menos && ehCarryall(item)
    && (item.grade ? item.grade.lugar !== 'corpo:mochila' && !vaiDobrada(item.grade.lugar) : conteudoDaMochila(item, itens).length)).map(item => ({ id: item.id, nome: item.name, tamanho: tamanhoDaMochila(item) }));
  if ((ator?._source ?? ator)?.type === 'conteiner') return lugaresDoConteiner((ator?._source ?? ator).system?.grade ?? {}, fechadas(null));
  const veiculos = itens.filter(item => item.type === 'veiculo' && !item.montada).map(item => ({ id: item.id, nome: item.name, catalogo: item.catalogo, tipo: item.system.tipo ?? '' }));
  const nasCostas = mochilaNasCostas(itens)
    ?? (previsto ? itens.filter(item => ehCarryall(item) && !item.grade && usoDoItem(item) === 'equipado').sort((x, y) => (x.id < y.id ? -1 : 1))[0] : null);
  const mochila = nasCostas ? tamanhoDaMochila(nasCostas) : null;
  const fonte = ator?._source ?? ator ?? {};
  // A mão da arma de cyberware aberta (o C150): o encaixe diz qual é, e o conferirLugar recusa outra arma ali.
  const abertas = Object.fromEntries(armasAbertas(itens).filter(arma => arma.mao).map(({ id, nome, mao }) => [mao, { id, nome }]));
  return lugaresDoPersonagem({ moradia: fonte.system?.moradia ?? {}, veiculos, mochila, mochilas: fechadas(nasCostas), abertas });
}
// O BODY da grade (o C136): o do documento é o preparado, com o quadro linear (o body.quadro do dados.mjs), o mesmo que a
// ficha, as mãos (o podeEmpunhar) e a wiki usam; nos dados (a migração, a criação), o gravado.
export const bodyDoAtor = ator => Number((ator?.system ?? ator?._source?.system)?.atributos?.body?.valor) || 0;

// O que a linha do item leva para a wiki (o "Na mesa", o C110): o lugar, o tamanho e, no corpo, os encaixes que ele ocupa
// (a arma de duas mãos, as duas mãos). A wiki desenha a grade com isso, sem os dados do item. Sem tamanho (o montado, o
// cyberware instalado, o veículo), null. regra: os campos do item que a regra lê (o C111: o servidor confere o pedido do
// jogador com eles); upgrades, os da pilha.
export function gradeParaAWiki(item, body = 0, { upgrades = 0 } = {}) {
  const tamanho = tamanhoDoItem(item);
  if (!tamanho) return null;
  const grade = item.grade ? { ...item.grade } : null;
  const ocupa = grade && ENCAIXES[grade.lugar] ? encaixesDoItem(item, grade.lugar, body) ?? [grade.lugar] : null;
  return { grade, tamanho, ...(ocupa ? { ocupa } : {}), regra: regraDoItem(item, { upgrades }) };
}

// Quem aplica no Foundry o que o jogador mexeu na wiki (o C114; o plano, 5.4): o mestre ativo; sem ele, o primeiro jogador
// dono do ator que está conectado (o de menor id: um só, sem corrida). donos: os ids dos jogadores donos conectados.
export const aplicadorDaFila = ({ mestreAtivo = null, donos = [] } = {}) => mestreAtivo || [...donos].sort()[0] || null;

// Os outros itens do personagem como o estado da regra: [{ item, grade }].
export const estadoDe = (itens, menos = '') => itens.filter(item => item.id !== menos && item.grade && tamanhoDoItem(item)).map(item => ({ item, grade: item.grade }));

// A migração 11 (o C108; o personagem), a 12 (o C109, parte 2; o contêiner) e o ator criado com os itens dentro: cada
// item que ainda não tem lugar ganha um, sem mudar o uso de nenhum e sem mexer no que já tem lugar. Nos dados (o
// toObject), no lugar; rodar de novo não muda nada. Devolve se mudou.
export function arrumarDadosDoAtor(dados) {
  if (!temGrade(dados)) return false;
  // O item criado dentro do ator (o crossover, uma macro) pode chegar ainda sem _id: vale a posição na lista.
  const itens = (dados.items ?? []).map((item, i) => ({ ...itemNaRegra(item), id: item._id || `#${i}` }));
  const novos = itens.filter(item => !item.grade && tamanhoDoItem(item));
  if (!novos.length) return false;
  const lugares = lugaresDoAtor(dados, itens, { previsto: true });
  const resultado = arrumar(novos.map(item => ({ ...item, uso: usoNoAtor(dados, item) })), lugares, { body: bodyDoAtor(dados), fixos: estadoDe(itens) });
  for (const [i, item] of dados.items.entries()) {
    const grade = resultado[item._id || `#${i}`];
    if (!grade) continue;
    item.flags ??= {};
    item.flags[SISTEMA] ??= {};
    item.flags[SISTEMA][FLAG_DA_GRADE] = { ...grade, rev: 1 };
  }
  // A mochila que foi para as costas agora leva o que estava dentro dela.
  const depois = (dados.items ?? []).map((item, i) => ({ ...itemNaRegra(item), id: item._id || `#${i}` }));
  const junto = levarOConteudo(depois, null, mochilaNasCostas(depois)?.id ?? null);
  for (const [i, item] of dados.items.entries()) {
    const grade = junto[item._id || `#${i}`];
    if (!grade) continue;
    item.flags[SISTEMA][FLAG_DA_GRADE] = { ...grade, rev: 1 };
    if ('uso' in (item.system ?? {})) item.system.uso = 'carregando';
  }
  return true;
}
export const arrumarPersonagem = dados => dados?.type === 'personagem' && arrumarDadosDoAtor(dados);
export const arrumarConteiner = dados => dados?.type === 'conteiner' && arrumarDadosDoAtor(dados);

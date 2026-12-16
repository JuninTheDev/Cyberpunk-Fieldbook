// O inventário em grade no ator (o C108; o plano em inventario-plano/PLANO.md). A grade acompanha o que o sistema já faz,
// sem barrar nada de antes: o item que chega ganha um lugar do uso dele; o que muda de uso por outro caminho (a ficha, o
// Painel Tático, uma macro, o equipar com a conferência das mãos) muda de lugar junto; o lugar que some ou encolhe (a
// mochila tirada, o veículo que saiu, a moradia nova) manda o que não cabe mais para "Para organizar". Só o caminho novo,
// mover pela grade (moverNaGrade), confere o lugar e recusa com o motivo; ele muda o uso pelo lugar (o corpo equipa).
// Quem faz a mudança é quem mexeu (o cliente do userId): um navegador só, sem corrida entre o mestre e o jogador.
// O contêiner que não é loja (o saque, o esconderijo, o personalizado; o C109, parte 2) tem a grade dele, o "Conteúdo",
// onde tudo está guardado; mexer nela é do mestre, ou do jogador com "Mudar os itens". De uma grade para a de outro ator,
// o item vai pelo caminho de sempre (o levarItem, o "Pegar" do contêiner) e chega no quadrado escolhido (receberNaGrade).
// A mochila leva o que está dentro (o C161): ao sair das costas ou ir para elas, o conteúdo muda de lugar junto.
import { SISTEMA } from './config.mjs';
import { ehCarryall as ehCarryallDaRegra, arrumar, conferirLugar, gradeParaUso, juntarPilhas, levarOConteudo, limiteDaPilha, maosDaArma, mochilaDoLugar, mochilaNasCostas, MOTIVO_DA_VAZIA, mudancasDoUso, quantidadeDaPilha, reconciliar, tamanhoDoItem, usoDoLugar } from './compartilhado/regras-grade.mjs';
import { arrumarDadosDoAtor, bodyDoAtor, estadoDe, FLAG_DA_GRADE, FLAG_DA_MOCHILA, itemNaRegra, lugaresDoAtor, temGrade, usoNoAtor } from './regras-grade-ator.mjs';
import { levarItem, pegarDoConteiner } from './conteiner.mjs';
import { naFilaDoInventario, upgradesDaPilha } from './pilhas.mjs';
import { mesmaPilha } from './regras-inventario.mjs';

const CAMINHO = `flags.${SISTEMA}.${FLAG_DA_GRADE}`;
const comGrade = ator => ator?.documentName === 'Actor' && temGrade(ator);
// Mexer na grade: o dono; no contêiner, o mestre ou o jogador com "Mudar os itens" (o players-modify do CORE).
const podeMexer = ator => Boolean(ator?.isOwner) && (ator.type !== 'conteiner' || game.user.isGM || Boolean(ator.system.permissoes?.mudar));
const itensDe = ator => ator.items.map(itemNaRegra);
const revDe = item => Number(item?.getFlag?.(SISTEMA, FLAG_DA_GRADE)?.rev ?? item?.grade?.rev) || 0;
const mesmoLugar = (a, b) => Boolean(a && b) && a.lugar === b.lugar && a.x === b.x && a.y === b.y && Boolean(a.girado) === Boolean(b.girado);
const ehCarryall = item => ehCarryallDaRegra(itemNaRegra(item));
const idNasCostas = itens => mochilaNasCostas(itens)?.id ?? null;
// A mudança de lugar que já leva o conteúdo da mochila junto: o gancho não leva de novo.
const JUNTO = () => ({ [SISTEMA]: { mochilaJunto: true } });
// O conteúdo da mochila que foi para as costas ou saiu delas: as mudanças de cada item, com o uso do lugar novo.
const mudancasDoConteudo = (ator, grades) => Object.entries(grades).map(([id, grade]) => {
  const item = ator.items.get(id);
  return { _id: id, ...mudancasDoUso(itemNaRegra(item), usoDoLugar(grade.lugar)), [CAMINHO]: { ...grade, rev: revDe(item) + 1 } };
});
// O ator apagado no meio (a reconciliação que ficou na fila): nada a fazer, nem a avisar.
const existe = ator => (ator.isToken ? Boolean(ator.token?.parent?.tokens.has(ator.token.id)) : game.actors.get(ator.id) === ator);
const avisarErro = ator => erro => { if (existe(ator)) console.warn(`${SISTEMA} | a grade de ${ator.name}:`, erro); };
export const lugaresDe = ator => lugaresDoAtor(ator, itensDe(ator));

// Os lugares reservados por quem está criando vários itens de uma vez: cada um passa pelo preCreate antes de o Foundry
// criar o primeiro, e sem a reserva dois nasceriam no mesmo quadrado. A reserva sai quando o item chega (ou em 10 s).
const reservas = new Map();
function soltar(ator, reserva) {
  const lista = (reservas.get(ator.uuid) ?? []).filter(outra => outra !== reserva);
  if (lista.length) reservas.set(ator.uuid, lista); else reservas.delete(ator.uuid);
}
function reservar(ator, item, grade) {
  const reserva = { item, grade };
  reservas.set(ator.uuid, [...(reservas.get(ator.uuid) ?? []), reserva]);
  setTimeout(() => soltar(ator, reserva), 10000);
}

// O item que chega (a importação, o pedido da loja, o saque, o "+" da ficha, outro ator): o lugar que já traz vale se é
// deste personagem e dá o uso dele; senão, o primeiro lugar livre do uso.
function aoCriar(item, _dados, _opcoes, usuario) {
  const ator = item.parent;
  if (!comGrade(ator) || usuario !== game.user.id) return;
  // Ainda sem _id no preCreate: o id provisório separa os que nascem juntos (senão a reserva de um parece o próprio outro).
  const novo = itemNaRegra(item);
  novo.id ||= `novo:${foundry.utils.randomID()}`;
  if (!tamanhoDoItem(novo)) return;
  const reservados = reservas.get(ator.uuid) ?? [];
  // Com os que estão chegando junto: a mochila que vem cheia já conta, com o lugar que ganhou, para o que vem dentro dela.
  const itens = [...itensDe(ator), ...reservados.map(reserva => reserva.item)];
  const lugares = lugaresDoAtor(ator, itens);
  const outros = [...estadoDe(itensDe(ator)), ...reservados];
  // Dentro da mochila que veio (o C161): no mesmo quadrado, com o uso dela (nas costas, está com o personagem).
  const dona = mochilaDoLugar(novo.grade?.lugar), mochila = dona && itens.find(item => item.id === dona);
  if (mochila) {
    const dentro = { lugar: mochila.grade?.lugar === 'corpo:mochila' ? 'mochila' : novo.grade.lugar, x: novo.grade.x ?? 0, y: novo.grade.y ?? 0, girado: Boolean(novo.grade.girado) };
    if (!conferirLugar(lugares, outros, novo, dentro, { body: bodyDoAtor(ator) })) {
      const final = { ...dentro, rev: revDe(novo) + 1 };
      item.updateSource({ ...mudancasDoUso(novo, usoDoLugar(dentro.lugar)), [CAMINHO]: final });
      reservar(ator, { ...novo, grade: final }, final);
      return;
    }
  }
  const grade = gradeParaUso(novo, usoNoAtor(ator, { ...novo, grade: null }), lugares, outros, { body: bodyDoAtor(ator) });
  const final = grade ? { ...grade, rev: revDe(novo) + 1 } : novo.grade;
  if (grade) item.updateSource({ [CAMINHO]: final });
  reservar(ator, { ...novo, grade: final }, final);
}
function aoChegar(item) {
  const ator = item.parent;
  if (!comGrade(ator)) return;
  const grade = item.getFlag(SISTEMA, FLAG_DA_GRADE);
  const reserva = (reservas.get(ator.uuid) ?? []).find(outra => mesmoLugar(outra.grade, grade) && outra.item.name === item.name);
  if (reserva) soltar(ator, reserva);
}

// O item que muda. Com a grade nas mudanças (o moverNaGrade, a reconciliação, o arrumar), confere se o resto do sistema
// deixou: a arma e o escudo que a conferência das mãos não deixou equipar (o _preUpdate, que roda antes) não vão para a
// mão. Sem a grade, se o uso mudou (ou o item entrou noutro, ou saiu), o lugar acompanha.
const MUDA_O_USO = ['equipada', 'uso', 'instaladoEm', 'instalado'];
function aoMudar(item, mudancas, _opcoes, usuario) {
  const ator = item.parent;
  if (!comGrade(ator) || usuario !== game.user.id) return;
  // A grade que se apaga (o _del) ou se limpa (null) não é um lugar pedido.
  const pedida = foundry.utils.getProperty(mudancas, CAMINHO);
  const lugarPedido = typeof pedida?.lugar === 'string' ? pedida : null;
  const doUso = Object.keys(mudancas.system ?? {}).some(campo => MUDA_O_USO.includes(campo));
  if (!lugarPedido && !doUso) return;
  const system = foundry.utils.mergeObject(foundry.utils.deepClone(item._source.system), mudancas.system ?? {}, { inplace: false });
  const depois = { ...itemNaRegra({ ...item._source, system }), grade: lugarPedido ?? itemNaRegra(item).grade };
  if (lugarPedido) {
    if (['arma', 'armadura'].includes(item.type) && usoDoLugar(lugarPedido.lugar, lugarPedido.uso) === 'equipado' && !system.equipada) delete foundry.utils.getProperty(mudancas, `flags.${SISTEMA}`)[FLAG_DA_GRADE];
    return;
  }
  if (!tamanhoDoItem(depois)) {
    if (item.getFlag(SISTEMA, FLAG_DA_GRADE)) foundry.utils.setProperty(mudancas, CAMINHO, null);
    return;
  }
  const itens = itensDe(ator);
  const grade = gradeParaUso(depois, usoNoAtor(ator, depois), lugaresDoAtor(ator, itens), estadoDe(itens, item.id), { body: bodyDoAtor(ator) });
  if (grade) foundry.utils.setProperty(mudancas, CAMINHO, { ...grade, rev: revDe(item) + 1 });
}

// Grava as grades novas, com o rev de cada item mais 1.
async function gravar(ator, grades) {
  const atualizacoes = Object.entries(grades).filter(([id]) => ator.items.has(id))
    .map(([id, grade]) => ({ _id: id, [CAMINHO]: { ...grade, rev: revDe(ator.items.get(id)) + 1 } }));
  if (atualizacoes.length) await ator.updateEmbeddedDocuments('Item', atualizacoes);
  return atualizacoes.length;
}

// Depois que um lugar some ou encolhe: o que não cabe mais vai para "Para organizar".
export function reconciliarAtor(ator) {
  return naFilaDoInventario([ator], async () => {
    if (!comGrade(ator) || !ator.isOwner || !existe(ator)) return 0;
    const itens = itensDe(ator);
    return gravar(ator, reconciliar(itens, lugaresDoAtor(ator, itens), { body: bodyDoAtor(ator) }));
  });
}
// O ator criado com os itens dentro (o crossover, uma macro): os itens não passam pelo preCreate de cada um; os que chegam
// sem lugar ganham o seu antes de o ator nascer, como na migração.
function aoCriarAtor(ator, _dados, _opcoes, usuario) {
  if (usuario !== game.user.id || !temGrade(ator) || !ator._source.items?.length) return;
  const dados = ator.toObject();
  if (arrumarDadosDoAtor(dados)) ator.updateSource({ items: dados.items });
}
// A mochila (nas costas ou guardada, e o tamanho dela) e os veículos fazem lugares: mudou um deles, confere tudo.
function mexeNosLugares(item, mudancas) {
  if (item.type === 'veiculo') return !mudancas || foundry.utils.hasProperty(mudancas, 'system.tipo');
  // A arma de cyberware que abriu (o C150) toma a mão dela.
  if (item.type === 'cyberware') return Boolean(mudancas) && foundry.utils.hasProperty(mudancas, `flags.${SISTEMA}.aberta`);
  // A que deixou de ser mochila também: o lugar dela some.
  if (mudancas && [FLAG_DA_MOCHILA, `-=${FLAG_DA_MOCHILA}`].some(flag => foundry.utils.hasProperty(mudancas, `flags.${SISTEMA}.${flag}`))) return true;
  return ehCarryall(item) && (!mudancas || foundry.utils.hasProperty(mudancas, CAMINHO));
}
// A mochila que estava nas costas antes de uma mudança feita por outro caminho (o uso na ficha, uma macro): depois dela, o
// conteúdo acompanha (o C161). O moverNaGrade e o moverVarios já mandam tudo junto.
const costasAntes = new Map();
function guardarCostas(item, mudancas, opcoes, usuario) {
  costasAntes.delete(item.uuid);
  if (usuario !== game.user.id || opcoes?.[SISTEMA]?.mochilaJunto || !comGrade(item.parent) || !ehCarryall(item)) return;
  costasAntes.set(item.uuid, idNasCostas(itensDe(item.parent)));
}
function acompanharAMochila(ator, antes) {
  return naFilaDoInventario([ator], async () => {
    if (!comGrade(ator) || !ator.isOwner || !existe(ator)) return;
    const itens = itensDe(ator);
    const mudancas = mudancasDoConteudo(ator, levarOConteudo(itens, antes, idNasCostas(itens)));
    if (mudancas.length) await ator.updateEmbeddedDocuments('Item', mudancas);
  });
}
// A ficha aberta de uma mochila diz o que está dentro (o C160): mudou o lugar, o nome ou a quantidade de um item do mesmo
// dono, ela se desenha de novo.
function redesenharMochilas(item, mudancas = null) {
  if (!comGrade(item.parent) || (mudancas && ![CAMINHO, 'name', 'system.quantidade'].some(campo => foundry.utils.hasProperty(mudancas, campo)))) return;
  for (const outra of item.parent.items) if (outra !== item && ehCarryall(outra)) for (const ficha of Object.values(outra.apps)) if (ficha.rendered) ficha.render();
}
function depoisDoItem(item, mudancas, usuario) {
  if (usuario !== game.user.id || !comGrade(item.parent)) return;
  const ator = item.parent, levou = costasAntes.has(item.uuid), antes = costasAntes.get(item.uuid);
  costasAntes.delete(item.uuid);
  const mexe = mexeNosLugares(item, mudancas);
  if (!levou && !mexe) return;
  (async () => {
    if (levou) await acompanharAMochila(ator, antes);
    if (mexe) await reconciliarAtor(ator);
  })().catch(avisarErro(ator));
}

// Mover pela grade: destino { lugar, x, y, girado }. Confere o lugar, muda o uso pelo lugar (o corpo equipa; o resto do
// sistema ainda confere as mãos) e sobe o rev. Devolve { ok, motivo }. avisar: false, sem o aviso na tela (o pedido da wiki,
// que volta para o jogador com o motivo; o C111).
export function moverNaGrade(item, destino, { avisar = true } = {}) {
  const ator = item.parent;
  return naFilaDoInventario([ator], async () => {
    if (!comGrade(ator) || !podeMexer(ator) || !ator.items.has(item.id)) return { ok: false, motivo: 'Sem permissão para mexer neste inventário.' };
    const documento = ator.items.get(item.id);
    const atual = itemNaRegra(documento);
    const itens = itensDe(ator);
    const pedido = { lugar: destino?.lugar, x: Number(destino?.x) || 0, y: Number(destino?.y) || 0, girado: Boolean(destino?.girado) };
    const motivo = conferirLugar(lugaresDoAtor(ator, itens), estadoDe(itens, item.id), atual, pedido, { body: bodyDoAtor(ator) });
    if (motivo) { if (avisar) ui.notifications.warn(motivo); return { ok: false, motivo }; }
    const uso = usoDoLugar(pedido.lugar, usoNoAtor(ator, atual));
    // As mãos do Foundry contam a arma equipada fora das mãos da grade (em "Para organizar"), o escudo e os braços a mais:
    // sem mãos livres, o motivo diz quantas (o C136; antes, só "a mesa não deixou").
    const empunha = uso === 'equipado' && (documento.type === 'arma' || (documento.type === 'armadura' && documento.system.escudo)) && !documento.system.equipada;
    if (empunha && ator.podeEmpunhar && !ator.podeEmpunhar(documento)) {
      const precisa = documento.type === 'armadura' ? 1 : maosDaArma(documento.system, ator.system.atributos.body.valor);
      const livres = Math.max(0, ator.maosLivres);
      const motivoDasMaos = `${documento.name} não foi para lá: ${ator.name} não tem mãos livres para equipar ${documento.name} (pede ${precisa === 1 ? '1 mão' : `${precisa} mãos`}, ${livres ? `${livres} livre${livres === 1 ? '' : 's'}` : 'nenhuma livre'}; a arma equipada em "Para organizar" também segura uma mão).`;
      if (avisar) ui.notifications.warn(motivoDasMaos);
      return { ok: false, motivo: motivoDasMaos };
    }
    const grade = { ...pedido, ...(pedido.lugar === 'organizar' ? { uso } : {}), rev: revDe(documento) + 1 };
    // A mochila que sai das costas, ou que vai para elas, leva o que está dentro (o C161), na mesma gravação.
    const depois = itens.map(outro => (outro.id === item.id ? { ...outro, grade: pedido } : outro));
    const junto = mudancasDoConteudo(ator, levarOConteudo(depois, idNasCostas(itens), idNasCostas(depois)));
    await ator.updateEmbeddedDocuments('Item', [{ _id: item.id, ...mudancasDoUso(atual, uso), [CAMINHO]: grade }, ...junto], JUNTO());
    const ficou = ator.items.get(item.id)?.getFlag(SISTEMA, FLAG_DA_GRADE);
    return mesmoLugar(ficou, pedido) ? { ok: true, motivo: '' } : { ok: false, motivo: `${documento.name} não foi para lá: a mesa não deixou.` };
  });
}

// Mover vários de uma vez (o C147 e o C149: empunhar trocando, o kit e o desfazer deles): grades: { [id]: grade }. Tudo ou
// nada: confere o resultado inteiro antes; grava primeiro o que sai do corpo (as mãos ficam livres para o que entra) e
// depois o resto; se a mesa não deixou algum (a conferência das mãos), volta todos. Devolve { ok, motivo, antes, revs },
// com o que o desfazerNaGrade precisa.
export function moverVarios(ator, grades, { avisar = true } = {}) {
  return naFilaDoInventario([ator], async () => {
    const recusar = motivo => { if (avisar) ui.notifications.warn(motivo); return { ok: false, motivo }; };
    if (!comGrade(ator) || !podeMexer(ator)) return recusar('Sem permissão para mexer neste inventário.');
    if (Object.keys(grades).some(id => !ator.items.get(id)?.getFlag(SISTEMA, FLAG_DA_GRADE)?.lugar)) return recusar('O inventário mudou: confira de novo.');
    const itens = itensDe(ator);
    // A mochila que troca de lugar nas costas leva o que está dentro, menos o que já tem um pedido (o C161).
    const trocou = itens.map(item => (grades[item.id] ? { ...item, grade: grades[item.id] } : item));
    grades = { ...levarOConteudo(trocou, idNasCostas(itens), idNasCostas(trocou)), ...grades };
    const ids = Object.keys(grades);
    const pedidas = Object.fromEntries(ids.map(id => [id, { lugar: grades[id].lugar, x: Number(grades[id].x) || 0, y: Number(grades[id].y) || 0, girado: Boolean(grades[id].girado), ...(grades[id].uso ? { uso: grades[id].uso } : {}) }]));
    const depois = itens.map(item => (pedidas[item.id] ? { ...item, grade: pedidas[item.id] } : item));
    const lugares = lugaresDoAtor(ator, depois);
    for (const id of ids) {
      const motivo = conferirLugar(lugares, estadoDe(depois, id), depois.find(item => item.id === id), pedidas[id], { body: bodyDoAtor(ator) });
      if (motivo) return recusar(motivo);
    }
    const antes = Object.fromEntries(ids.map(id => [id, { ...ator.items.get(id).getFlag(SISTEMA, FLAG_DA_GRADE), uso: usoNoAtor(ator, itens.find(item => item.id === id)) }]));
    const gravarVarias = async alvo => {
      const mudancas = ids.map(id => {
        const item = itemNaRegra(ator.items.get(id));
        const uso = usoDoLugar(alvo[id].lugar, alvo[id].uso ?? usoNoAtor(ator, item));
        const { lugar: onde, x = 0, y = 0, girado = false } = alvo[id];
        return { uso, dados: { _id: id, ...mudancasDoUso(item, uso), [CAMINHO]: { lugar: onde, x, y, girado, ...(onde === 'organizar' ? { uso } : {}), rev: revDe(ator.items.get(id)) + 1 } } };
      });
      for (const fase of [mudancas.filter(m => m.uso !== 'equipado'), mudancas.filter(m => m.uso === 'equipado')]) if (fase.length) await ator.updateEmbeddedDocuments('Item', fase.map(m => m.dados), JUNTO());
    };
    await gravarVarias(pedidas);
    const falhou = ids.find(id => !mesmoLugar(ator.items.get(id)?.getFlag(SISTEMA, FLAG_DA_GRADE), pedidas[id]));
    if (falhou) {
      await gravarVarias(antes);
      return recusar(`${ator.items.get(falhou)?.name ?? 'O item'} não foi para lá (as mãos ocupadas?): nada mudou.`);
    }
    return { ok: true, motivo: '', antes, revs: Object.fromEntries(ids.map(id => [id, revDe(ator.items.get(id))])) };
  });
}

// O botão "Arrumar": tudo de novo, do maior para o menor, sem mudar o uso de nenhum item. O que está na mochila fora das
// costas fica nela (o C161).
export function arrumarAtor(ator) {
  return naFilaDoInventario([ator], async () => {
    if (!comGrade(ator) || !podeMexer(ator)) return 0;
    const itens = itensDe(ator), lugares = lugaresDoAtor(ator, itens);
    const ficam = itens.filter(item => mochilaDoLugar(item.grade?.lugar) && lugares.some(lugar => lugar.id === item.grade.lugar));
    const resultado = arrumar(itens.filter(item => !ficam.includes(item)).map(item => ({ ...item, uso: usoNoAtor(ator, item) })), lugares, { body: bodyDoAtor(ator), fixos: estadoDe(ficam) });
    return gravar(ator, Object.fromEntries(Object.entries(resultado).filter(([id, grade]) => !mesmoLugar(itens.find(item => item.id === id)?.grade, grade))));
  });
}

// O Desfazer da ficha (o C138): volta o que um movimento ou o ARRUMAR mudou, se nada mais mexeu nesses itens depois (o
// rev de cada um é o que ficou). antes: { id: grade }; revs: { id: rev depois }. O movimento volta pelo moverNaGrade (o uso
// e as mãos voltam junto); o ARRUMAR não muda o uso, e volta só o lugar. Devolve { ok, motivo }.
export const MOTIVO_DO_DESFAZER = 'O inventário mudou depois: não dá para desfazer.';
export async function desfazerNaGrade(ator, antes, revs, { movimento = false } = {}) {
  const ids = Object.keys(antes);
  const mudou = () => ids.some(id => !ator.items.has(id) || revDe(ator.items.get(id)) !== revs[id]);
  if (!comGrade(ator) || !podeMexer(ator)) return { ok: false, motivo: 'Sem permissão para mexer neste inventário.' };
  if (mudou()) return { ok: false, motivo: MOTIVO_DO_DESFAZER };
  if (movimento) return ids.length > 1 ? moverVarios(ator, antes, { avisar: false }) : moverNaGrade(ator.items.get(ids[0]), antes[ids[0]], { avisar: false });
  return naFilaDoInventario([ator], async () => {
    if (mudou()) return { ok: false, motivo: MOTIVO_DO_DESFAZER };
    await gravar(ator, Object.fromEntries(ids.map(id => [id, { lugar: antes[id].lugar, x: antes[id].x ?? 0, y: antes[id].y ?? 0, girado: Boolean(antes[id].girado), ...(antes[id].uso ? { uso: antes[id].uso } : {}) }])));
    return { ok: true, motivo: '' };
  });
}

// Os itens sem lugar (o contêiner que deixou de ser loja): ganham o seu, sem mexer nos outros.
export function arrumarOsSemLugar(ator) {
  return naFilaDoInventario([ator], async () => {
    if (!comGrade(ator) || !ator.isOwner || !existe(ator)) return 0;
    const dados = ator.toObject();
    if (!arrumarDadosDoAtor(dados)) return 0;
    return gravar(ator, Object.fromEntries(dados.items.filter(item => !ator.items.get(item._id)?.getFlag(SISTEMA, FLAG_DA_GRADE) && item.flags?.[SISTEMA]?.[FLAG_DA_GRADE])
      .map(item => [item._id, item.flags[SISTEMA][FLAG_DA_GRADE]])));
  });
}

// O item que chega de outra grade (o arrasto de uma ficha para outra): confere o quadrado antes; vai pelo caminho de
// sempre (do contêiner, o "Pegar", que cobra o que for de cobrar; para o contêiner, com "Criar e pôr itens"; entre
// personagens, o levarItem) e, se virou um item novo, vai para o quadrado. O que somou numa pilha que já estava lá fica
// no lugar dela. Devolve { ok, motivo }.
export async function receberNaGrade(alvo, documento, destino) {
  const origem = documento?.parent ?? null;
  if (!documento || !comGrade(alvo)) return { ok: false, motivo: 'Este inventário não recebe itens.' };
  if (origem?.uuid === alvo.uuid) return moverNaGrade(documento, destino);
  const recusar = motivo => { ui.notifications.warn(motivo); return { ok: false, motivo }; };
  if (!alvo.isOwner) return recusar(`${alvo.name}: sem permissão para pôr itens aqui.`);
  if (alvo.type === 'conteiner' && !game.user.isGM && !alvo.system.permissoes.criar) return recusar(`${alvo.name}: sem permissão para pôr itens aqui (o mestre libera nas configurações do contêiner).`);
  const itens = itensDe(alvo);
  const chegando = { ...itemNaRegra(documento), id: `chegando:${documento.id}`, grade: null };
  const pedido = { lugar: destino?.lugar, x: Number(destino?.x) || 0, y: Number(destino?.y) || 0, girado: Boolean(destino?.girado) };
  const motivo = conferirLugar(lugaresDoAtor(alvo, itens), estadoDe(itens), chegando, pedido, { body: bodyDoAtor(alvo) });
  if (motivo) return recusar(motivo);
  const antes = new Set(alvo.items.map(item => item.id));
  const criado = origem?.type === 'conteiner' && alvo.type === 'personagem' ? await pegarDoConteiner(origem, documento, { para: alvo }) : await levarItem(documento, alvo);
  if (!criado) return { ok: false, motivo: `${documento.name} não veio.` };
  if (antes.has(criado.id)) return { ok: true, motivo: '' };
  return moverNaGrade(criado, pedido);
}

// Juntar uma pilha na outra (o C111, o pedido da wiki; o CORE junta pelo mesmaPilha): o destino enche até o teto da grade,
// e o resto fica na origem; sem resto, a origem sai. A pilha com upgrades não sai (eles ficariam soltos). Devolve
// { ok, motivo }.
export function juntarNaGrade(origem, destino, { avisar = true } = {}) {
  const ator = origem?.parent;
  return naFilaDoInventario([ator], async () => {
    const recusar = motivo => { if (avisar) ui.notifications.warn(motivo); return { ok: false, motivo }; };
    if (!comGrade(ator) || !podeMexer(ator)) return recusar('Sem permissão para mexer neste inventário.');
    const de = ator.items.get(origem.id), para = ator.items.get(destino?.id);
    if (!de || !para || de.id === para.id) return recusar('Juntar com qual pilha?');
    if (upgradesDaPilha(de)) return recusar(`Retire os upgrades de ${de.name} antes de juntar.`);
    if (!mesmaPilha(de, { type: para.type, name: para.name, upgrades: upgradesDaPilha(para) })) return recusar(`${de.name} não junta com ${para.name}.`);
    const [deQtd, paraQtd] = [quantidadeDaPilha(de.system.quantidade), quantidadeDaPilha(para.system.quantidade)];
    if (!deQtd) return recusar(MOTIVO_DA_VAZIA(de.name));
    const juntou = juntarPilhas(deQtd, paraQtd, limiteDaPilha(itemNaRegra(para)));
    if (!juntou) return recusar(`${para.name} já está cheia.`);
    await para.update({ 'system.quantidade': juntou.destino });
    if (juntou.origem) await de.update({ 'system.quantidade': juntou.origem });
    else await de.delete();
    return { ok: true, motivo: '' };
  });
}

export const API = { moverNaGrade, moverVarios, juntarNaGrade, arrumarAtor, desfazerNaGrade, arrumarOsSemLugar, receberNaGrade, reconciliarAtor, lugaresDe, itemNaRegra };

// O BODY de antes de uma mudança (o C136): o quadro linear muda o BODY pelo efeito do item vestido, sem mexer no atributo.
// Mudou, a grade confere de novo (a arma branca de duas mãos que só ia numa mão com o BODY 8 volta a pedir as duas).
const bodyAntes = new Map();
const guardarBody = ator => { if (ator && comGrade(ator)) bodyAntes.set(ator.uuid, bodyDoAtor(ator)); };
function conferirBody(ator, usuario) {
  if (!ator || usuario !== game.user.id || !bodyAntes.has(ator.uuid)) return;
  const antes = bodyAntes.get(ator.uuid);
  bodyAntes.delete(ator.uuid);
  if (comGrade(ator) && antes !== bodyDoAtor(ator)) reconciliarAtor(ator).catch(avisarErro(ator));
}
const atorDoEfeito = efeito => (efeito.parent?.documentName === 'Actor' ? efeito.parent : efeito.parent?.parent ?? null);

export function registrarInventarioGrade() {
  Hooks.on('preUpdateItem', item => guardarBody(item.parent));
  Hooks.on('preDeleteItem', item => guardarBody(item.parent));
  Hooks.on('preUpdateActor', ator => guardarBody(ator));
  for (const fase of ['Create', 'Update', 'Delete']) {
    Hooks.on(`pre${fase}ActiveEffect`, efeito => guardarBody(atorDoEfeito(efeito)));
    Hooks.on(`${fase.toLowerCase()}ActiveEffect`, (efeito, ...resto) => conferirBody(atorDoEfeito(efeito), resto.at(-1)));
  }
  Hooks.on('preCreateItem', aoCriar);
  Hooks.on('createItem', aoChegar);
  Hooks.on('preUpdateItem', aoMudar);
  Hooks.on('preUpdateItem', guardarCostas);
  Hooks.on('updateItem', (item, mudancas, _opcoes, usuario) => { depoisDoItem(item, mudancas, usuario); conferirBody(item.parent, usuario); });
  Hooks.on('deleteItem', (item, _opcoes, usuario) => { depoisDoItem(item, null, usuario); conferirBody(item.parent, usuario); });
  for (const gancho of ['createItem', 'deleteItem']) Hooks.on(gancho, item => redesenharMochilas(item));
  Hooks.on('updateItem', (item, mudancas) => redesenharMochilas(item, mudancas));
  Hooks.on('preCreateActor', aoCriarAtor);
  // A moradia nova e o contêiner de outro tamanho reconciliam; o contêiner que deixou de ser loja arruma o que não tem lugar.
  Hooks.on('updateActor', (ator, mudancas, _opcoes, usuario) => {
    conferirBody(ator, usuario);
    if (usuario !== game.user.id || !comGrade(ator)) return;
    if (foundry.utils.hasProperty(mudancas, 'system.tipo')) arrumarOsSemLugar(ator).catch(avisarErro(ator));
    if (['system.moradia', 'system.grade'].some(campo => foundry.utils.hasProperty(mudancas, campo))) reconciliarAtor(ator).catch(avisarErro(ator));
  });
}

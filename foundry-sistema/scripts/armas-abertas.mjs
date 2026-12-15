// Abrir e fechar a arma do cyberware que ocupa a mão (o C150; a regra em regras-armas-abertas.mjs). O estado é a flag
// "aberta" do cyberware, e o braço, o lado que o item já tinha (o C30). Atacar com ela fechada abre sozinho, se a mão está
// livre: sacar e guardar não gasta Ação. Aberta, o ator tem uma mão a menos (o maosLivres), e o encaixe dela no inventário
// recusa outra arma.
import { SISTEMA } from './config.mjs';
import { encaixesDoItem } from './compartilhado/regras-grade.mjs';
import { bodyDoAtor, itemNaRegra, temGrade } from './regras-grade-ator.mjs';
import { ocupaAMao, ondeAbrir } from './regras-armas-abertas.mjs';

export const FLAG_ABERTA = 'aberta';
const itensDe = ator => ator.items.map(itemNaRegra);
// O cyberware de onde vem a arma (a flag armaDoCyberware), se é dos que ocupam a mão; senão, null.
export function cyberwareQueAbre(arma) {
  const item = arma?.type === 'cyberware' ? arma : arma?.actor?.items.get(arma?.getFlag?.(SISTEMA, 'armaDoCyberware') ?? '');
  return item && ocupaAMao(itemNaRegra(item)) ? item : null;
}
export const estaAberta = item => Boolean(item?.getFlag?.(SISTEMA, FLAG_ABERTA));

// O que está em cada mão da grade: { 'corpo:maoPrincipal': 'Faca', ... }. Conta a outra arma de cyberware já aberta.
function maosOcupadas(ator, menos) {
  const itens = itensDe(ator), body = bodyDoAtor(ator), maos = {};
  for (const item of itens) {
    if (!String(item.grade?.lugar ?? '').startsWith('corpo:mao')) continue;
    for (const mao of encaixesDoItem(item, item.grade.lugar, body) ?? [item.grade.lugar]) maos[mao] = item.name;
  }
  for (const aberta of ator.armasAbertas) if (aberta.id !== menos && aberta.mao) maos[aberta.mao] = aberta.nome;
  return maos;
}

// Por que ela não abre agora ('' se abre, ou se já está aberta), e em que braço.
export function conferirAbrir(item) {
  const ator = item?.actor;
  if (!ator || estaAberta(item)) return { lado: '', motivo: '' };
  if (!item.system.instalado) return { lado: '', motivo: 'não está instalada.' };
  const onde = temGrade(ator) ? ondeAbrir(itemNaRegra(item), itensDe(ator), maosOcupadas(ator, item.id)) : { lado: '', motivo: '' };
  if (onde.motivo) return onde;
  // O escudo, a arma equipada em "Para organizar" e o capanga, que não tem os encaixes: vale a conta das mãos.
  return ator.maosLivres < 1 ? { lado: '', motivo: 'nenhuma mão livre. Largue (não gasta Ação) ou guarde uma arma antes de abrir.' } : onde;
}

// Abre; devolve se ficou aberta. Sem o braço escolhido, fica no da mão livre, e o aviso diz qual (a ficha do item troca).
export async function abrirArma(item) {
  if (!item?.isOwner || !ocupaAMao(itemNaRegra(item))) return false;
  if (estaAberta(item)) return true;
  const { lado, motivo } = conferirAbrir(item);
  if (motivo) { ui.notifications.warn(`${item.name} não abre: ${motivo}`); return false; }
  const novoLado = Boolean(lado) && !item.ladoDoCyberware;
  await item.update({ [`flags.${SISTEMA}.${FLAG_ABERTA}`]: true, ...(novoLado ? { 'system.lado': lado } : {}) });
  if (novoLado) ui.notifications.info(`${item.name}: ficou no ${lado === 'braco-direito' ? 'braço direito (a mão principal)' : 'braço esquerdo (a mão secundária)'}. Troque o lado na ficha do item.`);
  return true;
}
export async function fecharArma(item) {
  if (!item?.isOwner || !estaAberta(item)) return false;
  await item.unsetFlag(SISTEMA, FLAG_ABERTA);
  return true;
}
export const alternarArma = item => (estaAberta(item) ? fecharArma(item) : abrirArma(item));

// Tirada do corpo, ou com o braço trocado, ela fecha: a mão de antes fica livre, e a nova é conferida ao abrir de novo.
export function registrarArmasAbertas() {
  Hooks.on('preUpdateItem', (item, mudancas) => {
    if (item.type !== 'cyberware' || !estaAberta(item)) return;
    const s = mudancas.system ?? {};
    const abrindo = foundry.utils.getProperty(mudancas, `flags.${SISTEMA}.${FLAG_ABERTA}`) === true;
    if (!abrindo && (s.instalado === false || ('lado' in s && s.lado !== item.system.lado) || ('instaladoEm' in s && s.instaladoEm !== item.system.instaladoEm))) foundry.utils.setProperty(mudancas, `flags.${SISTEMA}.${FLAG_ABERTA}`, false);
  });
  // O lado do cyberbraço leva o das armas dele.
  Hooks.on('updateItem', (item, mudancas, _opcoes, usuario) => {
    if (usuario !== game.user.id || item.type !== 'cyberware' || !item.actor || !('lado' in (mudancas.system ?? {})) || !item.system.fundacional) return;
    for (const arma of item.instalados.filter(estaAberta)) fecharArma(arma);
  });
}
export const API = { abrirArma, fecharArma, alternarArma, conferirAbrir, estaAberta };

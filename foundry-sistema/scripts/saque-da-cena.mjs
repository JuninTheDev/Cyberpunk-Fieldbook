// O saque da cena (o C152; a escolha 14B do usuário, 2026-12-15): o mestre junta num contêiner de saque o que os NPCs
// derrotados da cena carregam (o cyberware instalado fica no corpo), confere, e só então abre para os jogadores, que pegam
// item por item pela ficha dele. Os eddies dos derrotados ficam anotados no saque, e o mestre os divide pelo grupo (o C155).
import { esc } from './combate/apoio.mjs';
import { SISTEMA } from './config.mjs';
import { grupoDaMesa, registrarAcaoDoGrupo } from './grupo-mesa.mjs';
import { mudarDeMaos } from './mudar-de-maos.mjs';
import { alturaQueCabe, despojos, dividirEddies } from './regras-saque.mjs';

const { DialogV2 } = foundry.applications.api;
export const FLAG_DO_SAQUE = 'saque';
const { NONE, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
const SACOLA = 'icons/svg/item-bag.svg';

// Derrotado: o marcado na iniciativa, o com o estado de morto, ou o que está com menos de 1 de HP.
const derrotado = token => Boolean(token.combatant?.defeated) || Boolean(token.actor?.statuses?.has(CONFIG.specialStatusEffects.DEFEATED)) || token.actor?.system?.hp?.value < 1;

// Os NPCs da cena (capanga ou personagem sem jogador), um por ator: [{ token, ator, derrotado, itens, dinheiro }], com os
// derrotados primeiro e, entre eles, pelo nome (a ordem dos tokens na cena varia). Quem não tem nada para deixar fica de fora.
export function npcsDaCena(cena = canvas.scene) {
  const vistos = new Set();
  return (cena?.tokens.contents ?? []).filter(token => {
    const ator = token.actor;
    if (!['personagem', 'capanga'].includes(ator?.type) || ator.hasPlayerOwner || vistos.has(ator.uuid)) return false;
    return vistos.add(ator.uuid);
  }).map(token => ({ token, ator: token.actor, derrotado: derrotado(token), itens: despojos(token.actor.items.map(item => item.toObject())), dinheiro: Number(token.actor.system.dinheiro) || 0 }))
    .filter(npc => npc.itens.length || npc.dinheiro).sort((a, b) => Number(b.derrotado) - Number(a.derrotado) || a.ator.name.localeCompare(b.ator.name));
}

// Junta: de cada NPC ({ token, ator, itens: [ids], dinheiro }), os itens escolhidos viram um contêiner de saque fechado (só o
// mestre vê), com um token escondido onde está o primeiro. Devolve o contêiner, ou null.
export async function juntarSaque(npcs, { nome = '', cena = canvas.scene } = {}) {
  if (!game.user.isGM) { ui.notifications.warn('Só o mestre junta o saque.'); return null; }
  const dinheiro = npcs.reduce((soma, npc) => soma + (Number(npc.dinheiro) || 0), 0);
  const titulo = nome.trim() || `Saque: ${cena?.name ?? 'a cena'}`;
  const criar = novos => ({
    name: titulo, type: 'conteiner', img: SACOLA, ownership: { default: NONE },
    prototypeToken: { name: titulo, actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL, texture: { src: SACOLA } },
    system: { tipo: 'saque', grade: { l: 10, a: alturaQueCabe(novos) } }, flags: { [SISTEMA]: { [FLAG_DO_SAQUE]: { dinheiro, de: [...new Set(npcs.map(npc => npc.ator.name))] } } }
  });
  const feito = await mudarDeMaos({ origens: npcs.filter(npc => npc.itens.length).map(npc => ({ ator: npc.ator, itens: npc.itens })), criar, juntar: true });
  if (!feito.ok) { ui.notifications.warn(feito.motivo); return null; }
  for (const npc of npcs) if (npc.dinheiro) await npc.ator.mudarComExtrato('dinheiro', { acao: 'subtrair', valor: npc.dinheiro, motivo: titulo });
  const perto = npcs[0]?.token;
  if (cena && perto) {
    const token = await feito.destino.getTokenDocument({ x: perto.x, y: perto.y, hidden: true, sort: 100 }, { parent: cena });
    await cena.createEmbeddedDocuments('Token', [token.toObject()]);
  }
  return feito.destino;
}

export const saqueAberto = conteiner => conteiner.ownership.default >= OWNER;
// Abre ou fecha para os jogadores: a permissão e os tokens dele em todas as cenas.
export async function abrirSaque(conteiner, aberto = true) {
  if (!game.user.isGM || conteiner?.type !== 'conteiner') return false;
  await conteiner.update({ 'ownership.default': aberto ? OWNER : NONE });
  for (const cena of game.scenes) {
    const tokens = cena.tokens.filter(token => token.actorId === conteiner.id && token.hidden === aberto);
    if (tokens.length) await cena.updateEmbeddedDocuments('Token', tokens.map(token => ({ _id: token.id, hidden: !aberto })));
  }
  if (aberto) {
    await ChatMessage.implementation.create({
      speaker: { alias: conteiner.name },
      content: `<div class="${SISTEMA} cartao saque-aberto"><p>@UUID[${conteiner.uuid}]{${esc(conteiner.name)}}: aberto para o grupo. Cada um pega o que for levar.</p></div>`
    });
  }
  return true;
}

// Divide os eddies por igual entre os atores, com a linha no extrato de cada um e um cartão na mesa. Devolve o que cada um
// recebeu.
export async function dividirEntre(total, atores, motivo) {
  const partes = dividirEddies(total, atores.length);
  for (const [i, parte] of partes.entries()) if (parte) await atores[i].mudarComExtrato('dinheiro', { acao: 'somar', valor: parte, motivo });
  if (partes.length) {
    const linhas = atores.map((ator, i) => `<li>${esc(ator.name)}: <b>+${partes[i]}eb</b></li>`).join('');
    await ChatMessage.implementation.create({ speaker: { alias: 'Recompensa' }, content: `<div class="${SISTEMA} cartao recompensa"><p>${esc(motivo)}: ${total}eb para o grupo.</p><ul>${linhas}</ul></div>` });
  }
  return partes;
}

// O botão do saque: os eddies dos derrotados, divididos pelo grupo da mesa. Uma vez só.
export async function dividirDoSaque(conteiner) {
  const guardado = () => Number(conteiner.getFlag(SISTEMA, FLAG_DO_SAQUE)?.dinheiro) || 0;
  const total = guardado(), grupo = grupoDaMesa();
  if (!game.user.isGM || !total) return [];
  if (!grupo.length) { ui.notifications.warn('Nenhum personagem no grupo para receber os eddies.'); return []; }
  const sim = await DialogV2.confirm({
    window: { title: 'Dividir os eddies' }, classes: [SISTEMA, 'dividir-eddies'], rejectClose: false,
    content: `<p>Dividir <b>${total}eb</b> entre ${grupo.map(ator => esc(ator.name)).join(', ')}?</p>`
  });
  if (!sim || guardado() !== total) return [];
  await conteiner.setFlag(SISTEMA, FLAG_DO_SAQUE, { ...conteiner.getFlag(SISTEMA, FLAG_DO_SAQUE), dinheiro: 0 });
  return dividirEntre(total, grupo, conteiner.name);
}

// Uma linha da lista de itens: a caixa, a quantidade, o nome e o que está dentro.
export const linhaDoItem = (item, grupo, marcado) => `<li><label><input type="checkbox" name="${esc(grupo)}" value="${esc(item.id)}"${marcado ? ' checked' : ''}> ${item.quantidade > 1 ? `${item.quantidade}× ` : ''}${esc(item.nome)}${item.dentro?.length ? ` <small>com ${item.dentro.map(esc).join(', ')}</small>` : ''}</label></li>`;
// A caixa do grupo marca e desmarca as dele; as dele, marcadas em parte, deixam a do grupo no meio.
export function ligarCaixas(raiz) {
  for (const fieldset of raiz.querySelectorAll('fieldset[data-grupo]')) {
    const todas = fieldset.querySelector('legend input'), caixas = [...fieldset.querySelectorAll('ul input')];
    if (!todas || !caixas.length) continue;
    todas.addEventListener('change', () => { for (const caixa of caixas) caixa.checked = todas.checked; });
    const acertar = () => { const n = caixas.filter(caixa => caixa.checked).length; todas.checked = n === caixas.length; todas.indeterminate = n > 0 && n < caixas.length; };
    for (const caixa of caixas) caixa.addEventListener('change', acertar);
  }
}

export async function abrirSaqueDaCena(cena = canvas.scene) {
  if (!game.user.isGM) { ui.notifications.warn('Só o mestre junta o saque.'); return null; }
  const npcs = npcsDaCena(cena);
  if (!npcs.length) { ui.notifications.info('Nenhum NPC com itens nesta cena.'); return null; }
  const bloco = (npc, i) => `<fieldset data-grupo="${i}"><legend><label><input type="checkbox" name="npc" value="${i}"${npc.derrotado ? ' checked' : ''}> ${esc(npc.token.name)}</label> <small>${npc.derrotado ? 'derrotado' : 'de pé'}${npc.dinheiro ? ` · ${npc.dinheiro}eb` : ''}</small></legend><ul>${npc.itens.map(item => linhaDoItem(item, `npc-${i}`, npc.derrotado)).join('')}</ul></fieldset>`;
  const escolha = await DialogV2.wait({
    window: { title: 'Saque da cena', icon: 'fa-solid fa-sack-xmark', resizable: true }, classes: [SISTEMA, 'saque-da-cena', 'themed', 'theme-dark'], position: { width: 560 }, rejectClose: false,
    content: `<label>Nome do saque <input type="text" name="nome" maxlength="80" value="${esc(`Saque: ${cena.name}`)}"></label><div class="lista-de-itens-do-mestre">${npcs.map(bloco).join('')}</div><p class="hint">O cyberware instalado fica no corpo. Só você vê o saque até abrir para os jogadores.</p>`,
    render: (evento, janela) => ligarCaixas(janela.element),
    buttons: [
      { action: 'juntar', label: 'Juntar', icon: 'fa-solid fa-sack-xmark', default: true, callback: (evento, botao) => {
        const marcados = nome => [...botao.form.querySelectorAll(`input[name="${nome}"]:checked`)].map(caixa => caixa.value);
        const doNpc = botao.form.querySelectorAll('input[name="npc"]');
        return { nome: botao.form.elements.nome.value, npcs: npcs.map((npc, i) => ({ token: npc.token, ator: npc.ator, itens: marcados(`npc-${i}`), dinheiro: doNpc[i].checked || doNpc[i].indeterminate ? npc.dinheiro : 0 })).filter(npc => npc.itens.length || npc.dinheiro) };
      } },
      { action: 'cancelar', label: 'Cancelar', icon: 'fa-solid fa-xmark' }
    ]
  });
  if (!escolha?.npcs) return null;
  if (!escolha.npcs.some(npc => npc.itens.length)) { ui.notifications.warn('Escolha ao menos um item para o saque.'); return null; }
  const saque = await juntarSaque(escolha.npcs, { nome: escolha.nome, cena });
  saque?.sheet.render({ force: true });
  return saque;
}

export function registrarSaqueDaCena() {
  registrarAcaoDoGrupo('saque', { rotulo: 'Saque da cena', icone: 'fa-solid fa-sack-xmark', fazer: () => abrirSaqueDaCena() });
}

export const API = { npcsDaCena, juntarSaque, abrirSaque, saqueAberto, dividirEntre, dividirDoSaque, abrirSaqueDaCena };

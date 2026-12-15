// O item com segredo (o C157; a escolha 17A do usuário, 2026-12-15): o jogador vê o nome público (o do item), o mestre vê o
// nome real, e revela para um jogador ou para todos. O nome real fica no servidor da wiki, só do mestre
// (campanhas/<id>/segredos.json), como o defeito escondido (o C71): o jogador dono do item lê as flags dele pelo console.
// O item leva só uma marca (um código sem sentido), que acompanha a cópia quando ele muda de mãos; para a marca não
// denunciar o item, todos os itens do mesmo dono ganham uma quando o mestre guarda um segredo.
import { esc } from './combate/apoio.mjs';
import { SISTEMA } from './config.mjs';
import { campanhaDoMundo, wikiFetch } from './wiki.mjs';

const { DialogV2 } = foundry.applications.api;
const MARCA = 'marca';
const CONSULTA = `${SISTEMA}.segredoDoItem`;
const SEI = 'segredosQueSei';
const cache = new Map();

async function rotaDaCampanha() {
  const campanha = await campanhaDoMundo();
  if (!campanha?.id || campanha.erro) throw new Error('Este mundo não está ligado a uma campanha da wiki: o segredo do item fica no servidor dela (escolha a Campanha da wiki nas configurações do sistema).');
  return `/api/campanhas/${encodeURIComponent(campanha.id)}/segredos`;
}
const gravar = async (chave, segredo) => {
  const { segredos } = await wikiFetch(await rotaDaCampanha(), { method: 'PUT', body: { chave, segredo } });
  if (segredos?.[chave]) cache.set(chave, segredos[chave]); else cache.delete(chave);
};
const redesenhar = item => { if (item.sheet?.rendered) item.sheet.render(); if (item.actor?.sheet?.rendered) item.actor.sheet.render(); };

export async function carregar() {
  if (!game.user.isGM) return cache;
  const campanha = await campanhaDoMundo();
  if (!campanha?.id || campanha.erro) return cache;
  const { segredos = {} } = await wikiFetch(await rotaDaCampanha());
  cache.clear();
  for (const [chave, segredo] of Object.entries(segredos)) cache.set(chave, segredo);
  return cache;
}

// O segredo do item: { nome, descricao, sabem } no navegador do mestre; o que foi contado a este jogador, no dele; ou null.
export function segredoDo(item) {
  const marca = item?.getFlag?.(SISTEMA, MARCA);
  if (!marca) return null;
  if (game.user.isGM) return cache.get(marca) ?? null;
  return game.settings.get(SISTEMA, SEI)?.[marca] ?? null;
}

// A marca do item, com uma em cada item do mesmo dono (ou só nele, o item solto na aba de Itens).
async function marcar(item) {
  const todos = (item.actor ? item.actor.items.contents : [item]).filter(outro => !outro.getFlag(SISTEMA, MARCA));
  const mudancas = todos.map(outro => ({ _id: outro.id, [`flags.${SISTEMA}.${MARCA}`]: foundry.utils.randomID() }));
  if (mudancas.length) await (item.actor ? item.actor.updateEmbeddedDocuments('Item', mudancas) : item.update(mudancas[0]));
  return item.getFlag(SISTEMA, MARCA);
}

// Guarda (ou muda) o segredo: { nome, descricao }, o nome real e o que ele é.
export async function guardar(item, { nome, descricao = '' }) {
  if (!game.user.isGM) { ui.notifications.warn('Só o mestre guarda um segredo.'); return false; }
  if (!String(nome ?? '').trim()) { ui.notifications.warn('Escreva o nome real do item.'); return false; }
  // A rota antes: sem a campanha da wiki, nada muda no item.
  await rotaDaCampanha();
  const chave = await marcar(item);
  await gravar(chave, { nome: nome.trim(), descricao: descricao.trim(), item: item.name, ator: item.actor?.name ?? '', sabem: cache.get(chave)?.sabem ?? [] });
  redesenhar(item);
  return true;
}

export async function esquecer(item) {
  if (!game.user.isGM || !segredoDo(item)) return false;
  await gravar(item.getFlag(SISTEMA, MARCA), null);
  redesenhar(item);
  return true;
}

// Conta a um jogador conectado, numa janela só dele (o query do Foundry vai só ao navegador dele; a mensagem sussurrada
// passa pelos outros). O navegador dele guarda, e a ficha do item mostra o que ele sabe.
export async function contarPara(item, usuario) {
  const segredo = game.user.isGM ? segredoDo(item) : null;
  if (!segredo) return false;
  if (!usuario?.active) { ui.notifications.warn(`${usuario?.name ?? 'O jogador'} não está conectado.`); return false; }
  await usuario.query(CONSULTA, { marca: item.getFlag(SISTEMA, MARCA), publico: item.name, nome: segredo.nome, descricao: segredo.descricao }, { timeout: 10000 });
  if (!segredo.sabem.includes(usuario.name)) await gravar(item.getFlag(SISTEMA, MARCA), { ...segredo, sabem: [...segredo.sabem, usuario.name] });
  redesenhar(item);
  return true;
}

// Revela a todos: o item (e as cópias com a mesma marca, a pilha dividida) ganha o nome real e a descrição; o servidor
// esquece o segredo, e a mesa vê o cartão.
export async function revelar(item) {
  const segredo = game.user.isGM ? segredoDo(item) : null;
  if (!segredo) return false;
  const marca = item.getFlag(SISTEMA, MARCA), publico = item.name;
  const mudanca = { name: segredo.nome, ...(segredo.descricao ? { 'system.descricao': `<p>${esc(segredo.descricao)}</p>${item.system.descricao ?? ''}` } : {}) };
  const iguais = [...game.items, ...game.actors.contents.flatMap(ator => ator.items.contents)].filter(outro => outro.getFlag(SISTEMA, MARCA) === marca);
  for (const outro of new Set([item, ...iguais])) await outro.update(mudanca);
  await gravar(marca, null);
  await ChatMessage.implementation.create({
    speaker: { alias: item.actor?.name ?? 'Mestre' },
    content: `<div class="${SISTEMA} cartao segredo-revelado"><p>${esc(publico)} é, na verdade, <b>${esc(segredo.nome)}</b>.</p>${segredo.descricao ? `<p>${esc(segredo.descricao)}</p>` : ''}</div>`
  });
  redesenhar(item);
  return true;
}

// A janela do mestre: o nome real, o que ele é, e a quem contar.
export async function abrirSegredo(item) {
  if (!game.user.isGM) return null;
  const segredo = segredoDo(item);
  const jogadores = game.users.filter(usuario => !usuario.isGM && usuario.active);
  const escolha = await DialogV2.wait({
    window: { title: `Segredo: ${item.name}`, icon: 'fa-solid fa-user-secret' }, classes: [SISTEMA, 'segredo-do-item', 'themed', 'theme-dark'], position: { width: 460 }, rejectClose: false,
    content: `<p>Os jogadores veem <b>${esc(item.name)}</b>. Só você vê o que está aqui.</p>
      <label>Nome real <input type="text" name="nome" maxlength="120" value="${esc(segredo?.nome ?? '')}"></label>
      <label>O que é <textarea name="descricao" maxlength="1000" rows="3">${esc(segredo?.descricao ?? '')}</textarea></label>
      ${segredo ? `<label>Contar só para <select name="para">${jogadores.map(usuario => `<option value="${usuario.id}">${esc(usuario.name)}</option>`).join('') || '<option value="">Nenhum jogador conectado</option>'}</select></label>${segredo.sabem.length ? `<p>Já sabem: ${segredo.sabem.map(esc).join(', ')}.</p>` : ''}` : ''}`,
    buttons: [
      { action: 'guardar', label: 'Guardar', icon: 'fa-solid fa-lock', default: true, callback: (evento, { form }) => ({ jeito: 'guardar', nome: form.elements.nome.value, descricao: form.elements.descricao.value }) },
      ...(segredo ? [
        ...(jogadores.length ? [{ action: 'contar', label: 'Contar', icon: 'fa-solid fa-ear-listen', callback: (evento, { form }) => ({ jeito: 'contar', para: form.elements.para.value }) }] : []),
        { action: 'revelar', label: 'Revelar a todos', icon: 'fa-solid fa-eye', callback: () => ({ jeito: 'revelar' }) },
        { action: 'esquecer', label: 'Tirar o segredo', icon: 'fa-solid fa-trash', callback: () => ({ jeito: 'esquecer' }) }
      ] : [])
    ]
  });
  try {
    if (escolha?.jeito === 'guardar') return await guardar(item, escolha);
    if (escolha?.jeito === 'contar') return await contarPara(item, game.users.get(escolha.para));
    if (escolha?.jeito === 'revelar') return await revelar(item);
    if (escolha?.jeito === 'esquecer') return await esquecer(item);
  } catch (erro) { ui.notifications.error(`O segredo não mudou: ${erro.message}`); }
  return null;
}

// A linha na ficha do item: o mestre vê o nome real (e o botão); o jogador, o que contaram a ele.
export function desenharNaFicha(ficha) {
  const item = ficha.item, segredo = segredoDo(item), cabecalho = ficha.element.querySelector('.nome-e-resumo');
  cabecalho?.querySelector('.segredo')?.remove();
  if (!cabecalho || (!segredo && !game.user.isGM) || item.inCompendium) return;
  const linha = document.createElement('p');
  linha.className = 'segredo';
  if (segredo) linha.innerHTML = `<i class="fa-solid fa-user-secret" inert></i> ${game.user.isGM ? 'Nome real' : 'Você sabe'}: <b>${esc(segredo.nome)}</b>${segredo.descricao ? `. ${esc(segredo.descricao)}` : ''} `;
  if (game.user.isGM) {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'acao';
    botao.dataset.segredoDoItem = '';
    botao.textContent = segredo ? 'Segredo' : 'Guardar um segredo';
    botao.addEventListener('click', () => abrirSegredo(item));
    linha.append(botao);
  }
  cabecalho.append(linha);
}

// No navegador do jogador: o que o mestre contou.
async function receber({ marca, publico, nome, descricao }) {
  if (typeof marca !== 'string' || typeof nome !== 'string') return false;
  await game.settings.set(SISTEMA, SEI, { ...game.settings.get(SISTEMA, SEI), [marca]: { nome, descricao: String(descricao ?? ''), sabem: [] } });
  for (const ator of game.actors) for (const item of ator.items) if (item.getFlag(SISTEMA, MARCA) === marca) redesenhar(item);
  // Sem esperar: a resposta ao mestre não depende de o jogador fechar a janela.
  DialogV2.prompt({
    window: { title: 'Só você sabe', icon: 'fa-solid fa-user-secret' }, classes: [SISTEMA, 'segredo-contado', 'themed', 'theme-dark'], rejectClose: false,
    content: `<p>${esc(publico)} é, na verdade, <b>${esc(nome)}</b>.</p>${descricao ? `<p>${esc(descricao)}</p>` : ''}<p>Só você recebeu isto.</p>`, ok: { label: 'Entendi' }
  });
  return true;
}

export function registrarSegredos() {
  game.settings.register(SISTEMA, SEI, { scope: 'client', config: false, type: Object, default: {} });
  CONFIG.queries[CONSULTA] = receber;
  Hooks.once('ready', () => { if (game.user.isGM) carregar().catch(erro => console.warn(`${SISTEMA} | os segredos dos itens não vieram da wiki: ${erro.message}`)); });
}

export const API = { carregar, segredoDo, guardar, esquecer, contarPara, revelar, abrirSegredo };

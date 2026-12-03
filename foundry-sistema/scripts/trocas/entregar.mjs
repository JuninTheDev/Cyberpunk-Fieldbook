// O Entregar e o Pagar (o C121; o plano em foundry-sistema/trocas-plano/PLANO.md, seção 3.1): passar um item ou eb a um
// colega, sem o aceite de quem recebe (a decisão 1). O jogador não muda a ficha do outro, então o pedido vai pelo socket ao
// mestre ativo, que confere quem pediu (o dono de quem dá, o C56) e executa pelo executor do C120, tudo ou nada; o cartão
// no chat diz o que passou, com o Desfazer do mestre, e o "Discreto" manda o cartão só ao mestre (a decisão 8). Em combate,
// o Entregar vale, com o lembrete (a decisão 4). Sem o mestre, nada acontece, com o aviso (a decisão 6); sem a resposta
// dele em 10 s, o jogador para de esperar, com o aviso, e a resposta que chega depois vira outro aviso.
//
// Os jeitos de começar: o botão Entregar de cada item da aba Equipamento, o arraste do item até o token do colega na cena
// e o arraste até a ficha aberta do colega (antes recusado calado); o Pagar fica junto do Extrato dos eurodólares.
import { SISTEMA } from '../config.mjs';
import { CANAL, esc, souOMestreAtivo } from '../combate/apoio.mjs';
import { conferirTroca, entregaComoTroca, quantidadeDoItem } from '../compartilhado/regras-troca.mjs';
import { EMPILHAVEIS } from '../compartilhado/regras-grade.mjs';
import { atorPuro, estaEmCombate, executarTroca } from './executar.mjs';

const TIPO = 'entrega';
export const ESPERA_DO_MESTRE = 10000;
export const SEM_MESTRE = 'Nenhum mestre conectado: entregar e pagar passam pelo mestre (o Foundry não deixa mexer na ficha do outro). Nada foi entregue.';
export const SEM_RESPOSTA = 'O mestre não respondeu em 10 s. Se ele entregar depois, o aviso chega aqui: confira a ficha antes de tentar de novo.';
export const LEMBRETE_DO_COMBATE = 'Em combate: passar um item costuma custar a Ação; o mestre decide.';

const esperando = new Map();
const desistidos = new Set();
const cliques = new Set();

// Quem pode receber: os personagens dos jogadores e os da cena (com o token ligado à ficha), menos quem dá. Os conectados
// vêm primeiro.
export function quemPodeReceber(de) {
  const candidatos = new Map();
  for (const ator of game.actors) if (ator.type === 'personagem' && ator.hasPlayerOwner) candidatos.set(ator.id, ator);
  for (const token of canvas?.tokens?.placeables ?? []) if (token.document.actorLink && token.actor?.type === 'personagem') candidatos.set(token.actor.id, token.actor);
  candidatos.delete(de?.id);
  const conectado = ator => game.users.some(usuario => usuario.active && !usuario.isGM && ator.testUserPermission(usuario, 'OWNER'));
  return [...candidatos.values()].sort((x, y) => Number(conectado(y)) - Number(conectado(x)) || x.name.localeCompare(y.name));
}

// O que passou, em texto: "Pistola Média, Munição ×2, 100eb".
function descrever(ator, itens, eb) {
  const partes = itens.map(({ id, quantidade }) => {
    const item = ator.items.get(id);
    return item ? `${item.name}${EMPILHAVEIS.includes(item.type) ? ` ×${quantidade}` : ''}` : '';
  }).filter(Boolean);
  if (eb) partes.push(`${eb}eb`);
  return partes.join(', ');
}

const recusar = motivo => { ui.notifications.warn(motivo); return { ok: false, motivo }; };

// O pedido de quem dá. No mestre ativo, executa já; no jogador, pede ao mestre e espera a resposta (10 s).
export async function entregar(de, para, { itens = [], eb = 0, discreto = false } = {}) {
  if (!de?.isOwner || de.type !== 'personagem' || de.isToken) return recusar('Entregue da ficha do seu personagem.');
  if (!para || para.type !== 'personagem' || para.id === de.id) return recusar('Escolha um colega para receber.');
  const troca = entregaComoTroca({ id: 'conferir', de: atorPuro(de), para: atorPuro(para), itens, eb });
  const recusas = conferirTroca(troca, { a: atorPuro(de), b: atorPuro(para) });
  if (recusas.length) return recusar(recusas.join(' '));
  if (souOMestreAtivo()) return mostrar(await executarEntrega(de, para, { itens, eb, discreto }));
  if (!game.users.activeGM) return recusar(SEM_MESTRE);
  const id = foundry.utils.randomID();
  const resposta = await new Promise(resolve => {
    const relogio = setTimeout(() => {
      esperando.delete(id);
      desistidos.add(id);
      resolve(null);
    }, ESPERA_DO_MESTRE);
    esperando.set(id, mensagem => { clearTimeout(relogio); esperando.delete(id); resolve(mensagem); });
    game.socket.emit(CANAL, { tipo: TIPO, acao: 'pedir', id, de: de.id, para: para.id, itens, eb, discreto: Boolean(discreto) });
  });
  if (!resposta) return recusar(SEM_RESPOSTA);
  return mostrar({ ok: Boolean(resposta.ok), motivo: String(resposta.motivo ?? ''), texto: String(resposta.texto ?? '') });
}
function mostrar(resultado) {
  if (resultado.ok) ui.notifications.info(`Entregue: ${resultado.texto}.`);
  else ui.notifications.warn(resultado.motivo);
  return resultado;
}

// No mestre ativo: executa e põe o cartão. Os eb com o extrato dos dois ("Pagamento a Kai", "Pagamento de Vex").
export async function executarEntrega(de, para, { itens = [], eb = 0, discreto = false } = {}) {
  if (!de || !para || para.type !== 'personagem' || para.id === de.id) return { ok: false, motivo: 'Escolha um colega para receber.' };
  const texto = descrever(de, itens, eb);
  const troca = entregaComoTroca({ id: foundry.utils.randomID(), de: atorPuro(de), para: atorPuro(para), itens, eb });
  const motivos = { [de.id]: `Pagamento a ${para.name}`, [para.id]: `Pagamento de ${de.name}` };
  const emCombate = estaEmCombate(de) || estaEmCombate(para);
  const feito = await executarTroca(troca, { a: de, b: para }, { motivos, travarNoCombate: false });
  if (!feito.ok) return { ok: false, motivo: feito.motivo };
  const dados = { de: de.id, para: para.id, nomeDe: de.name, nomePara: para.name, texto, eb, emCombate, discreto: Boolean(discreto),
    devolver: feito.criados.filter(c => c.ator === para.id).map(({ id, quantidade }) => ({ id, quantidade })) };
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor: de }), content: conteudo(dados),
    whisper: discreto ? game.users.filter(usuario => usuario.isGM).map(usuario => usuario.id) : [],
    flags: { [SISTEMA]: { entrega: dados } }
  });
  return { ok: true, motivo: '', texto };
}

function conteudo(dados) {
  return `<div class="${SISTEMA} cartao entrega"><p class="quem"><b>${esc(dados.nomeDe)}</b> → <b>${esc(dados.nomePara)}</b></p>`
    + `<p class="o-que">${esc(dados.texto)}</p>`
    + (dados.emCombate ? `<p class="lembrete">${esc(LEMBRETE_DO_COMBATE)}</p>` : '')
    + (dados.discreto ? '<p class="discreto">Discreto: só o mestre vê este cartão.</p>' : '')
    + '<button type="button" data-cprf-entrega="desfazer">Desfazer</button></div>';
}

// O Desfazer (só o mestre): uma entrega de volta, do que chegou (o que já não está inteiro com quem recebeu é recusado com
// o motivo), uma vez por cartão.
export function desfazerEntrega(mensagem) {
  return naFilaDaMensagem(mensagem.id, async () => {
    const atual = game.messages.get(mensagem.id) ?? mensagem;
    const dados = atual.getFlag(SISTEMA, 'entrega');
    if (!souOMestreAtivo() || !dados) return false;
    if (atual.getFlag(SISTEMA, 'desfeito')) { ui.notifications.warn('Esta entrega já foi desfeita.'); return false; }
    const quemRecebeu = game.actors.get(dados.para), quemDeu = game.actors.get(dados.de);
    if (!quemRecebeu || !quemDeu) { ui.notifications.warn('Um dos personagens desta entrega não existe mais.'); return false; }
    const troca = entregaComoTroca({ id: foundry.utils.randomID(), de: atorPuro(quemRecebeu), para: atorPuro(quemDeu), itens: dados.devolver, eb: dados.eb });
    const motivos = { [quemRecebeu.id]: `Desfeito: pagamento de ${quemDeu.name}`, [quemDeu.id]: `Desfeito: pagamento a ${quemRecebeu.name}` };
    const feito = await executarTroca(troca, { a: quemRecebeu, b: quemDeu }, { motivos, travarNoCombate: false });
    if (!feito.ok) { ui.notifications.warn(`Não foi possível desfazer: ${feito.motivo}`); return false; }
    await atual.update({ [`flags.${SISTEMA}.desfeito`]: true });
    return true;
  });
}
const filas = new Map();
function naFilaDaMensagem(chave, tarefa) {
  const atual = (filas.get(chave) ?? Promise.resolve()).then(tarefa);
  const fim = atual.then(() => {}, () => {});
  filas.set(chave, fim);
  fim.then(() => { if (filas.get(chave) === fim) filas.delete(chave); });
  return atual;
}

function ligarBotoes(mensagem, html) {
  if (!mensagem.getFlag(SISTEMA, 'entrega')) return;
  const desfeito = Boolean(mensagem.getFlag(SISTEMA, 'desfeito'));
  html.querySelector('.cartao.entrega')?.classList.toggle('desfeito', desfeito);
  for (const botao of html.querySelectorAll('[data-cprf-entrega]')) {
    if (!game.user.isGM || desfeito) { botao.remove(); continue; }
    botao.addEventListener('click', async evento => {
      evento.preventDefault();
      if (cliques.has(mensagem.id)) return;
      cliques.add(mensagem.id);
      try { await desfazerEntrega(mensagem); } finally { cliques.delete(mensagem.id); }
    });
  }
}

// ---------------- As janelas ----------------
const { DialogV2 } = foundry.applications.api;
const opcoes = (de, fixo) => quemPodeReceber(de).map(ator => `<option value="${ator.id}"${ator.id === fixo?.id ? ' selected' : ''}>${esc(ator.name)}</option>`).join('');

// Entregar um item: a quem (ou o colega já escolhido pelo arraste), quanto da pilha (1, 10, metade, tudo, ou o número)
// e o Discreto.
export async function abrirEntregar(item, para = null) {
  const de = item?.parent;
  if (!de?.isOwner || de.type !== 'personagem') return null;
  const lista = opcoes(de, para);
  if (!lista) { ui.notifications.warn('Ninguém para receber: nenhum outro personagem de jogador.'); return null; }
  const pilha = quantidadeDoItem(item);
  const empilha = EMPILHAVEIS.includes(item.type) && pilha > 1;
  const escolha = await DialogV2.prompt({
    window: { title: `Entregar ${item.name}` }, classes: [SISTEMA, 'entregar'], rejectClose: false,
    content: `<label>Para <select name="para">${lista}</select></label>`
      + (empilha ? `<fieldset class="quantos"><legend>Quantos (você tem ${pilha})</legend>`
        + `<div class="atalhos"><button type="button" data-quantos="1">1</button><button type="button" data-quantos="${Math.min(10, pilha)}">10</button>`
        + `<button type="button" data-quantos="${Math.max(1, Math.floor(pilha / 2))}">Metade</button><button type="button" data-quantos="${pilha}">Tudo</button></div>`
        + `<input type="range" name="barra" min="1" max="${pilha}" step="1" value="1" aria-label="Quantos">`
        + `<input type="number" name="quantidade" min="1" max="${pilha}" step="1" value="1"></fieldset>` : '')
      + `<label class="discreto"><input type="checkbox" name="discreto"> Discreto: o cartão só para o mestre</label>`
      + (estaEmCombate(de) ? `<p class="lembrete">${esc(LEMBRETE_DO_COMBATE)}</p>` : '')
      + '<p class="nota">Quem recebe não precisa aceitar. O mestre executa e pode desfazer.</p>',
    render: (evento, dialogo) => {
      const form = dialogo.element.querySelector('form');
      if (!form?.elements.quantidade) return;
      const por = valor => { form.elements.quantidade.value = valor; form.elements.barra.value = valor; };
      form.elements.barra.addEventListener('input', () => { form.elements.quantidade.value = form.elements.barra.value; });
      form.elements.quantidade.addEventListener('input', () => { form.elements.barra.value = form.elements.quantidade.value; });
      for (const botao of form.querySelectorAll('[data-quantos]')) botao.addEventListener('click', () => por(botao.dataset.quantos));
    },
    ok: { label: 'Entregar', callback: (evento, botao) => ({ para: botao.form.elements.para.value, quantidade: empilha ? Number(botao.form.elements.quantidade.value) : 1, discreto: botao.form.elements.discreto.checked }) }
  });
  if (!escolha) return null;
  return entregar(de, game.actors.get(escolha.para), { itens: [{ id: item.id, quantidade: escolha.quantidade }], discreto: escolha.discreto });
}

// Pagar: a quem, quanto (até o saldo) e o Discreto.
export async function abrirPagar(de) {
  if (!de?.isOwner || de.type !== 'personagem') return null;
  const lista = opcoes(de);
  if (!lista) { ui.notifications.warn('Ninguém para receber: nenhum outro personagem de jogador.'); return null; }
  const saldo = Number(de.system.dinheiro) || 0;
  const escolha = await DialogV2.prompt({
    window: { title: `Pagar: ${de.name}` }, classes: [SISTEMA, 'pagar'], rejectClose: false,
    content: `<label>Para <select name="para">${lista}</select></label>`
      + `<label>Quanto <input type="number" name="eb" min="1" max="${saldo}" step="1" value="${Math.min(1, saldo)}"> eb (você tem ${saldo}eb)</label>`
      + `<label class="discreto"><input type="checkbox" name="discreto"> Discreto: o cartão só para o mestre</label>`
      + '<p class="nota">Os eb saem do seu saldo e entram no do colega, com o extrato dos dois.</p>',
    ok: { label: 'Pagar', callback: (evento, botao) => ({ para: botao.form.elements.para.value, eb: Number(botao.form.elements.eb.value), discreto: botao.form.elements.discreto.checked }) }
  });
  if (!escolha) return null;
  return entregar(de, game.actors.get(escolha.para), { eb: escolha.eb, discreto: escolha.discreto });
}

// O item arrastado até o token de um colega (ligado à ficha): abre o Entregar para ele.
function aoSoltarNaCena(_canvas, dados) {
  if (dados?.type !== 'Item' || !dados.uuid) return undefined;
  const item = fromUuidSync(dados.uuid);
  const de = item?.parent;
  if (!de?.isOwner || de.type !== 'personagem' || de.isToken) return undefined;
  const token = canvas.tokens?.placeables.find(t => t.document.actorLink && t.actor?.type === 'personagem' && t.actor.id !== de.id && t.bounds?.contains(dados.x, dados.y));
  if (!token) return undefined;
  abrirEntregar(item, token.actor).catch(erro => console.error(`${SISTEMA} | entregar`, erro));
  return false;
}

// ---------------- O socket ----------------
async function receberPedido(mensagem, remetente) {
  const quem = game.users.get(remetente);
  const de = game.actors.get(String(mensagem.de ?? '')), para = game.actors.get(String(mensagem.para ?? ''));
  const itens = Array.isArray(mensagem.itens) ? mensagem.itens.slice(0, 50).map(o => ({ id: String(o?.id ?? ''), quantidade: Number(o?.quantidade) })) : [];
  const eb = Number(mensagem.eb) || 0;
  let resposta;
  if (!quem || !de || de.type !== 'personagem' || !de.testUserPermission(quem, 'OWNER')) resposta = { ok: false, motivo: `Sem permissão para dar da ficha de ${de?.name ?? 'outro personagem'}.` };
  else resposta = await executarEntrega(de, para, { itens, eb, discreto: Boolean(mensagem.discreto) });
  game.socket.emit(CANAL, { tipo: TIPO, acao: 'resposta', id: mensagem.id, usuario: remetente, ...resposta });
}

// No init: os botões do cartão e o arraste até o token. No ready: o socket.
export function registrarEntregas() {
  Hooks.on('renderChatMessageHTML', ligarBotoes);
  Hooks.on('dropCanvasData', aoSoltarNaCena);
}
export function registrarSocketDasEntregas() {
  game.socket.on(CANAL, (mensagem, remetente) => {
    if (mensagem?.tipo !== TIPO || typeof mensagem.id !== 'string') return;
    if (mensagem.acao === 'pedir' && souOMestreAtivo()) receberPedido(mensagem, remetente).catch(erro => console.error(`${SISTEMA} | entregar`, erro));
    else if (mensagem.acao === 'resposta' && mensagem.usuario === game.user.id && remetente === game.users.activeGM?.id) {
      const resolver = esperando.get(mensagem.id);
      if (resolver) resolver(mensagem);
      else if (desistidos.delete(mensagem.id) && mensagem.ok) ui.notifications.info(`O mestre entregou depois do tempo: ${mensagem.texto}.`);
    }
  });
}

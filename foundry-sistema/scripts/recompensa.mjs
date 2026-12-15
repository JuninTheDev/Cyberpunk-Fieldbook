// O pacote de recompensa do mestre (o C155; a escolha 15B do usuário, 2026-12-15): os eddies vão divididos por igual entre os
// personagens marcados, cada um com a linha no extrato, e os itens vão para um saque aberto, que o grupo divide.
import { esc } from './combate/apoio.mjs';
import { CATEGORIAS_DO_CONTEINER, SISTEMA } from './config.mjs';
import { grupoDaMesa, registrarAcaoDoGrupo } from './grupo-mesa.mjs';
import { EMPILHAVEIS } from './regras.mjs';
import { alturaQueCabe, dividirEddies } from './regras-saque.mjs';
import { abrirSaque, dividirEntre, FLAG_DO_SAQUE } from './saque-da-cena.mjs';

const { DialogV2 } = foundry.applications.api;

// Entrega: { motivo, eddies, atores, itens: [{ uuid, quantidade }] }, os itens do compêndio ou da aba de Itens (uma cópia).
// Devolve { partes, saque }, ou null.
export async function recompensar({ motivo = '', eddies = 0, atores = [], itens = [] } = {}) {
  if (!game.user.isGM) { ui.notifications.warn('Só o mestre dá a recompensa.'); return null; }
  const titulo = motivo.trim() ? `Recompensa: ${motivo.trim()}` : 'Recompensa';
  // Os itens antes: se um sumiu do compêndio, nada foi pago ainda.
  const dados = [];
  for (const { uuid, quantidade } of itens) {
    const item = await fromUuid(uuid);
    if (!item || !CATEGORIAS_DO_CONTEINER.includes(item.type)) { ui.notifications.warn('Um dos itens não existe mais: nada foi entregue.'); return null; }
    const copia = item.inCompendium ? game.items.fromCompendium(item, { clearFolder: true }) : item.toObject();
    // A pilha vai numa linha só; o que não empilha (a arma, a armadura), um item por unidade.
    const empilha = EMPILHAVEIS.includes(item.type);
    if (empilha) copia.system.quantidade = quantidade;
    for (let i = 0; i < (empilha ? 1 : quantidade); i++) dados.push({ ...foundry.utils.deepClone(copia), _id: foundry.utils.randomID() });
  }
  let saque = null;
  if (dados.length) {
    saque = await Actor.implementation.create({
      name: titulo, type: 'conteiner', img: 'icons/svg/item-bag.svg', ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      system: { tipo: 'saque', grade: { l: 10, a: alturaQueCabe(dados) } }, items: dados, flags: { [SISTEMA]: { [FLAG_DO_SAQUE]: { dinheiro: 0, de: [] } } }
    }, { keepEmbeddedIds: true });
    if (!saque) return null;
    await abrirSaque(saque, true);
  }
  return { partes: eddies > 0 ? await dividirEntre(eddies, atores, titulo) : [], saque };
}

// A janela: a conta de quanto dá para cada um, e a zona onde os itens caem.
function ligarJanela(form, itens) {
  const lista = form.querySelector('.soltar-itens ul'), zona = form.querySelector('.soltar-itens');
  const contar = () => {
    const partes = dividirEddies(form.querySelector('[name="eddies"]').valueAsNumber || 0, form.querySelectorAll('[name="ator"]:checked').length);
    const sobra = partes.filter(parte => parte > partes.at(-1)).length;
    form.querySelector('.partes').textContent = partes.length ? `${partes.at(-1)}eb para cada um${sobra ? `; a sobra vai 1eb para ${sobra === 1 ? 'o primeiro' : `os ${sobra} primeiros`}` : ''}.` : '';
  };
  const desenhar = () => {
    lista.innerHTML = itens.map((item, i) => `<li><span>${esc(item.nome)}</span> <input type="number" min="1" max="999" step="1" value="${item.quantidade}" data-quantos="${i}" aria-label="Quantos: ${esc(item.nome)}"> <button type="button" data-tirar="${i}" aria-label="Tirar ${esc(item.nome)}">×</button></li>`).join('');
  };
  form.addEventListener('input', ({ target }) => { if (target.dataset.quantos !== undefined) itens[target.dataset.quantos].quantidade = Math.max(1, Math.trunc(target.valueAsNumber) || 1); else contar(); });
  lista.addEventListener('click', ({ target }) => {
    const i = target.closest('[data-tirar]')?.dataset.tirar;
    if (i !== undefined) { itens.splice(Number(i), 1); desenhar(); }
  });
  zona.addEventListener('dragover', evento => evento.preventDefault());
  zona.addEventListener('drop', async evento => {
    evento.preventDefault();
    evento.stopPropagation();
    const dados = foundry.applications.ux.TextEditor.implementation.getDragEventData(evento);
    const item = dados?.type === 'Item' ? await fromUuid(dados.uuid) : null;
    if (!item || !CATEGORIAS_DO_CONTEINER.includes(item.type)) return;
    if (item.actor) { ui.notifications.warn(`${item.name} está com ${item.actor.name}: use um item do compêndio ou da aba de Itens.`); return; }
    const igual = itens.find(outro => outro.uuid === item.uuid);
    if (igual) igual.quantidade += 1; else itens.push({ uuid: item.uuid, nome: item.name, quantidade: 1 });
    desenhar();
  });
  contar();
}

export async function abrirRecompensa() {
  if (!game.user.isGM) { ui.notifications.warn('Só o mestre dá a recompensa.'); return null; }
  const grupo = grupoDaMesa(), itens = [];
  if (!grupo.length) { ui.notifications.warn('Nenhum personagem de jogador para receber.'); return null; }
  const escolha = await DialogV2.wait({
    window: { title: 'Recompensa', icon: 'fa-solid fa-gift', resizable: true }, classes: [SISTEMA, 'recompensa-do-mestre', 'themed', 'theme-dark'], position: { width: 480 }, rejectClose: false,
    content: `<label>Motivo <input type="text" name="motivo" maxlength="80" placeholder="O trabalho do fixer"></label>
      <label>Eddies para dividir <input type="number" name="eddies" min="0" step="1" value="0"></label>
      <fieldset><legend>Quem divide os eddies</legend>${grupo.map(ator => `<label><input type="checkbox" name="ator" value="${ator.id}" checked> ${esc(ator.name)}</label>`).join(' ')}</fieldset>
      <p class="partes" aria-live="polite"></p>
      <div class="soltar-itens lista-de-itens-do-mestre"><p>Arraste para cá os itens do compêndio ou da aba de Itens. Eles vão para um saque que o grupo divide.</p><ul></ul></div>`,
    render: (evento, janela) => ligarJanela(janela.element.querySelector('form') ?? janela.element, itens),
    buttons: [
      { action: 'dar', label: 'Entregar', icon: 'fa-solid fa-gift', default: true, callback: (evento, { form }) => ({ motivo: form.elements.motivo.value, eddies: form.elements.eddies.valueAsNumber || 0, atores: [...form.querySelectorAll('[name="ator"]:checked')].map(caixa => game.actors.get(caixa.value)).filter(Boolean), itens: foundry.utils.deepClone(itens) }) },
      { action: 'cancelar', label: 'Cancelar', icon: 'fa-solid fa-xmark' }
    ]
  });
  if (!escolha?.atores) return null;
  if (!Number.isSafeInteger(escolha.eddies) || escolha.eddies < 0) { ui.notifications.warn('Os eddies precisam ser um número inteiro.'); return null; }
  if (escolha.eddies && !escolha.atores.length) { ui.notifications.warn('Marque quem divide os eddies.'); return null; }
  if (!escolha.eddies && !escolha.itens.length) { ui.notifications.warn('A recompensa está vazia.'); return null; }
  return recompensar(escolha);
}

export function registrarRecompensa() {
  registrarAcaoDoGrupo('recompensa', { rotulo: 'Recompensa', icone: 'fa-solid fa-gift', fazer: () => abrirRecompensa() });
}

export const API = { recompensar, abrirRecompensa };

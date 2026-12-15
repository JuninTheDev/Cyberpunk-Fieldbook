// Os kits de missão (o C149): a arrumação do que está com o personagem, guardada com um nome e aplicada de novo. Antes de
// aplicar, a janela mostra o que vai, o que fica guardado, o que não cabe e o que falta; em combate, não aplica (trocar de
// equipamento custa Ações). Fica na ficha: flags.cpr-fieldbook.kits = [{ id, nome, linhas }]. A conta é a do
// compartilhado/planos-da-grade.mjs, e quem move é o moverVarios do inventario-grade.mjs.
import { SISTEMA } from './config.mjs';
import { moverVarios } from './inventario-grade.mjs';
import { bodyDoAtor, itemNaRegra, lugaresDoAtor } from './regras-grade-ator.mjs';
import { kitDoInventario, MAXIMO_DE_KITS, MAXIMO_DO_NOME, planoDoKit } from './compartilhado/planos-da-grade.mjs';

export const FLAG_DOS_KITS = 'kits';
export const MOTIVO_DO_KIT_EM_COMBATE = 'Em combate, trocar de equipamento custa Ações: o kit fica para depois.';
const esc = texto => foundry.utils.escapeHTML(String(texto ?? ''));
const itensDe = ator => ator.items.map(item => ({ ...itemNaRegra(item), qtd: item.system.quantidade ?? 1 }));
const emCombate = ator => Boolean(game.combats?.some(combate => combate.started && combate.combatants.some(dele => dele.actorId === ator.id)));
export const kitsDe = ator => { const kits = ator?.getFlag(SISTEMA, FLAG_DOS_KITS); return Array.isArray(kits) ? kits : []; };

// Salvar com um nome: o mesmo nome troca o kit que já existe. Devolve { ok, motivo, id }.
export async function salvarKit(ator, nome) {
  const limpo = String(nome ?? '').trim().replace(/\s+/g, ' ').slice(0, MAXIMO_DO_NOME);
  const recusar = motivo => { ui.notifications.warn(motivo); return { ok: false, motivo }; };
  if (!ator?.isOwner || ator.type !== 'personagem') return recusar('Sem permissão para mexer neste inventário.');
  if (!limpo) return recusar('Dê um nome ao kit.');
  const linhas = kitDoInventario(itensDe(ator));
  if (!linhas.length) return recusar('Não há nada com o personagem para guardar no kit.');
  const kits = kitsDe(ator);
  const mesmo = kits.find(kit => kit.nome.toLowerCase() === limpo.toLowerCase());
  if (!mesmo && kits.length >= MAXIMO_DE_KITS) return recusar(`São no máximo ${MAXIMO_DE_KITS} kits: apague um antes.`);
  const kit = { id: mesmo?.id ?? foundry.utils.randomID(), nome: limpo, linhas };
  await ator.setFlag(SISTEMA, FLAG_DOS_KITS, mesmo ? kits.map(outro => (outro.id === mesmo.id ? kit : outro)) : [...kits, kit]);
  return { ok: true, motivo: '', id: kit.id };
}
export async function apagarKit(ator, id) {
  if (!ator?.isOwner || !kitsDe(ator).some(kit => kit.id === id)) return false;
  await ator.setFlag(SISTEMA, FLAG_DOS_KITS, kitsDe(ator).filter(kit => kit.id !== id));
  return true;
}

// O que o kit mudaria agora (planoDoKit), ou null sem o kit.
export function planoDoKitDe(ator, id) {
  const kit = kitsDe(ator).find(outro => outro.id === id);
  return kit ? planoDoKit(kit.linhas, itensDe(ator), itens => lugaresDoAtor(ator, itens), { body: bodyDoAtor(ator) }) : null;
}
// Aplicar: o plano é feito de novo aqui, com o inventário de agora. esperado: as grades que a janela mostrou; se mudaram,
// não aplica. Devolve o { ok, motivo, antes, revs } do moverVarios.
export async function aplicarKit(ator, id, { esperado = null } = {}) {
  const recusar = motivo => { ui.notifications.warn(motivo); return { ok: false, motivo }; };
  if (emCombate(ator)) return recusar(MOTIVO_DO_KIT_EM_COMBATE);
  const plano = planoDoKitDe(ator, id);
  if (!plano) return recusar('Esse kit não existe mais.');
  if (esperado && JSON.stringify(esperado) !== JSON.stringify(plano.grades)) return recusar('O inventário mudou enquanto a janela estava aberta: confira o kit de novo.');
  if (!Object.keys(plano.grades).length) return { ok: true, motivo: '', antes: {}, revs: {} };
  return moverVarios(ator, plano.grades);
}

const lista = (titulo, classe, linhas) => (linhas.length ? `<section class="${classe}"><h4>${titulo} <small>${linhas.length}</small></h4><ul>${linhas.map(linha => `<li>${linha}</li>`).join('')}</ul></section>` : '');
export function htmlDoPlano({ vao, guardam, naoCabem, faltam }) {
  const onde = ({ nome, para }) => `<b>${esc(nome)}</b> <span>${esc(para)}</span>`;
  const html = `${lista('Vai com você', 'vai', vao.map(onde))}${lista('Fica guardado', 'guarda', guardam.map(onde))}${
    lista('Não cabe', 'nao-cabe', naoCabem.map(({ nome, motivo }) => `<b>${esc(nome)}</b> <span>${esc(motivo)}</span>`))}${
    lista('Falta', 'falta', faltam.map(({ nome, qtd }) => `<b>${esc(nome)}</b>${qtd > 1 ? ` <span>${Number(qtd)}</span>` : ''}`))}`;
  return html || '<p>Já está tudo no lugar.</p>';
}

// A janela: a lista dos kits (Aplicar, Apagar) e o nome para salvar a arrumação de agora. aoAplicar(nome, { antes, revs }):
// a ficha oferece o Desfazer.
export async function abrirKits(ator, { aoAplicar = () => {} } = {}) {
  if (!ator?.isOwner || ator.type !== 'personagem') return null;
  const { DialogV2 } = foundry.applications.api;
  const kits = kitsDe(ator);
  const escolha = await DialogV2.wait({
    window: { title: `Kits de ${ator.name}` }, classes: [SISTEMA, 'kits-da-grade'], rejectClose: false,
    content: `${kits.length ? `<fieldset><legend>Aplicar ou apagar</legend>${kits.map((kit, i) => `<label class="kit"><input type="radio" name="kit" value="${esc(kit.id)}"${i ? '' : ' checked'}> <b>${esc(kit.nome)}</b> <small>${kit.linhas.length} ${kit.linhas.length === 1 ? 'item' : 'itens'}</small></label>`).join('')}</fieldset>` : '<p>Nenhum kit ainda. Arrume o personagem para a missão e salve com um nome.</p>'}
<label class="nome-do-kit">Salvar o que está com ele agora como <input type="text" name="nome" maxlength="${MAXIMO_DO_NOME}" placeholder="Infiltração"></label>`,
    buttons: [
      ...(kits.length ? [{ action: 'aplicar', label: 'Conferir e aplicar', default: true, callback: (_e, botao) => ({ acao: 'aplicar', id: botao.form.elements.kit.value }) }] : []),
      { action: 'salvar', label: 'Salvar', default: !kits.length, callback: (_e, botao) => ({ acao: 'salvar', nome: botao.form.elements.nome.value }) },
      ...(kits.length ? [{ action: 'apagar', label: 'Apagar', callback: (_e, botao) => ({ acao: 'apagar', id: botao.form.elements.kit.value }) }] : [])
    ]
  });
  if (!escolha?.acao) return null;
  if (escolha.acao === 'salvar') {
    const feito = await salvarKit(ator, escolha.nome);
    if (feito.ok) ui.notifications.info(`Kit "${kitsDe(ator).find(kit => kit.id === feito.id).nome}" salvo.`);
    return feito;
  }
  const kit = kitsDe(ator).find(outro => outro.id === escolha.id);
  if (!kit) return null;
  if (escolha.acao === 'apagar') {
    const sim = await DialogV2.confirm({ window: { title: 'Apagar kit' }, classes: [SISTEMA, 'kits-da-grade'], content: `<p>Apagar o kit <b>${esc(kit.nome)}</b>? Os itens não mudam.</p>`, rejectClose: false });
    return sim ? apagarKit(ator, kit.id) : null;
  }
  if (emCombate(ator)) { ui.notifications.warn(MOTIVO_DO_KIT_EM_COMBATE); return { ok: false, motivo: MOTIVO_DO_KIT_EM_COMBATE }; }
  const plano = planoDoKitDe(ator, kit.id);
  const muda = Object.keys(plano.grades).length > 0;
  const aplicar = await DialogV2.wait({
    window: { title: `Kit: ${kit.nome}` }, classes: [SISTEMA, 'kits-da-grade', 'plano-do-kit'], content: htmlDoPlano(plano), rejectClose: false,
    buttons: [...(muda ? [{ action: 'aplicar', label: 'Aplicar', default: true, callback: () => true }] : []), { action: 'fechar', label: muda ? 'Cancelar' : 'Fechar', callback: () => false }]
  });
  if (aplicar !== true) return null;
  const feito = await aplicarKit(ator, kit.id, { esperado: plano.grades });
  if (feito.ok && Object.keys(feito.antes).length) aoAplicar(kit.nome, feito);
  return feito;
}

export const API = { kitsDe, salvarKit, apagarKit, planoDoKitDe, aplicarKit, abrirKits };

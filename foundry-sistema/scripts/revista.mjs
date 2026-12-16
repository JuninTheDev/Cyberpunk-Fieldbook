// Revistar e apreender (o C154; a escolha 19A do usuário, 2026-12-15): o mestre vê o que o personagem tem à vista e o que
// está escondido (regras-revista.mjs), e apreende o que marcar. O apreendido fica num contêiner que só o mestre vê, com o
// lugar de cada item anotado: "Devolver" põe tudo de volta onde estava (o lugar que outro item tomou vira o primeiro livre).
import { esc } from './combate/apoio.mjs';
import { SISTEMA } from './config.mjs';
import { registrarAcaoDoGrupo } from './grupo-mesa.mjs';
import { mudarDeMaos } from './mudar-de-maos.mjs';
import { itemNaRegra } from './regras-grade-ator.mjs';
import { revistar } from './regras-revista.mjs';
import { alturaQueCabe, mochilaDe } from './regras-saque.mjs';
import { ligarCaixas, linhaDoItem } from './saque-da-cena.mjs';

const { DialogV2 } = foundry.applications.api;
export const FLAG_DA_APREENSAO = 'apreendidoDe';
const DICA = { vista: '', escondido: 'Achar pede Esconder/Revelar Objeto.', mochila: 'Só abrindo a mochila. Apreender a mochila leva tudo o que está nela.', cyberware: 'Não se apreende: está no corpo.', organizar: '' };
const avisarMesa = (ator, texto) => ChatMessage.implementation.create({ speaker: ChatMessage.implementation.getSpeaker({ actor: ator }), content: `<div class="${SISTEMA} cartao revista"><p>${texto}</p></div>` });
const deCima = conteiner => conteiner.items.filter(item => !conteiner.items.has(item.system.instaladoEm) && !mochilaDe(item, conteiner.items.contents));

// A revista de um personagem: os grupos, com os itens { id, nome, quantidade, presa }. presa: a arma do cyberware aberta, que
// está à vista e não se apreende. O ocultável é o do documento: a modificação da arma o muda.
const naRevista = item => { const regra = itemNaRegra(item); return { ...regra, system: { ...regra.system, ocultavel: item.system.ocultavel } }; };
export const revistaDe = ator => revistar(ator.items.map(naRevista)).map(grupo => ({ ...grupo, itens: grupo.itens.map(item => ({ id: item.id, nome: item.name, quantidade: Number(item.system.quantidade) || 1, presa: item.type === 'cyberware' && Boolean(item.system.instalado) })) }));
export const apreensoesDe = ator => game.actors.filter(outro => outro.type === 'conteiner' && outro.getFlag(SISTEMA, FLAG_DA_APREENSAO) === ator.uuid);

// Apreende os itens (os ids): vão para um contêiner novo, fechado. Devolve o contêiner, ou null.
export async function apreender(ator, ids) {
  if (!game.user.isGM) { ui.notifications.warn('Só o mestre apreende.'); return null; }
  const podem = new Set(revistaDe(ator).flatMap(grupo => grupo.itens).filter(item => !item.presa).map(item => item.id));
  if (!ids.length || ids.some(id => !podem.has(id))) { ui.notifications.warn(`Os itens de ${ator.name} mudaram: confira de novo.`); return null; }
  const nomes = ids.map(id => ator.items.get(id).name);
  const feito = await mudarDeMaos({
    origens: [{ ator, itens: ids }], voltar: true,
    criar: novos => ({ name: `Apreendido de ${ator.name}`, type: 'conteiner', img: 'icons/svg/chest.svg', ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      system: { tipo: 'saque', grade: { l: 10, a: alturaQueCabe(novos) } }, flags: { [SISTEMA]: { [FLAG_DA_APREENSAO]: ator.uuid } } })
  });
  if (!feito.ok) { ui.notifications.warn(feito.motivo); return null; }
  await avisarMesa(ator, `<b>${esc(ator.name)}</b> foi revistado. Apreendido: ${nomes.map(esc).join(', ')}.`);
  return feito.destino;
}

// Devolve tudo o que está no contêiner a quem ele foi apreendido; vazio, o contêiner sai.
export async function devolver(conteiner) {
  if (!game.user.isGM) { ui.notifications.warn('Só o mestre devolve.'); return false; }
  const ator = fromUuidSync(conteiner?.getFlag(SISTEMA, FLAG_DA_APREENSAO) ?? '');
  if (!ator) { ui.notifications.warn('Quem teve os itens apreendidos não existe mais neste mundo.'); return false; }
  const itens = deCima(conteiner);
  if (itens.length) {
    const nomes = itens.map(item => esc(item.name)).join(', ');
    const feito = await mudarDeMaos({ origens: [{ ator: conteiner, itens: itens.map(item => item.id) }], destino: ator, devolver: true });
    if (!feito.ok) { ui.notifications.warn(feito.motivo); return false; }
    await avisarMesa(ator, `<b>${esc(ator.name)}</b> recebeu de volta: ${nomes}.`);
  }
  await conteiner.delete();
  return true;
}

export async function abrirRevista(ator) {
  if (!game.user.isGM || ator?.type !== 'personagem') return null;
  const grupos = revistaDe(ator), presas = apreensoesDe(ator);
  const bloco = grupo => `<fieldset data-grupo="${grupo.id}"><legend>${grupo.itens.every(item => item.presa) ? esc(grupo.rotulo) : `<label><input type="checkbox"> ${esc(grupo.rotulo)}</label>`} <small>${DICA[grupo.id]}</small></legend><ul>${grupo.itens.map(item => (item.presa ? `<li>${esc(item.nome)}</li>` : linhaDoItem(item, 'item', false))).join('')}</ul></fieldset>`;
  const escolha = await DialogV2.wait({
    window: { title: `Revistar ${ator.name}`, icon: 'fa-solid fa-magnifying-glass', resizable: true }, classes: [SISTEMA, 'revista', 'themed', 'theme-dark'], position: { width: 520 }, rejectClose: false,
    content: `<div class="lista-de-itens-do-mestre">${grupos.map(bloco).join('') || '<p>Nada com o personagem.</p>'}</div>${presas.length ? `<p>Já apreendido: ${presas.flatMap(deCima).map(item => esc(item.name)).join(', ')}.</p>` : ''}`,
    render: (evento, janela) => ligarCaixas(janela.element),
    buttons: [
      { action: 'apreender', label: 'Apreender os marcados', icon: 'fa-solid fa-hand', default: true, callback: (evento, botao) => [...botao.form.querySelectorAll('input[name="item"]:checked')].map(caixa => caixa.value) },
      ...(presas.length ? [{ action: 'devolver', label: 'Devolver tudo', icon: 'fa-solid fa-rotate-left' }] : []),
      { action: 'fechar', label: 'Fechar', icon: 'fa-solid fa-xmark' }
    ]
  });
  if (escolha === 'devolver') { for (const preso of presas) await devolver(preso); return true; }
  if (!Array.isArray(escolha)) return null;
  if (!escolha.length) { ui.notifications.info('Nada marcado: nada foi apreendido.'); return null; }
  return apreender(ator, escolha);
}

export function registrarRevista() {
  registrarAcaoDoGrupo('revistar', { rotulo: 'Revistar', icone: 'fa-solid fa-magnifying-glass', porPersonagem: true, fazer: ator => abrirRevista(ator) });
}

export const API = { revistaDe, apreensoesDe, apreender, devolver, abrirRevista };

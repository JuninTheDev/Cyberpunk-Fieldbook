// O Balcão do mestre (o C123; o plano, seção 3.4, e equipe/ux-mestre.md): uma aba da barra lateral do Foundry, só do
// mestre, com a chave das trocas (Livres, Só com o mestre, Travadas), a fila (o que espera o mestre: Aprovar ou
// Recusar, com a frase que chega aos dois), as trocas em andamento (Abrir) e o registro (Estornar). O aviso é o número
// na aba, nunca uma janela no meio da cena. As ações vão pelo mesmo pedido das trocas (trocas/troca.mjs).
// O negócio da banca (o C124/C125) mostra a tabela e a pechincha: o mestre rola o vendedor, contrapropõe um preço (com
// os atalhos de 10% e 20%) e a frase, e a contraproposta espera quem negocia (em andamento).
import { caminho, SISTEMA } from '../config.mjs';
import { esc } from '../combate/apoio.mjs';
import * as B from './regras-balcao.mjs';
import { totalComDesconto } from './regras-banca.mjs';
import { abrirGrupo } from '../grupo-mesa.mjs';
import { comJanela } from '../painel/acoes.mjs';
import { abrirJanelaDaTroca } from './janela.mjs';
import { ativa, CHAVE, descreverLado, modoDasTrocas, naFila, pedir, registroDasTrocas, todasAsTrocas, trocaPorId } from './troca.mjs';

const { HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const ABA = 'balcao';
// As regras do Balcão, para a API (o teste).
export const REGRAS = B;

const hora = quando => new Date(quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const haQuanto = quando => {
  const segundos = Math.max(0, Math.round((Date.now() - quando) / 1000));
  return segundos < 60 ? `há ${segundos} s` : `há ${Math.round(segundos / 60)} min`;
};

export class Balcao extends HandlebarsApplicationMixin(foundry.applications.sidebar.AbstractSidebarTab) {
  static DEFAULT_OPTIONS = {
    classes: [SISTEMA, 'balcao'],
    window: { title: 'Balcão' },
    actions: {
      aprovar: Balcao.#aprovar, recusar: Balcao.#recusar, estornar: Balcao.#estornar, abrir: Balcao.#abrir,
      abrirGrupo: () => abrirGrupo(), rolarVendedor: Balcao.#rolarVendedor, desconto: Balcao.#desconto, contrapropor: Balcao.#contrapropor
    }
  };

  static tabName = ABA;

  static PARTS = { balcao: { template: caminho('templates/balcao.hbs'), root: true, scrollable: [''] } };

  _canRender(opcoes) {
    if (!game.user.isGM) return false;
    return super._canRender(opcoes);
  }

  async _prepareContext(opcoes) {
    const contexto = await super._prepareContext(opcoes);
    const lado = (troca, l) => ({ nome: troca.lados[l].nome, deu: descreverLado(troca.lados[l]) });
    const fila = naFila().map(troca => ({ id: troca.id, a: lado(troca, 'a'), b: lado(troca, 'b'), motivos: troca.balcao.motivos.join(' '), ha: haQuanto(troca.balcao.pedida), negocio: negocio(troca), wiki: troca.origem === 'wiki' }));
    const andamento = todasAsTrocas().filter(troca => ativa(troca) && (!troca.balcao || troca.loja?.contra))
      .map(troca => ({ id: troca.id, a: troca.lados.a.nome, b: troca.lados.b.nome, estado: troca.loja?.contra ? `contraproposta: ${troca.loja.contra.total}eb` : troca.convite ? 'convite' : troca.estado, abre: !troca.loja }));
    const registro = registroDasTrocas().reverse().map(linha => ({ ...linha, hora: hora(linha.quando) }));
    return Object.assign(contexto, { modos: B.MODOS, modo: modoDasTrocas(), fila, andamento, registro });
  }

  async _onRender(contexto, opcoes) {
    await super._onRender(contexto, opcoes);
    this.element.querySelector('select[name="modo"]')?.addEventListener('change', evento => game.settings.set(SISTEMA, CHAVE, evento.target.value));
    atualizarContagem();
  }

  static async #aprovar(evento, alvo) {
    const resposta = await pedir('aprovar', { id: alvo.closest('[data-troca-id]')?.dataset.trocaId });
    if (!resposta.ok) ui.notifications.warn(resposta.motivo);
  }
  // Recusar: a frase (opcional) chega aos dois na janela da troca, que reabre.
  static async #recusar(evento, alvo) {
    const id = alvo.closest('[data-troca-id]')?.dataset.trocaId;
    const troca = trocaPorId(id);
    if (!troca) return;
    const frase = await DialogV2.prompt({
      window: { title: 'Recusar a troca' }, classes: [SISTEMA, 'recusar-troca'], rejectClose: false,
      content: `<p>${esc(troca.lados.a.nome)} ⇄ ${esc(troca.lados.b.nome)}: ${troca.loja ? 'o negócio termina, e quem negocia lê o motivo' : 'a troca reabre, e os dois leem o motivo'}.</p>`
        + '<label>Motivo (opcional) <input type="text" name="frase" maxlength="200" placeholder="Combinem de novo."></label>',
      ok: { label: 'Recusar', callback: (ev, botao) => botao.form.elements.frase.value }
    });
    if (frase === null || frase === undefined) return;
    const resposta = await pedir('recusarNoBalcao', { id, frase });
    if (!resposta.ok) ui.notifications.warn(resposta.motivo);
  }
  // Estornar: 2 toques (o botão e a confirmação); o que cada um deu volta para ele.
  static async #estornar(evento, alvo) {
    const id = alvo.closest('[data-registro-id]')?.dataset.registroId;
    const linha = registroDasTrocas().find(l => l.id === id);
    if (!linha) return;
    const sim = await DialogV2.confirm({
      window: { title: 'Estornar a troca' }, classes: [SISTEMA, 'estornar-troca'], rejectClose: false,
      content: `<p>Desfazer a troca ${esc(linha.numero)} (${esc(linha.a.nome)} ⇄ ${esc(linha.b.nome)})? O que cada um deu volta para ele, com a linha no extrato.</p>`,
      yes: { label: 'Estornar' }, no: { label: 'Voltar' }
    });
    if (!sim) return;
    const resposta = await pedir('estornar', { id });
    if (!resposta.ok) ui.notifications.warn(resposta.motivo);
  }
  static #abrir(evento, alvo) { return abrirJanelaDaTroca(alvo.closest('[data-troca-id]')?.dataset.trocaId); }
  // O vendedor rola contra a pechincha: o Fixer pela pechincha dele, os outros COOL + Negociação; sem o ator do vendedor,
  // o mestre escreve o total que rolou na mesa. O teste enfrentado é aberto (o cartão público), como o da pechincha.
  static async #rolarVendedor(evento, alvo) {
    const id = alvo.closest('[data-troca-id]')?.dataset.trocaId;
    const troca = trocaPorId(id);
    if (!troca?.loja?.pechincha) return;
    const vendedor = game.actors.get(game.actors.get(troca.lados.b.ator)?.system.comercio?.vendedor ?? '');
    let total;
    if (vendedor) {
      const perguntar = comJanela(evento);
      const teste = vendedor.rolagemDeRole?.('pechinchar') ? await vendedor.rolarRole('pechinchar', { perguntar, modo: 'public' }) : await vendedor.rolarPericia('trading', { perguntar, modo: 'public' });
      total = teste?.total;
    } else {
      total = await DialogV2.prompt({
        window: { title: 'O vendedor rolou' }, classes: [SISTEMA, 'vendedor-rolou'], rejectClose: false,
        content: `<p>${esc(troca.lados.b.nome)} contra a pechincha de ${esc(troca.lados.a.nome)} (${troca.loja.pechincha.total}): COOL + Negociação + 1d10.</p>`
          + '<label>Total <input type="number" name="total" step="1" autofocus></label>',
        ok: { label: 'Anotar', callback: (ev, botao) => botao.form.elements.total.valueAsNumber }
      });
    }
    if (!Number.isFinite(total)) return;
    const resposta = await pedir('vendedorRolou', { id, total });
    if (!resposta.ok) ui.notifications.warn(resposta.motivo);
  }
  // Os atalhos do desconto: o preço da contraproposta, pela tabela.
  static #desconto(evento, alvo) {
    const item = alvo.closest('[data-troca-id]');
    const troca = trocaPorId(item?.dataset.trocaId);
    const campo = item?.querySelector('input[name="contra"]');
    if (!troca?.loja || !campo) return;
    campo.value = String(totalComDesconto(troca.loja.total, Number(alvo.dataset.porcento)));
  }
  static async #contrapropor(evento, alvo) {
    const item = alvo.closest('[data-troca-id]');
    const campo = item?.querySelector('input[name="contra"]');
    const total = campo?.valueAsNumber;
    if (!Number.isSafeInteger(total)) { ui.notifications.warn('O preço precisa ser um número inteiro.'); return; }
    const resposta = await pedir('contrapropor', { id: item.dataset.trocaId, total, frase: item.querySelector('input[name="frase"]')?.value ?? '' });
    if (!resposta.ok) ui.notifications.warn(resposta.motivo);
  }
}

// O negócio da banca na fila: a tabela (quem paga quanto), a pechincha e a rolagem do vendedor.
const quemPaga = (troca, total) => (total > 0 ? `${troca.lados.a.nome} paga ${total}eb` : total < 0 ? `${troca.lados.b.nome} paga ${-total}eb` : 'elas por elas');
function negocio(troca) {
  if (!troca.loja) return null;
  const p = troca.loja.pechincha;
  const pechincha = p ? {
    total: p.total, vendedor: p.vendedor ?? null,
    resultado: p.resultado === 'venceu' ? `${troca.lados.a.nome} venceu: o vendedor cede.` : p.resultado === 'perdeu' ? 'O vendedor venceu: a tabela fica.' : ''
  } : null;
  return { tabela: quemPaga(troca, troca.loja.total), total: troca.loja.total, pechincha };
}

// O número na aba: as trocas que esperam o mestre.
export function atualizarContagem() {
  if (!game.user.isGM) return;
  const botao = document.querySelector(`#sidebar .tabs [data-tab="${ABA}"]`);
  if (!botao) return;
  const quantas = naFila().length;
  if (quantas) botao.dataset.contagem = String(quantas);
  else delete botao.dataset.contagem;
  botao.setAttribute('aria-label', quantas ? `Balcão: ${quantas} esperando o mestre` : 'Balcão');
}

// A cada mudança das trocas: redesenha a aba e o número.
export function aoMudarOBalcao() {
  if (!game.user.isGM) return;
  if (ui[ABA]?.rendered) ui[ABA].render();
  atualizarContagem();
}

// No init: a aba na barra lateral, antes das Configurações (só o mestre a vê).
export function registrarBalcao() {
  const { Sidebar } = foundry.applications.sidebar;
  const abas = {};
  for (const [chave, aba] of Object.entries(Sidebar.TABS)) {
    if (chave === 'settings') abas[ABA] = { tooltip: 'Balcão', icon: 'fa-solid fa-scale-balanced', gmOnly: true };
    abas[chave] = aba;
  }
  if (!abas[ABA]) abas[ABA] = { tooltip: 'Balcão', icon: 'fa-solid fa-scale-balanced', gmOnly: true };
  Sidebar.TABS = abas;
  CONFIG.ui[ABA] = Balcao;
}

// A janela da troca (o C122; o plano, seções 3.2 e 4). Lê a troca da configuração do mundo e pede cada mudança ao mestre
// (trocas/troca.mjs). Redesenha a cada mudança, sem mover o foco: o elemento que estava com o foco volta a tê-lo (e o
// número que se digitava volta). A região status anuncia o que o outro mudou. Abre sozinha para os dois quando a troca
// nasce (o convidado vê "Aceitar a troca"); fechada à mão, não reabre sozinha.
import { caminho, SISTEMA } from '../config.mjs';
import { esc } from '../combate/apoio.mjs';
import * as R from '../compartilhado/regras-troca.mjs';
import { EMPILHAVEIS } from '../compartilhado/regras-grade.mjs';
import { quemPodeReceber } from './entregar.mjs';
import { ativa, numeroDoRecibo, pedir, proporTroca, todasAsTrocas, trocaPorId } from './troca.mjs';

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;
const abertas = new Map();
// O elemento da janela com o atributo igual ao valor (sem montar seletor com o valor: nada a escapar).
const comAtributo = (raiz, atributo, valor) => [...raiz.querySelectorAll(`[${atributo}]`)].find(el => el.getAttribute(atributo) === valor) ?? null;
const fechadasAMao = new Set();

// O lado do usuário: o do personagem de que é dono (o mestre só olha).
const meuLado = troca => (game.user.isGM ? null : R.LADOS.find(lado => game.actors.get(troca.lados[lado].ator)?.isOwner) ?? null);

const descreverOferta = lado => [...lado.oferta.itens.map(o => `${lado.vitrine?.[o.id]?.nome ?? o.nome ?? 'item'}${lado.vitrine?.[o.id]?.empilha ? ` ×${o.quantidade}` : ''}`),
  ...(lado.oferta.eb ? [`${lado.oferta.eb}eb`] : [])].join(', ') || 'nada';

// O que o outro mudou desde a última vez (para a região status e o realce "mudou agora").
function mudancasDoOutro(anterior, atual, lado) {
  if (!anterior || !lado) return { texto: '', ids: new Set() };
  const antes = anterior.lados[lado], agora = atual.lados[lado];
  const nomes = l => new Map(l.oferta.itens.map(o => [o.id, `${l.vitrine?.[o.id]?.nome ?? o.nome ?? 'item'}${l.vitrine?.[o.id]?.empilha ? ` ×${o.quantidade}` : ''}`]));
  const de = nomes(antes), para = nomes(agora);
  const pos = [...para].filter(([id, nome]) => de.get(id) !== nome);
  const tirou = [...de].filter(([id]) => !para.has(id));
  const partes = [];
  if (pos.length) partes.push(`pôs ${pos.map(([, nome]) => nome).join(', ')}`);
  if (tirou.length) partes.push(`tirou ${tirou.map(([, nome]) => nome).join(', ')}`);
  if (antes.oferta.eb !== agora.oferta.eb) partes.push(`mudou os eurodólares para ${agora.oferta.eb}`);
  let texto = partes.length ? `${agora.nome} mudou a oferta: ${partes.join('; ')}.` : '';
  if (partes.length && (anterior.lados.a.travou === anterior.versao || anterior.lados.b.travou === anterior.versao)) texto += ' As travas saíram.';
  if (!partes.length && agora.travou === atual.versao && antes.travou !== anterior.versao) texto = `${agora.nome} travou a oferta.`;
  if (!partes.length && agora.fechou === atual.versao && antes.fechou !== anterior.versao) texto = `${agora.nome} fechou o negócio.`;
  return { texto, ids: new Set(pos.map(([id]) => id)) };
}

function textoDoEstado(troca, lado) {
  const outro = lado ? troca.lados[R.outroLado(lado)].nome : '';
  if (troca.estado === 'concluida') return `✓ Negócio fechado (recibo ${numeroDoRecibo(troca)}).`;
  if (troca.estado === 'cancelada') return `✕ ${troca.motivo || 'A troca foi cancelada.'}`;
  if (troca.estado === 'falhou') return `▲ ${troca.motivo}`;
  if (troca.estado === 'pronta' && troca.balcao) return `◆ Esperando o mestre: ${troca.balcao.motivos.join(' ')}`;
  if (troca.estado === 'executando' || troca.estado === 'pronta') return 'Fechando o negócio…';
  if (troca.convite) return lado === 'b' ? `${troca.lados.a.nome} propõe uma troca com ${troca.lados.b.nome}.` : lado ? `Esperando ${outro} aceitar o convite (60 s).` : 'Convite em aberto.';
  const motivo = troca.motivo ? `▲ ${troca.motivo} ` : '';
  if (R.osDoisTravaram(troca)) return `${motivo}◆ Os dois travaram: confiram e fechem o negócio.`;
  return `${motivo}◇ Aberta: ponham os itens e os eurodólares e travem a oferta.`;
}

export class JanelaDaTroca extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: [SISTEMA, 'janela-troca', 'themed', 'theme-dark'],
    position: { width: 760, height: 'auto' },
    window: { resizable: true, icon: 'fa-solid fa-right-left' },
    actions: {
      porNaOferta: JanelaDaTroca.#porNaOferta, tirarDaOferta: JanelaDaTroca.#tirarDaOferta, travar: JanelaDaTroca.#travar, destravar: JanelaDaTroca.#destravar,
      fechar: JanelaDaTroca.#fechar, sair: JanelaDaTroca.#sair, aceitar: JanelaDaTroca.#aceitar
    }
  };

  static PARTS = { troca: { template: caminho('templates/troca.hbs'), scrollable: ['.inventario ol'] } };

  constructor({ trocaId, ...opcoes }) {
    super({ ...opcoes, id: `${SISTEMA}-troca-${trocaId}` });
    this.trocaId = trocaId;
    this.anterior = null;
  }

  get title() {
    const troca = trocaPorId(this.trocaId);
    return troca ? `Troca: ${troca.lados.a.nome} ⇄ ${troca.lados.b.nome}` : 'Troca';
  }

  async _prepareContext(options) {
    const contexto = await super._prepareContext(options);
    const troca = trocaPorId(this.trocaId);
    if (!troca) return Object.assign(contexto, { semTroca: true });
    const lado = meuLado(troca);
    const outro = lado ? R.outroLado(lado) : null;
    const { texto: status, ids: mudou } = mudancasDoOutro(this.anterior, troca, outro);
    this.anterior = troca;
    const aberta = troca.estado === 'aberta' && !troca.convite;
    const podeMexer = aberta && Boolean(lado);
    const coluna = l => {
      const dados = troca.lados[l];
      const travou = dados.travou === troca.versao, fechou = dados.fechou === troca.versao;
      return {
        meu: l === lado, titulo: l === lado ? 'Você dá' : `${lado ? 'Você recebe' : 'Dá'} (${dados.nome})`, eb: dados.oferta.eb,
        itens: dados.oferta.itens.map(o => ({ id: o.id, quantidade: o.quantidade, nome: o.nome ?? 'item', ...(dados.vitrine?.[o.id] ?? {}), mudou: l === outro && mudou.has(o.id) })),
        trava: fechou ? '✓ FECHOU O NEGÓCIO' : travou ? '◆ TRAVADA' : '◇ ABERTA'
      };
    };
    const ator = lado ? game.actors.get(troca.lados[lado].ator) : null;
    const itens = ator ? ator.items.map(item => ({ ...item.toObject(), id: item.id })) : [];
    const naOferta = new Set(lado ? troca.lados[lado].oferta.itens.map(o => o.id) : []);
    const inventario = !ator || !aberta ? [] : ator.items.filter(item => !item.system.instaladoEm && item.type !== 'lesao')
      .map(item => ({ id: item.id, nome: item.name, img: item.img, empilha: EMPILHAVEIS.includes(item.type), pilha: R.quantidadeDoItem(item), naOferta: naOferta.has(item.id), motivo: R.motivoDoItem(itens.find(i => i.id === item.id), itens) }))
      .sort((x, y) => Number(Boolean(x.motivo)) - Number(Boolean(y.motivo)) || x.nome.localeCompare(y.nome));
    const eutravei = lado ? troca.lados[lado].travou === troca.versao : false;
    const eufechei = lado ? troca.lados[lado].fechou === troca.versao : false;
    const estado = troca.estado === 'concluida' ? 'fechado' : R.FINAIS.includes(troca.estado) ? 'fim' : R.osDoisTravaram(troca) ? 'travada' : 'aberta';
    return Object.assign(contexto, {
      troca, colunas: (lado ? [lado, outro] : R.LADOS).map(coluna), inventario, status, saldo: Number(ator?.system.dinheiro) || 0,
      textoDoEstado: textoDoEstado(troca, lado), classeDoEstado: estado, semMestre: !game.users.activeGM,
      ativa: ativa(troca), aberta, convite: troca.convite, convidado: troca.convite && lado === 'b', participa: Boolean(lado), mestre: game.user.isGM,
      podeMexer: podeMexer && !eutravei, eutravei, podeFechar: aberta && Boolean(lado) && R.osDoisTravaram(troca) && !eufechei
    });
  }

  // O foco e o que se digitava sobrevivem ao redesenho (a mudança do outro lado não move o foco).
  async _preRender(contexto, opcoes) {
    await super._preRender(contexto, opcoes);
    const foco = this.element?.contains(document.activeElement) ? document.activeElement : null;
    this.foco = foco?.dataset.foco ? { chave: foco.dataset.foco, valor: foco.matches('input') ? foco.value : null } : null;
  }

  async _onRender(contexto, opcoes) {
    await super._onRender(contexto, opcoes);
    this.element.querySelector('input[name="eb"]')?.addEventListener('change', evento => this.#mudarOferta({ eb: Number(evento.target.value) }));
    const alvo = this.foco && comAtributo(this.element, 'data-foco', this.foco.chave);
    if (alvo) {
      if (this.foco.valor !== null && alvo.matches('input')) alvo.value = this.foco.valor;
      alvo.focus({ preventScroll: true });
    }
  }

  _onClose(opcoes) {
    super._onClose(opcoes);
    abertas.delete(this.trocaId);
    if (ativa(trocaPorId(this.trocaId))) fechadasAMao.add(this.trocaId);
  }

  async #pedir(acao, dados = {}) {
    const resposta = await pedir(acao, { id: this.trocaId, ...dados });
    if (!resposta.ok) ui.notifications.warn(resposta.motivo);
    return resposta;
  }
  #minhaOferta() {
    const troca = trocaPorId(this.trocaId);
    const lado = troca && meuLado(troca);
    return lado ? { itens: troca.lados[lado].oferta.itens.map(({ id, quantidade }) => ({ id, quantidade })), eb: troca.lados[lado].oferta.eb } : null;
  }
  #mudarOferta(mudar) {
    const oferta = this.#minhaOferta();
    if (!oferta) return null;
    return this.#pedir('oferta', { oferta: { ...oferta, ...(typeof mudar === 'function' ? mudar(oferta) : mudar) } });
  }

  static #porNaOferta(evento, alvo) {
    const id = alvo.closest('[data-item-id]')?.dataset.itemId;
    const campo = comAtributo(this.element, 'name', `q-${id}`);
    const quantidade = campo ? Number(campo.value) : 1;
    return this.#mudarOferta(oferta => ({ itens: [...oferta.itens.filter(o => o.id !== id), { id, quantidade }] }));
  }
  static #tirarDaOferta(evento, alvo) {
    const id = alvo.closest('[data-item-id]')?.dataset.itemId;
    return this.#mudarOferta(oferta => ({ itens: oferta.itens.filter(o => o.id !== id) }));
  }
  static #travar() { return this.#pedir('travar', { versao: trocaPorId(this.trocaId)?.versao }); }
  static #destravar() { return this.#pedir('destravar'); }
  static #aceitar() { return this.#pedir('aceitar'); }
  static async #sair() {
    const resposta = await this.#pedir('sair');
    if (resposta.ok) fechadasAMao.add(this.trocaId);
  }
  // Fechar negócio: antes, o resumo em texto (sem contagem regressiva: a proteção é a trava por versão).
  static async #fechar() {
    const troca = trocaPorId(this.trocaId);
    const lado = troca && meuLado(troca);
    if (!lado) return null;
    const outro = R.outroLado(lado);
    const sim = await DialogV2.confirm({
      window: { title: 'Fechar negócio' }, classes: [SISTEMA, 'fechar-negocio'], rejectClose: false,
      content: `<p>Você dá: <b>${esc(descreverOferta(troca.lados[lado]))}</b>.</p><p>Você recebe de ${esc(troca.lados[outro].nome)}: <b>${esc(descreverOferta(troca.lados[outro]))}</b>.</p><p>Depois que os dois fecharem, o mestre faz a troca, e ela não se desfaz por um lado só.</p>`,
      yes: { label: 'Fechar negócio' }, no: { label: 'Voltar' }
    });
    if (!sim) return null;
    return this.#pedir('fechar', { versao: troca.versao });
  }
}

export function abrirJanelaDaTroca(trocaId) {
  fechadasAMao.delete(trocaId);
  let janela = abertas.get(trocaId);
  if (!janela) { janela = new JanelaDaTroca({ trocaId }); abertas.set(trocaId, janela); }
  return janela.render({ force: true });
}

// A cada mudança das trocas: redesenha as abertas e abre a do jogador que entrou numa (o convite chega assim).
export function aoMudarAsTrocas() {
  for (const janela of abertas.values()) janela.render();
  if (game.user.isGM) return;
  for (const troca of todasAsTrocas()) {
    // O negócio com a banca do NPC tem a janela dele (trocas/negociar.mjs); a troca da wiki (o C126) se combinou na wiki.
    if (!ativa(troca) || troca.loja || troca.origem === 'wiki' || abertas.has(troca.id) || fechadasAMao.has(troca.id) || !meuLado(troca)) continue;
    abrirJanelaDaTroca(troca.id);
  }
}

// O "TROCAR" da ficha: escolher o colega (só quem tem alguém conectado jogando com ele) e propor.
export async function abrirProporTroca(de) {
  if (!de?.isOwner || de.type !== 'personagem' || de.isToken) return null;
  const conectado = ator => game.users.some(usuario => usuario.active && !usuario.isGM && usuario.id !== game.user.id && ator.testUserPermission(usuario, 'OWNER'));
  const colegas = quemPodeReceber(de).filter(conectado);
  if (!colegas.length) { ui.notifications.warn('Ninguém conectado para trocar: a troca precisa dos dois na mesa.'); return null; }
  const escolha = await DialogV2.prompt({
    window: { title: `Propor troca: ${de.name}` }, classes: [SISTEMA, 'propor-troca'], rejectClose: false,
    content: `<label>Com <select name="para">${colegas.map(ator => `<option value="${ator.id}">${esc(ator.name)}</option>`).join('')}</select></label>`
      + '<p class="nota">O convite vale 60 s. Os dois põem os itens, travam a oferta e fecham o negócio; o mestre faz a troca.</p>',
    ok: { label: 'Propor troca', callback: (evento, botao) => botao.form.elements.para.value }
  });
  if (!escolha) return null;
  const id = await proporTroca(de, game.actors.get(escolha));
  if (id) await abrirJanelaDaTroca(id);
  return id;
}

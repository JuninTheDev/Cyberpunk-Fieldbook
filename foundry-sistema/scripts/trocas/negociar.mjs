// A janela Negociar (o C124; o plano, seção 3.3, e o anexo equipe/ux-com-npc.md): o jogador negocia com a banca do NPC.
// À esquerda, a prateleira (o estoque da banca) e os seus itens; à direita, o negócio: o que leva, o que dá, a diferença
// numa frase ("Você paga 575eb" ou "Wakako te paga 120eb") e o saldo depois. A cesta fica nesta janela; o mestre refaz a
// conta quando ela vai (trocas/troca.mjs, a ação negociar). O botão diz antes se fecha sozinho (o balcão aberto) ou se
// vai para o mestre (a banca "com o mestre"). A janela não fala pelo NPC: a cena é falada, e a janela fecha o combinado.
// O Fixer pechincha (o C125): o botão rola a pechincha dele e manda o negócio para o mestre, sempre; a contraproposta do
// mestre volta aqui (a tabela riscada, o preço novo e a fala), com Aceitar e Desistir.
import { caminho, SISTEMA } from '../config.mjs';
import { esc } from '../combate/apoio.mjs';
import { EMPILHAVEIS } from '../compartilhado/regras-grade.mjs';
import * as R from '../compartilhado/regras-troca.mjs';
import { precoNaLista } from '../regras.mjs';
import * as N from './regras-banca.mjs';
import { atorPuro } from './executar.mjs';
import { numeroDoRecibo, pedir, SEM_MESTRE, todasAsTrocas, trocaPorId } from './troca.mjs';
import { comJanela } from '../painel/acoes.mjs';

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;
const abertas = new Map();
const nomeDoTipo = tipo => game.i18n.localize(`TYPES.Item.${tipo}`).toLowerCase();
const bancaPura = banca => ({ ...atorPuro(banca), permissoes: banca.system.permissoes, compra: banca.system.compra });
const comAtributo = (raiz, atributo, valor) => [...raiz.querySelectorAll(`[${atributo}]`)].find(el => el.getAttribute(atributo) === valor) ?? null;

export class JanelaNegociar extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: [SISTEMA, 'janela-negociar', 'themed', 'theme-dark'],
    position: { width: 820, height: 'auto' },
    window: { resizable: true, icon: 'fa-solid fa-handshake' },
    actions: {
      levar: JanelaNegociar.#levar, tirarLevado: JanelaNegociar.#tirarLevado, dar: JanelaNegociar.#dar, tirarDado: JanelaNegociar.#tirarDado,
      limpar: JanelaNegociar.#limpar, propor: JanelaNegociar.#propor, desistir: JanelaNegociar.#desistir,
      pechinchar: JanelaNegociar.#pechinchar, aceitarContra: JanelaNegociar.#aceitarContra
    }
  };

  static PARTS = { negociar: { template: caminho('templates/negociar.hbs'), scrollable: ['.prateleira ol', '.seus ol'] } };

  constructor({ banca, comprador, ...opcoes }) {
    super({ ...opcoes, id: `${SISTEMA}-negociar-${banca.id}-${comprador.id}` });
    this.banca = banca;
    this.comprador = comprador;
    // A cesta: o id do item e a quantidade.
    this.leva = new Map();
    this.da = new Map();
    // O último negócio que foi (para mostrar a espera, o recibo ou a recusa).
    this.negocioId = null;
  }

  get vendedor() { return game.actors.get(this.banca.system.comercio.vendedor) ?? null; }
  get title() { return `Negociar com ${this.vendedor?.name ?? this.banca.name}`; }

  #negocio() { return this.negocioId ? trocaPorId(this.negocioId) : null; }
  #esperando() { const negocio = this.#negocio(); return Boolean(negocio && !R.FINAIS.includes(negocio.estado)); }

  #conta() {
    const lista = mapa => [...mapa].map(([id, quantidade]) => ({ id, quantidade }));
    return N.contaDoNegocio({ leva: lista(this.leva), da: lista(this.da) }, { loja: bancaPura(this.banca), comprador: atorPuro(this.comprador), nomeDoTipo });
  }

  async _prepareContext(options) {
    const contexto = await super._prepareContext(options);
    const banca = this.banca, comprador = this.comprador, s = banca.system;
    const nome = this.vendedor?.name ?? banca.name;
    const aberta = s.comercio.banca && !s.permissoes.deGraca;
    const conta = this.#conta();
    const negocio = this.#negocio();
    const esperando = this.#esperando();
    const daBanca = banca.items.map(item => ({ ...item.toObject(), id: item.id }));
    const prateleira = banca.items.filter(item => !item.system.instaladoEm && item.type !== 'lesao').sort((x, y) => x.name.localeCompare(y.name)).map(item => {
      const puro = daBanca.find(i => i.id === item.id);
      const pilha = R.quantidadeDoItem(puro);
      return {
        id: item.id, nome: item.name, img: item.img, empilha: EMPILHAVEIS.includes(item.type), pilha, preco: precoNaLista(item.type, item.system),
        naCesta: this.leva.has(item.id), motivo: R.motivoDoItem(puro, daBanca), instalados: R.arvoreDoItem(puro, daBanca).slice(1).map(parte => parte.name).join(', ')
      };
    });
    const seus = atorPuro(comprador).itens;
    const comoRegra = bancaPura(banca);
    const meus = comprador.items.filter(item => !item.system.instaladoEm && item.type !== 'lesao').sort((x, y) => x.name.localeCompare(y.name)).map(item => {
      const puro = seus.find(i => i.id === item.id);
      const pilha = R.quantidadeDoItem(puro);
      const motivo = N.motivoDaCompra(puro, seus, comoRegra, { nomeDoTipo });
      const porcentagem = s.compra[item.type]?.porcentagem ?? 0;
      return {
        id: item.id, nome: item.name, img: item.img, empilha: EMPILHAVEIS.includes(item.type), pilha, naCesta: this.da.has(item.id), motivo,
        vale: motivo ? '' : `vale ${N.valorDeDar(puro, pilha, porcentagem)}eb (${porcentagem}%)`
      };
    });
    const dinheiro = Number(comprador.system.dinheiro) || 0;
    const vazio = !conta.leva.length && !conta.da.length;
    const motivos = vazio ? [] : conta.motivos;
    const oferta = negocio?.estado === 'pronta' ? negocio.loja?.contra : null;
    const contra = oferta ? {
      tabela: N.fraseDoTotal(negocio.loja.total, { loja: nome }), frase: N.fraseDoTotal(oferta.total, { loja: nome }), fala: oferta.frase, depois: dinheiro - oferta.total
    } : null;
    const fixer = Boolean(comprador.rolagemDeRole?.('pechinchar'));
    const jaPechinchou = fixer && N.pechinchaRepetida(todasAsTrocas(), comprador.id, banca.id);
    let estado = '', classe = '';
    if (!aberta) { estado = `✕ ${nome} fechou o balcão.`; classe = 'fim'; }
    else if (contra) { estado = `◆ ${nome} contrapropõe: ${contra.frase}.`; classe = 'contra'; }
    else if (negocio?.estado === 'pronta' && negocio.balcao) { estado = `◆ ${nome} está pensando… (o mestre decide: ${negocio.balcao.motivos.join(' ')})`; classe = 'travada'; }
    else if (esperando) { estado = 'Fechando o negócio…'; classe = 'travada'; }
    else if (negocio?.estado === 'concluida') { estado = `✓ Negócio fechado (recibo ${numeroDoRecibo(negocio)}).`; classe = 'fechado'; }
    else if (negocio && R.FINAIS.includes(negocio.estado)) { estado = `✕ ${negocio.motivo || 'O negócio não fechou.'}`; classe = 'fim'; }
    return Object.assign(contexto, {
      nome, retrato: this.vendedor?.img ?? banca.img, fala: s.comercio.fala, jeito: N.JEITOS[s.comercio.jeito] ?? N.JEITOS.mestre,
      aberto: s.comercio.jeito === 'aberto', comprador: comprador.name, dinheiro, caixa: Number(s.dinheiro) || 0,
      prateleira, meus, conta, frase: N.fraseDoTotal(conta.total, { loja: nome }), depois: dinheiro - conta.total, motivos: motivos.join(' '),
      estado, classe, esperando, podeMexer: aberta && !esperando, semMestre: !game.users.activeGM,
      podePropor: aberta && !esperando && !vazio && !motivos.length && Boolean(game.users.activeGM),
      contra, fixer, jaPechinchou
    });
  }

  async _preRender(contexto, opcoes) {
    await super._preRender(contexto, opcoes);
    const foco = this.element?.contains(document.activeElement) ? document.activeElement : null;
    this.foco = foco?.dataset.foco ? { chave: foco.dataset.foco, valor: foco.matches('input') ? foco.value : null } : null;
  }

  async _onRender(contexto, opcoes) {
    await super._onRender(contexto, opcoes);
    // A quantidade na cesta muda pelo número (a conta refaz na hora).
    for (const campo of this.element.querySelectorAll('input[data-cesta]')) {
      campo.addEventListener('change', evento => {
        const mapa = evento.target.dataset.cesta === 'leva' ? this.leva : this.da;
        mapa.set(evento.target.dataset.id, Number(evento.target.value));
        this.render();
      });
    }
    const alvo = this.foco && comAtributo(this.element, 'data-foco', this.foco.chave);
    if (alvo) {
      if (this.foco.valor !== null && alvo.matches('input')) alvo.value = this.foco.valor;
      alvo.focus({ preventScroll: true });
    }
  }

  _onClose(opcoes) {
    super._onClose(opcoes);
    abertas.delete(this.id);
  }

  #quantidade(alvo, prefixo, padrao) {
    const id = alvo.closest('[data-item-id]')?.dataset.itemId;
    const campo = comAtributo(this.element, 'name', `${prefixo}-${id}`);
    return { id, quantidade: campo ? Number(campo.value) : padrao };
  }
  static #levar(evento, alvo) {
    const { id, quantidade } = this.#quantidade(alvo, 'l', 1);
    if (id) this.leva.set(id, quantidade);
    return this.render();
  }
  static #tirarLevado(evento, alvo) { this.leva.delete(alvo.closest('[data-item-id]')?.dataset.itemId); return this.render(); }
  static #dar(evento, alvo) {
    const id = alvo.closest('[data-item-id]')?.dataset.itemId;
    const pilha = R.quantidadeDoItem(this.comprador.items.get(id));
    const { quantidade } = this.#quantidade(alvo, 'd', pilha);
    if (id) this.da.set(id, quantidade);
    return this.render();
  }
  static #tirarDado(evento, alvo) { this.da.delete(alvo.closest('[data-item-id]')?.dataset.itemId); return this.render(); }
  static #limpar() { this.leva.clear(); this.da.clear(); return this.render(); }

  // Propor (com o mestre) ou fechar negócio (o balcão aberto: antes, o resumo, porque não volta).
  static async #propor() {
    const conta = this.#conta();
    if (conta.motivos.length) { ui.notifications.warn(conta.motivos.join(' ')); return null; }
    const nome = this.vendedor?.name ?? this.banca.name;
    if (this.banca.system.comercio.jeito === 'aberto') {
      const linhas = lista => lista.map(l => `${l.quantidade > 1 ? `${l.quantidade}× ` : ''}${l.nome}`).join(', ') || 'nada';
      const sim = await DialogV2.confirm({
        window: { title: 'Fechar negócio' }, classes: [SISTEMA, 'fechar-negocio'], rejectClose: false,
        content: `<p>Você leva: <b>${esc(linhas(conta.leva))}</b>.</p><p>Você dá: <b>${esc(linhas(conta.da))}</b>.</p><p><b>${esc(N.fraseDoTotal(conta.total, { loja: nome }))}</b>.</p>`,
        yes: { label: 'Fechar negócio' }, no: { label: 'Voltar' }
      });
      if (!sim) return null;
    }
    const lista = mapa => [...mapa].map(([id, quantidade]) => ({ id, quantidade }));
    const resposta = await pedir('negociar', { loja: this.banca.id, ator: this.comprador.id, leva: lista(this.leva), da: lista(this.da), total: conta.total });
    if (resposta.id) this.negocioId = resposta.id;
    if (!resposta.ok) ui.notifications.warn(resposta.motivo);
    else if (!resposta.balcao) { this.leva.clear(); this.da.clear(); }
    return this.render();
  }

  // Pechinchar (só o Fixer, uma vez por negócio): a rolagem dele (com a janela de rolagem, ou direto com o Ctrl) vai com
  // o negócio, que espera o mestre mesmo no balcão aberto. O cartão é público: é um teste enfrentado.
  static async #pechinchar(evento) {
    const conta = this.#conta();
    if (conta.motivos.length) { ui.notifications.warn(conta.motivos.join(' ')); return null; }
    const teste = await this.comprador.rolarRole('pechinchar', { perguntar: comJanela(evento), modo: 'public' });
    if (!teste?.mensagem) return null;
    const lista = mapa => [...mapa].map(([id, quantidade]) => ({ id, quantidade }));
    const resposta = await pedir('negociar', {
      loja: this.banca.id, ator: this.comprador.id, leva: lista(this.leva), da: lista(this.da), total: conta.total, pechincha: { mensagem: teste.mensagem.id }
    });
    if (resposta.id) this.negocioId = resposta.id;
    if (!resposta.ok) ui.notifications.warn(resposta.motivo);
    return this.render();
  }
  // Aceitar a contraproposta: o negócio fecha pelo preço novo.
  static async #aceitarContra() {
    const resposta = await pedir('aceitarContra', { id: this.negocioId });
    if (!resposta.ok) ui.notifications.warn(resposta.motivo);
    return this.render();
  }

  static async #desistir() {
    if (!this.#esperando()) return null;
    const resposta = await pedir('sair', { id: this.negocioId });
    if (!resposta.ok) ui.notifications.warn(resposta.motivo);
    return this.render();
  }

  // O negócio que voltou (aprovado: a cesta se esvazia; recusado: fica para mudar e propor de novo).
  aoMudar() {
    const negocio = this.#negocio();
    if (negocio?.estado === 'concluida' && !this.limpouDe?.has(negocio.id)) {
      this.limpouDe = new Set([...(this.limpouDe ?? []), negocio.id]);
      this.leva.clear();
      this.da.clear();
    }
    return this.render();
  }
}

// Abre a janela Negociar de quem compra (um personagem seu) com a banca.
export function abrirNegociar(banca, comprador) {
  if (!banca?.system?.comercio?.banca || banca.system.permissoes.deGraca) { ui.notifications.warn(`${banca?.name ?? 'A banca'}: a banca está fechada.`); return null; }
  if (banca.isToken) { ui.notifications.warn(`${banca.name}: a banca precisa do token ligado ao ator (o mestre marca "Vincular os dados do ator").`); return null; }
  if (comprador?.type !== 'personagem' || !comprador.isOwner) { ui.notifications.warn('Escolha com quem negociar: o seu personagem, em "Trocar com".'); return null; }
  if (!game.users.activeGM) ui.notifications.warn(SEM_MESTRE);
  const id = `${SISTEMA}-negociar-${banca.id}-${comprador.id}`;
  let janela = abertas.get(id);
  if (!janela) { janela = new JanelaNegociar({ banca, comprador }); abertas.set(id, janela); }
  return janela.render({ force: true });
}

// A cada mudança das trocas e das fichas: redesenha as janelas abertas (o estoque, o dinheiro, o negócio que voltou).
export function aoMudarOsNegocios() {
  for (const janela of abertas.values()) janela.aoMudar();
}
export function aoMudarAtor(ator) {
  for (const janela of abertas.values()) if (ator && [janela.banca.id, janela.comprador.id].includes(ator.id)) janela.render();
}
export function registrarNegociar() {
  const doItem = item => aoMudarAtor(item.parent);
  Hooks.on('updateActor', aoMudarAtor);
  Hooks.on('createItem', doItem);
  Hooks.on('updateItem', doItem);
  Hooks.on('deleteItem', doItem);
}

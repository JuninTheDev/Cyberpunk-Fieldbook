// Ficha do contêiner (o cpr-container-sheet do CORE 0.92.4), no visual da ficha do personagem: à esquerda, a imagem, o
// nome, com quem trocar, os Eurodólares (o saque não tem) e as configurações do mestre (o tipo e as permissões); à
// direita, os itens por categoria, com a quantidade, o preço e os botões de pegar e apagar. Arrastar um item para a
// ficha o põe no contêiner (o mestre, ou o jogador com "Criar e pôr itens"); para tirar, o jogador usa o "Pegar".
import { CATEGORIAS_DO_CONTEINER, caminho, PERMISSOES_DO_CONTEINER, SISTEMA, TIPOS_DE_CONTEINER, TIPOS_QUE_A_LOJA_COMPRA } from './config.mjs';
import { avisoDaMochila, levarItem, parceirosDoUsuario, pegarDoConteiner, venderParaALoja } from './conteiner.mjs';
import { dadosDoItemNovo, ehTipoMochila } from './regras-mochila.mjs';
import { abrirExtrato } from './extrato.mjs';
import { custoDaCompra, EMPILHAVEIS, parteSugerida, parteValida, precoDaUnidade, precoNaLista, quantidadeDe } from './regras.mjs';
import { perguntarDivisao } from './pilhas.mjs';
import { lugaresDaInstalacao, pedeConfirmacaoAoApagar, podeApagarItem } from './exclusao-item.mjs';
import { apagarComInstalados, divisaoDaPilha } from './regras-inventario.mjs';
import { config } from './configuracoes.mjs';
import { ligarGrade } from './compartilhado/grade-ui.mjs';
import { imagemDoItem } from './compartilhado/imagens-dos-itens.mjs';
import { conferirLugar, conteinerTemGrade, LADO_DO_CONTEINER, podeJuntar } from './compartilhado/regras-grade.mjs';
import { arrumarAtor, juntarNaGrade, lugaresDe, moverNaGrade, receberNaGrade } from './inventario-grade.mjs';
import { upgradesDaPilha } from './pilhas.mjs';
import { estadoDe, itemNaRegra } from './regras-grade-ator.mjs';
import { acoesDoConteiner, aoAbrirOMenu, lugarDoConteiner } from './menu-do-inventario.mjs';
import { compraDoModelo, JEITOS, MODELOS } from './trocas/regras-banca.mjs';
import { abrirNegociar } from './trocas/negociar.mjs';
import { devolver, FLAG_DA_APREENSAO } from './revista.mjs';
import { abrirSaque, dividirDoSaque, FLAG_DO_SAQUE, saqueAberto } from './saque-da-cena.mjs';

const { HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;
// As figuras dos itens na grade (o C144): uma por família.
const PASTA_DAS_IMAGENS = caminho('icones/itens');
// As permissões que o mestre marca à mão em cada tipo (a ficha do CORE): no personalizado, todas; na loja, o estoque
// infinito; no saque e no esconderijo, nenhuma (o tipo decide).
const MARCAVEIS = { personalizado: Object.keys(PERMISSOES_DO_CONTEINER), loja: ['estoqueInfinito'], saque: [], esconderijo: [] };
// As do personalizado que são dos jogadores (o "Os jogadores podem" do CORE).
const DOS_JOGADORES = ['criar', 'apagar', 'mudar', 'vender', 'mover'];

// Quem pode ser o vendedor da banca: os personagens e os capangas, pelo nome.
const vendedores = () => Object.fromEntries(game.actors.filter(ator => ['personagem', 'capanga'].includes(ator.type)).sort((x, y) => x.name.localeCompare(y.name)).map(ator => [ator.id, ator.name]));

export class FichaConteiner extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: [SISTEMA, 'ficha-personagem', 'ficha-conteiner', 'themed', 'theme-dark'],
    position: { width: 940, height: 720 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      editarItem: FichaConteiner.#editarItem,
      criarItem: FichaConteiner.#criarItem,
      apagarItem: FichaConteiner.#apagarItem,
      pegarTudo: FichaConteiner.#pegarTudo,
      pegarParte: FichaConteiner.#pegarParte,
      abrirExtrato: FichaConteiner.#abrirExtrato,
      configurarCompra: FichaConteiner.#configurarCompra,
      dividirPilha: FichaConteiner.#dividirPilha,
      arrumarInventario: FichaConteiner.#arrumarInventario,
      abrirBanca: FichaConteiner.#abrirBanca,
      fecharBanca: FichaConteiner.#fecharBanca,
      negociar: FichaConteiner.#negociar,
      alternarSaque: FichaConteiner.#alternarSaque,
      dividirDoSaque: FichaConteiner.#dividirDoSaque,
      devolverApreendido: FichaConteiner.#devolverApreendido
    }
  };

  static PARTS = { ficha: { template: caminho('templates/conteiner.hbs'), scrollable: ['.coluna-principal'] } };

  // Com quem a ficha troca (o "Trocar com" do CORE): o escolhido nesta janela; sem escolha, o personagem do usuário.
  parceiro = null;

  get #parceiro() {
    const parceiros = parceirosDoUsuario();
    return parceiros.find(ator => ator.id === this.parceiro) ?? (this.parceiro === '' ? null : parceiros.find(ator => ator.id === game.user.character?.id) ?? null);
  }

  async _prepareContext(options) {
    const contexto = await super._prepareContext(options);
    const ator = this.actor;
    const s = ator.system;
    const mestre = game.user.isGM;
    const podeCriar = mestre || s.permissoes.criar;
    // O que está instalado em outro item do contêiner aparece no item de cima ("com ...").
    const ids = new Set(ator.items.map(item => item.id));
    const instaladoEmOutro = item => Boolean(item.system.instaladoEm && ids.has(item.system.instaladoEm));
    const linha = item => {
      const quantidade = quantidadeDe(item.type, item.system);
      const instalados = ator.items.filter(outro => outro.system.instaladoEm === item.id).map(outro => outro.name);
      return {
        id: item.id, nome: item.name, img: item.img, empilhavel: EMPILHAVEIS.includes(item.type), quantidade, emParte: quantidade > 1,
        divisivel: (mestre || s.permissoes.mudar) && Boolean(divisaoDaPilha(item.type, item.system.quantidade, 1)),
        preco: precoNaLista(item.type, item.system), custo: custoDaCompra(item.type, item.system), instalados: instalados.join(', ')
      };
    };
    const categorias = CATEGORIAS_DO_CONTEINER.map(tipo => ({
      tipo, rotulo: game.i18n.localize(`TYPES.Item.${tipo}`),
      itens: ator.items.filter(item => item.type === tipo && !instaladoEmOutro(item)).sort((a, b) => a.name.localeCompare(b.name)).map(linha)
    })).filter(categoria => categoria.itens.length || podeCriar);
    const marcavel = chave => ({ chave, rotulo: PERMISSOES_DO_CONTEINER[chave], ligada: s.permissoes[chave] });
    const parceiro = this.#parceiro;
    return Object.assign(contexto, {
      ator, sistema: s, mestre, versao: game.system.version, naCena: ator.isToken,
      tipos: TIPOS_DE_CONTEINER,
      comDinheiro: s.tipo !== 'saque',
      gerais: MARCAVEIS[s.tipo].filter(chave => !DOS_JOGADORES.includes(chave)).map(marcavel),
      dosJogadores: MARCAVEIS[s.tipo].filter(chave => DOS_JOGADORES.includes(chave)).map(marcavel),
      parceiros: parceirosDoUsuario().map(p => ({ id: p.id, nome: p.name, escolhido: p.id === parceiro?.id })),
      // O saque (o C152): o mestre o abre e o fecha para os jogadores, e divide os eddies dos derrotados; o apreendido (o
      // C154) volta para o dono.
      saque: mestre && s.tipo === 'saque' && !ator.isToken ? this.#doSaque() : null,
      categorias, podeCriar, podeApagar: mestre || s.permissoes.apagar, deGraca: s.permissoes.deGraca,
      // A loja que compra dos jogadores: a dica para o jogador e, para o mestre, o "Configurar a compra" (o "Configurar a
      // loja" do CORE, na loja e no personalizado que compra).
      compraDosJogadores: s.permissoes.vender, configuraCompra: mestre && s.permissoes.vender,
      // A grade (o C109, parte 2): o saque, o esconderijo e o personalizado; mexer nela, o mestre ou "Mudar os itens".
      comGrade: conteinerTemGrade(s.tipo), mexeNaGrade: mestre || s.permissoes.mudar, lado: LADO_DO_CONTEINER,
      // O segredo das notas, só para o mestre (o C128): o contêiner nasce com os jogadores donos (documentos.mjs, como o
      // CORE, que não mostra notas no contêiner), e o isOwner mostrava o bloco secreto da banca e do saque a eles.
      notasRicas: await foundry.applications.ux.TextEditor.implementation.enrichHTML(s.notas, { relativeTo: ator, secrets: mestre }),
      // A banca do NPC (o C124): a loja que cobra pode virar banca; aberta, o jogador negocia pela janela Negociar.
      podeTerBanca: mestre && !s.permissoes.deGraca, jeitos: JEITOS, vendedores: vendedores(),
      banca: s.comercio.banca && !s.permissoes.deGraca ? { jeito: JEITOS[s.comercio.jeito] ?? '', vendedor: game.actors.get(s.comercio.vendedor)?.name ?? '' } : null
    });
  }

  // O "Trocar com" não é campo do ator: só muda o escolhido desta janela.
  async _onRender(contexto, opcoes) {
    await super._onRender(contexto, opcoes);
    this.element.querySelector('select.parceiro')?.addEventListener('change', evento => {
      evento.stopPropagation();
      this.parceiro = evento.currentTarget.value;
    });
    // Quem só observa (a ficha não editável desabilita o formulário) ainda escolhe com quem negociar e abre a banca.
    for (const campo of this.element.querySelectorAll('select.parceiro, [data-action="negociar"]')) campo.disabled = false;
    this.#montarGrade();
  }

  // A grade do contêiner (scripts/compartilhado/grade-ui.mjs), como a da ficha do personagem: arrastar dentro dela, ou dela
  // para a grade de um personagem aberta ao lado (o "Pegar", que cobra o que for de cobrar), e de lá para cá.
  #escolhidoNaGrade = '';
  #desligarGrade = null;
  #montarGrade() {
    this.#desligarGrade?.();
    this.#desligarGrade = null;
    const raiz = this.element?.querySelector('.grade-montagem');
    if (!raiz) return;
    const ator = this.actor;
    const editavel = ator.isOwner && (game.user.isGM || ator.system.permissoes.mudar);
    const itens = ator.items.map(item => ({ ...itemNaRegra(item), uuid: item.uuid, img: imagemDoItem({ ...itemNaRegra(item), img: item.img }, PASTA_DAS_IMAGENS), qtd: item.system.quantidade ?? 1 }));
    const lugares = lugaresDe(ator);
    const documento = item => ator.items.get(item?.id);
    this.#desligarGrade = ligarGrade(raiz, {
      lugares, itens, editavel, selecionado: this.#escolhidoNaGrade,
      conferir: (item, destino) => conferirLugar(lugares, estadoDe(itens, item.id), item, destino),
      aoMover: (item, destino) => (documento(item) ? moverNaGrade(documento(item), destino) : null),
      aoDividir: item => perguntarDivisao(documento(item)),
      // Soltar uma pilha em outra igual junta as duas (o C136; a wiki já juntava): a mesma conferência do juntarNaGrade.
      podeJuntar: (item, alvo) => Boolean(documento(alvo)) && podeJuntar(item, { ...alvo, upgrades: upgradesDaPilha(documento(alvo)) }),
      aoJuntar: (item, alvo) => (documento(item) && documento(alvo) ? juntarNaGrade(documento(item), documento(alvo)) : null),
      aoAbrir: item => documento(item)?.sheet.render(true),
      aoSelecionar: id => { this.#escolhidoNaGrade = id; },
      // O menu de contexto (o C158): para o jogador, o Pegar; para o mestre, também o segredo, criar e apagar.
      menu: {
        chave: ator.uuid, ordem: 'conteiner', aoAbrir: aoAbrirOMenu,
        doItem: item => acoesDoConteiner(documento(item), { para: this.#parceiro, podeApagar: podeApagarItem(ator, documento(item), this.#quemApaga()), ficha: { parte: () => this.#pegarUmaParte(documento(item)), apagar: () => this.apagarItem(documento(item), { perguntar: true }) } }),
        doLugar: () => lugarDoConteiner({ editavel, podeCriar: ator.isOwner && (game.user.isGM || ator.system.permissoes.criar), ficha: { arrumar: () => arrumarAtor(ator), criar: tipo => this.#criarDoTipo(tipo) } })
      },
      receber: ator.isOwner ? (item, destino) => receberNaGrade(ator, fromUuidSync(item.uuid), destino) : null
    });
  }

  _onClose(opcoes) {
    super._onClose(opcoes);
    this.#desligarGrade?.();
    this.#desligarGrade = null;
  }

  // A janela que sai para a do sistema (ou volta) muda de documento: os gestos da grade são ligados de novo na janela nova.
  _onDetach(de, para) { super._onDetach(de, para); this.#montarGrade(); }
  _onAttach(de, para) { super._onAttach(de, para); this.#montarGrade(); }

  static #arrumarInventario() { return arrumarAtor(this.actor); }

  #doSaque() {
    const ator = this.actor, dono = ator.getFlag(SISTEMA, FLAG_DA_APREENSAO), { dinheiro = 0, de = [] } = ator.getFlag(SISTEMA, FLAG_DO_SAQUE) ?? {};
    return { apreendidoDe: dono ? fromUuidSync(dono)?.name ?? 'quem não existe mais' : '', aberto: saqueAberto(ator), dinheiro, de: de.join(', ') };
  }
  static #alternarSaque() { return abrirSaque(this.actor, !saqueAberto(this.actor)); }
  static #dividirDoSaque() { return dividirDoSaque(this.actor); }
  static #devolverApreendido() { return devolver(this.actor); }

  // Arrastar um item para o contêiner: o mestre, ou o jogador com "Criar e pôr itens" (o players-create do CORE). Da
  // ficha de outro ator, o item sai de lá (levarItem); do diretório ou de um compêndio, entra uma cópia. Reordenar na
  // própria ficha não muda nada. Sem "Criar e pôr itens" e com "Vender itens", o jogador vende (o _onDrop do CORE).
  async _onDropItem(evento, item) {
    if (!this.actor.isOwner) return null;
    if (this.actor.uuid === item.parent?.uuid) return super._onDropItem(evento, item);
    if (!game.user.isGM && !this.actor.system.permissoes.criar && this.actor.system.permissoes.vender) return venderParaALoja(this.actor, item);
    if (!game.user.isGM && !this.actor.system.permissoes.criar) {
      ui.notifications.warn(`${this.actor.name}: sem permissão para pôr itens aqui (o mestre libera nas configurações do contêiner).`);
      return null;
    }
    if (!CATEGORIAS_DO_CONTEINER.includes(item.type)) { ui.notifications.warn(`${item.name}: só itens entram no contêiner.`); return null; }
    return levarItem(item, this.actor, { manterNaOrigem: !item.parent });
  }

  #item(alvo) { return this.actor.items.get(alvo.closest('[data-item-id]')?.dataset.itemId); }

  // O item abre na ficha dele; o jogador só muda com "Mudar os itens" (FichaItem.isEditable).
  static #editarItem(evento, alvo) { return this.#item(alvo)?.sheet.render(true); }
  static #dividirPilha(evento, alvo) { return perguntarDivisao(this.#item(alvo)); }

  // O "+" da categoria (o item-create do CORE): o mestre, ou o jogador com "Criar e pôr itens". O item novo tem o nome
  // do tipo e abre para ser preenchido.
  static #criarItem(evento, alvo) { return this.#criarDoTipo(alvo.dataset.tipo); }
  async #criarDoTipo(tipo) {
    if (!game.user.isGM && !this.actor.system.permissoes.criar) return;
    const [criado] = await this.actor.createEmbeddedDocuments('Item', [ehTipoMochila(tipo) ? dadosDoItemNovo(tipo) : { name: game.i18n.localize(`TYPES.Item.${tipo}`), type: tipo }]);
    criado?.sheet.render(true);
  }

  // Apagar: o mestre, ou o jogador com "Apagar itens" (o players-delete do CORE). O que está instalado no item sai junto.
  // perguntar: sempre com a confirmação, também com ela desligada na configuração (o menu do inventário, o C158).
  static #apagarItem(evento, alvo) { return this.apagarItem(this.#item(alvo)); }
  #quemApaga() { return { editavel: this.isEditable, presente: fromUuidSync(this.actor.uuid) === this.actor, mestre: game.user.isGM }; }
  async apagarItem(item, { perguntar = false } = {}) {
    const permitido = () => podeApagarItem(this.actor, item, this.#quemApaga());
    if (!permitido()) return;
    const arvore = () => apagarComInstalados(item.id, this.actor.items.map(outro => ({ id: outro.id, instaladoEm: outro.system.instaladoEm ?? '' })), true).apagar;
    const dentro = arvore().slice(1);
    const locais = lugaresDaInstalacao(item, this.actor.items.contents);
    const aviso = locais.length ? '<p class="dica">Instalado em: ' + locais.map(local => foundry.utils.escapeHTML(local)).join(', ') + '.</p>' : '';
    // O contêiner conserva o C25: o conteúdo instalado sai junto, com um aviso obrigatório mesmo sem a opção.
    const conteudo = (dentro.length ? '<p class="dica">O conteúdo instalado sai junto: ' + dentro.map(id => foundry.utils.escapeHTML(this.actor.items.get(id).name)).join(', ') + '.</p>' : '') + avisoDaMochila(item);
    const confirmar = perguntar || dentro.length || pedeConfirmacaoAoApagar(config('confirmarExclusaoItem'), locais);
    const ok = !confirmar || await DialogV2.confirm({ window: { title: 'Apagar item' }, rejectClose: false, content: '<p>Apagar <b>' + foundry.utils.escapeHTML(item.name) + '</b> do contêiner?</p>' + aviso + conteudo });
    if (!ok || !permitido()) return;
    if ((!dentro.length && arvore().length > 1) || lugaresDaInstalacao(item, this.actor.items.contents).some(local => !locais.includes(local))) return this.apagarItem(item, { perguntar });
    await this.actor.deleteEmbeddedDocuments('Item', arvore());
  }

  static #pegarTudo(evento, alvo) {
    const item = this.#item(alvo);
    return item && pegarDoConteiner(this.actor, item, { para: this.#parceiro });
  }

  // Pegar (ou comprar, na loja) uma parte da pilha (o purchaseFraction do CORE): a janela pergunta quantos, começando na
  // metade; na loja, com o preço da unidade.
  static #pegarParte(evento, alvo) { return this.#pegarUmaParte(this.#item(alvo)); }
  async #pegarUmaParte(item) {
    if (!item) return;
    const pilha = quantidadeDe(item.type, item.system);
    const [verbo, botao] = this.actor.system.permissoes.deGraca ? ['Pegar', 'Pegar tudo'] : ['Comprar', 'Comprar tudo'];
    const preco = this.actor.system.permissoes.deGraca ? '' : ` A unidade sai por ${precoDaUnidade(item.type, item.system).toLocaleString('pt-BR')}eb.`;
    const resposta = await DialogV2.prompt({
      window: { title: `${verbo} uma parte` }, classes: [SISTEMA, 'pegar-parte'], rejectClose: false,
      content: `<p>${verbo} uma parte de <b>${foundry.utils.escapeHTML(item.name)}</b> (tem ${pilha}).${preco}</p><label>Quantos <input type="number" name="quantidade" value="${parteSugerida(pilha)}" min="1" max="${pilha - 1}" step="1" autofocus></label>`,
      ok: { label: verbo, callback: (ev, botaoOk) => Number(botaoOk.form.elements.quantidade.value) }
    });
    if (resposta === null || resposta === undefined) return;
    if (!parteValida(resposta, pilha)) { ui.notifications.warn(`Ponha um número de 1 a ${pilha - 1}; para a pilha toda, use o "${botao}".`); return; }
    return pegarDoConteiner(this.actor, item, { para: this.#parceiro, quantidade: resposta });
  }

  // "Configurar a compra" (o _configureSellTo do CORE): o mestre escolhe que tipos a loja compra dos jogadores e por
  // quantos por cento do preço.
  static async #configurarCompra() {
    if (!game.user.isGM) return null;
    const compra = this.actor.system.compra;
    const linhas = TIPOS_QUE_A_LOJA_COMPRA.map(tipo => `<tr><td>${game.i18n.localize(`TYPES.Item.${tipo}`)}</td><td><input type="checkbox" name="compra-${tipo}" ${compra[tipo].compra ? 'checked' : ''}></td><td><input type="number" name="porcentagem-${tipo}" value="${compra[tipo].porcentagem}" min="0" step="1"> %</td></tr>`).join('');
    const dados = await DialogV2.prompt({
      window: { title: `Configurar a compra: ${this.actor.name}` }, classes: [SISTEMA, 'configurar-compra'], rejectClose: false,
      content: `<p>O que a loja compra dos jogadores (eles arrastam o item da ficha para cá), e por quanto do preço.</p><table><thead><tr><th>Tipo</th><th>Compra</th><th>Paga</th></tr></thead><tbody>${linhas}</tbody></table>`,
      ok: { label: 'Salvar', callback: (evento, botao) => Object.fromEntries(TIPOS_QUE_A_LOJA_COMPRA.map(tipo => [tipo, {
        compra: botao.form.elements[`compra-${tipo}`].checked, porcentagem: Math.max(0, Math.trunc(Number(botao.form.elements[`porcentagem-${tipo}`].value) || 0))
      }])) }
    });
    return dados ? this.actor.update({ 'system.compra': dados }) : null;
  }

  // "Abrir banca" (o C124): o vendedor (o NPC: o nome e o retrato na janela Negociar), a fala, o jeito ("com o mestre", o
  // padrão, ou o balcão aberto) e um modelo, que diz o que a banca compra, a 50% (a decisão 10).
  static async #abrirBanca() {
    if (!game.user.isGM) return null;
    const s = this.actor.system;
    const opcoes = (lista, escolhido) => Object.entries(lista).map(([valor, rotulo]) => `<option value="${valor}" ${valor === escolhido ? 'selected' : ''}>${foundry.utils.escapeHTML(rotulo)}</option>`).join('');
    const dados = await DialogV2.prompt({
      window: { title: `Abrir banca: ${this.actor.name}` }, classes: [SISTEMA, 'abrir-banca'], rejectClose: false,
      content: '<p>O jogador negocia com a banca pela janela Negociar: o estoque é este contêiner, e o dinheiro, o dele.</p>'
        + `<label>Vendedor <select name="vendedor"><option value="">— (o nome do contêiner)</option>${opcoes(vendedores(), s.comercio.vendedor)}</select></label>`
        + `<label>Fala <input type="text" name="fala" value="${foundry.utils.escapeHTML(s.comercio.fala)}" placeholder="Não faço fiado, choom."></label>`
        + `<label>Jeito <select name="jeito">${opcoes(JEITOS, s.comercio.jeito)}</select></label>`
        + `<label>Compra <select name="modelo">${opcoes(Object.fromEntries(Object.entries(MODELOS).map(([chave, modelo]) => [chave, modelo.rotulo])), 'fixer')}</select></label>`
        + '<p class="dica">"Com o mestre": o jogador propõe e você aprova no Balcão. "Balcão aberto": fecha sozinho pelo preço da tabela.</p>',
      ok: { label: 'Abrir banca', callback: (evento, botao) => ({ vendedor: botao.form.elements.vendedor.value, fala: botao.form.elements.fala.value.trim(), jeito: botao.form.elements.jeito.value, modelo: botao.form.elements.modelo.value }) }
    });
    if (!dados) return null;
    const compra = compraDoModelo(dados.modelo);
    return this.actor.update({ 'system.comercio': { banca: true, vendedor: dados.vendedor, fala: dados.fala, jeito: dados.jeito }, ...(compra ? { 'system.compra': compra } : {}) });
  }
  static #fecharBanca() { return game.user.isGM ? this.actor.update({ 'system.comercio.banca': false }) : null; }
  // NEGOCIAR: a janela para quem está em "Trocar com" (ou o personagem do usuário).
  static #negociar() { return abrirNegociar(this.actor, this.#parceiro); }

  // O extrato dos Eurodólares da loja: só o mestre (no CORE, o livro-caixa do contêiner é do mestre).
  static #abrirExtrato() { return game.user.isGM ? abrirExtrato(this.actor, 'dinheiro') : null; }
}

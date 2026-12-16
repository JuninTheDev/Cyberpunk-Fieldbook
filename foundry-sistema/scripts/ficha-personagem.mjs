// Ficha do personagem (ApplicationV2 do Foundry 14), no visual do modelo da mesa ("Modelo de ficha/"): o cabeçalho com
// a Role, o nome, o apelido e os indicadores (HP, Sorte, dinheiro, IP, reputação), e as abas Perícias (o painel geral:
// atributos, vitais, perícias, armadura, armas, cyberware e lesões), Combate, Equipamento, Cyberware, Role, NET, Vida
// (o Lifepath e as notas) e Efeitos (os do personagem e os dos itens dele). Rola pela ficha: clique no atributo, na perícia
// ou nos botões da arma.
import { ALVOS_UPGRADE, ATRIBUTOS, caminho, CLASSES_2077, CLASSES_BLACK_ICE, CLASSES_PROGRAMA, ESTILOS_ROUPA, EXTRATOS, LIFEPATH, QUALIDADES, SIGLA, SISTEMA, TIPOS_CYBERWARE, TIPOS_ROUPA, USOS } from './config.mjs';
import { agarraoDe, agarrar, derrubar, escapar, estrangular, soltar, tomar, usarEscudoHumano } from './agarrao.mjs';
import { escudoHumanoDe } from './escudo-humano.mjs';
import { movimentosDe, usarMovimento } from './artes-marciais.mjs';
import { acoesNetDe, andaresDe, arrancarCabo, breach, conexaoDireta, expulsar, jackIn, jackOut, neuroportDe, quickhack, selfIcesDe } from './neuroport.mjs';
import { criarItemNaFicha, podeCriarItemNaFicha } from './criar-item.mjs';
import { armadurasDoLocal, armaduraMonitoradaDoLocal } from './regras-armadura.mjs';
import { config } from './configuracoes.mjs';
import { prepararAcessibilidade } from './acessibilidade.mjs';
import { avancarComIp } from './avanco.mjs';
import { abrirExtrato } from './extrato.mjs';
import { correr, corridaDe, levantar, movimentoDe } from './estados.mjs';
import { contextoDaCura, descansar, estabilizar } from './estabilizar.mjs';
import { contextoDaEstase, porEmEstase, sairDaEstase } from './cryo.mjs';
import { avisoDaMochila, levarItem } from './conteiner.mjs';
import { abrirEntregar, abrirPagar } from './trocas/entregar.mjs';
import { abrirProporTroca } from './trocas/janela.mjs';
import { perguntarDivisao } from './pilhas.mjs';
import { ligarGrade } from './compartilhado/grade-ui.mjs';
import { imagemDoItem } from './compartilhado/imagens-dos-itens.mjs';
import { htmlDaProntidao, ligarProntidao, prontidaoDoInventario } from './compartilhado/prontidao.mjs';
import { conferirLugar, podeJuntar } from './compartilhado/regras-grade.mjs';
import { arrumarAtor, desfazerNaGrade, juntarNaGrade, lugaresDe, moverNaGrade, moverVarios, receberNaGrade } from './inventario-grade.mjs';
import { upgradesDaPilha } from './pilhas.mjs';
import { bodyDoAtor, compatDoItem, detalheDoItem, estadoDe, estaComOPersonagem, itemNaRegra } from './regras-grade-ator.mjs';
import { planoDeEmpunhar } from './compartilhado/planos-da-grade.mjs';
import { abrirKits } from './kits.mjs';
import { acoesDoLugar, acoesDoPersonagem, aoAbrirOMenu } from './menu-do-inventario.mjs';
import { lugaresDaInstalacao, pedeConfirmacaoAoApagar, podeApagarItem, podeEditarParaApagar } from './exclusao-item.mjs';
import { alternarRecolhida, apagarComInstalados, descarregaAoApagar, divisaoDaPilha, marcarRecolhidas, passaNaBusca } from './regras-inventario.mjs';
import { controlesDoEfeito, estadoDoEfeito, resumoDasMudancas, usoQueLiga } from './regras-efeitos.mjs';
import { acoesDe2077, STATUS_COBERTURA } from './combate.mjs';
import { podeArremessar } from './arremessar.mjs';
import { trocarMunicao } from './painel/acoes.mjs';
import { roleDaWiki } from './dados.mjs';
import { FAMILIAS, HABILIDADES_DE_ROLE, PERICIAS, ROLES } from './gerado.mjs';
import { FLAG_CONEXAO, FLAG_PONTO } from './netrun/constantes.mjs';
import { opcoesDaLesao, tratarLesao, voltouALesao } from './tratamento.mjs';
import { instalarComCirurgia, retirarComCirurgia } from './cirurgia.mjs';
import { abrirInstalarEm, tipoDaPeca } from './montagem-da-arma.mjs';
import { abrirContaDoHospital } from './hospital.mjs';
import { lesaoCritica } from './lesoes.mjs';
import { acabouOEfeito, usarDroga } from './drogas.mjs';
import { alcanceDoJackIn, bonusDeRole, custoMensalDeMoradia, periciaPropria, DANO_DE_PROGRAMA, EMPILHAVEIS, formulaDeDano, HABILIDADES_DE_INTERFACE, nomeDoLado, passwallsDoAlvo, passwallsPassados, pontosDeRole, programaDeAtaque, ROLAGENS_DE_ROLE } from './regras.mjs';
import { netrunnerDo, temPortaDoDeck } from './netrun/regras-da-net.mjs';
import { ARMAS_VEICULARES } from './armas-veiculos.mjs';
import { manobra } from './direcao.mjs';
import { porVeiculoNaCena } from './vinculo-veiculo.mjs';
import { alternarArma, cyberwareQueAbre, estaAberta, fecharArma } from './armas-abertas.mjs';
import { armaDaCombinacao, armaDoAcessorio, armaMontadaPronta, ehArmaDoCyberware, ehArmaMontadaEmItem } from './armas-cyberware.mjs';
import { alternarItemFavorito, alternarPericiaFavorita, arrastoDaPericia, FLAG_FAVORITAS, FLAG_FAVORITO, listaCurta, perguntarLocalMirado } from './macros.mjs';
import { ESTADOS_MENTAIS, estadoMental, fazerTerapia, TRACOS_DE_HARE } from './terapia.mjs';
import { iconeDoEfeito } from './regras-icones.mjs';

const { HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;
// As figuras dos itens na grade (o C144): uma por família.
const PASTA_DAS_IMAGENS = caminho('icones/itens');
const parte = arquivo => ({ template: caminho(`templates/personagem/${arquivo}.hbs`) });
const aba = arquivo => ({ ...parte(arquivo), scrollable: [''] });
// Os blocos que a ficha do capanga também usa (partials: o Foundry os carrega e registra pelo caminho).
export const bloco = arquivo => caminho(`templates/personagem/bloco-${arquivo}.hbs`);
// A arma do cyberware que ocupa a mão (o C150): se abre, se está aberta e o braço.
const estadoDaMao = arma => { const cyber = cyberwareQueAbre(arma); return cyber ? { abre: true, aberta: estaAberta(cyber), braco: nomeDoLado(cyber.ladoDoCyberware) } : { abre: false }; };
const porcento = (valor, max) => (max > 0 ? Math.max(0, Math.min(100, Math.round((valor / max) * 100))) : 0);
const slug = texto => String(texto).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// A janela de rolagem abre no clique; Ctrl (ou ⌘) + clique rola direto. "Rolar direto" (deste navegador) inverte.
const comJanela = evento => Boolean(evento?.ctrlKey || evento?.metaKey) === Boolean(config('rolarDireto'));
// As perícias mais altas ficam em destaque no painel geral, como no modelo.
const EM_DESTAQUE = 6;
// As listas recolhidas (o C34): numa flag do usuário, { [id do ator]: [as listas] } (regras-inventario.alternarRecolhida),
// como a árvore dos instalados guarda as abertas (arvore-itens.mjs, FLAG_ABERTOS).
export const FLAG_RECOLHIDAS = 'listasRecolhidas';
// A aba Vida em painéis, como a maquete "Lifepath Tab" do usuário: os 17 campos do Lifepath (config.LIFEPATH) por grupo.
const GRUPOS_DO_LIFEPATH = [
  { titulo: 'ORIGENS', sub: 'QUEM VOCÊ É', chaves: ['origem', 'personalidade', 'roupa', 'cabelo', 'adorno'] },
  { titulo: 'VALORES', sub: 'O QUE IMPORTA', chaves: ['valor', 'pessoas', 'pessoa', 'posse'] },
  { titulo: 'FAMÍLIA', sub: 'DE ONDE VEIO', chaves: ['familia', 'infancia', 'crise'] },
  { titulo: 'METAS E PESSOAS', sub: 'AMIGOS E INIMIGOS', chaves: ['meta', 'amigos', 'inimigos', 'amores'] },
  { titulo: 'LIFEPATH DA ROLE', sub: 'RED p. 40–70', chaves: ['role'], largo: true }
];

export class FichaPersonagem extends HandlebarsApplicationMixin(ActorSheetV2) {
  // A arma ou o escudo de outra ficha pode chegar equipado. Recebe guardado e tenta equipar pela mesma conferência.
  // Da ficha de outro ator, o item vai (sai de lá, como no CORE; conteiner.levarItem); do contêiner, só o mestre arrasta:
  // o jogador usa o "Pegar" da ficha do contêiner. Da sua ficha para a de um colega (que você não controla), abre o
  // Entregar (o C121; antes, recusado sem aviso).
  // A ficha que você só vê (a do colega) aceita o soltar: o item da sua ficha abre o Entregar (o _onDropItem abaixo); o
  // efeito, o ator e a pasta o Foundry não põe, porque confere o dono (ou não põe nunca).
  _canDragDrop(seletor) { return super._canDragDrop(seletor) || (this.actor.type === 'personagem' && !this.actor.isToken); }
  async _onDropItem(evento, item) {
    const origem = item.parent?.documentName === 'Actor' && item.parent.uuid !== this.actor.uuid ? item.parent : null;
    if (origem && origem.type === 'conteiner' && !game.user.isGM) { ui.notifications.warn(`${item.name}: para tirar do contêiner, use o "Pegar" na ficha dele.`); return null; }
    if (origem && !this.actor.isOwner) {
      if (origem.isOwner && origem.type === 'personagem' && this.actor.type === 'personagem' && !this.actor.isToken) return abrirEntregar(item, this.actor);
      ui.notifications.warn(`${item.name}: você não pode mexer na ficha de ${this.actor.name}.`);
      return null;
    }
    const empunhado = this.actor.uuid !== item.parent?.uuid && item.system.equipada
      && (item.type === 'arma' || (item.type === 'armadura' && item.system.escudo));
    const copiarPilha = !item.parent && EMPILHAVEIS.includes(item.type);
    const criado = origem || copiarPilha ? await levarItem(item, this.actor, { manterNaOrigem: copiarPilha }) : await super._onDropItem(evento, empunhado ? item.clone({ 'system.equipada': false }, { keepId: true }) : item);
    if (criado && empunhado) await criado.update({ 'system.equipada': true });
    return criado;
  }

  // A perícia arrastada vai para a barra de macros (macros.mjs): as daqui não são itens, como no CORE.
  async _onDragStart(evento) {
    const { pericia } = evento.currentTarget.dataset;
    if (pericia) return evento.dataTransfer.setData('text/plain', JSON.stringify(arrastoDaPericia(this.actor, pericia)));
    return super._onDragStart(evento);
  }

  static DEFAULT_OPTIONS = {
    // O visual do modelo é escuro: a ficha fica no tema escuro do Foundry, qualquer que seja o tema da interface.
    classes: [SISTEMA, 'ficha-personagem', 'themed', 'theme-dark'],
    position: { width: 1060, height: 900 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      atualizarWiki: FichaPersonagem.#atualizarWiki,
      rolarAtributo: FichaPersonagem.#rolarAtributo,
      rolarPericia: FichaPersonagem.#rolarPericia,
      rolarRole: FichaPersonagem.#rolarRole,
      rolarFacedown: FichaPersonagem.#rolarFacedown,
      rolarReputacao: FichaPersonagem.#rolarReputacao,
      rolarIniciativa: FichaPersonagem.#rolarIniciativa,
      protegerSe: FichaPersonagem.#protegerSe,
      levantar: FichaPersonagem.#levantar,
      correr: FichaPersonagem.#correr,
      estabilizar: FichaPersonagem.#estabilizar, descansar: FichaPersonagem.#descansar, porEmEstase: FichaPersonagem.#porEmEstase, sairDaEstase: FichaPersonagem.#sairDaEstase,
      agarrar: FichaPersonagem.#agarrar, tomar: FichaPersonagem.#tomar, movimento: FichaPersonagem.#movimento,
      soltar: FichaPersonagem.#soltar,
      usarEscudoHumano: FichaPersonagem.#usarEscudoHumano,
      estrangular: FichaPersonagem.#estrangular,
      derrubar: FichaPersonagem.#derrubar,
      escapar: FichaPersonagem.#escapar,
      jackIn: FichaPersonagem.#jackIn,
      conexaoDireta: FichaPersonagem.#conexaoDireta,
      arrancarCabo: FichaPersonagem.#arrancarCabo,
      jackOut: FichaPersonagem.#jackOut,
      breach: FichaPersonagem.#breach,
      quickhack: FichaPersonagem.#quickhack,
      expulsar: FichaPersonagem.#expulsar,
      conectarNaNet: FichaPersonagem.#conectarNaNet,
      abrirNet: FichaPersonagem.#abrirNet,
      desconectarDaNet: FichaPersonagem.#desconectarDaNet,
      rolarInterface: FichaPersonagem.#rolarInterface,
      rolarDanoDoZap: FichaPersonagem.#rolarDanoDoZap,
      ativarPrograma: FichaPersonagem.#ativarPrograma,
      atacarComPrograma: FichaPersonagem.#atacarComPrograma,
      rolarDanoDePrograma: FichaPersonagem.#rolarDanoDePrograma,
      perderRez: FichaPersonagem.#perderRez,
      restaurarRez: FichaPersonagem.#restaurarRez,
      alternarPericias: FichaPersonagem.#alternarPericias,
      novaPericia: FichaPersonagem.#novaPericia,
      tirarPericia: FichaPersonagem.#tirarPericia,
      favoritarPericia: FichaPersonagem.#favoritarPericia,
      favoritarItem: FichaPersonagem.#favoritarItem,
      terapia: FichaPersonagem.#terapia,
      contaDoHospital: FichaPersonagem.#contaDoHospital,
      atacar: FichaPersonagem.#atacar,
      mirar: FichaPersonagem.#mirar,
      deathSave: FichaPersonagem.#deathSave,
      zerarDeathSave: FichaPersonagem.#zerarDeathSave,
      subirDeathSave: FichaPersonagem.#subirDeathSave,
      recolherLista: FichaPersonagem.#recolherLista,
      criarEfeito: FichaPersonagem.#criarEfeito,
      editarEfeito: FichaPersonagem.#editarEfeito,
      alternarEfeito: FichaPersonagem.#alternarEfeito,
      apagarEfeito: FichaPersonagem.#apagarEfeito,
      rolarDano: FichaPersonagem.#rolarDano,
      recarregar: FichaPersonagem.#recarregar,
      trocarMunicao: FichaPersonagem.#trocarMunicao,
      descarregar: FichaPersonagem.#descarregar,
      alternarArma: FichaPersonagem.#alternarArma,
      usarVeiculo: FichaPersonagem.#usarVeiculo,
      porVeiculoNaCena: FichaPersonagem.#porVeiculoNaCena,
      dirigirVeiculo: FichaPersonagem.#dirigirVeiculo,
      manobra: FichaPersonagem.#manobra,
      prepararArmaVeicular: FichaPersonagem.#prepararArmaVeicular,
      prepararSorte: FichaPersonagem.#prepararSorte,
      abrirExtrato: FichaPersonagem.#abrirExtrato,
      avancarComIp: FichaPersonagem.#avancarComIp,
      pagarMes: FichaPersonagem.#pagarMes,
      recarregarSorte: FichaPersonagem.#recarregarSorte,
      alternarCoronha: FichaPersonagem.#alternarCoronha,
      alternarCarga: FichaPersonagem.#alternarCarga,
      tirarSegundaRole: FichaPersonagem.#tirarSegundaRole,
      manejarFerrolho: FichaPersonagem.#manejarFerrolho,
      equipar: FichaPersonagem.#equipar,
      mudarUso: FichaPersonagem.#mudarUso,
      portaDoDeck: FichaPersonagem.#portaDoDeck,
      mudarQuantidade: FichaPersonagem.#mudarQuantidade,
      dividirPilha: FichaPersonagem.#dividirPilha,
      entregarItem: FichaPersonagem.#entregarItem,
      pagarA: FichaPersonagem.#pagarA,
      proporTroca: FichaPersonagem.#proporTroca,
      arrumarInventario: FichaPersonagem.#arrumarInventario,
      desfazerInventario: FichaPersonagem.#desfazerInventario,
      ablarArmadura: FichaPersonagem.#ablarArmadura,
      escolherArmaduraMonitorada: FichaPersonagem.#escolherArmaduraMonitorada,
      mostrarSPNoToken: FichaPersonagem.#mostrarSPNoToken,
      consertarArmadura: FichaPersonagem.#consertarArmadura,
      usarItem: FichaPersonagem.#usarItem,
      abrirKits: FichaPersonagem.#abrirKits,
      usarDroga: FichaPersonagem.#usarDroga,
      acabouDroga: FichaPersonagem.#acabouDroga,
      instalar: FichaPersonagem.#instalar,
      instalarOpcao: FichaPersonagem.#instalarOpcao,
      editarItem: FichaPersonagem.#editarItem,
      instalarEmArma: FichaPersonagem.#instalarEmArma, abrirBancada: FichaPersonagem.#abrirBancada,
      criarItem: FichaPersonagem.#criarItem,
      apagarItem: FichaPersonagem.#apagarItem,
      rolarLesao: FichaPersonagem.#rolarLesao,
      corrigirLesao: FichaPersonagem.#corrigirLesao,
      tratarLesao: FichaPersonagem.#tratarLesao,
      voltouLesao: FichaPersonagem.#voltouLesao
    }
  };

  static PARTS = {
    topo: parte('topo'),
    tabs: { template: 'templates/generic/tab-navigation.hbs' },
    pericias: { ...aba('pericias'), templates: [bloco('geral'), bloco('lesoes'), bloco('recolher')] },
    combate: { ...aba('combate'), templates: [bloco('armas'), bloco('agarrao'), bloco('artes-marciais'), bloco('armadura'), bloco('lesoes')] },
    equipamento: { ...aba('equipamento'), templates: [bloco('recolher')] },
    inventario: aba('inventario'),
    cyberware: aba('cyberware'),
    role: aba('role'),
    net: aba('net'),
    vida: aba('vida'),
    efeitos: aba('efeitos'),
    rodape: parte('rodape')
  };

  static TABS = {
    primary: {
      tabs: [
        { id: 'pericias', label: 'Perícias', icon: 'fa-solid fa-list-check' }, { id: 'combate', label: 'Combate', icon: 'fa-solid fa-crosshairs' },
        { id: 'equipamento', label: 'Equipamento', icon: 'fa-solid fa-briefcase' }, { id: 'inventario', label: 'Inventário', icon: 'fa-solid fa-table-cells' },
        { id: 'cyberware', label: 'Cyberware', icon: 'fa-solid fa-microchip' },
        { id: 'role', label: 'Role', icon: 'fa-solid fa-id-badge' }, { id: 'net', label: 'NET', icon: 'fa-solid fa-network-wired' },
        { id: 'vida', label: 'Vida', icon: 'fa-solid fa-book-open' }, { id: 'efeitos', label: 'Efeitos', icon: 'fa-solid fa-bolt' }
      ],
      initial: 'pericias'
    }
  };

  // Todas as perícias ou só as que têm nível (o painel geral). Sem escolha, todas quando nenhuma tem nível.
  #todasAsPericias = null;
  // A busca de perícias e itens do cabeçalho (o C32; o filter-contents do CORE, cpr-actor-sheet.js:1660-1683): o texto
  // fica nesta janela, e não no ator, e vale de novo a cada desenho (o ApplicationV2 redesenha a cada mudança do ator).
  #busca = '';

  // A aba Inventário (o C109): o item escolhido pelo toque fica entre um desenho e outro; o que desliga os gestos da janela.
  #escolhidoNaGrade = '';
  #desligarGrade = null;
  // O Desfazer da aba Inventário (o C138): o último movimento ou ARRUMAR, por PRAZO_DO_DESFAZER ms.
  static PRAZO_DO_DESFAZER = 10000;
  #desfazer = null;
  #prazoDoDesfazer = null;

  async _onRender(contexto, opcoes) {
    await super._onRender(contexto, opcoes);
    prepararAcessibilidade(this.element);
    this.#montarGrade();
    const campo = this.element.querySelector('input.busca-da-ficha');
    if (campo) {
      campo.value = this.#busca;
      // Com texto, o painel geral mostra todas as perícias (as do CORE ficam todas à vista): o começo e o fim da busca
      // redesenham; o resto só esconde e mostra as linhas.
      campo.addEventListener('input', () => {
        const mudouAsPericias = Boolean(this.#busca.trim()) !== Boolean(campo.value.trim());
        this.#busca = campo.value;
        if (mudouAsPericias) this.render(); else this.#filtrar();
      });
      // O texto não é campo do ator: nem a mudança nem o Enter enviam o formulário.
      campo.addEventListener('change', evento => evento.stopPropagation());
      campo.addEventListener('keydown', evento => { if (evento.key === 'Enter') evento.preventDefault(); });
      if (campo === document.activeElement) campo.setSelectionRange(campo.value.length, campo.value.length);
    }
    this.#filtrar();
  }

  // A grade da aba Inventário (scripts/compartilhado/grade-ui.mjs), desenhada de novo a cada desenho da ficha. Soltar vai ao
  // moverNaGrade, que confere de novo e diz o motivo da recusa; a sombra só avisa antes.
  #montarGrade() {
    this.#desligarGrade?.();
    this.#desligarGrade = null;
    const raiz = this.element?.querySelector('.tab.inventario .grade-montagem');
    if (!raiz) return;
    const ator = this.actor;
    const itens = ator.items.map(item => ({ ...itemNaRegra(item), uuid: item.uuid, img: imagemDoItem({ ...itemNaRegra(item), img: item.img }, PASTA_DAS_IMAGENS), qtd: item.system.quantidade ?? 1, detalhe: detalheDoItem(item), compat: compatDoItem(item) }));
    const lugares = lugaresDe(ator);
    // O quadro de prontidão (o C133), a faixa no alto da aba.
    const prontidao = this.element.querySelector('.tab.inventario .grade-prontidao-painel');
    if (prontidao) prontidao.innerHTML = htmlDaProntidao(prontidaoDoInventario(itens, lugares), { recarregar: this.isEditable });
    ligarProntidao(prontidao, raiz);
    const body = bodyDoAtor(ator);
    const documento = item => ator.items.get(item?.id);
    this.#desligarGrade = ligarGrade(raiz, {
      lugares, itens, body, editavel: this.isEditable, selecionado: this.#escolhidoNaGrade,
      // O painel do item escolhido (o C130), a folha presa no pé da aba.
      painel: this.element.querySelector('.tab.inventario .grade-painel'),
      conferir: (item, destino) => conferirLugar(lugares, estadoDe(itens, item.id), item, destino, { body }),
      aoMover: async (item, destino) => {
        const doc = documento(item);
        if (!doc) return null;
        const antes = doc.getFlag(SISTEMA, 'grade');
        const feito = await moverNaGrade(doc, destino);
        if (feito?.ok && antes?.lugar) this.#oferecerDesfazer(`${doc.name} para ${lugares.find(lugar => lugar.id === destino.lugar)?.nome ?? destino.lugar}`, { [doc.id]: antes }, { movimento: true });
        return feito;
      },
      aoDividir: item => perguntarDivisao(documento(item)),
      // Soltar uma pilha em outra igual junta as duas (o C136; a wiki já juntava): a mesma conferência do juntarNaGrade.
      podeJuntar: (item, alvo) => Boolean(documento(alvo)) && podeJuntar(item, { ...alvo, upgrades: upgradesDaPilha(documento(alvo)) }),
      aoJuntar: (item, alvo) => (documento(item) && documento(alvo) ? juntarNaGrade(documento(item), documento(alvo)) : null),
      aoAbrir: item => documento(item)?.sheet.render(true),
      aoFechar: id => fecharArma(ator.items.get(id)),
      // A ação principal (o C147): Usar a droga e o item de uso, Recarregar a arma da mão e Empunhar trocando; o resto é a
      // da grade.
      principal: item => this.#principalDoItem(documento(item), item, itens, lugares, body),
      aoPrincipal: item => this.#fazerPrincipal(documento(item), item, itens, lugares, body),
      aoSelecionar: id => { this.#escolhidoNaGrade = id; },
      // O menu de contexto (o C158): as ações da ficha, por cima das da grade.
      menu: {
        chave: ator.uuid, aoAbrir: aoAbrirOMenu,
        doItem: item => acoesDoPersonagem(documento(item), { editavel: this.isEditable, ficha: {
          principal: () => this.#principalDoItem(documento(item), item, itens, lugares, body), fazerPrincipal: () => this.#fazerPrincipal(documento(item), item, itens, lugares, body),
          bancada: () => FichaPersonagem.#abrirABancada(documento(item)), apagar: () => this.apagarItem(documento(item), { perguntar: true })
        } }),
        doLugar: lugar => acoesDoLugar(ator, lugar, { editavel: this.isEditable, podeCriar: podeCriarItemNaFicha(ator), ficha: {
          arrumar: () => FichaPersonagem.#arrumarInventario.call(this), kits: () => FichaPersonagem.#abrirKits.call(this),
          criar: async tipo => (await criarItemNaFicha(ator, tipo))?.sheet.render(true)
        } })
      },
      // O item de outra grade aberta (o saque, outro personagem) solto nesta (o C109, parte 2).
      receber: this.isEditable ? (item, destino) => receberNaGrade(ator, fromUuidSync(item.uuid), destino) : null
    });
    this.#desenharDesfazer();
  }

  #principalDoItem(doc, item, itens, lugares, body) {
    if (!doc) return null;
    const comEle = estaComOPersonagem(doc);
    if (doc.type === 'droga' && comEle) return { texto: 'Usar', motivo: doc.system.quantidade < 1 ? `${doc.name}: sem doses.` : '' };
    if (doc.usavelAMao && !doc.inoperante && (comEle || doc.emUso)) return { texto: doc.emUso ? 'Desligar' : 'Usar' };
    if (doc.type !== 'arma') return null;
    if (['corpo:maoPrincipal', 'corpo:maoSecundaria'].includes(item.grade?.lugar)) {
      return Number(doc.system.pente?.value) < Number(doc.system.pente?.max) && this.actor.items.some(outro => doc.municaoAMao(outro)) ? { texto: 'Recarregar' } : null;
    }
    const plano = planoDeEmpunhar(item, itens, lugares, { body });
    return plano.motivo ? (/ não vai na mão\.$/.test(plano.motivo) ? null : { texto: 'Empunhar', motivo: plano.motivo }) : { texto: plano.sai.length ? `Trocar com ${plano.sai.join(' e ')}` : 'Empunhar' };
  }
  async #fazerPrincipal(doc, item, itens, lugares, body) {
    if (!doc || !this.isEditable) return null;
    if (doc.type === 'droga') return usarDroga(doc);
    if (doc.usavelAMao) return doc.usar();
    if (['corpo:maoPrincipal', 'corpo:maoSecundaria'].includes(item.grade?.lugar)) return doc.recarregar();
    const plano = planoDeEmpunhar(item, itens, lugares, { body });
    if (plano.motivo) return null;
    const feito = await moverVarios(this.actor, plano.grades);
    if (feito.ok) this.#oferecerDesfazer(`${doc.name} na mão`, feito.antes, { movimento: true });
    return feito;
  }

  // Os kits de missão (o C149): a janela; o kit aplicado tem o Desfazer.
  static #abrirKits() {
    return this.isEditable ? abrirKits(this.actor, { aoAplicar: (nome, { antes }) => this.#oferecerDesfazer(`o kit ${nome}`, antes, { movimento: true }) }) : null;
  }

  // O botão aparece ao lado do ARRUMAR, com o que ele desfaz, e some no prazo (ou quando outro movimento o troca).
  #oferecerDesfazer(rotulo, antes, { movimento = false } = {}) {
    const revs = Object.fromEntries(Object.keys(antes).map(id => [id, Number(this.actor.items.get(id)?.getFlag(SISTEMA, 'grade')?.rev) || 0]));
    clearTimeout(this.#prazoDoDesfazer);
    this.#desfazer = { rotulo, antes, revs, movimento };
    this.#prazoDoDesfazer = setTimeout(() => { this.#desfazer = null; this.#desenharDesfazer(); }, FichaPersonagem.PRAZO_DO_DESFAZER);
    this.#desenharDesfazer();
  }

  #desenharDesfazer() {
    const lugar = this.element?.querySelector('.tab.inventario .grade-desfazer');
    if (!lugar) return;
    const d = this.#desfazer;
    lugar.innerHTML = d ? `<button type="button" class="acao" data-action="desfazerInventario" data-tooltip="Desfazer: ${foundry.utils.escapeHTML(d.rotulo)}" aria-label="Desfazer: ${foundry.utils.escapeHTML(d.rotulo)}">↶ DESFAZER</button>` : '';
  }

  _onClose(opcoes) {
    super._onClose(opcoes);
    this.#desligarGrade?.();
    this.#desligarGrade = null;
  }

  // A janela que sai para a do sistema (ou volta) muda de documento: os gestos da grade são ligados de novo na janela nova.
  _onDetach(de, para) { super._onDetach(de, para); this.#montarGrade(); }
  _onAttach(de, para) { super._onAttach(de, para); this.#montarGrade(); }

  // Esconde as linhas que não passam na busca (regras-inventario.passaNaBusca), pelo nome: as perícias e os itens das
  // listas e da tabela de armas, em todas as abas; o grupo de perícias sem nenhuma à vista some junto. Os painéis de
  // resumo (os favoritos, o painel geral, as lesões) ficam inteiros.
  #filtrar() {
    const raiz = this.element;
    if (!raiz) return;
    for (const linha of raiz.querySelectorAll('.lista-pericias li.pericia, ol.itens li[data-item-id], table.lista tr[data-item-id]')) {
      const nome = (linha.querySelector('[data-action="editarItem"]') ?? linha.querySelector('.nome'))?.textContent ?? '';
      linha.hidden = !passaNaBusca(nome, this.#busca);
    }
    // Na grade (o C143), o item não some: o achado acende, e os outros apagam. Sem texto, nada a marcar: o começo e o fim
    // da busca redesenham a ficha, e a grade nova vem sem marca.
    if (this.#busca.trim()) {
      for (const el of raiz.querySelectorAll('.tab.inventario .grade-item[data-item-id]')) {
        el.setAttribute('data-busca', passaNaBusca(this.actor.items.get(el.dataset.itemId)?.name ?? '', this.#busca) ? 'sim' : 'nao');
      }
    }
    for (const lista of raiz.querySelectorAll('.lista-pericias')) {
      let grupo = null, algum = false;
      for (const li of [...lista.children, null]) {
        if (li && !li.classList.contains('grupo-pericias')) { if (li.classList.contains('pericia')) algum ||= !li.hidden; continue; }
        if (grupo) grupo.hidden = !algum;
        grupo = li;
        algum = false;
      }
    }
  }

  async _prepareContext(options) {
    const contexto = await super._prepareContext(options);
    const ator = this.actor;
    const s = ator.system;
    const fonte = ator._source.system;
    const itens = tipo => ator.items.filter(item => item.type === tipo).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'pt-BR'));
    // Armas de 2077: os botões dos modos, os avisos e a dica do ataque (o +1 da arma Smart; combate.mjs).
    const favorito = item => Boolean(item.getFlag(SISTEMA, FLAG_FAVORITO));
    const linhaArma = arma => {
      const de2077 = acoesDe2077(arma);
      const { partes } = arma.partesDoAtaque(null);
      return { id: arma.id, nome: arma.nomeDeExibicao, img: arma.img, sistema: arma.system, dano: arma.danoDaArma, ataque: partes.reduce((soma, p) => soma + p.valor, 0), municao: arma.municaoCarregada?.name ?? '', qualidade: QUALIDADES[arma.system.qualidade] ?? '', acessorios: arma.instalados.map(item => item.name).join(', '), favorito: favorito(arma),
        podeArremessar: podeArremessar(arma),
        classe2077: CLASSES_2077[arma.perfil2077?.classe] ?? '', modos2077: de2077.modos, alternar2077: de2077.alternar, avisos2077: de2077.avisos,
        dicaAtaque: de2077.dicaAtaque, balasAutofogo: de2077.balasAutofogo, soAutofogo: Boolean(arma.getFlag(SISTEMA, 'armaVeicular')?.soAutofogo),
        // A arma do cyberware instalado (o C11) está sempre pronta, sem ocupar as mãos; a do acessório, com a arma onde ele
        // está equipada.
        // A que ocupa a mão (o C150): Abrir e Fechar, e em que braço está.
        ...estadoDaMao(arma),
        doCyberware: ehArmaDoCyberware(arma), doAcessorio: armaDoAcessorio(arma)?.name ?? '', daCombinacao: armaDaCombinacao(arma)?.name ?? '', pronta: arma.system.equipada || armaMontadaPronta(arma),
        resumo: [arma.danoDaArma, `CDT ${arma.system.cdt}`, arma.system.pente.max ? `${arma.system.pente.value}/${arma.system.pente.max}` : ''].filter(Boolean).join(' // ') };
    };
    // A arma montada fica com o veículo, sem ocupar a lista das armas de mãos. A montagem órfã continua editável. A do
    // cyberware e a do acessório ficam na aba Combate, com as de mão, e fora do inventário (elas saem com o item).
    const todasAsArmas = itens('arma');
    const armas = todasAsArmas.filter(arma => !arma.system.instaladoEm).map(linhaArma);
    const armasDeCombate = [...armas, ...todasAsArmas.filter(ehArmaMontadaEmItem).map(linhaArma)];
    const armasSemVeiculo = todasAsArmas.filter(arma => arma.system.instaladoEm && !ehArmaMontadaEmItem(arma) && arma.instaladoNo?.type !== 'veiculo').map(linhaArma);

    // Perícias: as comuns sempre (nível 0 também) e as de família que o personagem tem. No painel geral, só as que têm
    // nível (das mais altas para as mais baixas) ou todas, no grupo de cada uma.
    const favoritas = new Set(ator.getFlag(SISTEMA, FLAG_FAVORITAS) ?? []);
    const linhaPericia = id => {
      const p = s.pericia(id);
      const total = s.atributos[p.atributo].valor + p.nivel + p.bonus + (p.role?.valor ?? 0) + s.penalidade;
      return { ...p, familia: Boolean(s.pericias[id]?.familia) || p.propria, sigla: SIGLA[p.atributo], total, favorita: favoritas.has(id),
        dica: `${SIGLA[p.atributo]} + ${p.nome} + 1d10${p.bonus ? ` (bônus +${p.bonus})` : ''}${p.role ? ` (${p.role.rotulo} +${p.role.valor})` : ''}`,
        dicaTotal: `Atributo + nível${p.bonus ? ' + bônus' : ''}${p.role ? ` + ${p.role.rotulo}` : ''}${s.penalidade ? ` ${s.penalidade} do ferimento` : ''}, sem o dado` };
    };
    // As de família e as próprias (com o STAT delas, como no CORE).
    const todas = [...PERICIAS.map(p => linhaPericia(p.id)), ...Object.entries(s.pericias).filter(([, propria]) => propria.familia || propria.atributo).map(([id]) => linhaPericia(id))];
    const comNivel = todas.filter(p => p.nivel > 0).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
    comNivel.slice(0, EM_DESTAQUE).forEach(p => { p.alta = true; });
    const mostrarTodas = Boolean(this.#busca.trim()) || (this.#todasAsPericias ?? comNivel.length === 0);
    // Tirar uma perícia de família só na lista completa, onde a lista se edita.
    if (mostrarTodas) for (const p of todas) p.tirar = p.familia;
    const grupoDe = p => PERICIAS.find(base => base.id === p.id)?.grupo ?? FAMILIAS[s.pericias[p.id]?.familia]?.grupo ?? (p.propria ? 'Próprias' : 'Educação');
    const grupos = Map.groupBy(todas, grupoDe);
    // As listas que este usuário recolheu nesta ficha (o C34; regras-inventario.marcarRecolhidas): os grupos de perícias
    // da lista completa e as listas da aba Equipamento.
    const recolhidas = game.user.getFlag(SISTEMA, FLAG_RECOLHIDAS)?.[ator.id] ?? [];
    const linhasDePericia = mostrarTodas
      ? marcarRecolhidas([...grupos.entries()].sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))
        .flatMap(([grupo, lista]) => [{ grupo }, ...lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))]), recolhidas)
      : listaCurta(comNivel, todas);

    // Inventário: um detalhe de cada tipo e o uso (o botão passa por equipado, carregando e guardado).
    // A quantidade fica no controle com − e + (as maquetes do usuário), e não mais no detalhe; na droga, as doses.
    const linhaDoInventario = (item, ...detalhes) => ({
      divisivel: Boolean(divisaoDaPilha(item.type, item.system.quantidade, 1)),
      quantidade: 'quantidade' in item.system ? item.system.quantidade : null, unidade: item.type === 'droga' ? 'Doses' : 'Quantidade',
      id: item.id, nome: item.name, img: item.img, detalhe: detalhes.filter(Boolean).join(' · '), equipado: item.system.uso === 'equipado', guardado: item.system.uso === 'guardado', favorito: favorito(item),
      usoNome: USOS[item.system.uso] ?? item.system.uso,
      // A droga (drogas.mjs): sob o efeito agora e viciada.
      ehDroga: item.type === 'droga', sobEfeito: Boolean(item.getFlag(SISTEMA, 'sobEfeito')), viciado: Boolean(item.getFlag(SISTEMA, 'viciado')), usavel: item.usavelAMao, emUso: item.emUso
    });
    const sp = (armadura, local) => (armadura.system.sp[local].max ? `${local === 'cabeca' ? 'cabeça' : 'corpo'} ${armadura.system.sp[local].value}/${armadura.system.sp[local].max}` : '');
    const armaduras = itens('armadura').map(armadura => ({
      id: armadura.id, nome: armadura.name, img: armadura.img, equipada: armadura.system.equipada, favorito: favorito(armadura),
      consertavel: !armadura.system.escudo && ['cabeca', 'corpo'].some(local => armadura.system.sp[local].max > 0),
      detalhe: [sp(armadura, 'cabeca'), sp(armadura, 'corpo'), armadura.system.escudo ? `escudo ${armadura.system.pvEscudo.value}/${armadura.system.pvEscudo.max} PV` : '',
        armadura.system.penalidade ? `penalidade ${armadura.system.penalidade}` : ''].filter(Boolean).join(' · ')
    }));
    // O cyberware em árvore, como a maquete "Cyberware Tab": cada fundação com as opções dela logo abaixo (└) e os slots
    // usados; o resto na ordem de sempre. A opção instalada sem a fundação que ela pede fica marcada.
    const doCyber = itens('cyberware');
    const naFundacao = item => item.instaladoNo?.type === 'cyberware' && item.instaladoNo.system.fundacional;
    const arvore = doCyber.filter(item => !naFundacao(item)).flatMap(item => [{ item, opcao: false }, ...item.instalados.map(outro => ({ item: outro, opcao: true }))]);
    const cyberwares = arvore.map(({ item, opcao }) => ({
      id: item.id, nome: item.name, img: item.img, sistema: item.system, tipo: TIPOS_CYBERWARE[item.system.tipo] ?? item.system.tipo, efeitos: item.effects.map(e => e.name).join(', '),
      opcao, slots: item.system.fundacional ? `${item.slotsUsados} / ${item.system.slots}` : '', semFundacao: item.semFundacao, lado: nomeDoLado(item.ladoDoCyberware),
      membroNatural: item.noMembroNatural ? (item.system.tipo === 'cyberLeg' ? 'perna natural' : 'braço natural') : ''
    }));
    // As lesões, com o paliativo e o tratamento (as DVs de cada perícia).
    const dvs = pares => pares.filter(([, dv]) => dv).map(([pericia, dv]) => `${pericia} DV${dv}`).join(' ou ');
    const lesoes = itens('lesao').map(item => {
      const { paliativo, tratamento } = item.system;
      const p = dvs([['Primeiros Socorros', paliativo.primeirosSocorros], ['Paramédico', paliativo.paramedico]]);
      const t = dvs([['Paramédico', tratamento.paramedico], ['Cirurgia', tratamento.cirurgia]]);
      return { id: item.id, nome: item.name, img: item.img, sistema: item.system, tratar: [p && `PALIATIVO: ${p}`, t && `TRATAMENTO: ${t}`].filter(Boolean).join(' // '),
        // A correção rápida e o tratamento (tratamento.mjs): o que a lesão permite e se ela está corrigida até o fim do dia.
        temCorrecao: opcoesDaLesao(item.system, 'correcao').length > 0, temTratamento: opcoesDaLesao(item.system, 'tratamento').length > 0, corrigida: Boolean(item.getFlag(SISTEMA, 'corrigida')),
        resumo: item.system.descricao.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().split(' Paliativo:')[0] };
    });

    // Os favoritos da aba Combate (macros.mjs): as perícias com a estrela, com o total, e os itens com a estrela, com o botão
    // de cada um (a arma ataca; a droga e o equipamento ligado à mão, "Usar").
    const favoritos = {
      pericias: todas.filter(p => p.favorita).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
      itens: ator.items.filter(favorito).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map(item => ({
        id: item.id, nome: item.name, img: item.img, arma: item.type === 'arma', droga: item.type === 'droga', usavel: item.usavelAMao, emUso: item.emUso
      }))
    };

    // A aba Efeitos (o C34; o prepareActiveEffectCategories do CORE, cpr-actor-sheet.js:213-306): os efeitos do personagem
    // e os dos itens dele (allApplicableEffects), com a origem (o personagem, ou o item e o uso que liga o efeito dele), o
    // estado de agora (regras-efeitos.estadoDoEfeito) e os botões de cada um, nos três grupos do CORE.
    const linhasDeEfeito = [...ator.allApplicableEffects()].map(efeito => {
      const item = efeito.parent instanceof Item ? efeito.parent : null;
      const dados = efeito.system ?? {};
      const uso = item ? usoQueLiga(item) : '';
      const estado = estadoDoEfeito({
        desligado: efeito.disabled, foraDeUso: Boolean(dados.foraDeUso), inoperante: Boolean(item?.inoperante), uso, situacional: Boolean(dados.situacional?.sim),
        ligadoPorPadrao: Boolean(dados.situacional?.ligadoPorPadrao), vencido: Boolean(efeito.duration?.expired), suprimido: efeito.isSuppressed
      });
      return { uuid: efeito.uuid, nome: efeito.name, img: efeito.img, mudancas: resumoDasMudancas(dados.changes ?? []), desligado: efeito.disabled,
        origem: item?.name ?? ator.name, tipo: item ? game.i18n.localize(CONFIG.Item.typeLabels[item.type] ?? item.type) : '', uso, ...estado, ...controlesDoEfeito({ proprio: !item, item }) };
    });
    const efeitos = [
      { grupo: 'valendo', titulo: 'VALENDO', sub: 'SOMAM AGORA', vazio: 'Nenhum efeito valendo agora.' },
      { grupo: 'situacional', titulo: 'SITUACIONAIS', sub: 'NA JANELA DE ROLAGEM', vazio: 'Nenhum efeito situacional.' },
      { grupo: 'parado', titulo: 'SEM EFEITO AGORA', sub: 'DESLIGADOS, FORA DE USO OU SUPRIMIDOS', vazio: 'Nenhum efeito parado.' }
    ].map(grupo => ({ ...grupo, linhas: linhasDeEfeito.filter(linha => linha.grupo === grupo.grupo) }));

    // Iniciativa e esquiva (a esquiva média, sem o dado).
    const esquiva = ator.partesDaPericia('evasion').partes.reduce((soma, p) => soma + p.valor, 0);
    // O Facedown sem o dado (COOL, Reputação e as penalidades), com a conta na dica.
    const partesDoFacedown = ator.partesDoFacedown({ situacionais: [] });
    const facedown = { valor: partesDoFacedown.reduce((soma, p) => soma + p.valor, 0), dica: `${partesDoFacedown.map(p => `${p.rotulo} ${p.valor}`).join(' + ')} + 1d10: teste enfrentado` };
    const bonusDeIniciativa = s.iniciativa - s.atributos.ref.valor;

    // As Roles (a principal e a segunda, a regra da mesa "Duas Roles na criação"): a do RED da wiki e as especialidades
    // (Solo, Tech, Medtech) com os pontos; o efeito de cada uma do Solo.
    const efeitoDoSolo = {
      'Initiative Reaction': s.consciencia.iniciativa && `+${s.consciencia.iniciativa} na Iniciativa`,
      'Precision Attack': s.consciencia.ataque && `+${s.consciencia.ataque} no ataque`,
      'Spot Weakness': s.consciencia.pontoFraco && `+${s.consciencia.pontoFraco} no dano`,
      'Threat Detection': s.consciencia.percepcao && `+${s.consciencia.percepcao} em Percepção`,
      'Damage Deflection': s.consciencia.deflexao && `−${s.consciencia.deflexao} no dano sofrido`,
      'Fumble Recovery': s.consciencia.semFalhaCritica && 'sem falha crítica'
    };
    const rolesDaFicha = ['role', ...(s.roleSecundaria.nome ? ['roleSecundaria'] : [])].map(chave => this.#contextoDaRole(chave, efeitoDoSolo));

    // NET: os cyberdecks (com o que está instalado) e os programas; a Interface é o Rank do Netrunner.
    // O deck equipado e os slots dele (as maquetes do usuário: as caixas dos slots no painel da Interface).
    const deckEquipado = itens('cyberdeck').find(deck => deck.system.uso === 'equipado');
    // Com a Neuroport Cyberdeck Port, o deck equipado se encaixa nela (o botão "Na porta").
    const temPorta = temPortaDoDeck(ator);
    const decks = itens('cyberdeck').map(deck => ({
      ...linhaDoInventario(deck, deck.system.ram ? `RAM ${deck.system.ram}` : '', `${deck.slotsUsados}/${deck.system.slots} slots`, deck.instalados.map(item => item.name).join(', ')),
      porta: temPorta && deck.system.uso === 'equipado', naPorta: Boolean(deck.getFlag(SISTEMA, 'naPorta'))
    }));
    // A Interface: as rolagens (com o valor sem o dado) pelo cyberdeck equipado, como o CORE, e as Ações NET pelo Rank.
    const net = {
      rank: s.rankDeInterface, acoes: s.acoesDeNet, deck: deckEquipado?.name ?? '', naPorta: netrunnerDo(ator).naPorta,
      slots: deckEquipado ? { usados: deckEquipado.slotsUsados, total: deckEquipado.system.slots } : null,
      habilidades: HABILIDADES_DE_INTERFACE.map(h => ({ ...h, valor: ator.partesDaInterface(h.id, { situacionais: [] }).reduce((soma, p) => soma + p.valor, 0) }))
    };
    // O Neuroport (neuroport.mjs): as ligações do netrunner, o alcance do Jack In pelo deck e quem está no Neuroport deste
    // ator (o jogador vê só quem ele percebeu; o mestre, todos).
    const { ligacoes, invasores } = neuroportDe(ator);
    // Os Passwalls de cada ligação: os do Self-ICE do alvo, os passados e a DV (o Breach passa um por vez).
    // E os andares do Neuroport do alvo (o Black ICE do deck dele, os Passwalls e o Holophone).
    const comPasswalls = ligacoes.map(ligacao => {
      const alvo = fromUuidSync(ligacao.alvo)?.actor;
      const { quantos, dv } = passwallsDoAlvo(selfIcesDe(alvo));
      const passados = passwallsPassados(ligacao, quantos);
      return { ...ligacao, quantos, dv, passados, faltam: quantos - passados, andares: alvo ? andaresDe(alvo).join(' · ') : '' };
    });
    // Em combate, as Ações NET da rodada fora da arquitetura (o Jack In, o Breach e o quickhack).
    const neuroport = {
      ligacoes: comPasswalls, invasores: game.user.isGM ? invasores : invasores.filter(item => item.percebido),
      alcance: alcanceDoJackIn(netrunnerDo(ator)), acoes: s.rankDeInterface ? acoesNetDe(ator) : null
    };
    // A conexão na NET (os botões da aba, as maquetes do usuário): o token do ator nesta cena que está num ponto de acesso,
    // com o nome do ponto.
    const conectado = ator.getActiveTokens(false, true).map(token => ({ token, conexao: token.getFlag(SISTEMA, FLAG_CONEXAO) })).find(c => c.conexao);
    net.conexao = conectado ? {
      tile: conectado.conexao.tile, token: conectado.token.id, ponto: fromUuidSync(conectado.conexao.tile)?.getFlag(SISTEMA, FLAG_PONTO)?.nome || 'Ponto de acesso',
      // A arquitetura ao vivo: os andares como o netrunner os conhece (o motor da NET).
      andares: (tile => (tile ? game.system.api.netrun?.andaresConhecidos(tile) ?? [] : []))(fromUuidSync(conectado.conexao.tile))
    } : null;
    // Estabilizar e descansar (o C36; estabilizar.mjs), junto do ferimento.
    contexto.cura = contextoDaCura(ator, this.isEditable);
    // O Cryopump e o Cryotank (o C41; cryo.mjs), junto do ferimento.
    contexto.estase = contextoDaEstase(ator, this.isEditable);

    return Object.assign(contexto, {
      podeAtualizarWiki: game.user.isGM && Boolean(ator.getFlag(SISTEMA, 'wiki')) && !ator.isToken,
      ator, sistema: s, fonte, editavel: this.isEditable, podeCriarItem: this.isEditable && podeCriarItemNaFicha(ator), podeEntregar: this.isEditable && ator.type === 'personagem' && !ator.isToken,contaDoHospital: game.user.isGM && this.isEditable, versao: game.system.version, daWiki: Boolean(ator.getFlag(SISTEMA, 'wiki')), sortePreparada: ator.sortePreparada,
      // A Sorte usada na sessão (as maquetes do usuário, "Luck used"): o máximo menos a que resta.
      sorteUsada: Math.max(0, s.sorte.max - s.sorte.value),
      roles: ROLES,
      // Eurodólares, IP e Reputação: o botão do cabeçalho abre o extrato (como o ledger do CORE).
      extratos: [['dinheiro', 'EURODÓLARES'], ['pontosDeMelhoria', 'IP'], ['reputacao', 'REPUTAÇÃO']].map(([campo, sigla]) => ({
        campo, sigla, valor: s[campo], dica: `${EXTRATOS[campo].rotulo}: somar, subtrair ou definir, com o motivo; e o histórico`
      })),
      extratoRecente: s.extratos.dinheiro.slice(-5).reverse().map(linha => ({
        mudanca: linha.acao === 'definir' ? `= ${linha.saldo} eb` : `${linha.delta > 0 ? '+' : '−'}${Math.abs(linha.delta)} eb`, saldo: linha.saldo, motivo: linha.motivo, usuario: linha.usuario,
        quando: linha.quando ? new Date(linha.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '',
        classe: linha.delta > 0 ? 'entrou' : linha.delta < 0 ? 'saiu' : ''
      })),
      atributos: ATRIBUTOS.map(chave => ({ chave, sigla: SIGLA[chave], valor: s.atributos[chave].valor, base: fonte.atributos[chave].valor })),
      vitais: { hp: porcento(s.hp.value, s.hp.max), humanidade: porcento(s.humanidade.value, s.humanidade.max), grave: Math.ceil(s.hp.max / 2) },
      deathSavePenalidade: s.deathSave.base + s.deathSave.penalidade,
      movimento: movimentoDe(ator),
      corrida: corridaDe(ator),
      todasAsPericias: mostrarTodas, linhasDePericia, periciasComNivel: comNivel.length, periciasSemNivel: todas.length - comNivel.length, periciasTotal: todas.length, busca: this.#busca,
      recolhida: Object.fromEntries(recolhidas.map(lista => [lista, true])), efeitos,
      armas, armasDeCombate, armasSemVeiculo, armasEquipadas: armasDeCombate.filter(arma => arma.pronta),
      armaduras, armadurasVestidas: armaduras.filter(armadura => armadura.equipada),
      locaisArmadura: ['cabeca', 'corpo'].map(local => ({ local, rotulo: local === 'cabeca' ? 'CABEÇA' : 'CORPO',
        ...s.armadura[local], nome: ator.items.get(s.armadura[local].item)?.name ?? 'Sem armadura',
        monitorada: armaduraMonitoradaDoLocal(ator.items, local, s.armaduraMonitorada[local])?.name ?? 'Nenhuma',
        spMonitorado: s.spMonitorado[local].value, maxMonitorado: s.spMonitorado[local].max })),
      // O estado mental pela EMP de agora (a ciberpsicose da wiki; terapia.mjs), com os traços de Hare na dica.
      estadoMental: (chave => ({ chave, ...ESTADOS_MENTAIS[chave], tracos: ['dissociativo', 'ciberpsicose'].includes(chave) ? TRACOS_DE_HARE.join('; ') : '' }))(estadoMental(s.humanidade.value, s.atributos.emp.valor)),
      cyberwares, cyberInstalado: cyberwares.filter(item => item.sistema.instalado).map(item => ({ ...item, detalhe: [item.tipo, item.sistema.perdaHumanidade.sofrida ? `Humanidade −${item.sistema.perdaHumanidade.sofrida}` : ''].filter(Boolean).join(' // ') })),
      lesoes, favoritos,
      iniciativa: { valor: s.iniciativa, dica: `REF ${s.atributos.ref.valor}${bonusDeIniciativa ? ` + ${bonusDeIniciativa} (cyberware e Role)` : ''}` },
      esquiva, podeEsquivarTiro: s.atributos.ref.valor >= 8, facedown, emCobertura: ator.statuses.has(STATUS_COBERTURA), agarrao: agarraoDe(ator), escudoHumano: await escudoHumanoDe(ator), movimentos: movimentosDe(ator),
      municoes: itens('municao'),
      inventario: [
        { titulo: 'EQUIPAMENTO', tipo: 'equipamento', vazio: 'Sem equipamento.', itens: itens('equipamento').map(item => linhaDoInventario(item, item.effects.filter(e => e.active).map(e => e.name).join(', '))) },
        { titulo: 'ROUPAS', tipo: 'roupa', vazio: 'Sem roupas.', itens: itens('roupa').map(item => linhaDoInventario(item, TIPOS_ROUPA[item.system.tipo], ESTILOS_ROUPA[item.system.estilo])) },
        { titulo: 'DROGAS', tipo: 'droga', vazio: 'Sem drogas.', itens: itens('droga').map(item => linhaDoInventario(item)) }
      ],
      decks,
      programas: itens('programa').map(p => ({
        id: p.id, nome: p.name, img: p.img,
        detalhe: [
          CLASSES_PROGRAMA[p.system.classe] ?? p.system.classe,
          p.system.classe === 'quickhack' ? `RAM ${p.system.ram}` : p.system.classe === 'daemon' ? `REZ ${p.system.rez}`
            : p.system.classe === 'blackice' ? `${CLASSES_BLACK_ICE[p.system.tipoDeIce] ?? p.system.tipoDeIce} · PER ${p.system.per} · SPD ${p.system.spd} · ATK ${p.system.atk} · DEF ${p.system.def}`
              : `ATK ${p.system.atk} · DEF ${p.system.def}`,
          p.instaladoNo ? `no ${p.instaladoNo.name}` : 'fora do deck'
        ].join(' · '),
        // O de ataque (num deck, com Interface) ataca e rola o dano; o que tem REZ ativa, perde e restaura REZ.
        ataque: programaDeAtaque(p.system.classe) && Boolean(p.instaladoNo) && s.rankDeInterface > 0 && { total: s.rankDeInterface + p.system.atk },
        danos: programaDeAtaque(p.system.classe) && p.instaladoNo && s.rankDeInterface > 0
          ? DANO_DE_PROGRAMA[p.system.classe].map(dano => ({ ...dano, formula: formulaDeDano(p.system.dano[dano.id]) })).filter(dano => dano.formula) : [],
        rez: p.system.rez && !['quickhack', 'daemon'].includes(p.system.classe) ? { atual: p.rezAtual, max: p.system.rez } : null,
        // O estado (as maquetes do usuário): fora do deck, guardado; no deck, carregado; rezzado, ativo.
        estado: !p.instaladoNo ? 'guardado' : p.system.ativo ? 'ativo' : 'carregado',
        ativo: p.system.ativo, podeAtivar: Boolean(p.instaladoNo) && !programaDeAtaque(p.system.classe),
        dicaAtivo: p.system.classe === 'blackice' ? 'Ativo (rezzado): o mestre põe o token do Black ICE ao lado do seu na cena; desativado, ele sai' : 'Ativo (rezzado): os boosters somam na habilidade deles'
      })),
      net, neuroport,
      veiculos: itens('veiculo').map(v => ({
        id: v.id, nome: v.name, img: v.img,
        ativo: ator.veiculoAtivo?.id === v.id, dirigindo: ator.veiculoAtivo?.id === v.id && s.dirigindo,
        armas: todasAsArmas.filter(arma => arma.system.instaladoEm === v.id).map(linhaArma),
        detalhe: [`SDP ${v.system.sdp.value}/${v.system.sdp.max}`, `SP ${v.system.blindagem.sp}/${v.system.blindagem.max}`, `${v.system.assentos} assentos`, `MOVE ${v.system.velocidade.combate}`, v.system.familia ? 'da família' : '', v.instalados.filter(i => i.type === 'upgrade').map(i => i.name).join(', ')].filter(Boolean).join(' · ')
      })),
      podePorVeiculoNaCena: this.isEditable && ator.type === 'personagem' && !ator.isToken,
      upgrades: itens('upgrade').map(u => ({
        id: u.id, nome: u.name, img: u.img,
        prepararArma: u.instaladoNo?.type === 'veiculo' && Object.hasOwn(ARMAS_VEICULARES, u.getFlag(SISTEMA, 'catalogo')),
        // O "Instalar em…" (o C75): o acessório de arma e a modificação soltos.
        instalarEm: !u.system.instaladoEm && Boolean(tipoDaPeca(u)) && this.isEditable,
        detalhe: [ALVOS_UPGRADE[u.system.alvo] ?? u.system.alvo, `${u.system.tamanho} ${u.system.tamanho === 1 ? 'slot' : 'slots'}`, u.instaladoNo ? `em ${u.instaladoNo.name}` : 'não instalado'].join(' · ')
      })),
      rolesDaFicha, temSegundaRole: Boolean(s.roleSecundaria.nome),
      lifepathGrupos: GRUPOS_DO_LIFEPATH.map(grupo => ({
        ...grupo, campos: grupo.chaves.map(chave => ({ chave, rotulo: LIFEPATH.find(campo => campo.chave === chave).rotulo, valor: s.lifepath[chave], linhas: chave === 'role' ? 4 : 2 }))
      })),
      custoMensal: custoMensalDeMoradia(s),
      camposDeMoradia: [
        { chave: 'moradia', rotulo: 'Moradia', descricao: s.moradia.descricao, custo: s.moradia.custo },
        { chave: 'estiloDeVida', rotulo: 'Estilo de vida', descricao: s.estiloDeVida.descricao, custo: s.estiloDeVida.custo },
        { chave: 'traumaTeam', rotulo: 'Trauma Team', descricao: s.traumaTeam.descricao, custo: s.traumaTeam.custo }
      ],
      notasRicas: await foundry.applications.ux.TextEditor.implementation.enrichHTML(s.notas, { relativeTo: ator, secrets: ator.isOwner })
    });
  }

  static async #atualizarWiki() {
    try { return await game.system.api.wiki.atualizarDaWiki(this.actor); }
    catch (erro) { ui.notifications.warn(erro.message); return null; }
  }

  // Uma Role da ficha (chave: "role", a principal, ou "roleSecundaria"): a do RED da wiki, as rolagens da habilidade, as
  // especialidades, as outras habilidades (como vieram da importação) e o bônus nas perícias (o Moto do Nomad, que soma
  // sempre). caminho: onde os campos dela gravam.
  #contextoDaRole(chave, efeitoDoSolo) {
    const dados = this.actor.system[chave];
    const role = roleDaWiki(dados.nome);
    const especialidades = role && HABILIDADES_DE_ROLE[role.id];
    // As especialidades e as perícias que vêm delas (as do Medtech: a ficha calcula, não ficam entre as outras).
    const daEspecialidade = new Set([...(especialidades?.itens ?? []), ...(especialidades?.derivadas ?? [])].map(item => item.id));
    const nomeDaPericia = id => PERICIAS.find(p => p.id === id)?.nome ?? FAMILIAS[id]?.nome ?? id;
    const ativos = Object.entries(bonusDeRole({ roleId: role?.id, rank: dados.rank }));
    return {
      chave, caminho: `system.${chave}`, principal: chave === 'role', nome: dados.nome, rank: dados.rank, roleDaWiki: role,
      rolagens: (role && ROLAGENS_DE_ROLE[role.id]) ?? [],
      especialidades: especialidades && this.#especialidades(especialidades, role, dados, efeitoDoSolo),
      outrasHabilidades: Object.entries(dados.habilidades).filter(([nome]) => !daEspecialidade.has(nome)).map(([nome, pontos]) => ({ nome, pontos })),
      bonus: ativos.length ? { rotulo: ativos[0][1].rotulo, valor: ativos[0][1].valor, pericias: ativos.map(([id]) => nomeDaPericia(id)).join(', ') } : null
    };
  }

  // As especialidades da Role com os pontos de cada uma e a conferência do Rank (regras.mjs, pontosDeRole): o total
  // distribuído contra o do Rank e cada uma contra o máximo. Só avisa: quem decide é a mesa.
  #especialidades(especialidades, role, dados, efeitoDoSolo) {
    const { habilidades, rank } = dados;
    const { total, max } = pontosDeRole(role.id, rank);
    const itens = especialidades.itens.map(item => {
      const pontos = Number(habilidades[item.id]) || 0;
      return { ...item, pontos, acima: pontos > max, efeito: role.id === 'solo' ? efeitoDoSolo[item.id] || '' : '' };
    });
    const distribuidos = itens.reduce((soma, item) => soma + item.pontos, 0);
    // As perícias que vêm das especialidades (a Cirurgia e a Tecnologia Médica do Medtech), com o nível e a conta.
    const nomeDe = id => itens.find(item => item.id === id)?.nome ?? id;
    const derivadas = (especialidades.derivadas ?? []).map(({ id, de, max: teto }) => ({
      id, nome: ROLAGENS_DE_ROLE[role.id]?.find(rolagem => rolagem.derivada === id)?.rotulo ?? id, nivel: this.actor.system.periciasDeRole[id] ?? 0,
      conta: `${Object.entries(de).map(([especialidade, fator]) => (fator === 1 ? nomeDe(especialidade) : `${fator} por ponto de ${nomeDe(especialidade)}`)).join(' + ')}${teto ? `, até ${teto}` : ''}`
    }));
    return { ...especialidades, itens, derivadas, distribuidos, total, max, rank, passou: distribuidos > total, sobra: Math.max(0, total - distribuidos), acima: itens.filter(item => item.acima).map(item => item.nome).join(', ') };
  }

  async _preparePartContext(partId, contexto, options) {
    contexto = await super._preparePartContext(partId, contexto, options);
    if (contexto.tabs?.[partId]) contexto.tab = contexto.tabs[partId];
    return contexto;
  }

  // ---------------- Ações ----------------
  #item(alvo) {
    return this.actor.items.get(alvo.closest('[data-item-id]')?.dataset.itemId);
  }
  static #rolarAtributo(evento, alvo) { return this.actor.rolarAtributo(alvo.dataset.atributo, { perguntar: comJanela(evento) }); }
  static #rolarPericia(evento, alvo) { return this.actor.rolarPericia(alvo.dataset.pericia, { perguntar: comJanela(evento) }); }
  static #rolarFacedown(evento) { return this.actor.rolarFacedown({ perguntar: comJanela(evento) }); }
  static #rolarReputacao() { return this.isEditable ? this.actor.rolarReputacao() : null; }
  // "Rolar iniciativa" (as maquetes do usuário): o ator entra no combate (o Foundry cria um, se o mestre clicar sem
  // nenhum) e rola na fila, pela iniciativa do sistema (iniciativa.mjs: a janela dos situacionais e a Sorte). Quem já
  // rolou neste combate não rola de novo: o RED rola a iniciativa uma vez, no começo do combate.
  static #rolarIniciativa() {
    const ja = game.combat?.combatants.find(combatente => combatente.actor === this.actor && combatente.initiative !== null);
    if (ja) return ui.notifications.info(`${this.actor.name} já tem iniciativa ${ja.initiative} neste combate.`);
    return this.actor.rollInitiative({ createCombatants: true });
  }
  // "Proteger-se" (as maquetes do usuário): marca ou tira o "Em cobertura" (combate.STATUS_COBERTURA); o cartão do tiro
  // contra quem a tem avisa o mestre, que decide (a wiki, p. 182).
  static async #protegerSe() {
    await this.actor.toggleStatusEffect(STATUS_COBERTURA);
    return this.render();
  }
  static #levantar() { return levantar(this.actor); }
  static #correr() { return this.isEditable ? correr(this.actor) : null; }
  // Estabilizar o ferido e descansar o estabilizado (o C36; estabilizar.mjs, pela wiki, p. 222–223).
  static #estabilizar() { return this.isEditable ? estabilizar(this.actor) : null; }
  static #descansar() { return this.isEditable ? descansar(this.actor) : null; }
  // A estase no Cryopump ou no Cryotank de um Medtech, e a saída dela (o C41; cryo.mjs).
  static #porEmEstase() { return this.isEditable ? porEmEstase(this.actor) : null; }
  static #sairDaEstase() { return this.isEditable ? sairDaEstase(this.actor) : null; }
  // O agarrão (as maquetes do usuário; a wiki, p. 177; agarrao.mjs): "Agarrar" (o alvo marcado, T, resiste pela janela
  // de reação do dono); agarrando, "Estrangular", "Derrubar" e "Soltar"; agarrado, "Escapar" (quem agarra resiste).
  // "Tomar" (o C51): o mesmo teste, pelo objeto na mão do alvo.
  static #agarrar(evento) { return agarrar(this.actor, { perguntar: comJanela(evento) }); }
  static #tomar(evento) { return tomar(this.actor, { perguntar: comJanela(evento) }); }
  static #soltar() { return soltar(this.actor); }
  static #usarEscudoHumano() { return this.isEditable ? usarEscudoHumano(this.actor) : null; }
  static #estrangular() { return estrangular(this.actor); }
  static #derrubar() { return derrubar(this.actor); }
  static #escapar(evento) { return escapar(this.actor, { perguntar: comJanela(evento) }); }
  // Os movimentos especiais das Artes Marciais (artes-marciais.mjs; o C10): o requisito "neste turno" o jogador confirma.
  static #movimento(evento, alvo) { return usarMovimento(this.actor, alvo.dataset.movimento, { perguntar: comJanela(evento) }); }
  // O Neuroport (neuroport.mjs; a NET de 2077): "Jack In" no alvo marcado (T, que resiste com a WILL pela janela de
  // reação do dono) e "Jack Out" de cada ligação.
  static #jackIn(evento) { return jackIn(this.actor, { perguntar: comJanela(evento) }); }
  static #jackOut(evento, alvo) { return jackOut(this.actor, alvo.dataset.alvo); }
  static #breach(evento, alvo) { return breach(this.actor, alvo.dataset.alvo, { perguntar: comJanela(evento) }); }
  static #quickhack(evento, alvo) { return quickhack(this.actor, alvo.dataset.alvo, { perguntar: comJanela(evento) }); }
  // No Neuroport deste ator: "Expulsar" o netrunner que ele percebeu.
  static #expulsar(evento, alvo) { return expulsar(this.actor, alvo.dataset.netrunner, { perguntar: comJanela(evento) }); }
  // A conexão direta pelo Personal Link, no alvo marcado; e, no Neuroport deste ator, o cabo arrancado.
  static #conexaoDireta(evento) { return conexaoDireta(this.actor, { perguntar: comJanela(evento) }); }
  static #arrancarCabo(evento, alvo) { return arrancarCabo(this.actor, alvo.dataset.netrunner); }
  static #rolarInterface(evento, alvo) { return this.actor.rolarInterface(alvo.dataset.habilidade, { perguntar: comJanela(evento) }); }
  static #rolarDanoDoZap() { return this.actor.rolarDanoDoZap(); }
  // "Conectar", "Abrir a NET" e "Desconectar" na aba NET (as maquetes do usuário), pelo motor da NET (netrun): as mesmas
  // conferências do clique no marcador e a desconexão segura da janela. A conexão fica no token, e a ficha se redesenha.
  static async #conectarNaNet() {
    await game.system.api.netrun.conectarPelaFicha(this.actor);
    return this.render();
  }
  static #abrirNet(evento, alvo) {
    const tile = fromUuidSync(alvo.dataset.tile);
    return tile ? game.system.api.netrun.janela(tile, game.user.isGM ? { gm: true } : { tokenId: alvo.dataset.token }) : null;
  }
  static async #desconectarDaNet(evento, alvo) {
    const token = canvas.scene?.tokens.get(alvo.dataset.token);
    if (!token) return null;
    await game.system.api.netrun.desconectar(token).catch(falha => ui.notifications.warn(falha.message));
    return this.render();
  }
  // O programa ativo (rezzado): os boosters somam na habilidade deles.
  static #ativarPrograma(evento, alvo) {
    const item = this.#item(alvo);
    return item?.update({ 'system.ativo': !item.system.ativo });
  }
  static #atacarComPrograma(evento, alvo) { return this.actor.rolarAtaqueDePrograma(this.#item(alvo), { perguntar: comJanela(evento) }); }
  static #rolarDanoDePrograma(evento, alvo) { return this.#item(alvo)?.rolarDanoDePrograma(alvo.dataset.contra); }
  static #perderRez(evento, alvo) { return this.#item(alvo)?.perderRez(1); }
  static #restaurarRez(evento, alvo) { return this.#item(alvo)?.restaurarRez(); }
  // As Expertises do Tech perguntam antes a perícia do teste.
  static async #rolarRole(evento, alvo) {
    const id = alvo.dataset.rolagem;
    const perguntar = comJanela(evento);
    const rolagem = this.actor.rolagemDeRole(id);
    const pericia = rolagem?.escolherPericia ? await this.#escolherPericia(rolagem) : null;
    if (rolagem?.escolherPericia && !pericia) return null;
    return this.actor.rolarRole(id, { perguntar, pericia });
  }
  // A perícia de uma Expertise do Tech: as do atributo da rolagem (o "varying" do item de Role do CORE), as comuns e as de
  // família que o personagem tem, da mais alta para a mais baixa. Fechada, null.
  #escolherPericia(rolagem) {
    const s = this.actor.system;
    const ids = [...PERICIAS.map(p => p.id), ...Object.entries(s.pericias).filter(([, propria]) => propria.familia || propria.atributo).map(([id]) => id)];
    const pericias = ids.map(id => s.pericia(id)).filter(p => p.atributo === rolagem.atributo)
      .sort((a, b) => b.nivel - a.nivel || a.nome.localeCompare(b.nome, 'pt-BR'));
    const opcoes = pericias.map(p => `<option value="${p.id}">${foundry.utils.escapeHTML(p.nome)} (${p.nivel})</option>`).join('');
    return DialogV2.prompt({
      window: { title: rolagem.rotulo }, classes: [SISTEMA, 'escolher-pericia'], rejectClose: false,
      content: `<label>Perícia de ${SIGLA[rolagem.atributo]} <select name="pericia" autofocus>${opcoes}</select></label><p class="dica">${rolagem.formula}</p>`,
      ok: { label: 'Usar esta perícia', callback: (evento, botao) => botao.form.elements.pericia.value }
    });
  }
  static #alternarPericias() {
    this.#todasAsPericias = !(this.#todasAsPericias ?? !Object.values(this.actor.system.pericias).some(p => p.nivel > 0));
    return this.render();
  }
  // Uma perícia nova: de família (uma Linguagem, um Especialista Local...; a chave é a família e o nome, como na importação
  // da wiki: "language-streetslang") ou própria (o C23; o nome e o STAT, como o item de perícia do CORE).
  static async #novaPericia() {
    const opcoes = [...Object.entries(FAMILIAS).map(([id, f]) => `<option value="${id}">${foundry.utils.escapeHTML(f.nome)}</option>`), '<option value="">Própria (o nome e o STAT, como no CORE)</option>'].join('');
    const stats = ATRIBUTOS.map(chave => `<option value="${chave}">${SIGLA[chave]}</option>`).join('');
    const resposta = await DialogV2.prompt({
      window: { title: 'Perícia nova' }, classes: [SISTEMA, 'nova-pericia'], rejectClose: false,
      content: `<label>Família <select name="familia">${opcoes}</select></label><label>Qual (a língua, o lugar, a ciência...; na própria, o nome) <input type="text" name="nome" autofocus></label><label>STAT (da própria) <select name="atributo">${stats}</select></label>`,
      ok: { label: 'Acrescentar', callback: (evento, botao) => ({ familia: botao.form.elements.familia.value, nome: botao.form.elements.nome.value.trim(), atributo: botao.form.elements.atributo.value }) }
    });
    if (!resposta?.nome) return null;
    const [chave, dados] = resposta.familia
      ? [`${resposta.familia}-${slug(resposta.nome)}`, { familia: resposta.familia, nome: resposta.nome, nivel: 0 }]
      : periciaPropria(resposta, ATRIBUTOS) ?? [];
    if (!chave) return null;
    if (this.actor.system.pericias[chave] || PERICIAS.some(p => p.id === chave)) { ui.notifications.warn(`${this.actor.name} já tem essa perícia.`); return null; }
    return this.actor.update({ [`system.pericias.${chave}`]: dados });
  }
  // As estrelas (macros.mjs): a perícia favorita e o item favorito.
  static #favoritarPericia(evento, alvo) { return alternarPericiaFavorita(this.actor, alvo.dataset.pericia); }
  // A terapia (terapia.mjs, pela wiki): quem trata é o Medtech selecionado.
  static #terapia() { return fazerTerapia(this.actor); }
  // A conta do hospital (hospital.mjs, o C41): só o mestre.
  static #contaDoHospital() { return abrirContaDoHospital(this.actor); }
  static #favoritarItem(evento, alvo) { const item = this.#item(alvo); return item && alternarItemFavorito(item); }
  static async #tirarPericia(evento, alvo) {
    const chave = alvo.dataset.pericia;
    const nome = this.actor.system.pericia(chave).nome;
    const ok = await DialogV2.confirm({ window: { title: 'Tirar perícia' }, content: `<p>Tirar <b>${foundry.utils.escapeHTML(nome)}</b> da ficha?</p>` });
    return ok ? this.actor.update({ [`system.pericias.${chave}`]: new foundry.data.operators.ForcedDeletion() }) : null;
  }
  static #atacar(evento, alvo) { return this.#item(alvo)?.atacar({ local: alvo.dataset.local || 'corpo', modo: alvo.dataset.modo || null, perguntar: comJanela(evento) }); }
  // Tiro (ou golpe) mirado: escolhe o local e ataca.
  static async #mirar(evento, alvo) {
    const item = this.#item(alvo);
    if (!item) return null;
    const local = await perguntarLocalMirado(item);
    return local ? item.atacar({ local, perguntar: comJanela(evento) }) : null;
  }
  static #deathSave(evento) { return this.actor.rolarDeathSave({ perguntar: comJanela(evento) }); }
  static #zerarDeathSave() { return this.actor.zerarDeathSave(); }
  // O +1 à mão na penalidade dos Death Saves (o C34; o _increaseDeathSave do CORE, cpr-actor-sheet.js:686-694).
  static #subirDeathSave() { return this.isEditable ? this.actor.subirDeathSave() : null; }
  static #rolarDano(evento, alvo) { return this.#item(alvo)?.rolarDano({ perguntar: comJanela(evento) }); }
  static #recarregar(evento, alvo) { return this.#item(alvo)?.recarregar(); }
  // Trocar a munição (o mesmo do Painel Tático: a sobra do pente volta para a que estava nele) e descarregar (o C32; o
  // load e o unload do CORE, cpr-loadable.js:57-62 e :131-134).
  static #trocarMunicao(evento, alvo) { const item = this.#item(alvo); return item ? trocarMunicao(this.actor, item.id) : null; }
  static #descarregar(evento, alvo) { return this.#item(alvo)?.descarregar(); }
  // Abrir e fechar a arma do cyberware que ocupa a mão (o C150; armas-abertas.mjs).
  static #alternarArma(evento, alvo) { const cyber = cyberwareQueAbre(this.#item(alvo)); return cyber && this.isEditable ? alternarArma(cyber) : null; }
  // Um veículo em uso por vez; o motorista pode começar ou parar de dirigir sem trocar a escolha.
  static #usarVeiculo(evento, alvo) {
    const item = this.#item(alvo);
    return item && this.actor.usarVeiculo(this.actor.veiculoAtivo?.id === item.id ? '' : item.id);
  }
  // O item continua guardando o estado; o mestre põe o espelho dele na cena (C46, decisão do usuário).
  static #porVeiculoNaCena(evento, alvo) {
    const item = this.#item(alvo);
    return this.isEditable && this.actor.isOwner && this.actor.type === 'personagem' && !this.actor.isToken && item?.type === 'veiculo' ? porVeiculoNaCena(item) : null;
  }
  static #dirigirVeiculo() { return this.actor.dirigirVeiculo(!this.actor.system.dirigindo); }
  // A manobra de quem dirige (o C40, direcao.mjs): a janela das manobras do tipo do veículo e a rolagem.
  static #manobra(evento) { return manobra(this.actor, null, { perguntar: comJanela(evento) }); }
  static #prepararArmaVeicular(evento, alvo) { return this.#item(alvo)?.prepararArmaVeicular(); }
  // Sorte: um ponto a mais ou a menos para o próximo teste; no começo da sessão, volta ao máximo.
  static #prepararSorte(evento, alvo) { return this.actor.prepararSorte(this.actor.sortePreparada + Number(alvo.dataset.delta)); }
  static #recarregarSorte() { return this.actor.recarregarSorte(); }
  static #abrirExtrato(evento, alvo) { return abrirExtrato(this.actor, alvo.dataset.campo); }
  static #avancarComIp(evento, alvo) { return this.isEditable ? avancarComIp(this.actor, { pericia: alvo.dataset.pericia, role: alvo.dataset.role }) : null; }
  // "Pagar o mês" na aba Vida (o C22; a regra do criador da wiki, passo 6; o CORE só guarda os campos): no dia 1º de cada
  // mês, o aluguel, o estilo de vida e o Trauma Team saem dos Eurodólares, pelo extrato, depois da confirmação.
  static async #pagarMes() {
    if (!this.isEditable) return null;
    const valor = custoMensalDeMoradia(this.actor.system);
    if (!valor) return null;
    const ok = await DialogV2.confirm({
      window: { title: 'Pagar o mês' }, classes: [SISTEMA, 'pagar-mes'], rejectClose: false,
      content: `<p>Descontar <b>${valor} eb</b> de <b>${foundry.utils.escapeHTML(this.actor.name)}</b> pela moradia e estilo de vida do mês (no dia 1º)?</p>`
    });
    if (!ok) return null;
    const agora = custoMensalDeMoradia(this.actor.system);
    return agora ? this.actor.mudarComExtrato('dinheiro', { acao: 'subtrair', valor: agora, motivo: 'Moradia e estilo de vida do mês' }) : null;
  }
  // A coronha retrátil (a Dian, de 2077): recolhida, dá para esconder a arma, e os ataques têm −1.
  static #alternarCoronha(evento, alvo) {
    const item = this.#item(alvo);
    return item?.setFlag(SISTEMA, 'coronhaRecolhida', !item.coronhaRecolhida);
  }
  // A segunda Role sai da ficha (o nome, o Rank e as habilidades dela).
  static #tirarSegundaRole() {
    return this.actor.update({ 'system.roleSecundaria.nome': '', 'system.roleSecundaria.rank': 0, 'system.roleSecundaria.habilidades': foundry.data.operators.ForcedReplacement.create({}) });
  }
  // A carga Tech (o Kit): carregar gasta a Ação de Movimento; carregada, o botão descarrega.
  static #alternarCarga(evento, alvo) {
    const item = this.#item(alvo);
    return item && game.system.api.combate.alternarCarga(item);
  }
  // O ferrolho da Grad (o Kit): depois do tiro, uma Ação para manejá-lo antes de atirar de novo.
  static #manejarFerrolho(evento, alvo) {
    return this.#item(alvo)?.unsetFlag(SISTEMA, 'ferrolhoPendente');
  }
  static #equipar(evento, alvo) {
    const item = this.#item(alvo);
    return item?.update({ 'system.equipada': !item.system.equipada });
  }
  static #mudarUso(evento, alvo) {
    const item = this.#item(alvo);
    if (!item) return null;
    const ordem = Object.keys(USOS);
    return item.update({ 'system.uso': ordem[(ordem.indexOf(item.system.uso) + 1) % ordem.length] });
  }
  // Encaixar ou tirar o cyberdeck da Neuroport Cyberdeck Port (a wiki: uma Ação; na porta, 20 m contra arquiteturas e 50 m
  // contra Neuroports, e o hardware do deck não vale).
  static #portaDoDeck(evento, alvo) {
    const item = this.#item(alvo);
    if (!item) return null;
    if (!temPortaDoDeck(this.actor)) return ui.notifications.warn(`${this.actor.name} não tem a Neuroport Cyberdeck Port instalada.`);
    return item.setFlag(SISTEMA, 'naPorta', !item.getFlag(SISTEMA, 'naPorta'));
  }
  // − e + na quantidade do inventário (as maquetes do usuário): de 1 em 1. O 0 é o piso do modelo (o min: 0 do campo,
  // que o Foundry 14 aplica ao limpar os dados); o item fica, com 0.
  // "Usar" a droga e "O efeito acabou" (drogas.mjs, pela wiki).
  static #usarDroga(evento, alvo) { const item = this.#item(alvo); return item && usarDroga(item); }
  static #acabouDroga(evento, alvo) { const item = this.#item(alvo); return item && acabouOEfeito(item); }
  // "Usar" o equipamento ligado à mão (ItemCPR.usar): liga ou desliga os efeitos dele.
  static #usarItem(evento, alvo) {
    return this.#item(alvo)?.usar();
  }
  static #mudarQuantidade(evento, alvo) {
    const item = this.#item(alvo);
    if (!item) return null;
    return item.update({ 'system.quantidade': item.system.quantidade + Number(alvo.dataset.delta) });
  }
  static #dividirPilha(evento, alvo) { return perguntarDivisao(this.#item(alvo)); }
  // O Entregar e o Pagar a um colega (o C121): o pedido vai ao mestre.
  static #entregarItem(evento, alvo) { return this.isEditable ? abrirEntregar(this.#item(alvo)) : null; }
  static #pagarA() { return this.isEditable ? abrirPagar(this.actor) : null; }

  /** TROCAR (o C122): escolhe o colega conectado e manda o convite; a janela abre quando ele aceita. */
  static #proporTroca() { return this.isEditable ? abrirProporTroca(this.actor) : null; }
  static async #arrumarInventario() {
    if (!this.isEditable) return null;
    const antes = Object.fromEntries(this.actor.items.filter(item => item.getFlag(SISTEMA, 'grade')?.lugar).map(item => [item.id, item.getFlag(SISTEMA, 'grade')]));
    const mudados = await arrumarAtor(this.actor);
    const mudou = Object.fromEntries(Object.entries(antes).filter(([id, grade]) => { const agora = this.actor.items.get(id)?.getFlag(SISTEMA, 'grade'); return agora && agora.rev !== grade.rev; }));
    if (mudados && Object.keys(mudou).length) this.#oferecerDesfazer('o ARRUMAR', mudou);
    return mudados;
  }

  static async #desfazerInventario() {
    const d = this.#desfazer;
    clearTimeout(this.#prazoDoDesfazer);
    this.#desfazer = null;
    this.#desenharDesfazer();
    if (!d || !this.isEditable) return null;
    const feito = await desfazerNaGrade(this.actor, d.antes, d.revs, { movimento: d.movimento });
    if (!feito.ok) ui.notifications.warn(feito.motivo);
    return feito;
  }
  static #ablarArmadura(evento, alvo) { return this.isEditable ? this.actor.ablarArmaduras(alvo.dataset.local) : null; }
  static #mostrarSPNoToken(evento, alvo) { return this.isEditable ? this.actor.mostrarSPNoToken(alvo.dataset.local) : null; }
  static async #escolherArmaduraMonitorada(evento, alvo) {
    if (!this.isEditable) return null;
    const local = alvo.dataset.local;
    if (!['cabeca', 'corpo'].includes(local)) return null;
    const pecas = armadurasDoLocal(this.actor.items, local);
    const atual = this.actor.system.armaduraMonitorada[local];
    const selecionada = ['', 'nenhuma'].includes(atual) || pecas.some(p => p.id === atual) ? atual : '';
    const opcoes = [{ id: '', nome: 'Automática (maior SP)' }, { id: 'nenhuma', nome: 'Não acompanhar' }, ...pecas.map(p => ({ id: p.id, nome: `${p.name} (${p.system.sp[local].value}/${p.system.sp[local].max})` }))];
    const id = await DialogV2.prompt({ window: { title: `Acompanhar SP: ${local === 'corpo' ? 'corpo' : 'cabeça'}` }, rejectClose: false,
      content: `<p>A escolha muda a barra. O combate usa o maior SP vestido.</p><label>Armadura <select name="armadura">${opcoes.map(p => `<option value="${foundry.utils.escapeHTML(p.id)}"${p.id === selecionada ? ' selected' : ''}>${foundry.utils.escapeHTML(p.nome)}</option>`).join('')}</select></label>`,
      ok: { label: 'Acompanhar', callback: (e, botao) => botao.form.elements.armadura.value } });
    return this.isEditable && id !== null && id !== undefined ? this.actor.escolherArmaduraMonitorada(local, id) : null;
  }
  static #consertarArmadura(evento, alvo) { return this.isEditable ? this.#item(alvo)?.consertar() : null; }
  // "Instalar" e "Instalado": a janela da cirurgia (o C41; cirurgia.mjs). Shift: instala pela média, sem cirurgia, ou tira
  // sem cirurgia, como antes.
  static #instalar(evento, alvo) {
    const item = this.#item(alvo);
    if (!item) return null;
    if (evento.shiftKey) return item.system.instalado ? this.actor.desinstalarCyberware(item) : this.actor.instalarCyberware(item, { rolar: false });
    return item.system.instalado ? retirarComCirurgia(this.actor, item) : instalarComCirurgia(this.actor, item);
  }
  // "+ Opção" na fundação (a maquete "Cyberware Tab"): escolhe, entre as opções deste personagem que cabem nela, a que vai;
  // a que ainda não está instalada se instala nela (Shift: a perda pela média).
  static async #instalarOpcao(evento, alvo) {
    const fundacao = this.#item(alvo);
    if (!fundacao) return null;
    const opcoes = this.actor.opcoesPara(fundacao);
    if (!opcoes.length) return ui.notifications.info(`Nenhuma opção de ${this.actor.name} cabe em ${fundacao.name} (do mesmo tipo e com o slot livre).`);
    const rotulo = opcao => `${foundry.utils.escapeHTML(opcao.name)} (${opcao.system.tamanho} slot${opcao.system.tamanho === 1 ? '' : 's'}${opcao.system.instalado ? ', instalada' : ''})`;
    const escolha = await DialogV2.prompt({
      window: { title: `+ Opção: ${fundacao.name}` }, classes: [SISTEMA, 'instalar-opcao'], rejectClose: false,
      content: `<label>Opção <select name="opcao">${opcoes.map(opcao => `<option value="${opcao.id}">${rotulo(opcao)}</option>`).join('')}</select></label>`,
      ok: { label: 'Instalar', callback: (e, botao) => botao.form.elements.opcao.value }
    });
    const opcao = escolha && this.actor.items.get(escolha);
    if (!opcao) return null;
    // A opção ainda não instalada passa pela cirurgia (sem o Shift); a instalada só muda de fundação.
    return opcao.system.instalado || evento.shiftKey ? this.actor.instalarOpcao(opcao, fundacao, { rolar: !evento.shiftKey }) : instalarComCirurgia(this.actor, opcao, { fundacao });
  }
  static #editarItem(evento, alvo) { return this.#item(alvo)?.sheet.render(true); }
  // O C75: o upgrade solto escolhe a arma; a arma abre direto na bancada.
  static #instalarEmArma(evento, alvo) { const item = this.#item(alvo); return item ? abrirInstalarEm(item).catch(erro => ui.notifications.error(erro.message)) : null; }
  static #abrirBancada(evento, alvo) { return FichaPersonagem.#abrirABancada(this.#item(alvo)); }
  static async #abrirABancada(arma) {
    if (!arma) return null;
    await arma.sheet.render({ force: true });
    arma.sheet.changeTab('bancada', 'item');
    return arma.sheet;
  }
  // O "+" de cada lista (o C32; o item-create do CORE, cpr-actor-sheet.js:1693-1702): um item em branco do tipo da lista,
  // com o nome do CORE em português ("Arma nova"; regras-inventario.nomeDoItemNovo), que abre para ser preenchido, como o
  // "+" do contêiner.
  static async #criarItem(evento, alvo) {
    const tipo = alvo.dataset.tipo;
    if (!this.isEditable) return null;
    const criado = await criarItemNaFicha(this.actor, tipo);
    return criado?.sheet.render(true) ?? null;
  }
  // Recolher e expandir uma lista (o C34; o _expandButton do CORE, cpr-actor-sheet.js:433-453). O CORE guarda as recolhidas
  // de cada ficha numa configuração escondida de cliente ("userSettings", settings.js:243-249), gravada ao fechar a ficha
  // (persist-section-views.js:12-21). Aqui, numa flag do usuário, como a árvore dos instalados (arvore-itens.mjs): vale para
  // ele em qualquer navegador, não grava no ator (quem só vê a ficha também recolhe) e grava a cada clique.
  static async #recolherLista(evento, alvo) {
    const lista = alvo.dataset.lista;
    if (!lista) return null;
    const novas = alternarRecolhida(game.user.getFlag(SISTEMA, FLAG_RECOLHIDAS)?.[this.actor.id] ?? [], lista);
    try { await game.user.setFlag(SISTEMA, FLAG_RECOLHIDAS, { [this.actor.id]: novas ?? new foundry.data.operators.ForcedDeletion() }); }
    catch { ui.notifications.warn('Não foi possível guardar a lista recolhida.'); }
    return this.render();
  }
  // O efeito da linha da aba Efeitos (o C34; o manageEffect do CORE, cpr-character-sheet.js:503-524): entre os do
  // personagem e os dos itens dele.
  #efeito(alvo) {
    const uuid = alvo.closest('[data-efeito]')?.dataset.efeito;
    return [...this.actor.allApplicableEffects()].find(efeito => efeito.uuid === uuid) ?? null;
  }
  // "+ EFEITO": um efeito em branco no personagem, que abre para ser preenchido (o createEffect do CORE,
  // cpr-actor.js:1675-1686, com o "New Effect" em português).
  static async #criarEfeito() {
    if (!this.isEditable) return null;
    const [criado] = await this.actor.createEmbeddedDocuments('ActiveEffect', [{ name: 'Efeito novo', img: iconeDoEfeito('novo'), type: 'base', origin: this.actor.uuid, disabled: false }]);
    return criado?.sheet.render(true) ?? null;
  }
  // O nome do efeito abre a ficha dele (a do Foundry 14).
  static #editarEfeito(evento, alvo) { return this.#efeito(alvo)?.sheet.render(true); }
  // Ligar e desligar: o do personagem e o do item que se liga à mão (regras-efeitos.controlesDoEfeito), como o
  // alternarEfeito da ficha do item; os outros efeitos de item valem pelo uso do item.
  static #alternarEfeito(evento, alvo) {
    const efeito = this.#efeito(alvo);
    if (!this.isEditable || !efeito) return null;
    const item = efeito.parent instanceof Item ? efeito.parent : null;
    return controlesDoEfeito({ proprio: !item, item }).ligar ? efeito.update({ disabled: !efeito.disabled }) : null;
  }
  // Apagar: só o do personagem, depois da confirmação (o deleteEffect do CORE, cpr-actor.js:1699-1715).
  static async #apagarEfeito(evento, alvo) {
    const efeito = this.#efeito(alvo);
    if (!this.isEditable || efeito?.parent !== this.actor) return null;
    const ok = await DialogV2.confirm({ window: { title: 'Apagar efeito' }, rejectClose: false, content: `<p>Apagar <b>${foundry.utils.escapeHTML(efeito.name)}</b> da ficha?</p>` });
    return ok && this.isEditable && this.actor.effects.has(efeito.id) ? efeito.delete() : null;
  }
  // A correção rápida, o tratamento e o "Voltou" da lesão (tratamento.mjs, pela wiki).
  // CORE: escolher a tabela e rolar a lesão à mão cria o item e o cartão, sem alterar o HP.
  static async #rolarLesao() {
    if (!this.isEditable) return null;
    const local = await DialogV2.prompt({
      window: { title: `Lesão crítica: ${this.actor.name}` }, classes: [SISTEMA, 'rolar-lesao'], rejectClose: false,
      content: '<label>Local da lesão <select name="local"><option value="corpo">Corpo</option><option value="cabeca">Cabeça</option></select></label>',
      ok: { label: 'Rolar 2d6', callback: (evento, botao) => botao.form.elements.local.value }
    });
    if (!this.isEditable || !['corpo', 'cabeca'].includes(local)) return null;
    return lesaoCritica(this.actor, { cabeca: local === 'cabeca' });
  }
  static #corrigirLesao(evento, alvo) { const item = this.#item(alvo); return this.isEditable && item ? tratarLesao(item, 'correcao') : null; }
  static #tratarLesao(evento, alvo) { const item = this.#item(alvo); return this.isEditable && item ? tratarLesao(item, 'tratamento') : null; }
  static #voltouLesao(evento, alvo) { const item = this.#item(alvo); return this.isEditable && item ? voltouALesao(item) : null; }
  // Apagar. Com algo instalado no item (o acessório na arma, a opção na fundação, o programa no deck, a arma e o upgrade
  // no veículo), a pergunta do CORE (o C32; cpr-container.js:11-21 e cpr-actor-sheet.js:1057-1073): só tirar (o padrão
  // do CORE) ou apagar junto (regras-inventario.apagarComInstalados). Só tirar desinstala o que estava nele, como o
  // uninstallItems do CORE (cpr-actor.js:314-327): o cyberware pelo desinstalarCyberware (o efeito para, o máximo de
  // Humanidade volta, e a perdida não; a arma dele sai pelo gancho), o programa desativado (o CORE, :1042-1055), o resto
  // fora do item. A arma descarrega antes (regras-inventario.descarregaAoApagar). A arma do cyberware ou do acessório sai
  // com ele, pelo gancho (armas-cyberware.mjs), com as balas de volta.
  // perguntar: sempre com a confirmação, também com ela desligada na configuração (o menu do inventário, o C158).
  static #apagarItem(evento, alvo) { return this.apagarItem(this.#item(alvo)); }
  async apagarItem(item, { perguntar = false } = {}) {
    const contexto = () => ({ editavel: this.isEditable, presente: fromUuidSync(this.actor.uuid) === this.actor, mestre: game.user.isGM });
    const permitido = () => podeApagarItem(this.actor, item, contexto());
    if (!permitido()) return;
    const nome = foundry.utils.escapeHTML(item.name);
    const montagem = junto => apagarComInstalados(item.id, this.actor.items.map(outro => ({ id: outro.id, instaladoEm: outro.system.instaladoEm ?? '', propria: ehArmaMontadaEmItem(outro) || Boolean(outro.getFlag(SISTEMA, 'mod')) })), junto);
    const locais = lugaresDaInstalacao(item, this.actor.items.contents);
    const mudouDeLugar = () => lugaresDaInstalacao(item, this.actor.items.contents).some(local => !locais.includes(local));
    const aviso = (locais.length ? '<p class="dica">Instalado em: ' + locais.map(local => foundry.utils.escapeHTML(local)).join(', ') + '.</p>' : '') + avisoDaMochila(item);
    // Sem a munição carregada na ficha, a arma só sai (sem o aviso do descarregar).
    const descarregar = junto => (descarregaAoApagar({ tipo: item.type, pente: item.system.pente?.value, municaoNaFicha: Boolean(item.municaoCarregada), junto }) ? item.descarregar() : null);
    const dentro = montagem(false).soltar.map(id => this.actor.items.get(id)?.name).filter(Boolean);
    if (!dentro.length) {
      const confirmar = perguntar || pedeConfirmacaoAoApagar(config('confirmarExclusaoItem'), locais);
      const ok = !confirmar || await DialogV2.confirm({ window: { title: 'Apagar item' }, rejectClose: false, content: '<p>Apagar <b>' + nome + '</b> da ficha?</p>' + aviso });
      if (!ok || !permitido()) return;
      // O que foi instalado enquanto a pergunta estava aberta precisa aparecer na nova confirmação.
      const mudou = () => montagem(false).soltar.length || mudouDeLugar();
      if (mudou()) return this.apagarItem(item, { perguntar });
      await descarregar(false);
      if (!permitido()) return;
      if (mudou()) return this.apagarItem(item, { perguntar });
      await item.delete();
      return;
    }
    const escolha = await DialogV2.wait({
      window: { title: 'Apagar item' }, classes: [SISTEMA, 'apagar-com-instalados'], rejectClose: false,
      content: '<p>Apagar <b>' + nome + '</b> da ficha? Instalado nele: ' + dentro.map(outro => foundry.utils.escapeHTML(outro)).join(', ') + '.</p>' + aviso + '<p class="dica">Só tirar: o que está nele fica solto no inventário. Apagar junto: sai tudo.</p>',
      buttons: [{ action: 'soltar', label: 'Só tirar', default: true }, { action: 'junto', label: 'Apagar junto' }, { action: 'cancelar', label: 'Cancelar' }]
    });
    if (!['soltar', 'junto'].includes(escolha) || !permitido()) return;
    if (mudouDeLugar()) return this.apagarItem(item, { perguntar });
    const junto = escolha === 'junto';
    await descarregar(junto);
    if (!permitido()) return;
    if (mudouDeLugar()) return this.apagarItem(item, { perguntar });
    // A montagem se lê depois das esperas: o que entrou ou saiu enquanto a pergunta ou a descarga aguardava.
    const { apagar, soltar } = montagem(junto);
    await this.actor.deleteEmbeddedDocuments('Item', apagar);
    // Recusado o apagar, o que está nele fica onde estava. Cada desinstalação relê também a permissão e o vínculo.
    if (this.actor.items.has(item.id)) return;
    for (const id of soltar) {
      if (!podeEditarParaApagar(this.actor, contexto())) return;
      const outro = this.actor.items.get(id);
      if (!outro || outro.system.instaladoEm !== item.id) continue;
      if (outro.type === 'cyberware' && outro.system.instalado) await this.actor.desinstalarCyberware(outro);
      else await outro.update({ 'system.instaladoEm': '', ...(outro.type === 'programa' ? { 'system.ativo': false } : {}) });
    }
  }
}

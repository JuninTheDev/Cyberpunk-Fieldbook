// Ponto de entrada do sistema Cyberpunk RED — Fieldbook (Foundry 14): registra os modelos de dados, os documentos,
// as fichas, o crítico do d10, as configurações, o combate, os turnos, a NET na mesa, a importação da wiki e a migração
// dos dados. A API fica em game.system.api (macros e testes).
import * as agarrao from './agarrao.mjs';
import * as escudoHumano from './escudo-humano.mjs';
import * as reputacao from './reputacao.mjs';
import { registrarArvoreItens } from './arvore-itens.mjs';
import { registrarNavegador } from './navegador.mjs';
import { registrarDiceSoNice } from './dice-so-nice.mjs';
import * as artesMarciais from './artes-marciais.mjs';
import * as desarmado from './desarmado.mjs';
import * as avanco from './avanco.mjs';
import * as armasAbertas from './armas-abertas.mjs';
import { registrarArmasDoCyberware, sincronizarArmaMontada } from './armas-cyberware.mjs';
import * as neuroport from './neuroport.mjs';
import * as combate from './combate.mjs';
import { levarItem, pegarDoConteiner, registrarConteiner } from './conteiner.mjs';
import * as inventarioGrade from './inventario-grade.mjs';
import * as kits from './kits.mjs';
import * as drogas from './drogas.mjs';
import * as estados from './estados.mjs';
import * as estabilizacao from './estabilizar.mjs';
import { SISTEMA, STATUS_AGARRAO } from './config.mjs';
import { registrarConfiguracoes } from './configuracoes.mjs';
import { aplicarMarcadorDeTurno } from './marcador-de-turno.mjs';
import { aplicarTemaNoFoundry } from './tema-foundry.mjs';
import {
  DadosArma, DadosArmadura, DadosArquitetura, DadosBlackIce, DadosConteiner, DadosCyberdeck, DadosCyberware, DadosDemonio, DadosDroga, DadosEfeito, DadosEquipamento, DadosLesao, DadosMunicao, DadosPersonagem, DadosPrograma,
  DadosRoupa, DadosUpgrade, DadosVeiculo, DadosAtorVeiculo
} from './dados.mjs';
import { AtorCPR, ItemCPR } from './documentos.mjs';
import { FichaCapanga } from './ficha-capanga.mjs';
import { FichaVeiculo } from './ficha-veiculo.mjs';
import { FichaArquitetura } from './ficha-arquitetura.mjs';
import { FichaConteiner } from './ficha-conteiner.mjs';
import { FichaItem } from './ficha-item.mjs';
import { FichaBlackIce, FichaDemonio } from './ficha-net.mjs';
import { FichaPersonagem } from './ficha-personagem.mjs';
import { abrirExtrato } from './extrato.mjs';
import { registrarIceRezzado } from './ice-rezzado.mjs';
import { CombateCPR, CombatenteCPR } from './iniciativa.mjs';
import { abrirJanelaDaWiki, botaoNaAbaDeAtores } from './janela-wiki.mjs';
import * as lesoes from './lesoes.mjs';
import * as macros from './macros.mjs';
import { registrarMesa } from './mesa.mjs';
import * as migracao from './migracao.mjs';
import * as municoes from './municoes.mjs';
import { registrarNet } from './netrun/index.mjs';
import { registrarPainel } from './painel/index.mjs';
import * as perigos from './perigos.mjs';
import * as pedidoDeTeste from './pedido-teste.mjs';
import * as modificacoes from './modificacoes.mjs';
import * as identidade from './identidade.mjs';
import * as oficina from './oficina.mjs';
import * as instalacaoMod from './instalacao-mod.mjs';
import * as quebra from './quebra.mjs';
import * as montagem from './montagem-da-arma.mjs';
import * as defeitos from './defeito-escondido.mjs';
import * as direcao from './direcao.mjs';
import * as regras from './regras.mjs';
import * as reguaDv from './regua-dv.mjs';
import { registrarReguaMovimento } from './regua-movimento.mjs';
import { executarComandoRed, registrarCritico, rolarDano, testar } from './rolagens.mjs';
import * as terapia from './terapia.mjs';
import * as hospital from './hospital.mjs';
import * as cryo from './cryo.mjs';
import * as tokenDinamico from './token-dinamico.mjs';
import { aoMudarTurno, redesenharFichas } from './turnos.mjs';
import * as wiki from './wiki.mjs';
import * as filaDaWiki from './wiki-inventario.mjs';
import * as grupo from './grupo-mesa.mjs';
import * as saqueDaCena from './saque-da-cena.mjs';
import * as recompensa from './recompensa.mjs';
import * as revista from './revista.mjs';
import * as segredos from './segredo-do-item.mjs';
import * as trocasDaWiki from './trocas/wiki-trocas.mjs';
import * as vinculoVeiculo from './vinculo-veiculo.mjs';
import * as tripulacao from './tripulacao.mjs';
import { registrarAvisosDaWiki } from './wiki-avisos.mjs';
import { perceberArmadura } from './black-chrome.mjs';
import { aplicarIconesDosEstados } from './icones.mjs';
import { iconeDoEstado } from './regras-icones.mjs';
import * as coreografia from './coreografia.mjs';
import * as trocas from './trocas/executar.mjs';
import * as entregas from './trocas/entregar.mjs';
import * as trocaDosDois from './trocas/troca.mjs';
import * as janelaDaTroca from './trocas/janela.mjs';
import * as balcao from './trocas/balcao.mjs';
import * as negociar from './trocas/negociar.mjs';
import * as regrasDaBanca from './trocas/regras-banca.mjs';
import * as regrasDaTroca from './compartilhado/regras-troca.mjs';

Hooks.once('init', () => {
  CONFIG.Actor.documentClass = AtorCPR;
  CONFIG.Item.documentClass = ItemCPR;
  CONFIG.Combat.documentClass = CombateCPR;
  CONFIG.Combatant.documentClass = CombatenteCPR;
  CONFIG.Actor.dataModels.personagem = DadosPersonagem;
  // O capanga (o mook do CORE) tem os dados do personagem, como no CORE (o mook e o character dividem o CommonSchema): as
  // regras e o combate são os mesmos. Mudam a ficha e o token, que fica solto (documentos.mjs).
  CONFIG.Actor.dataModels.capanga = DadosPersonagem;
  CONFIG.Actor.dataModels.veiculo = DadosAtorVeiculo;
  // O Black ICE e o demônio (o blackIce e o demon do CORE): os atores da NET, com a ficha curta e o token solto.
  CONFIG.Actor.dataModels.blackice = DadosBlackIce;
  CONFIG.Actor.dataModels.demonio = DadosDemonio;
  // O contêiner (o container do CORE): a loja, o saque, o esconderijo ou um personalizado, com as permissões do tipo.
  CONFIG.Actor.dataModels.conteiner = DadosConteiner;
  Object.assign(CONFIG.Item.dataModels, {
    arma: DadosArma, armadura: DadosArmadura, municao: DadosMunicao, cyberware: DadosCyberware, lesao: DadosLesao, equipamento: DadosEquipamento, roupa: DadosRoupa, droga: DadosDroga,
    cyberdeck: DadosCyberdeck, programa: DadosPrograma, upgrade: DadosUpgrade, veiculo: DadosVeiculo,
    // A arquitetura da NET (o netarch do CORE, com o NET Architect da mesa).
    arquitetura: DadosArquitetura
  });
  CONFIG.ActiveEffect.dataModels.base = DadosEfeito;
  CONFIG.statusEffects.push({ id: combate.STATUS_SUPRIMIDO, name: 'Suprimido', img: iconeDoEstado(combate.STATUS_SUPRIMIDO) });
  CONFIG.statusEffects.push({ id: combate.STATUS_COBERTURA, name: 'Em cobertura', img: iconeDoEstado(combate.STATUS_COBERTURA) });
  CONFIG.statusEffects.push({ id: STATUS_AGARRAO.agarrando, name: 'Agarrando', img: iconeDoEstado(STATUS_AGARRAO.agarrando) });
  CONFIG.statusEffects.push({ id: STATUS_AGARRAO.agarrado, name: 'Agarrado', img: iconeDoEstado(STATUS_AGARRAO.agarrado) });
  registrarCritico();
  registrarConfiguracoes();
  // O marcador de turno escolhido (o C43, parte 2), depois de registrado, como o CORE 0.93 no init.
  aplicarMarcadorDeTurno(game.settings.get(SISTEMA, 'marcadorDeTurno'));
  // O tema do sistema no resto do Foundry (o C43, parte 3), já no init, para a interface não piscar sem ele.
  aplicarTemaNoFoundry(game.settings.get(SISTEMA, 'temaNoFoundry'));
  registrarArvoreItens();
  // O navegador de itens e atores (o C43, parte 3): os botões dos diretórios, o índice e o menu dos compêndios.
  registrarNavegador();
  // O Dice So Nice (o C42): as cores de dados do CORE, quando o módulo fica pronto.
  registrarDiceSoNice();
  // O Painel Tático (o C25): as configurações deste navegador e a tecla H; a barra monta no ready.
  registrarPainel();
  municoes.registrarMunicoes();
  drogas.registrarDrogas();

  const { DocumentSheetConfig } = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(Actor, SISTEMA, FichaPersonagem, { types: ['personagem'], makeDefault: true, label: 'Ficha do RED' });
  DocumentSheetConfig.registerSheet(Actor, SISTEMA, FichaCapanga, { types: ['capanga'], makeDefault: true, label: 'Ficha de capanga do RED' });
  DocumentSheetConfig.registerSheet(Actor, SISTEMA, FichaVeiculo, { types: ['veiculo'], makeDefault: true, label: 'Ficha de veículo do RED' });
  DocumentSheetConfig.registerSheet(Actor, SISTEMA, FichaBlackIce, { types: ['blackice'], makeDefault: true, label: 'Ficha de Black ICE do RED' });
  DocumentSheetConfig.registerSheet(Actor, SISTEMA, FichaDemonio, { types: ['demonio'], makeDefault: true, label: 'Ficha de demônio do RED' });
  DocumentSheetConfig.registerSheet(Actor, SISTEMA, FichaConteiner, { types: ['conteiner'], makeDefault: true, label: 'Ficha de contêiner do RED' });
  DocumentSheetConfig.registerSheet(Item, SISTEMA, FichaItem, {
    types: ['arma', 'armadura', 'municao', 'cyberware', 'lesao', 'equipamento', 'roupa', 'droga', 'cyberdeck', 'programa', 'upgrade', 'veiculo'], makeDefault: true, label: 'Item do RED'
  });
  DocumentSheetConfig.registerSheet(Item, SISTEMA, FichaArquitetura, { types: ['arquitetura'], makeDefault: true, label: 'Arquitetura da NET do RED' });

  wiki.registrarWiki();
  filaDaWiki.registrarFilaDaWiki();
  // As trocas combinadas na wiki (o C126): o mestre ativo as faz e responde.
  trocasDaWiki.registrarTrocasDaWiki();
  registrarAvisosDaWiki({ listar: wiki.personagensDaWiki, abrir: abrirJanelaDaWiki });
  // O Black ICE próprio do netrunner: o token que o programa ativo põe na cena (no mestre ativo).
  registrarIceRezzado();
  // O veículo do personagem: só o item grava o estado, e o mestre mantém o espelho e o token ligado.
  vinculoVeiculo.registrarVinculoVeiculo();
  tripulacao.registrarTripulacao();
  // A trava do contêiner: o jogador só move o token dele com a permissão "Mover o contêiner".
  registrarConteiner();
  inventarioGrade.registrarInventarioGrade();
  estados.registrarEstados();
  // "Mostrar aos jogadores" no clique direito da imagem das fichas (o C33; o modo do chat nos cartões fica nas rolagens).
  registrarMesa();
  // O cyberware e o acessório que são arma (o C11): instalados, a arma ligada a eles; tirados ou apagados, ela sai.
  registrarArmasDoCyberware();
  armasAbertas.registrarArmasAbertas();
  // A régua com Andar e Correr (o C44), antes da DV: o rótulo fica "12 m · Correr · DV: 15 Pistol".
  registrarReguaMovimento();
  reguaDv.registrarReguaDv();
  // Os perigos do ambiente (o C38): os estados novos, o /perigo, o botão do HUD do token e os botões dos cartões.
  perigos.registrarPerigos();
  game.system.api = { agarrao, escudoHumano, reputacao, artesMarciais, desarmado, avanco, neuroport, combate, drogas, estados, lesoes, macros, migracao, municoes, perigos: perigos.API, hospital: hospital.API, cryo: cryo.API, veiculos: direcao.API, regras, reguaDv, terapia, testar, executarComandoRed, rolarDano, wiki, abrirJanelaDaWiki, abrirExtrato, conteiner: { levarItem, pegarDoConteiner }, armasMontadas: { sincronizarArmaMontada }, blackChrome: { perceberArmadura }, trocas: { executarTroca: trocas.executarTroca, atorPuro: trocas.atorPuro, regras: regrasDaTroca, entregar: entregas.entregar, executarEntrega: entregas.executarEntrega, desfazerEntrega: entregas.desfazerEntrega, abrirEntregar: entregas.abrirEntregar, abrirPagar: entregas.abrirPagar, quemPodeReceber: entregas.quemPodeReceber, SEM_MESTRE: entregas.SEM_MESTRE, SEM_RESPOSTA: entregas.SEM_RESPOSTA, LEMBRETE_DO_COMBATE: entregas.LEMBRETE_DO_COMBATE, proporTroca: trocaDosDois.proporTroca, pedirNaTroca: trocaDosDois.pedir, aplicarNoMestre: trocaDosDois.aplicarNoMestre, trocaPorId: trocaDosDois.trocaPorId, todasAsTrocas: trocaDosDois.todasAsTrocas, itensPresosAgora: trocaDosDois.itensPresosAgora, abrirJanelaDaTroca: janelaDaTroca.abrirJanelaDaTroca, abrirProporTroca: janelaDaTroca.abrirProporTroca, SEM_MESTRE_NA_TROCA: trocaDosDois.SEM_MESTRE, registroDasTrocas: trocaDosDois.registroDasTrocas, naFila: trocaDosDois.naFila, modoDasTrocas: trocaDosDois.modoDasTrocas, balcao: balcao.REGRAS, abrirNegociar: negociar.abrirNegociar, banca: regrasDaBanca } };
  // A NET na mesa (o NET Architect dentro do sistema): o ponto de acesso nos Tiles, a conexão e a janela da NET.
  registrarNet();
  // Estabilizar e a cura natural (o C36): o dano novo tira a marca de estabilizado; a API para as macros e os testes.
  estabilizacao.registrarEstabilizar();
  game.system.api.estabilizacao = estabilizacao;
  // Os tokens dinâmicos (o C45): a imagem do token pela direção e pelo estado, o botão do HUD e a janela do conjunto.
  tokenDinamico.registrarTelaDoTokenDinamico();
  tokenDinamico.registrarTokenDinamico();
  game.system.api.tokenDinamico = tokenDinamico.API;
  game.system.api.vinculoVeiculo = vinculoVeiculo;
  game.system.api.tripulacao = tripulacao;
  // O mestre pede um teste aos jogadores (o C65): o /teste, o botão do HUD do token, o cartão e o aviso do jogador.
  pedidoDeTeste.registrarPedidoDeTeste();
  game.system.api.pedidoDeTeste = pedidoDeTeste.API;
  // As modificações de armas (o C67): a arma que sai leva as dela, e as contas na API.
  modificacoes.registrarModificacoes();
  game.system.api.modificacoes = modificacoes.API;
  game.system.api.identidade = identidade.API;
  // A oficina do mestre e o defeito escondido (o C71): o botão na aba de Itens, o aviso da falha crítica e a API.
  oficina.registrarOficina();
  defeitos.registrarDefeitos();
  game.system.api.oficina = oficina.API;
  game.system.api.defeitosEscondidos = defeitos.API;
  // A instalação da modificação pelo Tech (o C72): o resultado do teste instala; o pedido do jogador chega pelo socket.
  instalacaoMod.registrarInstalacao();
  game.system.api.instalacaoDeMod = instalacaoMod.API;
  // O risco da arma (o C73): a quebra pela falha, o conserto pelo Tech e o reforjar da relíquia.
  quebra.registrarQuebra();
  game.system.api.quebra = quebra.API;
  // Pôr o upgrade na arma sem o arrasto (o C75): o "Escolher do inventário" e o "Instalar em…".
  game.system.api.montagem = montagem.API;
  // O painel Grupo do mestre (o C151): os personagens lado a lado.
  grupo.registrarGrupo();
  // Dele se abrem a revista (o C154), o saque da cena (o C152) e a recompensa (o C155).
  revista.registrarRevista();
  saqueDaCena.registrarSaqueDaCena();
  recompensa.registrarRecompensa();
  game.system.api.grupo = { ...grupo.API, ...saqueDaCena.API, ...recompensa.API, ...revista.API };
  // O item com segredo (o C157): o nome real, só do mestre, no servidor da wiki.
  segredos.registrarSegredos();
  game.system.api.segredos = segredos.API;
  // Os efeitos na mesa (o C79): o diretor, que toca o evento do cartão do resultado em cada navegador.
  game.system.api.efeitos = coreografia.API;
  game.system.api.inventario = { ...inventarioGrade.API, ...kits.API, ...armasAbertas.API, aplicarDaWiki: filaDaWiki.aplicarDaWiki };
  Object.assign(game.system.api.trocas, { aplicarDaWiki: trocasDaWiki.aplicarTrocasDaWiki, respostaDaMesa: trocasDaWiki.respostaDaMesa });
  // O Entregar e o Pagar (o C121): os botões do cartão e o arraste do item até o token do colega.
  entregas.registrarEntregas();
  // A troca dos dois lados (o C122): a configuração das trocas (que redesenha as janelas) e os itens presos.
  trocaDosDois.registrarTrocas({ aoMudarAsTrocas: () => { janelaDaTroca.aoMudarAsTrocas(); balcao.aoMudarOBalcao(); negociar.aoMudarOsNegocios(); } });
  negociar.registrarNegociar();
  // O Balcão do mestre (o C123): a aba na barra lateral, só do mestre.
  balcao.registrarBalcao();
});

Hooks.once('setup', aplicarIconesDosEstados);
Hooks.once('ready', () => {
  aplicarIconesDosEstados();
  combate.registrarCombate();
  coreografia.registrarCoreografia();
  pedidoDeTeste.registrarSocketDoPedido();
  instalacaoMod.registrarSocketDaInstalacao();
  entregas.registrarSocketDasEntregas();
  trocaDosDois.registrarSocketDasTrocas();
  balcao.atualizarContagem();
  agarrao.registrarAgarrao();
  artesMarciais.registrarArtesMarciais();
  neuroport.registrarNeuroport();
  municoes.expirarTemporarios().catch(erro => console.error(`${SISTEMA} | munições`, erro));
  // A migração dos dados do mundo: só o mestre ativo, e só com os dados de uma versão anterior.
  migracao.conferirMigracao().catch(erro => console.error(`${SISTEMA} | migração dos dados:`, erro));
});

Hooks.on('updateCombat', aoMudarTurno);
Hooks.on('deleteCombat', redesenharFichas);
Hooks.on('renderChatMessageHTML', combate.ligarBotoes);
Hooks.on('renderActorDirectory', botaoNaAbaDeAtores);
// A barra de macros (o C20): a arma, a perícia e o item arrastados da ficha viram a macro do sistema.
Hooks.on('hotbarDrop', macros.aoSoltarNaBarra);

// A mesa da wiki no navegador: desenha a cena (mapa, grade, névoa, tokens, réguas, pings e cursores), recebe as
// mudanças ao vivo (Server-Sent Events de /api/mesa/eventos) e manda as operações (/api/mesa/op). O servidor decide
// tudo: este arquivo só desenha o que ele mandou e pede. Vai para os jogadores: nada de segredo aqui.
(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const config = window.mesaConfig || {};
  const rules = (window.systemRules && window.systemRules.data) || {};
  const STATS = ['INT', 'REF', 'DEX', 'TECH', 'COOL', 'WILL', 'LUCK', 'MOVE', 'BODY', 'EMP'];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const initials = name => String(name || '?').replace(/"[^"]*"/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?';
  // No mapa, o apelido entre aspas (Jax "Ferrugem" Moreno → Ferrugem) ou o nome cortado: dois tokens lado a lado
  // não se cobrem. O nome inteiro fica no cartão e nas listas.
  const nomeCurto = name => { const apelido = String(name).match(/"([^"]+)"/); const nome = apelido ? apelido[1] : String(name); return nome.length > 18 ? `${nome.slice(0, 17)}…` : nome; };
  const hora = iso => { try { return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  const sinal = value => (value < 0 ? `− ${Math.abs(value)}` : `+ ${value}`);
  const woundClass = estado => ({ 'Sem ferimentos': 'ileso', 'Levemente Ferido': 'leve', 'Gravemente Ferido': 'grave', 'Mortalmente Ferido': 'mortal' })[estado] || '';
  // O que este navegador guarda, com o prefixo "mesa:", em três alcances (a mesa de duas campanhas aberta ao mesmo tempo,
  // uma em cada aba do navegador, sem uma mudar a outra):
  //   · da aba do navegador: a campanha e a aba da barra, no sessionStorage; o localStorage fica como o padrão de uma aba
  //     nova (e da que recarrega sem nada, como antes);
  //   · da campanha: as pastas abertas do diário e os grupos de NPC abertos, em "mesa:<campanha>:…", lendo o de antes;
  //   · o resto é da pessoa neste aparelho (a barra, o painel, o volume, o cursor).
  const DA_ABA = new Set(['campanha', 'aba']);
  const DA_CAMPANHA = new Set(['diarioPastas', 'npcsAbertos']);
  const lerDe = (onde, key) => { try { return onde().getItem(`mesa:${key}`); } catch { return null; } };
  const gravarEm = (onde, key, value) => { try { onde().setItem(`mesa:${key}`, value); } catch { /* sem armazenamento */ } };
  const local = () => localStorage;
  const daSessao = () => sessionStorage;
  // A campanha desta aba antes de a página saber as campanhas da pessoa (o endereço manda).
  const campanhaDaAba = () => new URLSearchParams(location.search).get('campanha') || lerDe(daSessao, 'campanha') || lerDe(local, 'campanha') || '';
  const chaveDe = key => (DA_CAMPANHA.has(key) ? `${S.campanha || campanhaDaAba()}:${key}` : key);
  const store = {
    get: key => (DA_ABA.has(key) ? lerDe(daSessao, key) ?? lerDe(local, key) : DA_CAMPANHA.has(key) ? lerDe(local, chaveDe(key)) ?? lerDe(local, key) : lerDe(local, key)),
    // Restaurar o padrão: tira o que foi lembrado (desta campanha e o comum, nesta aba e no aparelho).
    tirar: key => { for (const onde of [local, daSessao]) for (const chave of new Set([key, chaveDe(key)])) { try { onde().removeItem(`mesa:${chave}`); } catch {} } },
    set: (key, value) => {
      if (DA_ABA.has(key)) gravarEm(daSessao, key, value);
      gravarEm(local, chaveDe(key), value);
    }
  };

  const canvas = $('#tela');
  const ctx = canvas.getContext('2d');
  const S = {
    eu: null, campanha: null, campanhas: [], conexao: null, fonte: null,
    cena: null, tokens: new Map(), cenas: [], cenaAtiva: null, combate: null, registro: [], presenca: [], personagens: [], npcs: [], meusNpcs: [], npcEditando: null, npcMidia: undefined, retrato: null, meus: [],
    // A NET (M13): as arquiteturas da campanha (o mestre) e a que está aberta no editor.
    arquiteturas: [], arqEditando: null,
    // Os pontos de acesso: o escolhido na ferramenta NET, o arrasto, o ponto que as opções mostram e o que está sob o mouse.
    // A janela da NET: o netrun aberto, o netrunner, o andar escolhido no mapa, o netrun que espera o evento e os campos.
    pontoSel: null, pontoPrevia: null, pontoArrastando: false, pontoForm: null, pontoSobre: null,
    netAberto: null, netCorredor: null, netNo: null, netAbrir: null, netCampos: { mod: 0, sorte: 0, comando: '', virus: '', programaInimigo: '', dvVirus: 10, acoesVirus: 1, modNeuroport: 0, alvoNeuroport: '', quickhack: '' },
    neuroportToken: null,
    // O Painel Tático: o token fixado, o painel de baixo aberto (perícias, equipamento), a busca, o HP sendo digitado.
    painel: { fixo: null, aberto: null, busca: '', segurando: false, pendente: false, ultimoRetrato: '', mostra: null },
    // O estilo do painel: o padrão da mesa (do mestre), o rascunho da janela de estilo e a prévia que o painel mostra.
    estiloDaMesa: null, estiloRascunho: null, estiloPrevia: null, estiloMensagem: '',
    // Áreas e desenhos: a escolhida, a que está sendo desenhada, a que está sendo arrastada e as opções (o navegador lembra).
    areaSel: null, areaPrevia: null, areaMovida: null, areaArrastando: false,
    area: { forma: 'circulo', cor: '#ff3158', abertura: 90, largura: 2, espessura: 4, escondida: false },
    vista: { x: 0, y: 0, escala: 1 }, alvoVista: null, cenaVista: null,
    // selecionado: o token principal (o HUD, o cartão, o painel); selecionados: todos os escolhidos (mesa-gestos.js).
    selecionado: null, selecionados: new Set(), ferramenta: 'mover', nevoaModo: 'revelar', nevoaRaio: 3,
    fundo: null, imagens: new Map(), nevoaCanvas: null, nevoaEscala: 1, nevoaLocal: [],
    atividade: new Map(), pings: [], arrasto: null, minhaRegua: null, mouse: null,
    mostrarCursor: store.get('cursor') !== 'nao', sujo: true, dpr: 1, ultimoQuadro: 0, vezAnterior: null,
    previaGrade: null, ataque: null, escolhendoAlvo: false, defesas: [],
    // O último alvo de cada token (o segundo tiro vai no mesmo, sem escolher de novo).
    ultimoAlvo: new Map(),
    // O aviso no título da aba ("Sua vez", "Ataque!"), a pergunta de defesa já avisada e o mestre que passou a vez.
    alerta: null, defesaAvisada: null, irParaAVez: false,
    // Os tokens que acabaram de sair da vista, sumindo devagar: { token, fim }.
    saindo: [],
    // Quantos passos meus de cada token o servidor ainda não respondeu.
    passosNoAr: new Map(),
    // As regiões (M27): a forma da nova, a escolhida, a que está sendo desenhada, o polígono pela metade e o arrasto.
    regiao: { forma: 'retangulo' }, regiaoSel: null, regiaoPrevia: null, poligono: null, regiaoMovida: null,
    visao: null, paredeTipo: 'parede', paredeSel: null, tileSel: null, tilePrevia: null, cartaoMaisAberto: false, luzSel: null, luzPrevia: null,
    // A ficha de jogo: as fichas que o mestre abriu na aba Fichas, a munição escolhida para recarregar cada arma e a
    // ficha que mudou enquanto alguém digitava nela (redesenha quando o campo perde o foco).
    municaoEscolhida: new Map(), fichasPendentes: false, protegendo: null,
    // A barra lateral aberta (no PC; no celular é a folha de baixo).
    barraAberta: true,
    // As notas no mapa: a escolhida na ferramenta Notas, o arrasto que ainda não voltou do servidor e a nota aberta.
    notaSel: null, notaPrevia: null, notaAberta: null,
    // O áudio: o que o servidor mandou (o que toca e, para o mestre, as playlists), as playlists abertas na aba Áudio e a
    // faixa com as opções abertas.
    audio: null, playlistsAbertas: new Set()
  };
  const gm = () => S.eu && S.eu.papel === 'mestre';
  const grade = () => S.previaGrade || (S.cena && S.cena.grade) || { tamanho: 100, metros: 2, x: 0, y: 0, visivel: true };
  const redesenhar = () => { S.sujo = true; };

  // ---------------- Avisos ----------------
  function aviso(texto, tipo = '') {
    const item = document.createElement('div');
    item.className = `aviso ${tipo}`;
    item.textContent = texto;
    $('#avisos').append(item);
    setTimeout(() => item.remove(), tipo === 'erro' ? 6000 : 3500);
  }

  // ---------------- Os módulos da página (a fase 1 da mesa nova, 2026-12) ----------------
  // Cada parte nova é um arquivo à parte, carregado depois deste, que se liga por window.Mesa (no fim do arquivo):
  //   ao(evento, fn): um evento do servidor (o nome dele) ou da página ('estado', 'cena', 'token', 'fichas', 'selecao',
  //     'aba', 'ferramenta'), depois de o mesa.js tratar o dele;
  //   camada(lugar, fn): desenha no mapa, em px da cena: 'chao' (sobre os tiles), 'tokens' (sobre os tokens) ou 'topo';
  //   alvo(fn): o que se clica no mapa; fn(ponto) devolve { abrir, mover, soltar } (mover e soltar, se ele arrasta) ou null;
  //   extras: o HTML que um módulo acrescenta (a linha do inventário, o cartão do chat, o cartão do token);
  //   tecla(combinacao, fn): um atalho ('i', 'ctrl+z', 'shift+d'), fora dos campos; fn devolve false para não segurar.
  const ouvintes = new Map();
  const camadas = { chao: [], tokens: [], topo: [] };
  const teclas = new Map();
  // Onde um módulo entra no meio de um gesto ou de uma lista da página: ganchos.nome = fn (mesa-gestos.js, mesa-listas.js).
  const ganchos = {};
  const alvos = [];
  const extras = { cartoes: {} };
  const alvoEm = ponto => { for (const fn of alvos) { const alvo = fn(ponto); if (alvo) return alvo; } return null; };
  const ao = (evento, fn) => { if (!ouvintes.has(evento)) ouvintes.set(evento, []); ouvintes.get(evento).push(fn); };
  const avisarModulos = (evento, data) => { for (const fn of ouvintes.get(evento) || []) { try { fn(data); } catch (error) { console.error(`Mesa (módulo): ${evento}`, error); } } };
  const desenharCamada = (lugar, agora, px) => { for (const fn of camadas[lugar]) { ctx.save(); try { fn({ ctx, agora, px, cena: S.cena }); } catch (error) { console.error(`Mesa (camada ${lugar})`, error); } ctx.restore(); } };
  const combinacaoDe = event => [event.ctrlKey || event.metaKey ? 'ctrl' : '', event.altKey ? 'alt' : '', event.shiftKey ? 'shift' : '', String(event.key || '').toLowerCase()].filter(Boolean).join('+');

  // ---------------- Servidor ----------------
  const comCampanha = pathname => `${pathname}?campanha=${encodeURIComponent(S.campanha || '')}`;
  // quieto: quem chamou mostra o erro do jeito dele.
  async function op(tipo, dados = {}, { quieto = false } = {}) {
    // Com andares, o pedido diz o andar que se olha: o que ele cria fica nele (o token.editar do jogador não leva campo a mais).
    const andar = S.cena && S.cena.andares && S.andar && dados.andar === undefined && tipo !== 'token.editar' ? { andar: S.andar } : {};
    const response = await fetch(comCampanha('/api/mesa/op'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo, conexao: S.conexao, ...andar, ...dados }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (!quieto) aviso(data.erro || `A mesa recusou (${response.status}).`, 'erro');
      throw new Error(data.erro || String(response.status));
    }
    return data;
  }
  // Cursor, régua e ping: no máximo um envio a cada 90 ms, sempre com o mais recente.
  let pendente = null;
  let pendenteTimer = null;
  let ultimoEnvio = 0;
  function atividade(dados, imediato = false) {
    if (!S.conexao) return;
    pendente = { ...(pendente || {}), ...dados };
    const espera = 90 - (performance.now() - ultimoEnvio);
    if (imediato || espera <= 0) return enviarAtividade();
    if (!pendenteTimer) pendenteTimer = setTimeout(enviarAtividade, espera);
  }
  function enviarAtividade() {
    clearTimeout(pendenteTimer);
    pendenteTimer = null;
    if (!pendente) return;
    const body = JSON.stringify({ conexao: S.conexao, ...pendente });
    pendente = null;
    ultimoEnvio = performance.now();
    fetch(comCampanha('/api/mesa/atividade'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch(() => {});
  }
  const compartilho = () => !gm() || S.mostrarCursor;

  function conectar() {
    if (S.fonte) S.fonte.close();
    const ligacao = $('#ligacao');
    ligacao.className = 'ligacao';
    ligacao.textContent = 'conectando…';
    const fonte = new EventSource(comCampanha('/api/mesa/eventos'));
    S.fonte = fonte;
    const tratados = new Set();
    const on = (evento, fn) => { tratados.add(evento); fonte.addEventListener(evento, event => { try { const data = JSON.parse(event.data); fn(data); avisarModulos(evento, data); } catch (error) { console.error(`Mesa: ${evento}`, error); } }); };
    on('estado', data => { ligacao.className = 'ligacao ok'; ligacao.textContent = 'ao vivo'; aplicarEstado(data); });
    on('cena', data => { carregarCena(data.cena); renderTudo(); });
    on('cenas', data => { S.cenas = data.cenas; S.cenaAtiva = data.cenaAtiva; renderTopo(); renderCenaPainel(); });
    on('visao.como', data => { if (S.cena && data.cena === S.cena.id) verComo(data); });
    on('token', data => { guardarToken(data); renderDepoisDeToken(data.id); });
    on('token.sumir', data => { tirarToken(data); if (S.selecionado === data.id) S.selecionado = null; renderDepoisDeToken(data.id); });
    on('nevoa', data => { if (S.cena && data.cena === S.cena.id) receberNevoa(data.tracos || []); });
    on('paredes', data => {
      if (!S.cena || data.cena !== S.cena.id) return;
      S.cena.paredes = data.paredes;
      if (S.visao) S.visao.versao = (S.visao.versao || 0) + 1;
      renderParedeOpcoes();
      renderCenaPainel();
      redesenhar();
    });
    // Só as paredes que mudaram (a porta que abriu, a que o mestre mexeu): as outras continuam.
    on('paredes.mudou', data => {
      if (!S.cena || data.cena !== S.cena.id) return;
      const novas = new Map(data.por.map(parede => [parede.id, parede]));
      const fora = new Set(data.tirar);
      const ficam = (todasDa('paredes') || []).filter(parede => !fora.has(parede.id)).map(parede => { const nova = novas.get(parede.id); novas.delete(parede.id); return nova || parede; });
      S.cena.paredes = [...ficam, ...novas.values()];
      if (S.visao) S.visao.versao = (S.visao.versao || 0) + 1;
      renderParedeOpcoes();
      renderCenaPainel();
      redesenhar();
    });
    // Um tile, uma luz ou uma nota que mudou não recarrega a cena: o arrasto, a vista e os tokens de cada um continuam. A
    // prévia de quem mexeu sai quando o novo chega (sem pulo).
    on('tiles', data => { if (S.cena && data.cena === S.cena.id) { S.cena.tiles = data.tiles; S.tilePrevia = null; tocarSoDaCena(); renderTileOpcoes(); renderCenaPainel(); redesenhar(); } });
    on('sons', data => { if (S.cena && data.cena === S.cena.id) { S.cena.sons = data.sons; S.somPrevia = null; renderSomOpcoes(); redesenhar(); } });
    on('regioes', data => { if (S.cena && data.cena === S.cena.id) { S.cena.regioes = data.regioes; S.regiaoMovida = null; renderRegioesOpcoes(); redesenhar(); } });
    on('luzes', data => { if (S.cena && data.cena === S.cena.id) { S.cena.luzes = data.luzes; S.luzPrevia = null; renderLuzOpcoes(); renderCenaPainel(); redesenhar(); } });
    // As notas que um token do jogador vê aparecem e somem enquanto ele anda; o mestre pode abrir uma na tela de todos.
    on('notas', data => { if (S.cena && data.cena === S.cena.id) { S.cena.notas = data.notas; S.notaPrevia = null; renderNotaOpcoes(); atualizarNotaAberta(); redesenhar(); } });
    on('desenhos', data => {
      if (!S.cena || data.cena !== S.cena.id) return;
      S.cena.desenhos = data.desenhos;
      // A prévia e o arrasto ficam até a lista nova chegar (sem pulo).
      if (!S.areaArrastando) { S.areaPrevia = null; S.areaMovida = null; }
      if (S.areaSel && !areaEscolhida()) S.areaSel = null;
      renderAreasOpcoes();
      redesenhar();
    });
    on('nota.aberta', data => abrirNota(data));
    on('visao.esquecer', data => { if (S.cena && data.cena === S.cena.id) esquecerExplorado(); });
    on('combate', data => { S.combate = data; renderCombate(); renderVez(); renderPainelTatico(); renderHud(); redesenhar(); });
    on('registro', data => { S.registro.push(data); if (S.registro.length > 200) S.registro.shift(); adicionarRegistro(data); });
    on('registro.troca', trocarRegistro);
    on('defesa', data => { if (!S.defesas.some(item => item.ataque === data.ataque && item.alvo === data.alvo)) S.defesas.push(data); renderDefesas(); });
    on('defesa.fim', data => { S.defesas = S.defesas.filter(item => item.ataque !== data.ataque || (data.alvo && item.alvo !== data.alvo)); renderDefesas(); });
    on('registro.limpo', () => { S.registro = []; renderRegistro(); });
    on('presenca', data => { S.presenca = data; renderPresenca(); });
    on('audio', receberAudio);
    on('npcs', data => receberNpcs(data));
    on('arquiteturas', data => receberArquiteturas(data));
    on('net', data => receberNet(data));
    on('estiloDaMesa', data => receberEstiloDaMesa(data));
    // A ficha de um personagem mudou (pela mesa, pela wiki ou pelo Foundry): o mestre recebe todas; o jogador, as dele.
    on('fichas', data => {
      if (data.personagens) S.personagens = data.personagens;
      if (data.meus) S.meus = data.meus;
      renderFichas();
      renderPericias();
      renderCartao();
      if (S.retrato) renderRetratoJanela();
    });
    on('atividade', receberAtividade);
    // Os eventos que só um módulo trata.
    for (const evento of ouvintes.keys()) if (!tratados.has(evento)) on(evento, () => {});
    fonte.onerror = () => {
      ligacao.className = 'ligacao caiu';
      ligacao.textContent = fonte.readyState === EventSource.CLOSED ? 'fora do ar' : 'reconectando…';
      S.conexao = null;
      // Fechada de vez (sessão acabou, campanha sumiu): confere quem é quem de novo.
      if (fonte.readyState === EventSource.CLOSED) setTimeout(() => iniciar(), 3000);
    };
  }

  // ---------------- Estado ----------------
  function aplicarEstado(data) {
    // O servidor reiniciou com outra versão: esta página é a velha (a operação nova volta recusada). Pede para recarregar.
    if (S.versao && data.versao && data.versao !== S.versao) $('#atualizada').hidden = false;
    if (!S.versao) S.versao = data.versao;
    S.conexao = data.conexao;
    S.eu = data.eu;
    // O padrão por papel (só quando a pessoa ainda não escolheu neste aparelho): o jogador começa com a barra recolhida,
    // para ver o mapa; o mestre, com ela aberta.
    if (!S.papelAplicado && S.eu) {
      S.papelAplicado = true;
      if (store.get('barra') === null && S.barraAberta !== barraDoPapel()) barraAberta(barraDoPapel(), { lembrar: false });
    }
    document.body.classList.toggle('mestre', gm());
    document.body.classList.toggle('jogador', !gm());
    S.campanhaInfo = data.campanha;
    S.combate = data.combate;
    S.registro = data.registro || [];
    S.presenca = data.presenca || [];
    S.defesas = data.defesas || [];
    S.cenas = data.cenas || [];
    S.cenaAtiva = data.cenaAtiva || null;
    S.personagens = data.personagens || [];
    S.npcs = data.npcs || [];
    S.meusNpcs = data.meusNpcs || [];
    S.arquiteturas = data.arquiteturas || [];
    S.meus = data.meus || [];
    S.estiloDaMesa = data.estiloDaMesa || null;
    if (S.retrato && !fichaDoPersonagem(S.retrato.id)) fecharRetrato();
    S.audio = data.audio || null;
    if (tocador) { tocador.aplicar(S.audio); somMudou(); }
    carregarCena(data.cena);
    renderTudo();
    if (chatFixo() && chatFlutua()) encherChatFixo(); // o chat fixado no canto, com o registro que chegou
    renderRegistro();
    renderDefesas();
  }
  // caminho: por onde ele andou agora (o pedaço que dá para ver daqui).
  // saltou: o teleporte de uma região o levou (aparece lá, sem andar até lá).
  function guardarToken({ caminho, saltou, ...data }) {
    const atual = S.tokens.get(data.id);
    if (saltou) {
      S.tokens.set(data.id, { ...data, vx: data.x, vy: data.y, sx: data.x, sy: data.y, anda: null, surgiu: performance.now() });
      redesenhar();
      return;
    }
    // sx, sy: onde o servidor diz que o token está (a visão conta daí, não do lugar que o arrasto ainda não confirmou).
    const token = { ...data, vx: atual ? atual.vx : data.x, vy: atual ? atual.vy : data.y, sx: data.x, sy: data.y, anda: atual ? atual.anda : null, surgiu: atual ? atual.surgiu : performance.now() };
    // Um passo meu ainda vai a caminho do servidor: este evento é do passo anterior e não puxa o token de volta.
    if (atual && S.passosNoAr.get(data.id)) Object.assign(token, { x: atual.x, y: atual.y });
    // Arrastando este token agora: a posição na tela continua a do arrasto.
    S.tokens.set(data.id, token);
    andarAte(token, caminho);
    redesenhar();
  }
  // Leva o token na tela até o lugar dele, pelo caminho (sem ele, em linha reta), a uma velocidade constante. Quem já está a
  // caminho de lá continua (o próprio movimento, que o servidor confirmou).
  function andarAte(token, caminho = null) {
    const fim = CAM.chegada(token);
    if (token.dentro || (fim.x === token.x && fim.y === token.y)) return;
    if (window.mesaLuzTela.calmo()) { Object.assign(token, { vx: token.x, vy: token.y, anda: null }); return; }
    const alvo = { x: token.x, y: token.y };
    const resto = CAM.resto(token);
    let pontos = [...resto.slice(0, 1), alvo];
    if (caminho && caminho.length > 1) {
      const fimDoResto = resto[resto.length - 1];
      const emenda = Math.hypot(fimDoResto.x - caminho[0].x, fimDoResto.y - caminho[0].y) < 2;
      pontos = emenda ? [...resto, ...caminho.slice(1)] : caminho;
      // Apareceu no meio do caminho (saiu de trás de uma parede): surge ali.
      if (!emenda) token.surgiu = performance.now();
    }
    CAM.comecar(token, pontos, performance.now(), grade().tamanho, ritmoDe(token));
  }
  // O token dinâmico anda mais devagar, para o passo aparecer (mesa-arte.js).
  const ritmoDe = token => (token.arte ? window.mesaArte.ANDAR : undefined);
  // O token que saiu da vista anda até a borda do que se vê e some devagar.
  function tirarToken({ id, caminho }) {
    const token = S.tokens.get(id);
    S.tokens.delete(id);
    if (!token || window.mesaLuzTela.calmo()) return;
    if (caminho && caminho.length > 1) CAM.comecar(token, [...CAM.resto(token).slice(0, 1), ...caminho.slice(1)], performance.now(), grade().tamanho, ritmoDe(token));
    S.saindo.push({ token, fim: performance.now() + (token.anda ? token.anda.duracao : 0) });
    redesenhar();
  }
  // ---------------- Os andares (M27, onda 5; mesa-andares.js) ----------------
  // A cena guarda tudo, de todos os andares; a tela mostra o andar que se olha (S.andar), como os níveis do Foundry 14. As
  // listas da cena e os tokens dão só os do andar; todasDa(lista) e S.tokens.todos() dão os de todos.
  const AN = window.mesaAndares;
  const LISTAS_DO_ANDAR = ['paredes', 'luzes', 'tiles', 'notas', 'regioes', 'sons', 'desenhos', 'pontosNet', 'nevoa'];
  const noAndarVisto = item => !S.cena || !AN.varios(S.cena) || AN.andarDe(S.cena, item) === S.andar;
  const todasDa = lista => (S.cena ? (S.cena.todas ? S.cena.todas(lista) : S.cena[lista]) : null);
  class TokensDoAndar extends Map {
    todos() { return super.values(); }
    * entries() { for (const par of super.entries()) if (noAndarVisto(par[1])) yield par; }
    * values() { for (const [, token] of this.entries()) yield token; }
    * keys() { for (const [id] of this.entries()) yield id; }
    [Symbol.iterator]() { return this.entries(); }
    forEach(fn, este) { for (const [id, token] of this.entries()) fn.call(este, token, id, this); }
    get size() { return [...this.entries()].length; }
  }
  // As listas da cena com andares: guardam todas e dão as do andar (a mesma lista enquanto nada muda, para as contas que
  // guardam o resultado pela lista).
  function vestirAndares(cena) {
    if (!cena || !AN.varios(cena)) return;
    const guardadas = {};
    const vistas = {};
    for (const lista of LISTAS_DO_ANDAR) {
      guardadas[lista] = cena[lista];
      Object.defineProperty(cena, lista, {
        enumerable: true,
        configurable: true,
        get() {
          const todas = guardadas[lista];
          if (!todas) return todas;
          const chave = lista === 'nevoa' ? `${S.andar}|${todas.ativa}|${(todas.tracos || []).length}` : S.andar;
          const vista = vistas[lista];
          if (vista && vista.de === todas && vista.chave === chave) return vista.lista;
          const pronta = lista === 'nevoa' ? { ...todas, tracos: (todas.tracos || []).filter(noAndarVisto) } : todas.filter(noAndarVisto);
          vistas[lista] = { de: todas, chave, lista: pronta };
          return pronta;
        },
        set(valor) { guardadas[lista] = valor; }
      });
    }
    Object.defineProperty(cena, 'todas', { value: lista => guardadas[lista] });
  }
  const meusTokensTodos = () => [...S.tokens.todos()].filter(token => token.meu);
  // O andar ao abrir a cena: o jogador vê o do token dele (o escolhido, ou o primeiro); o mestre fica onde estava, ou vai
  // ao inicial.
  function andarAoAbrir(antes) {
    const cena = S.cena;
    if (!cena || !AN.varios(cena)) return '';
    if (S.andarPedido && AN.existe(cena, S.andarPedido)) { const pedido = S.andarPedido; S.andarPedido = null; return pedido; }
    if (!gm()) return AN.deQuemOlha(cena, meusTokensTodos(), S.selecionado);
    return AN.existe(cena, antes) ? antes : AN.inicial(cena);
  }
  // O mapa do andar que se olha e, por baixo, os dos andares que aparecem dele (na ordem dos andares, o de baixo primeiro).
  function fundoDoAndar() {
    const cena = S.cena;
    S.fundosDeBaixo = [];
    if (!cena) return null;
    if (!AN.varios(cena)) return cena.imagem ? midia(cena.imagem, cena.video, true) : null;
    const andar = cena.andares.find(item => item.id === S.andar) || cena.andares[0];
    const mapaDe = item => (item.imagem ? midia(item.imagem, item.video, true) : null);
    S.fundosDeBaixo = cena.andares.filter(item => item !== andar && (andar.ve || []).includes(item.id)).map(mapaDe).filter(Boolean);
    return mapaDe(andar);
  }
  // O explorado de cada andar: o que se viu aqui fica guardado ao trocar, e volta ao voltar.
  const exploradoDoAndar = () => (S.cena.explorados ? S.cena.explorados[S.andar] || null : S.cena.explorado);
  function guardarExploradoDoAndar() {
    const mapa = motorDaLuz.explorado();
    if (mapa && S.cena && S.cena.explorados && !S.como) S.cena.explorados[S.andar] = EXP.empacotar(mapa);
  }
  // Trocar o andar que se olha: o mapa, a névoa, a visão e as listas passam a ser as dele.
  function trocarAndar(id, { visao = true } = {}) {
    const cena = S.cena;
    if (!cena || !AN.varios(cena) || !AN.existe(cena, id) || id === S.andar) return;
    if (visao) guardarExploradoDoAndar();
    S.andar = id;
    if (S.selecionado && !noAndarVisto(S.tokens.get(S.selecionado))) S.selecionado = null;
    S.paredeSel = null; S.tileSel = null; S.luzSel = null; S.somSel = null; S.notaSel = null; S.pontoSel = null; S.regiaoSel = null; S.areaSel = null;
    S.fundo = fundoDoAndar();
    tocarSoDaCena();
    construirNevoa();
    if (visao) prepararVisao(false);
    renderTudo();
    desenharConfigCena(true);
    redesenhar();
  }
  // A cada quadro: o jogador olha o andar do token dele; o mestre acompanha o token escolhido que mudou de andar (a escada,
  // o teleporte) se estava olhando o andar de onde ele saiu.
  function conferirAndar() {
    const cena = S.cena;
    if (!cena || !AN.varios(cena) || S.como) return;
    if (!gm()) { trocarAndar(AN.deQuemOlha(cena, meusTokensTodos(), S.selecionado)); return; }
    const escolhido = S.selecionado && S.tokens.get(S.selecionado);
    const onde = escolhido ? AN.andarDe(cena, escolhido) : '';
    const antes = S.andarDoEscolhido;
    S.andarDoEscolhido = escolhido ? { id: escolhido.id, andar: onde } : null;
    if (escolhido && antes && antes.id === escolhido.id && antes.andar === S.andar && onde !== S.andar) trocarAndar(onde);
  }
  // Escolher o andar no topo: o mestre vai a ele; o jogador escolhe o primeiro token dele que está lá.
  function escolherAndar(id) {
    if (gm()) { trocarAndar(id); return; }
    const meu = meusTokensTodos().find(token => AN.andarDe(S.cena, token) === id);
    if (meu) { S.selecionado = meu.id; conferirAndar(); }
  }
  // Só tocam os vídeos desta cena (os de outra, guardados, param).
  function tocarSoDaCena() {
    const daCena = new Set([S.cena && S.cena.imagem, ...((S.cena && S.cena.andares) || []).map(andar => andar.imagem), ...((S.cena && S.cena.tiles) || []).map(tile => tile.imagem)].filter(Boolean));
    for (const [src, item] of S.imagens) {
      if (item.tagName !== 'VIDEO') continue;
      if (daCena.has(src)) item.play().catch(() => {}); else item.pause();
    }
  }
  function carregarCena(cena) {
    const mesma = S.cena && cena && S.cena.id === cena.id;
    if (mesma) guardarExploradoDoAndar();
    const exploradosAntes = mesma && S.cena.explorados;
    S.cena = cena ? { ...cena, tokens: undefined } : null;
    vestirAndares(S.cena);
    S.previaGrade = null;
    const antigos = S.tokens;
    S.tokens = new TokensDoAndar();
    for (const token of (cena && cena.tokens) || []) {
      const atual = mesma && antigos.get(token.id);
      S.tokens.set(token.id, { ...token, vx: atual ? atual.vx : token.x, vy: atual ? atual.vy : token.y, sx: token.x, sy: token.y, anda: atual ? atual.anda : null, surgiu: -Infinity });
    }
    if (!S.tokens.has(S.selecionado)) S.selecionado = null;
    // O andar (M27, onda 5): o que se viu em cada andar desde que a cena abriu continua (o servidor manda o que guardou).
    S.andar = andarAoAbrir(mesma ? S.andar : '');
    if (exploradosAntes && S.cena.explorados) for (const [andar, visto] of Object.entries(exploradosAntes)) if (visto && andar !== S.andar && S.cena.explorados[andar] !== undefined) S.cena.explorados[andar] = visto;
    if (S.selecionado && !noAndarVisto(S.tokens.get(S.selecionado))) S.selecionado = null;
    if (S.como && !(mesma && S.tokens.has(S.como.token))) { S.como = null; setTimeout(() => avisarModulos('visao.como', null), 0); }
    S.arrasto = null;
    S.saindo = [];
    S.nevoaLocal = [];
    S.fundo = fundoDoAndar();
    tocarSoDaCena();
    construirNevoa();
    prepararVisao(mesma);
    if (!mesma) { S.paredeSel = null; S.tileSel = null; S.luzSel = null; S.somSel = null; S.notaSel = null; S.pontoSel = null; S.netNo = null; }
    S.tilePrevia = null;
    S.luzPrevia = null;
    S.somPrevia = null;
    S.notaPrevia = null;
    S.pontoPrevia = null;
    renderNotaOpcoes();
    renderPontoOpcoes();
    atualizarNotaAberta();
    renderLuzOpcoes();
    renderParedeOpcoes();
    renderTileOpcoes();
    if (cena && (!mesma || S.cenaVista !== cena.id)) { S.cenaVista = cena.id; enquadrar(); }
    $('#vazio').hidden = Boolean(cena);
    $('#vazio').innerHTML = gm() ? '<div><b>Nenhuma cena aberta</b>Crie uma cena na aba Cena: com um mapa ou só com a grade.</div>' : '<div><b>Esperando o mestre</b>O mestre ainda não abriu uma cena.</div>';
    redesenhar();
  }

  // ---------------- Névoa ----------------
  // O mesmo que o servidor usa para decidir o que cada um vê: os traços em ordem, o último que cobre o ponto vale.
  function construirNevoa() {
    const cena = S.cena;
    if (!cena || !cena.nevoa || !cena.nevoa.ativa) { S.nevoaCanvas = null; return; }
    const escala = Math.min(1, 2048 / Math.max(cena.largura, cena.altura));
    const tela = S.nevoaCanvas || document.createElement('canvas');
    tela.width = Math.max(1, Math.round(cena.largura * escala));
    tela.height = Math.max(1, Math.round(cena.altura * escala));
    S.nevoaCanvas = tela;
    S.nevoaEscala = escala;
    const c = tela.getContext('2d');
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#040607';
    c.fillRect(0, 0, tela.width, tela.height);
    for (const traco of cena.nevoa.tracos) aplicarTraco(traco);
    for (const traco of S.nevoaLocal) aplicarTraco(traco);
    redesenhar();
  }
  function aplicarTraco(traco) {
    const tela = S.nevoaCanvas;
    if (!tela) return;
    const c = tela.getContext('2d');
    const e = S.nevoaEscala;
    if (traco.tudo) {
      if (traco.modo === 'revelar') c.clearRect(0, 0, tela.width, tela.height);
      return;
    }
    c.globalCompositeOperation = traco.modo === 'revelar' ? 'destination-out' : 'source-over';
    c.fillStyle = '#040607';
    c.beginPath();
    c.arc(traco.x * e, traco.y * e, traco.r * e, 0, Math.PI * 2);
    c.fill();
    c.globalCompositeOperation = 'source-over';
  }
  function receberNevoa(tracos) {
    todasDa('nevoa').tracos.push(...tracos);
    // Os meus traços voltam pelo servidor: saem da fila local (a ordem é a do envio).
    S.nevoaLocal.splice(0, Math.min(S.nevoaLocal.length, tracos.length));
    construirNevoa();
  }
  // A mesma conta do servidor: vale o último traço que cobre o ponto.
  function nevoaMostra(x, y) {
    const nevoa = S.cena && S.cena.nevoa;
    if (!nevoa || !nevoa.ativa) return true;
    let mostra = false;
    for (const traco of nevoa.tracos) if (traco.tudo || (x - traco.x) ** 2 + (y - traco.y) ** 2 <= traco.r ** 2) mostra = traco.modo === 'revelar';
    return mostra;
  }

  // ---------------- Luz e visão ----------------
  // Com a visão ligada, o jogador vê o que os tokens dele veem (mesa-visao.js, a mesma conta do servidor, que nem manda
  // os tokens fora da vista). Sem a luz global, cada token vê o alcance dele e o que uma luz ilumina. O que ele já viu
  // fica na penumbra: quem guarda é o servidor, por conta (mesa-nevoa.js), e o mestre manda esquecer. O desenho da luz, da escuridão e da vista está em mesa-luz-tela.js.
  const VIS = window.mesaVisao;
  const CAM = window.mesaCaminho;
  const EXP = window.mesaExplorado;
  const motorDaLuz = window.mesaLuzTela.novo();
  let vezesPreparada = 0;
  // O explorado que ficava neste navegador (até 2026-12) agora é do servidor: sai daqui.
  try { for (const chave of Object.keys(localStorage)) if (/^mesa:(explorado|visto):/.test(chave)) localStorage.removeItem(chave); } catch { /* sem armazenamento */ }
  const luzDaCena = () => (S.cena && S.cena.luz) || { global: true, escuridao: 0 };
  const metrosEmPx = metros => (Number(metros) || 0) / (grade().metros || 2) * grade().tamanho;
  // O mestre vê tudo, menos no "ver como" (mesa-ver-como.js): aí o mapa aparece com os olhos de um token.
  const verTudo = () => gm() && !S.como;
  const usaVisao = () => Boolean(S.cena && S.cena.visao && !verTudo());
  const ehOlho = token => (S.como ? S.como.ids.has(token.id) : token.meu);
  // data: { token, explorado } do servidor, ou null para voltar a ver tudo.
  function verComo(data) {
    const token = data && S.tokens.get(data.token);
    if (token && S.cena && AN.varios(S.cena)) trocarAndar(AN.andarDe(S.cena, token), { visao: false });
    S.como = token ? { token: token.id, nome: nomeCurto(token.nome), ids: new Set(window.mesaVerComo.olhosDe([...S.tokens.values()], token)), explorado: data.explorado || null } : null;
    prepararVisao();
    avisarModulos('visao.como', data);
    redesenhar();
  }
  // Os tokens e as notas que os olhos escolhidos veem agora (null: sem o "ver como", tudo). A conta só roda quando algo muda.
  let vistosDe = {};
  function vistosAgora() {
    if (!S.como) return null;
    const { cena } = S;
    const tokens = [...S.tokens.values()];
    const chave = JSON.stringify([S.como.token, S.visao.numero, S.visao.versao, tokens.map(token => [token.id, token.x, token.y, token.tamanho, token.escondido]), cena.nevoa && cena.nevoa.ativa && cena.nevoa.tracos.length, ambiente(), notasDaCena().map(nota => [nota.id, nota.x, nota.y, nota.mostrar])]);
    if (vistosDe.chave !== chave || vistosDe.paredes !== cena.paredes) {
      vistosDe = { chave, paredes: cena.paredes, ids: window.mesaVerComo.vistos({ VIS, visao: cena.visao, olhos: olhos(), ids: S.como.ids, paredes: cena.paredes || [], ambiente: ambiente(), quadrado: grade().tamanho, nevoaMostra }, { tokens, notas: notasDaCena() }) };
    }
    return vistosDe.ids;
  }
  function prepararVisao(mesma = false) {
    vezesPreparada += 1;
    S.visao = { versao: 0, numero: vezesPreparada };
    S.luzQuer = 0;
    if (!mesma) motorDaLuz.esquecer();
    // O mestre no "ver como" já abriu o explorado quando pediu: a cena que volta igual não o apaga.
    if (!usaVisao() || (S.como && mesma)) return;
    motorDaLuz.abrirExplorado(S.como ? S.como.explorado : exploradoDoAndar(), S.cena.largura, S.cena.altura);
  }
  // Os olhos: os tokens do jogador, onde o servidor diz que estão, com o alcance da visão em px.
  // escuro: a visão no escuro (o mestre ligou, ou o Low Light / IR / UV), a única que enxerga dentro da treva.
  const enxergaNoEscuro = token => Boolean(token.visao && token.visao.modo === 'escuro');
  const olhos = () => [...S.tokens.values()].filter(ehOlho).map(token => ({ x: token.sx ?? token.x, y: token.sy ?? token.y, alcance: metrosEmPx(token.alcance ?? 30), ...(enxergaNoEscuro(token) ? { escuro: true } : {}) }));
  const luzesDaVista = () => ((S.cena && S.cena.luzes) || []).filter(luz => verTudo() || !luz.escondido);
  // Como o servidor (mesa-api.js ambienteDe): as luzes e, à parte, as trevas.
  function ambiente() {
    const todas = luzesDaVista();
    const trevas = todas.filter(luz => luz.trevas).map(luz => ({ x: luz.x, y: luz.y, raio: Math.max(luz.claro, luz.penumbra) }));
    const luzes = todas.filter(luz => !luz.trevas).map(luz => ({ x: luz.x, y: luz.y, raio: Math.max(luz.claro, luz.penumbra), ...(luz.angulo ? { angulo: luz.angulo, direcao: luz.direcao } : {}) }));
    return { global: luzDaCena().global, luzes, ...(trevas.length ? { trevas } : {}) };
  }
  // Os olhos para desenhar: onde o token aparece na tela (a vista anda com ele), e não onde ele vai chegar.
  const olhosNaTela = () => [...S.tokens.values()].filter(ehOlho).map(token => {
    const parado = (token.sx ?? token.x) !== token.x || (token.sy ?? token.y) !== token.y;
    return { x: parado ? token.sx : token.vx, y: parado ? token.sy : token.vy, alcance: metrosEmPx(token.alcance ?? 30), escuro: enxergaNoEscuro(token) };
  });
  // As luzes para desenhar: a que o mestre está arrastando, no lugar do arrasto; a de um token, andando com ele.
  function luzesNaTela() {
    const usadas = new Set();
    return luzesDaVista().map(original => {
      const luz = original.id ? luzVista(original) : original;
      let { x, y } = luz;
      let chave = luz.id || `c:${x},${y}`;
      let andando = luz !== original;
      if (luz.token) {
        const token = [...S.tokens.values()].find(item => item.sx === x && item.sy === y && !usadas.has(`t:${item.id}`));
        chave = token ? `t:${token.id}` : `t:${x},${y}`;
        if (token) { andando = token.vx !== x || token.vy !== y; x = token.vx; y = token.vy; }
      }
      while (usadas.has(chave)) chave += '+';
      usadas.add(chave);
      return { ...luz, x, y, chave, andando, semente: ((original.x * 73 + original.y * 151) % 997) / 997 };
    });
  }
  function desenharLuz(agora) {
    const cena = S.cena;
    if (!S.visao) return;
    S.luzEm = agora;
    S.luzQuer = motorDaLuz.desenhar({
      ctx, vista: S.vista, dpr: S.dpr, versao: `${S.visao.numero}:${S.visao.versao}`, luzes: luzesNaTela(), escuridao: luzDaCena().escuridao || 0,
      global: luzDaCena().global, mestre: verTudo(), olhos: usaVisao() ? olhosNaTela() : null,
      cena: { largura: cena.largura, altura: cena.altura, margem: margem(), quadrado: grade().tamanho, paredes: cena.paredes || [] }
    }, agora);
  }
  function esquecerExplorado() {
    if (usaVisao()) motorDaLuz.abrirExplorado(null, S.cena.largura, S.cena.altura);
    redesenhar();
  }
  function desenharAvisoDaVisao(px) {
    if (!usaVisao() || [...S.tokens.values()].some(ehOlho)) return;
    const meio = meioLivre();
    rotulo('Nenhum token seu nesta cena: você vê só o que já explorou.', meio.x, meio.y, px, { tamanho: 13 });
  }

  // Portas: o ícone no meio da porta. O jogador vê (e abre) a porta que um token dele vê; o mestre vê todas, também
  // as secretas, e tranca com Shift.
  const meioDe = parede => ({ x: (parede.c[0] + parede.c[2]) / 2, y: (parede.c[1] + parede.c[3]) / 2 });
  const ladoDaPorta = () => Math.max(grade().tamanho * 0.3, 16 / S.vista.escala);
  let portasVistas = {};
  function portasVisiveis() {
    const cena = S.cena;
    if (!cena) return [];
    // A porta secreta (2), só o mestre.
    const portas = (cena.paredes || []).filter(parede => parede.porta && (verTudo() || parede.porta !== 2));
    if (verTudo()) return portas;
    const meus = olhos();
    const luz = ambiente();
    // A conta só roda quando algo muda (um olho, uma porta, uma luz, a névoa), e não a cada quadro.
    const chave = JSON.stringify([S.visao && S.visao.numero, S.visao && S.visao.versao, meus, luz, cena.nevoa && cena.nevoa.ativa && cena.nevoa.tracos.length]);
    if (portasVistas.chave === chave && portasVistas.de === cena.paredes) return portasVistas.lista;
    // O meio da porta fica na própria porta: ela não tapa a si mesma (encostar não conta).
    const lista = portas.filter(porta => {
      const meio = meioDe(porta);
      if (!nevoaMostra(meio.x, meio.y)) return false;
      return !cena.visao || VIS.pontoVisto(meus, meio, cena.paredes, luz);
    });
    portasVistas = { chave, de: cena.paredes, lista };
    return lista;
  }
  function portaEm(ponto) {
    const lado = ladoDaPorta();
    return portasVisiveis().find(porta => { const meio = meioDe(porta); return Math.abs(ponto.x - meio.x) <= lado / 2 && Math.abs(ponto.y - meio.y) <= lado / 2; }) || null;
  }
  function desenharPortas(px) {
    const lado = ladoDaPorta();
    for (const porta of portasVisiveis()) {
      const { x, y } = meioDe(porta);
      const cor = porta.porta === 2 ? '#8f7bff' : porta.estado === 2 ? '#ff3158' : porta.estado === 1 ? '#57e389' : '#00ffd2';
      ctx.fillStyle = 'rgba(11, 13, 15, .88)';
      ctx.fillRect(x - lado / 2, y - lado / 2, lado, lado);
      ctx.lineWidth = Math.max(2 * px, lado * 0.08);
      ctx.strokeStyle = cor;
      ctx.strokeRect(x - lado / 2, y - lado / 2, lado, lado);
      // A folha da porta: fechada, cheia; aberta, girada para fora do batente.
      const f = lado * 0.22;
      ctx.fillStyle = cor;
      if (porta.estado === 1) {
        ctx.beginPath();
        ctx.moveTo(x - f, y + f * 1.4); ctx.lineTo(x - f, y - f * 1.4); ctx.lineTo(x + f * 0.9, y - f * 0.9); ctx.lineTo(x + f * 0.9, y + f * 1.8);
        ctx.closePath();
        ctx.lineWidth = Math.max(1.5 * px, lado * 0.06);
        ctx.stroke();
      } else {
        ctx.fillRect(x - f, y - f * 1.4, f * 2, f * 2.8);
      }
      if (porta.estado === 2) {
        ctx.fillStyle = '#0b0d0f';
        ctx.beginPath();
        ctx.arc(x, y - f * 0.2, f * 0.38, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(x - f * 0.14, y - f * 0.2, f * 0.28, f * 0.9);
      }
    }
  }

  // ---------------- Paredes (mestre) ----------------
  // Os tipos que a ferramenta desenha, com os números do Foundry.
  const TIPOS_DE_PAREDE = {
    parede: { porta: 0, visao: 20, movimento: 20 },
    porta: { porta: 1, visao: 20, movimento: 20 },
    secreta: { porta: 2, visao: 20, movimento: 20 },
    janela: { porta: 0, visao: 0, movimento: 20 },
    limitada: { porta: 0, visao: 10, movimento: 20 }
  };
  function tipoDaParede(parede) {
    if (parede.porta === 1) return 'porta';
    if (parede.porta === 2) return 'secreta';
    if (!parede.visao) return 'janela';
    return parede.visao < 20 ? 'limitada' : 'parede';
  }
  const CORES_DE_PAREDE = { parede: '#f1f0df', porta: '#00ffd2', secreta: '#8f7bff', janela: '#4dd0ff', limitada: '#f8ef02' };
  function distanciaAoSegmento(p, parede) {
    const [x1, y1, x2, y2] = parede.c;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.x - (x1 + t * dx), p.y - (y1 + t * dy));
  }
  function paredeEm(ponto) {
    let melhor = null;
    let menor = 9 / S.vista.escala;
    for (const parede of (S.cena && S.cena.paredes) || []) {
      const d = distanciaAoSegmento(ponto, parede);
      if (d <= menor) { menor = d; melhor = parede; }
    }
    return melhor;
  }
  // A ponta da parede gruda numa ponta que já existe (fecha o canto) ou na grade, de meio em meio quadrado. Shift solta.
  function encaixarParede(ponto, solto) {
    if (solto) return dentro(ponto);
    const raio = 12 / S.vista.escala;
    for (const parede of S.cena.paredes || []) {
      for (let i = 0; i < 2; i += 1) {
        const p = { x: parede.c[i * 2], y: parede.c[i * 2 + 1] };
        if (Math.hypot(p.x - ponto.x, p.y - ponto.y) <= raio) return p;
      }
    }
    const g = grade();
    if (g.tipo === 'nenhuma') return dentro(ponto);
    const meio = g.tamanho / 2;
    return dentro({ x: (g.x || 0) + Math.round((ponto.x - (g.x || 0)) / meio) * meio, y: (g.y || 0) + Math.round((ponto.y - (g.y || 0)) / meio) * meio });
  }
  function desenharParedes(px) {
    const linha = (c, cor, largura, tracejado) => {
      ctx.beginPath();
      ctx.moveTo(c[0], c[1]);
      ctx.lineTo(c[2], c[3]);
      ctx.setLineDash(tracejado ? [8 * px, 6 * px] : []);
      ctx.strokeStyle = 'rgba(11, 13, 15, .85)';
      ctx.lineWidth = largura + 3 * px;
      ctx.stroke();
      ctx.strokeStyle = cor;
      ctx.lineWidth = largura;
      ctx.stroke();
      ctx.setLineDash([]);
    };
    for (const parede of S.cena.paredes || []) {
      const tipo = tipoDaParede(parede);
      const escolhida = S.paredeSel === parede.id;
      linha(parede.c, escolhida ? '#f8ef02' : CORES_DE_PAREDE[tipo], (escolhida ? 5 : 3) * px, tipo === 'janela' || tipo === 'limitada' || (parede.porta && parede.estado === 1));
      for (let i = 0; i < 2; i += 1) {
        ctx.beginPath();
        ctx.arc(parede.c[i * 2], parede.c[i * 2 + 1], 3.5 * px, 0, Math.PI * 2);
        ctx.fillStyle = escolhida ? '#f8ef02' : CORES_DE_PAREDE[tipo];
        ctx.fill();
      }
    }
    if (gesto && gesto.tipo === 'parede' && gesto.moveu) linha([gesto.a.x, gesto.a.y, gesto.b.x, gesto.b.y], CORES_DE_PAREDE[S.paredeTipo], 4 * px, false);
  }
  function renderParedeOpcoes() {
    const caixa = $('#paredes-escolhida');
    const parede = S.paredeSel && S.cena && (S.cena.paredes || []).find(item => item.id === S.paredeSel);
    if (!parede) { S.paredeSel = null; caixa.hidden = true; caixa.innerHTML = ''; return; }
    const tipo = tipoDaParede(parede);
    caixa.hidden = false;
    const som = SM.somDa(parede);
    const somDaParede = [[20, 'Segura o som'], [10, 'O som passa por uma, não por duas'], [0, 'O som passa']];
    caixa.innerHTML = `<span>Escolhida</span><select id="parede-tipo" aria-label="Tipo da parede">${Object.keys(TIPOS_DE_PAREDE).map(nome => `<option value="${nome}"${nome === tipo ? ' selected' : ''}>${{ parede: 'Parede', porta: 'Porta', secreta: 'Porta secreta', janela: 'Janela (vê, não passa)', limitada: 'Limitada (vê através de uma)' }[nome]}</option>`).join('')}</select><select id="parede-som" aria-label="O som na parede" title="Os sons com lugar (S): se esta parede segura o som">${somDaParede.map(([valor, nome]) => `<option value="${valor}"${valor === som || (valor === 20 && som > 20) ? ' selected' : ''}>${nome}</option>`).join('')}</select><button class="botao vazado pequeno" type="button" data-parede-apagar>Apagar</button>`;
  }
  // ---------------- Luzes (mestre) ----------------
  // As luzes do cenário (as dos tokens andam com eles e mudam no cartão). O mestre recebe a luz com o id e os metros.
  const luzesDoCenario = () => ((S.cena && S.cena.luzes) || []).filter(luz => luz.id);
  const luzVista = luz => (S.luzPrevia && S.luzPrevia.id === luz.id ? { ...luz, ...S.luzPrevia } : luz);
  const luzEscolhida = () => luzesDoCenario().find(luz => luz.id === S.luzSel) || null;
  const raioDoIcone = () => 11 / S.vista.escala;
  const luzEm = ponto => [...luzesDoCenario()].reverse().find(luz => { const l = luzVista(luz); return Math.hypot(ponto.x - l.x, ponto.y - l.y) <= raioDoIcone() * 1.4; }) || null;
  function desenharLuzes(px) {
    for (const original of luzesDoCenario()) {
      const luz = luzVista(original);
      const escolhida = S.luzSel === luz.id;
      const r = raioDoIcone();
      if (escolhida) {
        ctx.setLineDash([6 * px, 5 * px]);
        ctx.lineWidth = 1.5 * px;
        ctx.strokeStyle = 'rgba(248, 239, 2, .8)';
        const cone = VIS.emCone(luz);
        const meio = ((luz.direcao || 0) + 90) * Math.PI / 180;
        const meia = (cone ? luz.angulo : 360) * Math.PI / 360;
        for (const raio of [luz.claro, luz.penumbra]) if (raio > 0) { ctx.beginPath(); if (cone) ctx.moveTo(luz.x, luz.y); ctx.arc(luz.x, luz.y, raio, meio - meia, meio + meia); if (cone) ctx.closePath(); ctx.stroke(); }
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.arc(luz.x, luz.y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(11, 13, 15, .88)';
      ctx.fill();
      ctx.lineWidth = 2 * px;
      ctx.strokeStyle = escolhida ? '#f8ef02' : luz.trevas ? '#9b8cff' : (luz.cor || '#f1f0df');
      if (luz.escondido) ctx.setLineDash([4 * px, 3 * px]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (luz.trevas) {
        ctx.beginPath();
        ctx.arc(luz.x, luz.y, r * 0.55, 0, Math.PI * 2);
        ctx.fillStyle = '#000';
        ctx.fill();
        ctx.lineWidth = 1.5 * px;
        ctx.stroke();
        continue;
      }
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = i * Math.PI / 4;
        ctx.moveTo(luz.x + Math.cos(a) * r * 0.3, luz.y + Math.sin(a) * r * 0.3);
        ctx.lineTo(luz.x + Math.cos(a) * r * 0.68, luz.y + Math.sin(a) * r * 0.68);
      }
      ctx.lineWidth = 1.5 * px;
      ctx.stroke();
    }
  }
  // A barra: os números da luz escolhida, ou os da próxima luz que o clique põe.
  function renderLuzOpcoes() {
    const luz = luzEscolhida();
    if (!luz) S.luzSel = null;
    $('#luz-titulo').textContent = luz ? 'Luz escolhida' : 'Clique no mapa para pôr uma luz';
    $('#luz-escolhida').hidden = !luz;
    if (!luz || $('#luzes-opcoes').contains(document.activeElement)) return;
    $('#luz-claro').value = luz.metros.claro;
    $('#luz-penumbra').value = luz.metros.penumbra;
    $('#luz-sem-cor').checked = !luz.cor;
    if (luz.cor) $('#luz-cor').value = luz.cor;
    $('#luz-escondida').checked = Boolean(luz.escondido);
    $('#luz-trevas').checked = Boolean(luz.trevas);
    $('#luz-intensidade').value = luz.intensidade ?? 0.5;
    $('#luz-angulo').value = luz.angulo || 360;
    $('#luz-direcao').value = luz.direcao || 0;
    $('#luz-animacao').value = luz.animacao || '';
    $('#luz-velocidade').value = luz.velocidade || 5;
    mostrarIntensidade();
    mostrarTrevas();
  }
  // A treva não tem cor, força nem cone: os campos deles ficam desligados.
  function mostrarTrevas() {
    const trevas = $('#luz-trevas').checked;
    for (const id of ['luz-cor', 'luz-sem-cor', 'luz-intensidade', 'luz-angulo', 'luz-direcao']) $(`#${id}`).disabled = trevas;
  }
  const mostrarIntensidade = () => { $('#luz-intensidade-valor').textContent = `${Math.round(Number($('#luz-intensidade').value) * 100)}%`; };
  const luzDoFormulario = () => ({ claro: Number($('#luz-claro').value) || 0, penumbra: Number($('#luz-penumbra').value) || 0, cor: $('#luz-sem-cor').checked ? null : $('#luz-cor').value,
    intensidade: Number($('#luz-intensidade').value), angulo: Number($('#luz-angulo').value) || 360, direcao: Number($('#luz-direcao').value) || 0, animacao: $('#luz-animacao').value, velocidade: Number($('#luz-velocidade').value) || 5,
    trevas: $('#luz-trevas').checked });
  function apagarLuzEscolhida() {
    const luz = luzEscolhida();
    if (!luz || !confirm('Apagar esta luz?')) return;
    S.luzSel = null;
    renderLuzOpcoes();
    op('luz.apagar', { luz: luz.id }).catch(() => {});
  }

  // ---------------- Os sons com lugar (M27, onda 4; mestre) ----------------
  // O som que toca num ponto do mapa para quem está perto (mesa-som.js faz a conta; mesa-som-tela.js toca). O mestre põe,
  // escolhe, move e apaga pela ferramenta Sons (S); o jogador não vê nada no mapa: só ouve.
  const SM = window.mesaSom;
  const sonsDaCena = () => (S.cena && S.cena.sons) || [];
  const somVisto = som => (S.somPrevia && S.somPrevia.id === som.id ? { ...som, ...S.somPrevia } : som);
  const somEscolhido = () => sonsDaCena().find(som => som.id === S.somSel) || null;
  const somEm = ponto => [...sonsDaCena()].reverse().find(som => { const s = somVisto(som); return Math.hypot(ponto.x - s.x, ponto.y - s.y) <= raioDoIcone() * 1.4; }) || null;
  // Os arquivos de áudio da biblioteca (as músicas enviadas das playlists) e os enviados aqui, sem repetir.
  S.sonsEnviados = [];
  const midiaDaUrl = url => decodeURIComponent((String(url || '').split('/api/mesa/midia/')[1] || '').split('?')[0]);
  function arquivosDeSom() {
    const vistos = new Map();
    for (const item of S.sonsEnviados) vistos.set(item.midia, item.nome);
    for (const playlist of (S.audio && S.audio.playlists) || []) for (const faixa of playlist.faixas || []) { const midia = midiaDaUrl(faixa.url); if (midia && !vistos.has(midia)) vistos.set(midia, faixa.nome); }
    for (const som of sonsDaCena()) if (som.midia && !vistos.has(som.midia)) vistos.set(som.midia, som.nome || 'O arquivo de um som da cena');
    return [...vistos.entries()];
  }
  function desenharSons(px) {
    const r = raioDoIcone();
    for (const original of sonsDaCena()) {
      const som = somVisto(original);
      const escolhido = S.somSel === som.id;
      const raio = metrosEmPx(som.raio);
      // O alcance: o do escolhido, recortado pelas paredes que seguram o som (o que ouve de fato); os outros, o círculo.
      if (escolhido && som.paredes !== false && (S.cena.paredes || []).length) {
        const area = VIS.poligono(S.cena.paredes, som, S.cena.largura, S.cena.altura, margem(), { tipo: SM.SOM, raio });
        ctx.save();
        ctx.beginPath();
        ctx.arc(som.x, som.y, raio, 0, Math.PI * 2);
        ctx.clip();
        ctx.beginPath();
        area.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = 'rgba(0, 240, 255, .16)';
        ctx.fill();
        ctx.restore();
      } else if (escolhido) {
        ctx.beginPath();
        ctx.arc(som.x, som.y, raio, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 240, 255, .16)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(som.x, som.y, raio, 0, Math.PI * 2);
      ctx.setLineDash([6 * px, 5 * px]);
      ctx.lineWidth = (escolhido ? 1.8 : 1) * px;
      ctx.strokeStyle = escolhido ? 'rgba(248, 239, 2, .85)' : som.escondido ? 'rgba(160, 160, 160, .45)' : 'rgba(0, 240, 255, .45)';
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(som.x, som.y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(11, 13, 15, .88)';
      ctx.fill();
      ctx.lineWidth = 2 * px;
      ctx.strokeStyle = escolhido ? '#f8ef02' : som.escondido ? '#8a8a8a' : '#00f0ff';
      if (som.escondido) ctx.setLineDash([4 * px, 3 * px]);
      ctx.stroke();
      ctx.setLineDash([]);
      // O alto-falante: a caixa e duas ondas.
      ctx.beginPath();
      ctx.moveTo(som.x - r * 0.5, som.y - r * 0.2);
      ctx.lineTo(som.x - r * 0.25, som.y - r * 0.2);
      ctx.lineTo(som.x + r * 0.05, som.y - r * 0.45);
      ctx.lineTo(som.x + r * 0.05, som.y + r * 0.45);
      ctx.lineTo(som.x - r * 0.25, som.y + r * 0.2);
      ctx.lineTo(som.x - r * 0.5, som.y + r * 0.2);
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(som.x + r * 0.05, som.y, r * 0.35, -0.8, 0.8);
      ctx.moveTo(som.x + r * 0.05 + Math.cos(-0.8) * r * 0.6, som.y + Math.sin(-0.8) * r * 0.6);
      ctx.arc(som.x + r * 0.05, som.y, r * 0.6, -0.8, 0.8);
      ctx.lineWidth = 1.4 * px;
      ctx.stroke();
    }
  }
  // A barra: o que o próximo som leva, ou o escolhido.
  function renderSomOpcoes() {
    const som = somEscolhido();
    if (!som) S.somSel = null;
    $('#som-titulo').textContent = som ? 'Som escolhido' : 'Clique no mapa para pôr um som';
    $('#som-escolhido').hidden = !som;
    if ($('#sons-opcoes').contains(document.activeElement)) return;
    const arquivos = arquivosDeSom();
    const atual = som ? som.midia : $('#som-midia').value;
    $('#som-midia').innerHTML = arquivos.length ? arquivos.map(([midia, nome]) => `<option value="${esc(midia)}">${esc(nome)}</option>`).join('') : '<option value="">Nenhum ainda: envie um áudio</option>';
    if (atual && arquivos.some(([midia]) => midia === atual)) $('#som-midia').value = atual;
    if (!som) return;
    $('#som-nome').value = som.nome || '';
    $('#som-raio').value = som.raio;
    $('#som-volume').value = som.volume ?? 0.5;
    $('#som-paredes').checked = som.paredes !== false;
    $('#som-suave').checked = som.suave !== false;
    $('#som-repetir').checked = som.repetir !== false;
    $('#som-escuro-min').value = som.escuro ? som.escuro.min : 0;
    $('#som-escuro-max').value = som.escuro ? som.escuro.max : 1;
    $('#som-escondido').checked = Boolean(som.escondido);
    mostrarVolumeDoSom();
  }
  const mostrarVolumeDoSom = () => { $('#som-volume-valor').textContent = `${Math.round(Number($('#som-volume').value) * 100)}%`; };
  const somDoFormulario = () => ({ midia: $('#som-midia').value, nome: $('#som-nome').value.trim(), raio: Number($('#som-raio').value) || 10, volume: Number($('#som-volume').value),
    paredes: $('#som-paredes').checked, suave: $('#som-suave').checked, repetir: $('#som-repetir').checked,
    escuro: { min: Number($('#som-escuro-min').value) || 0, max: $('#som-escuro-max').value === '' ? 1 : Number($('#som-escuro-max').value) } });
  function porSom(ponto) {
    const campos = somDoFormulario();
    if (!campos.midia) { aviso('Escolha o arquivo do som (ou envie um áudio) antes de pôr no mapa.', 'erro'); return; }
    const nome = campos.nome || (arquivosDeSom().find(([midia]) => midia === campos.midia) || [])[1] || '';
    op('som.criar', { cena: S.cena.id, som: { ...campos, nome, x: Math.round(ponto.x), y: Math.round(ponto.y) } }).then(({ resultado }) => { S.somSel = resultado.som; renderSomOpcoes(); redesenhar(); }).catch(() => {});
  }
  function apagarSomEscolhido() {
    const som = somEscolhido();
    if (!som || !confirm(`Apagar o som "${som.nome || 'sem nome'}"?`)) return;
    S.somSel = null;
    renderSomOpcoes();
    op('som.apagar', { som: som.id }).catch(() => {});
  }

  // ---------------- Notas no mapa ----------------
  // Um alfinete no mapa que abre um handout (o título, a imagem, o texto) e, se tiver, uma página da wiki. O mestre põe e
  // muda pela ferramenta Notas (J); o jogador só recebe as que pode ver (o servidor decide) e abre com um clique.
  const notasDaCena = () => (S.cena && S.cena.notas) || [];
  const notaNaTela = nota => (S.notaPrevia && S.notaPrevia.id === nota.id ? { ...nota, ...S.notaPrevia } : nota);
  const raioDaNota = () => 13 / S.vista.escala;
  const notaEm = ponto => [...notasDaCena()].reverse().find(nota => { const n = notaNaTela(nota); return Math.hypot(ponto.x - n.x, ponto.y - n.y) <= raioDaNota() * 1.3; }) || null;
  const notaEscolhida = () => notasDaCena().find(nota => nota.id === S.notaSel) || null;
  // ---------------- Áreas e desenhos (M19) ----------------
  // Como os Measured Templates e os Drawings do Foundry: o círculo (a explosão), o cone, a linha, o retângulo e o traço
  // livre. Todos na cena veem (o escondido do mestre, só ele); quem fez muda e apaga. A área escolhida mostra quem está
  // dentro (o centro do token). As contas são as do mesa-areas.js.
  const MA = window.MesaAreas;
  // ---------------- As regiões (M27) ----------------
  const RG = window.MesaRegioes;
  const regioesDaCena = () => (S.cena && S.cena.regioes) || [];
  const regiaoEscolhida = () => regioesDaCena().find(regiao => regiao.id === S.regiaoSel) || null;
  // A região como aparece agora: com o arrasto do mestre.
  function regiaoVista(regiao) {
    const movida = S.regiaoMovida && S.regiaoMovida.id === regiao.id ? S.regiaoMovida : null;
    if (!movida) return regiao;
    return { ...regiao, formas: regiao.formas.map(forma => (forma.tipo === 'poligono' ? { ...forma, pontos: forma.pontos.map(([x, y]) => [x + movida.dx, y + movida.dy]) } : { ...forma, x: forma.x + movida.dx, y: forma.y + movida.dy })) };
  }
  const regiaoEm = ponto => [...regioesDaCena()].reverse().find(regiao => RG.contem(regiao, ponto)) || null;
  function novaFormaDeRegiao(forma, a, b) {
    if (forma === 'circulo') return { tipo: 'circulo', x: Math.round(a.x), y: Math.round(a.y), raio: Math.round(Math.hypot(b.x - a.x, b.y - a.y)) };
    return { tipo: 'retangulo', x: Math.round(Math.min(a.x, b.x)), y: Math.round(Math.min(a.y, b.y)), w: Math.round(Math.abs(b.x - a.x)), h: Math.round(Math.abs(b.y - a.y)) };
  }
  const desenhosDaCena = () => (S.cena && S.cena.desenhos) || [];

  // ---------------- O grupo do Construir (M27, onda 3) ----------------
  // Como no Foundry, nas camadas do Construir (paredes, luzes, tiles, notas, regiões, áreas): Ctrl+arrastar no vazio escolhe
  // as que têm o centro no retângulo; Ctrl+clique soma e tira; arrastar uma das escolhidas move todas; Delete tira todas da
  // cena; Esc (ou um clique sem Ctrl) solta. Só o mestre. O servidor faz cada uma pela operação dela (mesa-gestos-servidor.js).
  const CAMADA_DA_FERRAMENTA = { paredes: 'paredes', luzes: 'luzes', sons: 'sons', tiles: 'tiles', notas: 'notas', regioes: 'regioes', areas: 'desenhos' };
  const NOME_DA_CAMADA = { paredes: ['parede', 'paredes'], luzes: ['luz', 'luzes'], sons: ['som', 'sons'], tiles: ['tile', 'tiles'], notas: ['nota', 'notas'], regioes: ['região', 'regiões'], desenhos: ['área', 'áreas'] };
  S.grupo = { lista: null, ids: new Set() };
  const camadaDaFerramenta = () => (gm() && S.cena && Object.hasOwn(CAMADA_DA_FERRAMENTA, S.ferramenta) ? CAMADA_DA_FERRAMENTA[S.ferramenta] : null);
  const itensDaCamada = lista => ({ paredes: (S.cena && S.cena.paredes) || [], luzes: luzesDoCenario(), sons: sonsDaCena(), tiles: (S.cena && S.cena.tiles) || [], notas: notasDaCena(), regioes: regioesDaCena(), desenhos: desenhosDaCena() }[lista] || []);
  const contarDaCamada = (lista, n) => `${n} ${NOME_DA_CAMADA[lista][n === 1 ? 0 : 1]}`;
  function itemDaCamadaEm(lista, ponto) {
    if (lista === 'paredes') return paredeEm(ponto);
    if (lista === 'luzes') return luzEm(ponto);
    if (lista === 'sons') return somEm(ponto);
    if (lista === 'tiles') return tileEm(ponto);
    if (lista === 'notas') return notaEm(ponto);
    if (lista === 'regioes') return regiaoEm(ponto);
    return [...desenhosDaCena()].reverse().find(desenho => MA.acerta(desenho, ponto, 6 / S.vista.escala)) || null;
  }
  // A caixa de cada coisa, em px da cena (o centro dela decide o retângulo; o contorno amarelo mostra a escolha).
  function caixaDoItem(lista, item) {
    const dosPontos = pontos => ({ x0: Math.min(...pontos.map(p => p.x)), y0: Math.min(...pontos.map(p => p.y)), x1: Math.max(...pontos.map(p => p.x)), y1: Math.max(...pontos.map(p => p.y)) });
    if (lista === 'paredes') return dosPontos([{ x: item.c[0], y: item.c[1] }, { x: item.c[2], y: item.c[3] }]);
    if (lista === 'tiles') return { x0: item.x, y0: item.y, x1: item.x + item.largura, y1: item.y + item.altura };
    if (lista === 'regioes') return RG.caixa(item) || { x0: 0, y0: 0, x1: 0, y1: 0 };
    if (lista === 'desenhos') return dosPontos(item.tipo === 'livre' ? (item.pontos || []).map(([x, y]) => ({ x, y })) : MA.contorno(item, 16));
    const raio = lista === 'luzes' || lista === 'sons' ? raioDoIcone() : raioDaNota();
    return { x0: item.x - raio, y0: item.y - raio, x1: item.x + raio, y1: item.y + raio };
  }
  // Os escolhidos que ainda estão na cena, na camada da ferramenta.
  function idsDoGrupo() {
    const lista = camadaDaFerramenta();
    if (!lista || S.grupo.lista !== lista) return [];
    const existem = new Set(itensDaCamada(lista).map(item => item.id));
    return [...S.grupo.ids].filter(id => existem.has(id));
  }
  function soltarGrupo() {
    const tinha = S.grupo.ids.size > 0;
    Object.assign(S, { grupo: { lista: null, ids: new Set() }, grupoLaco: null, grupoMovido: null });
    if (tinha) redesenhar();
    return tinha;
  }
  function alternarNoGrupo(lista, id) {
    const ids = new Set(S.grupo.lista === lista ? S.grupo.ids : []);
    if (ids.has(id)) ids.delete(id); else ids.add(id);
    S.grupo = { lista, ids };
    redesenhar();
  }
  function escolherNoRetangulo(lista, a, b) {
    const r = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
    const dentroDele = item => { const c = caixaDoItem(lista, item); const x = (c.x0 + c.x1) / 2; const y = (c.y0 + c.y1) / 2; return x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1; };
    const ids = itensDaCamada(lista).filter(dentroDele).map(item => item.id);
    S.grupo = { lista, ids: new Set([...(S.grupo.lista === lista ? S.grupo.ids : []), ...ids]) };
    redesenhar();
  }
  function moverGrupo(dx, dy) {
    const lista = S.grupo.lista;
    const ids = idsDoGrupo();
    if (!ids.length || (!dx && !dy)) { S.grupoMovido = null; redesenhar(); return; }
    op('camada.mover', { cena: S.cena.id, lista, ids, dx, dy }).then(({ resultado }) => {
      S.grupoMovido = null;
      redesenhar();
      const recusados = (resultado && resultado.recusados) || [];
      if (recusados.length) aviso(`${contarDaCamada(lista, recusados.length)} não ${recusados.length === 1 ? 'andou' : 'andaram'}: ${recusados[0].erro}`, 'erro');
    }).catch(() => { S.grupoMovido = null; redesenhar(); });
  }
  function apagarGrupo() {
    const lista = S.grupo.lista;
    const ids = idsDoGrupo();
    if (!ids.length) return false;
    op('camada.apagar', { cena: S.cena.id, lista, ids }).then(({ resultado }) => {
      soltarGrupo();
      const n = (resultado && resultado.feitos) || ids.length;
      const texto = `${contarDaCamada(lista, n)} ${n === 1 ? 'saiu' : 'saíram'} da cena.`;
      if (window.Mesa.avisoComDesfazer) window.Mesa.avisoComDesfazer(texto); else aviso(texto);
    }).catch(() => {});
    return true;
  }
  function desenharGrupo(px) {
    const lista = camadaDaFerramenta();
    if (!lista) return;
    const ids = new Set(idsDoGrupo());
    const { dx = 0, dy = 0 } = S.grupoMovido || {};
    ctx.save();
    ctx.strokeStyle = '#ffd400';
    ctx.lineWidth = 2 * px;
    ctx.setLineDash([6 * px, 4 * px]);
    for (const item of itensDaCamada(lista)) {
      if (!ids.has(item.id)) continue;
      if (lista === 'paredes') {
        ctx.lineWidth = 5 * px;
        ctx.beginPath();
        ctx.moveTo(item.c[0] + dx, item.c[1] + dy);
        ctx.lineTo(item.c[2] + dx, item.c[3] + dy);
        ctx.stroke();
        continue;
      }
      const c = caixaDoItem(lista, item);
      const folga = 6 * px;
      ctx.strokeRect(c.x0 + dx - folga, c.y0 + dy - folga, c.x1 - c.x0 + folga * 2, c.y1 - c.y0 + folga * 2);
    }
    if (S.grupoLaco) {
      const { a, b } = S.grupoLaco;
      ctx.lineWidth = 1.5 * px;
      ctx.setLineDash([4 * px, 4 * px]);
      ctx.fillStyle = 'rgba(255, 212, 0, .08)';
      ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    }
    ctx.restore();
  }
  const areaEscolhida = () => desenhosDaCena().find(desenho => desenho.id === S.areaSel) || null;
  const corComAlfa = (hex, alfa) => { const n = parseInt(String(hex).slice(1), 16) || 0; return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alfa})`; };
  // O desenho como aparece agora: com o arrasto de quem está movendo.
  function areaVista(desenho) {
    const movida = S.areaMovida && S.areaMovida.id === desenho.id ? S.areaMovida : null;
    if (!movida) return desenho;
    return { ...desenho, x: desenho.x + movida.dx, y: desenho.y + movida.dy, ...(desenho.pontos ? { pontos: desenho.pontos.map(([x, y]) => [x + movida.dx, y + movida.dy]) } : {}) };
  }
  // De meio em meio quadrado (como a ponta do template do Foundry); sem grade, solto. preso: dentro do mapa (a origem
  // fica; a outra ponta, que só dá a direção e o tamanho, pode passar da borda).
  function encaixarMeio(ponto, preso = true) {
    const g = grade();
    const limite = preso ? dentro : p => p;
    if (g.tipo === 'nenhuma') return limite(ponto);
    const passo = g.tamanho / 2;
    return limite({ x: (g.x || 0) + Math.round((ponto.x - (g.x || 0)) / passo) * passo, y: (g.y || 0) + Math.round((ponto.y - (g.y || 0)) / passo) * passo });
  }
  // A área que está sendo arrastada, de a até b, com a forma e as opções escolhidas.
  function novaArea(forma, a, b) {
    const base = { tipo: forma, x: a.x, y: a.y, cor: S.area.cor, escondido: gm() && S.area.escondida, meu: true };
    const g = grade();
    if (forma === 'livre') return { ...base, pontos: [[Math.round(a.x), Math.round(a.y)]], espessura: S.area.espessura };
    if (forma === 'retangulo') return { ...base, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
    const medida = { dist: Math.hypot(b.x - a.x, b.y - a.y), angulo: Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 1800) / Math.PI) / 10 };
    if (forma === 'cone') medida.abertura = S.area.abertura;
    if (forma === 'linha') medida.largura = (S.area.largura / (g.metros || 2)) * g.tamanho;
    return { ...base, ...medida };
  }
  const tokensNaArea = area => [...S.tokens.values()].filter(token => MA.contem(area, { x: token.vx, y: token.vy }));
  function desenharUmaArea(d, px, destaque) {
    const pontos = MA.contorno(d);
    if (!pontos.length) return;
    ctx.save();
    ctx.beginPath();
    if (d.tipo === 'circulo') ctx.arc(d.x, d.y, d.dist, 0, Math.PI * 2);
    else {
      ctx.moveTo(pontos[0].x, pontos[0].y);
      for (const ponto of pontos.slice(1)) ctx.lineTo(ponto.x, ponto.y);
      if (d.tipo !== 'livre') ctx.closePath();
    }
    if (d.escondido) ctx.setLineDash([8 * px, 6 * px]);
    if (d.tipo === 'livre') {
      Object.assign(ctx, { lineCap: 'round', lineJoin: 'round', strokeStyle: d.cor, lineWidth: d.espessura, globalAlpha: d.escondido ? 0.6 : 0.95 });
      ctx.stroke();
      if (destaque) { ctx.globalAlpha = 0.35; ctx.lineWidth = d.espessura + 6 * px; ctx.stroke(); }
    } else {
      ctx.fillStyle = corComAlfa(d.cor, destaque ? 0.26 : 0.15);
      ctx.fill();
      ctx.strokeStyle = d.cor;
      ctx.lineWidth = (destaque ? 3 : 2) * px;
      ctx.stroke();
      if (d.tipo !== 'retangulo') {
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(d.x, d.y, 4 * px, 0, Math.PI * 2);
        ctx.fillStyle = d.cor;
        ctx.fill();
      }
    }
    ctx.restore();
    if (destaque && d.tipo !== 'livre') rotulo(MA.descrever(d, grade()), d.x, d.y - 34 * px, px, { borda: d.cor, tamanho: 12 });
  }
  // As regiões: o mestre vê todas com a ferramenta E; fora dela (e os jogadores), só as visíveis. O terreno difícil tem a
  // hachura amarela; o teleporte, a cor roxa; a escondida, a borda tracejada.
  let hachura = null;
  function tracarRegiao(regiao) {
    ctx.beginPath();
    for (const forma of regiao.formas) {
      if (forma.tipo === 'circulo') { ctx.moveTo(forma.x + forma.raio, forma.y); ctx.arc(forma.x, forma.y, forma.raio, 0, Math.PI * 2); continue; }
      RG.contorno(forma).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
    }
  }
  function desenharRegioes(px) {
    const ferramenta = gm() && S.ferramenta === 'regioes';
    if (!hachura) {
      const tela = document.createElement('canvas');
      tela.width = tela.height = 24;
      const c = tela.getContext('2d');
      Object.assign(c, { strokeStyle: 'rgba(248, 239, 2, .55)', lineWidth: 3 });
      c.beginPath();
      c.moveTo(-6, 30); c.lineTo(30, -6); c.moveTo(-18, 18); c.lineTo(18, -18); c.moveTo(6, 42); c.lineTo(42, 6);
      c.stroke();
      hachura = ctx.createPattern(tela, 'repeat');
    }
    for (const original of regioesDaCena()) {
      if (!ferramenta && !original.visivel) continue;
      const regiao = regiaoVista(original);
      const escolhida = ferramenta && regiao.id === S.regiaoSel;
      const dificil = (regiao.terreno || 1) > 1;
      const cor = regiao.teleporte ? '#b48cff' : dificil ? '#f8ef02' : '#00ffd2';
      const regra = regiao.formas.some(forma => forma.buraco) ? 'evenodd' : 'nonzero';
      ctx.save();
      tracarRegiao(regiao);
      ctx.fillStyle = corComAlfa(cor, escolhida ? 0.2 : 0.08);
      ctx.fill(regra);
      if (dificil && hachura) { ctx.fillStyle = hachura; ctx.fill(regra); }
      if (!regiao.visivel) ctx.setLineDash([8 * px, 6 * px]);
      ctx.strokeStyle = cor;
      ctx.lineWidth = (escolhida ? 3 : 1.5) * px;
      ctx.stroke();
      ctx.restore();
      const c = ferramenta && RG.caixa(regiao);
      if (c) rotulo(regiao.nome || 'Região', (c.x0 + c.x1) / 2, c.y0 + 6 * px, px, { tamanho: 11, borda: cor });
    }
    if (!ferramenta) return;
    // A que está sendo desenhada, e o polígono pela metade (até o mouse).
    if (S.regiaoPrevia) {
      ctx.save();
      tracarRegiao({ formas: [S.regiaoPrevia] });
      ctx.fillStyle = 'rgba(0, 255, 210, .14)';
      ctx.fill();
      Object.assign(ctx, { strokeStyle: '#00ffd2', lineWidth: 2 * px });
      ctx.stroke();
      ctx.restore();
    }
    if (S.poligono) {
      const pontos = [...S.poligono, ...(S.mouse ? [S.mouse] : [])];
      ctx.save();
      ctx.beginPath();
      pontos.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      Object.assign(ctx, { strokeStyle: '#00ffd2', lineWidth: 2 * px });
      ctx.stroke();
      for (const [i, p] of S.poligono.entries()) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, (i ? 4 : 7) * px, 0, Math.PI * 2);
        ctx.fillStyle = i ? '#00ffd2' : '#f8ef02';
        ctx.fill();
      }
      ctx.restore();
    }
  }
  // O polígono: cada clique põe um canto; o clique no primeiro (ou Enter) fecha e cria a região.
  function pontoDoPoligono(ponto) {
    const primeiro = S.poligono && S.poligono[0];
    if (primeiro && S.poligono.length >= 3 && Math.hypot(ponto.x - primeiro.x, ponto.y - primeiro.y) * S.vista.escala <= 12) { fecharPoligono(); return; }
    S.poligono = [...(S.poligono || []), ponto];
    redesenhar();
  }
  function fecharPoligono() {
    const pontos = S.poligono || [];
    S.poligono = null;
    redesenhar();
    if (pontos.length >= 3) criarRegiao({ tipo: 'poligono', pontos: pontos.map(p => [Math.round(p.x), Math.round(p.y)]) });
  }
  function criarRegiao(forma) {
    op('regiao.criar', { cena: S.cena.id, regiao: { formas: [forma] } }).then(({ resultado }) => { S.regiaoPrevia = null; S.regiaoSel = resultado.regiao; renderRegioesOpcoes(); redesenhar(); })
      .catch(() => { S.regiaoPrevia = null; redesenhar(); });
  }
  // O painel da ferramenta: a forma da nova e, com uma escolhida, o que ela faz.
  const TERRENOS = [[1, 'Normal'], [2, 'Difícil: cada metro custa 2 (nadar, escalar)'], [3, 'Muito difícil: cada metro custa 3'], [4, 'Cada metro custa 4']];
  function renderRegioesOpcoes() {
    for (const botao of $$('[data-regiao-forma]')) botao.classList.toggle('ativo', botao.dataset.regiaoForma === S.regiao.forma);
    const regiao = regiaoEscolhida();
    if (!regiao) S.regiaoSel = null;
    $('#regiao-escolhida').hidden = !regiao;
    $('#regiao-dica').hidden = Boolean(regiao);
    if (!regiao) return;
    const tokens = [...S.tokens.values()].filter(token => RG.contem(regiao, { x: token.vx, y: token.vy })).map(token => token.nome);
    const descrita = RG.descrever(regiao, todasDa('regioes') || [], S.cena.andares || []);
    $('#regiao-resumo').textContent = `${descrita[0].toUpperCase()}${descrita.slice(1)}. ${tokens.length ? `Nela: ${tokens.join(', ')}.` : 'Ninguém nela.'}`;
    if ($('#regioes-opcoes').contains(document.activeElement)) return;
    $('#regiao-nome').value = regiao.nome || '';
    $('#regiao-visivel').checked = Boolean(regiao.visivel);
    const terrenos = TERRENOS.some(([valor]) => valor === regiao.terreno) ? TERRENOS : [...TERRENOS, [regiao.terreno, `Cada metro custa ${String(regiao.terreno).replace('.', ',')}`]];
    $('#regiao-terreno').innerHTML = terrenos.map(([valor, nome]) => `<option value="${valor}">${esc(nome)}</option>`).join('');
    $('#regiao-terreno').value = String(regiao.terreno || 1);
    const varios = AN.varios(S.cena);
    const nomeDoAndar = id => (S.cena.andares.find(andar => andar.id === id) || {}).nome || '';
    const outras = (todasDa('regioes') || []).filter(outra => outra.id !== regiao.id);
    const rotulo = outra => `${varios && AN.andarDe(S.cena, outra) !== S.andar ? `${nomeDoAndar(AN.andarDe(S.cena, outra))} · ` : ''}${outra.nome || 'Região sem nome'}`;
    $('#regiao-teleporte').innerHTML = ['<option value="">Nenhum (sem teleporte)</option>', ...outras.map(outra => `<option value="${esc(outra.id)}">${esc(rotulo(outra))}</option>`)].join('');
    $('#regiao-teleporte').value = regiao.teleporte || '';
    // A escada (M27, onda 5): quem entra vai ao outro andar, no mesmo lugar.
    $('#regiao-leva-campo').hidden = !varios;
    if (varios) {
      $('#regiao-leva').innerHTML = ['<option value="">Nenhum (não é escada)</option>', ...S.cena.andares.filter(andar => andar.id !== AN.andarDe(S.cena, regiao)).map(andar => `<option value="${esc(andar.id)}">${esc(andar.nome)}</option>`)].join('');
      $('#regiao-leva').value = regiao.leva || '';
    }
    $('#regiao-aviso').value = regiao.aviso ? regiao.aviso.texto : '';
    $('#regiao-quando').value = regiao.aviso ? regiao.aviso.quando : 'entrar';
    $('#regiao-quem').value = regiao.aviso ? regiao.aviso.quem : 'todos';
  }
  const editarRegiao = mudancas => { const regiao = regiaoEscolhida(); if (regiao) op('regiao.editar', { regiao: regiao.id, mudancas }).catch(() => renderRegioesOpcoes()); };
  const avisoDoFormulario = () => ({ texto: $('#regiao-aviso').value, quando: $('#regiao-quando').value, quem: $('#regiao-quem').value });
  $('#regiao-nome').addEventListener('change', event => editarRegiao({ nome: event.target.value }));
  $('#regiao-visivel').addEventListener('change', event => editarRegiao({ visivel: event.target.checked }));
  $('#regiao-terreno').addEventListener('change', event => editarRegiao({ terreno: Number(event.target.value) }));
  $('#regiao-teleporte').addEventListener('change', event => editarRegiao({ teleporte: event.target.value || null }));
  $('#regiao-leva').addEventListener('change', event => editarRegiao({ leva: event.target.value || null }));
  for (const id of ['#regiao-aviso', '#regiao-quando', '#regiao-quem']) $(id).addEventListener('change', () => editarRegiao({ aviso: avisoDoFormulario() }));
  function apagarRegiaoEscolhida() {
    const regiao = regiaoEscolhida();
    if (!regiao || !confirm(`Apagar a região "${regiao.nome || 'sem nome'}"?`)) return;
    S.regiaoSel = null;
    renderRegioesOpcoes();
    op('regiao.apagar', { regiao: regiao.id }).catch(() => {});
  }
  $('#regiao-apagar').addEventListener('click', apagarRegiaoEscolhida);
  for (const botao of $$('[data-regiao-forma]')) botao.addEventListener('click', () => {
    S.regiao.forma = botao.dataset.regiaoForma;
    S.regiaoSel = null;
    S.poligono = null;
    renderRegioesOpcoes();
    redesenhar();
  });
  function desenharAreas(px) {
    for (const desenho of desenhosDaCena()) if ((verTudo() || !desenho.escondido) && (!desenho.nuvem || S.ferramenta === 'areas')) desenharUmaArea(areaVista(desenho), px, desenho.id === S.areaSel);
    if (S.areaPrevia) desenharUmaArea(S.areaPrevia, px, true);
  }
  // Depois dos tokens: o anel em quem está na área escolhida (ou na que está sendo desenhada).
  function desenharTokensNaArea(px) {
    const area = S.areaPrevia || (areaEscolhida() && areaVista(areaEscolhida()));
    if (!area || area.tipo === 'livre') return;
    for (const token of tokensNaArea(area)) {
      ctx.beginPath();
      ctx.arc(token.vx, token.vy, raioDe(token) + 5 * px, 0, Math.PI * 2);
      ctx.strokeStyle = area.cor;
      ctx.lineWidth = 3 * px;
      ctx.stroke();
    }
  }

  function desenharNotas(px) {
    const r = raioDaNota();
    const vistos = vistosAgora();
    for (const original of notasDaCena()) {
      if (vistos && !vistos.has(original.id)) continue;
      const nota = notaNaTela(original);
      const soMestre = nota.mostrar === 'mestre';
      const escolhida = gm() && S.ferramenta === 'notas' && S.notaSel === nota.id;
      ctx.globalAlpha = soMestre ? 0.65 : 1;
      ctx.beginPath();
      ctx.arc(nota.x, nota.y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(11, 13, 15, .9)';
      ctx.fill();
      ctx.lineWidth = (escolhida ? 3 : 2) * px;
      ctx.strokeStyle = escolhida ? '#00ffd2' : nota.cor;
      if (soMestre) ctx.setLineDash([4 * px, 3 * px]);
      ctx.stroke();
      ctx.setLineDash([]);
      // A folha, com três linhas.
      const w = r * 0.8;
      const h = r * 1.05;
      ctx.beginPath();
      ctx.rect(nota.x - w / 2, nota.y - h / 2, w, h);
      for (const linha of [-0.18, 0.06, 0.3]) { ctx.moveTo(nota.x - w * 0.28, nota.y + h * linha); ctx.lineTo(nota.x + w * 0.28, nota.y + h * linha); }
      ctx.lineWidth = 1.5 * px;
      ctx.strokeStyle = nota.cor;
      ctx.stroke();
      ctx.globalAlpha = 1;
      rotulo(nota.titulo, nota.x, nota.y + r + 4 * px, px, { tamanho: 11, borda: nota.cor });
    }
  }
  // O editor do mestre: os campos da nota escolhida (quem está digitando não perde o que escreve).
  // As opções das áreas: a forma e o que muda em cada uma (o navegador lembra). Com uma escolhida, a cor e a medida
  // mudam ela; e aparece quem está dentro.
  try { Object.assign(S.area, JSON.parse(store.get('area') || '{}')); } catch { /* sem nada guardado */ }
  if (!MA.TIPOS.includes(S.area.forma)) S.area.forma = 'circulo';
  function renderAreasOpcoes() {
    const caixa = $('#areas-opcoes');
    if (caixa.hidden && S.ferramenta !== 'areas') return;
    const escolhida = areaEscolhida();
    const forma = escolhida ? escolhida.tipo : S.area.forma;
    for (const botao of $$('[data-area-forma]')) botao.classList.toggle('ativo', botao.dataset.areaForma === S.area.forma);
    $('#area-abertura-campo').hidden = forma !== 'cone';
    $('#area-largura-campo').hidden = forma !== 'linha';
    $('#area-espessura-campo').hidden = forma !== 'livre';
    const g = grade();
    const campo = (id, valor) => { const el = $(id); if (document.activeElement !== el) el.value = valor; };
    campo('#area-cor', escolhida ? escolhida.cor : S.area.cor);
    campo('#area-abertura', escolhida && escolhida.tipo === 'cone' ? escolhida.abertura : S.area.abertura);
    campo('#area-largura', escolhida && escolhida.tipo === 'linha' ? MA.metros(escolhida.largura, g) : S.area.largura);
    campo('#area-espessura', escolhida && escolhida.tipo === 'livre' ? escolhida.espessura : S.area.espessura);
    $('#area-escondida').checked = escolhida ? Boolean(escolhida.escondido) : S.area.escondida;
    $('#area-dica').hidden = Boolean(escolhida);
    const caixaEscolhida = $('#area-escolhida');
    caixaEscolhida.hidden = !escolhida;
    if (escolhida) {
      const vista = areaVista(escolhida);
      const dentroDela = vista.tipo === 'livre' ? null : tokensNaArea(vista).map(token => token.nome);
      caixaEscolhida.innerHTML = `<b>${esc(MA.descrever(vista, g))}</b>${escolhida.escondido ? ' <small>(só você vê)</small>' : ''}
        ${dentroDela ? `<p class="nota">${dentroDela.length ? `Na área: ${esc(dentroDela.join(', '))}.` : 'Ninguém na área.'}</p>` : ''}
        ${escolhida.meu ? '<div class="combate-acoes"><button class="botao vazado pequeno perigo" type="button" data-area-apagar>Apagar</button></div>' : '<p class="nota">De outra pessoa: só quem fez muda.</p>'}`;
    }
    $('#area-escondida').closest('label').hidden = !gm();
  }
  function salvarOpcoesDaArea() { store.set('area', JSON.stringify(S.area)); }
  function apagarAreaEscolhida() {
    const escolhida = areaEscolhida();
    if (!escolhida || !escolhida.meu) return;
    S.areaSel = null;
    op('desenho.apagar', { desenho: escolhida.id }).catch(() => {});
    renderAreasOpcoes();
  }
  for (const botao of $$('[data-area-forma]')) botao.addEventListener('click', () => {
    S.area.forma = botao.dataset.areaForma;
    S.areaSel = null;
    salvarOpcoesDaArea();
    renderAreasOpcoes();
    redesenhar();
  });
  // Uma opção mudou: vale para as próximas e, com uma escolhida (sua), muda ela.
  $('#areas-opcoes').addEventListener('change', event => {
    const campo = event.target;
    const escolhida = areaEscolhida();
    const g = grade();
    const mudancas = {};
    if (campo.id === 'area-cor') { S.area.cor = campo.value; mudancas.cor = campo.value; }
    if (campo.id === 'area-abertura') { S.area.abertura = Math.min(180, Math.max(5, Number(campo.value) || 90)); if (escolhida && escolhida.tipo === 'cone') mudancas.abertura = S.area.abertura; }
    if (campo.id === 'area-largura') { S.area.largura = Math.min(40, Math.max(0.5, Number(campo.value) || 2)); if (escolhida && escolhida.tipo === 'linha') mudancas.largura = (S.area.largura / (g.metros || 2)) * g.tamanho; }
    if (campo.id === 'area-espessura') { S.area.espessura = Number(campo.value) || 4; if (escolhida && escolhida.tipo === 'livre') mudancas.espessura = S.area.espessura; }
    if (campo.id === 'area-escondida') { S.area.escondida = campo.checked; if (escolhida) mudancas.escondido = campo.checked; }
    salvarOpcoesDaArea();
    if (escolhida && escolhida.meu && Object.keys(mudancas).length) op('desenho.editar', { desenho: escolhida.id, mudancas }).catch(() => {});
  });
  $('#areas-opcoes').addEventListener('click', event => {
    if (event.target.closest('[data-area-apagar]')) apagarAreaEscolhida();
  });
  $('#area-limpar').addEventListener('click', () => { if (S.cena && confirm('Apagar as áreas e os desenhos que você fez nesta cena?')) op('desenho.limpar', { cena: S.cena.id }).catch(() => {}); });
  $('#area-limpar-todas').addEventListener('click', () => { if (S.cena && confirm('Apagar todas as áreas e os desenhos desta cena (os dos jogadores também)?')) op('desenho.limpar', { cena: S.cena.id, todos: true }).catch(() => {}); });

  function renderNotaOpcoes() {
    const nota = notaEscolhida();
    if (!nota) S.notaSel = null;
    $('#nota-aviso').textContent = nota ? 'Nota escolhida (arraste para mover)' : 'Clique no mapa para pôr uma nota';
    $('#nota-escolhida').hidden = !nota;
    if (!nota) return;
    $('#nota-sem-imagem').hidden = !nota.midia;
    if ($('#notas-opcoes').contains(document.activeElement)) return;
    $('#nota-titulo').value = nota.titulo;
    $('#nota-texto').value = nota.texto;
    $('#nota-link').value = nota.link;
    $('#nota-mostrar').value = nota.mostrar;
    $('#nota-cor').value = nota.cor;
    avisarModulos('lista', 'nota');
  }
  function apagarNotaEscolhida() {
    const nota = notaEscolhida();
    if (!nota || !confirm(`Apagar a nota "${nota.titulo}"?`)) return;
    S.notaSel = null;
    renderNotaOpcoes();
    op('nota.apagar', { nota: nota.id }).catch(() => {});
  }
  const editarNota = mudancas => { const nota = notaEscolhida(); if (nota) op('nota.editar', { nota: nota.id, ...mudancas }).catch(() => renderNotaOpcoes()); };
  $('#nota-titulo').addEventListener('change', event => editarNota({ titulo: event.target.value }));
  $('#nota-texto').addEventListener('change', event => editarNota({ texto: event.target.value }));
  $('#nota-link').addEventListener('change', event => editarNota({ link: event.target.value.trim() }));
  $('#nota-mostrar').addEventListener('change', event => editarNota({ mostrar: event.target.value }));
  $('#nota-cor').addEventListener('change', event => editarNota({ cor: event.target.value }));
  $('#nota-imagem').addEventListener('change', event => {
    const arquivo = event.target.files[0];
    event.target.value = '';
    if (arquivo) enviarMidia(arquivo).then(({ midia }) => editarNota({ midia })).catch(error => { if (error.message && !/^\d+$/.test(error.message)) aviso(error.message, 'erro'); });
  });
  $('#nota-sem-imagem').addEventListener('click', () => editarNota({ midia: '' }));
  $('#nota-apagar').addEventListener('click', apagarNotaEscolhida);
  $('#nota-abrir').addEventListener('click', () => { const nota = notaEscolhida(); if (nota) abrirNota(nota); });
  $('#nota-mostrar-todos').addEventListener('click', () => {
    const nota = notaEscolhida();
    if (nota) op('nota.mostrar', { nota: nota.id }).then(() => aviso(`"${nota.titulo}" abriu na tela dos jogadores.`)).catch(() => {});
  });
  // A nota aberta: o título, a imagem, o texto e o link para a página da wiki (abre noutra aba). O mestre também
  // mostra a todos daqui.
  function abrirNota(nota) {
    S.notaAberta = nota.id;
    const janela = $('#nota-janela');
    janela.style.setProperty('--cor', nota.cor || '');
    janela.innerHTML = `<div class="nota-janela-topo"><h2 id="nota-janela-titulo">${esc(nota.titulo)}</h2><button class="nota-janela-fechar" type="button" data-nota-fechar aria-label="Fechar">×</button></div>
      ${nota.imagem ? `<img src="${esc(nota.imagem)}" alt="${esc(nota.titulo)}">` : ''}
      ${nota.texto ? `<p class="nota-janela-texto">${esc(nota.texto)}</p>` : ''}
      ${nota.link || gm() ? `<div class="nota-janela-acoes">${nota.link ? `<a class="botao vazado pequeno" href="/${esc(nota.link)}" target="_blank" rel="noopener">Abrir na wiki ↗</a>` : ''}${gm() ? `<button class="botao pequeno" type="button" data-nota-mostrar="${esc(nota.id)}">Mostrar a todos</button>` : ''}</div>` : ''}`;
    janela.hidden = false;
    avisarModulos('nota.aberta', nota);
  }
  function fecharNota() {
    S.notaAberta = null;
    $('#nota-janela').hidden = true;
  }
  $('#nota-janela').addEventListener('click', event => {
    if (event.target.closest('[data-nota-fechar]')) return fecharNota();
    const mostrar = event.target.closest('[data-nota-mostrar]');
    if (mostrar) op('nota.mostrar', { nota: mostrar.dataset.notaMostrar }).then(() => aviso('A nota abriu na tela dos jogadores.')).catch(() => {});
  });
  // A nota aberta mudou (o mestre editou) ou sumiu do mapa: a janela acompanha (a que o mestre mostrou fica).
  function atualizarNotaAberta() {
    if (!S.notaAberta) return;
    const nota = notasDaCena().find(item => item.id === S.notaAberta);
    if (nota) abrirNota(nota);
  }

  // ---------------- A NET no mapa (M13) ----------------
  // O ponto de acesso: o marcador "NET" (como o do NET Architect no Foundry), que o mestre põe e configura pela ferramenta
  // NET (K). O jogador recebe os que vê (o oculto, não) e, no Mover, clica num para conectar o token dele.
  const pontosDaCena = () => (S.cena && S.cena.pontosNet) || [];
  const runsDaCena = () => (S.cena && S.cena.net) || [];
  const pontoNaTela = ponto => (S.pontoPrevia && S.pontoPrevia.id === ponto.id ? { ...ponto, ...S.pontoPrevia } : ponto);
  const raioDoPonto = () => Math.max(15 / S.vista.escala, grade().tamanho * 0.3);
  const pontoEm = mundo => [...pontosDaCena()].reverse().find(ponto => { const p = pontoNaTela(ponto); return Math.hypot(mundo.x - p.x, mundo.y - p.y) <= raioDoPonto(); }) || null;
  const pontoEscolhido = () => pontosDaCena().find(ponto => ponto.id === S.pontoSel) || null;
  // O mestre recebe os nomes de quem está conectado; o jogador, quantos.
  const conectadosAoPonto = ponto => (Array.isArray(ponto.conectados) ? ponto.conectados.length : Number(ponto.conectados) || 0);
  function hexagono(x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      if (i) ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
  }
  // O alcance do ponto como o servidor conta: na grade, em quadrados (a diagonal conta 1, como a régua); sem grade, o círculo.
  function desenharAlcance(ponto, px) {
    const g = grade();
    const alcance = Number(ponto.alcance) > 0 ? Number(ponto.alcance) : 2;
    ctx.beginPath();
    if (g.tipo === 'nenhuma') ctx.arc(ponto.x, ponto.y, (alcance / (g.metros || 2)) * g.tamanho, 0, Math.PI * 2);
    else { const lado = (Math.floor(alcance / (g.metros || 2) + 1e-9) + 0.5) * g.tamanho; ctx.rect(ponto.x - lado, ponto.y - lado, lado * 2, lado * 2); }
    ctx.fillStyle = 'rgba(0, 255, 210, .05)';
    ctx.fill();
    ctx.setLineDash([8 * px, 6 * px]);
    ctx.strokeStyle = 'rgba(0, 255, 210, .5)';
    ctx.lineWidth = 1.5 * px;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // O hexágono "NET": ciano com arquitetura (o mestre vê cinza o que ainda não tem), o anel magenta com alguém conectado e,
  // para o mestre, tracejado o oculto. O alcance aparece na ferramenta NET e com o mouse em cima.
  function desenharPontos(px) {
    const r = raioDoPonto();
    const naFerramenta = gm() && S.ferramenta === 'net';
    for (const original of pontosDaCena()) {
      const ponto = pontoNaTela(original);
      if (ponto.oculto && !verTudo()) continue;
      if (naFerramenta || S.pontoSobre === ponto.id) desenharAlcance(ponto, px);
      const escolhido = naFerramenta && S.pontoSel === ponto.id;
      const oculto = gm() && ponto.oculto;
      ctx.globalAlpha = oculto ? 0.6 : 1;
      if (conectadosAoPonto(ponto)) {
        hexagono(ponto.x, ponto.y, r * 1.3);
        ctx.strokeStyle = 'rgba(255, 46, 136, .6)';
        ctx.lineWidth = r * 0.16;
        ctx.stroke();
      }
      hexagono(ponto.x, ponto.y, r);
      ctx.fillStyle = 'rgba(7, 16, 18, .9)';
      ctx.fill();
      ctx.lineWidth = Math.max(2 * px, r * 0.1) * (escolhido ? 1.4 : 1);
      ctx.strokeStyle = escolhido ? '#f8ef02' : !gm() || ponto.arquitetura ? '#00ffd2' : '#8a9696';
      if (oculto) ctx.setLineDash([4 * px, 3 * px]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#e8fffb';
      ctx.font = `700 ${r * 0.62}px Oxanium, 'Segoe UI', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('NET', ponto.x, ponto.y + r * 0.04);
      ctx.globalAlpha = 1;
      const extra = gm() ? [ponto.oculto && 'oculto', !ponto.arquitetura && 'sem arquitetura'].filter(Boolean).join(' · ') : '';
      rotulo(`${ponto.nome}${extra ? ` · ${extra}` : ''}`, ponto.x, ponto.y + r * 1.15, px, { tamanho: 11, cor: '#00ffd2', borda: oculto ? '#ff9fbf' : '#00ffd2' });
    }
  }
  // As opções do ponto escolhido. Quem está digitando num campo dele não perde o que escreve.
  function renderPontoOpcoes() {
    const ponto = pontoEscolhido();
    $('#ponto-aviso').textContent = ponto ? 'Ponto de acesso escolhido (arraste para mover)' : 'Clique no mapa para pôr um ponto de acesso';
    $('#ponto-escolhido').hidden = !ponto;
    if (!ponto) return;
    const nomes = Array.isArray(ponto.conectados) ? ponto.conectados : [];
    $('#ponto-conectados').textContent = nomes.length ? `Na NET por aqui: ${nomes.join(', ')}.` : 'Ninguém conectado.';
    $('#ponto-scanner-campo').hidden = !ponto.oculto;
    renderLigacoesDoPonto(ponto);
    const digitando = $('#net-opcoes').contains(document.activeElement) && document.activeElement.matches('input[type="text"], input[type="number"]');
    if (digitando && S.pontoForm === ponto.id) return;
    S.pontoForm = ponto.id;
    $('#ponto-arquitetura').innerHTML = `<option value="">Escolha a arquitetura</option>${S.arquiteturas.map(arq => `<option value="${esc(arq.id)}"${arq.id === ponto.arquitetura ? ' selected' : ''}>${esc(arq.nome)}</option>`).join('')}`;
    $('#ponto-nome').value = ponto.nome;
    $('#ponto-alcance').value = ponto.alcance;
    $('#ponto-dv').value = ponto.dv || 0;
    $('#ponto-rank').value = ponto.rankMinimo;
    $('#ponto-deck').checked = ponto.exigeDeck;
    $('#ponto-oculto').checked = ponto.oculto;
    $('#ponto-scanner').value = ponto.dvScanner;
    $('#ponto-reiniciar').checked = ponto.reiniciar;
  }
  // Os nós de controle da arquitetura do ponto e o que cada um comanda na cena (as portas, as luzes e os tokens que não são
  // de jogador). Quem escolhe numa lista não perde a escolha.
  function renderLigacoesDoPonto(ponto) {
    const caixa = $('#ponto-ligacoes');
    if (caixa.contains(document.activeElement) && document.activeElement.matches('select') && S.ligacoesDoPonto === ponto.id) return;
    S.ligacoesDoPonto = ponto.id;
    const controles = ponto.controles || [];
    caixa.hidden = !ponto.arquitetura;
    if (!controles.length) { caixa.innerHTML = '<p class="nota">A arquitetura não tem nó de controle para ligar à cena.</p>'; return; }
    const objetos = ponto.objetos || {};
    const ligacoes = ponto.ligacoes || [];
    const nomeDe = ligacao => ((objetos[ligacao.tipo] || []).find(item => item.id === ligacao.id) || {}).nome || 'saiu da cena';
    const opcoes = Object.entries(NET.TIPOS_DE_LIGACAO).map(([tipo, rotulo]) => (objetos[tipo] || []).length ? `<optgroup label="${esc(rotulo)}">${objetos[tipo].map(item => `<option value="${esc(tipo)}|${esc(item.id)}">${esc(item.nome)}</option>`).join('')}</optgroup>` : '').join('');
    caixa.innerHTML = `<div class="grupo-npc" title="Quem toma o nó (o Control) comanda o que estiver ligado a ele, 1 Ação NET por comando.">Nós de controle na cena</div>${controles.map(controle => {
      const daqui = ligacoes.map((ligacao, i) => ({ ligacao, i })).filter(({ ligacao }) => ligacao.controle === controle.chave);
      const titulo = `Andar ${controle.andar}${controle.ramo !== 'a' ? controle.ramo.toUpperCase() : ''} · DV ${controle.dv}${controle.nome || controle.descricao ? ` · ${controle.nome || controle.descricao}` : ''}`;
      return `<div class="ponto-controle"><small>${esc(titulo)}</small>${daqui.length ? `<ul>${daqui.map(({ ligacao, i }) => `<li>${esc(NET.TIPOS_DE_LIGACAO[ligacao.tipo] || '')}: ${esc(nomeDe(ligacao))} <button class="botao vazado pequeno" type="button" data-ligacao-tirar="${i}" title="Desligar">×</button></li>`).join('')}</ul>` : ''}
        ${opcoes ? `<div class="campo-linha"><select data-ligacao-objeto="${esc(controle.chave)}" aria-label="O que este nó comanda"><option value="">Ligar a…</option>${opcoes}</select></div>` : '<p class="nota">A cena não tem porta, luz nem token de NPC para ligar.</p>'}</div>`;
    }).join('')}`;
  }
  $('#ponto-ligacoes').addEventListener('change', event => {
    const campo = event.target.closest('[data-ligacao-objeto]');
    const ponto = pontoEscolhido();
    if (!campo || !ponto || !campo.value) return;
    const [tipo, id] = campo.value.split('|');
    S.ligacoesDoPonto = null;
    op('net.ligacoes', { ponto: ponto.id, ligacoes: [...(ponto.ligacoes || []), { controle: campo.dataset.ligacaoObjeto, tipo, id }] }).catch(() => renderPontoOpcoes());
  });
  $('#ponto-ligacoes').addEventListener('click', event => {
    const botao = event.target.closest('[data-ligacao-tirar]');
    const ponto = pontoEscolhido();
    if (!botao || !ponto) return;
    const tirar = Number(botao.dataset.ligacaoTirar);
    op('net.ligacoes', { ponto: ponto.id, ligacoes: (ponto.ligacoes || []).filter((_, i) => i !== tirar) }).catch(() => {});
  });
  const editarPonto = mudancas => { const ponto = pontoEscolhido(); if (ponto) op('net.ponto.editar', { ponto: ponto.id, ...mudancas }).catch(() => { S.pontoForm = null; renderPontoOpcoes(); }); };
  $('#ponto-nome').addEventListener('change', event => editarPonto({ nome: event.target.value }));
  $('#ponto-arquitetura').addEventListener('change', event => {
    const ponto = pontoEscolhido();
    // Trocar a arquitetura recomeça o netrun: quem está conectado cai fora.
    if (ponto && conectadosAoPonto(ponto) && !confirm('Trocar a arquitetura desconecta quem está na NET por este ponto. Trocar?')) { S.pontoForm = null; renderPontoOpcoes(); return; }
    editarPonto({ arquitetura: event.target.value });
  });
  $('#ponto-alcance').addEventListener('change', event => editarPonto({ alcance: Number(event.target.value) || 0 }));
  $('#ponto-dv').addEventListener('change', event => editarPonto({ dv: Number(event.target.value) || 0 }));
  $('#ponto-rank').addEventListener('change', event => editarPonto({ rankMinimo: Number(event.target.value) || 0 }));
  $('#ponto-scanner').addEventListener('change', event => editarPonto({ dvScanner: Number(event.target.value) || 10 }));
  $('#ponto-deck').addEventListener('change', event => editarPonto({ exigeDeck: event.target.checked }));
  $('#ponto-oculto').addEventListener('change', event => editarPonto({ oculto: event.target.checked }));
  $('#ponto-reiniciar').addEventListener('change', event => editarPonto({ reiniciar: event.target.checked }));
  function apagarPontoEscolhido() {
    const ponto = pontoEscolhido();
    if (!ponto || !confirm(`Apagar o ponto de acesso "${ponto.nome}"?${conectadosAoPonto(ponto) ? ' Quem está conectado cai da NET.' : ''}`)) return;
    S.pontoSel = null;
    renderPontoOpcoes();
    op('net.ponto.apagar', { ponto: ponto.id }).catch(() => {});
  }
  $('#ponto-apagar').addEventListener('click', apagarPontoEscolhido);
  $('#ponto-conectar').addEventListener('click', () => {
    const ponto = pontoEscolhido();
    const token = S.selecionado && S.tokens.get(S.selecionado);
    if (!ponto) return;
    if (!token) return aviso('Escolha um token no mapa (no Mover) e volte aqui para conectá-lo.');
    op('net.conectar', { ponto: ponto.id, token: token.id }).then(() => abrirNet(ponto.id, token.id)).catch(() => {});
  });
  $('#ponto-abrir').addEventListener('click', () => {
    const ponto = pontoEscolhido();
    if (!ponto) return;
    if (!runsDaCena().some(run => run.ponto === ponto.id)) return aviso('Ninguém conectou neste ponto ainda.');
    abrirNet(ponto.id);
  });
  // Clicar no ponto (no Mover): conecta o token (o escolhido, se for seu; senão, o seu mais perto que não está na NET) e
  // abre a aba NET; já conectado ali, só abre. O mestre conecta o token escolhido; sem um, abre o netrun do ponto.
  function clicarNoPonto(ponto) {
    const run = runsDaCena().find(item => item.ponto === ponto.id);
    const escolhido = S.selecionado && S.tokens.get(S.selecionado);
    const longe = token => Math.hypot(token.x - ponto.x, token.y - ponto.y);
    const token = escolhido && (gm() || escolhido.meu) ? escolhido
      : gm() ? null : [...S.tokens.values()].filter(item => item.meu).sort((a, b) => Boolean(a.naNet) - Boolean(b.naNet) || longe(a) - longe(b))[0];
    if (!token) {
      if (run) return abrirNet(ponto.id);
      return aviso(gm() ? 'Escolha um token no mapa e clique no ponto de acesso para conectá-lo.' : 'Você não tem token nesta cena.');
    }
    if (run && run.corredores.some(corredor => corredor.token === token.id)) return abrirNet(ponto.id, token.id);
    op('net.conectar', { ponto: ponto.id, token: token.id }).then(() => abrirNet(ponto.id, token.id)).catch(() => {});
  }
  // A NET mudou (os pontos que cada um vê, os netruns dele): o mapa, as opções e a aba acompanham. O ponto que o mestre
  // está arrastando fica onde a mão está.
  function receberNet(data) {
    if (!S.cena || data.cena !== S.cena.id) return;
    S.cena.pontosNet = data.pontos || [];
    S.cena.net = data.runs || [];
    S.cena.neuroport = data.neuroport || null;
    if (!S.pontoArrastando) S.pontoPrevia = null;
    renderPontoOpcoes();
    renderNetruns();
    if (S.netAbrir && runsDaCena().some(run => run.ponto === S.netAbrir)) abrirNet(S.netAbrir);
    redesenhar();
  }

  // ---------------- Tiles (mestre) ----------------
  // O tile como está na tela: o do servidor ou o arrasto que ainda não voltou dele.
  const tileVisto = tile => (S.tilePrevia && S.tilePrevia.id === tile.id ? { ...tile, ...S.tilePrevia } : tile);
  const tileEscolhido = () => (S.tileSel && S.cena && (S.cena.tiles || []).find(item => item.id === S.tileSel)) || null;
  // O ponto no sistema do tile (desfeita a rotação), a partir do canto de cima à esquerda.
  function noTile(tile, ponto) {
    const a = -(tile.rotacao || 0) * Math.PI / 180;
    const dx = ponto.x - (tile.x + tile.largura / 2);
    const dy = ponto.y - (tile.y + tile.altura / 2);
    return { x: dx * Math.cos(a) - dy * Math.sin(a) + tile.largura / 2, y: dx * Math.sin(a) + dy * Math.cos(a) + tile.altura / 2 };
  }
  function tileEm(ponto) {
    const tiles = (S.cena && S.cena.tiles) || [];
    for (let i = tiles.length - 1; i >= 0; i -= 1) {
      const tile = tileVisto(tiles[i]);
      const p = noTile(tile, ponto);
      if (p.x >= 0 && p.y >= 0 && p.x <= tile.largura && p.y <= tile.altura) return tiles[i];
    }
    return null;
  }
  // A alça amarela no canto de baixo à direita muda o tamanho.
  const alcaDoTile = () => 12 / S.vista.escala;
  const naAlca = (tile, ponto) => { const p = noTile(tile, ponto); return Math.abs(p.x - tile.largura) <= alcaDoTile() && Math.abs(p.y - tile.altura) <= alcaDoTile(); };
  // O canto do tile encaixa na grade (Shift solta).
  function encaixarCanto(ponto, solto) {
    const g = grade();
    if (solto || g.tipo === 'nenhuma') return { x: Math.round(ponto.x), y: Math.round(ponto.y) };
    return { x: (g.x || 0) + Math.round((ponto.x - (g.x || 0)) / g.tamanho) * g.tamanho, y: (g.y || 0) + Math.round((ponto.y - (g.y || 0)) / g.tamanho) * g.tamanho };
  }
  function desenharTileEscolhido(px) {
    const original = tileEscolhido();
    if (!original) return;
    const tile = tileVisto(original);
    const a = alcaDoTile();
    ctx.save();
    ctx.translate(tile.x + tile.largura / 2, tile.y + tile.altura / 2);
    if (tile.rotacao) ctx.rotate(tile.rotacao * Math.PI / 180);
    ctx.setLineDash([8 * px, 6 * px]);
    ctx.strokeStyle = '#f8ef02';
    ctx.lineWidth = 2 * px;
    ctx.strokeRect(-tile.largura / 2, -tile.altura / 2, tile.largura, tile.altura);
    ctx.setLineDash([]);
    ctx.fillStyle = '#f8ef02';
    ctx.fillRect(tile.largura / 2 - a / 2, tile.altura / 2 - a / 2, a, a);
    ctx.restore();
    rotulo(`${Math.round(tile.largura)} × ${Math.round(tile.altura)} px`, tile.x + tile.largura / 2, tile.y - 26 * px, px, { tamanho: 11 });
  }
  function renderTileOpcoes() {
    const caixa = $('#tile-escolhido');
    const tile = tileEscolhido();
    if (!tile) { S.tileSel = null; caixa.hidden = true; caixa.innerHTML = ''; return; }
    if (!caixa.hidden && caixa.contains(document.activeElement) && document.activeElement.matches('input')) return; // não troca debaixo de quem digita
    caixa.hidden = false;
    caixa.innerHTML = `<label>Transparência <input data-tile="alpha" type="range" min="0" max="1" step="0.05" value="${tile.alpha ?? 1}"></label>
      <label>Girar <input data-tile="rotacao" type="number" min="-360" max="360" step="15" value="${tile.rotacao || 0}"> graus</label>
      <label class="marcar"><input data-tile="escondido" type="checkbox"${tile.escondido ? ' checked' : ''}> Escondido dos jogadores</label>
      <div class="combate-acoes"><button class="botao vazado pequeno" type="button" data-tile-ordem="frente">Para a frente</button><button class="botao vazado pequeno" type="button" data-tile-ordem="tras">Para trás</button><button class="botao vazado pequeno perigo" type="button" data-tile-apagar>Apagar</button></div>`;
  }
  function apagarTileEscolhido() {
    const tile = tileEscolhido();
    if (!tile || !confirm('Apagar este tile?')) return;
    S.tileSel = null;
    renderTileOpcoes();
    op('tile.apagar', { tile: tile.id }).catch(() => {});
  }
  // Um arquivo para a mesa (mapa, tile ou imagem de token), com a medida natural.
  async function enviarMidia(arquivo) {
    const video = arquivo.type.startsWith('video/');
    const medida = await new Promise((resolve, reject) => {
      const item = document.createElement(video ? 'video' : 'img');
      const pronto = () => resolve({ largura: video ? item.videoWidth : item.naturalWidth, altura: video ? item.videoHeight : item.naturalHeight });
      if (video) { item.preload = 'metadata'; item.onloadedmetadata = pronto; } else item.onload = pronto;
      item.onerror = () => reject(new Error('Não deu para abrir esse arquivo.'));
      item.src = URL.createObjectURL(arquivo);
    });
    const response = await fetch(comCampanha('/api/mesa/midia'), { method: 'POST', headers: { 'Content-Type': arquivo.type }, body: arquivo });
    const resposta = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(resposta.erro || 'O arquivo não subiu.');
    return { midia: resposta.midia, ...medida };
  }
  async function novoTile(arquivo) {
    if (!S.cena) return;
    try {
      const { midia, largura, altura } = await enviarMidia(arquivo);
      // No meio da tela, do tamanho natural (o grande demais encolhe até metade da cena).
      const encolhe = Math.min(1, (S.cena.largura / 2) / (largura || 1), (S.cena.altura / 2) / (altura || 1));
      const w = Math.max(10, Math.round((largura || 200) * encolhe));
      const h = Math.max(10, Math.round((altura || 200) * encolhe));
      const meio = meioLivre();
      const { resultado } = await op('tile.criar', { cena: S.cena.id, midia, x: Math.round(meio.x - w / 2), y: Math.round(meio.y - h / 2), largura: w, altura: h });
      S.tileSel = resultado.tile;
      renderTileOpcoes();
      redesenhar();
    } catch (error) {
      if (error.message && !/^\d+$/.test(error.message)) aviso(error.message, 'erro');
    }
  }
  function apagarParedeEscolhida() {
    if (!S.paredeSel || !S.cena) return;
    const id = S.paredeSel;
    S.paredeSel = null;
    renderParedeOpcoes();
    op('parede.apagar', { cena: S.cena.id, paredes: [id] }).catch(() => {});
  }

  // ---------------- Vista ----------------
  function medirTela() {
    S.dpr = window.devicePixelRatio || 1;
    const { clientWidth, clientHeight } = canvas;
    canvas.width = Math.round(clientWidth * S.dpr);
    canvas.height = Math.round(clientHeight * S.dpr);
    // Celular girado, painel aberto: enquanto ninguém mexeu na vista, a cena continua inteira na tela.
    if (S.enquadrada) enquadrar();
    redesenhar();
  }
  const telaParaMundo = (sx, sy) => ({ x: sx / S.vista.escala + S.vista.x, y: sy / S.vista.escala + S.vista.y });
  // O pedaço do mapa que fica livre na tela (em px do canvas): sem a pastilha em cima, a coluna das ferramentas à
  // esquerda, o rodapé embaixo e a barra da direita (a faixa, mais o conteúdo quando aberta). No celular, a folha de
  // baixo some sozinha: não conta.
  // O que flutua sobre o mapa e tira um pedaço dele: o seletor, o lado da tela que cobre e quando conta. A área livre
  // (onde a cena se enquadra e onde o token novo entra) é o que sobra. O que for criado depois (a onda 2 da mesa: as
  // barras novas) entra aqui por Mesa.obstaculo, em vez de mais um caso dentro do areaLivre.
  //   fixo: o elemento é position: fixed (o offsetParent é null mesmo à vista); conta se tiver tamanho.
  const obstaculos = [
    { seletor: '#ferramentas', lado: 'esquerda' },
    { seletor: '#construir', lado: 'esquerda' },
    { seletor: '#zoom', lado: 'base' },
    { seletor: '#dock', lado: 'base' },
    { seletor: '#pastilha', lado: 'topo' },
    { seletor: '#rodape', lado: 'base' },
    { seletor: '#painel', lado: 'direita', quando: () => !celular() },
    // No celular, a folha aberta cobre a parte de baixo: conta o mapa que sobra acima dela.
    { seletor: '#painel', lado: 'base', fixo: true, quando: () => celular() && $('#painel').classList.contains('aberto') },
    // O Painel Tático aberto cobre a base do mapa.
    { seletor: '#painel-tatico .pt-barra', lado: 'base', quando: () => S.painel && S.painel.mostra && !painelRecolhido() }
  ];
  function obstaculo(seletor, lado, { quando = null, fixo = false } = {}) {
    if (!['esquerda', 'direita', 'topo', 'base'].includes(lado)) throw new Error(`Lado desconhecido: ${lado}`);
    obstaculos.push({ seletor, lado, quando, fixo });
  }
  function areaLivre() {
    const largura = canvas.clientWidth || 800;
    const altura = canvas.clientHeight || 600;
    const tela = canvas.getBoundingClientRect();
    let x0 = 0, y0 = 0, x1 = largura, y1 = altura;
    for (const item of obstaculos) {
      if (item.quando && !item.quando()) continue;
      const elemento = $(item.seletor);
      if (!elemento || (!item.fixo && !elemento.offsetParent)) continue;
      const caixa = elemento.getBoundingClientRect();
      if (!caixa.width || !caixa.height) continue;
      if (item.lado === 'esquerda') x0 = Math.max(x0, caixa.right - tela.left);
      if (item.lado === 'direita') x1 = Math.min(x1, caixa.left - tela.left);
      if (item.lado === 'topo') y0 = Math.max(y0, caixa.bottom - tela.top);
      if (item.lado === 'base') y1 = Math.min(y1, caixa.top - tela.top);
    }
    // O painel tático aberto cobre a base do mapa: a cena inteira cabe acima dele.
    if (S.painelAlto) y1 = Math.min(y1, altura - S.painelAlto);
    return { x0, y0, x1: Math.max(x0 + 100, x1), y1: Math.max(y0 + 100, y1) };
  }
  // O ponto do mapa no meio da área livre (onde entra o token ou o tile novo).
  function meioLivre() {
    const livre = areaLivre();
    return telaParaMundo((livre.x0 + livre.x1) / 2, (livre.y0 + livre.y1) / 2);
  }
  // A cena inteira na área livre: o mapa e os tokens que esperam na margem, fora dele.
  function enquadrar() {
    if (!S.cena) return;
    const caixa = { x0: 0, y0: 0, x1: S.cena.largura, y1: S.cena.altura };
    for (const token of S.tokens.values()) {
      const r = raioDe(token) * 1.6;
      caixa.x0 = Math.min(caixa.x0, token.x - r); caixa.y0 = Math.min(caixa.y0, token.y - r);
      caixa.x1 = Math.max(caixa.x1, token.x + r); caixa.y1 = Math.max(caixa.y1, token.y + r);
    }
    const livre = areaLivre();
    const largura = livre.x1 - livre.x0;
    const altura = livre.y1 - livre.y0;
    const escala = Math.min(largura / (caixa.x1 - caixa.x0), altura / (caixa.y1 - caixa.y0)) * 0.94;
    S.vista = { escala, x: (caixa.x0 + caixa.x1) / 2 - (livre.x0 + largura / 2) / escala, y: (caixa.y0 + caixa.y1) / 2 - (livre.y0 + altura / 2) / escala };
    S.alvoVista = null;
    S.enquadrada = true;
    redesenhar();
  }
  function centrarEm(ponto, suave = true) {
    const livre = areaLivre();
    const alvo = { x: ponto.x - (livre.x0 + livre.x1) / 2 / S.vista.escala, y: ponto.y - (livre.y0 + livre.y1) / 2 / S.vista.escala };
    if (suave) S.alvoVista = alvo; else Object.assign(S.vista, alvo);
    S.enquadrada = false;
    redesenhar();
  }
  function zoomEm(sx, sy, fator) {
    S.enquadrada = false;
    const antes = telaParaMundo(sx, sy);
    S.vista.escala = Math.min(4, Math.max(0.05, S.vista.escala * fator));
    S.vista.x = antes.x - sx / S.vista.escala;
    S.vista.y = antes.y - sy / S.vista.escala;
    S.alvoVista = null;
    redesenhar();
  }

  // ---------------- Grade e medidas ----------------
  // Centro do quadrado (tokens de tamanho ímpar) ou cruzamento da grade (tamanho par), como no Foundry.
  function encaixar(ponto, tamanho = 1) {
    const g = grade();
    if (g.tipo === 'nenhuma') return dentro(ponto);
    const s = g.tamanho;
    const eixo = (valor, origem) => (tamanho % 2 ? origem + (Math.floor((valor - origem) / s) + 0.5) * s : origem + Math.round((valor - origem) / s) * s);
    return dentro({ x: eixo(ponto.x, g.x || 0), y: eixo(ponto.y, g.y || 0) });
  }
  // Dentro do mapa ou da margem em volta dele (o padding do Foundry: o token pode esperar ali, fora do mapa).
  const margem = () => (S.cena && S.cena.margem) || { x: 0, y: 0 };
  const dentro = ponto => {
    if (!S.cena) return ponto;
    const m = margem();
    return { x: Math.round(Math.min(S.cena.largura + m.x, Math.max(-m.x, ponto.x))), y: Math.round(Math.min(S.cena.altura + m.y, Math.max(-m.y, ponto.y))) };
  };
  // Diagonal vale 1 quadrado: o padrão do Foundry ("equidistante"), que o sistema da mesa não troca. 2 m por quadrado.
  // Sem grade, em linha reta. metros: a distância na unidade da cena (m; "bit" nas arquiteturas da NET).
  function medir(a, b) {
    const g = grade();
    if (g.tipo === 'nenhuma') return { quadrados: null, metros: Math.round(Math.hypot(b.x - a.x, b.y - a.y) / g.tamanho * g.metros * 10) / 10 };
    const quadrados = Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / g.tamanho);
    return { quadrados, metros: Math.round(quadrados * g.metros * 10) / 10 };
  }
  const emMetros = () => (grade().unidade || 'm') === 'm';
  function textoDistancia(a, b) {
    const { quadrados, metros } = medir(a, b);
    const unidade = grade().unidade || 'm';
    return `${quadrados === null ? '' : `${quadrados} ${quadrados === 1 ? 'quadrado' : 'quadrados'} · `}${metros} ${unidade}`;
  }
  const NOMES_DV = { pistol: 'Pistola', smg: 'SMG', shotgun: 'Espingarda', assault: 'Assalto', sniper: 'Sniper' };
  // DV por alcance, da tabela da wiki (system-rules.js, RED p. 173).
  function dvPorAlcance(metros) {
    const limites = rules.rangeBandLimits || [];
    const faixa = limites.findIndex(limite => metros <= limite);
    if (!rules.rangeDV || faixa < 0) return metros > 0 && limites.length ? 'Fora do alcance das armas' : '';
    return `DV ${rules.rangeDV.filter(arma => NOMES_DV[arma.id]).map(arma => `${NOMES_DV[arma.id]} ${arma.dv[faixa] ?? '—'}`).join(' · ')}`;
  }

  // ---------------- Desenho ----------------
  // Imagem ou vídeo (as cenas animadas do Foundry e os nós da NET): o vídeo toca mudo, em loop, e é desenhado a cada quadro.
  function midia(src, video = false, fundo = false) {
    let item = S.imagens.get(src);
    if (item) return item;
    if (video) {
      item = document.createElement('video');
      Object.assign(item, { muted: true, loop: true, playsInline: true, autoplay: true, preload: 'auto' });
      item.addEventListener('loadeddata', redesenhar);
      item.src = src;
      item.play().catch(() => {});
    } else {
      item = new Image();
      item.onload = redesenhar;
      item.src = src;
    }
    item.dataset.src = src;
    if (fundo) item.addEventListener('error', () => aviso('O mapa desta cena não carregou.', 'erro'));
    S.imagens.set(src, item);
    return item;
  }
  const pronta = item => Boolean(item) && (item.tagName === 'VIDEO' ? item.readyState >= 2 : item.complete && item.naturalWidth > 0);
  const larguraDe = item => (item.tagName === 'VIDEO' ? item.videoWidth : item.naturalWidth);
  const alturaDe = item => (item.tagName === 'VIDEO' ? item.videoHeight : item.naturalHeight);
  function imagem(src) {
    if (!src) return null;
    const item = midia(src);
    return pronta(item) ? item : null;
  }
  const temVideo = () => Boolean(S.cena) && (Boolean(S.cena.video) || (S.cena.tiles || []).some(tile => tile.video));
  const raioDe = token => (token.tamanho || 1) * grade().tamanho * 0.44 * (token.dentro && S.tokens.has(token.dentro) ? 0.5 : 1);
  // Veículos (M17): quem está dentro fica no lugar do veículo (o servidor conta dali), mas aparece numa roda em volta do
  // centro dele, menor, por cima (para escolher, atacar, ver o HP). Os de fora primeiro, os de dentro por cima.
  function posicaoDoToken(token) {
    const veiculo = token.dentro && S.tokens.get(token.dentro);
    if (!veiculo || !veiculo.veiculo) return { x: token.x, y: token.y };
    const ocupantes = veiculo.veiculo.ocupantes.filter(id => S.tokens.has(id));
    const i = Math.max(0, ocupantes.indexOf(token.id));
    const angulo = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(1, ocupantes.length);
    const longe = ocupantes.length > 1 ? raioDe(veiculo) * 0.55 : 0;
    return { x: veiculo.vx + Math.cos(angulo) * longe, y: veiculo.vy + Math.sin(angulo) * longe };
  }
  const tokensNaOrdem = () => { const todos = [...S.tokens.values()]; return [...todos.filter(token => !token.dentro), ...todos.filter(token => token.dentro)]; };
  function tokenEm(ponto) {
    const lista = tokensNaOrdem().reverse();
    return lista.find(token => (ponto.x - token.vx) ** 2 + (ponto.y - token.vy) ** 2 <= raioDe(token) ** 2) || null;
  }
  const podeMover = token => gm() || token.meu || Boolean(token.veiculo && token.veiculo.dirijo);

  // O tempo (ms) de um token aparecer ou sumir.
  const SURGIR = 220;
  // O token com tudo o que vai em volta (os anéis, o HP, o nome, os estados).
  const tokenNaTela = (token, px) => { const folga = raioDe(token) * 1.5 + 80 * px; return naTela(token.vx, token.vy, folga); };
  function desenhar(agora) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cena = S.cena;
    if (!cena) return;
    const e = S.vista.escala * S.dpr;
    const px = 1 / S.vista.escala;
    // A explosão perto treme a tela por um instante (mesa-efeitos-tela.js).
    const treme = S.tremor || { x: 0, y: 0 };
    ctx.setTransform(e, 0, 0, e, -S.vista.x * e + treme.x * S.dpr, -S.vista.y * e + treme.y * S.dpr);
    const m = margem();
    if (m.x || m.y) {
      ctx.fillStyle = '#0e1214';
      ctx.fillRect(-m.x, -m.y, cena.largura + m.x * 2, cena.altura + m.y * 2);
      ctx.setLineDash([10 * px, 8 * px]);
      ctx.strokeStyle = 'rgba(169, 174, 170, .25)';
      ctx.lineWidth = px;
      ctx.strokeRect(-m.x, -m.y, cena.largura + m.x * 2, cena.altura + m.y * 2);
      ctx.setLineDash([]);
    }
    ctx.fillStyle = '#12171a';
    ctx.fillRect(0, 0, cena.largura, cena.altura);
    for (const baixo of S.fundosDeBaixo || []) if (pronta(baixo)) ctx.drawImage(baixo, 0, 0, cena.largura, cena.altura);
    if (pronta(S.fundo)) ctx.drawImage(S.fundo, 0, 0, cena.largura, cena.altura);
    desenharTiles(px);
    desenharCamada('chao', agora, px);
    desenharGrade(px);
    desenharLuz(agora);
    if (S.nevoaCanvas) {
      ctx.globalAlpha = verTudo() ? 0.55 : 1;
      ctx.drawImage(S.nevoaCanvas, 0, 0, cena.largura, cena.altura);
      ctx.globalAlpha = 1;
    }
    desenharAvisoDaVisao(px);
    ctx.strokeStyle = 'rgba(0, 255, 210, .35)';
    ctx.lineWidth = 2 * px;
    ctx.strokeRect(0, 0, cena.largura, cena.altura);
    desenharRegioes(px);
    desenharAreas(px);
    if (gm() && S.ferramenta === 'paredes') desenharParedes(px);
    desenharNotas(px);
    desenharPontos(px);
    desenharAgarroes(px);
    for (const { token, fim } of S.saindo) {
      ctx.globalAlpha = Math.max(0, Math.min(1, 1 - (agora - fim) / SURGIR));
      desenharToken(token, token.vx, token.vy, agora, px);
    }
    const vistos = vistosAgora();
    for (const token of tokensNaOrdem()) {
      if ((S.arrasto && S.arrasto.token === token.id) || !tokenNaTela(token, px) || (vistos && !vistos.has(token.id))) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, (agora - token.surgiu) / SURGIR));
      desenharToken(token, token.vx, token.vy, agora, px);
    }
    ctx.globalAlpha = 1;
    desenharRotulosDosAgarroes(px);
    desenharTiles(px, true);
    desenharGrupo(px);
    desenharCamada('tokens', agora, px);
    desenharTokensNaArea(px);
    if (gm() && S.ferramenta === 'tiles') desenharTileEscolhido(px);
    if (gm() && S.ferramenta === 'luzes') desenharLuzes(px);
    if (gm() && S.ferramenta === 'sons') desenharSons(px);
    desenharPortas(px);
    if (S.arrasto) desenharArrasto(agora, px);
    if (S.minhaRegua) desenharRegua(S.minhaRegua.a, S.minhaRegua.b, S.eu.cor, px);
    for (const outro of S.atividade.values()) if (outro.regua && outro.regua.length === 2) desenharRegua(outro.regua[0], outro.regua[1], outro.cor, px, outro.nome);
    desenharPings(agora, px);
    desenharCursores(agora, px);
    desenharCamada('topo', agora, px);
    if (S.como) rotulo(`Vendo como ${S.como.nome} · a tecla O volta`, S.vista.x + canvas.width / S.dpr * px / 2, S.vista.y + 58 * px, px, { tamanho: 13, cor: '#0b0d0f', fundo: '#f8ef02' });
  }
  // Tiles: imagens e vídeos postos sobre o mapa (no Foundry, os objetos do cenário e os nós da NET). O escondido só o
  // mestre recebe, e vê pela metade. por cima: os que ficam acima dos tokens (o telhado), quase transparentes com alguém
  // embaixo. Com a névoa ou a visão, o jogador os vê no chão: por cima, eles apareceriam onde ainda está escuro.
  function desenharTiles(px, porCima = false) {
    const coberto = !verTudo() && Boolean(S.nevoaCanvas || S.cena.visao);
    for (const original of S.cena.tiles || []) {
      if (Boolean(original.acima && !coberto) !== porCima) continue;
      const tile = tileVisto(original);
      if (tile.escondido && !verTudo()) continue;
      const embaixo = porCima && [...S.tokens.values()].some(token => { const p = noTile(tile, { x: token.vx, y: token.vy }); return p.x >= 0 && p.y >= 0 && p.x <= tile.largura && p.y <= tile.altura; });
      const item = midia(tile.imagem, tile.video);
      // Fora da tela (a diagonal, por causa do giro): nem desenha.
      if (!pronta(item) || !naTela(tile.x + tile.largura / 2, tile.y + tile.altura / 2, Math.hypot(tile.largura, tile.altura) / 2)) continue;
      ctx.save();
      ctx.globalAlpha = (tile.alpha ?? 1) * (tile.escondido ? 0.5 : 1) * (embaixo ? 0.3 : 1);
      ctx.translate(tile.x + tile.largura / 2, tile.y + tile.altura / 2);
      if (tile.rotacao) ctx.rotate(tile.rotacao * Math.PI / 180);
      ctx.drawImage(item, -tile.largura / 2, -tile.altura / 2, tile.largura, tile.altura);
      if (tile.escondido) {
        ctx.globalAlpha = 1;
        ctx.setLineDash([8 * px, 6 * px]);
        ctx.strokeStyle = '#f8ef02';
        ctx.lineWidth = 1.5 * px;
        ctx.strokeRect(-tile.largura / 2, -tile.altura / 2, tile.largura, tile.altura);
      }
      ctx.restore();
    }
  }
  function desenharGrade(px) {
    const g = grade();
    if (!g.visivel || g.tamanho * S.vista.escala < 7) return;
    const inicio = telaParaMundo(0, 0);
    const fim = telaParaMundo(canvas.clientWidth, canvas.clientHeight);
    const x0 = Math.max(0, inicio.x);
    const y0 = Math.max(0, inicio.y);
    const x1 = Math.min(S.cena.largura, fim.x);
    const y1 = Math.min(S.cena.altura, fim.y);
    ctx.beginPath();
    for (let x = (g.x || 0) + Math.ceil((x0 - (g.x || 0)) / g.tamanho) * g.tamanho; x <= x1; x += g.tamanho) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
    for (let y = (g.y || 0) + Math.ceil((y0 - (g.y || 0)) / g.tamanho) * g.tamanho; y <= y1; y += g.tamanho) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
    ctx.strokeStyle = S.previaGrade ? 'rgba(248, 239, 2, .55)' : 'rgba(0, 255, 210, .16)';
    ctx.lineWidth = px;
    ctx.stroke();
  }
  // Os estados de um token que o mapa escreve em cima dele: [texto, cor do fundo].
  const estadosDoToken = token => [
    // Com as condições (mesa-gestos.js), estes três são ícones no token, como as outras.
    !ganchos.cartao && token.suprimido && ['SUPRIMIDO', '#ff8a3d'],
    !ganchos.cartao && token.inconsciente && ['INCONSCIENTE', '#a9aeaa'],
    !ganchos.cartao && token.caido && ['CAÍDO', '#f8ef02'],
    token.naNet && ['NA NET', '#00ffd2']
  ].filter(Boolean);
  // O agarrão no mapa (M9b): uma faixa entre quem agarra e quem é agarrado, por baixo dos dois, e um rótulo só para o par,
  // no meio, acima dos outros estados dos dois (desenhado depois dos tokens).
  const paresDeAgarrao = () => [...S.tokens.values()].filter(token => token.agarrao && token.agarrao.papel === 'agarrando' && S.tokens.has(token.agarrao.outro))
    .map(token => [token, S.tokens.get(token.agarrao.outro)]);
  function desenharAgarroes(px) {
    for (const [token, outro] of paresDeAgarrao()) {
      ctx.beginPath();
      ctx.moveTo(token.vx, token.vy);
      ctx.lineTo(outro.vx, outro.vy);
      ctx.strokeStyle = 'rgba(255, 49, 88, .7)';
      ctx.lineWidth = Math.max(grade().tamanho * 0.12, 4 * px);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }
  function desenharRotulosDosAgarroes(px) {
    for (const [token, outro] of paresDeAgarrao()) {
      if (S.arrasto && (S.arrasto.token === token.id || S.arrasto.token === outro.id)) continue;
      const pilha = Math.max(estadosDoToken(token).length, estadosDoToken(outro).length);
      const topo = Math.min(token.vy - raioDe(token), outro.vy - raioDe(outro));
      const texto = token.agarrao.escudo ? 'ESCUDO HUMANO' : outro.agarrao && outro.agarrao.apertoDeFerro ? 'AGARRÃO · APERTO DE FERRO' : 'AGARRÃO';
      rotulo(texto, (token.vx + outro.vx) / 2, topo - (18 + pilha * 15) * px, px, { tamanho: 9, cor: '#140a04', fundo: '#ff3158' });
    }
  }
  // Cada rótulo fica pronto numa tela à parte: medir e escrever o texto a cada quadro era o que mais pesava no zoom. nitidez:
  // os pontos da tela por px do rótulo.
  const rotulos = new Map();
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => { rotulos.clear(); redesenhar(); });
  function figuraDoRotulo(texto, nitidez, { cor = '#f1f0df', fundo = 'rgba(11, 13, 15, .85)', tamanho = 12, peso = 600, borda = null }) {
    const chave = `${texto}|${nitidez}|${cor}|${fundo}|${tamanho}|${peso}|${borda}`;
    let figura = rotulos.get(chave);
    if (figura) return figura;
    const tela = document.createElement('canvas');
    const c = tela.getContext('2d');
    const fonte = `${peso} ${tamanho}px Oxanium, 'Segoe UI', sans-serif`;
    const linhas = String(texto).split('\n');
    c.font = fonte;
    const largura = Math.ceil(Math.max(...linhas.map(linha => c.measureText(linha).width)) + 10);
    const alto = Math.ceil(tamanho * 1.3 * linhas.length + 5);
    tela.width = Math.ceil(largura * nitidez);
    tela.height = Math.ceil(alto * nitidez);
    c.scale(nitidez, nitidez);
    c.fillStyle = fundo;
    c.fillRect(0, 0, largura + 1, alto + 1);
    if (borda) { c.fillStyle = borda; c.fillRect(0, 0, 2, alto + 1); }
    c.font = fonte;
    c.fillStyle = cor;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    linhas.forEach((linha, i) => c.fillText(linha, 5, 3.5 + i * tamanho * 1.3));
    figura = { tela, largura: tela.width / nitidez, alto: tela.height / nitidez };
    if (rotulos.size > 300) rotulos.delete(rotulos.keys().next().value);
    rotulos.set(chave, figura);
    return figura;
  }
  // O retângulo (o meio e a metade do tamanho) toca o pedaço do mapa que está na tela.
  const naTela = (x, y, meiaLargura, meiaAltura = meiaLargura) => {
    const { vista } = S;
    const largura = canvas.width / S.dpr / vista.escala;
    const altura = canvas.height / S.dpr / vista.escala;
    return x + meiaLargura >= vista.x && x - meiaLargura <= vista.x + largura && y + meiaAltura >= vista.y && y - meiaAltura <= vista.y + altura;
  };
  function rotulo(texto, x, y, px, { alinhar = 'center', ...jeito } = {}) {
    if (!naTela(x, y, 420 * px, 90 * px)) return;
    const { vista } = S;
    const e = vista.escala * S.dpr;
    const { tela, largura, alto } = figuraDoRotulo(texto, Math.max(1, Math.ceil(px * e * 2 - 0.01) / 2), jeito);
    // Encostado num ponto inteiro da tela, o texto não borra.
    const certo = (valor, inicio) => Math.round((valor - inicio) * e) / e + inicio;
    ctx.drawImage(tela, certo(alinhar === 'center' ? x - largura * px / 2 : x, vista.x), certo(y, vista.y), largura * px, alto * px);
  }
  const desenhista = window.mesaTokenTela.novo({ ctx, rotulo, calmo: window.mesaLuzTela.calmo });
  function desenharToken(token, x, y, agora, px, fantasma = false) {
    const r = raioDe(token);
    const escuridao = luzDaCena().escuridao || 0;
    desenhista.desenhar(token, x, y, {
      agora, px, g: grade().tamanho, r, e: S.vista.escala * S.dpr, foto: imagem(token.imagem), arte: ganchos.arte ? ganchos.arte(token, agora) : null, letras: initials(token.nome), nome: nomeCurto(token.nome), fantasma,
      vez: Boolean(S.combate && S.combate.vez === token.id), escolhido: S.selecionado === token.id, estados: estadosDoToken(token), condicoes: ganchos.condicoes ? ganchos.condicoes(token) : null,
      nivel: escuridao ? motorDaLuz.claridade({ x, y }, escuridao, gm()) : 1, sobre: Boolean(S.mouse) && Math.hypot(S.mouse.x - x, S.mouse.y - y) <= r
    });
  }
  // O arrasto: o fantasma na origem, o caminho com as paradas e os metros. A cor é a do movimento do RED: verde até onde o
  // token anda, amarelo até onde corre, vermelho além disso (ou na parede, que o servidor também recusa).
  const CORES_DO_PASSO = { anda: '#57e389', corre: '#f8ef02', alem: '#ff3158', livre: '#f1f0df' };
  function desenharArrasto(agora, px) {
    const token = S.tokens.get(S.arrasto.token);
    if (!token) return;
    const { origem, alvo, paradas, pos } = S.arrasto;
    desenharToken(token, origem.x, origem.y, agora, px, true);
    const pontos = CAM.montar(origem, paradas, alvo);
    const fechado = gm() ? -1 : VIS.trechoBloqueado((S.cena && S.cena.paredes) || [], pontos);
    const move = emMetros() ? token.move : 0;
    const passos = [];
    const regioes = regioesDaCena();
    let metros = 0;
    let custo = 0;
    let quadrados = 0;
    for (let i = 1; i < pontos.length; i += 1) {
      const a = pontos[i - 1];
      const b = pontos[i];
      const trecho = medir(a, b);
      const n = Math.max(1, trecho.quadrados ?? 12);
      for (let k = 1; k <= n; k += 1) {
        const ponto = t => ({ x: a.x + (b.x - a.x) * t / n, y: a.y + (b.y - a.y) * t / n });
        // O terreno difícil (as regiões que eu vejo): o passo custa o fator do meio dele.
        custo += (trecho.metros / n) * RG.fatorEm(regioes, ponto(k - 0.5));
        passos.push({ a: ponto(k - 1), b: ponto(k), cor: fechado >= 0 && i - 1 >= fechado ? CORES_DO_PASSO.alem : CORES_DO_PASSO[CAM.faixa(custo, move)] });
      }
      metros += trecho.metros;
      quadrados += trecho.quadrados || 0;
    }
    metros = Math.round(metros * 10) / 10;
    custo = Math.round(custo * 10) / 10;
    const cor = passos.length ? passos[passos.length - 1].cor : CORES_DO_PASSO.livre;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (passos.length) {
      ctx.beginPath();
      pontos.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = 'rgba(5, 7, 8, .75)';
      ctx.lineWidth = 8 * px;
      ctx.stroke();
      ctx.lineWidth = 4 * px;
      for (const passo of passos) { ctx.beginPath(); ctx.moveTo(passo.a.x, passo.a.y); ctx.lineTo(passo.b.x, passo.b.y); ctx.strokeStyle = passo.cor; ctx.stroke(); }
      for (const passo of passos) { ctx.beginPath(); ctx.arc(passo.b.x, passo.b.y, 3.5 * px, 0, Math.PI * 2); ctx.fillStyle = passo.cor; ctx.fill(); }
      // Onde ele vai parar: o lugar que ocupa na grade.
      const lado = (token.tamanho || 1) * grade().tamanho;
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = cor;
      ctx.fillRect(alvo.x - lado / 2, alvo.y - lado / 2, lado, lado);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2 * px;
      ctx.strokeStyle = cor;
      ctx.strokeRect(alvo.x - lado / 2, alvo.y - lado / 2, lado, lado);
    }
    paradas.forEach((parada, i) => {
      ctx.beginPath();
      ctx.arc(parada.x, parada.y, 9 * px, 0, Math.PI * 2);
      ctx.fillStyle = '#0b0d0f';
      ctx.fill();
      ctx.lineWidth = 2 * px;
      ctx.strokeStyle = '#f8ef02';
      ctx.stroke();
      ctx.fillStyle = '#f8ef02';
      ctx.font = `700 ${10 * px}px Oxanium, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), parada.x, parada.y + 0.5 * px);
    });
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    desenharToken(token, pos.x, pos.y, agora, px);
    const unidade = grade().unidade || 'm';
    let texto = `${grade().tipo === 'nenhuma' ? '' : `${quadrados} ${quadrados === 1 ? 'quadrado' : 'quadrados'} · `}${metros} ${unidade}`;
    if (custo > metros) texto += ` · custa ${custo} ${unidade} (terreno difícil)`;
    if (move) { const { anda, corre } = CAM.limites(move); texto += `\nMOVE ${move}: anda ${anda} m, corre ${corre} m`; }
    if (fechado >= 0) texto += '\nUma parede no caminho';
    rotulo(texto, pos.x + raioDe(token) + 8 * px, pos.y - 20 * px, px, { alinhar: 'left', cor, borda: cor });
  }
  // Uma parada no caminho do arrasto (Espaço ou o botão direito); Backspace tira a última.
  function marcarParada() {
    if (!S.arrasto) return false;
    const { paradas, alvo, origem } = S.arrasto;
    const ultima = paradas[paradas.length - 1] || origem;
    if (ultima.x === alvo.x && ultima.y === alvo.y) return true;
    if (paradas.length >= CAM.MAX_PARADAS) { aviso(`Até ${CAM.MAX_PARADAS} paradas no caminho.`); return true; }
    paradas.push({ x: alvo.x, y: alvo.y });
    redesenhar();
    return true;
  }
  function tirarParada() {
    if (!S.arrasto || !S.arrasto.paradas.length) return false;
    S.arrasto.paradas.pop();
    redesenhar();
    return true;
  }
  function desenharRegua(a, b, cor, px, nome = '') {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = 'rgba(11, 13, 15, .8)';
    ctx.lineWidth = 6 * px;
    ctx.stroke();
    ctx.strokeStyle = cor;
    ctx.lineWidth = 3 * px;
    ctx.stroke();
    for (const ponto of [a, b]) {
      ctx.beginPath();
      ctx.arc(ponto.x, ponto.y, 5 * px, 0, Math.PI * 2);
      ctx.fillStyle = cor;
      ctx.fill();
    }
    const dv = emMetros() ? dvPorAlcance(medir(a, b).metros) : '';
    const texto = `${nome ? `${nome}: ` : ''}${textoDistancia(a, b)}${dv ? `\n${dv}` : ''}`;
    // Acima da ponta: embaixo dela fica o nome do cursor de quem mede.
    rotulo(texto, b.x + 12 * px, b.y - (dv ? 52 : 30) * px, px, { alinhar: 'left', borda: cor, tamanho: 12 });
  }
  function desenharPings(agora, px) {
    S.pings = S.pings.filter(ping => agora - ping.inicio < 1800);
    for (const ping of S.pings) {
      const t = (agora - ping.inicio) / 1800;
      for (let i = 0; i < 3; i += 1) {
        const fase = (t + i / 3) % 1;
        ctx.beginPath();
        ctx.arc(ping.x, ping.y, (12 + fase * 70) * px, 0, Math.PI * 2);
        ctx.strokeStyle = ping.cor;
        ctx.globalAlpha = (1 - fase) * (1 - t * 0.5);
        ctx.lineWidth = 3 * px;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
  function desenharCursores(agora, px) {
    for (const [id, outro] of S.atividade) {
      if (agora - outro.quando > 15000) { S.atividade.delete(id); continue; }
      if (!outro.cursor || agora - outro.quando > 6000) continue;
      const { x, y } = outro.cursor;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 14 * px, y + 5 * px);
      ctx.lineTo(x + 5 * px, y + 14 * px);
      ctx.closePath();
      ctx.fillStyle = outro.cor;
      ctx.fill();
      ctx.strokeStyle = '#0b0d0f';
      ctx.lineWidth = 1.5 * px;
      ctx.stroke();
      rotulo(outro.nome, x + 12 * px, y + 14 * px, px, { alinhar: 'left', tamanho: 11, cor: '#0b0d0f', fundo: outro.cor });
    }
  }

  // Um quadro por vez, só quando algo muda ou anima.
  function quadro(agora) {
    requestAnimationFrame(quadro);
    conferirAndar();
    const dt = Math.min(0.05, (agora - (S.ultimoQuadro || agora)) / 1000);
    S.ultimoQuadro = agora;
    let anima = false;
    for (const { token } of S.saindo) CAM.passo(token, agora);
    if (S.saindo.length) { S.saindo = S.saindo.filter(item => agora - item.fim < SURGIR); anima = true; }
    for (const token of tokensNaOrdem()) {
      if (agora - token.surgiu < SURGIR + 50) anima = true;
      if (token.anda && !token.dentro) { CAM.passo(token, agora); anima = true; continue; }
      const alvo = posicaoDoToken(token);
      const dx = alvo.x - token.vx;
      const dy = alvo.y - token.vy;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) { token.vx = alvo.x; token.vy = alvo.y; continue; }
      const passo = Math.min(1, dt * 10);
      token.vx += dx * passo;
      token.vy += dy * passo;
      anima = true;
    }
    if (S.alvoVista) {
      const passo = Math.min(1, dt * 6);
      S.vista.x += (S.alvoVista.x - S.vista.x) * passo;
      S.vista.y += (S.alvoVista.y - S.vista.y) * passo;
      if (Math.abs(S.alvoVista.x - S.vista.x) < 0.5 && Math.abs(S.alvoVista.y - S.vista.y) < 0.5) S.alvoVista = null;
      anima = true;
    }
    if (S.pings.length || S.atividade.size || temVideo()) anima = true;
    if (S.luzQuer === 1 || (S.luzQuer === 2 && agora - S.luzEm >= 30)) anima = true;
    if (S.combate && S.combate.vez && S.tokens.has(S.combate.vez)) anima = true;
    if ([...S.tokens.values()].some(token => token.estado === 'Mortalmente Ferido' && !token.morto)) anima = true;
    if (S.sujo || anima) { S.sujo = false; desenhar(agora); posicionarHud(); }
  }

  // ---------------- Mouse, toque e teclado ----------------
  const ponteiros = new Map();
  let gesto = null;
  let seguraTimer = null;
  const posicao = event => { const caixa = canvas.getBoundingClientRect(); return { x: event.clientX - caixa.left, y: event.clientY - caixa.top }; };
  function fazerPing(ponto, puxar) {
    if (!S.cena) return;
    S.pings.push({ x: ponto.x, y: ponto.y, cor: S.eu.cor, inicio: performance.now() });
    atividade({ ping: { x: ponto.x, y: ponto.y, puxar: Boolean(puxar && gm()) } }, true);
    if (puxar && gm()) aviso('Todos foram trazidos para o ping.', 'destaque');
    redesenhar();
  }
  function pintar(ponto) {
    if (!gesto || gesto.tipo !== 'nevoa' || !S.cena || !S.cena.nevoa.ativa) return;
    const r = S.nevoaRaio * grade().tamanho;
    if (gesto.ultimo && Math.hypot(ponto.x - gesto.ultimo.x, ponto.y - gesto.ultimo.y) < r * 0.35) return;
    gesto.ultimo = ponto;
    const traco = { modo: gesto.modo, x: Math.round(ponto.x), y: Math.round(ponto.y), r: Math.round(r) };
    S.nevoaLocal.push(traco);
    aplicarTraco(traco);
    gesto.pontos.push({ x: traco.x, y: traco.y });
    if (!gesto.timer) gesto.timer = setTimeout(() => enviarNevoa(gesto), 120);
    redesenhar();
  }
  function enviarNevoa(g) {
    if (!g) return;
    clearTimeout(g.timer);
    g.timer = null;
    if (!g.pontos.length) return;
    const pontos = g.pontos.splice(0, 60);
    op('nevoa.traco', { cena: S.cena.id, modo: g.modo, r: Math.round(S.nevoaRaio * grade().tamanho), pontos, gesto: g.id }).catch(() => construirNevoa());
    if (g.pontos.length) g.timer = setTimeout(() => enviarNevoa(g), 120);
  }

  canvas.addEventListener('contextmenu', event => event.preventDefault());
  // O segundo botão, com o primeiro preso no arrasto, não manda pointerdown: só mousedown.
  canvas.addEventListener('mousedown', event => { if (event.button === 2 && marcarParada()) event.preventDefault(); });
  for (const combinacao of [' ', 'shift+ ']) teclas.set(combinacao, marcarParada);
  teclas.set('backspace', tirarParada);
  canvas.addEventListener('pointerdown', event => {
    canvas.setPointerCapture(event.pointerId);
    const tela = posicao(event);
    ponteiros.set(event.pointerId, tela);
    clearTimeout(seguraTimer);
    if (ponteiros.size === 2) {
      // Dois dedos: pinça (aproximar e arrastar o mapa). Cancela o que o primeiro dedo começou.
      if (gesto && gesto.tipo === 'token') S.arrasto = null;
      const [p1, p2] = [...ponteiros.values()];
      gesto = { tipo: 'pinca', distancia: Math.hypot(p1.x - p2.x, p1.y - p2.y), meio: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, vista: { ...S.vista } };
      redesenhar();
      return;
    }
    if (ponteiros.size > 2 || !S.cena) return;
    const mundo = telaParaMundo(tela.x, tela.y);
    S.mouse = mundo;
    // Escolhendo o alvo do ataque: o clique num token marca o alvo (não troca a seleção).
    if (S.escolhendoAlvo && S.ataque) {
      const alvo = tokenEm(mundo);
      if (alvo && alvo.id !== S.ataque.token) { S.ataque.alvo = alvo.id; escolherAlvoNoMapa(false); }
      return;
    }
    if (event.button === 1 || event.button === 2) { gesto = { tipo: 'pan', inicio: tela, vista: { ...S.vista }, menu: event.button === 2 && S.ferramenta === 'mover' }; return; }
    if (S.ferramenta === 'regua') {
      const a = event.shiftKey ? dentro(mundo) : encaixar(mundo);
      gesto = { tipo: 'regua', inicio: tela };
      S.minhaRegua = { a, b: a };
      clearTimeout(S.reguaTimer);
      return;
    }
    if (S.ferramenta === 'ping') { fazerPing(mundo, event.shiftKey); gesto = null; return; }
    if (S.ferramenta === 'nevoa' && gm()) {
      if (!S.cena.nevoa.ativa) { aviso('Ligue a névoa desta cena na aba Cena.'); return; }
      // O id junta os pedidos da mesma pincelada num desfazer só. O inicio mede o arrasto (sem ele, o pointermove quebrava e
      // a pincelada ficava só no primeiro ponto).
      gesto = { tipo: 'nevoa', inicio: tela, modo: event.altKey ? (S.nevoaModo === 'revelar' ? 'cobrir' : 'revelar') : S.nevoaModo, pontos: [], ultimo: null, timer: null, id: Math.random().toString(36).slice(2, 10) };
      pintar(mundo);
      return;
    }
    const camada = camadaDaFerramenta();
    if (camada && !S.poligono) {
      const item = itemDaCamadaEm(camada, mundo);
      if (event.ctrlKey || event.metaKey) {
        if (item) { alternarNoGrupo(camada, item.id); gesto = null; return; }
        gesto = { tipo: 'grupo-laco', inicio: tela, lista: camada, a: mundo };
        S.grupoLaco = { a: mundo, b: mundo };
        return;
      }
      if (item && S.grupo.lista === camada && S.grupo.ids.has(item.id) && idsDoGrupo().length > 1) {
        gesto = { tipo: 'grupo-mover', inicio: tela, de: mundo };
        return;
      }
      soltarGrupo();
    }
    if (S.ferramenta === 'luzes' && gm()) {
      const luz = luzEm(mundo);
      if (luz) {
        S.luzSel = luz.id;
        renderLuzOpcoes();
        gesto = { tipo: 'luz-mover', inicio: tela, luz: luz.id, desloc: { x: mundo.x - luz.x, y: mundo.y - luz.y } };
      } else if (S.luzSel) {
        // Com uma escolhida, o clique fora só solta a escolha (o próximo põe uma luz).
        S.luzSel = null;
        renderLuzOpcoes();
        gesto = { tipo: 'pan-talvez', inicio: tela, vista: { ...S.vista } };
      } else {
        gesto = { tipo: 'luz-nova', inicio: tela, vista: { ...S.vista }, ponto: dentro(mundo) };
      }
      redesenhar();
      return;
    }
    // Sons: clique num escolhe (e arrastar move); com um escolhido, o clique fora solta; senão, põe um som ali.
    if (S.ferramenta === 'sons' && gm()) {
      const som = somEm(mundo);
      if (som) {
        S.somSel = som.id;
        renderSomOpcoes();
        gesto = { tipo: 'som-mover', inicio: tela, som: som.id, desloc: { x: mundo.x - som.x, y: mundo.y - som.y } };
      } else if (S.somSel) {
        S.somSel = null;
        renderSomOpcoes();
        gesto = { tipo: 'pan-talvez', inicio: tela, vista: { ...S.vista } };
      } else {
        gesto = { tipo: 'som-novo', inicio: tela, vista: { ...S.vista }, ponto: dentro(mundo) };
      }
      redesenhar();
      return;
    }
    // Notas: clique numa escolhe (e arrastar move); com uma escolhida, o clique fora solta; senão, põe uma nota ali.
    if (S.ferramenta === 'notas' && gm()) {
      const nota = notaEm(mundo);
      if (nota) {
        S.notaSel = nota.id;
        renderNotaOpcoes();
        gesto = { tipo: 'nota-mover', inicio: tela, nota: nota.id, desloc: { x: mundo.x - nota.x, y: mundo.y - nota.y } };
      } else if (S.notaSel) {
        S.notaSel = null;
        renderNotaOpcoes();
        gesto = { tipo: 'pan-talvez', inicio: tela, vista: { ...S.vista } };
      } else {
        gesto = { tipo: 'nota-nova', inicio: tela, vista: { ...S.vista }, ponto: dentro(mundo) };
      }
      redesenhar();
      return;
    }
    // Pontos de acesso: clique num escolhe (e arrastar move); com um escolhido, o clique fora solta; senão, põe um ali (no
    // centro do quadrado; Shift solta da grade).
    if (S.ferramenta === 'net' && gm()) {
      const ponto = pontoEm(mundo);
      if (ponto) {
        S.pontoSel = ponto.id;
        renderPontoOpcoes();
        gesto = { tipo: 'ponto-mover', inicio: tela, ponto: ponto.id, desloc: { x: mundo.x - ponto.x, y: mundo.y - ponto.y } };
        S.pontoArrastando = true;
      } else if (S.pontoSel) {
        S.pontoSel = null;
        renderPontoOpcoes();
        gesto = { tipo: 'pan-talvez', inicio: tela, vista: { ...S.vista } };
      } else {
        gesto = { tipo: 'ponto-novo', inicio: tela, vista: { ...S.vista }, lugar: event.shiftKey ? dentro(mundo) : encaixar(mundo) };
      }
      redesenhar();
      return;
    }
    if (S.ferramenta === 'tiles' && gm()) {
      const atual = tileEscolhido();
      if (atual && naAlca(tileVisto(atual), mundo)) { gesto = { tipo: 'tile-tamanho', inicio: tela, tile: atual.id }; return; }
      const tile = tileEm(mundo);
      if (tile) {
        S.tileSel = tile.id;
        renderTileOpcoes();
        gesto = { tipo: 'tile-mover', inicio: tela, tile: tile.id, desloc: { x: mundo.x - tile.x, y: mundo.y - tile.y } };
      } else {
        S.tileSel = null;
        renderTileOpcoes();
        gesto = { tipo: 'pan-talvez', inicio: tela, vista: { ...S.vista } };
      }
      redesenhar();
      return;
    }
    // Regiões (M27): clique numa escolhe (arrastar move); no vazio, arrastar põe uma nova. O polígono vai de clique em
    // clique (arrastar move o mapa).
    if (S.ferramenta === 'regioes' && gm()) {
      const ponto = event.shiftKey ? dentro(mundo) : encaixarMeio(mundo);
      const regiao = !S.poligono && regiaoEm(mundo);
      if (S.poligono || (!regiao && S.regiao.forma === 'poligono')) {
        if (S.regiaoSel) { S.regiaoSel = null; renderRegioesOpcoes(); }
        gesto = { tipo: 'pan-talvez', inicio: tela, vista: { ...S.vista }, alvo: { abrir: () => pontoDoPoligono(ponto) } };
      } else if (regiao) {
        S.regiaoSel = regiao.id;
        renderRegioesOpcoes();
        gesto = { tipo: 'regiao-mover', inicio: tela, regiao: regiao.id, de: mundo };
      } else {
        if (S.regiaoSel) { S.regiaoSel = null; renderRegioesOpcoes(); }
        gesto = { tipo: 'regiao-nova', inicio: tela, a: ponto };
        S.regiaoPrevia = novaFormaDeRegiao(S.regiao.forma, ponto, ponto);
      }
      redesenhar();
      return;
    }
    // Áreas: clique numa escolhe (a sua, arrastar move); arrastar no vazio põe uma nova.
    if (S.ferramenta === 'areas') {
      const tolerancia = 6 / S.vista.escala;
      const acertada = [...desenhosDaCena()].reverse().find(desenho => MA.acerta(desenho, mundo, tolerancia));
      if (acertada) {
        S.areaSel = acertada.id;
        renderAreasOpcoes();
        gesto = { tipo: 'area-mover', inicio: tela, area: acertada.id, de: mundo, pode: acertada.meu };
        S.areaArrastando = true;
      } else {
        // No vazio: solta a escolhida e começa uma nova (o clique sem arrastar não põe nada).
        if (S.areaSel) { S.areaSel = null; renderAreasOpcoes(); }
        const forma = S.area.forma;
        const a = forma === 'livre' || event.shiftKey ? dentro(mundo) : encaixarMeio(mundo);
        gesto = { tipo: 'area-nova', inicio: tela, a, forma };
        S.areaPrevia = novaArea(forma, a, a);
        S.areaArrastando = true;
      }
      redesenhar();
      return;
    }
    if (S.ferramenta === 'paredes' && gm()) {
      const a = encaixarParede(mundo, event.shiftKey);
      gesto = { tipo: 'parede', inicio: tela, a, b: a, perto: paredeEm(mundo) };
      return;
    }
    // Itens: clique num monte abre (e arrastar move); no vazio, o mestre põe um novo ali.
    if (S.ferramenta === 'itens' && gm()) {
      const ponto = event.shiftKey ? dentro(mundo) : encaixar(mundo);
      gesto = { tipo: 'pan-talvez', inicio: tela, vista: { ...S.vista }, alvo: alvoEm(mundo) || { abrir: () => avisarModulos('itens.novo', ponto) } };
      return;
    }
    // A porta: clique abre ou fecha; o mestre tranca e destranca com Shift.
    const porta = portaEm(mundo);
    if (porta) {
      const estado = gm() && event.shiftKey ? (porta.estado === 2 ? 0 : 2) : undefined;
      op('porta', { parede: porta.id, ...(estado === undefined ? {} : { estado }) }).catch(() => {});
      gesto = null;
      return;
    }
    const token = tokenEm(mundo);
    const alvo = alvoEm(mundo);
    if (token) {
      // O clique esquerdo só escolhe o token (o teclado move) e abre o painel dele embaixo; o HUD é do botão direito.
      if (S.hudAberto) { S.hudAberto = null; renderHud(); }
      if (!(ganchos.apertarToken && ganchos.apertarToken(token, event))) selecionar(token.id);
      if (!celular() && store.get('painel:recolhido') === '1' && token.tipo !== 'livre' && (gm() || token.meu)) painelAberto(true);
      gesto = { tipo: 'token-talvez', alvo, token: token.id, inicio: tela, pode: podeMover(token), desloc: { x: mundo.x - token.vx, y: mundo.y - token.vy }, origem: { x: token.x, y: token.y } };
    } else {
      // Sem token: o clique (sem arrastar) num ponto de acesso conecta; num alfinete, abre a nota.
      const ponto = pontoEm(mundo);
      const nota = ponto ? null : notaEm(mundo);
      gesto = { tipo: 'pan-talvez', inicio: tela, vista: { ...S.vista }, nota: nota ? nota.id : null, pontoNet: ponto ? ponto.id : null, alvo: ponto || nota ? null : alvo,
        // No mouse, arrastar no vazio de verdade escolhe os tokens do retângulo (o mapa anda com o botão direito ou o do meio).
        laco: ganchos.laco && !ponto && !nota && !alvo && S.ferramenta === 'mover' && event.pointerType !== 'touch' ? mundo : null };
    }
    // Segurar parado faz um ping (com Shift, o mestre traz todos). No toque, o gesto segurar abre o menu (o do token ou o do
    // mapa, que tem o ping): o dedo parado para pensar fazia pings sem querer.
    const shift = event.shiftKey;
    seguraTimer = setTimeout(() => { if (gesto && !gesto.moveu && ponteiros.size === 1) { if (!(ganchos.segurar && ganchos.segurar(event, token, mundo))) fazerPing(mundo, shift); gesto = null; } }, 600);
  });
  canvas.addEventListener('pointermove', event => {
    const tela = posicao(event);
    if (ponteiros.has(event.pointerId)) ponteiros.set(event.pointerId, tela);
    const mundo = telaParaMundo(tela.x, tela.y);
    S.mouse = mundo;
    if (S.cena && compartilho() && event.pointerType === 'mouse') atividade({ cursor: mundo });
    if (gesto && gesto.tipo === 'pinca' && ponteiros.size >= 2) {
      const [p1, p2] = [...ponteiros.values()];
      const distancia = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const meio = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const ancora = { x: gesto.meio.x / gesto.vista.escala + gesto.vista.x, y: gesto.meio.y / gesto.vista.escala + gesto.vista.y };
      S.enquadrada = false;
      S.vista.escala = Math.min(4, Math.max(0.05, gesto.vista.escala * distancia / Math.max(1, gesto.distancia)));
      S.vista.x = ancora.x - meio.x / S.vista.escala;
      S.vista.y = ancora.y - meio.y / S.vista.escala;
      S.alvoVista = null;
      redesenhar();
      return;
    }
    if (!gesto) {
      if (S.poligono) redesenhar();
      const sobre = S.ferramenta === 'mover' && S.cena && tokenEm(mundo);
      // O ponto de acesso sob o mouse mostra o alcance (no Mover e na ferramenta NET).
      const ponto = S.cena && !sobre && (S.ferramenta === 'mover' || S.ferramenta === 'net') ? pontoEm(mundo) : null;
      if ((ponto ? ponto.id : null) !== S.pontoSobre) { S.pontoSobre = ponto ? ponto.id : null; redesenhar(); }
      const clicavel = S.cena && (ponto || (S.ferramenta === 'mover' && (portaEm(mundo) || (!sobre && notaEm(mundo)) || alvoEm(mundo))) || (S.ferramenta === 'notas' && notaEm(mundo)) || (S.ferramenta === 'itens' && alvoEm(mundo)));
      canvas.style.cursor = clicavel ? 'pointer' : sobre && podeMover(sobre) ? 'grab' : '';
      return;
    }
    if (!gesto.moveu && Math.hypot(tela.x - gesto.inicio.x, tela.y - gesto.inicio.y) > 5) { gesto.moveu = true; clearTimeout(seguraTimer); }
    if (gesto.tipo === 'token-talvez' && gesto.moveu) {
      if (gesto.pode) {
        gesto.tipo = 'token';
        S.arrasto = { token: gesto.token, origem: gesto.origem, pos: gesto.origem, alvo: gesto.origem, paradas: [] };
        canvas.classList.add('arrastando');
      } else {
        gesto = { tipo: 'pan', inicio: gesto.inicio, vista: { ...S.vista }, moveu: true };
      }
    }
    if (gesto.tipo === 'pan-talvez' && gesto.moveu) gesto.tipo = gesto.alvo && gesto.alvo.mover ? 'alvo-mover' : gesto.laco ? 'laco' : 'pan';
    if (gesto.tipo === 'laco') { ganchos.laco(gesto.laco, mundo); return; }
    if (gesto.tipo === 'grupo-laco') { S.grupoLaco = { a: gesto.a, b: mundo }; redesenhar(); return; }
    if (gesto.tipo === 'grupo-mover') {
      if (!gesto.moveu) return;
      // De meio em meio quadrado (Shift solta), como cada uma delas anda sozinha.
      const passo = event.shiftKey || grade().tipo === 'nenhuma' ? 1 : grade().tamanho / 2;
      S.grupoMovido = { dx: Math.round((mundo.x - gesto.de.x) / passo) * passo, dy: Math.round((mundo.y - gesto.de.y) / passo) * passo };
      redesenhar();
      return;
    }
    if (gesto.tipo === 'alvo-mover') {
      gesto.ponto = event.shiftKey ? dentro(mundo) : encaixar(mundo);
      gesto.alvo.mover(gesto.ponto);
      return;
    }
    if (gesto.tipo === 'luz-nova' && gesto.moveu) gesto = { tipo: 'pan', inicio: gesto.inicio, vista: gesto.vista, moveu: true };
    if (gesto.tipo === 'som-novo' && gesto.moveu) gesto = { tipo: 'pan', inicio: gesto.inicio, vista: gesto.vista, moveu: true };
    if (gesto.tipo === 'nota-nova' && gesto.moveu) gesto = { tipo: 'pan', inicio: gesto.inicio, vista: gesto.vista, moveu: true };
    if (gesto.tipo === 'ponto-novo' && gesto.moveu) gesto = { tipo: 'pan', inicio: gesto.inicio, vista: gesto.vista, moveu: true };
    if (gesto.tipo === 'ponto-mover' && gesto.moveu) {
      const solto = dentro({ x: mundo.x - gesto.desloc.x, y: mundo.y - gesto.desloc.y });
      S.pontoPrevia = { id: gesto.ponto, ...(event.shiftKey ? solto : encaixar(solto)) };
      redesenhar();
      return;
    }
    if (gesto.tipo === 'nota-mover' && gesto.moveu) {
      S.notaPrevia = { id: gesto.nota, ...dentro({ x: mundo.x - gesto.desloc.x, y: mundo.y - gesto.desloc.y }) };
      redesenhar();
      return;
    }
    if (gesto.tipo === 'pan') {
      S.enquadrada = false;
      S.vista.x = gesto.vista.x - (tela.x - gesto.inicio.x) / S.vista.escala;
      S.vista.y = gesto.vista.y - (tela.y - gesto.inicio.y) / S.vista.escala;
      S.alvoVista = null;
      redesenhar();
    } else if (gesto.tipo === 'token' && S.arrasto) {
      const token = S.tokens.get(gesto.token);
      if (!token) { S.arrasto = null; gesto = null; return; }
      const pos = dentro({ x: mundo.x - gesto.desloc.x, y: mundo.y - gesto.desloc.y });
      // Shift solta fora da grade (no Foundry, o mesmo: snap = !shiftKey ao arrastar).
      S.arrasto.pos = pos;
      S.arrasto.alvo = event.shiftKey ? pos : encaixar(pos, token.tamanho);
      redesenhar();
    } else if (gesto.tipo === 'regua') {
      S.minhaRegua.b = event.shiftKey ? dentro(mundo) : encaixar(mundo);
      if (compartilho()) atividade({ regua: [S.minhaRegua.a, S.minhaRegua.b] });
      redesenhar();
    } else if (gesto.tipo === 'regiao-nova') {
      S.regiaoPrevia = novaFormaDeRegiao(S.regiao.forma, gesto.a, event.shiftKey ? mundo : encaixarMeio(mundo, false));
      redesenhar();
    } else if (gesto.tipo === 'regiao-mover' && gesto.moveu) {
      S.regiaoMovida = { id: gesto.regiao, dx: Math.round(mundo.x - gesto.de.x), dy: Math.round(mundo.y - gesto.de.y) };
      redesenhar();
    } else if (gesto.tipo === 'area-nova' && S.areaPrevia) {
      if (gesto.forma === 'livre') {
        const ultimo = S.areaPrevia.pontos[S.areaPrevia.pontos.length - 1];
        if (Math.hypot(mundo.x - ultimo[0], mundo.y - ultimo[1]) * S.vista.escala >= 4 && S.areaPrevia.pontos.length < 1000) S.areaPrevia.pontos.push([Math.round(mundo.x), Math.round(mundo.y)]);
      } else S.areaPrevia = novaArea(gesto.forma, gesto.a, event.shiftKey ? mundo : encaixarMeio(mundo, false));
      redesenhar();
    } else if (gesto.tipo === 'area-mover' && gesto.moveu && gesto.pode) {
      const desenho = desenhosDaCena().find(item => item.id === gesto.area);
      if (desenho) {
        const solto = { x: desenho.x + mundo.x - gesto.de.x, y: desenho.y + mundo.y - gesto.de.y };
        const novo = desenho.tipo === 'livre' || event.shiftKey ? solto : encaixarMeio(solto);
        S.areaMovida = { id: desenho.id, dx: Math.round(novo.x - desenho.x), dy: Math.round(novo.y - desenho.y) };
        renderAreasOpcoes();
      }
      redesenhar();
    } else if (gesto.tipo === 'nevoa') {
      pintar(mundo);
    } else if (gesto.tipo === 'parede' && gesto.moveu) {
      gesto.b = encaixarParede(mundo, event.shiftKey);
      redesenhar();
    } else if (gesto.tipo === 'luz-mover' && gesto.moveu) {
      S.luzPrevia = { id: gesto.luz, ...dentro({ x: mundo.x - gesto.desloc.x, y: mundo.y - gesto.desloc.y }) };
      redesenhar();
    } else if (gesto.tipo === 'som-mover' && gesto.moveu) {
      S.somPrevia = { id: gesto.som, ...dentro({ x: mundo.x - gesto.desloc.x, y: mundo.y - gesto.desloc.y }) };
      redesenhar();
    } else if ((gesto.tipo === 'tile-mover' || gesto.tipo === 'tile-tamanho') && gesto.moveu) {
      const tile = (S.cena.tiles || []).find(item => item.id === gesto.tile);
      if (!tile) return;
      if (gesto.tipo === 'tile-mover') {
        S.tilePrevia = { id: tile.id, ...encaixarCanto({ x: mundo.x - gesto.desloc.x, y: mundo.y - gesto.desloc.y }, event.shiftKey) };
      } else {
        // De meio em meio quadrado (Shift solta).
        const passo = event.shiftKey || grade().tipo === 'nenhuma' ? 1 : grade().tamanho / 2;
        const p = noTile(tile, mundo);
        S.tilePrevia = { id: tile.id, largura: Math.max(passo, Math.round(p.x / passo) * passo), altura: Math.max(passo, Math.round(p.y / passo) * passo) };
      }
      redesenhar();
    }
  });
  function terminarGesto(event, cancelar = false) {
    ponteiros.delete(event.pointerId);
    clearTimeout(seguraTimer);
    canvas.classList.remove('arrastando');
    if (!gesto) return;
    if (gesto.tipo === 'pinca') { if (ponteiros.size < 2) gesto = null; return; }
    const atual = gesto;
    gesto = null;
    if (atual.alvo && !atual.moveu && !cancelar && ['token-talvez', 'pan-talvez'].includes(atual.tipo)) atual.alvo.abrir();
    else if (atual.tipo === 'alvo-mover') atual.alvo.soltar(atual.ponto);
    else if (atual.tipo === 'token' && S.arrasto) {
      const alvo = S.arrasto.alvo;
      const { pos: solto, paradas } = S.arrasto;
      S.arrasto = null;
      const token = S.tokens.get(atual.token);
      const veiculo = token && !token.veiculo && [...S.tokens.values()].find(item => item.veiculo && item.id !== token.id && item.id !== token.dentro && Math.hypot(solto.x - item.vx, solto.y - item.vy) <= raioDe(item));
      if (cancelar || !token || (ganchos.soltarToken && ganchos.soltarToken(token, alvo))) { /* nada, ou os escolhidos andaram juntos */ }
      else if (veiculo && (gm() || token.meu)) op('veiculo.embarcar', { token: token.id, veiculo: veiculo.id }).catch(() => {});
      else if (token.dentro) op('veiculo.descer', { token: token.id, x: alvo.x, y: alvo.y }).catch(() => {});
      else moverToken(atual.token, alvo, paradas);
      redesenhar();
    } else if (atual.tipo === 'grupo-laco') {
      const laco = S.grupoLaco;
      S.grupoLaco = null;
      if (laco && !cancelar) escolherNoRetangulo(atual.lista, laco.a, laco.b); else redesenhar();
    } else if (atual.tipo === 'grupo-mover') {
      const movido = S.grupoMovido;
      if (!movido || cancelar || !atual.moveu) { S.grupoMovido = null; redesenhar(); } else moverGrupo(movido.dx, movido.dy);
    } else if (atual.tipo === 'laco') {
      ganchos.laco(atual.laco, telaParaMundo(posicao(event).x, posicao(event).y), { fim: true, cancelar, somar: event.shiftKey });
    } else if (atual.tipo === 'pan' && atual.menu && !atual.moveu && !cancelar && ganchos.menu) {
      ganchos.menu(event, telaParaMundo(atual.inicio.x, atual.inicio.y));
    } else if (atual.tipo === 'token-talvez' && !atual.moveu && !cancelar && ganchos.clicarToken) {
      ganchos.clicarToken(atual.token);
    } else if (atual.tipo === 'pan-talvez' && !atual.moveu) {
      const nota = atual.nota && notasDaCena().find(item => item.id === atual.nota);
      const ponto = atual.pontoNet && pontosDaCena().find(item => item.id === atual.pontoNet);
      if (nota && !cancelar) abrirNota(nota); else if (ponto && !cancelar) clicarNoPonto(ponto); else selecionar(null);
    } else if (atual.tipo === 'nota-nova' && !atual.moveu && !cancelar) {
      op('nota.criar', { cena: S.cena.id, x: atual.ponto.x, y: atual.ponto.y }).then(({ resultado }) => {
        S.notaSel = resultado.nota;
        renderNotaOpcoes();
        redesenhar();
        $('#nota-titulo').select();
      }).catch(() => {});
    } else if (atual.tipo === 'nota-mover' && S.notaPrevia && S.notaPrevia.id === atual.nota) {
      const { id, x, y } = S.notaPrevia;
      if (cancelar) { S.notaPrevia = null; redesenhar(); } else op('nota.editar', { nota: id, x, y }).catch(() => { S.notaPrevia = null; redesenhar(); });
    } else if (atual.tipo === 'ponto-novo' && !atual.moveu && !cancelar) {
      op('net.ponto.criar', { cena: S.cena.id, x: atual.lugar.x, y: atual.lugar.y }).then(({ resultado }) => {
        S.pontoSel = resultado.ponto;
        renderPontoOpcoes();
        redesenhar();
        $('#ponto-nome').select();
      }).catch(() => {});
    } else if (atual.tipo === 'ponto-mover') {
      // A prévia fica até a NET nova chegar (sem pulo).
      S.pontoArrastando = false;
      const previa = S.pontoPrevia && S.pontoPrevia.id === atual.ponto ? S.pontoPrevia : null;
      if (previa && !cancelar) op('net.ponto.editar', { ponto: previa.id, x: previa.x, y: previa.y }).catch(() => { S.pontoPrevia = null; redesenhar(); });
      else { S.pontoPrevia = null; redesenhar(); }
    } else if (atual.tipo === 'regiao-nova') {
      const previa = S.regiaoPrevia;
      const minimo = 8 / S.vista.escala;
      if (!previa || cancelar || (previa.tipo === 'circulo' ? previa.raio < minimo : previa.w < minimo || previa.h < minimo)) { S.regiaoPrevia = null; redesenhar(); return; }
      criarRegiao(previa);
    } else if (atual.tipo === 'regiao-mover') {
      const movida = S.regiaoMovida;
      if (!movida || cancelar || (!movida.dx && !movida.dy)) { S.regiaoMovida = null; redesenhar(); return; }
      op('regiao.editar', { regiao: movida.id, mudancas: { dx: movida.dx, dy: movida.dy } }).catch(() => { S.regiaoMovida = null; redesenhar(); });
    } else if (atual.tipo === 'area-nova') {
      S.areaArrastando = false;
      const previa = S.areaPrevia;
      const minimo = 4 / S.vista.escala;
      const pronta = previa && !cancelar && (previa.tipo === 'livre' ? previa.pontos.length >= 2 : previa.tipo === 'retangulo' ? previa.w >= minimo && previa.h >= minimo : previa.dist >= minimo);
      if (!pronta) { S.areaPrevia = null; redesenhar(); return; }
      const { meu, ...desenho } = previa;
      op('desenho.criar', { cena: S.cena.id, desenho }).then(({ resultado }) => { S.areaSel = resultado.desenho; renderAreasOpcoes(); redesenhar(); }).catch(() => { S.areaPrevia = null; redesenhar(); });
    } else if (atual.tipo === 'area-mover') {
      S.areaArrastando = false;
      const movida = S.areaMovida;
      if (!movida || cancelar || (!movida.dx && !movida.dy)) { S.areaMovida = null; redesenhar(); return; }
      const desenho = desenhosDaCena().find(item => item.id === movida.id);
      const mudancas = desenho && desenho.tipo === 'livre' ? { dx: movida.dx, dy: movida.dy } : { x: desenho.x + movida.dx, y: desenho.y + movida.dy };
      op('desenho.editar', { desenho: movida.id, mudancas }).catch(() => { S.areaMovida = null; redesenhar(); });
    } else if (atual.tipo === 'regua') {
      // A régua fica um instante na tela e some para todos.
      S.reguaTimer = setTimeout(() => { S.minhaRegua = null; if (compartilho()) atividade({ regua: null }); redesenhar(); }, cancelar ? 0 : 1500);
    } else if (atual.tipo === 'nevoa') {
      enviarNevoa(atual);
    } else if (atual.tipo === 'luz-nova' && !atual.moveu && !cancelar) {
      op('luz.criar', { cena: S.cena.id, x: atual.ponto.x, y: atual.ponto.y, ...luzDoFormulario() }).then(({ resultado }) => { S.luzSel = resultado.luz; renderLuzOpcoes(); redesenhar(); }).catch(() => {});
    } else if (atual.tipo === 'som-novo' && !atual.moveu && !cancelar) {
      porSom(atual.ponto);
    } else if (atual.tipo === 'som-mover' && S.somPrevia && S.somPrevia.id === atual.som) {
      const { id, x, y } = S.somPrevia;
      if (cancelar) { S.somPrevia = null; redesenhar(); } else op('som.editar', { som: id, mudancas: { x: Math.round(x), y: Math.round(y) } }).catch(() => { S.somPrevia = null; redesenhar(); });
    } else if (atual.tipo === 'luz-mover' && S.luzPrevia && S.luzPrevia.id === atual.luz) {
      const { id, x, y } = S.luzPrevia;
      if (cancelar) { S.luzPrevia = null; redesenhar(); } else op('luz.editar', { luz: id, x, y }).catch(() => { S.luzPrevia = null; redesenhar(); });
    } else if ((atual.tipo === 'tile-mover' || atual.tipo === 'tile-tamanho') && S.tilePrevia && S.tilePrevia.id === atual.tile) {
      // A prévia fica até a cena voltar do servidor (sem pulo); recusado, volta.
      const { id, ...mudancas } = S.tilePrevia;
      if (cancelar) { S.tilePrevia = null; redesenhar(); } else op('tile.editar', { tile: id, ...mudancas }).catch(() => { S.tilePrevia = null; redesenhar(); });
    } else if (atual.tipo === 'parede') {
      // Arrastou: uma parede nova do tipo escolhido. Clicou: escolhe a parede perto do clique (ou nenhuma).
      if (atual.moveu && !cancelar && (atual.a.x !== atual.b.x || atual.a.y !== atual.b.y)) {
        op('parede.criar', { cena: S.cena.id, paredes: [{ c: [atual.a.x, atual.a.y, atual.b.x, atual.b.y], ...TIPOS_DE_PAREDE[S.paredeTipo] }] }).catch(() => {});
      } else if (!atual.moveu) {
        S.paredeSel = atual.perto ? atual.perto.id : null;
        renderParedeOpcoes();
      }
      redesenhar();
    }
  }
  canvas.addEventListener('pointerup', event => terminarGesto(event));
  canvas.addEventListener('pointercancel', event => terminarGesto(event, true));
  canvas.addEventListener('pointerleave', () => { if (!gesto && S.cena && compartilho()) atividade({ cursor: null }); });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    // Shift e a roda viram o token dinâmico escolhido (o navegador manda o Shift como rolagem de lado).
    if (event.shiftKey && ganchos.girar && ganchos.girar((event.deltaY || event.deltaX) > 0 ? 1 : -1)) return;
    const tela = posicao(event);
    zoomEm(tela.x, tela.y, Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0015)));
  }, { passive: false });

  // paradas: os pontos por onde ele passa antes do alvo.
  function moverToken(id, alvo, paradas = []) {
    const token = S.tokens.get(id);
    if (!token || (alvo.x === token.x && alvo.y === token.y && !paradas.length)) return;
    const pontos = CAM.montar(token, paradas, alvo);
    if (!gm() && VIS.trechoBloqueado((S.cena && S.cena.paredes) || [], pontos) >= 0) { aviso('Uma parede bloqueia o caminho.', 'erro'); return; }
    // Já começa a andar; se o servidor recusar, volta.
    Object.assign(token, { x: alvo.x, y: alvo.y });
    andarAte(token, pontos);
    if (token.veiculo) for (const ocupante of token.veiculo.ocupantes) { const dentro = S.tokens.get(ocupante); if (dentro) Object.assign(dentro, { x: alvo.x, y: alvo.y }); }
    redesenhar();
    S.passosNoAr.set(id, (S.passosNoAr.get(id) || 0) + 1);
    op('token.mover', { token: id, x: alvo.x, y: alvo.y, ...(paradas.length ? { caminho: paradas } : {}) }).then(() => true, () => false).then(aceito => {
      const faltam = S.passosNoAr.get(id) - 1;
      if (faltam > 0) { S.passosNoAr.set(id, faltam); return; }
      S.passosNoAr.delete(id);
      // Respondido o último passo, vale o lugar que o servidor diz: recusado, o token volta já; aceito, o evento com o lugar
      // pode chegar um instante depois da resposta.
      setTimeout(() => {
        const ainda = S.tokens.get(id);
        if (!ainda || S.passosNoAr.has(id) || (ainda.x === ainda.sx && ainda.y === ainda.sy)) return;
        Object.assign(ainda, { x: ainda.sx, y: ainda.sy });
        andarAte(ainda);
        redesenhar();
      }, aceito ? 600 : 0);
    });
  }

  document.addEventListener('keydown', event => {
    if (event.target.closest('input, select, textarea') || event.ctrlKey || event.metaKey) return;
    const tecla = event.key;
    const token = S.selecionado && S.tokens.get(S.selecionado);
    if (tecla === 'v' || tecla === 'V') return escolherFerramenta('mover');
    if (tecla === 'r' || tecla === 'R') return escolherFerramenta('regua');
    if (tecla === 'p' || tecla === 'P') { if (S.mouse) fazerPing(S.mouse, event.shiftKey); return; }
    if ((tecla === 'n' || tecla === 'N') && gm()) return escolherFerramenta('nevoa');
    if ((tecla === 'w' || tecla === 'W') && gm()) return escolherFerramenta('paredes');
    if ((tecla === 't' || tecla === 'T') && gm()) return escolherFerramenta('tiles');
    if ((tecla === 'l' || tecla === 'L') && gm()) return escolherFerramenta('luzes');
    if ((tecla === 's' || tecla === 'S') && gm()) return escolherFerramenta('sons');
    if ((tecla === 'e' || tecla === 'E') && gm()) return escolherFerramenta('regioes');
    // O polígono da região: Enter fecha; Backspace tira o último canto (Esc, abaixo, desiste).
    if (S.poligono && tecla === 'Enter') { event.preventDefault(); fecharPoligono(); return; }
    if (S.poligono && tecla === 'Backspace') { event.preventDefault(); S.poligono = S.poligono.length > 1 ? S.poligono.slice(0, -1) : null; redesenhar(); return; }
    if ((tecla === 'j' || tecla === 'J') && gm()) return escolherFerramenta('notas');
    if ((tecla === 'k' || tecla === 'K') && gm()) return escolherFerramenta('net');
    if ((tecla === 'g' || tecla === 'G') && gm()) return escolherFerramenta('itens');
    if (tecla === 'a' || tecla === 'A') return escolherFerramenta('areas');
    if (tecla === '0') return enquadrar();
    if (tecla === 'c' || tecla === 'C') return irAoMeuToken();
    // Shift+H recolhe e abre o Painel Tático (todos). O H sozinho é do mestre para esconder o token escolhido (abaixo); sem
    // token escolhido, ou para o jogador, ele também recolhe o painel.
    if ((tecla === 'h' || tecla === 'H') && S.painel.mostra && (event.shiftKey || !(gm() && token))) return painelAberto(painelRecolhido());
    if (tecla === 'b' || tecla === 'B') return celular() ? abrirPainel(!$('#painel').classList.contains('aberto')) : barraAberta(!S.barraAberta);
    if (tecla === 'Escape') {
      if (!$('#menu').hidden) return menuAberto(false);
      if (S.notaAberta || !$('#nota-janela').hidden) return fecharNota();
      if (janelas.fecharDaFrente()) return;
      if (S.hudAberto) { S.hudAberto = null; renderHud(); return; }
      if (S.escolhendoAlvo) return escolherAlvoNoMapa(false);
      if (S.poligono) { S.poligono = null; redesenhar(); return; }
      if (soltarGrupo()) return;
      if (S.regiaoSel) { S.regiaoSel = null; renderRegioesOpcoes(); redesenhar(); return; }
      if (S.notaSel) { S.notaSel = null; renderNotaOpcoes(); redesenhar(); return; }
      if (S.pontoSel) { S.pontoSel = null; renderPontoOpcoes(); redesenhar(); return; }
      if (S.areaSel) { S.areaSel = null; renderAreasOpcoes(); redesenhar(); return; }
      if (S.paredeSel) { S.paredeSel = null; renderParedeOpcoes(); redesenhar(); return; }
      if (S.tileSel) { S.tileSel = null; renderTileOpcoes(); redesenhar(); return; }
      if (S.luzSel) { S.luzSel = null; renderLuzOpcoes(); redesenhar(); return; }
      selecionar(null); escolherFerramenta('mover'); return;
    }
    if ((tecla === 'Delete' || tecla === 'Backspace') && idsDoGrupo().length && apagarGrupo()) { event.preventDefault(); return; }
    if (S.ferramenta === 'paredes' && S.paredeSel && (tecla === 'Delete' || tecla === 'Backspace')) { event.preventDefault(); apagarParedeEscolhida(); return; }
    if (S.ferramenta === 'tiles' && S.tileSel && (tecla === 'Delete' || tecla === 'Backspace')) { event.preventDefault(); apagarTileEscolhido(); return; }
    if (S.ferramenta === 'luzes' && S.luzSel && (tecla === 'Delete' || tecla === 'Backspace')) { event.preventDefault(); apagarLuzEscolhida(); return; }
    if (S.ferramenta === 'sons' && S.somSel && (tecla === 'Delete' || tecla === 'Backspace')) { event.preventDefault(); apagarSomEscolhido(); return; }
    if (S.ferramenta === 'regioes' && S.regiaoSel && (tecla === 'Delete' || tecla === 'Backspace')) { event.preventDefault(); apagarRegiaoEscolhida(); return; }
    if (S.ferramenta === 'notas' && S.notaSel && (tecla === 'Delete' || tecla === 'Backspace')) { event.preventDefault(); apagarNotaEscolhida(); return; }
    if (S.ferramenta === 'net' && S.pontoSel && (tecla === 'Delete' || tecla === 'Backspace')) { event.preventDefault(); apagarPontoEscolhido(); return; }
    if (S.ferramenta === 'areas' && S.areaSel && (tecla === 'Delete' || tecla === 'Backspace')) { event.preventDefault(); apagarAreaEscolhida(); return; }
    if (!token) return;
    const passos = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[tecla];
    if (passos && podeMover(token)) {
      event.preventDefault();
      const g = grade().tamanho;
      moverToken(token.id, dentro({ x: token.x + passos[0] * g, y: token.y + passos[1] * g }));
      return;
    }
    if (gm() && !event.shiftKey && (tecla === 'h' || tecla === 'H')) op('token.editar', { token: token.id, escondido: !token.escondido }).catch(() => {});
    if (gm() && tecla === 'Delete' && confirm(`Tirar ${token.nome} da cena?`)) op('token.apagar', { token: token.id }).catch(() => {});
  });
  function irAoMeuToken() {
    const meu = [...S.tokens.values()].find(token => token.meu);
    if (!meu) return aviso('Você não tem token nesta cena.');
    selecionar(meu.id);
    centrarEm({ x: meu.x, y: meu.y });
  }

  function receberAtividade(data) {
    if (!S.cena || data.cena !== S.cena.id) return;
    const outro = S.atividade.get(data.de) || { nome: data.nome, cor: data.cor };
    Object.assign(outro, { nome: data.nome, cor: data.cor, quando: performance.now() });
    if ('cursor' in data) outro.cursor = data.cursor;
    if ('regua' in data) outro.regua = data.regua;
    if (data.ping) {
      S.pings.push({ x: data.ping.x, y: data.ping.y, cor: data.cor, inicio: performance.now() });
      if (data.ping.puxar) { centrarEm(data.ping); aviso(`${data.nome} trouxe todos para cá.`, 'destaque'); }
    }
    S.atividade.set(data.de, outro);
    redesenhar();
  }

  // ---------------- Ferramentas ----------------
  // O que aparece ao passar o mouse em cada ferramenta (o nome, o atalho e como usar). A dica de baixo fica só para o que
  // pede atenção na hora (escolher o alvo no mapa).
  function renderDicas() {
    const dicas = {
      mover: ['Mover · V', gm() ? 'Arraste tokens; arrastar no vazio escolhe vários (Shift soma), e o botão direito arrasta o mapa e, num token, abre o menu. No arrasto, Espaço ou o botão direito marca uma parada e Backspace tira. A roda aproxima. Segure o clique para ping (Shift traz todos). Shift solta fora da grade. Clique na porta abre e fecha; Shift tranca. Clique num alfinete abre a nota. Clique num ponto de acesso (NET) conecta o token escolhido.' : 'Arraste o seu token. O mapa anda com o botão direito (no toque, com um dedo); o botão direito num token (ou segurar o dedo nele) abre o menu. No arrasto, Espaço ou o botão direito marca uma parada e Backspace tira. A roda ou a pinça aproxima. Segure o clique para ping. As setas movem um quadrado. Clique na porta abre e fecha. Clique num alfinete abre a nota. Clique num ponto de acesso (NET) conecta o seu token.'],
      regua: ['Régua · R', 'Arraste para medir: quadrados, metros e a DV por alcance. Shift mede fora da grade.'],
      ping: ['Ping · P', `Clique para chamar atenção para um ponto.${gm() ? ' Shift traz todos para ele.' : ''}`],
      nevoa: ['Névoa · N', 'Pinte para revelar; Alt cobre. Revelar tudo e Cobrir tudo ficam na aba Cena.'],
      paredes: ['Paredes e portas · W', 'Arraste para desenhar; a ponta gruda na grade e nas outras paredes (Shift solta). Clique numa parede para escolher; Delete apaga.'],
      tiles: ['Tiles · T', 'Clique num tile para escolher e arraste para mover (encaixa na grade; Shift solta). O quadrado amarelo muda o tamanho; Delete apaga.'],
      luzes: ['Luzes · L', 'Clique no mapa para pôr uma luz; clique numa luz para escolher e arraste para mover. Delete apaga.'],
      areas: ['Áreas e desenhos · A', 'Arraste no mapa: o círculo (a explosão), o cone, a linha, o retângulo ou o traço livre. Clique num para escolher (mostra quem está dentro) e arraste para mover. Delete apaga. Todos na cena veem.'],
      notas: ['Notas · J', 'Clique no mapa para pôr uma nota (um handout ou uma página da wiki); clique numa para editar e arraste para mover. Delete apaga. "Quem vê" decide se os jogadores veem o alfinete.'],
      net: ['Pontos de acesso da NET · K', 'Clique no mapa para pôr um ponto de acesso; clique num para escolher (a arquitetura, o alcance, quem pode conectar) e arraste para mover. Delete apaga. No Mover, o jogador clica no ponto para conectar.'],
      itens: ['Itens e baús · G', 'Clique no mapa para pôr itens, dinheiro ou um recipiente; clique num para ver, trancar, esconder e mudar. Arraste para mover. O jogador pega o que está a 4 m dele.'],
      construir: ['Construir', 'Paredes, tiles, luzes, notas, pontos da NET e itens, numa coluna ao lado. As teclas W, T, L, J, K e G já abrem nela.'],
      'ver-como': ['Ver como · O', 'O mapa aparece com os olhos do token escolhido: a visão, a névoa e o que a pessoa dele já explorou. De novo, volta a ver tudo.'],
      centralizar: ['A cena inteira · 0', 'Enquadra o mapa e os tokens na tela.'],
      'meu-token': ['O seu token · C', 'Leva a tela até o seu token e escolhe ele.']
    };
    for (const botao of $$('#ferramentas button')) {
      const [titulo, texto] = dicas[botao.dataset.ferramenta || botao.dataset.acao] || [];
      if (titulo) botao.dataset.dica = `${titulo.toUpperCase()}\n${texto}`;
    }
  }
  // Construir ▸: as ferramentas de montar o mapa ficam num 2º nível, que abre com o botão (ou já na ferramenta, pela tecla)
  // e fica aberto até fechar. Fechar com uma delas escolhida volta ao Mover.
  const DO_CONSTRUIR = new Set(['paredes', 'tiles', 'luzes', 'sons', 'regioes', 'notas', 'net', 'itens']);
  function construirAberto(aberto) {
    if (!gm()) aberto = false;
    $('#construir').hidden = !aberto;
    $('[data-acao="construir"]').setAttribute('aria-expanded', String(aberto));
    document.body.classList.toggle('construindo', aberto);
    if (!aberto && DO_CONSTRUIR.has(S.ferramenta)) escolherFerramenta('mover');
    redesenhar();
  }
  $('[data-acao="construir"]').addEventListener('click', () => construirAberto($('#construir').hidden));
  function escolherFerramenta(nome) {
    if (['nevoa', 'paredes', 'tiles', 'luzes', 'sons', 'regioes', 'notas', 'net', 'itens'].includes(nome) && !gm()) return;
    if (DO_CONSTRUIR.has(nome) && $('#construir').hidden) construirAberto(true);
    if (S.ferramenta !== nome) soltarGrupo();
    S.ferramenta = nome;
    for (const botao of $$('[data-ferramenta]')) botao.classList.toggle('ativa', botao.dataset.ferramenta === nome);
    canvas.className = nome === 'mover' ? '' : nome;
    $('#nevoa-opcoes').hidden = nome !== 'nevoa';
    $('#paredes-opcoes').hidden = nome !== 'paredes';
    $('#tiles-opcoes').hidden = nome !== 'tiles';
    $('#luzes-opcoes').hidden = nome !== 'luzes';
    $('#sons-opcoes').hidden = nome !== 'sons';
    $('#notas-opcoes').hidden = nome !== 'notas';
    $('#net-opcoes').hidden = nome !== 'net';
    $('#areas-opcoes').hidden = nome !== 'areas';
    $('#regioes-opcoes').hidden = nome !== 'regioes';
    if (nome !== 'regioes') Object.assign(S, { regiaoSel: null, regiaoPrevia: null, poligono: null, regiaoMovida: null });
    else renderRegioesOpcoes();
    avisarModulos('ferramenta', nome);
    if (nome !== 'areas' && S.areaSel) S.areaSel = null;
    if (nome === 'areas') renderAreasOpcoes();
    if (nome !== 'luzes' && S.luzSel) { S.luzSel = null; renderLuzOpcoes(); }
    if (nome !== 'sons' && S.somSel) S.somSel = null;
    if (nome === 'sons') renderSomOpcoes();
    if (nome !== 'notas' && S.notaSel) { S.notaSel = null; renderNotaOpcoes(); }
    if (nome !== 'net' && S.pontoSel) { S.pontoSel = null; renderPontoOpcoes(); }
    if (nome !== 'paredes' && S.paredeSel) { S.paredeSel = null; renderParedeOpcoes(); }
    if (nome !== 'tiles' && S.tileSel) { S.tileSel = null; renderTileOpcoes(); }
    redesenhar();
  }
  for (const botao of $$('[data-ferramenta]')) botao.addEventListener('click', () => escolherFerramenta(botao.dataset.ferramenta));
  for (const botao of $$('#paredes-opcoes [data-tipo]')) {
    botao.addEventListener('click', () => {
      S.paredeTipo = botao.dataset.tipo;
      for (const outro of $$('#paredes-opcoes [data-tipo]')) outro.classList.toggle('ativo', outro === botao);
    });
  }
  $('#luz-intensidade').addEventListener('input', mostrarIntensidade);
  $('#luz-trevas').addEventListener('change', mostrarTrevas);
  $('#luzes-opcoes').addEventListener('change', event => {
    const luz = luzEscolhida();
    if (!luz) return;
    if (event.target.id === 'luz-escondida') op('luz.editar', { luz: luz.id, escondido: event.target.checked }).catch(() => {});
    else if (event.target.id.startsWith('luz-')) op('luz.editar', { luz: luz.id, ...luzDoFormulario() }).catch(() => {});
    event.target.blur();
  });
  $('#luz-apagar').addEventListener('click', apagarLuzEscolhida);
  $('#som-volume').addEventListener('input', mostrarVolumeDoSom);
  $('#sons-opcoes').addEventListener('change', event => {
    if (event.target.id === 'som-arquivo') return;
    const som = somEscolhido();
    if (som) {
      const { nome: _, ...campos } = somDoFormulario();
      const mudancas = event.target.id === 'som-escondido' ? { escondido: event.target.checked } : event.target.id === 'som-nome' ? { nome: event.target.value.trim() } : campos;
      op('som.editar', { som: som.id, mudancas }).catch(() => renderSomOpcoes());
    }
    event.target.blur();
  });
  $('#som-apagar').addEventListener('click', apagarSomEscolhido);
  $('#som-enviar').addEventListener('click', () => $('#som-arquivo').click());
  $('#som-arquivo').addEventListener('change', async event => {
    const arquivo = event.target.files[0];
    event.target.value = '';
    if (!arquivo) return;
    const tipo = TIPO_DO_AUDIO[arquivo.name.split('.').pop().toLowerCase()] || arquivo.type;
    aviso(`Enviando ${arquivo.name}…`);
    try {
      const response = await fetch(comCampanha('/api/mesa/midia'), { method: 'POST', headers: { 'Content-Type': tipo }, body: arquivo });
      const resposta = await response.json().catch(() => ({}));
      if (!response.ok) { aviso(`${arquivo.name}: ${resposta.erro || 'não subiu.'}`, 'erro'); return; }
      const nome = arquivo.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
      S.sonsEnviados.unshift({ midia: resposta.midia, nome });
      const som = somEscolhido();
      if (som) await op('som.editar', { som: som.id, mudancas: { midia: resposta.midia } });
      renderSomOpcoes();
      $('#som-midia').value = resposta.midia;
      if (!$('#som-nome').value) $('#som-nome').value = nome;
      aviso(som ? 'O som escolhido toca o arquivo novo.' : 'Pronto: clique no mapa para pôr o som.');
    } catch { /* o aviso já saiu */ }
  });
  $('#tile-novo').addEventListener('change', event => { const escolhido = event.target.files[0]; event.target.value = ''; if (escolhido) novoTile(escolhido); });
  $('#tile-escolhido').addEventListener('change', event => {
    const campo = event.target.dataset.tile;
    const tile = tileEscolhido();
    if (!campo || !tile) return;
    const valor = campo === 'escondido' ? event.target.checked : Number(event.target.value);
    op('tile.editar', { tile: tile.id, [campo]: valor }).catch(() => {});
    event.target.blur();
  });
  $('#tile-escolhido').addEventListener('click', event => {
    const tile = tileEscolhido();
    if (!tile) return;
    const ordem = event.target.closest('[data-tile-ordem]');
    if (ordem) op('tile.editar', { tile: tile.id, ordem: ordem.dataset.tileOrdem }).catch(() => {});
    if (event.target.closest('[data-tile-apagar]')) apagarTileEscolhido();
  });
  $('#paredes-escolhida').addEventListener('click', event => { if (event.target.closest('[data-parede-apagar]')) apagarParedeEscolhida(); });
  $('#paredes-escolhida').addEventListener('change', event => {
    if (event.target.id === 'parede-som' && S.paredeSel) { op('parede.editar', { parede: S.paredeSel, som: Number(event.target.value) }).catch(() => renderParedeOpcoes()); return; }
    if (event.target.id !== 'parede-tipo' || !S.paredeSel) return;
    op('parede.editar', { parede: S.paredeSel, ...TIPOS_DE_PAREDE[event.target.value] }).catch(() => {});
  });
  $('[data-acao="centralizar"]').addEventListener('click', enquadrar);
  // O zoom pelos botões: no meio da área livre (a roda e a pinça continuam valendo onde o mouse está).
  const zoomNoMeio = fator => { const livre = areaLivre(); zoomEm((livre.x0 + livre.x1) / 2, (livre.y0 + livre.y1) / 2, fator); };
  $('[data-acao="afastar"]').addEventListener('click', () => zoomNoMeio(1 / 1.25));
  $('[data-acao="aproximar"]').addEventListener('click', () => zoomNoMeio(1.25));
  $('[data-acao="meu-token"]').addEventListener('click', irAoMeuToken);
  for (const botao of $$('#nevoa-opcoes [data-modo]')) {
    botao.addEventListener('click', () => {
      S.nevoaModo = botao.dataset.modo;
      for (const outro of $$('#nevoa-opcoes [data-modo]')) outro.classList.toggle('ativo', outro === botao);
    });
  }
  $('#nevoa-raio').addEventListener('input', event => {
    S.nevoaRaio = Number(event.target.value);
    $('#nevoa-raio-valor').textContent = `${S.nevoaRaio} ${S.nevoaRaio === 1 ? 'quadrado' : 'quadrados'}`;
  });

  // ---------------- Seleção e cartão do token ----------------
  function selecionar(id) {
    S.selecionado = id && S.tokens.has(id) ? id : null;
    // A aba Token da jogadora só aparece com um token escolhido (o cartão dele).
    document.body.classList.toggle('com-escolhido', Boolean(S.selecionado));
    const token = S.selecionado && S.tokens.get(S.selecionado);
    if (token && (gm() || token.meu)) { const valor = `token:${token.id}`; if ([...$('#rolar-quem').options].some(option => option.value === valor)) { $('#rolar-quem').value = valor; renderPericias(); } }
    avisarModulos('selecao', S.selecionado);
    renderCartao();
    redesenhar();
  }
  function cartaoDe(token) {
    if (token.personagem) return [...S.personagens, ...S.meus].find(item => item.id === token.personagem) || null;
    return null;
  }
  // Veículos (M17) no cartão. O veículo: os assentos e quem está dentro (o primeiro dirige), com Descer e Assumir a
  // direção para quem pode. Quem está dentro: Descer. O seu token perto de um veículo com lugar: Entrar.
  function htmlDoVeiculo(token) {
    if (token.veiculo) {
      const ocupantes = token.veiculo.ocupantes.map(id => S.tokens.get(id)).filter(Boolean);
      const linha = (ocupante, i) => {
        const pode = gm() || ocupante.meu;
        return `<li><span class="info"><b>${esc(ocupante.nome)}</b><small>${i === 0 ? 'dirige' : 'passageiro'}</small></span>
          ${pode && i > 0 ? `<button class="botao vazado pequeno" type="button" data-cartao="motorista" data-ocupante="${esc(ocupante.id)}">Dirigir</button>` : ''}
          ${pode || token.veiculo.dirijo ? `<button class="botao vazado pequeno" type="button" data-cartao="descer" data-ocupante="${esc(ocupante.id)}">Descer</button>` : ''}</li>`;
      };
      return `<div class="veiculo-cartao"><div class="grupo-npc">Veículo · ${ocupantes.length}/${token.veiculo.assentos} assentos</div>
        ${ocupantes.length ? `<ul class="lista">${ocupantes.map(linha).join('')}</ul>` : '<p class="nota">Vazio. Arraste um token para cima dele para embarcar.</p>'}
        ${token.veiculo.dirijo ? '<p class="nota">Você dirige: arraste o veículo para mover todos dentro.</p>' : ''}</div>`;
    }
    if (!(gm() || token.meu)) return '';
    if (token.dentro) {
      const veiculo = S.tokens.get(token.dentro);
      return `<div class="veiculo-cartao"><p class="nota">Dentro de ${esc(veiculo ? veiculo.nome : 'um veículo')}.</p><div class="cartao-acoes"><button class="botao vazado pequeno" type="button" data-cartao="descer">Descer</button></div></div>`;
    }
    const g = grade().tamanho;
    const perto = [...S.tokens.values()].filter(item => item.veiculo && item.veiculo.ocupantes.length < item.veiculo.assentos && (gm() || Math.hypot(item.x - token.x, item.y - token.y) <= (item.tamanho || 1) * g * 0.5 + 2 * g));
    return perto.length ? `<div class="cartao-acoes">${perto.map(veiculo => `<button class="botao vazado pequeno" type="button" data-cartao="embarcar" data-veiculo="${esc(veiculo.id)}">Entrar: ${esc(veiculo.nome)}</button>`).join('')}</div>` : '';
  }
  function renderCartao() {
    const caixa = $('#cartao');
    const token = S.selecionado && S.tokens.get(S.selecionado);
    renderPainelTatico();
    renderHud();
    $('#cartao-vazio').hidden = Boolean(token);
    if (!token) { caixa.hidden = true; caixa.dataset.token = ''; return; }
    // Escrevendo a nota, o HP ou o ataque deste token: não troca o cartão debaixo de quem digita.
    if (caixa.dataset.token === token.id && !caixa.hidden && caixa.contains(document.activeElement) && document.activeElement.matches('textarea, input, select')) return;
    if (S.ataque && S.ataque.token !== token.id) S.ataque = null;
    caixa.dataset.token = token.id;
    const editaHp = gm() || token.meu;
    const tipo = token.tipo === 'pj' ? 'Personagem' : token.tipo === 'npc' ? 'NPC' : 'Token';
    const foto = token.imagem ? `style="--cor:${token.cor};background-image:url('${esc(token.imagem)}')"` : `style="--cor:${token.cor}"`;
    const npc = gm() && token.tipo === 'npc' ? S.npcs.find(item => item.id === token.npc) : null;
    const partes = [`<div class="cartao-topo"><span class="avatar" ${foto}>${token.imagem ? '' : esc(initials(token.nome))}</span><div><h3>${esc(token.nome)}</h3><small>${tipo}${npc ? ` · ${esc(npc.grupo)}${npc.pagina ? ` · p. ${npc.pagina}` : ''}` : ''}${token.escondido ? ' · escondido' : ''}</small></div>${gm() ? `<button class="cartao-config" type="button" data-cartao="configurar" title="Configurar o token: o nome, a imagem, o tamanho, a visão e a luz" aria-label="Configurar o token">${ICONE.engrenagem}</button>` : ''}<button class="cartao-fechar" type="button" data-cartao="fechar" aria-label="Fechar">×</button></div>`];
    if (token.hp) {
      const fracao = token.hp.max ? Math.max(0, Math.min(1, token.hp.atual / token.hp.max)) : 0;
      partes.push(`<div class="hp"><div class="hp-linha">${editaHp ? '<button class="botao vazado pequeno" data-hp="-5" type="button">−5</button><button class="botao vazado pequeno" data-hp="-1" type="button">−1</button>' : ''}
        ${editaHp ? `<input type="number" data-hp-atual value="${token.hp.atual}" aria-label="${token.veiculo ? 'SDP' : 'HP'} atual">` : `<b>${token.hp.atual}</b>`}<span>/ ${token.hp.max} ${token.veiculo ? 'SDP' : 'HP'}</span>
        ${editaHp ? '<button class="botao vazado pequeno" data-hp="1" type="button">+1</button><button class="botao vazado pequeno" data-hp="5" type="button">+5</button>' : ''}</div>
        <div class="hp-barra"><i style="width:${fracao * 100}%;background:${fracao > 0.5 ? 'var(--g)' : fracao > 0 ? '#ff8a3d' : 'var(--r)'}"></i></div></div>`);
    }
    if (token.estado) partes.push(`<div class="estado ${woundClass(token.estado)}">${esc(token.estado)}${token.estado === 'Gravemente Ferido' ? ' · −2 em tudo' : token.estado === 'Mortalmente Ferido' ? ' · −4 em tudo, Death Save no turno' : ''}</div>`);
    const estados = [token.morto ? '<span class="tag falha">Morto</span>' : '', token.suprimido ? '<span class="tag lesao">Suprimido</span>' : '',
      token.inconsciente ? '<span class="tag falha" title="Não age nem esquiva.">Inconsciente</span>' : '', token.caido ? '<span class="tag lesao" title="Levante-se (uma Ação) antes de andar.">Caído</span>' : '',
      token.agarrao ? `<span class="tag lesao" title="−2 em todas as ações para os dois.">${esc(textoDoAgarrao(token))}</span>` : '',
      token.fogo ? `<span class="tag falha" title="${esc(`${token.queima || 2} direto no HP no fim de cada turno dele, até uma Ação para apagar.`)}">Em chamas · ${token.queima || 2} por turno</span>` : '',
      ...Object.entries(PERIGOS_QUE_FICAM).filter(([campo]) => token[campo]).map(([, dele]) => `<span class="tag falha" title="${esc(dele.texto)}">${esc(dele.nome)}</span>`),
      token.cobertura ? `<span class="tag sucesso" title="O tiro acerta a cobertura até ela quebrar (não protege do corpo a corpo nem do ricochete).">Em cobertura · ${esc(token.cobertura.nome)} ${token.cobertura.hp}/${token.cobertura.max} HP</span>` : '',
      ...(token.penalidadesNet || []).map(item => `<span class="tag lesao" title="${/^qh:/.test(item.ice) ? `O quickhack ${esc(item.nome)}: por 60 segundos (20 rodadas), e sai sozinho no combate (o atributo não cai abaixo de 1).` : `O ${esc(item.nome)} da NET: por 1 hora (o atributo não cai abaixo de 1). Passou a hora, tire no botão.`}">${esc(item.nome)} · ${Object.entries(item.valores).map(([stat, valor]) => `${stat} ${valor}`).join(', ')}</span>`),
      ...(token.efeitos || []).map(efeito => { const dele = EFEITOS_DA_MUNICAO[efeito.id] || { nome: efeito.id, texto: '' };
        return `<span class="tag lesao" title="${esc(dele.texto)}">${esc(dele.nome)}${efeito.ate ? ` · até a rodada ${efeito.ate}` : ''}</span>`; })].filter(Boolean);
    if (estados.length) partes.push(`<div>${estados.join('')}</div>`);
    // As Ações do turno de quem tem a vez (a mesa conta; quem decide é o mestre).
    const turno = S.combate && S.combate.turno && S.combate.turno.token === token.id ? S.combate.turno : null;
    if (turno) partes.push(`<div class="turno-acoes" title="1 Ação de Movimento (MOVE × 2 m; correndo, × 4) e 1 Ação por turno. A arma de CDT 2 dispara duas vezes com uma Ação.">Neste turno: <b>${turno.usadas} ${turno.usadas === 1 ? 'Ação' : 'Ações'}</b>${turno.acoes.length ? ` (${esc(turno.acoes.join(', '))})` : ''} · andou <b${turno.metros > turno.limite ? ' class="erro"' : ''}>${turno.metros}</b> de ${turno.limite} m${turno.correu ? ' (correndo)' : ''}${turno.usadas > 1 ? ' <span class="tag falha">mais de 1 Ação</span>' : ''}</div>`);
    if (ganchos.cartao) partes.push(ganchos.cartao(token));
    if (gm() || token.meu) partes.push(htmlDaFichaDeCombate(token));
    if (gm() || token.meu) partes.push(htmlDaNet(token));
    const acoes = [];
    if ((gm() || token.meu) && !token.morto) acoes.push(`<button class="botao pequeno principal" type="button" data-cartao="atacar">${S.ataque && S.ataque.token === token.id ? 'Fechar o ataque' : 'Atacar'}</button>`);
    if (gm() || token.meu) acoes.push('<button class="botao vazado pequeno" type="button" data-cartao="rolar">Rolar</button>');
    const acesa = Boolean(token.luz && (token.luz.claro || token.luz.penumbra));
    if (gm() || token.meu) acoes.push(`<button class="botao vazado pequeno" type="button" data-cartao="lanterna">${acesa ? 'Apagar a luz' : 'Acender a lanterna'}</button>`);
    if ((gm() || token.meu) && token.hp && token.hp.atual < 1 && !token.morto) acoes.push('<button class="botao pequeno perigo" type="button" data-cartao="deathsave">Death Save</button>');
    // As munições: apagar o fogo (uma Ação de quem queima), acordar quem dorme (a Ação de outra pessoa) e, o mestre,
    // encerrar os outros efeitos.
    for (const item of (gm() || token.meu) ? token.penalidadesNet || [] : []) acoes.push(`<button class="botao vazado pequeno" type="button" data-cartao="penalidade-net" data-ice="${esc(item.ice)}" title="A hora do ${esc(item.nome)} passou: os atributos voltam.">${esc(item.nome)} passou</button>`);
    if (token.fogo && (gm() || token.meu)) acoes.push('<button class="botao vazado pequeno" type="button" data-cartao="apagar-fogo" title="Apagar o fogo: gasta uma Ação de quem queima.">Apagar o fogo</button>');
    const efeitos = token.efeitos || [];
    const outroMeu = [...S.tokens.values()].some(item => item.meu && item.id !== token.id);
    if (efeitos.some(efeito => efeito.id === 'sono') && (gm() || outroMeu)) acoes.push('<button class="botao vazado pequeno" type="button" data-cartao="acordar" title="Acordar: uma Ação de outra pessoa; continua caído.">Acordar</button>');
    // Os perigos do ambiente que ficam: quem controla (ou o mestre) diz que acabou.
    if (gm() || token.meu) for (const [campo, dele] of Object.entries(PERIGOS_QUE_FICAM)) if (token[campo]) acoes.push(`<button class="botao vazado pequeno" type="button" data-cartao="encerrar" data-efeito="${campo}" title="${esc(dele.botao)}: tira ${esc(dele.nome)}.">${esc(dele.botao)}</button>`);
    // A cobertura (onda 3): entrar (o material e a espessura) ou sair.
    if ((gm() || token.meu) && !token.morto) acoes.push(token.cobertura ? '<button class="botao vazado pequeno" type="button" data-cartao="sair-cobertura" title="Sair da cobertura.">Sair da cobertura</button>' : '<button class="botao vazado pequeno" type="button" data-cartao="proteger" title="Proteger-se: atrás de algo que para uma bala; o tiro acerta a cobertura até ela quebrar.">Proteger-se</button>');
    // Correr (uma Ação, na vez dele) e o Reconhecimento (ao conhecer alguém).
    if ((gm() || token.meu) && meuTurno(token) && !token.morto) acoes.push('<button class="botao vazado pequeno" type="button" data-cartao="correr" title="Correr: gasta a Ação para andar outra vez o MOVE × 2 (até MOVE × 4 no turno).">Correr</button>');
    if ((gm() || token.meu) && ['pj', 'npc'].includes(token.tipo)) acoes.push('<button class="botao vazado pequeno" type="button" data-cartao="reconhecimento" title="Reconhecimento: ao conhecer alguém, 1d10 abaixo do nível de Reputação.">Reconhecimento</button>');
    if (gm()) for (const efeito of efeitos.filter(item => item.id !== 'sono')) acoes.push(`<button class="botao vazado pequeno" type="button" data-cartao="encerrar" data-efeito="${esc(efeito.id)}">Encerrar ${esc((EFEITOS_DA_MUNICAO[efeito.id] || { nome: efeito.id }).nome)}</button>`);
    const mais = [];
    if (gm()) {
      acoes.push(`<button class="botao vazado pequeno" type="button" data-cartao="esconder">${token.escondido ? 'Mostrar' : 'Esconder'}</button>`);
      if (S.combate && !S.combate.ordem.some(item => item.token === token.id)) acoes.push('<button class="botao vazado pequeno" type="button" data-cartao="combate">Pôr no combate</button>');
      if (token.hp && token.hp.atual < 1 && !token.morto) acoes.push('<button class="botao vazado pequeno" type="button" data-cartao="estabilizar">Estabilizar</button>');
      if (token.suprimido) acoes.push('<button class="botao vazado pequeno" type="button" data-cartao="suprimido">Tirar Suprimido</button>');
      if (token.tipo === 'pj') mais.push('<button class="botao vazado pequeno" type="button" data-cartao="ficha">Atualizar da ficha</button>');
      mais.push(`<button class="botao vazado pequeno" type="button" data-cartao="morto">${token.morto ? 'Não está morto' : 'Marcar morto'}</button>`);
      if (extras.acoesDoToken) mais.push(extras.acoesDoToken(token));
      mais.push('<button class="botao vazado pequeno perigo" type="button" data-cartao="apagar">Tirar da cena</button>');
    }
    if (extras.bancaDoToken) acoes.push(extras.bancaDoToken(token));
    if (acoes.some(Boolean)) partes.push(`<div class="cartao-acoes">${acoes.join('')}</div>`);
    if (S.protegendo === token.id && !token.cobertura) partes.push(htmlDaCobertura());
    const daLuta = htmlDaLuta(token);
    if (daLuta) partes.push(daLuta);
    const doVeiculo = htmlDoVeiculo(token);
    if (doVeiculo) partes.push(doVeiculo);
    if (S.ataque && S.ataque.token === token.id) partes.push(htmlDoAtaque(token));
    if (gm()) {
      partes.push(`<details class="cartao-mais"${S.cartaoMaisAberto ? ' open' : ''}><summary>Mais</summary><div class="cartao-acoes">${mais.join('')}</div></details>`);
      partes.push(`<details class="dano-mestre"><summary>Dano à mão</summary><div class="campo-linha">
        <label class="campo cresce">Dano <input data-dm="valor" type="text" placeholder="12 ou 3d6" maxlength="10"></label>
        <label class="campo">Local <select data-dm="local"><option value="corpo">Corpo</option><option value="cabeca">Cabeça</option></select></label></div>
        <div class="campo-linha"><label class="marcar"><input data-dm="metade" type="checkbox"> Metade do SP</label><label class="marcar"><input data-dm="sem" type="checkbox"> Sem armadura</label>
        <button class="botao pequeno principal" type="button" data-cartao="dano">Aplicar</button></div></details>`);
      partes.push(htmlDoPerigo());
      if (token.notas) partes.push(`<p class="cartao-nota" title="A nota do mestre (só você vê); muda em Configurar">${esc(token.notas)}</p>`);
    }
    caixa.style.setProperty('--cor', token.cor);
    caixa.innerHTML = partes.join('');
    caixa.hidden = false;
  }
  // A janela Configurar o token (a Token Config do Foundry), do mestre, uma por token: Identidade (o nome, o HP máximo do
  // NPC e do token livre, escondido e a nota), Aparência (a imagem, o tamanho e a cor), Visão e Luz. O Salvar manda tudo
  // num token.editar e fecha (como o "Atualizar o token" do Foundry); a imagem vai na hora.
  const ABA_DO_TOKEN = { aba: 'identidade' };
  function abrirConfigToken(id) {
    const token = S.tokens.get(id);
    if (!gm() || !token) return;
    const chave = `token-config:${id}`;
    const { corpo, nova } = janelas.abrir({ chave, tipo: 'token-config', titulo: `Token: ${token.nome}`, largura: 440, altura: 430, classe: 'token-config-janela', cor: token.cor });
    if (!nova) return;
    corpo.dataset.token = id;
    corpo.addEventListener('click', event => aoClicarNaConfigToken(event, corpo));
    corpo.addEventListener('change', event => aoMudarNaConfigToken(event, corpo));
    desenharConfigToken(corpo, token);
  }
  function desenharConfigToken(corpo, token) {
    const aba = (id, nome) => `<button type="button" role="tab" data-tc-aba="${id}" aria-selected="${ABA_DO_TOKEN.aba === id}">${nome}</button>`;
    const pagina = (id, html) => `<div class="criar-pagina" data-tc-pagina="${id}"${ABA_DO_TOKEN.aba === id ? '' : ' hidden'}>${html}</div>`;
    const foto = token.imagem ? `style="--cor:${esc(token.cor)};background-image:url('${esc(token.imagem)}')"` : `style="--cor:${esc(token.cor)}"`;
    const luz = token.luz || {};
    corpo.innerHTML = `<nav class="criar-abas" role="tablist" aria-label="Configurar o token">${aba('identidade', 'Identidade')}${aba('aparencia', 'Aparência')}${aba('visao', 'Visão')}${aba('luz', 'Luz')}</nav>
      ${pagina('identidade', `<div class="form-grade"><label class="inteiro">Nome <input data-tc="nome" type="text" maxlength="40" value="${esc(token.nome)}"></label>
        ${token.tipo === 'pj' ? '' : `<label>HP máximo <input data-tc="hp-max" type="number" min="0" max="999" value="${token.hp ? token.hp.max : 0}"></label>`}
        ${AN.varios(S.cena) ? `<label class="inteiro">Andar <select data-tc="andar" title="Leva o token (e quem está dentro dele) a outro andar, no mesmo lugar">${S.cena.andares.map(andar => `<option value="${esc(andar.id)}"${andar.id === AN.andarDe(S.cena, token) ? ' selected' : ''}>${esc(andar.nome)}</option>`).join('')}</select></label>` : ''}
        <label class="marcar inteiro"><input data-tc="escondido" type="checkbox"${token.escondido ? ' checked' : ''}> Escondido dos jogadores</label>
        <label class="inteiro">Nota do mestre <textarea data-tc="notas" rows="3" maxlength="2000" placeholder="Só você vê.">${esc(token.notas || '')}</textarea></label></div>
        ${token.tipo === 'pj' ? '<p class="nota">O HP máximo do personagem é o da ficha.</p>' : ''}`)}
      ${pagina('aparencia', `<div class="tc-previa"><span class="avatar" data-tc-foto ${foto}>${token.imagem ? '' : esc(initials(token.nome))}</span>
        ${token.tipo === 'pj' ? '<p class="nota">A imagem do personagem é o retrato da ficha.</p>' : `<div class="tc-imagem"><label>Imagem <input data-tc="imagem" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"></label>${token.imagem ? '<button class="link" type="button" data-tc-sem-imagem>tirar a imagem</button>' : ''}</div>`}</div>
        <div class="form-grade"><label>Tamanho <select data-tc="tamanho">${[1, 2, 3, 4].map(n => `<option value="${n}"${(token.tamanho || 1) === n ? ' selected' : ''}>${n} × ${n} quadrados</option>`).join('')}</select></label>
        <label>Cor <input data-tc="cor" type="color" value="${esc(token.cor)}"></label></div>`)}
      ${pagina('visao', `<div class="form-grade"><label>Alcance (m) <input data-tc="alcance" type="number" min="0" max="1000" step="1" value="${token.alcance ?? 30}"></label>
        <label>No escuro ${token.visao && token.visao.cyber
          ? '<select data-tc="modo" disabled title="Vem dos cyberolhos"><option value="escuro" selected>enxerga (Low Light / IR / UV)</option></select>'
          : `<select data-tc="modo"><option value="normal">normal</option><option value="escuro"${token.visao && token.visao.modo === 'escuro' ? ' selected' : ''}>enxerga</option></select>`}</label></div>
        <p class="nota">O alcance é até onde o token vê sem luz nenhuma. Quem enxerga no escuro vê claro, em tom frio, o que está no alcance, e é o único que vê dentro de uma treva.${token.visao && token.visao.cyber ? ' Este vem do Low Light / IR / UV dos cyberolhos, na ficha.' : ''}</p>`)}
      ${pagina('luz', `<div class="form-grade"><label>Luz clara (m) <input data-tc="claro" type="number" min="0" max="60" step="0.5" value="${luz.claro || 0}"></label>
        <label>Penumbra (m) <input data-tc="penumbra" type="number" min="0" max="60" step="0.5" value="${luz.penumbra || 0}"></label></div>
        <div class="combate-acoes"><button class="botao vazado pequeno" type="button" data-tc-luz="0,0">Apagada</button><button class="botao vazado pequeno" type="button" data-tc-luz="6,12">Lanterna (6 e 12 m)</button><button class="botao vazado pequeno" type="button" data-tc-luz="12,24">Holofote (12 e 24 m)</button></div>
        <p class="nota">A luz que o token leva: ilumina para todos, e a visão pelas paredes a respeita.</p>`)}
      <div class="config-rodape"><button class="botao pequeno principal" type="button" data-tc-salvar>Salvar</button><button class="botao vazado pequeno" type="button" data-tc-cancelar>Cancelar</button></div>`;
  }
  function aoClicarNaConfigToken(event, corpo) {
    const botao = event.target.closest('button');
    const id = corpo.dataset.token;
    const token = S.tokens.get(id);
    if (!botao) return;
    if (botao.dataset.tcAba) {
      ABA_DO_TOKEN.aba = botao.dataset.tcAba;
      for (const item of corpo.querySelectorAll('[data-tc-aba]')) item.setAttribute('aria-selected', String(item === botao));
      for (const pagina of corpo.querySelectorAll('[data-tc-pagina]')) pagina.hidden = pagina.dataset.tcPagina !== ABA_DO_TOKEN.aba;
      return;
    }
    if (botao.hasAttribute('data-tc-cancelar')) { janelas.fechar(`token-config:${id}`); return; }
    if (!token) return;
    if (botao.dataset.tcLuz) { const [claro, penumbra] = botao.dataset.tcLuz.split(','); corpo.querySelector('[data-tc="claro"]').value = claro; corpo.querySelector('[data-tc="penumbra"]').value = penumbra; return; }
    if (botao.hasAttribute('data-tc-sem-imagem')) { op('token.editar', { token: id, midia: '' }).then(() => { botao.remove(); const foto = corpo.querySelector('[data-tc-foto]'); if (foto) foto.style.backgroundImage = ''; }).catch(() => {}); return; }
    if (botao.hasAttribute('data-tc-salvar')) salvarConfigToken(corpo, token);
  }
  function aoMudarNaConfigToken(event, corpo) {
    const campo = event.target;
    if (campo.dataset.tc !== 'imagem' || !campo.files[0]) return;
    const id = corpo.dataset.token;
    enviarMidia(campo.files[0]).then(({ midia }) => op('token.editar', { token: id, midia })).then(() => {
      const token = S.tokens.get(id);
      const foto = corpo.querySelector('[data-tc-foto]');
      if (foto && token && token.imagem) { foto.style.backgroundImage = `url('${token.imagem}')`; foto.textContent = ''; }
    }).catch(error => { if (error.message && !/^\d+$/.test(error.message)) aviso(error.message, 'erro'); });
  }
  function salvarConfigToken(corpo, token) {
    const campo = nome => corpo.querySelector(`[data-tc="${nome}"]`);
    const dados = {
      token: token.id, nome: campo('nome').value, escondido: campo('escondido').checked, notas: campo('notas').value,
      tamanho: Number(campo('tamanho').value) || 1, cor: campo('cor').value, alcance: Number(campo('alcance').value) || 0, visao: { modo: campo('modo').value },
      luz: { claro: Number(campo('claro').value) || 0, penumbra: Number(campo('penumbra').value) || 0 }
    };
    // O HP máximo só vai se mudou (o atual não passa do máximo novo; sem HP antes, começa cheio).
    const max = campo('hp-max') ? Math.max(0, Number(campo('hp-max').value) || 0) : null;
    if (max !== null && max !== (token.hp ? token.hp.max : 0)) dados.hp = { atual: token.hp ? Math.min(token.hp.atual, max) : max, max };
    const andar = campo('andar') && campo('andar').value !== AN.andarDe(S.cena, token) ? campo('andar').value : null;
    const nomeDoAndar = andar && S.cena.andares.find(item => item.id === andar).nome;
    op('token.editar', dados).then(() => (andar ? op('token.andar', { token: token.id, andar }) : null)).then(() => {
      aviso(`${dados.nome || token.nome}: token salvo${andar ? `, no andar ${nomeDoAndar}` : ''}.`);
      janelas.fechar(`token-config:${token.id}`);
    }).catch(() => {});
  }
  // O token que saiu da cena (ou a cena que trocou) fecha a janela dele.
  function fecharConfigsSemToken() {
    for (const janela of $$('.janela[data-tipo="token-config"]')) if (!S.tokens.has(janela.dataset.chave.slice('token-config:'.length))) janelas.fechar(janela.dataset.chave);
  }
  ao('token.sumir', fecharConfigsSemToken);
  ao('cena', fecharConfigsSemToken);

  // ---------------- O HUD do token ----------------
  // Junto do token escolhido no mapa, como o Token HUD do Foundry: o nome, o HP (−, o número ou "−5"/"+5", +) e as ações
  // do momento. O resto (armas, munição, o ataque, a aparência, a nota) fica no cartão, na aba Token da barra.
  const ICONE = {
    mira: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/></svg>',
    dado: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h.01M15 15h.01M15 9h.01M9 15h.01M12 12h.01" stroke-width="3"/></svg>',
    girar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.1-5M17 3v4h-4"/></svg>',
    lanterna: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v4l-2 3v11H9V10L7 7z"/><path d="M12 13v2"/></svg>',
    radar: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12l5.5-5.5"/></svg>',
    caveira: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a7 7 0 0 0-4 12.7V19h8v-3.3A7 7 0 0 0 12 3z"/><path d="M9.5 11h.01M14.5 11h.01M10 19v2M14 19v2" stroke-width="2.5"/></svg>',
    olho: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/></svg>',
    olhoFechado: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3 3.6M6.5 7.6C3.8 9.3 2 12 2 12s3.6 6 10 6a9.6 9.6 0 0 0 4.4-1"/></svg>',
    espadas: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l11 11M13 17l4-4M15 15l4 4M20 4L9 15M7 13l4 4M9 15l-4 4"/></svg>',
    cartao: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.5 1.7-2 3-2s2.4.5 3 2M14 10h4M14 13h3"/></svg>',
    // A luta (M9b): levantar-se e escapar do agarrão.
    levantar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V6M6 11l6-6 6 6M5 21h14"/></svg>',
    corrente: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 14.5l-2 2a3 3 0 0 1-4-4l3-3a3 3 0 0 1 4 0M14.5 9.5l2-2a3 3 0 0 1 4 4l-3 3a3 3 0 0 1-4 0M4 4l3 3M20 20l-3-3"/></svg>',
    // As do Painel Tático (os do Foundry: o capacete, o colete, a Humanidade, a Sorte, a iniciativa, o facedown, as perícias).
    capacete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15a8 8 0 0 1 16 0v3H4z"/><path d="M12 7v8M4 15h16"/></svg>',
    colete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3l4 3 4-3 4 4-2 3v11H6V10L4 7z"/><path d="M12 6v15"/></svg>',
    cerebro: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5a3 3 0 0 0-5.7-1.2A3.5 3.5 0 0 0 4 10a3.5 3.5 0 0 0 1 6.5A3.5 3.5 0 0 0 12 19zM12 5a3 3 0 0 1 5.7-1.2A3.5 3.5 0 0 1 20 10a3.5 3.5 0 0 1-1 6.5A3.5 3.5 0 0 1 12 19z"/></svg>',
    estrela: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
    raio: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
    condicoes: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><path d="M12 8v5M12 16h.01" stroke-width="2.4"/></svg>',
    pessoa: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21c1-4.5 4-6 8-6s7 1.5 8 6"/></svg>',
    lista: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h2M4 12h2M4 18h2M9 6h11M9 12h11M9 18h11"/></svg>',
    // As do Painel Tático.
    coracao: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M5 12h4l1.5-3 2 6 1.5-3H19"/></svg>',
    alfinete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1 6 3 3H7l3-3zM12 12v9"/></svg>',
    retrato: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="1"/><circle cx="12" cy="10" r="3"/><path d="M7 19c1-3 2.8-4 5-4s4 1 5 4"/></svg>',
    chave: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6.5a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2z"/></svg>',
    paleta: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.6-.9 1.2-1.8-.5-1-.2-2.2 1.3-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14.5" cy="7" r="1"/></svg>',
    engrenagem: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8"/></svg>'
  };
  function renderHud() {
    const hud = $('#hud');
    const token = S.selecionado && S.tokens.get(S.selecionado);
    if (S.hudAberto && S.hudAberto !== S.selecionado) S.hudAberto = null;
    // Sem token, ou o Painel Tático aberto mostrando ele: o HUD não aparece (o botão direito no token abre assim mesmo,
    // como o HUD do Foundry, que convive com o painel).
    // Só pelo botão direito (ou o dedo segurado), como no Foundry: o clique esquerdo só escolhe o token e abre o painel.
    if (!token || S.hudAberto !== token.id) { hud.hidden = true; hud.dataset.token = ''; return; }
    // Digitando o HP no HUD: não troca o campo debaixo de quem digita.
    if (hud.dataset.token === token.id && hud.contains(document.activeElement) && document.activeElement.matches('input')) return;
    const meu = gm() || token.meu;
    const botao = (tipo, titulo, icone, classe = '') => `<button type="button" data-cartao="${tipo}" class="${classe}" title="${esc(titulo)}" aria-label="${esc(titulo)}">${ICONE[icone]}</button>`;
    const hp = !token.hp ? '' : meu
      ? `<label class="hud-hp" title="Escreva o HP, ou −5 e +5 para somar (como a barra do Foundry)"><input data-hud-hp type="text" inputmode="numeric" value="${token.hp.atual}" aria-label="HP: o número, ou −5 e +5 para somar"><span>/${token.hp.max}</span></label>`
      : `<span class="hud-hp"><b>${token.hp.atual}</b><span>/${token.hp.max}</span></span>`;
    const acesa = Boolean(token.luz && (token.luz.claro || token.luz.penumbra));
    // Como o Token HUD do Foundry: à esquerda, o que o token faz; à direita, o estado dele; em cima, o nome; embaixo, o HP.
    const esquerda = [];
    const direita = [];
    const daFicha = token.personagem || (gm() && token.npc);
    if (meu && daFicha) esquerda.push(botao('abrir-ficha', 'Abrir a ficha', 'pessoa'));
    if (meu && !token.morto) esquerda.push(botao('atacar', 'Atacar', 'mira'));
    // A luta (M9b): o que urge no seu token (o resto fica no cartão).
    const daLuta = (acao, titulo, icone) => `<button type="button" data-luta="${acao}" class="ativo" title="${esc(titulo)}" aria-label="${esc(titulo)}">${ICONE[icone]}</button>`;
    if (meu && !token.morto && !token.inconsciente && token.caido) esquerda.push(daLuta('levantar', 'Levantar-se (uma Ação)', 'levantar'));
    if (meu && !token.morto && !token.inconsciente && token.agarrao && token.agarrao.papel === 'agarrado') esquerda.push(daLuta('escapar', 'Escapar do agarrão (uma Ação)', 'corrente'));
    if (meu) esquerda.push(botao('rolar', 'Rolar um teste', 'dado'));
    // O Scanner (o Mission Kit): o netrunner, fora da NET, procura os pontos de acesso por perto.
    if (meu && !token.morto && !token.naNet && token.netrunner && token.netrunner.rank) esquerda.push(botao('scanner', 'Scanner: procurar pontos de acesso por perto (Interface + 1d10, até o resultado × 10 m)', 'radar'));
    // O Neuroport (o Mission Kit): o Jack In no alvo à vista e os quickhacks, na aba NET.
    if (meu && !token.morto && !token.naNet && token.netrunner && token.netrunner.rank) esquerda.push(botao('neuroport', 'Neuroport: o Jack In num alvo por perto e os quickhacks', 'cerebro'));
    if (meu && token.hp && token.hp.atual < 1 && !token.morto) esquerda.push(botao('deathsave', 'Death Save', 'caveira', 'perigo'));
    esquerda.push(botao('abrir', 'Abrir o cartão: armas, munição, ataque e aparência', 'cartao'));
    if (gm()) {
      direita.push(botao('esconder', token.escondido ? 'Mostrar aos jogadores' : 'Esconder dos jogadores', token.escondido ? 'olhoFechado' : 'olho', token.escondido ? 'ativo' : ''));
      direita.push(`<button type="button" data-gesto="condicoes" title="Condições" aria-label="Condições" aria-haspopup="menu">${ICONE.condicoes}</button>`);
      const noCombate = Boolean(S.combate && S.combate.ordem.some(item => item.token === token.id));
      direita.push(noCombate ? botao('sair-combate', 'Tirar do combate', 'espadas', 'ativo') : botao('combate', S.combate ? 'Pôr no combate' : 'Começar um combate', 'espadas'));
    }
    if (meu && token.arte) direita.push(botao('virar', 'Virar 45° (Shift e a roda do mouse)', 'girar'));
    if (meu) direita.push(botao('lanterna', acesa ? 'Apagar a luz' : 'Acender a lanterna', 'lanterna', acesa ? 'ativo' : ''));
    const doModulo = ganchos.hud ? ganchos.hud(token) : { acoes: '', linha: '' };
    hud.innerHTML = `<div class="hud-col hud-esquerda">${esquerda.join('')}</div>
      <div class="hud-meio"><div class="hud-topo"><b>${esc(token.nome)}</b>${token.estado && token.estado !== 'Sem ferimentos' ? `<small class="estado ${woundClass(token.estado)}">${esc(token.estado)}</small>` : ''}</div>
        <div class="hud-baixo">${hp}${doModulo.linha}</div></div>
      <div class="hud-col hud-direita">${direita.join('')}${doModulo.acoes}</div>`;
    hud.style.setProperty('--cor', token.cor);
    hud.dataset.token = token.id;
    hud.hidden = false;
    S.hudPos = null;
    posicionarHud();
  }
  // Em volta do token, como o do Foundry: a caixa do tamanho do token (96 px no mínimo, para o HP caber entre as colunas),
  // as colunas dos lados, o nome em cima e o HP embaixo. Por cima do painel; perto da beira do mapa (das ferramentas e da
  // barra, dos lados), a caixa desliza para o HUD inteiro caber. Chamado a cada quadro desenhado.
  function posicionarHud() {
    const hud = $('#hud');
    if (hud.hidden) return;
    const token = S.tokens.get(hud.dataset.token);
    if (!token) return;
    hud.classList.toggle('arrastando', Boolean(S.arrasto && S.arrasto.token === token.id));
    const escala = S.vista.escala;
    const lado = Math.round(Math.max(raioDe(token) * escala * 2, 96));
    const x = (token.vx - S.vista.x) * escala;
    const y = (token.vy - S.vista.y) * escala;
    const livre = areaLivre();
    const coluna = 35 + 8;
    const cima = ($('#hud .hud-topo') || {}).offsetHeight || 0;
    const baixo = ($('#hud .hud-baixo') || {}).offsetHeight || 0;
    const esquerda = Math.round(Math.min(Math.max(x - lado / 2, livre.x0 + coluna + 4), livre.x1 - coluna - 4 - lado));
    const topo = Math.round(Math.min(Math.max(y - lado / 2, livre.y0 + cima + 10), (canvas.clientHeight || 600) - baixo - 10 - lado));
    const posicao = `${esquerda},${topo},${lado}`;
    if (posicao === S.hudPos) return;
    S.hudPos = posicao;
    hud.style.width = `${lado}px`;
    hud.style.height = `${lado}px`;
    hud.style.transform = `translate(${esquerda}px, ${topo}px)`;
  }
  // O botão direito no token (o mouse): o HUD em volta dele, mesmo com o painel aberto mostrando o mesmo token.
  function abrirHud(id) {
    if (!S.tokens.has(id)) return;
    if (S.selecionado !== id) selecionar(id);
    S.hudAberto = id;
    renderHud();
  }
  // O cartão do token na barra (no celular, a folha de baixo).
  function abrirCartaoNaBarra() {
    abrirAba('token');
    if (celular()) abrirPainel(true);
  }

  // SP, Sorte, armas com o pente, lesões e o Death Save: o dono e o mestre recebem do servidor.
  function htmlDaFichaDeCombate(token) {
    const linhas = [];
    const sp = token.sp;
    const numeros = [];
    if (sp) numeros.push(`SP cabeça <b>${sp.cabeca.atual}</b>/${sp.cabeca.max}`, `corpo <b>${sp.corpo.atual}</b>/${sp.corpo.max}`);
    if (token.sorte) numeros.push(`Sorte <b>${token.sorte.atual}</b>/${token.sorte.max}`);
    if (token.deathSave) numeros.push(`Death Save +${token.deathSave}`);
    if (numeros.length) linhas.push(`<div class="numeros-combate">${numeros.join(' · ')}</div>`);
    if ((token.lesoes || []).length) linhas.push(htmlDasLesoes(token));
    const armas = token.armas || [];
    if (armas.length) {
      linhas.push(`<ul class="armas">${armas.map(arma => `<li><b>${esc(arma.nome)}</b><span>${esc(arma.dano)}${arma.pente ? ` · <span class="${arma.pente.atual ? '' : 'erro'}">${arma.pente.atual}/${arma.pente.max}</span>` : ''}${arma.pente && arma.municao ? ` · ${esc(arma.municao)}` : ''}</span>
        ${htmlDaArmaLargada(arma)}${htmlDaRecarga(token, arma)}${htmlDe2077(token, arma)}</li>`).join('')}</ul>`);
    }
    return linhas.length ? `<div class="ficha-combate">${linhas.join('')}</div>` : '';
  }
  // As lesões (a onda 3): a corrigida diz até quando, e cada uma tem a correção rápida, o tratamento e o "Voltou". Quem
  // trata: um token que a pessoa controla nesta cena (o próprio ferido, na correção).
  function htmlDasLesoes(token) {
    const corrigidas = token.corrigidas || [];
    const meus = [...S.tokens.values()].filter(item => (gm() ? ['pj', 'npc'].includes(item.tipo) : item.meu) && !item.morto);
    const quem = meus.length > 1 ? `<label class="campo">Quem trata <select data-lesao-quem>${meus.map(item => `<option value="${esc(item.id)}"${item.id === token.id ? ' selected' : ''}>${esc(item.nome)}</option>`).join('')}</select></label>` : '';
    const itens = token.lesoes.map(nome => {
      const corrigida = corrigidas.includes(nome);
      const botoes = corrigida
        ? `<button class="link" type="button" data-lesao="voltou" data-nome="${esc(nome)}" title="Voltou: a correção acabou (o fim do dia), e o efeito volta.">Voltou</button>`
        : `<button class="link" type="button" data-lesao="correcao" data-nome="${esc(nome)}" title="Correção rápida: TECH + Primeiros Socorros ou Paramédico + 1d10 contra a DV da tabela.">Correção</button>`;
      return `<li><span class="tag lesao">${esc(nome)}${corrigida ? ' · corrigida' : ''}</span>${botoes}<button class="link" type="button" data-lesao="tratamento" data-nome="${esc(nome)}" title="Tratamento: TECH + Paramédico ou Cirurgia + 1d10; não em si mesmo.">Tratamento</button></li>`;
    });
    return `<div class="lesoes"><small>Lesões</small><ul class="lesoes-lista">${itens.join('')}</ul>${quem}</div>`;
  }
  // A arma que saiu da mão (M9b): a arremessada ou a que caiu no desarme fica no chão até pegar (uma Ação); a que ficou com
  // outro, só o mestre devolve.
  function htmlDaArmaLargada(arma) {
    if (!arma.largada) return '';
    const pode = !arma.com || gm();
    return `<span class="tag lesao">${arma.com ? `com ${esc(arma.com)}` : 'no chão'}</span>${pode ? `<button class="link" type="button" data-arma-acao="pegar" data-arma="${esc(arma.id)}" title="${arma.com ? 'Devolver a arma (o mestre).' : 'Pegar a arma do chão (uma Ação).'}">${arma.com ? 'devolver' : 'pegar'}</button>` : ''}`;
  }
  // "Agarrando o Guarda-costas · escudo humano", "Agarrado pela Nyx · Aperto de ferro".
  function textoDoAgarrao(token) {
    const ag = token.agarrao;
    if (!ag) return '';
    const outro = S.tokens.get(ag.outro);
    const nome = outro ? outro.nome : 'alguém';
    const extras = [ag.escudo ? (Number.isFinite(ag.escudoHp) ? `atrás do corpo (escudo com ${ag.escudoHp} HP)` : 'escudo humano') : '', ag.apertoDeFerro ? 'Aperto de ferro' : ''].filter(Boolean);
    return `${ag.papel === 'agarrando' ? `Agarrando ${nome}` : `Agarrado por ${nome}`}${extras.length ? ` · ${extras.join(' · ')}` : ''}`;
  }
  // A luta (M9b) no cartão: o agarrão (estrangular, derrubar, o escudo humano, soltar; escapar), levantar-se e os
  // movimentos das Artes Marciais que não pedem alvo (os que pedem ficam no Atacar, com a arma da forma). O mestre marca
  // caído e inconsciente.
  const movimentosDe = token => (token.luta && token.luta.movimentos) || [];
  function htmlDoRequisito(m, alvo = null) {
    if (m.bloqueio) return `✗ ${m.bloqueio}`;
    if (!m.requisito) return '';
    if (m.pronto === null) return `Pede: ${m.requisito} Fora do combate, você confirma.`;
    const ok = m.alvo ? (m.alvos || []).includes(alvo) : m.pronto;
    return ok ? `✓ ${m.requisito}` : `✗ ${m.falta || `Pede: ${m.requisito}`}`;
  }
  function htmlDaLuta(token) {
    if (!(gm() || token.meu) || token.morto) return '';
    const botao = (acao, texto, dica, classe = 'vazado') => `<button class="botao ${classe} pequeno" type="button" data-luta="${acao}" title="${esc(dica)}">${esc(texto)}</button>`;
    const doMovimento = id => {
      const m = movimentosDe(token).find(item => item.id === id);
      if (!m) return '';
      const falta = Boolean(m.bloqueio) || m.pronto === false;
      return `<button class="botao vazado pequeno${falta ? ' apagado' : ''}" type="button" data-movimento="${esc(m.id)}" title="${esc(`${m.efeito} ${htmlDoRequisito(m)}`.trim())}">${esc(m.nome)} (DV ${m.dv})</button>`;
    };
    const botoes = [];
    const ag = token.agarrao;
    const outro = ag && S.tokens.get(ag.outro);
    if (!token.inconsciente) {
      if (ag && ag.papel === 'agarrando') {
        botoes.push(botao('estrangular', 'Estrangular', 'Uma Ação: o seu BODY direto no HP, sem a armadura. Abaixo de 0, fica com 1 e desmaia; três rodadas seguidas, desmaia.'));
        botoes.push(botao('derrubar', 'Derrubar', 'Uma Ação: o seu BODY direto no HP, sem a armadura; cai, e o agarrão acaba.'));
        botoes.push(botao('escudo', ag.escudo ? 'Largar o escudo' : 'Escudo humano', ag.escudo ? 'Parar de usar quem você agarra como escudo.' : 'Uma Ação: os tiros em você vão em quem você agarra, que não esquiva (não o corpo a corpo, nem o tiro mirado na cabeça).', ag.escudo ? 'vazado ativo' : 'vazado'));
        if (!(outro && outro.agarrao && outro.agarrao.apertoDeFerro)) botoes.push(doMovimento('apertoDeFerro'));
      }
      if (ag && ag.papel === 'agarrado') {
        botoes.push(botao('escapar', 'Escapar', `Uma Ação: DEX + Briga contra quem o segura (o empate é dele)${ag.apertoDeFerro ? '; o Aperto de ferro tira mais 2' : ''}.`));
        botoes.push(doMovimento('escapeDeAgarrao'));
      }
      if (token.caido) {
        botoes.push(botao('levantar', 'Levantar-se', 'Uma Ação.'));
        botoes.push(doMovimento('recuperacao'));
      }
    }
    if (ag && (ag.papel === 'agarrando' || gm())) botoes.push(botao('soltar', 'Soltar', 'Quem agarra solta quando quiser.'));
    const marcas = gm() ? `<div class="cartao-acoes"><button class="link" type="button" data-luta="caido">${token.caido ? 'não está caído' : 'marcar caído'}</button>
      <button class="link" type="button" data-luta="inconsciente">${token.inconsciente ? 'acordou' : 'marcar inconsciente'}</button></div>` : '';
    const lista = botoes.filter(Boolean);
    if (!lista.length && !marcas) return '';
    return `<div class="luta-cartao"><div class="grupo-npc">Luta</div>${lista.length ? `<div class="cartao-acoes">${lista.join('')}</div>` : ''}${marcas}</div>`;
  }
  // O requisito "neste turno" de um movimento, antes de pedir: no combate, a mesa confere (o mestre confirma por cima);
  // fora dele, quem age confirma. Devolve true (confirmado), false (não precisa) ou null (não vai).
  function confirmarRequisito(token, id, alvo = null) {
    const m = movimentosDe(token).find(item => item.id === id);
    if (!m || !m.requisito) return false;
    if (m.pronto === null) return confirm(`${m.nome} pede: ${m.requisito}\n\nFora do combate, a mesa não confere. Aconteceu?`) ? true : null;
    const ok = m.alvo ? (m.alvos || []).includes(alvo) : m.pronto;
    if (ok) return false;
    if (gm()) return confirm(`${m.nome}: o registro do turno não mostra o requisito (${m.falta || m.requisito}).\n\nConfirmar como mestre (um acerto resolvido à mão)?`) ? true : null;
    aviso(`${m.nome}: ${m.falta || m.requisito}`, 'erro');
    return null;
  }
  async function fazerMovimento(token, id, extra = {}) {
    const confirmado = confirmarRequisito(token, id, extra.alvo || null);
    if (confirmado === null) return null;
    return op('luta.movimento', { token: token.id, movimento: id, ...extra, ...(confirmado ? { confirmado: true } : {}) }).catch(() => null);
  }
  // Recarregar. O personagem recarrega com a munição da ficha (a caixa diminui) e escolhe qual, quando tem mais de uma
  // que serve; trocar devolve o que estava no pente. O NPC (arma.municoes não vem) recarrega de graça.
  function htmlDaRecarga(token, arma) {
    if (!arma.pente) return '';
    const caixas = arma.municoes;
    const cheia = arma.pente.atual >= arma.pente.max;
    if (!Array.isArray(caixas)) return cheia ? '' : `<button class="link" type="button" data-recarregar="${esc(arma.id)}">recarregar</button>`;
    if (!caixas.length) return cheia ? '' : '<small class="erro">sem munição na ficha</small>';
    const escolhida = S.municaoEscolhida.get(`${token.id}:${arma.id}`);
    const caixa = caixas.find(item => item.id === escolhida) || caixas.find(item => item.id === arma.municaoId) || caixas[0];
    const troca = caixa.id !== arma.municaoId;
    const escolha = caixas.length > 1
      ? `<select class="municao" data-municao-de="${esc(arma.id)}" aria-label="Munição para ${esc(arma.nome)}">${caixas.map(item => `<option value="${esc(item.id)}"${item.id === caixa.id ? ' selected' : ''}>${esc(item.nome)} (${item.qtd})</option>`).join('')}</select>`
      : `<small class="${caixa.qtd ? '' : 'erro'}">${caixa.qtd} na caixa</small>`;
    const pode = caixa.qtd > 0 && (troca || !cheia);
    return `${escolha}${pode ? `<button class="link" type="button" data-recarregar="${esc(arma.id)}" data-municao="${esc(caixa.id)}">${troca ? 'trocar a munição' : 'recarregar'}</button>` : ''}`;
  }
  // A classe de 2077 da arma (Mission Kit), os avisos e os botões de estado: carregar a Tech, manejar o ferrolho, a
  // coronha. O servidor confere tudo de novo no ataque.
  const CLASSE_2077 = { power: 'Power', smart: 'Smart', tech: 'Tech' };
  const DICA_2077 = {
    power: 'Power: a lesão crítica causa 10 de dano bônus em vez de 5. Tem o modo Ricochete.',
    smart: 'Smart: +1 nos ataques à distância; só dispara conectada (Neuroport, Interface Plugs ou Subdermal Grip).',
    tech: 'Tech: carregar gasta a Ação de Movimento; carregada, o próximo ataque ignora metade do SP e atravessa cobertura fina.'
  };
  function htmlDe2077(token, arma) {
    const kit = arma.kit;
    if (!kit) return '';
    const partes = [`<span class="tag kit kit-${esc(kit.classe)}" title="${esc(DICA_2077[kit.classe] || '')}">${esc(CLASSE_2077[kit.classe] || kit.classe)}${kit.rebuild ? ' (Rebuild)' : ''}</span>`];
    if (kit.classe === 'smart' && arma.smartMelhorada) partes.push('<span class="tag kit" title="Ignora escuridão, fumaça e neblina; errou por 5 ou menos, tenta de novo com 14 + 1d10.">Smart melhorada</span>');
    if (kit.classe === 'smart' && arma.distancia && token.cromo && !token.cromo.conexaoSmart) partes.push('<span class="tag falha" title="A arma Smart só dispara conectada: o Personal Link do Neuroport, Interface Plugs ou Subdermal Grip.">sem conexão Smart</span>');
    const botao = (acao, texto, dica, ativo = false) => `<button class="link${ativo ? ' ativo' : ''}" type="button" data-arma-acao="${acao}" data-arma="${esc(arma.id)}" title="${esc(dica)}">${texto}</button>`;
    if (kit.classe === 'tech') partes.push(botao('carregar', arma.carregada ? 'carregada' : 'carregar', arma.carregada ? 'Carregada: o próximo ataque ignora metade do SP. Clique para descarregar.' : `Carregar (${kit.cargaSemMovimento ? 'sem gastar a Ação de Movimento' : 'gasta a Ação de Movimento'}).`, arma.carregada));
    if (arma.ferrolho) partes.push(botao('ferrolho', 'manejar o ferrolho', 'Uma Ação para manejar o ferrolho antes de atirar de novo. Clique quando gastar a Ação.', true));
    if (kit.coronhaRetratil) partes.push(botao('coronha', arma.coronha ? 'coronha recolhida (−1)' : 'coronha estendida', arma.coronha ? 'Clique para estender (uma Ação).' : 'Clique para recolher (dá para esconder; −1 nos ataques).', arma.coronha));
    return `<div class="arma-2077">${partes.join('')}</div>`;
  }

  // ---------------- Ataque ----------------
  // Os modos e a DV como o servidor calcula (mesa-regras.js); aqui só para mostrar antes de atacar.
  const AUTOFOGO = new Set(['smg', 'heavySmg', 'assaultRifle']);
  const CORPO = new Set(['lightMelee', 'medMelee', 'heavyMelee', 'vHeavyMelee', 'briga', 'artesMarciais']);
  const R_GOLPES = new Set(['quebraOssos', 'pontoDePressao', 'voadora']);
  const EXPLOSIVO = new Set(['grenadeLauncher', 'rocketLauncher', 'thrownWeapon']);
  const LINHA_DV = { medPistol: 'pistol', heavyPistol: 'pistol', vHeavyPistol: 'pistol', smg: 'smg', heavySmg: 'smg', assaultRifle: 'assault', shotgun: 'shotgun', sniperRifle: 'sniper', bow: 'bow', grenadeLauncher: 'grenade', thrownWeapon: 'grenade', rocketLauncher: 'rocket' };
  const NOME_MODO = {
    tiro: 'Tiro', mirado: 'Mirado', ricochete: 'Ricochete', autofogo: 'Autofogo', supressivo: 'Supressivo', cartucho: 'Cartucho', corpo: 'Corpo a corpo', explosivo: 'Explosivo',
    arremesso: 'Arremessar', quebraOssos: 'Quebra-ossos', pontoDePressao: 'Ponto de pressão', voadora: 'Voadora',
    agarrar: 'Agarrar', desarmeCombinado: 'Desarme', quebraArmadura: 'Quebra-armadura', contraQueda: 'Contra-queda'
  };
  // A luta (M9b): a arma de cada forma de Artes Marciais vem do servidor (token.luta.artes), como a Briga vem daqui.
  const armasDe = token => [...(token.armas || []), { id: 'briga', nome: 'Desarmado (briga)', classe: 'briga', dano: 'pelo BODY', pente: null }, ...((token.luta && token.luta.artes) || [])];
  // Os modos vêm do servidor com a arma (as de 2077 têm os delas); sem eles, pela classe.
  const modosDe = arma => (Array.isArray(arma.modos) && arma.modos.length ? arma.modos
    : CORPO.has(arma.classe) ? ['corpo'] : EXPLOSIVO.has(arma.classe) ? ['explosivo'] : AUTOFOGO.has(arma.classe) ? ['tiro', 'mirado', 'autofogo', 'supressivo'] : ['tiro', 'mirado']);
  // O que não é ataque mas escolhe um alvo do mesmo jeito: o agarrão (na Briga) e os movimentos das Artes Marciais com alvo
  // (na arma da forma deles). Vão pela luta (mesa-luta.js).
  const MODOS_DA_LUTA = new Set(['agarrar', 'desarmeCombinado', 'quebraArmadura', 'contraQueda']);
  function modosDoAtaque(token, arma) {
    const modos = [...modosDe(arma)];
    if (arma.id === 'briga' && !token.agarrao) modos.push('agarrar');
    if (arma.classe === 'artesMarciais') for (const m of movimentosDe(token)) if (m.alvo && m.forma === arma.forma) modos.push(m.id);
    return modos;
  }
  function dvPrevia(classe, metros, autofogo) {
    const linha = (rules.rangeDV || []).find(item => item.id === LINHA_DV[classe]);
    const tabela = linha && (autofogo ? linha.autofire : linha.dv);
    const faixa = (rules.rangeBandLimits || []).findIndex(limite => metros <= limite);
    return tabela && faixa >= 0 && faixa < tabela.length ? tabela[faixa] : null;
  }
  function htmlDoAtaque(token) {
    const at = S.ataque;
    const armas = armasDe(token);
    const arma = armas.find(item => item.id === at.arma) || armas[0];
    at.arma = arma.id;
    const modos = modosDoAtaque(token, arma);
    if (!modos.includes(at.modo)) at.modo = modos[0];
    // O alvo padrão é do outro lado: o personagem mira o NPC, e o NPC mira o personagem (o mais perto); sem ninguém do
    // outro lado, o mais perto. A lista vem nessa ordem também. O lado vem do tipo (o jogador não recebe o personagem
    // dos tokens dos outros).
    const doMesmoLado = item => (item.tipo === 'pj') === (token.tipo === 'pj');
    const alvos = [...S.tokens.values()].filter(item => item.id !== token.id && !item.morto)
      .map(item => ({ item, metros: medir(token, item).metros })).sort((a, b) => doMesmoLado(a.item) - doMesmoLado(b.item) || a.metros - b.metros);
    if (!alvos.some(({ item }) => item.id === at.alvo)) at.alvo = alvos.length ? alvos[0].item.id : '';
    const alvo = S.tokens.get(at.alvo);
    const kit = arma.kit || null;
    let previa = '';
    const movimento = movimentosDe(token).find(item => item.id === at.modo) || null;
    const corpoAte = at.modo === 'voadora' ? 4 : 2;
    if (at.modo === 'supressivo') previa = 'Todos a até 25 m rolam WILL + Concentração contra o seu ataque. 10 balas.';
    else if (alvo) {
      const metros = medir(token, alvo).metros;
      const longe = metros > Math.max(corpoAte, grade().metros) ? `${metros} m: longe demais (até ${corpoAte} m)` : '';
      if (at.modo === 'corpo') previa = longe || `${metros} m · o alvo esquiva (DEX + Evasão)`;
      else if (at.modo === 'agarrar') previa = longe || `${metros} m · os dois rolam DEX + Briga; o empate é de quem resiste. Agarrados, −2 em tudo para os dois.`;
      else if (movimento && (movimento.golpe || MODOS_DA_LUTA.has(at.modo))) {
        const requisito = htmlDoRequisito(movimento, alvo.id);
        previa = [longe || `${metros} m`, movimento.golpe ? 'o alvo esquiva (DEX + Evasão)' : `DV ${movimento.dv}`, movimento.efeito, requisito].filter(Boolean).join(' · ');
      } else if (at.modo === 'arremesso') {
        const dv = metros > 25 ? null : dvPrevia('thrownWeapon', metros);
        previa = `${metros} m · DEX + Atletismo · ${dv === null ? 'longe demais (até 25 m)' : `DV ${dv}`} · a arma fica no chão${CORPO.has(arma.classe) ? '; arremessada, não ignora metade do SP' : ''}`;
      } else if (at.modo === 'cartucho') previa = `DV 13 · se acertar, 3d6 em todos à sua frente até 6 m e à vista, na direção de ${alvo.nome}`;
      else {
        const dv = dvPrevia(arma.classe, metros, at.modo === 'autofogo');
        const ricochete = token.cromo && token.cromo.coprocessador ? ' · −2 (ricochete com o Ballistic Coprocessor)' : ' · −4 (ricochete: alvo atrás de cobertura ou fora da vista)';
        previa = `${metros} m · ${dv === null ? 'fora do alcance' : `DV ${dv}`}${at.modo === 'mirado' ? ' · −8 no ataque' : ''}${at.modo === 'ricochete' ? ricochete : ''}${at.modo === 'autofogo' ? ' · 10 balas' : ''}${at.modo === 'explosivo' ? ' · área de 10 × 10 m' : ''}`;
      }
    }
    // Os ajustes da arma (o servidor faz a mesma conta).
    const ajustes = [];
    if (kit && kit.classe === 'smart' && arma.distancia) ajustes.push('Smart +1');
    if (arma.excelente) ajustes.push('excelente +1');
    if (kit && kit.coronhaRetratil && arma.coronha) ajustes.push('coronha −1');
    if (kit && kit.classe === 'tech' && arma.carregada && at.modo !== 'supressivo') ajustes.push('carregada: ignora metade do SP');
    if (kit && kit.balas > 1 && ['tiro', 'mirado', 'ricochete', 'cartucho'].includes(at.modo)) ajustes.push(`${kit.balas} balas no tiro`);
    if (ajustes.length) previa += `${previa ? ' · ' : ''}${ajustes.join(' · ')}`;
    // A Kappa trava um segundo alvo a até 4 m do primeiro; a Palica dispara os dois canos.
    const segundos = kit && kit.doisAlvos && alvo && ['tiro', 'mirado', 'ricochete'].includes(at.modo)
      ? alvos.filter(({ item }) => item.id !== alvo.id && medir(alvo, item).metros <= 4) : null;
    if (!segundos || !segundos.some(({ item }) => item.id === at.alvo2)) at.alvo2 = '';
    const doisCanos = kit && kit.doisCanos && arma.pente && arma.pente.atual >= 2 && ['tiro', 'mirado', 'ricochete', 'cartucho'].includes(at.modo);
    if (!doisCanos) at.doisCanos = false;
    return `<div class="atacar">
      <label class="campo">Arma <select data-at="arma">${armas.map(item => `<option value="${esc(item.id)}"${item.id === arma.id ? ' selected' : ''}>${esc(item.nome)}${item.pente ? ` (${item.pente.atual}/${item.pente.max})` : ''}</option>`).join('')}</select></label>
      <div class="segmentado" role="radiogroup" aria-label="Modo">${modos.map(modo => `<button type="button" data-at-modo="${modo}" class="${modo === at.modo ? 'ativo' : ''}">${NOME_MODO[modo]}</button>`).join('')}</div>
      ${at.modo === 'mirado' ? `<div class="segmentado" role="radiogroup" aria-label="Onde">${[['cabeca', 'Cabeça'], ['perna', 'Perna'], ['item', 'Item na mão']].map(([valor, nome]) => `<button type="button" data-at-local="${valor}" class="${(at.local || 'cabeca') === valor ? 'ativo' : ''}">${nome}</button>`).join('')}</div>` : ''}
      ${at.modo === 'quebraOssos' || at.modo === 'pontoDePressao' ? `<div class="segmentado" role="radiogroup" aria-label="Onde">${[['corpo', 'Corpo'], ['cabeca', 'Cabeça (−8)']].map(([valor, nome]) => `<button type="button" data-at-golpe="${valor}" class="${(at.golpe || 'corpo') === valor ? 'ativo' : ''}">${nome}</button>`).join('')}</div>` : ''}
      ${at.modo === 'desarmeCombinado' ? `<div class="segmentado" role="radiogroup" aria-label="O objeto">${[['ficar', 'Fica com você'], ['cair', 'Cai']].map(([valor, nome]) => `<button type="button" data-at-desarme="${valor}" class="${(at.desarme || 'ficar') === valor ? 'ativo' : ''}">${nome}</button>`).join('')}</div>` : ''}
      ${at.modo === 'supressivo' ? '' : `<div class="campo-linha"><label class="campo cresce">Alvo <select data-at="alvo">${alvos.map(({ item, metros }) => `<option value="${esc(item.id)}"${item.id === at.alvo ? ' selected' : ''}>${esc(item.nome)} · ${metros} m</option>`).join('') || '<option value="">Ninguém na cena</option>'}</select></label>
        <button class="botao vazado pequeno" type="button" data-at="mapa">${S.escolhendoAlvo ? 'Clique no alvo…' : 'No mapa'}</button></div>`}
      ${segundos ? `<label class="campo">Segundo alvo (a até 4 m) <select data-at="alvo2"><option value="">Nenhum</option>${segundos.map(({ item }) => `<option value="${esc(item.id)}"${item.id === at.alvo2 ? ' selected' : ''}>${esc(item.nome)}</option>`).join('')}</select></label>` : ''}
      ${doisCanos ? `<label class="marcar"><input data-at-marcar="doisCanos" type="checkbox"${at.doisCanos ? ' checked' : ''}> Os dois canos (2 cartuchos, 4d6)</label>` : ''}
      <p class="previa">${esc(previa)}</p>
      <div class="campo-linha"><label class="campo mod">Mod <input data-at="mod" type="number" min="-30" max="30" value="${at.mod || 0}"></label>
        ${token.sorte ? `<label class="campo mod">Sorte <input data-at="sorte" type="number" min="0" max="${token.sorte.atual}" value="${at.sorte || 0}"></label>` : ''}
        <button class="botao" type="button" data-at="disparar">${MODOS_DA_LUTA.has(at.modo) ? esc(NOME_MODO[at.modo]) : 'Atacar'}</button></div></div>`;
  }
  async function dispararAtaque(token) {
    const at = S.ataque;
    const ajuste = { mod: Number(at.mod) || 0, sorte: Number(at.sorte) || 0 };
    // O agarrão e os movimentos com alvo vão pela luta; o cartão deles aparece no chat.
    if (MODOS_DA_LUTA.has(at.modo)) {
      const feito = at.modo === 'agarrar' ? await op('luta.agarrar', { token: token.id, alvo: at.alvo, ...ajuste }).catch(() => null)
        : await fazerMovimento(token, at.modo, { alvo: at.alvo, ...(at.modo === 'desarmeCombinado' ? { ficar: at.desarme !== 'cair' } : {}), ...ajuste });
      if (!feito) return;
      at.sorte = 0;
      if (at.modo === 'agarrar') S.ataque = null;
      if (!chatFlutua()) abrirAba('rolagens', { expandir: false });
      return;
    }
    // O golpe com requisito (a Voadora): fora do combate, quem ataca confirma.
    const confirmado = R_GOLPES.has(at.modo) ? confirmarRequisito(token, at.modo) : false;
    if (confirmado === null) return;
    const local = R_GOLPES.has(at.modo) ? at.golpe || 'corpo' : at.local || 'cabeca';
    const resposta = await op('ataque', { atacante: token.id, arma: at.arma, modo: at.modo, local, alvo: at.alvo, alvo2: at.alvo2 || undefined, doisCanos: Boolean(at.doisCanos), ...ajuste, ...(confirmado ? { confirmado: true } : {}) }).catch(() => null);
    if (!resposta) return;
    at.sorte = 0;
    if (at.alvo) S.ultimoAlvo.set(token.id, at.alvo);
    if (resposta.resultado && !resposta.resultado.concluido) aviso('Esperando a defesa do alvo…');
    // O cartão do ataque aparece no chat: com a barra aberta, a aba vira a do chat; recolhida, ele aparece no canto.
    if (!chatFlutua()) abrirAba('rolagens', { expandir: false });
  }
  function escolherAlvoNoMapa(ligado) {
    S.escolhendoAlvo = ligado;
    canvas.classList.toggle('alvo', ligado);
    $('#dica').textContent = ligado ? 'Clique no token que você quer atacar (Esc cancela)' : '';
    renderCartao();
  }

  // No celular, o cartão é mais alto que a folha: o formulário do ataque sobe até o botão Atacar aparecer.
  function mostrarOAtaque() {
    const formulario = celular() && S.ataque && $('#cartao .atacar');
    if (formulario) formulario.scrollIntoView({ block: 'end' });
  }

  // Os cliques do cartão (na aba Token) e do HUD (no mapa) fazem o mesmo.
  function cliqueNoToken(event) {
    const token = S.selecionado && S.tokens.get(S.selecionado);
    if (!token) return;
    const doHud = event.currentTarget.id === 'hud';
    const hp = event.target.closest('[data-hp]');
    if (hp && token.hp) {
      op('token.editar', { token: token.id, hp: { atual: token.hp.atual + Number(hp.dataset.hp), max: token.hp.max } }).catch(() => {});
      return;
    }
    const recarregar = event.target.closest('[data-recarregar]');
    if (recarregar) {
      op('arma.recarregar', { token: token.id, arma: recarregar.dataset.recarregar, ...(recarregar.dataset.municao ? { municao: recarregar.dataset.municao } : {}) })
        .then(resposta => {
          S.municaoEscolhida.delete(`${token.id}:${recarregar.dataset.recarregar}`);
          const feito = resposta.resultado;
          if (feito && feito.municao) aviso(`${feito.arma}: ${feito.entrou} de ${feito.municao} no pente (sobram ${feito.sobra}).`);
        }).catch(() => {});
      return;
    }
    const lesao = event.target.closest('[data-lesao]');
    if (lesao) {
      const escolhido = $('#cartao [data-lesao-quem]');
      const quem = escolhido ? escolhido.value : token.id;
      if (lesao.dataset.lesao === 'voltou') op('lesao.voltou', { token: token.id, lesao: lesao.dataset.nome }).catch(() => {});
      else op('lesao.tratar', { token: token.id, lesao: lesao.dataset.nome, modo: lesao.dataset.lesao, ...(quem !== token.id ? { quem } : {}) }).catch(() => {});
      return;
    }
    const acaoDaArma = event.target.closest('[data-arma-acao]');
    if (acaoDaArma) { op(`arma.${acaoDaArma.dataset.armaAcao}`, { token: token.id, arma: acaoDaArma.dataset.arma }).catch(() => {}); return; }
    const modo = event.target.closest('[data-at-modo]');
    if (modo) { S.ataque.modo = modo.dataset.atModo; renderCartao(); return; }
    const local = event.target.closest('[data-at-local]');
    if (local) { S.ataque.local = local.dataset.atLocal; renderCartao(); return; }
    const golpe = event.target.closest('[data-at-golpe]');
    if (golpe) { S.ataque.golpe = golpe.dataset.atGolpe; renderCartao(); return; }
    const desarme = event.target.closest('[data-at-desarme]');
    if (desarme) { S.ataque.desarme = desarme.dataset.atDesarme; renderCartao(); return; }
    // A luta (M9b): o agarrão, levantar-se, as marcas do mestre e os movimentos sem alvo.
    const luta = event.target.closest('[data-luta]');
    if (luta) {
      const acao = luta.dataset.luta;
      if (acao === 'caido' || acao === 'inconsciente') op('token.estado', { token: token.id, [acao]: !token[acao] }).catch(() => {});
      else if (acao === 'escudo') op('luta.escudo', { token: token.id, ligar: !(token.agarrao && token.agarrao.escudo) }).catch(() => {});
      else op(`luta.${acao}`, { token: token.id }).catch(() => {});
      return;
    }
    const movimento = event.target.closest('[data-movimento]');
    if (movimento) { fazerMovimento(token, movimento.dataset.movimento); return; }
    const at = event.target.closest('[data-at]');
    if (at && at.dataset.at === 'mapa') { escolherAlvoNoMapa(!S.escolhendoAlvo); return; }
    if (at && at.dataset.at === 'disparar') { dispararAtaque(token); return; }
    const acao = event.target.closest('[data-cartao]');
    if (!acao) return;
    const tipo = acao.dataset.cartao;
    if (tipo === 'fechar') { S.ataque = null; selecionar(null); }
    if (tipo === 'abrir') abrirCartaoNaBarra();
    if (tipo === 'neuroport') { S.neuroportToken = token.id; renderNetruns(); abrirAba('net'); if (celular()) abrirPainel(true); return; }
    if (tipo === 'scanner') {
      op('net.scanner', { token: token.id }).then(({ resultado }) => aviso(resultado.achados.length ? `Scanner (${resultado.total}): ${resultado.achados.join(', ')}.` : `Scanner (${resultado.total}): nenhum ponto de acesso por perto.`)).catch(() => {});
      return;
    }
    // Atacar: o formulário do ataque, no cartão (pelo HUD, abre o cartão com ele).
    if (tipo === 'atacar') {
      const aberto = S.ataque && S.ataque.token === token.id;
      if (!doHud || !aberto) S.ataque = aberto ? null : { token: token.id, arma: '', modo: '', local: 'cabeca', alvo: S.ultimoAlvo.get(token.id) || '', mod: 0, sorte: 0 };
      escolherAlvoNoMapa(false);
      if (doHud) abrirCartaoNaBarra();
      mostrarOAtaque();
    }
    // Rolar pelo token: a bandeja de rolagem, com ele em "Quem rola" (no chat do canto, se a barra estiver recolhida).
    if (tipo === 'rolar') {
      if (!chatFlutua()) { abrirAba('rolagens'); abrirPainel(true); }
      $('#rolar-quem').value = `token:${token.id}`;
      renderPericias();
      bandejaAberta(true);
      $('#rolar-pericia').focus();
    }
    if (tipo === 'virar' && ganchos.girar) ganchos.girar(1);
    if (tipo === 'deathsave') op('deathsave', { token: token.id }).catch(() => {});
    if (tipo === 'esconder') op('token.editar', { token: token.id, escondido: !token.escondido }).catch(() => {});
    if (tipo === 'ficha') op('token.ficha', { token: token.id }).then(() => aviso('Token atualizado com a ficha de agora.')).catch(() => {});
    if (tipo === 'combate') (S.combate ? op('combate.adicionar', { token: token.id }) : op('tokens.combate', { tokens: [token.id] })).catch(() => {});
    if (tipo === 'sair-combate') op('tokens.combate', { tokens: [token.id], dentro: false }).catch(() => {});
    if (tipo === 'abrir-ficha' && ganchos.abrirFicha) ganchos.abrirFicha(token);
    if (tipo === 'embarcar') op('veiculo.embarcar', { token: token.id, veiculo: acao.dataset.veiculo }).catch(() => {});
    if (tipo === 'descer') op('veiculo.descer', { token: acao.dataset.ocupante || token.id }).catch(() => {});
    if (tipo === 'motorista') op('veiculo.motorista', { token: acao.dataset.ocupante || token.id }).catch(() => {});
    if (tipo === 'estabilizar') op('estabilizar', { token: token.id }).catch(() => {});
    if (tipo === 'apagar-fogo') op('efeito.encerrar', { token: token.id, efeito: 'fogo' }).catch(() => {});
    if (tipo === 'penalidade-net') op('net.penalidade.tirar', { token: token.id, ice: acao.dataset.ice }).catch(() => {});
    if (tipo === 'acordar') op('efeito.encerrar', { token: token.id, efeito: 'sono' }).catch(() => {});
    if (tipo === 'correr') op('correr', { token: token.id }).catch(() => {});
    if (tipo === 'proteger') { S.protegendo = S.protegendo === token.id ? null : token.id; renderCartao(); }
    if (tipo === 'sair-cobertura') op('cobertura', { token: token.id, sair: true }).catch(() => {});
    if (tipo === 'cobrir') {
      op('cobertura', { token: token.id, material: $('#cartao [data-cb="material"]').value, espessura: $('#cartao [data-cb="espessura"]').value }).then(() => { S.protegendo = null; renderCartao(); }).catch(() => {});
    }
    if (tipo === 'reconhecimento') op('rolar', { token: token.id, modo: 'reconhecimento' }).catch(() => {});
    if (tipo === 'perigo') {
      const valor = campo => $(`#cartao [data-pg="${campo}"]`);
      const qual = valor('tipo').value;
      op('perigo', { token: token.id, perigo: qual, intensidade: valor(`intensidade-${qual}`) ? valor(`intensidade-${qual}`).value : '', ...(qual === 'queda' ? { metros: Number(valor('metros').value) } : {}) }).catch(() => {});
    }
    if (tipo === 'encerrar') op('efeito.encerrar', { token: token.id, efeito: acao.dataset.efeito }).catch(() => {});
    if (tipo === 'suprimido') op('token.estado', { token: token.id, suprimido: false }).catch(() => {});
    if (tipo === 'morto') op('token.estado', { token: token.id, morto: !token.morto }).catch(() => {});
    if (tipo === 'dano') {
      const valor = $('#cartao [data-dm="valor"]').value.trim();
      if (!valor) return aviso('Escreva o dano (um número ou dados, como 3d6).');
      op('dano.aplicar', { token: token.id, ...(/d/i.test(valor) ? { expressao: valor } : { valor: Number(valor) }), local: $('#cartao [data-dm="local"]').value, metade: $('#cartao [data-dm="metade"]').checked, semArmadura: $('#cartao [data-dm="sem"]').checked }).catch(() => {});
    }
    if (tipo === 'apagar' && confirm(`Tirar ${token.nome} da cena?`)) op('token.apagar', { token: token.id }).catch(() => {});
    if (tipo === 'configurar') abrirConfigToken(token.id);
    if (tipo === 'lanterna') {
      const acesa = Boolean(token.luz && (token.luz.claro || token.luz.penumbra));
      op('token.editar', { token: token.id, luz: acesa ? { claro: 0, penumbra: 0 } : { claro: 6, penumbra: 12 } }).catch(() => {});
    }
  }
  $('#cartao').addEventListener('click', cliqueNoToken);
  $('#hud').addEventListener('click', cliqueNoToken);
  // O HP no HUD: o número troca; "−5" e "+5" somam (como as barras do Token HUD do Foundry).
  $('#hud').addEventListener('change', event => {
    const token = S.selecionado && S.tokens.get(S.selecionado);
    if (!event.target.matches('[data-hud-hp]') || !token || !token.hp) return;
    const texto = event.target.value.trim().replace(/[−–]/g, '-');
    const numero = Number(texto);
    event.target.blur();
    if (!texto || !Number.isFinite(numero)) { renderHud(); return; }
    const atual = /^[+-]/.test(texto) ? token.hp.atual + numero : numero;
    op('token.editar', { token: token.id, hp: { atual: Math.round(atual), max: token.hp.max } }).catch(() => renderHud());
  });
  // Duplo clique no token escolhido abre o cartão dele (como a ficha no Foundry).
  canvas.addEventListener('dblclick', event => {
    const caixa = canvas.getBoundingClientRect();
    const token = tokenEm(telaParaMundo(event.clientX - caixa.left, event.clientY - caixa.top));
    if (token && token.id === S.selecionado) (ganchos.abrirFicha || abrirCartaoNaBarra)(token);
  });
  // O "Mais" fica aberto quando o cartão é refeito (o toggle não sobe: pega na captura).
  $('#cartao').addEventListener('toggle', event => { if (event.target.matches('.cartao-mais')) S.cartaoMaisAberto = event.target.open; }, true);
  $('#cartao').addEventListener('change', event => {
    const token = S.selecionado && S.tokens.get(S.selecionado);
    if (!token) return;
    // O perigo escolhido mostra a intensidade dele (e a altura, na queda).
    if (event.target.matches('[data-pg="tipo"]')) for (const linha of document.querySelectorAll('#cartao [data-pg-de]')) linha.hidden = linha.dataset.pgDe !== event.target.value;
    if (event.target.matches('[data-hp-atual]') && token.hp) op('token.editar', { token: token.id, hp: { atual: Number(event.target.value), max: token.hp.max } }).catch(() => {});
    const campo = event.target.dataset.at;
    if (campo && S.ataque) {
      S.ataque[campo] = event.target.value;
      if (campo === 'arma' || campo === 'alvo') { event.target.blur(); renderCartao(); }
    }
    if (event.target.dataset.atMarcar && S.ataque) S.ataque[event.target.dataset.atMarcar] = event.target.checked;
    if (event.target.dataset.municaoDe) {
      S.municaoEscolhida.set(`${token.id}:${event.target.dataset.municaoDe}`, event.target.value);
      event.target.blur();
      renderCartao();
    }
  });

  // ---------------- Barra lateral ----------------
  // Como a do Foundry 14: a faixa de ícones fica sempre; o conteúdo abre por cima do mapa (o mapa não encolhe nem pula)
  // e recolhe pelo ícone da aba aberta, pela seta ou pela tecla B. Cada navegador lembra. No celular a barra é a folha de
  // baixo (o botão Painel), e recolher não vale.
  const celular = () => window.matchMedia('(max-width: 820px)').matches;
  // A aba aberta está à vista? (no PC, a barra aberta; no celular, a folha de baixo levantada)
  const barraVisivel = () => (celular() ? $('#painel').classList.contains('aberto') : S.barraAberta);
  function barraAberta(aberta, { lembrar = true } = {}) {
    S.barraAberta = aberta;
    document.body.classList.toggle('barra-recolhida', !aberta);
    // Recolhida, o conteúdo sai do Tab e do leitor de tela.
    $('#painel-conteudo').inert = !aberta && !celular();
    const seta = $('#barra-recolher');
    seta.setAttribute('aria-expanded', String(aberta));
    seta.title = aberta ? 'Recolher a barra (B)' : 'Abrir a barra (B)';
    seta.querySelector('.sr').textContent = aberta ? 'Recolher a barra' : 'Abrir a barra';
    posicionarChat();
    limparSelos();
    posicionarPainelTatico();
    cortarPresenca(); // a barra muda a largura do rodapé
    if (S.combate) cortarVez();
    redesenhar(); // o HUD do token volta para dentro da área livre
    if (lembrar) store.set('barra', aberta ? 'aberta' : 'recolhida');
  }
  window.matchMedia('(max-width: 820px)').addEventListener('change', () => barraAberta(S.barraAberta, { lembrar: false }));
  const nomeDaAba = nome => (nome === 'fichas' ? (gm() ? 'Fichas' : 'Personagem') : { rolagens: 'Chat', combate: 'Combate', token: 'Token', audio: 'Áudio', cena: 'Cena', net: 'NET', diario: 'Diário' }[nome] || '');
  const abaVisivel = nome => barraVisivel() && $(`.abas [data-aba="${nome}"]`).classList.contains('ativa');
  // A bolinha da aba some quando a aba fica à vista.
  function limparSelos() {
    if (abaVisivel('combate')) $('#combate-selo').hidden = true;
    if (abaVisivel('rolagens')) { $('#chat-selo').hidden = true; $('#chat-selo').classList.remove('agora'); }
  }
  // expandir: abrir a aba também abre a barra recolhida (o clique da pessoa); o que a página faz sozinha não abre.
  function abrirAba(nome, { expandir = true } = {}) {
    for (const botao of $$('.abas [data-aba]')) {
      const ativa = botao.dataset.aba === nome;
      botao.classList.toggle('ativa', ativa);
      botao.setAttribute('aria-selected', String(ativa));
    }
    for (const aba of $$('.aba')) aba.classList.toggle('ativa', aba.dataset.aba === nome);
    $('#painel-titulo').textContent = nomeDaAba(nome);
    store.set('aba', nome);
    avisarModulos('aba', nome);
    if (expandir && !S.barraAberta) barraAberta(true);
    limparSelos();
  }
  for (const botao of $$('.abas [data-aba]')) {
    botao.addEventListener('click', () => {
      // O ícone da aba aberta recolhe a barra (como no Foundry); os outros abrem a aba deles.
      if (!celular() && S.barraAberta && botao.classList.contains('ativa')) barraAberta(false);
      else abrirAba(botao.dataset.aba);
    });
  }
  $('#barra-recolher').addEventListener('click', () => barraAberta(!S.barraAberta));
  // O som e o volume da jogadora (a aba Áudio dela saiu da faixa): pelo ≡ e pelo ♪ do rodapé quando algo toca.
  $('#menu-som').addEventListener('click', () => { menuAberto(false); abrirAba('audio'); abrirPainel(true); });
  function abrirPainel(aberto) {
    $('#painel').classList.toggle('aberto', aberto);
    $('#painel-abrir').setAttribute('aria-expanded', String(aberto));
    if (!aberto) folhaCheia(false);
    limparSelos();
    redesenhar(); // o HUD do token sobe para cima da folha
  }
  $('#painel-abrir').addEventListener('click', () => abrirPainel(!$('#painel').classList.contains('aberto')));
  // No celular, a folha tem duas alturas: metade (o mapa em cima) e a tela cheia. Tocar na alça troca; arrastar a alça
  // para cima enche, e para baixo baixa (da metade, fecha).
  function folhaCheia(cheia) {
    $('#painel').classList.toggle('cheia', cheia);
    $('#painel-alca').setAttribute('aria-expanded', String(cheia));
  }
  {
    const alca = $('#painel-alca');
    let inicio = null;
    let arrastou = false;
    alca.addEventListener('pointerdown', event => { inicio = event.clientY; arrastou = false; alca.setPointerCapture(event.pointerId); });
    alca.addEventListener('pointermove', event => { if (inicio !== null && Math.abs(event.clientY - inicio) > 12) arrastou = true; });
    alca.addEventListener('pointerup', event => {
      if (inicio === null) return;
      const desceu = event.clientY - inicio;
      inicio = null;
      if (!arrastou) return;
      if (desceu < -30) folhaCheia(true);
      else if (desceu > 30) { if ($('#painel').classList.contains('cheia')) folhaCheia(false); else abrirPainel(false); }
    });
    alca.addEventListener('click', () => { if (!arrastou) folhaCheia(!$('#painel').classList.contains('cheia')); });
  }

  // ---------------- Chat ----------------
  // A bandeja de rolagem (o teste de perícia, os dados e a lesão crítica) abre pelo dado da caixa do chat.
  function bandejaAberta(aberta) {
    $('#rolar').hidden = !aberta;
    $('#bandeja-abrir').setAttribute('aria-expanded', String(aberta));
  }
  $('#bandeja-abrir').addEventListener('click', () => bandejaAberta($('#rolar').hidden));
  // Com a barra recolhida (no PC), o chat fica no canto do mapa, como as notificações do chat do Foundry 14: a caixa vai
  // para lá, e as mensagens novas aparecem por cima dela e somem sozinhas (o mouse em cima segura; o ataque esperando a
  // defesa fica até resolver). No celular, a barra é a folha de baixo: o chat fica nela.
  const chatFlutua = () => !celular() && !S.barraAberta;
  // ≡ › Tela › Chat no canto desligado: com a barra recolhida, só as mensagens novas aparecem no canto (a caixa de escrever
  // fica na aba Chat). O ataque esperando a defesa continua lá.
  const chatNoCanto = () => store.get('tela:chat') !== '0';
  // Fixar o chat (a onda 3 da rodada 2): o canto mostra o registro com rolagem e as mensagens não somem.
  const chatFixo = () => store.get('tela:chatFixo') === '1';
  function encherChatFixo() {
    const lista = $('#chat-novas');
    lista.innerHTML = S.registro.slice(-40).map(htmlEntrada).join('');
    lista.scrollTop = lista.scrollHeight;
  }
  function fixarChat(fixo) {
    store.set('tela:chatFixo', fixo ? '1' : '0');
    aplicarChatFixo();
  }
  function aplicarChatFixo() {
    const fixo = chatFixo();
    document.body.classList.toggle('chat-fixo', fixo);
    const botao = $('#chat-fixar');
    botao.setAttribute('aria-pressed', String(fixo));
    botao.textContent = fixo ? 'Soltar o chat' : 'Fixar o chat';
    if (fixo && chatFlutua()) encherChatFixo(); else if (!fixo) $('#chat-novas').innerHTML = '';
  }
  $('#chat-fixar').addEventListener('click', () => fixarChat(!chatFixo()));
  function posicionarChat() {
    const flutua = chatFlutua();
    const caixa = $('#chat-caixa');
    const destino = flutua && chatNoCanto() ? $('#chat-flutuante') : $('.aba[data-aba="rolagens"]');
    if (caixa.parentElement !== destino) destino.append(caixa);
    $('#chat-flutuante').hidden = !flutua;
    if (!flutua) $('#chat-novas').innerHTML = '';
    else if (chatFixo() && !$('#chat-novas').children.length) encherChatFixo();
  }
  const DURA_NO_CHAT = 9000;
  function mostrarNoChat(entrada) {
    const lista = $('#chat-novas');
    const seletor = `li[data-id="${CSS.escape(entrada.id)}"]`;
    const antes = lista.querySelector(seletor);
    const noFim = lista.scrollTop + lista.clientHeight >= lista.scrollHeight - 8;
    if (antes) antes.outerHTML = htmlEntrada(entrada); else lista.insertAdjacentHTML('beforeend', htmlEntrada(entrada));
    lista.querySelector(seletor).dataset.ate = entrada.pendente || chatFixo() ? '' : String(Date.now() + DURA_NO_CHAT);
    while (lista.children.length > (chatFixo() ? 60 : 4)) lista.firstElementChild.remove();
    if (chatFixo() && noFim) lista.scrollTop = lista.scrollHeight;
  }
  setInterval(() => {
    const lista = $('#chat-novas');
    if (!lista.children.length || chatFixo() || $('#chat-flutuante').matches(':hover')) return;
    for (const li of [...lista.children]) {
      if (!li.dataset.ate || Number(li.dataset.ate) > Date.now() || li.classList.contains('saindo')) continue;
      li.classList.add('saindo');
      setTimeout(() => li.remove(), 500);
    }
  }, 1000);
  // Uma entrada nova no registro: no canto do mapa (a barra recolhida) ou a bolinha na aba (o chat fora de vista).
  function avisarDoChat(entrada) {
    if (chatFlutua()) mostrarNoChat(entrada);
    else if (!abaVisivel('rolagens') && !entrada.autor.meu) {
      // O mestre sussurrando para você deixa a bolinha amarela (é com você); o resto, osso.
      const selo = $('#chat-selo');
      if (selo.hidden) selo.classList.remove('agora');
      if (entrada.tipo === 'chat' && entrada.para && entrada.autor.papel === 'mestre') selo.classList.add('agora');
      selo.hidden = false;
    }
  }
  // Os avisos (as rolagens, os erros) sobem para não cobrir o chat do canto.
  new ResizeObserver(() => {
    const caixa = $('#chat-flutuante');
    document.body.style.setProperty('--avisos-baixo', caixa.hidden ? '16px' : `${Math.round(caixa.getBoundingClientRect().height) + 24}px`);
  }).observe($('#chat-flutuante'));

  // O menu (≡ na pastilha): voltar para a wiki, a campanha, a conta e os atalhos. Fecha ao clicar fora ou com Esc.
  function menuAberto(aberto) {
    if (aberto) renderTela();
    $('#menu').hidden = !aberto;
    $('#menu-abrir').setAttribute('aria-expanded', String(aberto));
  }
  $('#menu-abrir').addEventListener('click', () => menuAberto($('#menu').hidden));
  // ≡ › Tela: as chaves com palavras e o Restaurar (o mesa-macros-tela.js soma duas escolhas: os atalhos e o esmaecer). Lembradas por pessoa e aparelho (não por campanha). A vez, a
  // defesa, o ≡ e a âncora não entram: nunca se escondem.
  const barraDoPapel = () => celular() || gm();
  function aplicarTela() {
    document.body.classList.toggle('sem-presenca', store.get('tela:presenca') === '0');
    posicionarChat();
    cortarPresenca();
  }
  function renderTela() {
    const chave = nome => $(`#tela-chaves [data-tela="${nome}"]`);
    const semPainel = celular() || !(S.painel && S.painel.mostra);
    chave('barra').checked = S.barraAberta;
    chave('painel').checked = !semPainel && !painelRecolhido();
    chave('painel').disabled = semPainel;
    chave('painel').closest('label').title = !semPainel ? '' : celular() ? 'No celular, o painel abre pela folha de baixo.' : 'Sem personagem para mostrar no painel.';
    chave('presenca').checked = store.get('tela:presenca') !== '0';
    chave('chat').checked = chatNoCanto();
  }
  $('#tela-chaves').addEventListener('change', event => {
    const nome = event.target.dataset.tela;
    const ligado = event.target.checked;
    if (nome === 'barra') barraAberta(ligado);
    if (nome === 'painel') painelAberto(ligado);
    if (nome === 'presenca' || nome === 'chat') { store.set(`tela:${nome}`, ligado ? '1' : '0'); aplicarTela(); }
    renderTela();
  });
  $('#tela-padrao').addEventListener('click', () => {
    for (const chave of ['barra', 'painel:recolhido', 'painel:linha', 'tela:presenca', 'tela:chat', 'tela:chatFixo']) store.tirar(chave);
    barraAberta(barraDoPapel(), { lembrar: false });
    renderPainelTatico();
    renderHud();
    aplicarTela();
    aplicarChatFixo();
    renderTela();
  });
  document.addEventListener('pointerdown', event => { if (!$('#menu').hidden && !event.target.closest('#menu, #menu-abrir')) menuAberto(false); });

  function renderTudo() {
    for (const chave of Object.keys(assinaturas)) delete assinaturas[chave];
    renderTopo();
    renderDicas();
    renderPresenca();
    renderRolarQuem();
    renderCombate();
    renderVez();
    renderFichas();
    renderCenaPainel();
    renderNetPainel();
    renderAudio();
    renderSom();
    renderCartao();
    escolherFerramenta(S.ferramenta === 'nevoa' && !gm() ? 'mover' : S.ferramenta);
    if (!gm() && $('.abas [data-aba="cena"]').classList.contains('ativa')) abrirAba('rolagens', { expandir: false });
  }
  // Um token que só andou não muda as listas: elas só são refeitas quando muda o que mostram (refazer a lista a cada
  // passo fecharia o seletor aberto e perderia a rolagem do painel).
  const assinaturas = {};
  function mudou(chave, valor) {
    if (assinaturas[chave] === valor) return false;
    assinaturas[chave] = valor;
    return true;
  }
  function renderDepoisDeToken(id) {
    if (id === S.selecionado) renderCartao();
    else if (id === S.painel.mostra || (!S.painel.mostra && !gm())) renderPainelTatico();
    const tokens = [...S.tokens.values()];
    if (mudou('quem', JSON.stringify(fontesDeRolagem()))) renderRolarQuem();
    if (runsDaCena().some(run => run.corredores.some(corredor => corredor.token === id))) renderNetruns();
    else if (mudou('neuroport', htmlDoNeuroport())) renderNetruns();
    if (mudou('fichas', JSON.stringify(gm() ? [S.cena && S.cena.id, tokens.map(token => (token.personagem ? `${token.personagem}:${token.hp ? token.hp.atual : ''}` : token.npc || '')).filter(Boolean).sort()] : tokens.filter(token => token.meu).map(token => [token.personagem, token.hp])))) renderFichas();
    redesenhar();
  }
  function renderTopo() {
    const info = S.campanhaInfo || {};
    const chip = $('#campanha-nome');
    chip.textContent = info.nome || '';
    chip.style.color = info.cor || '';
    // Quem joga em duas campanhas ou mais: o nome da campanha na pastilha ("MORANA › Beco") e, no menu, as mesas de
    // cada uma, para abrir aqui ou noutra aba (cada aba fica com a sua).
    const varias = S.campanhas.length > 1;
    chip.hidden = varias;
    $('#mesas-titulo').textContent = varias ? 'Mesas' : 'Campanha';
    const pastilha = $('#pastilha-campanha');
    pastilha.hidden = !varias || !info.nome;
    pastilha.textContent = info.nome || '';
    const lista = $('#mesas');
    lista.hidden = !varias;
    if (varias) {
      lista.innerHTML = S.campanhas.map(item => {
        const endereco = `/mesa?campanha=${encodeURIComponent(item.id)}`;
        const acoes = item.id === S.campanha ? '<small class="mesa-aqui">aqui</small>'
          : `<a class="botao vazado pequeno" href="${esc(endereco)}">Abrir aqui</a><a class="mesa-outra-aba" href="${esc(endereco)}" target="_blank" rel="noopener" title="Abrir noutra aba" aria-label="Abrir ${esc(item.nome)} noutra aba">↗</a>`;
        return `<li class="mesa-linha${item.id === S.campanha ? ' atual' : ''}" data-campanha="${esc(item.id)}"><span class="mesa-nome">${esc(item.nome)}</span>${acoes}</li>`;
      }).join('');
    }
    const ver = $('#cena-ver');
    ver.hidden = !gm() || !S.cenas.length;
    if (gm()) {
      ver.innerHTML = S.cenas.map(cena => `<option value="${esc(cena.id)}"${S.cena && cena.id === S.cena.id ? ' selected' : ''}>${cena.ativa ? '▶ ' : ''}${esc(cena.nome)}</option>`).join('');
    }
    // O andar: o mestre escolhe qualquer um; o jogador, os andares em que tem token.
    const seletor = $('#andar-ver');
    const meusAndares = new Set(meusTokensTodos().map(token => AN.andarDe(S.cena, token)));
    const andares = S.cena && AN.varios(S.cena) ? S.cena.andares.filter(andar => gm() || meusAndares.has(andar.id)) : [];
    seletor.hidden = andares.length < 2;
    seletor.innerHTML = andares.map(andar => `<option value="${esc(andar.id)}"${andar.id === S.andar ? ' selected' : ''}>${esc(andar.nome)}</option>`).join('');
    $('#cena-ativar').hidden = !gm() || !S.cena || S.cena.id === S.cenaAtiva;
    $('#cena-nome').textContent = !gm() && S.cena ? S.cena.nome : gm() && S.cena && S.cena.id !== S.cenaAtiva ? 'Só você vê' : '';
    tituloDaPagina();
    // A aba Fichas é "Personagem" para o jogador.
    $('.abas [data-aba="fichas"]').title = nomeDaAba('fichas');
    const ativa = $('.abas [data-aba].ativa');
    if (ativa) $('#painel-titulo').textContent = nomeDaAba(ativa.dataset.aba);
    const conta = $('#conta');
    if (config.teste) {
      conta.hidden = false;
      conta.textContent = gm() ? 'Testar como jogador' : 'Sair';
      conta.title = gm() ? 'Só no teste: entrar com o código de um jogador de teste' : `Sair (${S.eu ? S.eu.nome : ''})`;
    } else {
      conta.hidden = gm();
      conta.textContent = 'Sair';
    }
  }
  // O nome da campanha na pastilha abre o menu, com a lista das mesas.
  $('#pastilha-campanha').addEventListener('click', () => $('#menu-abrir').click());
  $('#cena-ver').addEventListener('change', event => op('cena.ver', { cena: event.target.value === S.cenaAtiva ? null : event.target.value }).catch(() => {}));
  $('#andar-ver').addEventListener('change', event => { escolherAndar(event.target.value); event.target.blur(); });
  // Levar todos para outra cena tira os jogadores da que estão vendo: pergunta antes (um clique errado trocava a mesa de
  // todo mundo no meio da cena).
  function levarTodosPara(id) {
    const item = S.cenas.find(cena => cena.id === id);
    if (!item) return;
    const atual = S.cenas.find(cena => cena.id === S.cenaAtiva);
    const combate = S.combate && S.combate.cena === S.cenaAtiva ? ' O combate dela fica parado.' : '';
    if (!confirm(`Levar todos os jogadores para "${item.nome}"?${atual ? ` Eles saem de "${atual.nome}".` : ''}${combate}`)) return;
    op('cena.ativar', { cena: item.id }).then(() => op('cena.ver', { cena: null })).catch(() => {});
  }
  $('#cena-ativar').addEventListener('click', () => { if (S.cena) levarTodosPara(S.cena.id); });
  $('#conta').addEventListener('click', async () => {
    if (gm() && config.teste) return mostrarEntrar();
    await fetch('/api/sair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
    location.reload();
  });
  function renderPresenca() {
    const nomes = S.presenca.map(pessoa => pessoa.nome).join(', ');
    $('#presenca').innerHTML = S.presenca.map(pessoa => `<span style="--cor:${esc(pessoa.cor)}" title="${pessoa.papel === 'mestre' ? 'Mestre' : 'Jogador'}">${esc(pessoa.nome)}</span>`).join('')
      + `<button class="presenca-n" type="button" aria-expanded="${$('#rodape').classList.contains('presenca-lista')}" title="${esc(nomes)}">${S.presenca.length} na mesa</button>`;
    renderChatPara();
    cortarPresenca();
    // Quem entra alarga o rodapé: o painel na base confere de novo se precisa subir acima dele.
    posicionarPainelTatico();
  }
  // A ordem de corte, quando falta lugar no rodapé: 1) quem está na mesa vira o chip "N na mesa" (o clique abre a lista).
  // A barra do combate e os pips de Sorte do painel são os próximos (a onda 3). Nunca recolhem: a vez, Próximo e Fim do
  // turno, a defesa, o ≡ e a âncora.
  function cortarPresenca() {
    const rodape = $('#rodape');
    rodape.classList.remove('presenca-junta');
    rodape.classList.toggle('presenca-junta', S.presenca.length > 1 && rodape.getBoundingClientRect().height > 40);
  }
  $('#presenca').addEventListener('click', event => {
    const chip = event.target.closest('.presenca-n');
    if (!chip) return;
    const aberta = $('#rodape').classList.toggle('presenca-lista');
    chip.setAttribute('aria-expanded', String(aberta));
    posicionarPainelTatico();
  });
  // Para quem: todos, só o mestre, ou um sussurro a um jogador que está na mesa.
  function renderChatPara() {
    const select = $('#chat-para');
    const atual = select.value;
    const jogadores = S.presenca.filter(pessoa => pessoa.papel === 'jogador' && pessoa.conta && (!S.eu || pessoa.conta !== S.eu.conta));
    select.innerHTML = `<option value="todos">Todos</option><option value="mestre">${gm() ? 'Só eu (nota)' : 'Só o mestre'}</option>${jogadores.map(pessoa => `<option value="${esc(pessoa.conta)}">Sussurro: ${esc(pessoa.nome)}</option>`).join('')}`;
    if ([...select.options].some(option => option.value === atual)) select.value = atual;
  }
  $('#chat').addEventListener('submit', event => {
    event.preventDefault();
    const campo = $('#chat-texto');
    const texto = campo.value.trim();
    if (!texto) return;
    const para = $('#chat-para').value;
    // /r 2d6 rola os dados; fora de "Todos", a rolagem fica só com o mestre.
    const rolagem = texto.match(/^\/r(?:oll)?\s+(.+)$/i);
    const pedido = rolagem
      ? op('rolar', { modo: 'dados', expressao: rolagem[1], ...origemDaRolagem(), secreta: para !== 'todos' })
      : op('chat', { texto, para });
    pedido.then(() => { campo.value = ''; }).catch(() => {});
  });

  // ---------------- Rolagens ----------------
  function fontesDeRolagem() {
    const fontes = [];
    const tokens = [...S.tokens.values()].filter(token => gm() || token.meu);
    if (gm()) fontes.push({ valor: '', rotulo: 'Mestre (sem ficha)' });
    for (const token of tokens) fontes.push({ valor: `token:${token.id}`, rotulo: `${token.nome}${gm() ? ` (${token.tipo === 'pj' ? 'PJ' : token.tipo === 'npc' ? 'NPC' : 'token'})` : ''}` });
    const comToken = new Set(tokens.map(token => token.personagem).filter(Boolean));
    for (const ficha of gm() ? S.personagens : S.meus) if (!comToken.has(ficha.id)) fontes.push({ valor: `personagem:${ficha.id}`, rotulo: `${ficha.nome}${gm() ? ' (fora da cena)' : ''}` });
    if (!gm() && !fontes.length) fontes.push({ valor: '', rotulo: 'Sem personagem: só o dado' });
    return fontes;
  }
  function renderRolarQuem() {
    const select = $('#rolar-quem');
    const atual = select.value;
    const fontes = fontesDeRolagem();
    select.innerHTML = fontes.map(fonte => `<option value="${esc(fonte.valor)}">${esc(fonte.rotulo)}</option>`).join('');
    if (fontes.some(fonte => fonte.valor === atual)) select.value = atual;
    renderPericias();
  }
  function fonteEscolhida() {
    const [tipo, id] = ($('#rolar-quem').value || '').split(':');
    if (tipo === 'token') {
      const token = S.tokens.get(id);
      if (!token) return null;
      return { token, ficha: cartaoDe(token), pericias: token.tipo === 'npc' ? (token.pericias || []).map(item => ({ ...item, npc: true })) : (cartaoDe(token) || {}).pericias || [] };
    }
    if (tipo === 'personagem') {
      const ficha = [...S.personagens, ...S.meus].find(item => item.id === id);
      return ficha ? { ficha, pericias: ficha.pericias || [] } : null;
    }
    return null;
  }
  function renderPericias() {
    const fonte = fonteEscolhida();
    const select = $('#rolar-pericia');
    const atual = select.value;
    const pericias = fonte ? fonte.pericias : [];
    select.innerHTML = `<option value="">${pericias.length ? '— só STAT ou dado —' : 'Sem perícias'}</option>${pericias.map(item => `<option value="${esc(item.nome)}">${esc(item.pt)} · ${item.base}</option>`).join('')}`;
    if (pericias.some(item => item.nome === atual)) select.value = atual;
    select.disabled = !pericias.length;
    const stats = $('#rolar-stat');
    if (!stats.options.length) stats.innerHTML = `<option value="">—</option>${STATS.map(stat => `<option>${stat}</option>`).join('')}`;
    stats.disabled = !fonte || Boolean(select.value);
    // A Sorte (RED p. 99): só quem rola pelo token do personagem, e até o que ele tem.
    const origem = origemDaRolagem();
    const token = origem.token && S.tokens.get(origem.token);
    const sorte = token && token.personagem && token.sorte ? token.sorte.atual : 0;
    const campo = $('#rolar-sorte');
    $('#rolar-sorte-campo').hidden = !sorte;
    campo.max = String(sorte);
    if (!sorte || Number(campo.value) > sorte) campo.value = '0';
  }
  $('#rolar-quem').addEventListener('change', renderPericias);
  $('#rolar-pericia').addEventListener('change', renderPericias);
  function origemDaRolagem() {
    const [tipo, id] = ($('#rolar-quem').value || '').split(':');
    return tipo === 'token' ? { token: id } : tipo === 'personagem' ? { personagem: id } : {};
  }
  const secreta = () => $('#rolar-secreta').checked;
  $('#rolar').addEventListener('submit', event => {
    event.preventDefault();
    const sorte = $('#rolar-sorte-campo').hidden ? 0 : Number($('#rolar-sorte').value) || 0;
    op('rolar', { modo: 'teste', ...origemDaRolagem(), pericia: $('#rolar-pericia').value || undefined, stat: $('#rolar-stat').disabled ? undefined : $('#rolar-stat').value || undefined, mod: Number($('#rolar-mod').value) || 0, sorte, secreta: secreta() })
      .then(() => { $('#rolar-sorte').value = '0'; }).catch(() => {});
  });
  for (const botao of $$('[data-dados]')) botao.addEventListener('click', () => op('rolar', { modo: 'dados', expressao: botao.dataset.dados, ...origemDaRolagem(), secreta: secreta() }).catch(() => {}));
  const rolarLivre = () => { const expressao = $('#dados-livre').value.trim(); if (expressao) op('rolar', { modo: 'dados', expressao, ...origemDaRolagem(), secreta: secreta() }).catch(() => {}); };
  $('#dados-livre-rolar').addEventListener('click', rolarLivre);
  $('#dados-livre').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); rolarLivre(); } });
  for (const botao of $$('[data-lesao]')) botao.addEventListener('click', () => op('rolar', { modo: 'lesao', local: botao.dataset.lesao, ...origemDaRolagem(), secreta: secreta() }).catch(() => {}));
  $('#registro-limpar').addEventListener('click', () => { if (confirm('Apagar o registro de rolagens desta mesa?')) op('registro.limpar').catch(() => {}); });

  // "REF 8 + Armas de uma Mão 6 − Gravemente Ferido 2 + d10 10 + d10 4"
  function contaDoTeste(r) {
    const termos = (r.partes || []).map((parte, i) => `${i ? `${parte.valor < 0 ? '−' : '+'} ` : parte.valor < 0 ? '−' : ''}${esc(parte.rotulo)} ${Math.abs(parte.valor)}`);
    termos.push(`${termos.length ? '+ ' : ''}<span class="${r.dado === 10 ? 'dado10' : r.dado === 1 ? 'dado1' : ''}">d10 ${r.dado}</span>`);
    if (r.extra) termos.push(`${r.extra > 0 ? '+' : '−'} <span class="${r.extra > 0 ? 'dado10' : 'dado1'}">d10 ${Math.abs(r.extra)}</span>`);
    return termos.join(' ');
  }
  const tagsDoCritico = r => [r.critico === 'sucesso' ? '<span class="tag sucesso">Sucesso crítico</span>' : '', r.critico === 'falha' ? '<span class="tag falha">Falha crítica</span>' : ''].filter(Boolean);
  // Os perigos do ambiente (mesa-regras.js PERIGOS e PERIGOS_QUE_FICAM): o que o cartão mostra e o formulário do mestre.
  // A cobertura (mesa-regras.js COBERTURAS): o material e o HP de cada espessura.
  const COBERTURAS = [['concreto', 'Concreto', 25, 10], ['aco', 'Aço', 50, 25], ['pedra', 'Pedra', 40, 20], ['vidro', 'Vidro blindado', 30, 15], ['madeira', 'Madeira', 20, 5], ['gesso', 'Gesso, espuma, plástico', 15, 0]];
  const htmlDaCobertura = () => `<div class="cartao-cobertura campo-linha">
      <label class="campo cresce">Material <select data-cb="material">${COBERTURAS.map(([id, nome, grossa, fina]) => `<option value="${id}">${esc(nome)} (${grossa}/${fina || '—'} HP)</option>`).join('')}</select></label>
      <label class="campo">Espessura <select data-cb="espessura"><option value="grossa">Grossa</option><option value="fina">Fina</option></select></label>
      <button class="botao pequeno principal" type="button" data-cartao="cobrir">Proteger-se</button></div>`;
  const PERIGOS_QUE_FICAM = {
    eletrocucao: { nome: 'Eletrocutado', botao: 'Afastou-se', texto: '6d6 (a armadura absorve) no fim de cada turno dele, até se afastar da fonte.' },
    semAr: { nome: 'Sem ar', botao: 'Respirou', texto: 'O BODY direto no HP no começo de cada turno dele, até respirar.' },
    radiacao: { nome: 'Radiação', botao: 'Saiu da zona', texto: 'Direto no HP no fim de cada turno dele, enquanto estiver na zona (não se apaga).' }
  };
  const PERIGOS = [
    { id: 'fogo', nome: 'Fogo', intensidades: [['brando', 'Brando (2)'], ['intenso', 'Intenso (4)'], ['mortal', 'Mortal (6)']] },
    { id: 'afogamento', nome: 'Afogamento e asfixia', intensidades: [['folego', 'Segura o fôlego (BODY minutos)'], ['semAr', 'Sem ar (BODY por turno)']] },
    { id: 'eletrocucao', nome: 'Eletrocução (6d6)' },
    { id: 'queda', nome: 'Queda (2d6 a cada 10 m)' },
    { id: 'veneno', nome: 'Veneno', intensidades: [['brando', 'DV11 · 1d6'], ['intenso', 'DV13 · 2d6'], ['mortal', 'DV15 · 3d6']] },
    { id: 'droga', nome: 'Droga como arma', intensidades: [['brando', 'DV11'], ['intenso', 'DV13'], ['mortal', 'DV15']] },
    { id: 'radiacao', nome: 'Radiação', intensidades: [['alta', 'Alta (2 por turno)'], ['extrema', 'Extrema (6 por turno)'], ['baixa', 'Baixa (a critério do mestre)']] }
  ];
  // O mestre escolhe o perigo; a intensidade que aparece é a do perigo escolhido (o CSS mostra uma só).
  const htmlDoPerigo = () => `<details class="dano-mestre perigo-mestre"><summary>Perigo do ambiente</summary><div class="campo-linha">
      <label class="campo cresce">Perigo <select data-pg="tipo">${PERIGOS.map(p => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select></label></div>
      ${PERIGOS.filter(p => p.intensidades).map(p => `<div class="campo-linha" data-pg-de="${p.id}"${p.id === PERIGOS[0].id ? '' : ' hidden'}><label class="campo cresce">Intensidade <select data-pg="intensidade-${p.id}">${p.intensidades.map(([id, nome]) => `<option value="${id}">${esc(nome)}</option>`).join('')}</select></label></div>`).join('')}
      <div class="campo-linha" data-pg-de="queda" hidden><label class="campo cresce">Altura (m) <input data-pg="metros" type="number" min="1" max="999" value="10"></label></div>
      <div class="campo-linha"><button class="botao pequeno principal" type="button" data-cartao="perigo">Aplicar o perigo</button></div></details>`;
  const EFEITOS_DA_MUNICAO = {
    fogo: { nome: 'Em chamas', texto: '2 direto no HP no fim de cada turno dele, até uma Ação para apagar.' },
    sono: { nome: 'Dormindo', texto: 'Inconsciente e caído por 1 minuto; dano ou uma Ação de outra pessoa acorda (sem levantar).' },
    flashbang: { nome: 'Flashbang', texto: 'Olho e Ouvido danificados por 1 minuto, sem dano bônus.' },
    gas: { nome: 'Gás lacrimogêneo', texto: 'Olho danificado por 1 minuto, sem dano bônus.' },
    emp: { nome: 'EMP', texto: 'O mestre escolhe até 2 cyberwares ou eletrônicos em uso, que param por 1 minuto. Um cybermembro parado fica pendurado.' }
  };
  const botaoDesfazer = entrada => (entrada.podeDesfazer ? `<div><button class="link" type="button" data-desfazer="${esc(entrada.id)}">desfazer</button></div>` : '');
  const lesoesHtml = lesoes => (lesoes || []).map(lesao => `<div class="reg-lesao"><b>${esc(lesao.nome)}</b> (${lesao.expansiva ? 'da expansiva, sem o +5' : '+5 direto'}): ${esc(lesao.efeito)}</div>`).join('');
  // As munições especiais no cartão (mesa-combate.js): a segunda chance de cada uma, o teste e o efeito de quem foi pego.
  const nomeDaSegunda = rolagem => (rolagem.partes && rolagem.partes[0] && rolagem.partes[0].rotulo) || 'Smart melhorada';
  const tagsDaMunicao = d => (d ? [d.fogo ? ' <span class="tag falha">Pegou fogo</span>' : '', d.acordou ? ' <span class="tag secreta">Acordou</span>' : ''].join('') : '');
  function textoDoEfeito(e) {
    if (e.imune) return `${esc(e.municao)}: ${esc(e.imune)} Não pega.`;
    const teste = e.teste ? `${esc(e.municao)}: ${e.teste.total} contra DV ${e.teste.dv} → ${e.teste.passou ? '<span class="tag sucesso">Resistiu</span>' : '<span class="tag falha">Falhou</span>'}` : esc(e.municao);
    const direto = e.direto ? ` <b>−${e.direto.total} HP</b> direto${e.direto.hp && e.direto.hp.antes !== null && e.direto.hp.antes !== undefined ? ` (${e.direto.hp.antes} → ${e.direto.hp.depois})` : ''}` : '';
    const dele = e.efeito && EFEITOS_DA_MUNICAO[e.efeito.id];
    const efeito = dele ? ` <span class="tag lesao">${esc(dele.nome)}</span> ${esc(dele.texto)}${e.efeito.ate ? ` Até a rodada ${e.efeito.ate}.` : ' O mestre encerra.'}` : '';
    return `${teste}${direto}${efeito}${e.acordou ? ' <span class="tag secreta">Acordou</span>' : ''}`;
  }
  // O dano de um alvo: "13 − SP 7 (cabeça ×2) → −17 HP (35 → 18) · SP cabeça 7 → 6". Sem o HP de NPC para os jogadores.
  function contaDoDano(d, multiplicador) {
    if (!d) return '';
    const hp = d.hp && d.hp.antes !== null && d.hp.antes !== undefined ? ` (${d.hp.antes} → ${d.hp.depois})` : '';
    const sp = d.ablacao ? ` · SP ${d.local === 'cabeca' ? 'cabeça' : 'corpo'} ${d.sp.antes} → ${d.sp.depois}` : '';
    return `${d.total}${multiplicador ? ` (2d6 × ${multiplicador})` : ''} − SP ${d.spEfetivo}${d.local === 'cabeca' ? ' (cabeça ×2)' : ''} → <b>−${d.perda} HP</b>${hp}${sp}`;
  }
  // O perigo do ambiente (a operação perigo): o dano (a eletrocução, a queda), o teste (a queda, o veneno, a droga), o HP
  // direto do veneno e o texto.
  function htmlDoPerigoNoChat(entrada) {
    const p = entrada.perigo;
    const linhas = [];
    if (entrada.dano) linhas.push(`<div class="reg-alvo">${contaDoDano(entrada.dano)}</div>`);
    if (p.teste) linhas.push(`<div class="reg-conta">${esc(p.teste.pericia || 'Teste')}: ${contaDoTeste(p.teste)} = <b>${p.teste.total}</b> contra DV${p.teste.dv} <span class="tag ${p.teste.passou ? 'sucesso' : 'falha'}">${p.teste.passou ? 'Passou' : 'Falhou'}</span></div>`);
    if (p.direto) linhas.push(`<div class="reg-conta">Direto no HP: [${(p.direto.dados || []).join(', ')}] = <b>${p.direto.total}</b></div>`);
    const hp = !entrada.dano && p.hp && p.hp.antes !== null && p.hp.antes !== p.hp.depois ? ` (${p.hp.antes} → ${p.hp.depois})` : '';
    return `<li class="${entrada.desfeito ? 'desfeito' : ''}" data-id="${esc(entrada.id)}" style="--cor:${esc(entrada.autor.cor)}"><div class="reg-topo"><span><b>${esc(entrada.quem)}</b> · ${esc(p.titulo)}${p.intensidade && !['folego', 'semAr'].includes(p.intensidade) ? ` (${esc(p.intensidade)})` : ''}</span><span>${esc(hora(entrada.quando))}</span></div>
      ${linhas.join('')}<div class="reg-nota">${esc(p.texto || '')}${hp}</div>${lesoesHtml(entrada.dano && entrada.dano.lesoes)}${entrada.desfeito ? '<div><span class="tag secreta">Desfeito</span></div>' : ''}${botaoDesfazer(entrada)}</li>`;
  }
  function htmlAtaque(entrada) {
    const a = entrada.ataque || {};
    const r = a.rolagem || {};
    const alvos = (a.alvos || []).map(alvo => alvo.nome).join(', ') || (a.modo === 'supressivo' ? 'todos a até 25 m' : '—');
    const linhas = [];
    if (entrada.pendente) linhas.push('<div class="reg-alvo">Esperando a defesa…</div>');
    else if (entrada.cancelado) linhas.push('<div class="reg-alvo">Cancelado: o servidor reiniciou no meio.</div>');
    else {
      for (const nota of a.notas || []) linhas.push(`<div class="reg-nota">${esc(nota)}</div>`);
      if (a.segunda) linhas.push(`<div class="reg-alvo">Segunda chance (${esc(nomeDaSegunda(a.segunda))}): <b>${a.segunda.total}</b> contra DV ${a.dv}.</div>`);
      if (a.errou) linhas.push(a.modo === 'cartucho' ? `<div class="reg-alvo">Errou o cartucho (DV ${a.dv}).</div>` : `<div class="reg-alvo">Errou${a.dv === null ? ' (fora do alcance)' : ` (DV ${a.dv})`}: o mestre decide onde caiu.</div>`);
      for (const alvo of a.alvos || []) {
        let defesa;
        if (alvo.escolha === 'esquivar') defesa = `esquivou com ${alvo.defesa ? alvo.defesa.total : '?'}`;
        else if (alvo.escolha === 'concentrar') defesa = `${alvo.defesa ? alvo.defesa.total : '?'} na Concentração`;
        else defesa = alvo.dv === null || alvo.dv === undefined ? (['tiro', 'mirado', 'ricochete', 'autofogo'].includes(a.modo) ? 'fora do alcance' : 'aguentou') : `aguentou (DV ${alvo.dv})`;
        if (alvo.segundaChance) defesa += `; segunda chance (${esc(nomeDaSegunda(alvo.segundaChance))}) ${alvo.segundaChance.total}`;
        if (alvo.redirecionado) defesa = `as balas Smart mudaram de alvo; ${defesa}`;
        // O escudo humano (M9b): o agarrado recebe no lugar de quem o segura; morto, o corpo segura o dano até quebrar.
        if (alvo.escudoDe) defesa = `escudo humano de ${esc(alvo.escudoDe)}, não esquiva; ${defesa}`;
        else if (alvo.semEsquiva && alvo.escolha !== 'esquivar' && alvo.escolha !== 'concentrar') defesa += ` · sem esquiva: ${esc(alvo.semEsquiva)}`;
        const caiu = alvo.derrubado ? ` <span class="tag lesao">Caiu${alvo.derrubado === 'veiculo' ? ' (e sai da moto ou do veículo aberto: o mestre desce)' : ''}</span>` : '';
        if (a.modo === 'supressivo') linhas.push(`<div class="reg-alvo"><b>${esc(alvo.nome)}</b>: ${defesa} → ${alvo.acertou ? '<span class="tag lesao">Suprimido</span>' : 'resistiu'}</div>`);
        else if (!alvo.acertou) linhas.push(`<div class="reg-alvo"><b>${esc(alvo.nome)}</b>: ${defesa} → errou</div>`);
        else if (alvo.atrasDoCorpo && alvo.escudo) linhas.push(`<div class="reg-alvo"><b>${esc(alvo.nome)}</b>: atrás do corpo de ${esc(alvo.atrasDoCorpo)} → o escudo segurou ${alvo.escudo.total} (HP ${alvo.escudo.antes} → ${alvo.escudo.depois})${alvo.escudo.quebrou ? '; quebrou, e o agarrão acabou (o resto do dano se perde)' : ''}</div>`);
        else if (alvo.cobertura && !alvo.cobertura.passa) linhas.push(`<div class="reg-alvo"><b>${esc(alvo.nome)}</b>: ${defesa} → acertou a cobertura (${esc(alvo.cobertura.nome)}): ${alvo.cobertura.total} (HP ${alvo.cobertura.antes} → ${alvo.cobertura.depois})${alvo.cobertura.destruida ? '; quebrou, e o resto se perde' : ''}</div>`);
        else if (alvo.efeito) linhas.push(`<div class="reg-alvo"><b>${esc(alvo.nome)}</b>: ${defesa} → pegou. ${textoDoEfeito(alvo.efeito)}</div>`);
        else if (a.municao === 'Fumaça') linhas.push(`<div class="reg-alvo"><b>${esc(alvo.nome)}</b>: na fumaça.</div>`);
        else linhas.push(`<div class="reg-alvo"><b>${esc(alvo.nome)}</b>: ${defesa} → ${alvo.cobertura ? `a explosão destruiu a cobertura (${esc(alvo.cobertura.nome)}, HP ${alvo.cobertura.antes} → 0) e pegou inteira. ` : 'pegou. '}${contaDoDano(alvo.dano, alvo.multiplicador)}${tagsDaMunicao(alvo.dano)}${caiu}</div>${lesoesHtml(alvo.dano && alvo.dano.lesoes)}`);
      }
    }
    const tags = r.partes ? tagsDoCritico(r) : [];
    if (entrada.desfeito) tags.push('<span class="tag secreta">Desfeito</span>');
    return `<li class="ataque${entrada.desfeito ? ' desfeito' : ''}" data-id="${esc(entrada.id)}" style="--cor:${esc(entrada.autor.cor)}">
      <div class="reg-topo"><span><b>${esc(a.atacante)}</b> → ${esc(alvos)}</span><span>${esc(hora(entrada.quando))}</span></div>
      <div class="reg-corpo"><span class="reg-rotulo">${esc(a.descricao || 'Ataque')} · ${esc(a.arma || '')}</span>${r.total !== undefined ? `<span class="reg-total">${r.total}</span>` : ''}</div>
      ${r.partes ? `<div class="reg-conta">${contaDoTeste(r)}</div>` : ''}${tags.length ? `<div>${tags.join('')}</div>` : ''}${linhas.join('')}${botaoDesfazer(entrada)}</li>`;
  }

  // A luta (M9b): quem fez o quê em quem, as rolagens (o teste resistido traz as duas), o que aconteceu e o HP de quem
  // sofreu (o de NPC, só o mestre recebe).
  const TAG_DA_LUTA = { inseguro: 'falha', agarrou: 'sucesso', escapou: 'sucesso', passou: 'sucesso', estrangulou: 'lesao', derrubou: 'lesao', desmaiou: 'falha', resistiu: 'secreta', segurou: 'secreta', falhou: 'falha' };
  const NOME_DO_RESULTADO = { inseguro: 'Insegura', agarrou: 'Agarrou', escapou: 'Escapou', passou: 'Passou', estrangulou: 'Estrangulou', derrubou: 'Derrubou', desmaiou: 'Desmaiou', resistiu: 'Resistiu', segurou: 'Segurou', falhou: 'Não passou' };
  // A NET (M13) usa o mesmo cartão: o que o netrunner fez, a rolagem de Interface e o resultado.
  function htmlLuta(entrada, l = entrada.luta || {}, classe = 'luta') {
    const rolagens = (l.rolagens || []).map(item => {
      const tags = tagsDoCritico(item.rolagem);
      return `<div class="reg-corpo"><span class="reg-rotulo">${esc(item.quem)} · ${esc(item.rotulo)}</span><span class="reg-total">${item.rolagem.total}</span></div>
        <div class="reg-conta">${contaDoTeste(item.rolagem)}</div>${tags.length ? `<div>${tags.join('')}</div>` : ''}`;
    }).join('');
    const hp = l.hp ? ` <small>(HP ${l.hp.antes} → ${l.hp.depois})</small>` : '';
    const tags = [NOME_DO_RESULTADO[l.resultado] ? `<span class="tag ${TAG_DA_LUTA[l.resultado]}">${NOME_DO_RESULTADO[l.resultado]}</span>` : '', entrada.desfeito ? '<span class="tag secreta">Desfeito</span>' : ''].filter(Boolean);
    return `<li class="${classe}${entrada.desfeito ? ' desfeito' : ''}" data-id="${esc(entrada.id)}" style="--cor:${esc(entrada.autor.cor)}">
      <div class="reg-topo"><span><b>${esc(l.quem)}</b>${l.alvo ? ` → ${esc(l.alvo)}` : ''} · ${esc(l.titulo || 'Luta')}</span><span>${esc(hora(entrada.quando))}</span></div>
      ${rolagens}<div class="reg-alvo">${esc(l.frase || '')}${hp}</div>${(l.notas || []).map(nota => `<div class="reg-nota">${esc(nota)}</div>`).join('')}
      ${tags.length ? `<div>${tags.join('')}</div>` : ''}${botaoDesfazer(entrada)}</li>`;
  }

  function htmlEntrada(entrada) {
    if (entrada.tipo === 'sistema') return `<li class="sistema" data-id="${esc(entrada.id)}">${esc(hora(entrada.quando))} · ${esc(entrada.texto)}${entrada.hp ? ` (${entrada.hp.antes} → ${entrada.hp.depois})` : ''}</li>`;
    if (extras.cartoes[entrada.tipo]) return extras.cartoes[entrada.tipo](entrada);
    if (entrada.tipo === 'luta') return htmlLuta(entrada);
    if (entrada.tipo === 'net') return htmlLuta(entrada, entrada.net || {}, 'luta net');
    if (entrada.tipo === 'chat') {
      const para = Array.isArray(entrada.para) ? ` <small>→ ${esc(entrada.paraNome || 'Mestre')} (só vocês${entrada.paraNome === 'Mestre' ? '' : ' e o mestre'})</small>` : '';
      return `<li class="chat${entrada.para ? ' sussurro' : ''}" data-id="${esc(entrada.id)}" style="--cor:${esc(entrada.autor.cor)}"><div class="reg-topo"><span><b>${esc(entrada.autor.nome)}</b>${para}</span><span>${esc(hora(entrada.quando))}</span></div>
        <div class="reg-texto">${esc(entrada.texto).replace(/\n/g, '<br>')}</div></li>`;
    }
    if (entrada.tipo === 'ataque') return htmlAtaque(entrada);
    if (entrada.tipo === 'dano' && entrada.perigo) return htmlDoPerigoNoChat(entrada);
    if (entrada.tipo === 'tratamento' && entrada.tratamento) {
      const tr = entrada.tratamento;
      return `<li class="${entrada.desfeito ? 'desfeito' : ''}" data-id="${esc(entrada.id)}" style="--cor:${esc(entrada.autor.cor)}"><div class="reg-topo"><span><b>${esc(entrada.quem)}</b> · ${tr.modo === 'tratamento' ? 'Tratamento' : 'Correção rápida'}</span><span>${esc(hora(entrada.quando))}</span></div>
        <div class="reg-conta">${esc(tr.lesao)} · ${esc(tr.tratador)} (${esc(tr.pericia)}): ${contaDoTeste(tr.teste)} = <b>${tr.teste.total}</b> contra DV${tr.teste.dv} <span class="tag ${tr.teste.passou ? 'sucesso' : 'falha'}">${tr.teste.passou ? 'Passou' : 'Falhou'}</span></div>
        <div class="reg-nota">${esc(tr.resultado)}</div>${entrada.desfeito ? '<div><span class="tag secreta">Desfeito</span></div>' : ''}${botaoDesfazer(entrada)}</li>`;
    }
    if (entrada.tipo === 'dano') {
      return `<li class="${entrada.desfeito ? 'desfeito' : ''}" data-id="${esc(entrada.id)}" style="--cor:${esc(entrada.autor.cor)}"><div class="reg-topo"><span><b>${esc(entrada.quem)}</b> sofreu dano</span><span>${esc(hora(entrada.quando))}</span></div>
        <div class="reg-alvo">${contaDoDano(entrada.dano)}</div>${lesoesHtml(entrada.dano && entrada.dano.lesoes)}${entrada.desfeito ? '<div><span class="tag secreta">Desfeito</span></div>' : ''}${botaoDesfazer(entrada)}</li>`;
    }
    if (entrada.tipo === 'deathsave') {
      const d = entrada.deathSave || {};
      return `<li class="${entrada.desfeito ? 'desfeito' : ''}" data-id="${esc(entrada.id)}" style="--cor:${esc(entrada.autor.cor)}"><div class="reg-topo"><span><b>${esc(entrada.quem)}</b> · Death Save</span><span>${esc(hora(entrada.quando))}</span></div>
        <div class="reg-corpo"><span class="reg-rotulo">d10 ${d.dado}${d.penalidade ? ` + ${d.penalidade}` : ''} contra BODY ${d.body}</span><span class="reg-total">${d.dado + (d.penalidade || 0)}</span></div>
        <div>${d.vive ? '<span class="tag sucesso">Vive (menor que o BODY)</span>' : `<span class="tag falha">Morreu${d.dado === 10 ? ' (10 natural)' : ''}</span>`}${entrada.desfeito ? '<span class="tag secreta">Desfeito</span>' : ''}</div>${botaoDesfazer(entrada)}</li>`;
    }
    const r = entrada.rolagem || {};
    const quem = entrada.quem || entrada.autor.nome;
    const por = entrada.quem && entrada.quem !== entrada.autor.nome ? ` <small>por ${esc(entrada.autor.nome)}</small>` : '';
    const tags = [];
    let conta = '';
    let extra = '';
    if (r.tipo === 'teste') {
      conta = contaDoTeste(r);
      tags.push(...tagsDoCritico(r));
    } else if (r.tipo === 'dados') {
      conta = `[${(r.dados || []).join(', ')}]${r.bonus ? ` ${sinal(r.bonus)}` : ''}`;
      if (r.lesao) tags.push('<span class="tag lesao">Dois 6: se for dano, lesão crítica (+5 direto no HP)</span>');
    } else if (r.tipo === 'instalacao') {
      // A instalação de cyberware: o total é a Humanidade perdida.
      conta = esc(r.conta || '');
      for (const texto of r.avisos || []) tags.push(`<span class="tag falha">${esc(texto)}</span>`);
    } else if (r.tipo === 'reconhecimento') {
      // Reconhecimento: o d10 abaixo do nível de Reputação (a má fama pelo tamanho).
      conta = `d10 ${(r.dados || []).join('')} contra Reputação ${r.reputacao}`;
      tags.push(r.reconhecido ? `<span class="tag sucesso">Reconhecido${r.reputacao < 0 ? ' (pela má fama)' : ''}</span>` : '<span class="tag falha">Não reconhecido</span>');
    } else if (r.tipo === 'lesao') {
      conta = `2d6: ${(r.dados || []).join(' + ')}`;
      if (r.lesao) extra = `<div class="reg-lesao"><b>${esc(r.lesao.nome)}</b>: ${esc(r.lesao.efeito)}${r.lesao.correcao && r.lesao.correcao !== '—' ? ` Correção rápida: ${esc(r.lesao.correcao)}.` : ''} Tratamento: ${esc(r.lesao.tratamento)}.</div>`;
    }
    if (entrada.secreta) tags.unshift(`<span class="tag secreta">${entrada.autor.papel === 'mestre' ? 'Secreta' : 'Só para o mestre'}</span>`);
    return `<li class="${entrada.secreta ? 'secreta' : ''}" data-id="${esc(entrada.id)}" style="--cor:${esc(entrada.autor.cor)}"><div class="reg-topo"><span><b>${esc(quem)}</b>${por}</span><span>${esc(hora(entrada.quando))}</span></div>
      <div class="reg-corpo"><span class="reg-rotulo">${esc(r.rotulo)}</span><span class="reg-total">${r.total}</span></div><div class="reg-conta">${conta}</div>${tags.length ? `<div>${tags.join('')}</div>` : ''}${extra}</li>`;
  }
  function renderRegistro() {
    const lista = $('#registro');
    lista.innerHTML = S.registro.map(htmlEntrada).join('');
    lista.scrollTop = lista.scrollHeight;
  }
  function adicionarRegistro(entrada) {
    const lista = $('#registro');
    const noFim = lista.scrollHeight - lista.scrollTop - lista.clientHeight < 60;
    lista.insertAdjacentHTML('beforeend', htmlEntrada(entrada));
    while (lista.children.length > 200) lista.firstElementChild.remove();
    if (noFim || entrada.autor.meu) lista.scrollTop = lista.scrollHeight;
    avisarDoChat(entrada);
    comOsDados(entrada, undefined, () => avisarDaRolagem(entrada));
  }
  // Os dados 3D (mesa-dados-tela.js): o cartão fica embaçado, e o aviso espera, até eles pararem. Sem dados, na hora.
  const rolando = new Map();
  function comOsDados(entrada, antes, depois) {
    const rolam = ganchos.dados ? ganchos.dados(entrada, antes) : 0;
    const agora = performance.now();
    const fim = Math.max(rolando.get(entrada.id) || 0, agora + rolam);
    if (fim <= agora) { depois(); return; }
    rolando.set(entrada.id, fim);
    const cartoes = () => $$(`li[data-id="${CSS.escape(entrada.id)}"]`);
    for (const li of cartoes()) li.classList.add('rolando');
    setTimeout(() => {
      // Outro lance do mesmo cartão ainda rola: quem desembaça é ele.
      if (rolando.get(entrada.id) === fim) { rolando.delete(entrada.id); for (const li of cartoes()) li.classList.remove('rolando'); }
      depois();
    }, fim - agora);
  }
  function avisarDaRolagem(entrada) {
    // A sua rolagem vira aviso só com o chat fora de vista (no registro ou no chat do canto, ela já aparece).
    if (entrada.tipo === 'rolagem' && entrada.autor.meu && !chatFlutua() && !abaVisivel('rolagens')) {
      const r = entrada.rolagem;
      aviso(`${r.rotulo}: ${r.total}${r.critico === 'sucesso' ? ' · sucesso crítico' : r.critico === 'falha' ? ' · falha crítica' : ''}`, r.critico === 'falha' ? 'erro' : 'destaque');
    }
    // A luta (o cartão do token pede, o chat está fora de vista): o que aconteceu vira aviso.
    if (entrada.tipo === 'luta' && entrada.autor.meu && entrada.luta && !chatFlutua() && !abaVisivel('rolagens')) aviso(entrada.luta.frase, 'destaque');
  }
  // O cartão que mudou (o ataque resolvido, o desfeito) troca no lugar; quem não tinha (o alvo), recebe agora.
  function trocarRegistro(entrada) {
    const indice = S.registro.findIndex(item => item.id === entrada.id);
    const antes = S.registro[indice];
    if (indice >= 0) S.registro[indice] = entrada; else S.registro.push(entrada);
    const li = $(`#registro li[data-id="${CSS.escape(entrada.id)}"]`);
    if (li) { li.outerHTML = htmlEntrada(entrada); if (chatFlutua()) mostrarNoChat(entrada); comOsDados(entrada, antes, () => avisarDoAtaque(entrada)); } else { adicionarRegistro(entrada); avisarDoAtaque(entrada); }
  }
  function avisarDoAtaque(entrada) {
    // Quem atacou ou quem foi atacado fica sabendo na hora (com o chat à vista, o cartão do ataque já mostra).
    const a = entrada.ataque;
    if (entrada.tipo === 'ataque' && !entrada.pendente && !entrada.desfeito && a && !chatFlutua() && !abaVisivel('rolagens')) {
      const meus = new Set([...S.tokens.values()].filter(token => token.meu).map(token => token.id));
      const envolvido = entrada.autor.meu || (a.alvos || []).some(alvo => meus.has(alvo.token));
      if (envolvido) {
        const partes = (a.alvos || []).map(alvo => (a.modo === 'supressivo' ? `${alvo.nome}: ${alvo.acertou ? 'Suprimido' : 'resistiu'}` : alvo.acertou ? `${alvo.nome}: −${alvo.dano ? alvo.dano.perda : 0} HP` : `${alvo.nome}: ${alvo.escolha === 'esquivar' ? 'esquivou' : 'errou'}`));
        aviso(`${a.descricao}: ${partes.join(' · ') || (a.errou ? 'errou' : '')}`, 'destaque');
      }
    }
  }
  for (const lista of [$('#registro'), $('#chat-novas')]) {
    lista.addEventListener('click', event => {
      const botao = event.target.closest('[data-desfazer]');
      if (botao && confirm('Desfazer? O HP, o SP, as lesões e a munição voltam como estavam.')) op('ataque.desfazer', { entrada: botao.dataset.desfazer }).catch(() => {});
    });
  }

  // Chamar a atenção de quem está noutra aba ou com o celular no bolso: o título da aba ganha o aviso (até voltar para a
  // mesa) e o celular vibra. null tira o aviso.
  function tituloDaPagina() {
    // A campanha no título separa duas abas da mesa ("Morana · Beco atrás do clube · Mesa").
    const campanha = (S.campanhaInfo && S.campanhaInfo.nome) || '';
    document.title = `${S.alerta ? `▶ ${S.alerta} · ` : ''}${campanha ? `${campanha} · ` : ''}${S.cena ? `${S.cena.nome} · ` : ''}Mesa`;
  }
  function chamarAtencao(texto) {
    S.alerta = texto && document.hidden ? texto : null;
    tituloDaPagina();
    if (texto && navigator.vibrate) { try { navigator.vibrate([180, 90, 180]); } catch { /* sem vibração */ } }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.alerta) { S.alerta = null; tituloDaPagina(); } });

  // ---------------- Defesa ----------------
  // A pergunta "Ataque!": para o jogador, a do personagem dele; para o mestre, a dos NPCs (a dos jogadores fica no
  // quadro da aba Chat, para responder por eles se demorarem).
  const doJogador = defesa => { const token = S.tokens.get(defesa.alvo); return Boolean(token && token.dono); };
  const numeroBr = valor => String(Math.round(valor * 10) / 10).replace('.', ',');
  function renderDefesas() {
    const fundo = $('#defesa');
    const caixa = $('#defesa-caixa');
    const fila = S.defesas.filter(defesa => !gm() || !doJogador(defesa));
    const atual = fila[0];
    clearInterval(S.relogioDefesa);
    renderDefesasDoMestre();
    if (!atual) { fundo.hidden = true; S.defesaAvisada = null; if (S.alerta === 'Ataque!') chamarAtencao(null); return; }
    const token = S.tokens.get(atual.alvo);
    const descricao = {
      esquivar: `Esquivar <small>DEX + Evasão + 1d10 · média ${numeroBr(atual.esquivaMedia)}</small>`,
      aguentar: `Aguentar <small>${atual.dv === null || atual.dv === undefined ? 'leva o golpe (ou a área já pegou)' : `o ataque precisa passar da DV ${atual.dv}`}</small>`,
      concentrar: 'Concentração <small>WILL + Concentração + 1d10 contra o ataque</small>'
    };
    caixa.innerHTML = `<h2>Ataque!</h2>
      <p><b>${esc(atual.atacante)}</b> · ${esc(atual.modo)} em <b>${esc(atual.alvoNome)}</b> com ${esc(atual.arma)} (${numeroBr(atual.metros)} m).</p>
      ${atual.total !== undefined ? `<p class="nota">Total do ataque: <b>${atual.total}</b> (só o mestre vê).</p>` : '<p class="nota">Você decide sem ver o total do ataque. Empate é seu.</p>'}
      <div class="opcoes-defesa">${atual.opcoes.map(escolha => `<button class="botao${escolha === atual.opcoes[0] ? '' : ' vazado'}" type="button" data-defesa="${escolha}">${descricao[escolha]}</button>`).join('')}</div>
      <div class="campo-linha">${token && token.sorte && token.sorte.atual ? `<label class="campo mod">Sorte <input id="defesa-sorte" type="number" min="0" max="${token.sorte.atual}" value="0"></label>` : ''}
        <label class="campo mod">Mod <input id="defesa-mod" type="number" min="-30" max="30" value="0"></label><span class="relogio" id="defesa-relogio"></span></div>
      ${fila.length > 1 ? `<p class="nota">Mais ${fila.length - 1} esperando.</p>` : ''}`;
    fundo.hidden = false;
    // A pergunta nova chama a atenção (o celular vibra, o título da aba muda) e já fica com o foco no botão padrão.
    const chave = `${atual.ataque}|${atual.alvo}`;
    if (S.defesaAvisada !== chave) {
      S.defesaAvisada = chave;
      chamarAtencao('Ataque!');
      const primeiro = caixa.querySelector('[data-defesa]');
      if (primeiro) primeiro.focus({ preventScroll: true });
    }
    const relogio = () => {
      const resta = Math.max(0, Math.round((Date.parse(atual.prazo) - Date.now()) / 1000));
      const campo = $('#defesa-relogio');
      if (campo) campo.textContent = `Sem resposta em ${resta} s: ${atual.opcoes.includes('aguentar') ? 'aguenta' : 'rola sozinho'}.`;
    };
    relogio();
    S.relogioDefesa = setInterval(relogio, 500);
  }
  function renderDefesasDoMestre() {
    const caixa = $('#defesas-mestre');
    const lista = gm() ? S.defesas.filter(doJogador) : [];
    caixa.hidden = !lista.length;
    if (S.combate) renderVez(); // o número de defesas na barra do combate
    caixa.innerHTML = lista.map(defesa => `<div class="defesa-mestre"><span><b>${esc(defesa.alvoNome)}</b> decide a defesa (${esc(defesa.atacante)}, ${esc(defesa.arma)}, total ${defesa.total})</span>
      ${defesa.opcoes.map(escolha => `<button class="botao vazado pequeno" type="button" data-defesa-por="${esc(defesa.ataque)}|${esc(defesa.alvo)}|${escolha}">${{ esquivar: 'Esquivar', aguentar: 'Aguentar', concentrar: 'Concentrar' }[escolha]} por ele</button>`).join('')}</div>`).join('');
  }
  function responderDefesa(defesa, escolha, extra = {}) {
    op('ataque.defender', { ataque: defesa.ataque, alvo: defesa.alvo, escolha, ...extra }).then(() => {
      S.defesas = S.defesas.filter(item => item !== defesa);
      renderDefesas();
    }).catch(() => {});
  }
  $('#defesa-caixa').addEventListener('click', event => {
    const botao = event.target.closest('[data-defesa]');
    if (!botao) return;
    const fila = S.defesas.filter(defesa => !gm() || !doJogador(defesa));
    if (!fila[0]) return;
    responderDefesa(fila[0], botao.dataset.defesa, { sorte: Number(($('#defesa-sorte') || {}).value) || 0, mod: Number(($('#defesa-mod') || {}).value) || 0 });
  });
  $('#defesas-mestre').addEventListener('click', event => {
    const botao = event.target.closest('[data-defesa-por]');
    if (!botao) return;
    const [ataque, alvo, escolha] = botao.dataset.defesaPor.split('|');
    const defesa = S.defesas.find(item => item.ataque === ataque && item.alvo === alvo);
    if (defesa) responderDefesa(defesa, escolha);
  });

  // ---------------- Combate ----------------
  // A aba Combate (o Combat Tracker do Foundry): sem combate, só o Começar combate; com combate, a rodada, a ordem (o
  // retrato, o nome, as condições e a iniciativa; o olho e a caveira do mestre aparecem com o mouse) e, no pé, ◀, Próximo ▶
  // e o parar. O resto de cada linha fica no botão direito (no toque, segurar o dedo).
  const ICONE_COMBATE = {
    anterior: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    parar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="1"/></svg>'
  };
  function renderCombate() {
    const caixa = $('#combate');
    const c = S.combate;
    // A aba Combate da jogadora só aparece com um combate (fora dele, a aba só diria "Sem combate agora").
    document.body.classList.toggle('com-combate', Boolean(c));
    if (!c) {
      caixa.innerHTML = gm()
        ? `<div class="combate-vazio"><span class="combate-icone">${ICONE.espadas}</span><p>Nenhum combate agora.</p>
           <button class="botao principal" type="button" data-combate="iniciar"${S.cena ? '' : ' disabled'}>Começar combate</button>
           <label class="marcar"><input type="checkbox" id="combate-escondidos"> Com os tokens escondidos</label>
           <p class="nota">A iniciativa (REF + 1d10, RED p. 168) sai para cada token da cena; os empates rolam de novo.</p></div>`
        : `<div class="combate-vazio"><span class="combate-icone">${ICONE.espadas}</span><p>Sem combate agora. Quando o mestre começar, a ordem aparece aqui.</p></div>`;
      return;
    }
    const outraCena = gm() && S.cena && c.cena !== S.cena.id;
    const linhas = c.ordem.map(item => {
      const foto = item.imagem ? `style="--cor:${esc(item.cor)};background-image:url('${esc(item.imagem)}')"` : `style="--cor:${esc(item.cor)}"`;
      const controles = gm() ? `<span class="ordem-ctl"><button type="button" data-combate="olho" aria-pressed="${Boolean(item.escondido)}" title="${item.escondido ? 'Mostrar aos jogadores' : 'Esconder dos jogadores'}" aria-label="${item.escondido ? 'Mostrar' : 'Esconder'} ${esc(item.nome)}">${item.escondido ? ICONE.olhoFechado : ICONE.olho}</button>
        <button type="button" data-combate="morto" aria-pressed="${Boolean(item.morto)}" title="${item.morto ? 'Não está morto' : 'Marcar morto'}" aria-label="${item.morto ? 'Desmarcar morto' : 'Marcar morto'}: ${esc(item.nome)}">${ICONE.caveira}</button></span>` : '';
      return `<li class="${item.token === c.vez ? 'na-vez' : ''}${item.escondido ? ' oculto' : ''}${item.morto ? ' morto' : ''}" style="--cor:${esc(item.cor)}" data-token="${esc(item.token)}">
        <span class="avatar" ${foto}>${item.imagem ? '' : esc(initials(item.nome))}</span><span class="nome">${esc(item.nome)}${item.meu ? ' <small>(você)</small>' : ''}${item.morto ? ' <span class="tag falha">Morto</span>' : item.mortal ? ' <span class="tag falha" title="Mortalmente Ferido">Mortal</span>' : ''}</span>${ganchos.combate ? ganchos.combate(item) : ''}
        ${controles}${gm() ? `<input type="number" value="${item.iniciativa}" data-iniciativa aria-label="Iniciativa de ${esc(item.nome)}" title="A iniciativa: mude o número para corrigir">` : `<span class="ini">${item.iniciativa}</span>`}</li>`;
    }).join('');
    caixa.innerHTML = `<div class="combate-topo"><h3>Combate</h3><span class="rodada">Rodada ${c.rodada}</span></div>
      ${outraCena ? '<p class="nota">O combate é de outra cena.</p>' : ''}
      <ol class="ordem">${linhas}</ol>
      ${gm() ? `<div class="combate-rodape"><button class="combate-bt" type="button" data-combate="anterior" title="Volta a vez" aria-label="Voltar a vez">${ICONE_COMBATE.anterior}</button>
        <button class="botao principal" type="button" data-combate="proximo" title="Passa a vez (.)">Próximo ▶</button>
        <button class="combate-bt perigo" type="button" data-combate="encerrar" title="Encerrar o combate" aria-label="Encerrar o combate">${ICONE_COMBATE.parar}</button></div>` : ''}`;
  }
  const combatente = id => (S.combate ? S.combate.ordem.find(item => item.token === id) : null);
  const esconderNoCombate = item => op('token.editar', { token: item.token, escondido: !item.escondido }).catch(() => {});
  const mortoNoCombate = item => op('token.estado', { token: item.token, morto: !item.morto }).catch(() => {});
  function irAoCombatente(id) {
    const token = S.tokens.get(id);
    if (!token) return;
    selecionar(id);
    centrarEm({ x: token.x, y: token.y });
  }
  $('#combate').addEventListener('click', event => {
    const botao = event.target.closest('[data-combate]');
    if (!botao) {
      const linha = event.target.closest('[data-token]');
      if (linha && !event.target.matches('input')) irAoCombatente(linha.dataset.token);
      return;
    }
    const acao = botao.dataset.combate;
    const item = botao.closest('[data-token]') && combatente(botao.closest('[data-token]').dataset.token);
    if (acao === 'iniciar') op('combate.iniciar', { cena: S.cena && S.cena.id, escondidos: $('#combate-escondidos') && $('#combate-escondidos').checked }).catch(() => {});
    if (acao === 'proximo') passarVez();
    if (acao === 'anterior') op('combate.anterior').catch(() => {});
    if (acao === 'encerrar' && confirm('Encerrar o combate?')) op('combate.encerrar').catch(() => {});
    if (acao === 'olho' && item) esconderNoCombate(item);
    if (acao === 'morto' && item) mortoNoCombate(item);
  });
  // O botão direito na linha (o menu do combatente do Foundry): ir até o token, esconder, morto e tirar do combate.
  menuNasLinhas($('#combate'), '.ordem [data-token]', (li, onde) => {
    const item = combatente(li.dataset.token);
    const mostrar = window.Mesa.mostrarMenu;
    if (!item || !gm() || !mostrar) return;
    const linhas = [];
    if (S.tokens.has(item.token)) linhas.push({ nome: 'Ir até o token', fazer: () => irAoCombatente(item.token) });
    linhas.push({ nome: item.escondido ? 'Mostrar aos jogadores' : 'Esconder dos jogadores', fazer: () => esconderNoCombate(item) },
      { nome: item.morto ? 'Não está morto' : 'Marcar morto', fazer: () => mortoNoCombate(item) },
      null, { nome: 'Tirar do combate', perigo: true, fazer: () => op('combate.remover', { token: item.token }).catch(() => {}) });
    mostrar(item.nome, linhas, onde);
  });
  $('#combate').addEventListener('change', event => {
    if (event.target.matches('[data-iniciativa]')) op('combate.iniciativa', { token: event.target.closest('[data-token]').dataset.token, valor: Number(event.target.value) }).catch(() => {});
  });
  function renderVez() {
    const faixa = $('#vez');
    const c = S.combate;
    const atual = c && c.vez && S.cena && c.cena === S.cena.id && c.ordem.find(item => item.token === c.vez);
    if (!atual) { faixa.hidden = true; S.vezAnterior = null; document.body.classList.remove('minha-vez'); return; }
    faixa.hidden = false;
    faixa.className = `vez${atual.meu ? ' minha' : ''}${c.deathSave ? ' perigo' : ''}`;
    // Na sua vez, o Painel Tático aparece mesmo na tela limpa (sem ele, dava para passar a vez, mas não para atacar).
    document.body.classList.toggle('minha-vez', Boolean(atual.meu));
    // Mortalmente Ferido no começo da vez: o Death Save (quem controla o token, ou o mestre).
    const precisaDeathSave = c.deathSave === atual.token && (atual.meu || gm());
    // Passar a vez daqui também (a tecla .): o mestre passa a de qualquer um; o jogador encerra a dele (no celular, o Painel
    // Tático não aparece, e este era o único jeito).
    const passar = gm() ? '<button class="botao pequeno" type="button" data-vez="passar" title="Passa a vez (.)">Próximo ▶</button>'
      : atual.meu ? '<button class="botao pequeno" type="button" data-vez="passar" title="Encerra a sua vez (.)">Fim do turno</button>' : '';
    // A barra do combate (a onda 3 da rodada 2), na linha da pastilha: a rodada, os retratos na ordem (a vez marcada), de
    // quem é a vez, as defesas que o mestre espera e o Anterior/Próximo. Sem lugar, vira o chip "R2 · Vez de X" (o R2 abre a
    // ordem embaixo).
    const retratos = c.ordem.map(item => {
      const imagem = item.imagem && /^[^'"()\\\s]+$/.test(item.imagem) ? `;--img:url('${esc(item.imagem)}')` : '';
      return `<li class="vez-pessoa${item.token === c.vez ? ' atual' : ''}${item.meu ? ' meu' : ''}${item.morto ? ' morto' : ''}" style="--cor:${esc(item.cor || '#d8d2b8')}${imagem}" title="${esc(item.nome)} · iniciativa ${esc(String(item.iniciativa ?? '—'))}"><span>${imagem ? '' : esc(initials(item.nome))}</span></li>`;
    }).join('');
    const esperando = gm() ? S.defesas.filter(doJogador).length : 0;
    const defesas = esperando ? `<button class="vez-defesas" type="button" data-vez="defesas" title="Abre o chat, onde ficam as defesas">${esperando} ${esperando === 1 ? 'defesa' : 'defesas'}</button>` : '';
    const anterior = gm() ? '<button class="vez-anterior" type="button" data-vez="anterior" title="Volta a vez" aria-label="Voltar a vez">◀</button>' : '';
    faixa.innerHTML = `<button class="vez-rodada" type="button" data-vez="lista" aria-expanded="${Boolean(S.vezLista)}" title="Rodada ${c.rodada}: a ordem do combate">R${c.rodada}</button><ol class="vez-ordem" aria-label="A ordem do combate">${retratos}</ol><span class="vez-texto">${esc(atual.meu ? `Sua vez: ${atual.nome}` : `Vez de ${atual.nome}`)}${c.deathSave === atual.token ? ' · Death Save!' : ''}</span>${precisaDeathSave ? ' <button class="botao pequeno perigo" type="button" data-deathsave>Rolar o Death Save</button>' : ''}${defesas}${anterior}${passar}`;
    faixa.classList.toggle('vez-lista', Boolean(S.vezLista));
    cortarVez();
    const chave = `${c.rodada}:${c.vez}`;
    // O mestre que passou a vez fica com o token da vez escolhido e no meio da tela.
    if (S.irParaAVez && S.vezAnterior !== chave && gm()) {
      S.irParaAVez = false;
      const token = S.tokens.get(c.vez);
      if (token) { selecionar(token.id); centrarEm({ x: token.x, y: token.y }); }
    }
    if (S.vezAnterior !== chave) {
      if (atual.meu && S.vezAnterior !== null) {
        aviso(c.deathSave === atual.token ? `${atual.nome}: Death Save antes de agir!` : `Sua vez, ${atual.nome}!`, 'destaque');
        chamarAtencao('Sua vez');
      } else if (S.alerta === 'Sua vez') chamarAtencao(null);
      if (!$('.abas [data-aba="combate"]').classList.contains('ativa') || !barraVisivel()) {
        $('#combate-selo').classList.toggle('agora', Boolean(atual.meu));
        $('#combate-selo').hidden = false;
      }
      S.vezAnterior = chave;
    }
  }

  // A ordem de corte, 2º passo: a barra do combate que não cabe (ou encosta na pastilha) vira o chip.
  function cortarVez() {
    const faixa = $('#vez');
    if (faixa.hidden) return;
    faixa.classList.remove('junta');
    const pastilha = $('#pastilha').getBoundingClientRect();
    const caixa = faixa.getBoundingClientRect();
    const ordem = faixa.querySelector('.vez-ordem');
    const encosta = caixa.top < pastilha.bottom && caixa.left < pastilha.right + 8;
    faixa.classList.toggle('junta', Boolean(ordem && ordem.scrollWidth > ordem.clientWidth + 1) || faixa.scrollWidth > faixa.clientWidth + 1 || encosta);
  }
  $('#vez').addEventListener('click', event => {
    if (event.target.closest('[data-deathsave]') && S.combate && S.combate.deathSave) op('deathsave', { token: S.combate.deathSave }).catch(() => {});
    if (event.target.closest('[data-vez="passar"]')) passarVez();
    if (event.target.closest('[data-vez="anterior"]')) op('combate.anterior').catch(() => {});
    if (event.target.closest('[data-vez="defesas"]')) { abrirAba('rolagens'); if (celular()) abrirPainel(true); }
    if (event.target.closest('[data-vez="lista"]')) { S.vezLista = !S.vezLista; renderVez(); }
  });
  // Passar a vez (o botão da faixa, o Próximo da aba Combate e a tecla .): o mestre passa para o próximo; o jogador só
  // encerra a vez dele (o servidor confere e recusa a vez que já passou).
  function passarVez() {
    const c = S.combate;
    // O mestre passa a vez mesmo olhando outra cena (a aba Combate sempre passou); o jogador, só na cena do combate.
    if (!c || !c.vez || (!gm() && (!S.cena || c.cena !== S.cena.id))) { aviso('Sem combate agora.'); return; }
    if (gm()) { S.irParaAVez = true; op('combate.proximo').catch(() => { S.irParaAVez = false; }); return; }
    const atual = c.ordem.find(item => item.token === c.vez);
    if (!atual || !atual.meu) { aviso('Não é a sua vez.'); return; }
    op('combate.proximo', { vez: c.vez }).catch(() => {});
  }
  teclas.set('.', () => { if (!S.cena || !S.combate) return false; passarVez(); return true; });

  // ---------------- Fichas (mestre) e Personagem (jogador) ----------------
  function centroDaVista() {
    return encaixar(meioLivre());
  }
  // ---------------- Ficha de jogo ----------------
  // O que muda na mesa e volta para a ficha da wiki: a Humanidade (e o EMP), o dinheiro, os Pontos de Melhoria, a
  // reputação e o inventário com o uso de cada item. O jogador troca o uso do que é dele; o mestre também muda os
  // números (com o motivo, que vai para o extrato) e a quantidade dos itens.
  const NOME_DO_USO = { equipado: 'Equipado', carregando: 'Carregando', guardado: 'Guardado' };
  const GRUPOS_DO_INVENTARIO = [['arma', 'Armas'], ['armadura', 'Armaduras'], ['item', 'Equipamento'], ['deck', 'Cyberdeck'], ['roupa', 'Roupa'], ['municao', 'Munição']];
  const NOME_DO_CAMPO = { dinheiro: 'Dinheiro', ip: 'Pontos de Melhoria', reputacao: 'Reputação', humanidade: 'Humanidade' };
  const eb = valor => `${Math.round(Number(valor) || 0).toLocaleString('pt-BR')}eb`;
  function htmlDosNumeros(ficha) {
    const jogo = ficha.jogo || {};
    const caixas = [
      jogo.humanidade ? ['Humanidade', `${jogo.humanidade.atual}/${jogo.humanidade.max}`, `EMP ${ficha.stats.EMP ?? '—'}`] : null,
      ['Dinheiro', eb(jogo.dinheiro), ''], ['IP', String(jogo.ip ?? 0), 'Pontos de Melhoria'], ['Reputação', String(jogo.reputacao ?? 0), '']
    ].filter(Boolean);
    return `<div class="ficha-numeros">${caixas.map(([rotulo, valor, extra]) => `<div><small>${rotulo}</small><b>${esc(valor)}</b>${extra ? `<small>${esc(extra)}</small>` : ''}</div>`).join('')}</div>
      ${jogo.penalidade ? `<p class="nota alerta">Armadura pesada vestida: −${jogo.penalidade} em REF, DEX e MOVE (já nos números).</p>` : ''}`;
  }
  function htmlDoAjuste(ficha) {
    const jogo = ficha.jogo || {};
    const campos = Object.entries(NOME_DO_CAMPO).filter(([campo]) => campo !== 'humanidade' || jogo.humanidade);
    return `<form class="ajuste" data-ajuste="${esc(ficha.id)}"><div class="campo-linha">
        <label class="campo cresce">Mudar <select name="campo">${campos.map(([campo, nome]) => `<option value="${campo}">${nome}</option>`).join('')}</select></label>
        <label class="campo mod">+ ou − <input name="delta" type="number" step="1" placeholder="0" required></label></div>
      <div class="campo-linha"><label class="campo cresce">Motivo <input name="motivo" type="text" maxlength="200" placeholder="Pagamento do fixer, terapia…"></label>
        <button class="botao pequeno principal" type="submit">Aplicar</button></div></form>`;
  }
  function htmlDoInventario(ficha) {
    const mestre = gm();
    const itens = (ficha.jogo && ficha.jogo.itens) || [];
    const topo = extras.topoDoInventario ? extras.topoDoInventario(ficha) : '';
    if (!itens.length) return `${topo}<p class="nota">Nenhum item na ficha.</p>`;
    const linha = item => {
      const detalhe = item.tipo === 'arma' && item.pente ? `pente ${item.pente.atual}/${item.pente.max}${item.municao ? ` · ${item.municao}` : ''}`
        : item.tipo === 'armadura' && item.sp ? [item.sp.cabeca ? `SP ${item.sp.cabeca} na cabeça` : '', item.sp.corpo ? `SP ${item.sp.corpo} no corpo` : ''].filter(Boolean).join(' · ') : '';
      // A quantidade que muda no jogo (a munição gasta, a granada, o kit): o mestre acerta; o resto só mostra.
      const qtd = mestre && ['municao', 'item'].includes(item.tipo) ? `<input class="qtd" type="number" min="0" max="99999" value="${item.qtd}" data-qtd="${esc(item.id)}" data-ficha="${esc(ficha.id)}" aria-label="Quantidade: ${esc(item.nome)}">`
        : item.tipo === 'municao' || item.qtd !== 1 ? `<span class="qtd">×${item.qtd}</span>` : '';
      const uso = item.tipo === 'municao' ? '' : `<select data-uso="${esc(item.id)}" data-ficha="${esc(ficha.id)}" aria-label="Uso: ${esc(item.nome)}">${Object.entries(NOME_DO_USO).map(([valor, nome]) => `<option value="${valor}"${item.uso === valor ? ' selected' : ''}>${nome}</option>`).join('')}</select>`;
      const extra = extras.itemDoInventario ? extras.itemDoInventario(ficha, item) : { botao: '', depois: '' };
      return `<li class="uso-${esc(item.uso || 'municao')}"><span class="info">${botaoDoItem(ficha, item)}${detalhe ? `<small>${esc(detalhe)}</small>` : ''}</span>${qtd}${uso}${extra.botao}</li>${extra.depois}`;
    };
    return `${topo}${GRUPOS_DO_INVENTARIO.map(([tipo, titulo]) => {
      const lista = itens.filter(item => item.tipo === tipo);
      return lista.length ? `<div class="grupo-npc">${titulo}</div><ul class="inventario">${lista.map(linha).join('')}</ul>` : '';
    }).join('')}<p class="nota">A armadura vestida dá o SP. Guardado fica fora da mesa (em casa, no carro): a arma guardada não aparece no ataque.</p>`;
  }
  // O cyberware que a loja entregou na mesa da wiki: o mestre escolhe onde instalar (do mínimo da peça ao hospital), se
  // cobra o lugar e como perde a Humanidade; o jogador vê o que espera e o que já está instalado.
  const NOME_DA_PERDA = { rolar: 'Rolar', fixa: 'Fixa', nenhuma: 'Nenhuma' };
  function htmlDoCyber(ficha) {
    const pecas = (ficha.jogo && ficha.jogo.cyber) || [];
    if (!pecas.length) return '';
    const mestre = gm();
    const linha = peca => {
      if (peca.instalado) return `<li class="uso-equipado"><span class="info"><b>${esc(peca.nome)}</b><small>instalado${peca.lugar ? ` · ${esc((peca.lugares.find(lugar => lugar.id === peca.lugar) || {}).onde || '')}` : ''} · Humanidade −${peca.perda}</small></span></li>`;
      const perda = peca.rolagem === '0' ? 'não perde Humanidade' : `perde ${peca.rolagem} de Humanidade (fixa ${peca.hl})`;
      if (!mestre) return `<li><span class="info"><b>${esc(peca.nome)}</b><small>esperando o mestre instalar · ${esc(perda)}</small></span></li>`;
      return `<li class="instalar-linha"><form class="instalar" data-instalar="${esc(peca.id)}" data-ficha="${esc(ficha.id)}" data-nome="${esc(peca.nome)}" data-rolagem="${esc(peca.rolagem)}">
          <span class="info"><b>${esc(peca.nome)}</b><small>${esc(perda)}${peca.borg ? ' · borgware: máxima −4' : peca.hl > 0 ? ' · máxima −2' : ''}</small></span>
          ${peca.lugares.length ? `<label class="campo">Onde <select name="lugar">${peca.lugares.map(lugar => `<option value="${esc(lugar.id)}" data-onde="${esc(lugar.onde)}" data-custo="${lugar.custo}">${esc(lugar.nome[0].toUpperCase() + lugar.nome.slice(1))} · DV${lugar.dv} · ${eb(lugar.custo)}</option>`).join('')}</select></label>` : '<p class="nota">Sem cirurgia: encaixa no soquete de chipware.</p>'}
          <div class="campo-linha"><label class="campo">Perda <select name="perda">${Object.entries(NOME_DA_PERDA).map(([valor, nome]) => `<option value="${valor}">${nome}${valor === 'rolar' ? ` ${esc(peca.rolagem)}` : valor === 'fixa' ? ` ${peca.hl}` : ''}</option>`).join('')}</select></label>
            ${peca.lugares.length ? '<label class="marcar" title="Cobrar do personagem o preço do lugar"><input name="cobrar" type="checkbox" checked> Cobrar</label>' : ''}<button class="botao pequeno principal" type="submit">Instalar</button></div></form></li>`;
    };
    return `<div class="grupo-npc">Cyberware da loja</div><ul class="inventario">${pecas.map(linha).join('')}</ul>
      ${mestre && pecas.some(peca => !peca.instalado) ? '<p class="nota">Sem cobrar: quando o Medtech do grupo instala (ele rola Cirurgia contra a DV) ou já foi pago.</p>' : ''}`;
  }
  function htmlDoExtrato(ficha) {
    const extrato = (ficha.jogo && ficha.jogo.extrato) || [];
    if (!extrato.length) return '';
    const valor = (campo, numero) => (campo === 'dinheiro' ? eb(numero) : String(numero));
    const hora = quando => { const data = new Date(quando); return Number.isNaN(data.getTime()) ? '' : data.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
    return `<details class="extrato"><summary>Últimas mudanças do mestre</summary><ul>${extrato.slice().reverse().map(linha => `<li><b>${esc(NOME_DO_CAMPO[linha.campo] || linha.campo)}</b> ${esc(valor(linha.campo, linha.antes))} → ${esc(valor(linha.campo, linha.depois))}${linha.motivo ? ` · ${esc(linha.motivo)}` : ''} <small>${esc(hora(linha.quando))}</small></li>`).join('')}</ul></details>`;
  }

  // ---------------- As janelas (mesa-janelas.js) ----------------
  // A ficha, a ficha do NPC e o item abrem numa janela por cima do mapa, como no Foundry: mais lugar para ler e procurar
  // do que a barra. O que cada janela mostra (a aba, a busca) fica aqui, pela chave dela.
  const JANELAS = { ficha: new Map(), item: new Map(), npc: new Map() };
  const janelas = window.MesaJanelas.gerente({
    camada: $('#janelas'), store, celular: () => celular(),
    aoFechar: chave => {
      for (const lista of Object.values(JANELAS)) lista.delete(chave);
      if (chave.startsWith('ficha:') && gm()) renderListaDeFichas();
    }
  });
  window.addEventListener('resize', () => janelas.reencaixar());
  // As janelas que já existiam (a nota, os itens, o inventário, o NPC, o retrato, o estilo, a arquitetura) também se
  // arrastam pelo título; o título delas é redesenhado, então o arrasto escuta na janela e começa só no título.
  for (const id of ['nota-janela', 'itens-janela', 'banca-janela', 'inventario-janela', 'npc-janela', 'retrato-janela', 'arte-janela', 'estilo-janela', 'arq-janela']) {
    const el = document.getElementById(id);
    if (el) janelas.arrastavel(el, el, () => {}, '.nota-janela-topo');
  }
  const semAcento = texto => String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const fichaPorId = id => [...S.meus, ...S.personagens].find(ficha => ficha.id === id) || null;
  const botaoDoItem = (ficha, item) => `<button class="item-ver" type="button" data-item-ver="${esc(item.id)}" data-ficha="${esc(ficha.id)}" title="Ver o item numa janela"><b>${esc(item.nome)}</b></button>`;
  const STATS_DA_FICHA = ['INT', 'REF', 'DEX', 'TECH', 'COOL', 'WILL', 'LUCK', 'MOVE', 'BODY', 'EMP'];
  const htmlDosStats = stats => `<ul class="ff-atributos">${STATS_DA_FICHA.map(stat => `<li><b>${(stats || {})[stat] ?? '—'}</b><small>${stat}</small></li>`).join('')}</ul>`;
  function rolarPericiaDaFicha(fichaId, pericia) {
    const token = [...S.tokens.values()].find(item => item.personagem === fichaId && item.meu);
    op('rolar', { modo: 'teste', ...(token ? { token: token.id } : { personagem: fichaId }), pericia, secreta: secreta() }).catch(() => {});
  }
  // A busca do topo (como a da ficha do Foundry): esconde as perícias, os itens e as linhas das tabelas que não batem,
  // sem redesenhar (para não tirar o cursor do lugar).
  function filtrarFicha(corpo, texto) {
    const filtro = semAcento(texto).trim();
    const bate = (el, chave) => !filtro || chave.includes(filtro);
    for (const linha of corpo.querySelectorAll('.pericias li[data-busca]')) linha.hidden = !bate(linha, linha.dataset.busca);
    for (const linha of corpo.querySelectorAll('.ff-aba .inventario > li, .ff-aba .janela-tabela tbody tr')) linha.hidden = !bate(linha, semAcento(linha.textContent));
  }
  // As perícias no jeito da ficha do Foundry: o nome, o STAT, o nível e a base (o clique rola).
  const htmlDasPericias = (pericias, busca, rolar) => {
    const filtro = semAcento(busca).trim();
    if (!pericias.length) return '<p class="ff-vazio">Nenhuma perícia na ficha.</p>';
    return `<div class="pericias-cabeca" aria-hidden="true"><span>Perícia</span><span>STAT</span><span>Nív.</span><span>Base</span></div>
      <ul class="pericias">${pericias.map(item => {
        const chave = semAcento(`${item.pt} ${item.nome} ${item.stat || ''}`);
        return `<li data-busca="${esc(chave)}"${filtro && !chave.includes(filtro) ? ' hidden' : ''}><button type="button"${rolar ? ` ${rolar(item)}` : ' disabled'}><span>${esc(item.pt)}</span><span>${esc(item.stat || '—')}</span><span>${item.nivel ?? '—'}</span><b>${item.base}</b></button></li>`;
      }).join('')}</ul>`;
  };
  // Os ícones das abas (linhas finas, na cor do texto), no lugar dos do Font Awesome da ficha do Foundry.
  const ICONE_DA_ABA = {
    pericias: '<path d="M3 5h2M3 10h2M3 15h2M8 5h9M8 10h9M8 15h9"/>',
    combate: '<circle cx="10" cy="10" r="6"/><path d="M10 1v5M10 14v5M1 10h5M14 10h5"/>',
    inventario: '<rect x="3" y="6" width="14" height="11"/><path d="M7 6V3h6v3M3 11h14"/>',
    cyber: '<rect x="6" y="6" width="8" height="8"/><path d="M8 2v4M12 2v4M8 14v4M12 14v4M2 8h4M2 12h4M14 8h4M14 12h4"/>',
    registro: '<path d="M5 2h8l3 3v13H5z"/><path d="M8 8h5M8 11h5M8 14h3"/>'
  };
  const icone = nome => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${ICONE_DA_ABA[nome] || ''}</svg>`;
  const retratoDaFicha = (src, nome) => `<span class="ff-retrato ff-corte${src ? ' com-foto' : ''}"${src ? ` style="background-image:url('${esc(src)}')"` : ''}>${src ? '' : esc(initials(nome))}</span>`;
  const rodapeDaFicha = tipo => `<footer class="ff-rodape"><span>Night City //</span><span>${tipo}</span></footer>`;
  const buscaDaFicha = (valor, dica) => `<label class="ff-busca" title="${dica}"><svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M13 13l5 5"/></svg><input type="search" data-ficha-busca placeholder="${dica}" value="${esc(valor || '')}" aria-label="${dica}"></label>`;
  const indicador = (valor, max, rotulo, classe = '', extra = '') => `<${extra ? 'button type="button"' : 'div'} class="ff-indicador ff-corte ${classe}"${extra}><span class="ff-valor"><b>${valor}</b>${max !== null && max !== undefined ? `<small>/${max}</small>` : ''}</span><i>${rotulo}</i></${extra ? 'button' : 'div'}>`;
  const estadoDoHp = hp => (!hp || !hp.max ? '' : hp.atual <= 0 ? 'mortal' : hp.atual < hp.max / 2 ? 'grave' : '');
  // Redesenha uma janela (a ficha, o NPC, o item) sem perder a rolagem da aba e o cursor na busca.
  function trocarCorpo(janela, html) {
    const ativo = document.activeElement;
    const aba = janela.corpo.querySelector('.ff-aba');
    const rolagem = aba ? aba.scrollTop : janela.corpo.scrollTop;
    const buscando = ativo && ativo.matches('[data-ficha-busca]') && janela.corpo.contains(ativo) ? ativo.selectionStart : null;
    janela.corpo.innerHTML = html;
    const nova = janela.corpo.querySelector('.ff-aba');
    if (nova) nova.scrollTop = rolagem; else janela.corpo.scrollTop = rolagem;
    if (buscando !== null) { const campo = janela.corpo.querySelector('[data-ficha-busca]'); if (campo) { campo.focus(); campo.setSelectionRange(buscando, buscando); } }
    const busca = janela.corpo.querySelector('[data-ficha-busca]');
    if (busca && busca.value) filtrarFicha(janela.corpo, busca.value);
  }

  // ---------------- A ficha do personagem ----------------
  // O topo (o retrato, o nome, o HP), os STATs, a Humanidade e o dinheiro, e as abas: Perícias (com a busca; o clique
  // rola), Armas e armadura, Inventário (o nome abre o item), Cyberware e Registro (o ajuste do mestre e as mudanças).
  const ABAS_DA_FICHA = [['pericias', 'Perícias'], ['combate', 'Combate'], ['inventario', 'Inventário'], ['cyber', 'Cyberware'], ['registro', 'Registro']];
  function abrirFichaJanela(id) {
    const ficha = fichaPorId(id);
    if (!ficha) { aviso('Essa ficha não está nesta mesa.'); return; }
    const chave = `ficha:${id}`;
    const { corpo, nova } = janelas.abrir({ chave, tipo: 'ficha', titulo: `Personagem: ${ficha.nome}`, largura: 820, altura: 640, classe: 'ficha-janela' });
    if (nova) {
      const aba = store.get('janela:ficha:aba');
      JANELAS.ficha.set(chave, { id, aba: ABAS_DA_FICHA.some(([nome]) => nome === aba) ? aba : 'pericias', busca: '', pendente: false });
      ouvirFicha(corpo, chave);
    }
    desenharFichaJanela(chave);
    if (!catalogoPronto) carregarCatalogo().then(() => desenharFichaJanela(chave));
    if (gm()) renderListaDeFichas();
  }
  // A ficha do personagem, no visual da ficha do sistema do Foundry 14: o topo (o retrato, ATOR:// a Role // o Rank, o
  // nome e o apelido, os indicadores), as abas e o rodapé.
  function htmlDaFichaJanela(ficha, estado) {
    const token = [...S.tokens.values()].find(item => item.personagem === ficha.id);
    const jogo = ficha.jogo || {};
    const hp = token && token.hp ? token.hp : ficha.hp;
    const dono = gm() || S.meus.some(item => item.id === ficha.id);
    const itens = jogo.itens || [];
    const nomeDaPericia = nome => ((ficha.pericias || []).find(item => item.nome === nome) || {}).pt || nome;
    const barra = (atual, max, classe = '') => `<div class="ff-barra ${classe}"><i style="width:${max ? Math.max(0, Math.min(100, Math.round((atual / max) * 100))) : 0}%"></i></div>`;
    const conteudo = {
      pericias: () => `<div class="ff-colunas"><div class="ff-coluna">
          <section class="ff-painel ciano"><p class="ff-titulo">Atributos</p>${htmlDosStats(ficha.stats)}</section>
          <section class="ff-painel vermelho"><p class="ff-titulo">Vida</p>
            ${hp ? `<p class="ff-medida">Pontos de vida <b>${hp.atual}/${hp.max}</b></p>${barra(hp.atual, hp.max)}` : ''}
            ${jogo.humanidade ? `<p class="ff-medida">Humanidade <b>${jogo.humanidade.atual}/${jogo.humanidade.max}</b></p>${barra(jogo.humanidade.atual, jogo.humanidade.max, 'ciano')}` : ''}
            ${token && token.estado ? `<p class="ff-dica">${esc(token.estado)}</p>` : ''}</section></div>
        <section class="ff-painel"><p class="ff-titulo">Perícias${dono ? '<span>o clique rola (STAT + perícia + 1d10)</span>' : ''}</p>
          ${htmlDasPericias(ficha.pericias || [], estado.busca, dono ? item => `data-pericia="${esc(item.nome)}" data-ficha="${esc(ficha.id)}"` : null)}</section></div>`,
      combate: () => {
        const armas = itens.filter(item => item.tipo === 'arma');
        const armaduras = itens.filter(item => item.tipo === 'armadura');
        const sp = jogo.sp;
        const temSp = sp && sp.corpo && (sp.corpo.max || (sp.cabeca && sp.cabeca.max));
        return `<div class="ff-colunas"><section class="ff-painel vermelho"><p class="ff-titulo">Armadura</p>
            ${temSp ? `<div class="ff-sp"><div><b>${sp.cabeca ? sp.cabeca.atual : 0}</b>Cabeça<small>de ${sp.cabeca ? sp.cabeca.max : 0}</small></div><div><b>${sp.corpo.atual}</b>Corpo<small>de ${sp.corpo.max}</small></div></div>` : ''}
            ${armaduras.length ? `<table class="janela-tabela"><thead><tr><th>Armadura</th><th>Cab.</th><th>Corpo</th></tr></thead><tbody>${armaduras.map(item => `<tr><td>${botaoDoItem(ficha, item)}<small>${esc(NOME_DO_USO[item.uso] || '')}</small></td><td>${item.sp ? item.sp.cabeca : '—'}</td><td>${item.sp ? item.sp.corpo : '—'}</td></tr>`).join('')}</tbody></table>` : '<p class="ff-vazio">Nenhuma armadura na ficha.</p>'}
            ${jogo.penalidade ? `<p class="ff-penalidade">Armadura pesada: −${jogo.penalidade} em REF, DEX e MOVE.</p>` : ''}</section>
          <section class="ff-painel"><p class="ff-titulo">Armas</p>${armas.length ? `<table class="janela-tabela ff-armas"><thead><tr><th>Arma</th><th>Dano</th><th>CDT</th><th>Pente</th></tr></thead><tbody>${armas.map(item => {
            // O dano, o CDT, a perícia e as mãos vêm do catálogo da loja (a ficha guarda o pente e a munição).
            const cat = catalogoPronto && item.catalogo ? catalogoPronto.itens.get(item.catalogo) : null;
            const arma = { ...((cat && cat.arma) || {}), ...(item.arma || {}) };
            const pente = item.pente || arma.pente;
            const extra = [NOME_DO_USO[item.uso] || '', arma.pericia ? nomeDaPericia(arma.pericia) : '', arma.maos ? `${arma.maos} ${arma.maos > 1 ? 'mãos' : 'mão'}` : '', arma.distancia === false ? 'corpo a corpo' : ''].filter(Boolean).join(' · ');
            return `<tr><td>${botaoDoItem(ficha, item)}${extra ? `<small>${esc(extra)}</small>` : ''}</td><td>${esc(arma.dano || '—')}</td><td>${arma.cdt || 1}</td><td>${pente ? `${pente.atual}/${pente.max}${item.municao ? `<small>${esc(item.municao)}</small>` : ''}` : '—'}</td></tr>`;
          }).join('')}</tbody></table>` : '<p class="ff-vazio">Nenhuma arma na ficha.</p>'}</section></div>`;
      },
      inventario: () => `<section class="ff-painel"><p class="ff-titulo">Inventário<span>o nome abre o item</span></p>${htmlDoInventario(ficha)}</section>`,
      cyber: () => `<section class="ff-painel ciano"><p class="ff-titulo">Cyberware</p>${htmlDoCyber(ficha) || '<p class="ff-vazio">Nenhum cyberware da loja nesta ficha.</p>'}</section>`,
      registro: () => `${gm() ? `<section class="ff-painel"><p class="ff-titulo">Ajuste do mestre</p>${htmlDoAjuste(ficha)}</section>` : ''}
        <section class="ff-painel"><p class="ff-titulo">Extrato</p>${htmlDoExtrato(ficha).replace('<details class="extrato">', '<details class="extrato" open>') || '<p class="ff-vazio">Nenhuma mudança do mestre ainda.</p>'}</section>`
    };
    const aba = conteudo[estado.aba] ? estado.aba : 'pericias';
    const roles = ficha.roles || [];
    const paraRegistro = dica => ` data-ficha-aba="registro" title="${dica} (o extrato fica na aba Registro)"`;
    return `<div class="ff"><header class="ff-topo">${retratoDaFicha(ficha.retrato, ficha.nome)}
        <div class="ff-identidade">
          <p class="ff-linha-id"><span>Ator://</span>${roles[0] ? `${esc(roles[0].nome)} <span>// Rank</span> ${roles[0].rank}` : '<span>sem Role</span>'}${roles[1] ? ` <span>// ${esc(roles[1].nome)} ${roles[1].rank}</span>` : ''}
            <span class="ff-onde">${token ? '· na cena' : '· fora da cena'}${ficha.fonte === 'mesa' && !jogo.mesa ? ' · ficha do Foundry' : ''}</span>
            ${buscaDaFicha(estado.busca, 'Buscar perícias e itens')}</p>
          <div class="ff-nome-linha"><h3 class="ff-nome">${esc(ficha.nome)}</h3>${ficha.apelido && ficha.apelido !== ficha.nome ? `<span class="ff-apelido">“${esc(ficha.apelido)}”</span>` : ''}</div>
          <div class="ff-indicadores">
            ${hp ? indicador(hp.atual, hp.max, 'HP', `hp ${estadoDoHp(hp)}`) : ''}
            ${jogo.sorte ? indicador(jogo.sorte.atual, jogo.sorte.max, 'Sorte') : ''}
            ${jogo.humanidade ? indicador(jogo.humanidade.atual, jogo.humanidade.max, 'Humanidade', 'ciano') : ''}
            ${indicador(Math.round(Number(jogo.dinheiro) || 0).toLocaleString('pt-BR'), null, 'Eurodólares', '', paraRegistro('O dinheiro'))}
            ${indicador(jogo.ip ?? 0, null, 'IP', '', paraRegistro('Os Pontos de Melhoria'))}
            ${indicador(jogo.reputacao ?? 0, null, 'Reputação', '', paraRegistro('A reputação'))}
            ${dono ? `<button class="ff-acao" type="button" data-retrato="${esc(ficha.id)}" title="As imagens do retrato no painel tático">Retrato do painel</button><button class="ff-acao" type="button" data-arte="pj:${esc(ficha.id)}" title="A imagem do token pela direção, a arma e o ferimento">Token dinâmico</button>` : ''}
          </div>
          ${jogo.penalidade ? `<p class="ff-penalidade">Armadura pesada vestida: −${jogo.penalidade} em REF, DEX e MOVE (já nos números).</p>` : ''}
        </div></header>
      <nav class="ff-abas" role="tablist" aria-label="Partes da ficha">${ABAS_DA_FICHA.map(([id, nome]) => `<button type="button" role="tab" data-ficha-aba="${id}" aria-selected="${id === aba}">${icone(id)}${nome}</button>`).join('')}</nav>
      <div class="ff-aba" data-aba-da-ficha="${aba}">${conteudo[aba]()}</div>
      ${rodapeDaFicha('Ficha de personagem')}</div>`;
  }
  function desenharFichaJanela(chave) {
    const estado = JANELAS.ficha.get(chave);
    const janela = janelas.aberta(chave);
    if (!estado || !janela) return;
    const ficha = fichaPorId(estado.id);
    if (!ficha) { janelas.fechar(chave); return; }
    // Digitando um ajuste ou uma quantidade: não troca o que está debaixo da mão (redesenha ao sair do campo).
    const ativo = document.activeElement;
    if (ativo && janela.corpo.contains(ativo) && ativo.matches('.ajuste input, .ajuste select, input.qtd, .instalar select')) { estado.pendente = true; return; }
    estado.pendente = false;
    trocarCorpo(janela, htmlDaFichaJanela(ficha, estado));
    janelas.titulo(chave, `Personagem: ${ficha.nome}`);
  }
  function desenharFichasAbertas() { for (const chave of JANELAS.ficha.keys()) desenharFichaJanela(chave); }
  function ouvirFicha(corpo, chave) {
    corpo.addEventListener('click', event => {
      const botao = event.target.closest('button');
      if (!botao) return;
      const estado = JANELAS.ficha.get(chave);
      if (botao.dataset.fichaAba && estado) { estado.aba = botao.dataset.fichaAba; store.set('janela:ficha:aba', estado.aba); desenharFichaJanela(chave); return; }
      if (botao.dataset.retrato) abrirRetrato(botao.dataset.retrato);
      if (botao.dataset.pericia) rolarPericiaDaFicha(botao.dataset.ficha, botao.dataset.pericia);
    });
    corpo.addEventListener('input', event => {
      if (!event.target.matches('[data-ficha-busca]')) return;
      const estado = JANELAS.ficha.get(chave);
      if (estado) estado.busca = event.target.value;
      filtrarFicha(corpo, event.target.value);
    });
    corpo.addEventListener('change', aoMudarNaFicha);
    corpo.addEventListener('submit', aoEnviarNaFicha);
    corpo.addEventListener('focusout', () => setTimeout(() => { const estado = JANELAS.ficha.get(chave); if (estado && estado.pendente) desenharFichaJanela(chave); }, 0));
  }

  // ---------------- O item ----------------
  // O que o catálogo da loja diz (a categoria, o resumo, o preço, os números da arma ou da armadura, o texto e o livro)
  // e o que a mesa sabe agora (a quantidade, o uso, o pente e a munição). O catálogo vem uma vez, na primeira janela.
  let catalogo = null;
  let catalogoPronto = null;
  function carregarCatalogo() {
    if (!catalogo) {
      catalogo = fetch('/loja-catalogo.js').then(resposta => (resposta.ok ? resposta.text() : '')).then(texto => {
        const dado = JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1));
        catalogoPronto = { itens: new Map((dado.itens || []).map(item => [item.id, item])), categorias: new Map((dado.categorias || []).map(item => [item.id, item.nome])) };
        return catalogoPronto;
      }).catch(() => { catalogoPronto = { itens: new Map(), categorias: new Map() }; return catalogoPronto; });
    }
    return catalogo;
  }
  const NOME_DO_TIPO = { arma: 'Arma', armadura: 'Armadura', municao: 'Munição', item: 'Equipamento', cyber: 'Cyberware' };
  function abrirItemJanela(fichaId, itemId) {
    const ficha = fichaPorId(fichaId);
    const item = ficha && ((ficha.jogo && ficha.jogo.itens) || []).find(linha => linha.id === itemId);
    if (!item) return;
    const chave = `item:${fichaId}:${itemId}`;
    const { nova } = janelas.abrir({ chave, tipo: 'item', titulo: `Item: ${item.nome}`, largura: 460, altura: 520, classe: 'item-janela' });
    if (nova) JANELAS.item.set(chave, { ficha: fichaId, item: itemId });
    desenharItemJanela(chave);
    carregarCatalogo().then(() => desenharItemJanela(chave));
  }
  function desenharItemJanela(chave) {
    const estado = JANELAS.item.get(chave);
    const janela = janelas.aberta(chave);
    if (!estado || !janela) return;
    const ficha = fichaPorId(estado.ficha);
    const item = ficha && ((ficha.jogo && ficha.jogo.itens) || []).find(linha => linha.id === estado.item);
    if (!item) { janelas.fechar(chave); return; }
    const cat = catalogoPronto && item.catalogo ? catalogoPronto.itens.get(item.catalogo) || null : null;
    const arma = item.arma || {};
    const catArma = (cat && cat.arma) || {};
    const pente = arma.pente || item.pente;
    const dados = [
      ['Na ficha de', esc(ficha.apelido || ficha.nome)],
      item.tipo === 'municao' || item.qtd !== 1 ? ['Quantidade', String(item.qtd)] : null,
      item.uso ? ['Uso', esc(NOME_DO_USO[item.uso] || item.uso)] : null,
      arma.dano || catArma.dano ? ['Dano', esc(arma.dano || catArma.dano)] : null,
      item.tipo === 'arma' ? ['CDT', String(arma.cdt || catArma.cdt || 1)] : null,
      pente ? ['Pente', `${pente.atual}/${pente.max}${item.municao ? ` · ${esc(item.municao)}` : ''}`] : null,
      arma.pericia || catArma.pericia ? ['Perícia', esc(((ficha.pericias || []).find(linha => linha.nome === (arma.pericia || catArma.pericia)) || {}).pt || arma.pericia || catArma.pericia)] : null,
      arma.maos || catArma.maos ? ['Mãos', String(arma.maos || catArma.maos)] : null,
      item.tipo === 'arma' && 'oculta' in catArma ? ['Esconde na roupa', catArma.oculta ? 'sim' : 'não'] : null,
      item.sp ? ['SP', `${item.sp.cabeca} na cabeça · ${item.sp.corpo} no corpo`] : null,
      cat && cat.armadura && cat.armadura.penalidade ? ['Penalidade', `−${cat.armadura.penalidade} em REF, DEX e MOVE`] : null,
      cat && cat.preco ? ['Preço', eb(cat.preco)] : null
    ].filter(Boolean);
    const categoria = cat ? [catalogoPronto.categorias.get(cat.cat) || '', cat.sub || ''].filter(Boolean).join(' · ') : NOME_DO_TIPO[item.tipo] || '';
    const livro = cat && cat.livro ? (typeof cat.livro === 'string' ? cat.livro : [cat.livro.nome || cat.livro.livro || '', cat.livro.pagina ? `p. ${cat.livro.pagina}` : ''].filter(Boolean).join(', ')) : '';
    janelas.titulo(chave, `Item: ${item.nome}`);
    trocarCorpo(janela, `<div class="ff"><header class="ff-topo"><div class="ff-identidade">
        <p class="ff-linha-id"><span>Item://</span>${esc(categoria || 'Equipamento')}</p>
        <h3 class="ff-item-nome">${esc(item.nome)}</h3>
        ${cat && cat.resumo ? `<p class="ff-item-resumo">${esc(cat.resumo)}</p>` : ''}</div></header>
      <div class="ff-aba">
        <section class="ff-painel"><p class="ff-titulo">Na mesa e no livro</p><dl class="janela-dados">${dados.map(([rotulo, valor]) => `<dt>${rotulo}</dt><dd>${valor}</dd>`).join('')}</dl></section>
        ${cat && cat.desc ? `<section class="ff-painel ciano"><p class="ff-titulo">Descrição</p><p class="janela-texto">${esc(cat.desc)}</p>${livro ? `<p class="ff-dica">${esc(livro)}</p>` : ''}</section>` : livro ? `<p class="janela-fonte">${esc(livro)}</p>` : ''}
        ${!catalogoPronto ? '<p class="ff-dica">Carregando o catálogo…</p>' : !cat ? '<p class="ff-dica">Este item não está no catálogo da loja (feito à mão ou vindo do Foundry): a mesa mostra o que sabe dele.</p>' : ''}
      </div>${rodapeDaFicha('Ficha de item')}</div>`);
  }
  const desenharItensAbertos = () => { for (const chave of JANELAS.item.keys()) desenharItemJanela(chave); };

  // ---------------- A ficha do NPC (o mestre) ----------------
  // A do livro ou a sua: o grupo e a página, o HP e a armadura, os STATs, as armas, as perícias (com a busca; aberta pelo
  // token, o clique rola por ele) e as notas. A sua tem o Editar.
  function abrirNpcFicha(npcId, tokenId = null) {
    if (!gm() || !npcId) return;
    const chave = `npc:${tokenId || npcId}`;
    const daLista = S.npcs.find(npc => npc.id === npcId);
    const token = tokenId ? S.tokens.get(tokenId) : null;
    const { corpo, nova } = janelas.abrir({ chave, tipo: 'npc', titulo: `NPC: ${(token && token.nome) || (daLista && daLista.nome) || ''}`, largura: 760, altura: 600, classe: 'npc-ficha-janela', cor: 'var(--r, #ff4d5a)' });
    if (nova) {
      JANELAS.npc.set(chave, { npc: npcId, token: tokenId, dados: null, busca: '' });
      corpo.addEventListener('click', event => {
        const botao = event.target.closest('button');
        const estado = JANELAS.npc.get(chave);
        if (!botao || !estado) return;
        if (botao.dataset.npcEditar) abrirNpc(botao.dataset.npcEditar);
        if (botao.dataset.periciaNpc && estado.token) op('rolar', { modo: 'teste', token: estado.token, pericia: botao.dataset.periciaNpc, secreta: secreta() }).catch(() => {});
      });
      corpo.addEventListener('input', event => {
        if (!event.target.matches('[data-ficha-busca]')) return;
        const estado = JANELAS.npc.get(chave);
        if (estado) estado.busca = event.target.value;
        filtrarFicha(corpo, event.target.value);
      });
      op('npc.ver', { id: npcId }).then(resposta => {
        const estado = JANELAS.npc.get(chave);
        if (!estado) return;
        estado.dados = resposta.resultado;
        desenharNpcFicha(chave);
      }).catch(() => janelas.fechar(chave));
    }
    desenharNpcFicha(chave);
  }
  function desenharNpcFicha(chave) {
    const estado = JANELAS.npc.get(chave);
    const janela = janelas.aberta(chave);
    if (!estado || !janela) return;
    const npc = estado.dados;
    if (!npc) { janela.corpo.innerHTML = '<p class="ff-dica">Abrindo a ficha…</p>'; return; }
    const token = estado.token ? S.tokens.get(estado.token) : null;
    const hp = token && token.hp ? token.hp : { atual: npc.hp, max: npc.hp };
    const nome = (token && token.nome) || npc.nome;
    const livro = npc.livro ? `${npc.livro}${npc.pagina ? `, p. ${npc.pagina}` : ''}` : '';
    const tipo = npc.tipo && npc.tipo !== 'pessoa' && TIPOS_DE_NPC[npc.tipo] ? TIPOS_DE_NPC[npc.tipo] : '';
    const armas = npc.armas || [];
    janelas.titulo(chave, `NPC: ${nome}`);
    // A ficha do capanga do Foundry: uma página só, entre o topo e o rodapé.
    trocarCorpo(janela, `<div class="ff"><header class="ff-topo">${retratoDaFicha(npc.imagem, npc.nome)}
        <div class="ff-identidade">
          <p class="ff-linha-id"><span>NPC://</span>${esc(npc.grupo || 'sem grupo')}${livro ? ` <span>// ${esc(livro)}</span>` : ''}${tipo ? ` <span>// ${esc(tipo)}</span>` : ''}
            <span class="ff-onde">${token ? '· na cena' : ''}</span>
            ${npc.proprio ? `<button class="ff-acao" type="button" data-npc-editar="${esc(npc.id)}">Editar</button>` : ''}
            <button class="ff-acao" type="button" data-arte="npc:${esc(npc.id)}" title="A imagem do token pela direção, a arma e o ferimento">Token dinâmico</button>
            ${buscaDaFicha(estado.busca, 'Buscar perícias')}</p>
          <div class="ff-nome-linha"><h3 class="ff-nome">${esc(nome)}</h3></div>
          <div class="ff-indicadores">
            ${indicador(hp.atual, hp.max, 'HP', `hp ${estadoDoHp(hp)}`)}
            ${npc.sp ? `${indicador(npc.sp.cabeca, null, 'SP cabeça', 'hp')}${indicador(npc.sp.corpo, null, 'SP corpo', 'hp')}` : ''}
          </div>
          ${!npc.sp && npc.armadura ? `<p class="ff-dica">Armadura: ${esc(npc.armadura)}</p>` : ''}
        </div></header>
      <div class="ff-aba"><div class="ff-colunas"><div class="ff-coluna">
          <section class="ff-painel ciano"><p class="ff-titulo">Atributos</p>${htmlDosStats(npc.stats)}</section>
          ${npc.notas ? `<section class="ff-painel"><p class="ff-titulo">Notas</p><p class="janela-texto">${esc(npc.notas)}</p></section>` : ''}</div>
        <div class="ff-coluna">
          <section class="ff-painel vermelho"><p class="ff-titulo">Armas</p>${armas.length ? `<table class="janela-tabela"><thead><tr><th>Arma</th><th>Dano</th><th>CDT</th></tr></thead><tbody>${armas.map(arma => `<tr><td><b>${esc(arma.nome)}</b>${arma.pericia || arma.nota ? `<small>${esc([arma.pericia, arma.nota].filter(Boolean).join(' · '))}</small>` : ''}</td><td>${esc(arma.dano || '—')}</td><td>${arma.cdt || 1}</td></tr>`).join('')}</tbody></table>` : '<p class="ff-vazio">Sem armas.</p>'}</section>
          <section class="ff-painel"><p class="ff-titulo">Perícias${token ? '<span>o clique rola pelo token</span>' : ''}</p>${htmlDasPericias(npc.pericias || [], estado.busca, token ? item => `data-pericia-npc="${esc(item.nome)}"` : null)}</section>
        </div></div></div>
      ${rodapeDaFicha('Ficha de NPC')}</div>`);
  }
  const desenharNpcsAbertos = () => { for (const chave of JANELAS.npc.keys()) desenharNpcFicha(chave); };
  // O HP que muda no token (o dano, a cura) aparece na janela aberta.
  ao('token', () => { desenharNpcsAbertos(); desenharFichasAbertas(); });
  // O nome do item (na aba, na janela da ficha e no inventário) abre a janela dele.
  document.addEventListener('click', event => {
    const botao = event.target.closest('[data-item-ver]');
    if (botao) abrirItemJanela(botao.dataset.ficha, botao.dataset.itemVer);
  });

  function renderFichas() {
    renderListaDeFichas();
    desenharCriarNpc();
    desenharFichasAbertas();
    desenharItensAbertos();
    desenharNpcsAbertos();
  }
  function renderListaDeFichas() {
    const caixa = $('#fichas');
    if (!S.eu) return;
    // Digitando um ajuste ou uma quantidade: não troca a ficha debaixo de quem digita (redesenha ao sair do campo).
    if (caixa.contains(document.activeElement) && document.activeElement.matches('.ajuste input, .ajuste select, input.qtd, .instalar select') && document.activeElement.isConnected) { S.fichasPendentes = true; return; }
    S.fichasPendentes = false;
    const foco = document.activeElement && caixa.contains(document.activeElement) ? document.activeElement.id : null;
    if (gm()) {
      const filtro = (caixa.querySelector('#npc-busca') || {}).value || '';
      const busca = planoDe(filtro).trim();
      const casa = texto => !busca || planoDe(texto).includes(busca);
      const tokens = [...S.tokens.values()];
      const escondidos = npcEscondido();
      const semCena = S.cena ? '' : ' disabled';
      const linhaDoPersonagem = ficha => {
        const token = tokens.find(item => item.personagem === ficha.id);
        const hp = (token && token.hp) || ficha.hp;
        const parte = hp && hp.max ? Math.max(0, Math.min(100, Math.round((hp.atual / hp.max) * 100))) : null;
        const foto = ficha.retrato ? ` style="background-image:url('${esc(ficha.retrato)}')"` : '';
        const aberta = Boolean(janelas.aberta(`ficha:${ficha.id}`));
        return `<li class="dir-linha${token ? ' na-cena' : ''}" data-ficha-linha="${esc(ficha.id)}">
          <button class="dir-abrir${aberta ? ' ativo' : ''}" type="button" data-abrir-ficha="${esc(ficha.id)}" title="Abrir a ficha · arraste para o mapa · botão direito: mais"><span class="avatar"${foto}>${ficha.retrato ? '' : esc(initials(ficha.nome))}</span>
            <span class="dir-nome"><b>${esc(ficha.nome)}</b>${parte === null ? '' : `<i class="dir-hp${parte <= 50 ? ' baixo' : ''}" title="HP ${hp.atual}/${hp.max}"><i style="width:${parte}%"></i></i>`}</span></button>
          ${token ? `<button class="dir-por dir-ir" type="button" data-ir-token="${esc(token.id)}" title="Na cena: ir até o token" aria-label="Ir até ${esc(ficha.nome)} no mapa">${DIR.alvo}</button>`
            : `<button class="dir-por" type="button" data-por-personagem="${esc(ficha.id)}" title="Pôr no centro da vista" aria-label="Pôr ${esc(ficha.nome)} na cena"${semCena}>${DIR.por}</button>`}</li>`;
      };
      const linhaDoNpc = npc => {
        const quantos = tokens.filter(item => item.npc === npc.id).length;
        const meu = npc.proprio ? S.meusNpcs.find(item => item.id === npc.id) : null;
        const foto = meu && meu.midia ? ` style="background-image:url('${esc(urlDaMidia(meu.midia))}')"` : '';
        return `<li class="dir-linha dir-npc" data-npc-linha="${esc(npc.id)}">
          <button class="dir-abrir" type="button" data-npc-ver="${esc(npc.id)}" title="Abrir a ficha · arraste para o mapa · botão direito: mais"><span class="avatar"${foto}>${foto ? '' : esc(initials(npc.nome))}</span>
            <span class="dir-nome"><b>${esc(npc.nome)}</b>${quantos ? `<small>${quantos} na cena</small>` : ''}</span></button>
          <button class="dir-por" type="button" data-por-npc="${esc(npc.id)}" title="Pôr no centro da vista" aria-label="Pôr ${esc(npc.nome)} na cena"${semCena}>${DIR.por}</button></li>`;
      };
      // As pastas: abertas, menos o Elenco (até o mestre abrir); buscando, todas abertas (só as que têm o que achou).
      const elenco = S.npcs.filter(npc => npc.id.startsWith('campaignCast:'));
      const fechadas = pastasFechadas();
      const pasta = (nome, linhas, vazio) => {
        if (busca && !linhas.length) return '';
        const aberta = Boolean(busca) || !(fechadas ? fechadas.has(nome) : elenco.length && nome === elenco[0].grupo);
        return `<div class="dir-pasta"><button class="grupo-npc grupo-abre" type="button" data-pasta="${esc(nome)}" aria-expanded="${aberta}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg><span>${esc(nome)}</span><small>${linhas.length}</small></button>
          <ul class="dir-lista"${aberta ? '' : ' hidden'}>${linhas.join('') || `<li class="dir-vazio">${vazio}</li>`}</ul></div>`;
      };
      const meus = S.npcs.filter(npc => npc.proprio);
      const grupoDe = npc => npc.grupo || 'Meus NPCs';
      const foraDaCena = S.personagens.filter(ficha => !tokens.some(token => token.personagem === ficha.id)).length;
      caixa.innerHTML = `<div class="dir-topo">
          <div class="dir-acoes"><button class="botao pequeno" type="button" data-npc-criar title="Um NPC do livro, um do zero ou um token livre">${DIR.mais}<span>Criar NPC</span></button>
            <button class="botao vazado pequeno" type="button" data-trazer-grupo title="Os personagens que ainda não estão na cena, em volta do centro da vista"${S.cena && foraDaCena ? '' : ' disabled'}>${DIR.grupo}<span>Trazer o grupo</span></button></div>
          <div class="dir-busca"><input id="npc-busca" class="busca" type="search" placeholder="Buscar personagem ou NPC" aria-label="Buscar personagem ou NPC" value="${esc(filtro)}">
            <label class="dir-olho" title="${escondidos ? 'Os NPCs entram escondidos (você revela na hora)' : 'Os NPCs entram à vista dos jogadores'}"><input id="npc-escondido" type="checkbox"${escondidos ? ' checked' : ''} aria-label="Os NPCs entram escondidos">${escondidos ? ICONE.olhoFechado : ICONE.olho}</label></div></div>
        <div class="dir-corpo">
          ${pasta('Personagens', S.personagens.filter(ficha => casa(`${ficha.nome} ${ficha.apelido || ''}`)).map(linhaDoPersonagem), 'Nenhum personagem nesta campanha ainda.')}
          ${elenco.length ? pasta(elenco[0].grupo, elenco.filter(npc => casa(npc.nome)).map(linhaDoNpc), '') : ''}
          ${[...new Set(meus.map(grupoDe))].map(grupo => pasta(grupo, meus.filter(npc => grupoDe(npc) === grupo && casa(`${npc.nome} ${grupo}`)).map(linhaDoNpc), '')).join('')}
          ${meus.length || busca ? '' : '<p class="nota dir-dica">Os seus NPCs aparecem aqui. <b>Criar NPC</b> traz um do livro (capangas, tenentes, chefes…), faz um do zero ou põe um token livre.</p>'}
</div>`;
      if (busca && !caixa.querySelector('.dir-linha')) caixa.querySelector('.dir-corpo').insertAdjacentHTML('beforeend', '<p class="nota">Nada encontrado. Os NPCs do livro ficam em <b>Criar NPC</b>.</p>');
      avisarModulos('lista', 'fichas');
      if (foco) { const campo = caixa.querySelector(`#${foco}`); if (campo) { campo.focus(); if (campo.setSelectionRange && campo.type === 'search') campo.setSelectionRange(campo.value.length, campo.value.length); } }
      return;
    }
    if (!S.meus.length) { caixa.innerHTML = '<div class="bloco"><h3>Personagem</h3><p class="nota">Você não tem personagem nesta campanha. Crie um na wiki.</p></div>'; return; }
    caixa.innerHTML = S.meus.map(ficha => {
      const token = [...S.tokens.values()].find(item => item.personagem === ficha.id);
      const hp = token && token.hp ? token.hp : ficha.hp;
      const foto = ficha.retrato ? `style="background-image:url('${esc(ficha.retrato)}')"` : '';
      return `<div class="bloco"><div class="cartao-topo"><span class="avatar" ${foto} style="width:52px;height:52px">${ficha.retrato ? '' : esc(initials(ficha.nome))}</span><div><h3>${esc(ficha.nome)}</h3><small>${hp ? `HP ${hp.atual}/${hp.max}` : ''}${token ? ' · na cena' : ' · fora da cena'}</small></div><button class="botao pequeno" type="button" data-abrir-ficha="${esc(ficha.id)}" title="A ficha inteira numa janela">Abrir a ficha</button><button class="botao vazado pequeno" type="button" data-retrato="${esc(ficha.id)}">Retrato do painel</button></div>
        <div class="ficha-stats">${['INT', 'REF', 'DEX', 'TECH', 'COOL', 'WILL', 'LUCK', 'MOVE', 'BODY', 'EMP'].map(stat => `<div><b>${ficha.stats[stat] ?? '—'}</b><small>${stat}</small></div>`).join('')}</div>
        ${htmlDosNumeros(ficha)}
        <p class="nota">Toque numa perícia para rolar (STAT + perícia + 1d10).</p>
        <ul class="pericias">${(ficha.pericias || []).map(item => `<li><button type="button" data-pericia="${esc(item.nome)}" data-ficha="${esc(ficha.id)}"><span>${esc(item.pt)}<small>${esc(item.stat)} ${ficha.stats[item.stat] ?? 0} + ${item.nivel}</small></span><b>${item.base}</b></button></li>`).join('')}</ul>
        <h3>Inventário</h3>${htmlDoInventario(ficha)}${htmlDoCyber(ficha)}${htmlDoExtrato(ficha)}</div>`;
    }).join('');
  }
  $('#fichas').addEventListener('click', event => {
    const pasta = event.target.closest('[data-pasta]');
    if (pasta) { alternarPasta(pasta); return; }
    const botao = event.target.closest('button');
    if (!botao) return;
    if (botao.dataset.abrirFicha) { abrirFichaJanela(botao.dataset.abrirFicha); return; }
    if (botao.dataset.npcVer) { abrirNpcFicha(botao.dataset.npcVer); return; }
    if (botao.dataset.irToken) { irAoToken(botao.dataset.irToken); return; }
    if (botao.dataset.porPersonagem) porNoCentro({ personagem: botao.dataset.porPersonagem });
    if (botao.dataset.porNpc) porNoCentro({ npc: botao.dataset.porNpc });
    if (botao.hasAttribute('data-npc-criar')) abrirCriarNpc();
    if (botao.hasAttribute('data-trazer-grupo')) trazerOGrupo();
    if (botao.dataset.retrato) abrirRetrato(botao.dataset.retrato);
    if (botao.dataset.pericia) rolarPericiaDaFicha(botao.dataset.ficha, botao.dataset.pericia);
  });
  $('#fichas').addEventListener('input', event => { if (event.target.id === 'npc-busca') renderFichas(); });
  $('#fichas').addEventListener('change', event => {
    if (event.target.id !== 'npc-escondido') return;
    store.set('npc:escondido', event.target.checked ? '1' : '0');
    renderFichas();
  });

  // As pastas da lista (como as do Foundry): o mestre abre e fecha, e a mesa lembra as fechadas (buscando, abrem todas).
  const planoDe = texto => String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const npcEscondido = () => store.get('npc:escondido') !== '0';
  function pastasFechadas() {
    const guardado = store.get('fichas:fechadas');
    return guardado === null || guardado === undefined ? null : new Set(String(guardado).split('|').filter(Boolean));
  }
  function alternarPasta(botao) {
    const lista = botao.nextElementSibling;
    const aberta = botao.getAttribute('aria-expanded') !== 'true';
    botao.setAttribute('aria-expanded', String(aberta));
    if (lista) lista.hidden = !aberta;
    if (($('#npc-busca') || {}).value) return;
    store.set('fichas:fechadas', $$('#fichas [data-pasta][aria-expanded="false"]').map(item => item.dataset.pasta).join('|'));
  }
  // Os ícones da lista: criar, o grupo, pôr no centro da vista e ir até o token que já está na cena.
  const DIR = {
    mais: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    grupo: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.4 3-5.2 6-5.2s5.4 1.8 6 5.2"/><path d="M15.5 5.2a3 3 0 0 1 0 5.6M17.5 13.9c1.9.6 3.1 2.3 3.5 5.1"/></svg>',
    por: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 8v8M8 12h8"/></svg>',
    alvo: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>'
  };
  function porNoCentro(dados) {
    if (!S.cena) return;
    op('token.criar', { cena: S.cena.id, ...dados, ...(dados.npc ? { escondido: npcEscondido() } : {}), ...centroDaVista() }).catch(() => {});
  }
  function irAoToken(id) {
    const token = S.tokens.get(id);
    if (!token) return;
    centrarEm(token);
    selecionar(token.id);
  }

  // O botão direito (e o toque longo, no celular) numa linha da lista abre o menu dela, como nos diretórios do Foundry.
  // abrir(li, onde): o menu daquela linha. O toque longo: meio segundo parado (o dedo que anda mais de 8 px rola a lista).
  function menuNasLinhas(caixa, seletor, abrir) {
    let segura = null;
    let engoliu = 0;
    const solta = () => { if (segura) { clearTimeout(segura.espera); segura = null; } };
    caixa.addEventListener('contextmenu', event => {
      const li = event.target.closest(seletor);
      if (!li || !caixa.contains(li)) return;
      event.preventDefault();
      if (segura) { solta(); engoliu = Date.now(); }
      abrir(li, { x: event.clientX, y: event.clientY });
    });
    caixa.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch') return;
      const li = event.target.closest(seletor);
      if (!li || !caixa.contains(li)) return;
      const { clientX: x, clientY: y } = event;
      solta();
      segura = { x, y, espera: setTimeout(() => { segura = null; engoliu = Date.now(); abrir(li, { x, y }); }, 500) };
    });
    caixa.addEventListener('pointermove', event => { if (segura && Math.hypot(event.clientX - segura.x, event.clientY - segura.y) > 8) solta(); });
    caixa.addEventListener('pointerup', solta);
    caixa.addEventListener('pointercancel', solta);
    // O clique que vem depois do toque longo não abre a ficha por baixo do menu.
    caixa.addEventListener('click', event => { if (Date.now() - engoliu < 700) { event.preventDefault(); event.stopPropagation(); } }, true);
  }
  function menuDaLinha(li, onde) {
    const mostrar = window.Mesa.mostrarMenu;
    if (!mostrar || !gm()) return;
    if (li.dataset.fichaLinha) {
      const id = li.dataset.fichaLinha;
      const ficha = S.personagens.find(item => item.id === id);
      if (!ficha) return;
      const token = [...S.tokens.values()].find(item => item.personagem === id);
      mostrar(ficha.nome, [
        { nome: 'Abrir a ficha', fazer: () => abrirFichaJanela(id) },
        token ? { nome: 'Ir até o token', fazer: () => irAoToken(token.id) } : S.cena ? { nome: 'Pôr no centro da vista', fazer: () => porNoCentro({ personagem: id }) } : null,
        { nome: 'Retrato do painel…', fazer: () => abrirRetrato(id) }
      ].filter(Boolean), onde);
      return;
    }
    const id = li.dataset.npcLinha || li.dataset.livroLinha;
    const npc = S.npcs.find(item => item.id === id);
    if (!npc) return;
    const linhas = [{ nome: 'Abrir a ficha', fazer: () => abrirNpcFicha(id) }];
    if (S.cena) linhas.push({ nome: 'Pôr no centro da vista', fazer: () => porNoCentro({ npc: id }) });
    if (npc.proprio) {
      const grupo = npc.grupo || 'Meus NPCs';
      const pastas = [...new Set(S.npcs.filter(item => item.proprio).map(item => item.grupo || 'Meus NPCs'))].filter(item => item !== grupo);
      const mover = nome => op('npc.salvar', { id, npc: { grupo: nome } }).then(() => aviso(`${npc.nome}: na pasta ${nome}.`, 'destaque')).catch(() => {});
      linhas.push(
        { nome: 'Editar', fazer: () => abrirNpc(id) },
        { nome: 'Duplicar', fazer: () => op('npc.copiar', { de: id }).then(() => aviso(`${npc.nome}: duplicada.`, 'destaque')).catch(() => {}) },
        { nome: 'Mover para a pasta', abre: true, fazer: lugar => mostrar(`Mover ${npc.nome}`, [
          ...pastas.map(nome => ({ nome, fazer: () => mover(nome) })), ...(pastas.length ? [null] : []),
          { nome: 'Outra pasta…', fazer: () => { const nome = (prompt('O nome da pasta:', '') || '').trim(); if (nome) mover(nome); } }
        ], lugar) });
      if (outrasCampanhas().length) {
        linhas.push({ nome: 'Copiar para', abre: true, fazer: lugar => mostrar(`Copiar ${npc.nome} para`, outrasCampanhas().map(campanha => ({ nome: campanha.nome,
          fazer: () => op('npc.copiarPara', { id, para: campanha.id }).then(() => aviso(`${npc.nome}: copiada para ${campanha.nome}.`, 'destaque')).catch(() => {}) })), lugar) });
      }
      linhas.push(null, { nome: 'Apagar a ficha', perigo: true, fazer: () => { if (confirm(`Apagar a ficha de ${npc.nome}? Os tokens que já estão nas cenas ficam.`)) op('npc.apagar', { id }).catch(() => {}); } });
    } else linhas.push({ nome: 'Usar (uma cópia sua, para mudar)', fazer: () => usarDoLivro(id) });
    mostrar(npc.nome, linhas, onde);
  }
  menuNasLinhas($('#fichas'), '[data-ficha-linha], [data-npc-linha]', menuDaLinha);

  // Trazer o grupo: os personagens que ainda não estão na cena, um por quadrado em volta do centro da vista (do meio para
  // fora, sem cair em cima de um token).
  async function trazerOGrupo() {
    if (!gm() || !S.cena) return;
    const tokens = [...S.tokens.values()];
    const fora = S.personagens.filter(ficha => !tokens.some(token => token.personagem === ficha.id));
    if (!fora.length) { aviso('O grupo todo já está na cena.'); return; }
    const lado = grade().tamanho || 100;
    const centro = centroDaVista();
    const lugares = [];
    const livre = ponto => ![...tokens, ...lugares].some(outro => Math.hypot(outro.x - ponto.x, outro.y - ponto.y) < lado * 0.6);
    for (let anel = 0; anel < 12 && lugares.length < fora.length; anel += 1) {
      for (let dy = -anel; dy <= anel; dy += 1) {
        for (let dx = -anel; dx <= anel; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== anel || lugares.length >= fora.length) continue;
          const ponto = encaixar({ x: centro.x + dx * lado, y: centro.y + dy * lado });
          if (livre(ponto)) lugares.push(ponto);
        }
      }
    }
    const criados = [];
    for (const [i, ficha] of fora.entries()) {
      if (!lugares[i]) break;
      try { criados.push((await op('token.criar', { cena: S.cena.id, personagem: ficha.id, x: lugares[i].x, y: lugares[i].y })).resultado.token); } catch { break; }
    }
    if (criados.length) aviso(`${criados.length === 1 ? 'Um personagem entrou' : `${criados.length} personagens entraram`} na cena.`, 'destaque');
  }

  // A janela Criar NPC (o compêndio do Foundry): os do livro (por grupo, com a busca; arrastar para o mapa, pôr no centro
  // ou Usar, que faz uma cópia sua), um do zero (a ficha em branco) e o token livre.
  const CRIAR = { aba: 'livro', grupo: '', busca: '', livre: { nome: '', hp: 0, cor: '#a9aeaa' } };
  function abrirCriarNpc(aba) {
    if (!gm()) return;
    if (aba) CRIAR.aba = aba;
    const { corpo, nova } = janelas.abrir({ chave: 'criar-npc', tipo: 'criar-npc', titulo: 'Criar NPC', largura: 440, altura: 580, classe: 'criar-npc-janela', cor: 'var(--r, #ff4d5a)' });
    if (nova) {
      corpo.addEventListener('click', aoClicarNoCriar);
      corpo.addEventListener('input', event => {
        const campo = event.target;
        if (campo.id === 'criar-busca') { CRIAR.busca = campo.value; desenharCriarNpc(); }
        if (campo.id === 'livre-nome') CRIAR.livre.nome = campo.value;
        if (campo.id === 'livre-hp') CRIAR.livre.hp = Number(campo.value) || 0;
        if (campo.id === 'livre-cor') CRIAR.livre.cor = campo.value;
      });
      menuNasLinhas(corpo, '[data-livro-linha]', menuDaLinha);
    }
    desenharCriarNpc();
  }
  function desenharCriarNpc() {
    const janela = janelas.aberta('criar-npc');
    if (!janela || !gm()) return;
    const { corpo } = janela;
    const foco = document.activeElement && corpo.contains(document.activeElement) ? document.activeElement.id : null;
    const livro = S.npcs.filter(npc => !npc.proprio && !npc.id.startsWith('campaignCast:'));
    const grupos = [...new Set(livro.map(npc => npc.grupo))];
    if (!grupos.includes(CRIAR.grupo)) CRIAR.grupo = grupos[0] || '';
    const busca = planoDe(CRIAR.busca).trim();
    const lista = busca ? livro.filter(npc => planoDe(`${npc.nome} ${npc.grupo} ${npc.livro || ''}`).includes(busca)) : livro.filter(npc => npc.grupo === CRIAR.grupo);
    const semCena = S.cena ? '' : ' disabled';
    const aba = (id, nome) => `<button type="button" role="tab" data-criar-aba="${id}" aria-selected="${CRIAR.aba === id}">${nome}</button>`;
    const linha = npc => `<li class="dir-linha" data-livro-linha="${esc(npc.id)}"><button class="dir-abrir" type="button" data-npc-ver="${esc(npc.id)}" title="Ver a ficha · arraste para o mapa"><span class="avatar">${esc(initials(npc.nome))}</span>
        <span class="dir-nome"><b>${esc(npc.nome)}</b><small>HP ${esc(npc.hp)} · REF ${esc(npc.ref ?? '—')}${busca ? ` · ${esc(npc.grupo)}` : ''}</small></span></button>
        <button class="botao vazado pequeno" type="button" data-npc-usar="${esc(npc.id)}" title="Uma cópia nas suas fichas, para mudar">Usar</button>
        <button class="dir-por" type="button" data-por-npc="${esc(npc.id)}" title="Pôr no centro da vista" aria-label="Pôr ${esc(npc.nome)} na cena"${semCena}>${DIR.por}</button></li>`;
    const paginas = {
      livro: `<input id="criar-busca" class="busca" type="search" placeholder="Buscar no livro (Tyger, netrunner, Kit…)" aria-label="Buscar no livro" value="${esc(CRIAR.busca)}">
        ${busca ? '' : `<div class="criar-grupos" aria-label="Os grupos do livro">${grupos.map(grupo => `<button type="button" data-criar-grupo="${esc(grupo)}" aria-pressed="${grupo === CRIAR.grupo}">${esc(grupo)}</button>`).join('')}</div>`}
        <ul class="dir-lista criar-lista">${lista.map(linha).join('') || '<li class="dir-vazio">Nada encontrado.</li>'}</ul>
        <p class="nota">Arraste para o mapa, ou <b>Usar</b> para uma cópia sua (fica nas Fichas, para mudar).</p>`,
      zero: `<p class="nota">Uma ficha em branco, sua: o nome, o tipo (pessoa, Black ICE ou veículo), os STATs, as perícias e as armas.</p>
        <button class="botao" type="button" data-npc-novo>Criar NPC do zero</button>`,
      livre: `<p class="nota">Um token sem ficha: um drone, um carro, uma porta, um alvo.</p>
        <div class="form-grade"><label class="inteiro">Nome <input id="livre-nome" type="text" maxlength="40" placeholder="Drone, carro, porta…" value="${esc(CRIAR.livre.nome)}"></label>
        <label>HP <input id="livre-hp" type="number" min="0" max="999" value="${esc(CRIAR.livre.hp)}"></label><label>Cor <input id="livre-cor" type="color" value="${esc(CRIAR.livre.cor)}"></label></div>
        <button class="botao" type="button" data-por-livre${semCena}>Pôr no centro da vista</button>`
    };
    corpo.innerHTML = `<nav class="criar-abas" role="tablist" aria-label="Criar NPC">${aba('livro', 'Do livro')}${aba('zero', 'Do zero')}${aba('livre', 'Token livre')}</nav><div class="criar-pagina">${paginas[CRIAR.aba] || paginas.livro}</div>`;
    if (foco) { const campo = corpo.querySelector(`#${foco}`); if (campo) { campo.focus(); if (campo.setSelectionRange && campo.type === 'search') campo.setSelectionRange(campo.value.length, campo.value.length); } }
    avisarModulos('lista', 'criar-npc');
  }
  function aoClicarNoCriar(event) {
    const botao = event.target.closest('button');
    if (!botao) return;
    if (botao.dataset.criarAba) { CRIAR.aba = botao.dataset.criarAba; desenharCriarNpc(); return; }
    if (botao.dataset.criarGrupo) { CRIAR.grupo = botao.dataset.criarGrupo; desenharCriarNpc(); return; }
    if (botao.dataset.npcVer) { abrirNpcFicha(botao.dataset.npcVer); return; }
    if (botao.dataset.porNpc) { porNoCentro({ npc: botao.dataset.porNpc }); return; }
    if (botao.dataset.npcUsar) { usarDoLivro(botao.dataset.npcUsar); return; }
    if (botao.hasAttribute('data-npc-novo')) { abrirNpc(null); return; }
    if (botao.hasAttribute('data-por-livre')) porNoCentro({ livre: { nome: CRIAR.livre.nome, hp: CRIAR.livre.hp, cor: CRIAR.livre.cor } });
  }
  // Usar um do livro: uma cópia nas fichas do mestre, com o mesmo nome (o Foundry importa do compêndio).
  function usarDoLivro(id) {
    const npc = S.npcs.find(item => item.id === id);
    if (!npc) return;
    op('npc.copiar', { de: id, nome: npc.nome }).then(() => aviso(`${npc.nome}: nas suas fichas (Meus NPCs), para mudar.`, 'destaque')).catch(() => {});
  }
  // O uso e a quantidade de um item, o cyberware e o ajuste: na aba e na janela da ficha.
  function aoMudarNaFicha(event) {
    const campo = event.target;
    if (campo.dataset.uso) op('item.uso', { personagem: campo.dataset.ficha, item: campo.dataset.uso, uso: campo.value }).catch(() => renderFichas());
    if (campo.dataset.qtd) {
      campo.blur();
      op('item.qtd', { personagem: campo.dataset.ficha, item: campo.dataset.qtd, qtd: Number(campo.value) }).catch(() => renderFichas());
    }
  }
  $('#fichas').addEventListener('change', aoMudarNaFicha);
  function aoEnviarNaFicha(event) {
    const instalar = event.target.closest('form.instalar');
    if (instalar) {
      event.preventDefault();
      const dados = new FormData(instalar);
      const escolha = instalar.querySelector('[name="lugar"]');
      const lugar = escolha ? escolha.selectedOptions[0].dataset : { onde: 'sem cirurgia', custo: 0 };
      const perda = dados.get('perda');
      const cobrar = dados.get('cobrar') === 'on';
      const texto = `Instalar ${instalar.dataset.nome} ${lugar.onde}${!escolha ? '' : cobrar ? `, cobrando ${eb(lugar.custo)}` : ', sem cobrar'}, ${perda === 'nenhuma' || instalar.dataset.rolagem === '0' ? 'sem perder Humanidade' : perda === 'rolar' ? `rolando ${instalar.dataset.rolagem} de Humanidade` : 'com a perda fixa de Humanidade'}? Não dá para desfazer.`;
      if (!confirm(texto)) return;
      op('cyber.instalar', { personagem: instalar.dataset.ficha, item: instalar.dataset.instalar, lugar: dados.get('lugar') || '', perda, cobrar })
        .then(() => { if (instalar.contains(document.activeElement)) document.activeElement.blur(); renderFichas(); }).catch(() => {});
      return;
    }
    const form = event.target.closest('form.ajuste');
    if (!form) return;
    event.preventDefault();
    const dados = new FormData(form);
    op('personagem.ajustar', { personagem: form.dataset.ajuste, campo: dados.get('campo'), delta: Number(dados.get('delta')) || 0, motivo: String(dados.get('motivo') || '') })
      .then(() => { if (form.contains(document.activeElement)) document.activeElement.blur(); renderFichas(); }).catch(() => {});
  }
  $('#fichas').addEventListener('submit', aoEnviarNaFicha);
  // Saiu do campo que segurava a ficha: redesenha com o que chegou enquanto digitava.
  $('#fichas').addEventListener('focusout', () => { if (S.fichasPendentes) setTimeout(() => { if (S.fichasPendentes) renderFichas(); }, 0); });

  // ---------------- Painel Tático: o retrato de cada estado (M14) ----------------
  // O retrato do personagem no painel: uma imagem para cada estado de ferimento (arquivos da mesa), com o tamanho, o
  // deslocamento e o espelho. O dono configura (o mestre também); fica na mesa da campanha e vem com a ficha (painel).
  // As contas são as do mesa-painel.js, as mesmas do módulo do Foundry.
  const MP = window.MesaPainel;
  const fichaDoPersonagem = id => [...S.personagens, ...S.meus].find(ficha => ficha.id === id) || null;
  // Tudo o que é preciso para desenhar o retrato agora. reserva: o retrato da ficha da wiki (sem imagem do painel).
  function vistaDoRetrato(retrato, estado, reserva = '', efeitos = 'semImagem') {
    const r = MP.normalizarRetrato(retrato);
    const imagem = MP.imagemDoEstado(r.imagens, estado, reserva);
    return { ...r, estado, nomeDoEstado: MP.NOMES_DOS_ESTADOS[estado], src: imagem.midia ? urlDaMidia(imagem.midia) : imagem.reserva, propria: imagem.propria, modo: MP.modoDoRetrato(r),
      efeito: MP.efeitoDoRetrato({ estado, propria: imagem.propria, modo: efeitos }) };
  }
  // Livre: a imagem em pé sobre a barra, com o tamanho e o deslocamento do dono. Moldura: a imagem preenche o quadro.
  // trocou: a imagem ou o estado mudaram desde o último desenho (só então a troca anima). Sem imagem: as iniciais.
  function htmlDoRetrato(vista, { trocou = false, nome = '' } = {}) {
    const livre = vista.modo === 'livre';
    const estilo = livre
      ? `height: ${vista.escala}%; transform: translate(calc(-50% + ${vista.x}px), ${-vista.y}px)${vista.espelhar ? ' scaleX(-1)' : ''};`
      : (vista.espelhar ? 'transform: scaleX(-1);' : '');
    return `<div class="pt-retrato pt-retrato-${vista.modo}${vista.efeito ? ` pt-efeito-${vista.efeito}` : ''}${trocou ? ' pt-trocou' : ''}" data-estado="${vista.estado}">
      ${vista.src ? `<img class="pt-retrato-img" src="${esc(vista.src)}" alt="" draggable="false" style="${estilo}">` : `<span class="pt-retrato-iniciais">${esc(initials(nome || '?'))}</span>`}
      ${vista.estado === 'dead' ? '<span class="pt-flatline">FLATLINE</span>' : ''}
    </div>`;
  }
  // O estado de agora do personagem: o do token dele na cena (o HP e o Death Save), ou o da ficha.
  function estadoDoPersonagem(ficha) {
    const token = [...S.tokens.values()].find(item => item.personagem === ficha.id);
    if (token) return MP.estadoDoRetrato({ estado: token.estado, morto: token.morto });
    const hp = ficha.hp;
    if (!hp || !hp.max) return 'notWounded';
    return MP.estadoDoRetrato({ estado: hp.atual < 1 ? 'mortallyWounded' : hp.atual < Math.ceil(hp.max / 2) ? 'seriouslyWounded' : hp.atual < hp.max ? 'lightlyWounded' : 'notWounded' });
  }

  // A janela do retrato (o botão Retrato do painel na ficha, ou no painel): a prévia com a barra embaixo, os cinco
  // estados com a imagem de cada um e os ajustes. Nada grava até Salvar.
  function abrirRetrato(id) {
    const ficha = fichaDoPersonagem(id);
    if (!ficha) return;
    S.retrato = { id, rascunho: MP.normalizarRetrato(ficha.painel), estado: estadoDoPersonagem(ficha) };
    renderRetratoJanela();
  }
  function fecharRetrato() {
    S.retrato = null;
    const janela = $('#retrato-janela');
    janela.hidden = true;
    janela.innerHTML = '';
  }
  const previaDoRetrato = (ficha, r, estado) => `${htmlDoRetrato(vistaDoRetrato(r, estado, ficha.retrato, estiloDoPainel().efeitos), { nome: ficha.nome })}
    <div class="pt-rc-barra"><b>${esc(ficha.apelido || ficha.nome)}</b><span>${MP.NOMES_DOS_ESTADOS[estado]}</span></div>`;
  function renderRetratoJanela() {
    const janela = $('#retrato-janela');
    const ficha = S.retrato && fichaDoPersonagem(S.retrato.id);
    if (!ficha) { fecharRetrato(); return; }
    const { rascunho: r, estado } = S.retrato;
    const linhas = MP.ESTADOS.map(cada => {
      const efetiva = MP.imagemDoEstado(r.imagens, cada, ficha.retrato);
      const usa = cada === 'notWounded' ? (r.imagens[cada] ? '' : 'sem imagem: o retrato da ficha') : r.imagens[cada] ? '' : `usa ${efetiva.de ? MP.NOMES_DOS_ESTADOS[efetiva.de] : 'o retrato da ficha'}, com o efeito`;
      const src = efetiva.midia ? urlDaMidia(efetiva.midia) : efetiva.reserva;
      return `<li class="rc-linha${estado === cada ? ' ativa' : ''}">
        <button type="button" class="rc-miniatura" data-rc-ver="${cada}" aria-label="Ver ${MP.NOMES_DOS_ESTADOS[cada]} na prévia">${src ? `<img src="${esc(src)}" alt="">` : ''}</button>
        <span class="rc-nome"><b>${MP.NOMES_DOS_ESTADOS[cada]}</b>${usa ? `<small>${esc(usa)}</small>` : ''}</span>
        <label class="botao vazado pequeno">Imagem<input type="file" accept="image/png,image/jpeg,image/webp" data-rc-imagem="${cada}" hidden></label>
        ${r.imagens[cada] ? `<button type="button" class="link" data-rc-tirar="${cada}" aria-label="Tirar a imagem de ${MP.NOMES_DOS_ESTADOS[cada]}">×</button>` : '<span></span>'}
      </li>`;
    }).join('');
    const faixa = (nome, rotulo, min, max, passo, unidade) => `<label class="campo">${rotulo}<span class="rc-faixa"><input type="range" name="${nome}" min="${min}" max="${max}" step="${passo}" value="${r[nome]}"><output>${r[nome]}${unidade}</output></span></label>`;
    janela.innerHTML = `<form class="rc-form" novalidate>
      <div class="nota-janela-topo"><h2 id="retrato-janela-titulo">Retrato de ${esc(ficha.apelido || ficha.nome)}</h2><button class="nota-janela-fechar" type="button" data-rc-fechar aria-label="Fechar">×</button></div>
      <div class="rc">
        <div class="rc-previa">
          <div class="pt-rc-palco" style="--pt-retrato-altura: 260px">${previaDoRetrato(ficha, r, estado)}</div>
          <div class="rc-estados">${MP.ESTADOS.map(cada => `<button type="button" class="botao vazado pequeno${estado === cada ? ' ativo' : ''}" data-rc-ver="${cada}">${MP.NOMES_DOS_ESTADOS[cada]}</button>`).join('')}</div>
        </div>
        <div class="rc-campos">
          <p class="nota">Uma imagem para cada estado de ferimento: PNG com fundo transparente, de corpo inteiro ou da cintura para cima (umas 600 px de altura bastam). Cada estado é opcional: sem imagem, vale a do estado mais leve, com o efeito automático (tinta, falha de sinal, o cinza do morto).</p>
          <ul class="rc-linhas">${linhas}</ul>
          <div class="rc-ajustes">
            <label class="campo">Modo <select name="modo">
              <option value="auto"${r.modo === 'auto' ? ' selected' : ''}>Automático</option>
              <option value="livre"${r.modo === 'livre' ? ' selected' : ''}>Livre (em pé sobre o painel)</option>
              <option value="moldura"${r.modo === 'moldura' ? ' selected' : ''}>Moldura (dentro do painel)</option>
            </select></label>
            ${faixa('escala', 'Tamanho', 40, 250, 5, '%')}
            ${faixa('x', 'Para os lados', -300, 300, 2, ' px')}
            ${faixa('y', 'Para cima', -300, 300, 2, ' px')}
            <label class="marcar"><input type="checkbox" name="espelhar"${r.espelhar ? ' checked' : ''}> Espelhar</label>
          </div>
        </div>
      </div>
      <div class="nota-janela-acoes"><button class="botao" type="submit">Salvar</button><button class="botao vazado" type="button" data-rc-fechar>Cancelar</button><button class="botao vazado perigo" type="button" data-rc-limpar>Tirar tudo</button></div>
    </form>`;
    janela.hidden = false;
  }
  // Os ajustes do formulário para o rascunho; arrastando um controle, só a prévia muda.
  function lerAjustesDoRetrato(soPrevia) {
    const form = $('#retrato-janela form');
    if (!form || !S.retrato) return;
    const dados = new FormData(form);
    S.retrato.rascunho = MP.normalizarRetrato({ ...S.retrato.rascunho, modo: dados.get('modo'), escala: dados.get('escala'), x: dados.get('x'), y: dados.get('y'), espelhar: dados.get('espelhar') === 'on' });
    for (const campo of form.querySelectorAll('input[type="range"]')) campo.nextElementSibling.textContent = `${campo.value}${campo.name === 'escala' ? '%' : ' px'}`;
    const ficha = fichaDoPersonagem(S.retrato.id);
    if (soPrevia && ficha) form.querySelector('.pt-rc-palco').innerHTML = previaDoRetrato(ficha, S.retrato.rascunho, S.retrato.estado);
    else renderRetratoJanela();
  }
  const retratoJanela = $('#retrato-janela');
  retratoJanela.addEventListener('input', event => { if (event.target.matches('input[type="range"]')) lerAjustesDoRetrato(true); });
  retratoJanela.addEventListener('change', event => {
    const campo = event.target;
    if (campo.dataset.rcImagem) {
      if (!campo.files[0] || !S.retrato) return;
      const estado = campo.dataset.rcImagem;
      enviarMidia(campo.files[0]).then(({ midia }) => {
        if (!S.retrato) return;
        S.retrato.rascunho = MP.normalizarRetrato({ ...S.retrato.rascunho, imagens: { ...S.retrato.rascunho.imagens, [estado]: midia } });
        S.retrato.estado = estado;
        renderRetratoJanela();
      }).catch(error => aviso(error.message, 'erro'));
      return;
    }
    if (campo.matches('[name="modo"], [name="espelhar"], input[type="range"]')) lerAjustesDoRetrato(false);
  });
  retratoJanela.addEventListener('click', event => {
    const botao = event.target.closest('button');
    if (!botao || !S.retrato) return;
    if (botao.hasAttribute('data-rc-fechar')) fecharRetrato();
    else if (botao.dataset.rcVer) { S.retrato.estado = botao.dataset.rcVer; renderRetratoJanela(); }
    else if (botao.dataset.rcTirar) {
      const imagens = { ...S.retrato.rascunho.imagens };
      delete imagens[botao.dataset.rcTirar];
      S.retrato.rascunho = MP.normalizarRetrato({ ...S.retrato.rascunho, imagens });
      renderRetratoJanela();
    } else if (botao.hasAttribute('data-rc-limpar')) { S.retrato.rascunho = MP.normalizarRetrato({}); renderRetratoJanela(); }
  });
  retratoJanela.addEventListener('submit', event => {
    event.preventDefault();
    if (!S.retrato) return;
    const { id, rascunho } = S.retrato;
    const ficha = fichaDoPersonagem(id);
    op('retrato.salvar', { personagem: id, retrato: rascunho }).then(() => { fecharRetrato(); aviso(`Retrato de ${ficha ? ficha.apelido || ficha.nome : 'personagem'} salvo.`); }).catch(() => {});
  });
  retratoJanela.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); fecharRetrato(); } });
  // ---------------- Painel Tático: o estilo de cada um (M14) ----------------
  // O estilo fica neste navegador (cada jogador tem o seu), por cima do padrão da mesa (o mestre escolhe, o servidor
  // guarda). Com a janela aberta, o painel mostra o rascunho na hora; soltar o controle salva.
  const estiloProprio = () => { try { return JSON.parse(store.get('painel:estilo') || 'null'); } catch { return null; } };
  const estiloDoPainel = () => S.estiloPrevia || MP.normalizarEstilo(estiloProprio(), S.estiloDaMesa);
  function salvarEstilo(estilo) {
    store.set('painel:estilo', JSON.stringify(MP.normalizarEstilo(estilo, S.estiloDaMesa)));
    S.estiloPrevia = null;
    renderPainelTatico();
  }
  function abrirEstilo() {
    S.estiloRascunho = estiloDoPainel();
    S.estiloMensagem = '';
    renderEstiloJanela();
  }
  function fecharEstilo() {
    S.estiloRascunho = null;
    S.estiloPrevia = null;
    const janela = $('#estilo-janela');
    janela.hidden = true;
    janela.innerHTML = '';
    renderPainelTatico();
  }
  function renderEstiloJanela() {
    const janela = $('#estilo-janela');
    const e = S.estiloRascunho;
    if (!e) { janela.hidden = true; return; }
    const rolagem = janela.scrollTop;
    const visivel = chave => !e.ocultos.includes(chave);
    const opcoes = (lista, atual) => Object.entries(lista).map(([valor, rotulo]) => `<option value="${valor}"${valor === atual ? ' selected' : ''}>${esc(typeof rotulo === 'string' ? rotulo : rotulo.nome)}</option>`).join('');
    const faixa = (nome, rotulo, min, max, passo, unidade) => `<label class="campo">${rotulo}<span class="rc-faixa"><input type="range" name="${nome}" min="${min}" max="${max}" step="${passo}" value="${e[nome]}" data-unidade="${unidade}"><output>${e[nome]}${unidade}</output></span></label>`;
    const caixa = (nome, rotulo, marcado) => `<label class="marcar"><input type="checkbox" name="${nome}"${marcado ? ' checked' : ''}> ${rotulo}</label>`;
    const temas = Object.entries(MP.TEMAS).map(([chave, t]) => `<button type="button" class="es-tema${e.tema === chave ? ' ativo' : ''}" data-es-tema="${chave}" style="--a: ${t.acento}; --b: ${t.acento2}; --c2: ${t.destaque}; --f: ${t.fundo};"><span class="es-tema-cores"><i></i><i></i><i></i></span>${esc(t.nome)}</button>`).join('');
    const cor = (nome, rotulo) => `<label class="es-cor">${rotulo}<input type="color" name="${nome}" value="${e[nome]}"></label>`;
    const secoes = e.secoes.map((chave, i) => `<li>${caixa(`mostrar-${chave}`, MP.SECOES[chave], visivel(chave))}
        <span><button type="button" class="link" data-es-subir="${chave}"${i === 0 ? ' disabled' : ''} aria-label="Mais para o começo">▲</button><button type="button" class="link" data-es-descer="${chave}"${i === e.secoes.length - 1 ? ' disabled' : ''} aria-label="Mais para o fim">▼</button></span></li>`).join('');
    const proprio = Boolean(estiloProprio());
    janela.innerHTML = `<form class="es-form" novalidate>
      <div class="nota-janela-topo"><h2 id="estilo-janela-titulo">Estilo do painel</h2><button class="nota-janela-fechar" type="button" data-es-fechar aria-label="Fechar">×</button></div>
      <p class="nota">Vale para este navegador. O painel muda na hora.</p>
      <section><h3>Tema</h3><div class="es-temas">${temas}</div>
        <div class="es-cores">${cor('acento', 'Destaque')}${cor('acento2', 'Alerta')}${cor('destaque', 'Realce')}${cor('fundo', 'Fundo')}${cor('texto', 'Texto')}</div>
        ${e.tema === 'personalizado' ? '<p class="nota">Cores suas (escolher um tema troca as cinco).</p>' : ''}</section>
      <section><h3>Aparência</h3>
        <div class="es-grade"><label class="campo">Fonte <select name="fonte">${opcoes(MP.FONTES, e.fonte)}</select></label><label class="campo">Cantos <select name="cantos">${opcoes(MP.CANTOS, e.cantos)}</select></label>
          ${faixa('opacidade', 'Opacidade do fundo', 30, 100, 1, '%')}${faixa('desfoque', 'Desfoque atrás', 0, 20, 1, ' px')}</div>
        <div class="es-linha">${caixa('brilho', 'Brilho neon', e.brilho)}${caixa('scanlines', 'Linhas de varredura', e.scanlines)}${caixa('animacoes', 'Animações', e.animacoes)}${caixa('compacto', 'Compacto', e.compacto)}</div></section>
      <section><h3>Retrato</h3>
        <div class="es-grade">${faixa('retratoAltura', 'Altura do retrato', 120, 560, 10, ' px')}<label class="campo">Lado <select name="retratoLado">${opcoes(MP.LADOS, e.retratoLado)}</select></label>
          <label class="campo es-largo">Efeitos de ferimento <select name="efeitos">${opcoes(MP.EFEITOS, e.efeitos)}</select></label></div>
        <p class="nota">A imagem de cada estado é do personagem: o dono troca pelo botão de retrato do painel.</p></section>
      <section><h3>Tamanho e posição</h3>
        <div class="es-grade">${faixa('escala', 'Tamanho do painel', 50, 160, 5, '%')}
          <label class="campo">Posição <select name="posicao"><option value="base"${e.posicao === 'base' ? ' selected' : ''}>Na base do mapa</option><option value="livre"${e.posicao === 'livre' ? ' selected' : ''}>Onde eu arrastar</option></select></label>
          ${e.posicao === 'base' ? faixa('base', 'Distância da base', 0, 400, 2, ' px') : '<button type="button" class="botao vazado pequeno" data-es-base>Voltar para a base</button>'}</div>
        <p class="nota">Arraste o painel pela alça ⋮⋮; dois cliques nela voltam para a base.</p></section>
      <section><h3>Seções e peças</h3>
        <ol class="es-secoes">${secoes}</ol>
        <div class="es-pecas">${Object.entries(MP.PECAS).map(([chave, rotulo]) => caixa(`mostrar-${chave}`, rotulo, visivel(chave))).join('')}</div>
        <label class="campo">Botões de HP <input type="text" name="passosHp" value="${esc(e.passosHp)}" placeholder="-5 -1 +1 +5"></label></section>
      <section><h3>Compartilhar</h3>
        <p class="nota">Copie o código e mande para outro jogador; ele cola aqui. Leva o visual, não a posição. O código do Painel Tático do Foundry também serve.</p>
        <textarea class="es-codigo" readonly rows="2">${esc(MP.codigoDoEstilo(e))}</textarea>
        <div class="es-linha"><button type="button" class="botao vazado pequeno" data-es-copiar>Copiar código</button></div>
        <textarea name="colado" rows="2" placeholder="Cole aqui um código PT1:…"></textarea>
        <div class="es-linha"><button type="button" class="botao vazado pequeno" data-es-colar>Aplicar o código colado</button>${S.estiloMensagem ? `<span class="nota alerta">${esc(S.estiloMensagem)}</span>` : ''}</div></section>
      <div class="nota-janela-acoes"><button class="botao vazado" type="button" data-es-mesa${proprio ? '' : ' disabled'} title="Esquece o seu estilo e usa o do mestre">Voltar ao padrão da mesa</button>
        ${gm() ? '<button class="botao vazado" type="button" data-es-definir title="Quem não mudou o próprio estilo passa a ver este">Usar como padrão da mesa</button>' : ''}<button class="botao" type="button" data-es-fechar>Fechar</button></div>
    </form>`;
    janela.hidden = false;
    janela.scrollTop = rolagem;
  }
  // Os campos para o rascunho: arrastando, só a prévia (o painel muda na hora); soltando, salva.
  function lerEstilo(salvar) {
    const form = $('#estilo-janela form');
    if (!form || !S.estiloRascunho) return;
    const dados = new FormData(form);
    const ocultos = [...Object.keys(MP.SECOES), ...Object.keys(MP.PECAS)].filter(chave => form.querySelector(`[name="mostrar-${chave}"]`) && !dados.get(`mostrar-${chave}`));
    const cores = ['acento', 'acento2', 'destaque', 'fundo', 'texto'];
    const mudouCor = cores.some(chave => dados.get(chave) && dados.get(chave) !== S.estiloRascunho[chave]);
    const campos = Object.fromEntries([...dados.entries()].filter(([chave]) => !chave.startsWith('mostrar-') && chave !== 'colado'));
    for (const chave of ['brilho', 'scanlines', 'animacoes', 'compacto']) campos[chave] = dados.get(chave) === 'on';
    const novo = MP.normalizarEstilo({ ...S.estiloRascunho, ...campos, ocultos, tema: mudouCor ? 'personalizado' : S.estiloRascunho.tema });
    for (const campo of form.querySelectorAll('input[type="range"]')) campo.nextElementSibling.textContent = `${campo.value}${campo.dataset.unidade}`;
    const redesenhar = novo.posicao !== S.estiloRascunho.posicao || novo.tema !== S.estiloRascunho.tema;
    S.estiloRascunho = novo;
    S.estiloPrevia = novo;
    renderPainelTatico();
    if (!salvar) return;
    salvarEstilo(novo);
    S.estiloPrevia = novo;
    if (redesenhar) renderEstiloJanela();
  }
  function trocarEstilo(mudanca) {
    S.estiloRascunho = MP.normalizarEstilo({ ...S.estiloRascunho, ...mudanca });
    salvarEstilo(S.estiloRascunho);
    S.estiloPrevia = S.estiloRascunho;
    renderEstiloJanela();
  }
  const estiloJanela = $('#estilo-janela');
  estiloJanela.addEventListener('input', event => { if (event.target.name !== 'colado' && event.target.name !== 'passosHp') lerEstilo(false); });
  estiloJanela.addEventListener('change', event => { if (event.target.name !== 'colado') lerEstilo(true); });
  estiloJanela.addEventListener('submit', event => event.preventDefault());
  estiloJanela.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); fecharEstilo(); } });
  estiloJanela.addEventListener('click', event => {
    const botao = event.target.closest('button');
    if (!botao || !S.estiloRascunho) return;
    if (botao.hasAttribute('data-es-fechar')) { fecharEstilo(); return; }
    if (botao.dataset.esTema) { S.estiloRascunho = MP.aplicarTema(S.estiloRascunho, botao.dataset.esTema); trocarEstilo({}); return; }
    const mover = (secao, passo) => {
      const lista = [...S.estiloRascunho.secoes];
      const i = lista.indexOf(secao);
      const j = i + passo;
      if (i < 0 || j < 0 || j >= lista.length) return;
      [lista[i], lista[j]] = [lista[j], lista[i]];
      trocarEstilo({ secoes: lista });
    };
    if (botao.dataset.esSubir) { mover(botao.dataset.esSubir, -1); return; }
    if (botao.dataset.esDescer) { mover(botao.dataset.esDescer, 1); return; }
    if (botao.hasAttribute('data-es-base')) { trocarEstilo({ posicao: 'base', x: null, y: null }); return; }
    if (botao.hasAttribute('data-es-copiar')) {
      const codigo = MP.codigoDoEstilo(S.estiloRascunho);
      const campo = estiloJanela.querySelector('.es-codigo');
      (navigator.clipboard ? navigator.clipboard.writeText(codigo) : Promise.reject()).then(() => aviso('Código do estilo copiado.')).catch(() => { campo.select(); aviso('Selecionei o código: copie com Ctrl+C.'); });
      return;
    }
    if (botao.hasAttribute('data-es-colar')) {
      try {
        S.estiloRascunho = MP.lerCodigo(estiloJanela.querySelector('[name="colado"]').value, S.estiloRascunho);
        S.estiloMensagem = '';
        trocarEstilo({});
        aviso('Estilo aplicado.');
      } catch (error) { S.estiloMensagem = error.message; renderEstiloJanela(); }
      return;
    }
    if (botao.hasAttribute('data-es-mesa')) {
      store.set('painel:estilo', '');
      S.estiloRascunho = MP.normalizarEstilo(null, S.estiloDaMesa);
      S.estiloPrevia = null;
      renderPainelTatico();
      renderEstiloJanela();
      return;
    }
    if (botao.hasAttribute('data-es-definir') && gm()) op('painel.estiloDaMesa', { estilo: S.estiloRascunho }).then(() => aviso('Este é o estilo padrão da mesa agora (para quem não mudou o próprio).')).catch(() => {});
  });
  function receberEstiloDaMesa(data) {
    S.estiloDaMesa = data && data.estilo ? data.estilo : null;
    renderPainelTatico();
  }

  // Arrastar o painel pela alça: ele passa para a posição livre e grava onde ficou. Dois cliques voltam para a base.
  $('#painel-tatico').addEventListener('pointerdown', event => {
    const alca = event.target.closest('.pt-alca');
    if (!alca || event.button !== 0) return;
    event.preventDefault();
    const el = $('#painel-tatico');
    const palco = el.offsetParent.getBoundingClientRect();
    const caixa = el.getBoundingClientRect();
    const inicio = { x: event.clientX, y: event.clientY, esquerda: caixa.left - palco.left, topo: caixa.top - palco.top };
    el.classList.add('pt-arrastando');
    const mover = ev => {
      el.classList.remove('pt-posicao-base');
      el.classList.add('pt-posicao-livre');
      el.style.left = `${inicio.esquerda + ev.clientX - inicio.x}px`;
      el.style.top = `${inicio.topo + ev.clientY - inicio.y}px`;
      el.style.bottom = 'auto';
    };
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      el.classList.remove('pt-arrastando');
      const agora = el.getBoundingClientRect();
      if (Math.abs(agora.left - caixa.left) < 3 && Math.abs(agora.top - caixa.top) < 3) { posicionarPainelTatico(); return; }
      const pos = MP.dentroDaTela({ x: agora.left - palco.left, y: agora.top - palco.top, largura: agora.width, altura: agora.height, telaL: palco.width, telaA: palco.height });
      salvarEstilo({ ...estiloDoPainel(), posicao: 'livre', x: pos.x, y: pos.y });
      if (S.estiloRascunho) { S.estiloRascunho = estiloDoPainel(); S.estiloPrevia = S.estiloRascunho; renderEstiloJanela(); }
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar, { once: true });
  });
  $('#painel-tatico').addEventListener('dblclick', event => {
    if (!event.target.closest('.pt-alca')) return;
    salvarEstilo({ ...estiloDoPainel(), posicao: 'base', x: null, y: null });
    if (S.estiloRascunho) { S.estiloRascunho = estiloDoPainel(); S.estiloPrevia = S.estiloRascunho; renderEstiloJanela(); }
  });

  // ---------------- Painel Tático: o painel na base da tela (M14) ----------------
  // Como o módulo do Foundry: o retrato em pé sobre a barra (um por estado de ferimento), o HP, a armadura, a
  // Humanidade, a Sorte, o Death Save, os atributos (um clique rola; a Sorte e o MOVE não), as armas (ATK abre o ataque na
  // barra; o DMG, só do mestre, rola o dano solto: o ataque já rola o dele), a iniciativa, o fim do turno, as perícias
  // (★ favoritas na barra) e o equipamento. Mostra o token fixado, o escolhido (o seu; o mestre, qualquer um) ou, sem
  // nenhum, o personagem do jogador. Shift+H recolhe e abre (o H também, menos para o mestre com um token escolhido); no celular,
  // fica recolhido (um toque abre a ficha na folha de baixo). O clique esquerdo no token abre o painel; o HUD é do botão direito.
  const ESTADO_CSS = { notWounded: 'ok', lightlyWounded: 'leve', seriouslyWounded: 'grave', mortallyWounded: 'mortal', dead: 'morto' };
  const STATS_DO_PAINEL = ['INT', 'REF', 'DEX', 'TECH', 'COOL', 'WILL', 'LUCK', 'MOVE', 'BODY', 'EMP'];
  const NOME_DO_USO_CURTO = { equipado: 'Equipado', carregando: 'Carregado', guardado: 'Guardado' };
  const sinalDe = n => (n > 0 ? `+${n}` : String(n).replace('-', '−'));
  const painelRecolhido = () => celular() || store.get('painel:recolhido') === '1';
  // Como o Painel Tático do Foundry: o token escolhido (o clique nele) abre o painel inteiro, embaixo, com tudo. Sem token
  // escolhido, o painel fica numa linha de 56 px (a onda 3 da rodada 2): o retrato, o nome, o HP, a armadura, a Sorte, a
  // arma com a munição, Atacar e Rolar. O ▴ fixa o inteiro e o ▾ fixa a linha (lembrado no aparelho; o Restaurar o padrão
  // volta ao automático).
  const painelEmLinha = d => {
    const escolha = store.get('painel:linha');
    if (escolha === '1' || escolha === '0') return escolha === '1';
    return !(d && d.token && (d.token.id === S.selecionado || d.token.id === S.painel.fixo));
  };
  const favoritasDe = id => { try { return JSON.parse(store.get(`painel:favoritas:${id}`) || '[]'); } catch { return []; } };
  // Quem aparece: o fixado, o token escolhido (o seu; o mestre, qualquer personagem ou NPC) ou o personagem do jogador.
  function quemNoPainel() {
    const podeVer = token => Boolean(token) && token.tipo !== 'livre' && (gm() || token.meu);
    const comFicha = token => ({ token, ficha: token.personagem ? cartaoDe(token) : null });
    if (S.painel.fixo) {
      const fixo = S.tokens.get(S.painel.fixo);
      if (podeVer(fixo)) return comFicha(fixo);
      S.painel.fixo = null;
    }
    const escolhido = S.selecionado && S.tokens.get(S.selecionado);
    if (podeVer(escolhido)) return comFicha(escolhido);
    if (gm()) return null;
    const meu = [...S.tokens.values()].find(token => token.meu && token.tipo === 'pj');
    if (meu) return comFicha(meu);
    return S.meus[0] ? { token: null, ficha: S.meus[0] } : null;
  }
  // O que o painel desenha, do token (o que a mesa sabe agora) e da ficha (os números da ficha de jogo).
  function dadosDoPainel({ token, ficha }) {
    const jogo = (ficha && ficha.jogo) || {};
    const estado = token ? MP.estadoDoRetrato({ estado: token.estado, morto: token.morto }) : estadoDoPersonagem(ficha);
    return {
      id: token ? token.id : `personagem:${ficha.id}`, token, ficha, estado,
      nome: token ? token.nome : ficha.nome, sub: ficha && ficha.apelido && ficha.apelido !== (token ? token.nome : ficha.nome) ? `“${ficha.apelido}”` : token && token.tipo === 'npc' ? 'NPC' : '',
      hp: token ? token.hp : ficha.hp, mexeHp: Boolean(token) && (gm() || token.meu),
      sp: (token && token.sp) || jogo.sp || null, humanidade: jogo.humanidade || null, sorte: (token && token.sorte) || jogo.sorte || null,
      deathSave: token ? Number(token.deathSave) || 0 : 0,
      stats: ficha ? ficha.stats || {} : (token && token.stats) || {},
      armas: (token && token.armas) || [], pericias: ficha ? ficha.pericias || [] : (token && token.pericias) || [],
      itens: (jogo.itens || []).filter(item => item.tipo !== 'municao'), reputacao: Number(jogo.reputacao) || 0,
      retrato: ficha ? ficha.painel : null, reserva: token ? token.imagem : ficha.retrato,
      origem: token ? { token: token.id } : { personagem: ficha.id }
    };
  }
  const meuTurno = token => Boolean(token && S.combate && S.combate.vez === token.id);
  // O painel mostra este token, aberto? (o HUD junto do token some.)
  const painelMostra = id => Boolean(S.painel.mostra) && S.painel.mostra === id && !painelRecolhido();

  function renderPainelTatico() {
    const el = $('#painel-tatico');
    if (S.painel.segurando) { S.painel.pendente = true; return; }
    S.painel.pendente = false;
    const estilo = estiloDoPainel();
    const quem = S.eu ? quemNoPainel() : null;
    const d = quem ? dadosDoPainel(quem) : null;
    const antes = S.painel.mostra;
    S.painel.mostra = d ? d.id : null;
    if (!d) {
      renderDock(null);
      el.innerHTML = '';
      el.className = 'pt-vazio';
      document.body.style.setProperty('--painel-alto', '0px');
      document.body.style.setProperty('--painel-topo', '0px');
      if (S.painelAlto) { S.painelAlto = 0; if (S.enquadrada) enquadrar(); }
      if (antes) renderHud();
      if (ganchos.macros) ganchos.macros();
      return;
    }
    const recolhido = painelRecolhido();
    const vista = vistaDoRetrato(d.retrato, d.estado, d.reserva, estilo.efeitos);
    renderDock(d, vista);
    const marca = `${d.id}|${vista.src}|${vista.estado}`;
    const trocou = Boolean(S.painel.ultimoRetrato) && S.painel.ultimoRetrato !== marca;
    S.painel.ultimoRetrato = marca;
    const foco = document.activeElement && el.contains(document.activeElement) && document.activeElement.dataset.foco ? document.activeElement.dataset.foco : null;
    const linha = !recolhido && painelEmLinha(d);
    el.innerHTML = recolhido ? htmlDoPainelRecolhido(d, vista) : linha ? htmlDoPainelLinha(d, vista) : htmlDoPainel(d, vista, estilo, trocou);
    for (const [chave, valor] of Object.entries(MP.variaveisDoEstilo(estilo))) el.style.setProperty(chave, valor);
    el.className = [...MP.classesDoEstilo(estilo), `pt-ferimento-${ESTADO_CSS[d.estado]}`, ...(recolhido ? ['pt-recolhido'] : []), ...(linha ? ['pt-em-linha'] : []), ...(meuTurno(d.token) ? ['pt-meu-turno'] : [])].join(' ');
    if (foco) { const campo = el.querySelector(`[data-foco="${foco}"]`); if (campo) { campo.focus(); if (campo.type === 'search') campo.setSelectionRange(campo.value.length, campo.value.length); } }
    if (S.painel.busca) filtrarPericiasDoPainel();
    posicionarPainelTatico();
    if (antes !== S.painel.mostra) renderHud();
  }
  // No meio da área livre do mapa (entre as ferramentas e a barra), na base. O chat do canto e os avisos sobem.
  function posicionarPainelTatico() {
    const el = $('#painel-tatico');
    if (!S.painel.mostra) return;
    const tela = canvas.getBoundingClientRect();
    const ferramentas = $('#ferramentas').offsetParent ? $('#ferramentas').getBoundingClientRect().right - tela.left : 0;
    const zoom = $('#zoom');
    // O zoom fica embaixo, à direita: o painel se centra no que sobra entre as ferramentas e ele.
    const barra = Math.min(!celular() && $('#painel').offsetParent ? $('#painel').getBoundingClientRect().left - tela.left : canvas.clientWidth,
      zoom && zoom.offsetParent ? zoom.getBoundingClientRect().left - tela.left - 8 : canvas.clientWidth);
    const estilo = estiloDoPainel();
    el.style.setProperty('--pt-largura-max', `${Math.max(360, Math.floor((barra - ferramentas - 24) / (estilo.escala / 100)))}px`);
    // Numa linha só, como no Foundry; sem largura para ela (o que passa da largura máxima), as duas linhas.
    const corpo = el.querySelector('.pt-barra > .pt-corpo');
    el.classList.remove('pt-duas-linhas');
    if (corpo && corpo.scrollWidth > corpo.clientWidth + 1) el.classList.add('pt-duas-linhas');
    // Onde o jogador arrastou (dentro do mapa), ou na base, no meio da área livre.
    if (estilo.posicao === 'livre' && estilo.x !== null && estilo.y !== null) {
      const caixa = el.getBoundingClientRect();
      const pos = MP.dentroDaTela({ x: estilo.x, y: estilo.y, largura: caixa.width || 400, altura: caixa.height || 120, telaL: canvas.clientWidth, telaA: canvas.clientHeight });
      Object.assign(el.style, { left: `${pos.x}px`, top: `${pos.y}px`, bottom: 'auto' });
    } else {
      Object.assign(el.style, { left: `${Math.round((ferramentas + barra) / 2)}px`, top: '', bottom: '' });
      // Largo a ponto de cobrir quem está na mesa (embaixo, à esquerda): sobe acima dele.
      const rodape = $('#rodape').getBoundingClientRect();
      if (rodape.height && el.getBoundingClientRect().left < rodape.right + 8) el.style.bottom = `${estilo.base + Math.round(rodape.height) + 8}px`;
    }
    const topo = estilo.posicao === 'livre' ? 0 : Math.round(canvas.getBoundingClientRect().bottom - el.getBoundingClientRect().top);
    const alto = painelRecolhido() || estilo.posicao === 'livre' ? 0 : Math.round(el.getBoundingClientRect().height) + estilo.base + 8;
    document.body.style.setProperty('--painel-alto', `${alto}px`);
    // Abriu, fechou ou mudou de tamanho: enquanto ninguém mexeu na vista, a cena continua inteira no que sobra.
    const mudou = Math.abs((S.painelAlto || 0) - alto) > 4;
    S.painelAlto = alto;
    if (mudou && S.enquadrada) { enquadrar(); redesenhar(); }
    // O topo dele, mesmo recolhido: o que fica por cima, no meio (os itens ao alcance).
    document.body.style.setProperty('--painel-topo', `${topo}px`);
    if (ganchos.macros) ganchos.macros({ topo, meio: estilo.posicao === 'livre' ? null : parseFloat(el.style.left) });
  }
  window.addEventListener('resize', () => posicionarPainelTatico());

  function htmlDoPainelRecolhido(d, vista) {
    const hp = d.hp ? `${d.hp.atual}/${d.hp.max}` : '';
    return `<div class="pt-casca pt-mini"><button type="button" class="pt-mini-botao" data-pt="recolher" title="${celular() ? 'Abrir a ficha' : 'Abrir o painel (Shift+H)'}">
      <span class="pt-mini-retrato">${vista.src ? `<img src="${esc(vista.src)}" alt="">` : esc(initials(d.nome))}</span>
      <span class="pt-mini-nome">${esc(d.nome)}</span>${hp ? `<span class="pt-mini-hp pt-estado-${ESTADO_CSS[d.estado]}">${ICONE.coracao} ${hp}</span>` : ''}<span class="pt-seta">▲</span></button></div>`;
  }
  // O dock do celular: o seu personagem (o retrato e o HP); o toque abre a ficha na folha de baixo.
  function renderDock(d, vista) {
    const lugar = $('#dock-painel');
    if (!d) { lugar.innerHTML = ''; return; }
    const hp = d.hp ? `${d.hp.atual}/${d.hp.max}` : '';
    lugar.innerHTML = `<button type="button" class="dock-ficha" data-dock="ficha" title="Abrir a ficha"><span class="dock-retrato">${vista && vista.src ? `<img src="${esc(vista.src)}" alt="">` : esc(initials(d.nome))}</span><span class="dock-nome">${esc(d.nome)}</span>${hp ? `<b class="pt-estado-${ESTADO_CSS[d.estado]}">${hp}</b>` : ''}</button>`;
  }
  $('#dock').addEventListener('click', event => {
    const botao = event.target.closest('button');
    if (!botao) return;
    const mais = $('#dock-mais');
    const fecharMais = () => { mais.hidden = true; $('[data-dock="mais"]').setAttribute('aria-expanded', 'false'); };
    if (botao.dataset.dock === 'mais') { mais.hidden = !mais.hidden; botao.setAttribute('aria-expanded', String(!mais.hidden)); return; }
    fecharMais();
    if (botao.dataset.dock === 'ficha') { const quem = quemNoPainel(); const d = quem && dadosDoPainel(quem); if (d && d.token) selecionar(d.token.id); abrirCartaoNaBarra(); return; }
    if (botao.dataset.dock === 'chat' || botao.dataset.dock === 'rolar') { abrirAba('rolagens'); abrirPainel(true); if (botao.dataset.dock === 'rolar') bandejaAberta(true); return; }
    if (botao.dataset.dockFerramenta) escolherFerramenta(botao.dataset.dockFerramenta);
    if (botao.dataset.dockAcao === 'centralizar') enquadrar();
    if (botao.dataset.dockAcao === 'meu-token') irAoMeuToken();
  });
  // A bolinha do Chat no dock segue a da aba.
  new MutationObserver(() => {
    const selo = $('#chat-selo');
    $('#dock-selo').hidden = selo.hidden;
    $('#dock-selo').classList.toggle('agora', selo.classList.contains('agora'));
  }).observe($('#chat-selo'), { attributes: true, attributeFilter: ['hidden', 'class'] });
  function htmlDoPainelLinha(d, vista) {
    const hp = d.hp && d.hp.max ? d.hp : null;
    const parte = hp ? Math.max(0, Math.min(100, Math.round((hp.atual / hp.max) * 100))) : 0;
    const sp = d.sp && d.sp.corpo && d.sp.corpo.max ? d.sp.corpo : null;
    const sorte = d.sorte && d.sorte.max ? d.sorte : null;
    const armada = sorte ? sorteArmada(d) : 0;
    const pips = sorte ? Array.from({ length: Math.min(sorte.max, 10) }, (_, i) => `<i class="${i < sorte.atual ? 'cheio' : ''}${i < armada ? ' armado' : ''}"></i>`).join('') : '';
    const arma = d.token ? d.armas[0] : null;
    const pente = arma && arma.pente && arma.pente.max ? arma.pente : null;
    const podeAgir = d.mexeHp && d.token && !d.token.morto;
    return `<div class="pt-casca pt-uma-linha">
      <button type="button" class="pt-ul-retrato" data-pt="ficha" title="Abrir a ficha">${vista.src ? `<img src="${esc(vista.src)}" alt="">` : esc(initials(d.nome))}</button>
      <span class="pt-ul-nome" title="${esc(d.nome)}">${esc(d.nome)}</span>
      ${hp ? `<span class="pt-ul-hp pt-estado-${ESTADO_CSS[d.estado]}" title="HP · ${esc(vista.nomeDoEstado)}"><span class="pt-ul-barra"><i style="width:${parte}%"></i></span><b>${hp.atual}/${hp.max}</b></span>` : ''}
      ${sp ? `<span class="pt-ul-sp" title="SP da armadura no corpo">SP ${sp.atual}</span>` : ''}
      ${sorte ? `<button type="button" class="pt-ul-sorte" data-pt="sorte" title="Sorte ${sorte.atual}/${sorte.max}${armada ? ` · ${armada} no próximo teste` : ' · clique: soma um ponto ao próximo teste'}" aria-label="Sorte ${sorte.atual} de ${sorte.max}">${pips}</button>` : ''}
      ${arma ? `<span class="pt-ul-arma" title="${esc(arma.nome)}${arma.dano ? ` · ${esc(arma.dano)}` : ''}">${esc(arma.nome)}${pente ? ` <b class="${pente.atual === 0 ? 'pt-sem-bala' : ''}">${pente.atual}/${pente.max}</b>` : ''}</span>` : ''}
      ${arma && pente && pente.atual === 0 && podeAgir ? `<button type="button" class="pt-ul-botao" data-pt="recarregar" data-arma="${esc(arma.id)}" title="Recarregar">↻</button>` : ''}
      ${arma && podeAgir ? `<button type="button" class="pt-ul-botao pt-ul-atacar" data-pt="atacar" data-arma="${esc(arma.id)}" title="Atacar com ${esc(arma.nome)}">Atacar</button>` : ''}
      ${d.token && d.mexeHp ? '<button type="button" class="pt-ul-botao" data-pt="rolar" title="A bandeja de rolagem">Rolar</button>' : ''}
      ${meuTurno(d.token) && (gm() || d.token.meu) ? '<button type="button" class="pt-ul-botao pt-ul-turno" data-pt="fimDoTurno" title="Passar a vez (.)">Fim do turno</button>' : ''}
      <button type="button" class="pt-ul-seta" data-pt="expandir" title="Abrir o painel inteiro (Shift+H recolhe)" aria-label="Abrir o painel inteiro">▴</button>
    </div>`;
  }
  function htmlDoPainel(d, vista, estilo, trocou) {
    const mostra = chave => !estilo.ocultos.includes(chave);
    const desenhos = { vitais: () => vitaisDoPainel(d, estilo, mostra), atributos: () => atributosDoPainel(d), armas: () => armasDoPainel(d), acoes: () => acoesDoPainel(d) };
    const secoes = estilo.secoes.filter(mostra).map(chave => desenhos[chave]()).filter(Boolean).join('');
    const livre = vista.modo === 'livre';
    const retrato = htmlDoRetrato(vista, { trocou, nome: d.nome });
    return `<div class="pt-casca${livre ? ' pt-casca-livre' : ''}">
      ${livre ? `${retrato}<button type="button" class="pt-retrato-alvo" data-pt="ficha" title="${esc(vista.nomeDoEstado)} · clique: a ficha · botão direito: o retrato"></button>` : ''}
      <div class="pt-barra">
        ${topoDoPainel(d, vista, mostra)}
        <div class="pt-corpo">
          ${livre ? '' : `<button type="button" class="pt-moldura-caixa" data-pt="ficha" title="Clique: a ficha · botão direito: o retrato">${retrato}</button>`}
          ${secoes}
        </div>
        ${mostra('favoritos') ? favoritasDoPainel(d) : ''}
      </div>
      ${S.painel.aberto ? subpainelDoPainel(d, S.painel.aberto) : ''}
    </div>`;
  }
  function topoDoPainel(d, vista, mostra) {
    const selos = [];
    if (meuTurno(d.token)) selos.push('<span class="pt-selo pt-selo-turno">▶ Seu turno</span>');
    // A iniciativa no combate: um selo no topo, como no Foundry (não ocupa o lugar de uma ação).
    const naOrdem = d.token && S.combate && S.combate.ordem ? S.combate.ordem.find(item => item.token === d.token.id) : null;
    if (naOrdem) selos.push(`<span class="pt-selo pt-selo-inic pt-iniciativa" title="A iniciativa no combate">${ICONE.raio}Inic. ${naOrdem.iniciativa ?? '—'}</span>`);
    if (d.token && d.token.suprimido) selos.push('<span class="pt-selo pt-selo-alerta" title="Suprimido: sai no fim do seu próximo turno.">Suprimido</span>');
    // A luta (M9b): caído, inconsciente e o agarrão.
    if (d.token && d.token.caido) selos.push('<span class="pt-selo pt-selo-alerta" title="Caído: levante-se (uma Ação) antes de andar.">Caído</span>');
    if (d.token && d.token.inconsciente) selos.push('<span class="pt-selo pt-selo-alerta" title="Inconsciente: não age nem esquiva.">Inconsciente</span>');
    if (d.token && d.token.agarrao) selos.push(`<span class="pt-selo pt-selo-alerta" title="${esc(textoDoAgarrao(d.token))}: −2 em todas as ações.">${d.token.agarrao.papel === 'agarrando' ? 'Agarrando' : 'Agarrado'}</span>`);
    const ferramenta = (acao, titulo, icone, ativa = false) => `<button type="button" class="${ativa ? 'pt-ativa' : ''}" data-pt="${acao}" title="${esc(titulo)}" aria-label="${esc(titulo)}">${icone}</button>`;
    return `<header class="pt-topo">
      <span class="pt-alca" title="Arraste para mover · dois cliques: de volta à base" aria-hidden="true">⋮⋮</span>
      ${mostra('identidade') ? `<button type="button" class="pt-nome" data-pt="ficha" title="Abrir a ficha">${esc(d.nome)}</button>${d.sub ? `<span class="pt-sub">${esc(d.sub)}</span>` : ''}` : ''}
      <span class="pt-estado pt-estado-${ESTADO_CSS[d.estado]}">${esc(vista.nomeDoEstado)}</span>
      ${selos.join('')}
      <span class="pt-ferramentas">
        ${d.token ? ferramenta('fixar', S.painel.fixo ? 'Soltar: o painel volta a seguir o token escolhido' : 'Fixar este personagem no painel', ICONE.alfinete, Boolean(S.painel.fixo)) : ''}
        ${d.ficha ? ferramenta('retrato', 'Retrato de cada estado', ICONE.retrato) : ''}
        ${ferramenta('estilo', 'Estilo do painel', ICONE.paleta, Boolean(S.estiloRascunho))}
        ${ferramenta('linha', 'Numa linha: só o que se usa a toda hora', '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="14" width="18" height="6" rx="1"/><path d="M12 3v7M9 7l3 3 3-3"/></svg>')}
        ${ferramenta('recolher', 'Recolher (Shift+H)', '▼')}
      </span>
    </header>`;
  }
  function vitaisDoPainel(d, estilo, mostra) {
    const fichas = [];
    const ficha = ({ rotulo, dica, valor, max, classe = '', acao = '', icone = '' }) => `<${acao ? 'button type="button"' : 'div'} class="pt-ficha ${classe}"${acao ? ` data-pt="${acao}"` : ''} title="${esc(dica)}">${icone ? `<span class="pt-ficha-icone">${ICONE[icone]}</span>` : ''}<small>${rotulo}</small><span class="pt-ficha-valor">${valor}${max !== undefined ? `<em>/${max}</em>` : ''}</span></${acao ? 'button' : 'div'}>`;
    if (mostra('armadura') && d.sp) {
      for (const [local, rotulo, nome, icone] of [['cabeca', 'SP cab.', 'na cabeça', 'capacete'], ['corpo', 'SP corpo', 'no corpo', 'colete']]) {
        const sp = d.sp[local];
        fichas.push(sp && sp.max ? ficha({ rotulo, icone, dica: `SP da armadura ${nome}`, valor: sp.atual, max: sp.max, classe: sp.atual < sp.max ? 'pt-gasta' : '' }) : ficha({ rotulo, icone, dica: `Sem armadura ${nome}`, valor: '–', classe: 'pt-sem' }));
      }
    }
    if (mostra('humanidade') && d.humanidade) {
      const baixa = d.humanidade.atual <= Math.max(1, Math.floor(d.humanidade.max / 4));
      fichas.push(ficha({ rotulo: 'HUM', icone: 'cerebro', dica: baixa ? 'Humanidade baixa: risco de ciberpsicose' : 'Humanidade', valor: d.humanidade.atual, max: d.humanidade.max, classe: baixa ? 'pt-alerta' : '' }));
    }
    // A Sorte armada: cada clique soma 1 ponto ao próximo teste ou ataque pelo painel (volta a 0 depois do máximo).
    if (mostra('sorte') && d.sorte && d.sorte.max) {
      const armada = sorteArmada(d);
      const pode = d.mexeHp && d.token && d.sorte.atual > 0;
      fichas.push(ficha({ rotulo: armada ? `Sorte +${armada}` : 'Sorte', icone: 'estrela', dica: pode ? `Sorte: clique para somar 1 ponto ao próximo teste ou ataque daqui${armada ? ` (armada: +${armada})` : ''}` : 'Sorte: os pontos somam a um teste', valor: d.sorte.atual, max: d.sorte.max, classe: armada ? 'pt-armada' : '', acao: pode ? 'sorte' : '' }));
    }
    const mortal = d.hp && d.hp.atual < 1 && d.estado !== 'dead';
    if (mostra('deathSave') && d.token && d.hp) fichas.push(ficha({ rotulo: 'Death Save', icone: 'caveira', dica: mortal ? `Death Save: role menos que o BODY com a penalidade ${d.deathSave}. Clique: rolar` : `Penalidade do Death Save: ${d.deathSave}`, valor: d.deathSave, classe: `pt-death${mortal ? ' pt-pulsa' : ''}`, acao: mortal && d.mexeHp ? 'deathsave' : '' }));
    let hp = '';
    if (d.hp && d.hp.max) {
      const pct = Math.round((Math.max(0, d.hp.atual) / Math.max(1, d.hp.max)) * 100);
      const grave = Math.round((Math.ceil(d.hp.max / 2) / Math.max(1, d.hp.max)) * 100);
      const passos = d.mexeHp ? MP.passosDeHp(estilo.passosHp) : [];
      const botao = n => `<button type="button" class="pt-passo ${n < 0 ? 'pt-menos' : 'pt-mais'}" data-pt="hp" data-valor="${n}">${sinalDe(n)}</button>`;
      hp = `<div class="pt-hp">${passos.filter(n => n < 0).map(botao).join('')}
        <div class="pt-hp-barra" title="${d.mexeHp ? 'HP · a roda do mouse soma ±1 (Shift: ±5)' : 'HP'}">
          <div class="pt-hp-cheio" style="width: ${pct}%"></div><div class="pt-hp-marca" style="left: ${grave}%"></div>
          <span class="pt-hp-texto">${ICONE.coracao}${d.mexeHp ? `<input class="pt-hp-campo" data-foco="hp" type="text" inputmode="numeric" value="${d.hp.atual}" aria-label="HP">` : `<b>${d.hp.atual}</b>`}<em>/ ${d.hp.max}</em></span>
        </div>${passos.filter(n => n > 0).map(botao).join('')}</div>`;
    }
    if (!hp && !fichas.length) return '';
    return `<section class="pt-secao pt-vitais">${hp}${fichas.length ? `<div class="pt-fichas">${fichas.join('')}</div>` : ''}</section>`;
  }
  function atributosDoPainel(d) {
    const stats = STATS_DO_PAINEL.filter(stat => d.stats[stat] !== undefined && d.stats[stat] !== null);
    if (!stats.length) return '';
    // A Sorte e o MOVE não se rolam (a Sorte são pontos que se somam a um teste; o MOVE é o deslocamento): só o valor.
    const fixo = stat => `<span class="pt-stat pt-stat-fixo" title="${stat === 'LUCK' ? 'Sorte: os pontos somam a um teste (o campo Sorte)' : 'Movimento: não se rola'}"><small>${stat}</small><b>${d.stats[stat]}</b></span>`;
    return `<section class="pt-secao pt-atributos"><div class="pt-grade-stats">${stats.map(stat => (stat === 'LUCK' || stat === 'MOVE' ? fixo(stat) : `<button type="button" class="pt-stat" data-pt="atributo" data-stat="${stat}" title="Rolar ${stat} + 1d10"><small>${stat}</small><b>${d.stats[stat]}</b></button>`)).join('')}</div></section>`;
  }
  function armasDoPainel(d) {
    if (!d.token) return '';
    const linhas = d.armas.map(arma => {
      const pente = arma.pente && arma.pente.max ? arma.pente : null;
      const pilulas = arma.kit ? [`<span class="pt-pilula pt-classe-${esc(arma.kit.classe)}" title="${esc(DICA_2077[arma.kit.classe] || '')}">${esc(CLASSE_2077[arma.kit.classe] || arma.kit.classe)}</span>`] : [];
      return `<div class="pt-arma" data-arma="${esc(arma.id)}">
        <div class="pt-arma-info">
          <span class="pt-arma-nome" title="${esc(arma.nome)}">${esc(arma.nome)}</span>
          <span class="pt-arma-sub">${esc(arma.dano || '')}${arma.cdt ? ` · CdT ${arma.cdt}` : ''}${pente ? ` · <span class="${pente.atual === 0 ? 'pt-sem-bala' : ''}" title="${esc(arma.municao || 'Sem munição carregada')}">${pente.atual}/${pente.max}</span>` : ''}</span>
          ${pilulas.length ? `<span class="pt-pilulas">${pilulas.join('')}</span>` : ''}
        </div>
        <div class="pt-arma-botoes">
          ${pente && d.mexeHp ? `<button type="button" class="pt-icone" data-pt="recarregar" data-arma="${esc(arma.id)}" title="Recarregar" aria-label="Recarregar ${esc(arma.nome)}">↻</button>` : ''}
          ${d.mexeHp && !d.token.morto ? `<button type="button" class="pt-atk" data-pt="atacar" data-arma="${esc(arma.id)}" title="Atacar: o ataque abre na barra">ATK</button>` : ''}
          ${arma.dano && gm() ? `<button type="button" class="pt-dmg" data-pt="dano" data-arma="${esc(arma.id)}" title="Rolar o dano (${esc(arma.dano)})">DMG</button>` : ''}
        </div>
      </div>`;
    }).join('');
    return `<section class="pt-secao pt-armas">
      <header class="pt-armas-topo"><span class="pt-titulo">Armas</span>${d.ficha && d.itens.length && d.mexeHp ? `<button type="button" class="pt-icone" data-pt="painel" data-painel="equipamento" title="Equipar e guardar" aria-label="Equipar e guardar">${ICONE.chave}</button>` : ''}</header>
      <div class="pt-lista-armas">${linhas || '<p class="pt-vazio-texto">Nenhuma arma à mão.</p>'}</div>
    </section>`;
  }
  function acoesDoPainel(d) {
    const botao = (acao, rotulo, titulo, { painel = '', classe = '', icone = '' } = {}) => `<button type="button" class="pt-acao ${classe}${painel && painel === S.painel.aberto ? ' pt-ativa' : ''}" data-pt="${acao}"${painel ? ` data-painel="${painel}"` : ''} title="${esc(titulo)}">${icone ? ICONE[icone] : ''}<span>${rotulo}</span></button>`;
    // A iniciativa fica no topo (um selo); aqui, só o Pôr no combate de quem ainda não entrou.
    const entrada = d.token && S.combate && S.combate.ordem ? S.combate.ordem.find(item => item.token === d.token.id) : null;
    const partes = [];
    if (!entrada && gm() && d.token && S.combate) partes.push(botao('combate', 'Pôr no combate', 'Entra no combate com REF + 1d10', { icone: 'raio' }));
    if (meuTurno(d.token) && (gm() || d.token.meu)) partes.push(botao('fimDoTurno', 'Fim do turno', 'Passar a vez', { classe: 'pt-turno' }));
    if (d.stats.COOL !== undefined) partes.push(botao('facedown', 'Facedown', `Encarada: COOL + Reputação (${d.reputacao}) + 1d10`, { icone: 'pessoa' }));
    if (d.pericias.length) partes.push(botao('painel', 'Perícias', 'Todas as perícias (★ favorita fica no painel)', { painel: 'pericias', icone: 'lista' }));
    if (d.token && d.mexeHp) partes.push(botao('rolar', 'Rolar', 'A bandeja de dados, com este token', { icone: 'dado' }));
    return partes.length ? `<section class="pt-secao pt-acoes">${partes.join('')}</section>` : '';
  }
  // As perícias: a do personagem tem STAT + nível; a do NPC, a base.
  const totalDaPericia = p => (p.base !== undefined ? p.base : 0);
  const contaDaPericia = (d, p) => (p.stat ? `${p.stat} ${d.stats[p.stat] ?? 0} + ${p.nivel}` : 'base');
  function favoritasDoPainel(d) {
    const chave = d.ficha ? d.ficha.id : d.token && d.token.npc ? d.token.npc : '';
    const favoritas = favoritasDe(chave);
    const lista = d.pericias.filter(p => favoritas.includes(p.nome));
    if (!lista.length) return '';
    return `<div class="pt-favoritas">${lista.map(p => `<button type="button" class="pt-favorita" data-pt="pericia" data-pericia="${esc(p.nome)}" title="${esc(contaDaPericia(d, p))}">★ ${esc(p.pt || p.nome)}<b>${totalDaPericia(p)}</b></button>`).join('')}</div>`;
  }
  function subpainelDoPainel(d, qual) {
    const titulos = { pericias: 'Perícias', equipamento: 'Equipamento' };
    let corpo = '';
    if (qual === 'pericias') {
      const chave = d.ficha ? d.ficha.id : d.token && d.token.npc ? d.token.npc : '';
      const favoritas = favoritasDe(chave);
      corpo = [...d.pericias].sort((a, b) => (a.pt || a.nome).localeCompare(b.pt || b.nome, 'pt')).map(p => `<div class="pt-linha" data-pt="pericia" data-pericia="${esc(p.nome)}" data-busca="${esc(plain(`${p.pt || ''} ${p.nome}`))}">
          <button type="button" class="pt-estrela${favoritas.includes(p.nome) ? ' pt-ativa' : ''}" data-pt="favorita" data-pericia="${esc(p.nome)}" title="Favorita (fica no painel)" aria-label="Favorita: ${esc(p.pt || p.nome)}">★</button>
          <span class="pt-linha-nome">${esc(p.pt || p.nome)}</span><small>${esc(contaDaPericia(d, p))}</small><b>${totalDaPericia(p)}</b></div>`).join('') || '<p class="pt-vazio-texto">Sem perícias.</p>';
    } else if (qual === 'equipamento') {
      corpo = d.itens.map(item => `<div class="pt-linha pt-linha-equip"><span class="pt-linha-nome">${esc(item.nome)}</span>
          <select data-pt-uso="${esc(item.id)}" aria-label="Uso: ${esc(item.nome)}">${Object.entries(NOME_DO_USO_CURTO).map(([valor, nome]) => `<option value="${valor}"${item.uso === valor ? ' selected' : ''}>${nome}</option>`).join('')}</select></div>`).join('') || '<p class="pt-vazio-texto">Nada para equipar.</p>';
    }
    return `<div class="pt-painel pt-painel-${qual}">
      <header><span>${titulos[qual]}</span>${qual === 'pericias' ? `<input type="search" class="pt-busca" data-foco="busca" placeholder="Buscar…" value="${esc(S.painel.busca)}">` : ''}<button type="button" class="pt-icone" data-pt="fecharPainel" title="Fechar" aria-label="Fechar">×</button></header>
      <div class="pt-painel-corpo">${corpo}</div>
    </div>`;
  }
  const plain = texto => String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function filtrarPericiasDoPainel() {
    const filtro = plain(S.painel.busca.trim());
    for (const linha of $$('#painel-tatico .pt-painel-pericias .pt-linha')) linha.hidden = Boolean(filtro) && !linha.dataset.busca.includes(filtro);
  }

  // ---------------- Os cliques do painel ----------------
  function painelAberto(aberto) {
    if (celular()) return;
    store.set('painel:recolhido', aberto ? '0' : '1');
    renderPainelTatico();
    renderHud();
  }
  // A Sorte armada no painel: { token, pontos }; vale para o próximo teste ou ataque desse token.
  function sorteArmada(d) { return d.token && S.painel.sorte && S.painel.sorte.token === d.token.id ? Math.min(S.painel.sorte.pontos, d.sorte ? d.sorte.atual : 0) : 0; }
  function rolarPeloPainel(d, corpo) {
    const sorte = corpo.modo === 'teste' ? sorteArmada(d) : 0;
    op('rolar', { ...d.origem, secreta: secreta(), ...corpo, ...(sorte ? { sorte } : {}) }).then(() => { if (sorte) { S.painel.sorte = null; renderPainelTatico(); } }).catch(() => {});
  }
  $('#painel-tatico').addEventListener('click', event => {
    const alvo = event.target.closest('[data-pt]');
    if (!alvo || alvo.matches('input, select')) return;
    const quem = quemNoPainel();
    if (!quem) return;
    const d = dadosDoPainel(quem);
    const acao = alvo.dataset.pt;
    if (acao === 'recolher') {
      if (celular()) { if (d.token) selecionar(d.token.id); abrirCartaoNaBarra(); return; }
      painelAberto(painelRecolhido());
      return;
    }
    if (acao === 'expandir' || acao === 'linha') { store.set('painel:linha', acao === 'linha' ? '1' : '0'); renderPainelTatico(); renderHud(); return; }
    if (acao === 'ficha') {
      if (d.ficha && fichaPorId(d.ficha.id)) abrirFichaJanela(d.ficha.id);
      else if (d.token) { selecionar(d.token.id); abrirCartaoNaBarra(); } else abrirAba('fichas');
      return;
    }
    if (acao === 'retrato' && d.ficha) { abrirRetrato(d.ficha.id); return; }
    if (acao === 'estilo') { if (S.estiloRascunho) fecharEstilo(); else abrirEstilo(); return; }
    if (acao === 'fixar') { S.painel.fixo = S.painel.fixo ? null : d.token.id; renderPainelTatico(); return; }
    if (acao === 'painel') { S.painel.aberto = S.painel.aberto === alvo.dataset.painel ? null : alvo.dataset.painel; renderPainelTatico(); return; }
    if (acao === 'fecharPainel') { S.painel.aberto = null; renderPainelTatico(); return; }
    if (acao === 'hp' && d.token && d.hp) { op('token.editar', { token: d.token.id, hp: { atual: d.hp.atual + Number(alvo.dataset.valor), max: d.hp.max } }).catch(() => {}); return; }
    if (acao === 'deathsave') { op('deathsave', { token: d.token.id }).catch(() => {}); return; }
    if (acao === 'sorte' && d.token && d.sorte) {
      const pontos = sorteArmada(d) + 1;
      S.painel.sorte = pontos > d.sorte.atual ? null : { token: d.token.id, pontos };
      renderPainelTatico();
      return;
    }
    if (acao === 'favorita') {
      const chave = d.ficha ? d.ficha.id : d.token.npc;
      const lista = favoritasDe(chave);
      const nome = alvo.dataset.pericia;
      store.set(`painel:favoritas:${chave}`, JSON.stringify(lista.includes(nome) ? lista.filter(item => item !== nome) : [...lista, nome]));
      renderPainelTatico();
      return;
    }
    if (fazerDoPainel(d, acao, alvo.dataset)) return;
    if (acao === 'rolar') {
      if (!chatFlutua()) { abrirAba('rolagens'); abrirPainel(true); }
      $('#rolar-quem').value = `token:${d.token.id}`;
      renderPericias();
      bandejaAberta(true);
      return;
    }
    if (acao === 'combate') { op('combate.adicionar', { token: d.token.id }).catch(() => {}); return; }
    if (acao === 'fimDoTurno') op('combate.proximo', { vez: d.token.id }).catch(() => {});
  });
  // As ações que a barra de atalhos também faz (mesa-macros-tela.js). dados: { stat, pericia, expressao, arma }. Diz se fez.
  function fazerDoPainel(d, acao, dados) {
    if (acao === 'atributo') { rolarPeloPainel(d, { modo: 'teste', stat: dados.stat }); return true; }
    if (acao === 'pericia') { rolarPeloPainel(d, { modo: 'teste', pericia: dados.pericia }); return true; }
    if (acao === 'facedown') { rolarPeloPainel(d, { modo: 'teste', stat: 'COOL', mod: d.reputacao }); return true; }
    if (acao === 'dados') { rolarPeloPainel(d, { modo: 'dados', expressao: dados.expressao }); return true; }
    const arma = (d.armas || []).find(item => item.id === dados.arma);
    if (acao === 'dano' && arma) { rolarPeloPainel(d, { modo: 'dados', expressao: arma.dano }); return true; }
    if (acao === 'recarregar' && arma) {
      op('arma.recarregar', { token: d.token.id, arma: arma.id }).then(resposta => { const feito = resposta.resultado; if (feito && feito.municao) aviso(`${feito.arma}: ${feito.entrou} de ${feito.municao} no pente (sobram ${feito.sobra}).`); }).catch(() => {});
      return true;
    }
    // Atacar: o formulário do ataque na barra, com esta arma (como o HUD).
    if (acao === 'atacar' && arma) {
      selecionar(d.token.id);
      S.ataque = { token: d.token.id, arma: arma.id, modo: '', local: 'cabeca', alvo: S.ultimoAlvo.get(d.token.id) || '', mod: 0, sorte: sorteArmada(d) };
      S.painel.sorte = null;
      escolherAlvoNoMapa(false);
      abrirCartaoNaBarra();
      renderCartao();
      return true;
    }
    return false;
  }
  $('#painel-tatico').addEventListener('contextmenu', event => {
    if (!event.target.closest('.pt-retrato-alvo, .pt-moldura-caixa, .pt-mini-retrato')) return;
    const quem = quemNoPainel();
    if (!quem || !quem.ficha) return;
    event.preventDefault();
    abrirRetrato(quem.ficha.id);
  });
  // O HP: o número troca; "−5" e "+5" somam (como no HUD). A roda do mouse não mexe no HP (ela passava por cima da barra
  // rolando a página e tirava HP sem querer).
  $('#painel-tatico').addEventListener('focusin', event => { if (event.target.matches('.pt-hp-campo')) S.painel.segurando = true; });
  $('#painel-tatico').addEventListener('focusout', event => {
    if (!event.target.matches('.pt-hp-campo')) return;
    S.painel.segurando = false;
    if (S.painel.pendente) setTimeout(renderPainelTatico, 0);
  });
  $('#painel-tatico').addEventListener('change', event => {
    const campo = event.target;
    const quem = quemNoPainel();
    if (!quem) return;
    const d = dadosDoPainel(quem);
    if (campo.matches('.pt-hp-campo') && d.token && d.hp) {
      const texto = campo.value.trim().replace(/[−–]/g, '-');
      const atual = /^[+-]\d+$/.test(texto) ? d.hp.atual + Number(texto) : Number(texto);
      S.painel.segurando = false;
      if (Number.isFinite(atual)) op('token.editar', { token: d.token.id, hp: { atual, max: d.hp.max } }).catch(() => renderPainelTatico());
      else renderPainelTatico();
      return;
    }
    if (campo.dataset.ptUso && d.ficha) op('item.uso', { personagem: d.ficha.id, item: campo.dataset.ptUso, uso: campo.value }).catch(() => renderPainelTatico());
  });
  $('#painel-tatico').addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('.pt-hp-campo')) event.target.blur(); });
  $('#painel-tatico').addEventListener('input', event => { if (event.target.matches('.pt-busca')) { S.painel.busca = event.target.value; filtrarPericiasDoPainel(); } });

  // ---------------- NPCs do mestre ----------------
  // A ficha de NPC do mestre (nova, copiada de uma da wiki, ou dele): a janela sobre o mapa. O servidor confere e grava;
  // a lista volta pelo evento npcs. A janela não se redesenha enquanto está aberta (não apaga o que se digita).
  const PERICIAS_DE_ATAQUE = [['Handgun', 'Armas de uma Mão'], ['Shoulder Arms', 'Armas de Ombro'], ['Heavy Weapons', 'Armas Pesadas'], ['Autofire', 'Disparo Automático'],
    ['Archery', 'Arquearia'], ['Melee Weapon', 'Armas Brancas'], ['Brawling', 'Briga'], ['Martial Arts', 'Artes Marciais']];
  const STATS_DE_NPC = ['INT', 'REF', 'DEX', 'TECH', 'COOL', 'WILL', 'MOVE', 'BODY', 'EMP'];
  const TIPOS_DE_NPC = { pessoa: 'Pessoa', ice: 'Black ICE', veiculo: 'Veículo' };
  const NPC_NOVO = { nome: '', grupo: 'Meus NPCs', tipo: 'pessoa', hp: 30, stats: Object.fromEntries(STATS_DE_NPC.map(stat => [stat, 5])), pericias: [], armas: [], sp: { cabeca: 0, corpo: 0 }, notas: '', midia: '' };
  const urlDaMidia = midia => comCampanha(`/api/mesa/midia/${encodeURIComponent(midia)}`);
  function linhaDeArma(arma = {}) {
    const conhecida = PERICIAS_DE_ATAQUE.some(([en]) => en === arma.pericia);
    return `<li class="npc-arma" data-classe="${esc(arma.classe || '')}" data-pericia="${esc(arma.pericia || '')}">
      <input name="arma-nome" type="text" maxlength="80" placeholder="Arma" value="${esc(arma.nome || '')}" aria-label="Arma">
      <input name="arma-dano" type="text" maxlength="20" placeholder="3d6" value="${esc(arma.dano || '')}" aria-label="Dano">
      <input name="arma-cdt" type="number" min="1" max="10" value="${Number(arma.cdt) || 1}" aria-label="CdT" title="Cadência de tiro (ataques por ação)">
      <select name="arma-pericia" aria-label="Perícia">${PERICIAS_DE_ATAQUE.map(([en, pt]) => `<option value="${en}"${arma.pericia === en ? ' selected' : ''}>${pt}</option>`).join('')}${arma.pericia && !conhecida ? `<option value="${esc(arma.pericia)}" selected>${esc(arma.pericia)}</option>` : ''}</select>
      <input name="arma-nota" type="text" maxlength="120" placeholder="Nota" value="${esc(arma.nota || '')}" aria-label="Nota da arma">
      <button type="button" class="link" data-npc-tirar-arma aria-label="Tirar a arma">×</button></li>`;
  }
  function imagemDoNpc(midia) {
    return `${midia ? `<img src="${esc(urlDaMidia(midia))}" alt="">` : '<span class="nota">Sem imagem: o token mostra as iniciais.</span>'}
      <label class="botao vazado pequeno">Imagem<input type="file" accept="image/*" data-npc-imagem hidden></label>${midia ? '<button type="button" class="link" data-npc-sem-imagem>tirar</button>' : ''}`;
  }
  function abrirNpc(id) {
    S.npcEditando = id || 'novo';
    S.npcMidia = undefined;
    renderNpcJanela();
  }
  function fecharNpc() {
    S.npcEditando = null;
    const janela = $('#npc-janela');
    janela.hidden = true;
    janela.innerHTML = '';
  }
  function renderNpcJanela() {
    const janela = $('#npc-janela');
    const novo = S.npcEditando === 'novo';
    // A cópia recém-feita chega pelo evento npcs: a janela abre quando ela chegar.
    const npc = novo ? NPC_NOVO : S.meusNpcs.find(item => item.id === S.npcEditando);
    if (!gm() || !npc) { janela.hidden = true; return; }
    const grupos = [...new Set(S.npcs.map(item => item.grupo))];
    janela.innerHTML = `<form class="npc-form" novalidate>
      <div class="nota-janela-topo"><h2 id="npc-janela-titulo">${novo ? 'Novo NPC' : esc(npc.nome)}</h2><button class="nota-janela-fechar" type="button" data-npc-fechar aria-label="Fechar">×</button></div>
      <div class="form-grade npc-grade">
        <label class="inteiro">Nome <input name="nome" type="text" maxlength="40" required value="${esc(npc.nome)}" placeholder="Capanga da Maelstrom"></label>
        <label>Grupo <input name="grupo" type="text" maxlength="40" list="npc-grupos" value="${esc(npc.grupo)}"></label>
        <label>Tipo <select name="tipo">${Object.entries(TIPOS_DE_NPC).map(([valor, nome]) => `<option value="${valor}"${npc.tipo === valor ? ' selected' : ''}>${nome}</option>`).join('')}</select></label>
        <label>HP <input name="hp" type="number" min="0" max="999" value="${npc.hp}"></label>
        <label>SP cabeça <input name="sp-cabeca" type="number" min="0" max="99" value="${npc.sp.cabeca}"></label>
        <label>SP corpo <input name="sp-corpo" type="number" min="0" max="99" value="${npc.sp.corpo}"></label>
        <label>Assentos <small>(veículo)</small> <input name="assentos" type="number" min="1" max="30" value="${npc.assentos || 2}"></label>
      </div>
      <datalist id="npc-grupos">${grupos.map(grupo => `<option value="${esc(grupo)}">`).join('')}</datalist>
      <div class="npc-stats">${STATS_DE_NPC.map(stat => `<label>${stat}<input name="stat-${stat}" type="number" min="0" max="99" value="${Number(npc.stats[stat]) || 0}"></label>`).join('')}</div>
      <p class="nota">Black ICE: o SPD no REF, o REZ no HP, e ATK, DEF e PER nas perícias. Veículo: o SDP no HP e a velocidade de combate no MOVE.</p>
      <label class="campo">Perícias, com a base (STAT + nível) <textarea name="pericias" rows="3" placeholder="Armas de uma Mão 14, Evasão 12, Percepção 10">${esc(npc.pericias.map(item => `${item.pt || item.nome} ${item.base}`).join(', '))}</textarea></label>
      <div class="grupo-npc">Armas</div>
      <ul class="npc-armas">${npc.armas.map(linhaDeArma).join('')}</ul>
      <div><button type="button" class="botao vazado pequeno" data-npc-arma>+ Arma</button></div>
      <label class="campo">Notas (só você vê; vão para o token) <textarea name="notas" rows="4" maxlength="4000">${esc(npc.notas || '')}</textarea></label>
      <div class="npc-imagem">${imagemDoNpc(npc.midia)}</div>
      <div class="nota-janela-acoes"><button class="botao" type="submit">Salvar</button><button class="botao vazado" type="button" data-npc-fechar>Cancelar</button>${novo ? '' : `${htmlCopiarPara('data-npc-copiar-para', S.npcEditando)}<button class="botao vazado perigo" type="button" data-npc-apagar>Apagar</button>`}</div>
    </form>`;
    janela.hidden = false;
    janela.querySelector('[name="nome"]').focus();
  }
  // A ficha como o servidor recebe. A perícia é "nome base" (o nome em português ou em inglês).
  function npcDoFormulario(form) {
    const dados = new FormData(form);
    const pedacos = String(dados.get('pericias') || '').split(/[,;\n]+/).map(texto => texto.trim()).filter(Boolean);
    const semBase = pedacos.find(texto => !/^.*\S\s+\d{1,2}$/.test(texto));
    if (semBase) throw new Error(`Perícia sem a base: "${semBase}". Use o nome e o número, como Evasão 12.`);
    const armas = [...form.querySelectorAll('.npc-arma')].map(linha => {
      const valor = nome => linha.querySelector(`[name="${nome}"]`).value;
      const pericia = valor('arma-pericia');
      // A classe que veio do Foundry vale enquanto a perícia for a mesma.
      return { nome: valor('arma-nome').trim(), dano: valor('arma-dano').trim(), cdt: Number(valor('arma-cdt')) || 1, pericia, nota: valor('arma-nota').trim(),
        ...(linha.dataset.classe && linha.dataset.pericia === pericia ? { classe: linha.dataset.classe } : {}) };
    }).filter(arma => arma.nome);
    return {
      nome: String(dados.get('nome') || '').trim(), grupo: String(dados.get('grupo') || '').trim(), tipo: dados.get('tipo'), hp: Number(dados.get('hp')) || 0,
      stats: Object.fromEntries(STATS_DE_NPC.map(stat => [stat, Number(dados.get(`stat-${stat}`)) || 0])),
      pericias: pedacos.map(texto => texto.match(/^(.*\S)\s+(\d{1,2})$/)).map(([, nome, base]) => ({ nome, base: Number(base) })),
      armas, sp: { cabeca: Number(dados.get('sp-cabeca')) || 0, corpo: Number(dados.get('sp-corpo')) || 0 }, notas: String(dados.get('notas') || ''), assentos: Number(dados.get('assentos')) || 2,
      ...(S.npcMidia !== undefined ? { midia: S.npcMidia } : {})
    };
  }
  const npcJanela = $('#npc-janela');
  npcJanela.addEventListener('submit', event => {
    event.preventDefault();
    let npc;
    try { npc = npcDoFormulario(event.target); } catch (error) { aviso(error.message, 'erro'); return; }
    if (!npc.nome) { aviso('Dê um nome ao NPC.', 'erro'); return; }
    const id = S.npcEditando;
    op('npc.salvar', id === 'novo' ? { npc } : { id, npc }).then(() => { fecharNpc(); aviso(`${npc.nome}: ficha salva.`); }).catch(() => {});
  });
  npcJanela.addEventListener('click', event => {
    const botao = event.target.closest('button');
    if (!botao) return;
    if (botao.hasAttribute('data-npc-fechar')) fecharNpc();
    else if (botao.hasAttribute('data-npc-arma')) { npcJanela.querySelector('.npc-armas').insertAdjacentHTML('beforeend', linhaDeArma({ pericia: 'Handgun' })); npcJanela.querySelector('.npc-arma:last-child input').focus(); }
    else if (botao.hasAttribute('data-npc-tirar-arma')) botao.closest('.npc-arma').remove();
    else if (botao.hasAttribute('data-npc-sem-imagem')) { S.npcMidia = ''; npcJanela.querySelector('.npc-imagem').innerHTML = imagemDoNpc(''); }
    else if (botao.hasAttribute('data-npc-apagar')) {
      const npc = S.meusNpcs.find(item => item.id === S.npcEditando);
      if (npc && confirm(`Apagar a ficha de ${npc.nome}? Os tokens que já estão nas cenas ficam.`)) op('npc.apagar', { id: npc.id }).then(fecharNpc).catch(() => {});
    }
  });
  npcJanela.addEventListener('change', event => {
    if (event.target.matches('select[data-npc-copiar-para]')) { copiarPara(event.target); return; }
    if (!event.target.matches('[data-npc-imagem]') || !event.target.files[0]) return;
    enviarMidia(event.target.files[0]).then(({ midia }) => { S.npcMidia = midia; npcJanela.querySelector('.npc-imagem').innerHTML = imagemDoNpc(midia); }).catch(error => aviso(error.message, 'erro'));
  });
  npcJanela.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); fecharNpc(); } });
  function receberNpcs(data) {
    S.npcs = data.npcs || [];
    S.meusNpcs = data.meusNpcs || [];
    renderFichas();
    // A cópia recém-feita chegou: abre. A ficha aberta foi apagada (em outra aba): fecha.
    if (S.npcEditando && S.npcEditando !== 'novo') {
      const existe = S.meusNpcs.some(item => item.id === S.npcEditando);
      if (!existe && !npcJanela.hidden) fecharNpc();
      else if (existe && npcJanela.hidden) renderNpcJanela();
    }
  }

  // ---------------- A NET (M13) ----------------
  // A aba NET do mestre: as arquiteturas da campanha (Nova, Gerar pelas tabelas, os exemplos, Editar, Apagar). O editor
  // abre numa janela: a grade de andares (linha = andar, coluna = ramo; o andar 1 do ramo A sai do ponto de acesso), o +
  // cria, arrastar move (em cima de outro andar, os dois trocam), e o andar escolhido mostra o que há nele. A conta é a do
  // servidor (mesa-net.js).
  const NET = window.MesaNet;
  // O resumo de uma linha da arquitetura: "Senha DV 8", "Hellhound", "Efreet", "Netrunner: Spider".
  function resumoDaLinha(linha) {
    if (linha.tipo === 'ice') return NET.iceDe(linha.ice).nome;
    if (linha.tipo === 'demonio') return linha.nome || NET.demonioDe(linha.demonio).nome;
    if (linha.tipo === 'netrunner') {
      const ficha = [...S.meusNpcs, ...S.npcs].find(npc => npc.id === linha.npc);
      return `Netrunner${linha.nome || ficha ? `: ${linha.nome || ficha.nome}` : ''}`;
    }
    return `${NET.TIPOS_DE_ANDAR[linha.tipo]}${linha.dv ? ` DV ${linha.dv}` : ''}`;
  }
  function renderNetPainel() {
    const painel = $('#net-painel');
    renderNetruns();
    if (!gm()) { painel.innerHTML = ''; return; }
    // Como os diretórios do Foundry: no alto, Nova e Gerar (uma janela: as tabelas do CORE ou um exemplo); a linha abre o
    // editor; o resto (duplicar, apagar) fica no botão direito.
    const linhas = S.arquiteturas.map(arq => {
      const lida = NET.lerArquitetura(arq);
      const andares = Object.keys(lida.nos).length;
      return `<li class="dir-linha arq-linha" data-arq-linha="${esc(arq.id)}"><button class="dir-abrir" type="button" data-arq-editar="${esc(arq.id)}" title="Abre o editor. O botão direito: duplicar e apagar.">
        <span class="dir-nome"><b>${esc(arq.nome)}</b><small>${andares} ${andares === 1 ? 'andar' : 'andares'} · ${lida.colunas} ${lida.colunas === 1 ? 'ramo' : 'ramos'} · DV ${lida.dv}${arq.origem ? ' · do Foundry' : ''}</small></span></button></li>`;
    }).join('');
    painel.innerHTML = `<div class="dir-topo arq-topo"><div class="grupo-npc" title="Só você vê. Ponha um ponto de acesso no mapa pela ferramenta NET (K) e escolha nele a arquitetura.">Arquiteturas da NET</div>
        <div class="dir-acoes"><button class="botao pequeno" type="button" data-arq-nova title="O editor, com um andar">${DIR.mais}<span>Nova</span></button>
          <button class="botao vazado pequeno" type="button" data-arq-gerar-abrir title="Pelas tabelas do CORE ou um exemplo pronto">${ICONE.dado}<span>Gerar</span></button></div></div>
      <div class="dir-corpo">${linhas ? `<ul class="dir-lista arq-lista">${linhas}</ul>` : '<p class="nota dir-dica">Nenhuma arquitetura ainda. <b>Gerar</b> rola pelas tabelas do CORE ou põe um exemplo pronto. Depois, ponha um ponto de acesso no mapa pela ferramenta NET (K).</p>'}</div>`;
  }
  function gerarArquitetura(dificuldade) {
    op('arquitetura.gerar', { dificuldade })
      .then(resposta => {
        const r = resposta.resultado;
        janelas.fechar('gerar-arquitetura');
        aviso(`Gerada: ${r.total} andares.`);
        // A lista nova pode chegar antes ou depois da resposta: abre agora, ou quando ela chegar.
        if (S.arquiteturas.some(arq => arq.id === r.id)) abrirArquitetura(r.id); else S.arqAbrir = r.id;
      }).catch(() => {});
  }
  function porExemplo(exemplo) {
    if (exemplo) op('arquitetura.salvar', { arquitetura: exemplo }).then(() => { janelas.fechar('gerar-arquitetura'); aviso(`${exemplo.nome}: pronta.`); }).catch(() => {});
  }
  // A janela Gerar: as tabelas do CORE (a dificuldade) ou um dos exemplos.
  function abrirGerarArquitetura() {
    if (!gm()) return;
    const { corpo, nova } = janelas.abrir({ chave: 'gerar-arquitetura', tipo: 'gerar-arquitetura', titulo: 'Gerar arquitetura', largura: 380, altura: 300, classe: 'audio-config-janela', cor: '#b48cff' });
    if (!nova) return;
    corpo.innerHTML = `<div class="form-grade"><label class="inteiro">Pelas tabelas do CORE <select data-arq-dificuldade>${Object.entries(NET.DIFICULDADES).map(([id, nome]) => `<option value="${id}">${nome}</option>`).join('')}</select></label></div>
      <div class="config-rodape"><button class="botao pequeno principal" type="button" data-arq-gerar>Gerar</button><small>O servidor rola os andares; o editor abre com eles.</small></div>
      <div class="form-grade"><label class="inteiro">Ou um exemplo pronto <select data-arq-exemplo>${NET.EXEMPLOS.map((exemplo, i) => `<option value="${i}">${esc(exemplo.nome)}</option>`).join('')}</select></label></div>
      <div class="config-rodape"><button class="botao vazado pequeno" type="button" data-arq-por-exemplo>Pôr o exemplo</button></div>`;
    corpo.addEventListener('click', event => {
      if (event.target.closest('[data-arq-gerar]')) gerarArquitetura(corpo.querySelector('[data-arq-dificuldade]').value);
      if (event.target.closest('[data-arq-por-exemplo]')) porExemplo(NET.EXEMPLOS[Number(corpo.querySelector('[data-arq-exemplo]').value)]);
    });
  }
  $('#net-painel').addEventListener('click', event => {
    const botao = event.target.closest('button');
    if (!botao || !gm()) return;
    if (botao.hasAttribute('data-arq-nova')) abrirArquitetura(null);
    if (botao.dataset.arqEditar) abrirArquitetura(botao.dataset.arqEditar);
    if (botao.hasAttribute('data-arq-gerar-abrir')) abrirGerarArquitetura();
  });
  // O botão direito na arquitetura: editar, duplicar e apagar.
  menuNasLinhas($('#net-painel'), '[data-arq-linha]', (li, onde) => {
    const arq = S.arquiteturas.find(item => item.id === li.dataset.arqLinha);
    const mostrar = window.Mesa.mostrarMenu;
    if (!gm() || !arq || !mostrar) return;
    mostrar(arq.nome, [
      { nome: 'Editar', fazer: () => abrirArquitetura(arq.id) },
      { nome: 'Duplicar', fazer: () => op('arquitetura.salvar', { arquitetura: { nome: `${arq.nome} (cópia)`.slice(0, 60), descricao: arq.descricao || '', dv: arq.dv || 0, andares: arq.andares.map(linha => ({ ...linha })) } }).then(() => aviso(`${arq.nome}: duplicada.`)).catch(() => {}) },
      null, { nome: 'Apagar a arquitetura', perigo: true, fazer: () => { if (confirm(`Apagar a arquitetura ${arq.nome}?`)) op('arquitetura.apagar', { id: arq.id }).catch(() => {}); } }
    ], onde);
  });
  function receberArquiteturas(data) {
    S.arquiteturas = data.arquiteturas || [];
    renderNetPainel();
    S.pontoForm = null;
    renderPontoOpcoes();
    // A gerada agora: abre no editor. A aberta foi apagada (em outra aba): fecha.
    if (S.arqAbrir && S.arquiteturas.some(arq => arq.id === S.arqAbrir)) { abrirArquitetura(S.arqAbrir); S.arqAbrir = null; }
    if (S.arqEditando && S.arqEditando.id && !S.arquiteturas.some(arq => arq.id === S.arqEditando.id)) fecharArquitetura();
  }

  // O editor. S.arqEditando: a cópia sendo editada (nome, descrição, DV, as linhas) e o andar escolhido ("3b").
  function abrirArquitetura(id) {
    const arq = id ? S.arquiteturas.find(item => item.id === id) : null;
    S.arqEditando = arq
      ? { id: arq.id, nome: arq.nome, descricao: arq.descricao || '', dv: arq.dv || 0, andares: arq.andares.map(linha => ({ ...linha })), sel: '1a' }
      : { id: null, nome: 'Nova arquitetura', descricao: '', dv: 0, andares: [NET.novaLinha([])], sel: '1a' };
    renderArqJanela();
  }
  function fecharArquitetura() {
    S.arqEditando = null;
    const janela = $('#arq-janela');
    janela.hidden = true;
    janela.innerHTML = '';
  }
  const CELULA = { w: 92, h: 46, gx: 16, gy: 24 };
  // A grade em SVG: a entrada no alto, um retângulo por andar (com o resumo), a linha de cada andar até o pai, e um + em
  // cada lugar vazio da grade (até um andar e um ramo além dos que existem).
  function svgDaGrade(ed) {
    const lida = NET.lerArquitetura({ andares: ed.andares });
    const colunas = Math.min(NET.RAMOS.length, lida.colunas + 1);
    const andares = Math.min(NET.ANDAR_MAX, lida.andares + 1);
    const x = coluna => 8 + coluna * (CELULA.w + CELULA.gx);
    const y = andar => 8 + andar * (CELULA.h + CELULA.gy);
    const largura = x(colunas) - CELULA.gx + 8;
    const altura = y(andares + 1) - CELULA.gy + 8;
    const ondeEsta = id => (id === NET.ENTRADA ? { coluna: 0, andar: 0 } : { coluna: NET.RAMOS.indexOf(lida.nos[id].ramo), andar: lida.nos[id].andar });
    const linhas = Object.values(lida.nos).map(no => {
      const de = ondeEsta(no.pai);
      const para = ondeEsta(no.id);
      const x1 = x(de.coluna) + CELULA.w / 2;
      const y1 = y(de.andar) + CELULA.h;
      const x2 = x(para.coluna) + CELULA.w / 2;
      const y2 = y(para.andar);
      const meio = y2 - CELULA.gy / 2;
      return `<path d="M${x1} ${y1} V${meio} H${x2} V${y2}" />`;
    }).join('');
    const nos = Object.values(lida.nos).map(no => {
      const { coluna, andar } = ondeEsta(no.id);
      const resumo = no.conteudos.map(resumoDaLinha).join(', ');
      const curto = resumo.length > 15 ? `${resumo.slice(0, 14)}…` : resumo;
      const perigo = no.conteudos.some(c => c.tipo === 'ice' || c.tipo === 'demonio' || c.tipo === 'netrunner');
      return `<g class="arq-no${perigo ? ' perigo' : ''}${ed.sel === no.id ? ' escolhido' : ''}" data-pos="${no.id}" tabindex="0" role="button" aria-label="Andar ${no.andar}${no.ramo !== 'a' ? ` ramo ${no.ramo.toUpperCase()}` : ''}: ${esc(resumo)}">
        <title>${esc(resumo)}</title><rect x="${x(coluna)}" y="${y(andar)}" width="${CELULA.w}" height="${CELULA.h}" rx="4"/>
        <text x="${x(coluna) + 6}" y="${y(andar) + 15}" class="arq-id">${no.andar}${no.ramo.toUpperCase()}</text><text x="${x(coluna) + 6}" y="${y(andar) + 34}">${esc(curto)}</text></g>`;
    }).join('');
    const vazios = [];
    for (let andar = 1; andar <= andares; andar++) {
      for (let coluna = 0; coluna < colunas; coluna++) {
        const id = `${andar}${NET.RAMOS[coluna]}`;
        if (lida.nos[id]) continue;
        vazios.push(`<g class="arq-mais" data-pos="${id}" tabindex="0" role="button" aria-label="Criar o andar ${andar}${coluna ? ` no ramo ${NET.RAMOS[coluna].toUpperCase()}` : ''}"><rect x="${x(coluna)}" y="${y(andar)}" width="${CELULA.w}" height="${CELULA.h}" rx="4"/><text x="${x(coluna) + CELULA.w / 2}" y="${y(andar) + 29}">+</text></g>`);
      }
    }
    return `<svg class="arq-svg" viewBox="0 0 ${largura} ${altura}" width="${largura}" height="${altura}" role="group" aria-label="A grade de andares">
      <g class="arq-linhas-svg">${linhas}</g>
      <g class="arq-entrada"><rect x="${x(0)}" y="${y(0)}" width="${CELULA.w}" height="${CELULA.h}" rx="4"/><text x="${x(0) + 6}" y="${y(0) + 19}">Ponto de</text><text x="${x(0) + 6}" y="${y(0) + 34}">acesso</text></g>
      ${vazios.join('')}${nos}</svg>`;
  }
  // O andar escolhido: cada conteúdo com o tipo e o que ele pede (a DV, o modelo do Black ICE ou do demônio, a ficha do
  // netrunner inimigo), o nome e a descrição (o que o Eye-Dee e o Control revelam).
  function htmlDaLinhaDeArquitetura(linha, i) {
    const opcao = (valor, nome, atual) => `<option value="${esc(valor)}"${valor === atual ? ' selected' : ''}>${esc(nome)}</option>`;
    const campos = [`<label class="campo">Tipo <select data-arq-campo="tipo">${Object.entries(NET.TIPOS_DE_ANDAR).map(([id, nome]) => opcao(id, nome, linha.tipo)).join('')}</select></label>`];
    if (NET.COM_DV.includes(linha.tipo)) campos.push(`<label class="campo mod">DV <input data-arq-campo="dv" type="number" min="4" max="20" value="${linha.dv || NET.DV_SEM_ANDARES}"></label>`);
    if (linha.tipo === 'ice') campos.push(`<label class="campo cresce">Black ICE <select data-arq-campo="ice">${opcao('', 'Sem modelo (o mestre ajusta)', linha.ice)}${Object.entries(NET.BLACK_ICE).map(([id, ice]) => opcao(id, `${ice.nome} · ${ice.classe}`, linha.ice)).join('')}</select></label>`);
    if (linha.tipo === 'demonio') campos.push(`<label class="campo cresce">Demônio <select data-arq-campo="demonio">${Object.entries(NET.DEMONIOS).map(([id, d]) => opcao(id, `${d.nome} · REZ ${d.rez}`, linha.demonio)).join('')}</select></label>`);
    if (linha.tipo === 'netrunner') campos.push(`<label class="campo cresce">Ficha <select data-arq-campo="npc">${opcao('', '— só o nome —', linha.npc)}${[...S.meusNpcs, ...S.npcs].map(npc => opcao(npc.id, npc.nome, linha.npc)).join('')}</select></label>`);
    const comNome = ['demonio', 'netrunner', 'arquivo', 'controle'].includes(linha.tipo);
    const ice = linha.tipo === 'ice' ? NET.iceDe(linha.ice) : null;
    return `<li class="arq-linha" data-arq-linha="${i}"><div class="campo-linha">${campos.join('')}<button type="button" class="link" data-arq-tirar-linha aria-label="Tirar este conteúdo">×</button></div>
      ${ice ? `<p class="nota">PER ${ice.per} · SPD ${ice.spd} · ATK ${ice.atk} · DEF ${ice.def} · REZ ${ice.rez}. ${esc(ice.efeito)}</p>` : ''}
      ${comNome ? `<label class="campo">Nome <input data-arq-campo="nome" type="text" maxlength="60" value="${esc(linha.nome || '')}" placeholder="${linha.tipo === 'arquivo' ? 'Agenda do fixer' : linha.tipo === 'controle' ? 'Câmeras do pátio' : ''}"></label>` : ''}
      ${linha.tipo !== 'vazio' ? `<label class="campo">Descrição <textarea data-arq-campo="descricao" rows="2" maxlength="500" placeholder="${linha.tipo === 'arquivo' ? 'O que o Eye-Dee revela.' : linha.tipo === 'controle' ? 'O que o nó comanda.' : 'Só você vê.'}">${esc(linha.descricao || '')}</textarea></label>` : ''}</li>`;
  }
  function htmlDoAndarEscolhido(ed) {
    const pos = NET.lerPosicao(ed.sel);
    const linhas = pos ? ed.andares.map((linha, i) => ({ linha, i })).filter(({ linha }) => Number(linha.andar) === pos.andar && (linha.ramo || 'a') === pos.ramo) : [];
    if (!linhas.length) return '<p class="nota">Escolha um andar na grade, ou um + para criar. Arraste um andar para mover; em cima de outro, os dois trocam.</p>';
    return `<div class="grupo-npc">Andar ${pos.andar}${pos.ramo !== 'a' ? ` · ramo ${pos.ramo.toUpperCase()}` : ''}</div>
      <ul class="arq-linhas">${linhas.map(({ linha, i }) => htmlDaLinhaDeArquitetura(linha, i)).join('')}</ul>
      <div class="cartao-acoes"><button class="botao vazado pequeno" type="button" data-arq-mais-linha>+ Conteúdo</button><button class="botao vazado pequeno perigo" type="button" data-arq-tirar-andar>Apagar o andar</button></div>`;
  }
  function renderArqJanela() {
    const janela = $('#arq-janela');
    const ed = S.arqEditando;
    if (!gm() || !ed) { janela.hidden = true; janela.innerHTML = ''; return; }
    const lida = NET.lerArquitetura({ andares: ed.andares, dv: ed.dv });
    janela.innerHTML = `<form class="arq-form" novalidate>
      <div class="nota-janela-topo"><h2 id="arq-janela-titulo">${ed.id ? esc(ed.nome) : 'Nova arquitetura'}</h2><button class="nota-janela-fechar" type="button" data-arq-fechar aria-label="Fechar">×</button></div>
      <div class="campo-linha"><label class="campo cresce">Nome <input name="nome" type="text" maxlength="60" required value="${esc(ed.nome)}"></label>
        <label class="campo mod">DV <input name="dv" type="number" min="0" max="20" value="${ed.dv || 0}" title="A DV do Pathfinder, do Cloak e do Virus. 0: a maior dos andares (agora, ${lida.dv})."></label></div>
      <label class="campo">Descrição <textarea name="descricao" rows="2" maxlength="1000" placeholder="Só você vê.">${esc(ed.descricao)}</textarea></label>
      <div class="arq-corpo"><div class="arq-grade">${svgDaGrade(ed)}</div><div class="arq-andar">${htmlDoAndarEscolhido(ed)}</div></div>
      <div class="nota-janela-acoes"><button class="botao" type="submit">Salvar</button><button class="botao vazado" type="button" data-arq-fechar>Cancelar</button>${ed.id ? '<button class="botao vazado perigo" type="button" data-arq-apagar>Apagar</button>' : ''}</div>
    </form>`;
    janela.hidden = false;
  }
  // Refaz só a grade e o andar escolhido (o nome e a descrição não perdem o cursor).
  function renderArqCorpo() {
    const corpo = $('#arq-janela .arq-corpo');
    if (!corpo || !S.arqEditando) return renderArqJanela();
    corpo.innerHTML = `<div class="arq-grade">${svgDaGrade(S.arqEditando)}</div><div class="arq-andar">${htmlDoAndarEscolhido(S.arqEditando)}</div>`;
  }
  // O clique numa célula da grade: o andar escolhido, ou o andar novo no +.
  function escolherCelula(pos) {
    const ed = S.arqEditando;
    if (!ed || !NET.lerPosicao(pos)) return;
    if (!ed.andares.some(linha => `${linha.andar}${linha.ramo || 'a'}` === pos)) ed.andares = NET.criarAndar(ed.andares, pos);
    ed.sel = pos;
    renderArqCorpo();
  }
  const arqJanela = $('#arq-janela');
  arqJanela.addEventListener('submit', event => {
    event.preventDefault();
    const ed = S.arqEditando;
    if (!ed) return;
    if (!ed.nome.trim()) { aviso('Dê um nome à arquitetura.', 'erro'); return; }
    const arquitetura = { nome: ed.nome, descricao: ed.descricao, dv: Number(ed.dv) || 0, andares: ed.andares };
    op('arquitetura.salvar', ed.id ? { id: ed.id, arquitetura } : { arquitetura }).then(() => { fecharArquitetura(); aviso(`${arquitetura.nome}: salva.`); }).catch(() => {});
  });
  arqJanela.addEventListener('input', event => {
    const ed = S.arqEditando;
    if (!ed) return;
    if (['nome', 'descricao', 'dv'].includes(event.target.name)) ed[event.target.name] = event.target.value;
    const campo = event.target.dataset.arqCampo;
    const li = event.target.closest('[data-arq-linha]');
    if (campo && li && ['nome', 'descricao', 'dv'].includes(campo)) ed.andares[Number(li.dataset.arqLinha)][campo] = campo === 'dv' ? Number(event.target.value) || 0 : event.target.value;
  });
  arqJanela.addEventListener('change', event => {
    const ed = S.arqEditando;
    const campo = event.target.dataset.arqCampo;
    const li = event.target.closest('[data-arq-linha]');
    if (!ed || !campo || !li) return;
    const i = Number(li.dataset.arqLinha);
    // O tipo, o modelo e a ficha mudam o que a linha mostra: confere a linha e refaz.
    if (['tipo', 'ice', 'demonio', 'npc'].includes(campo)) {
      ed.andares[i] = NET.limparLinha({ ...ed.andares[i], [campo]: event.target.value, ...(campo === 'tipo' ? { dv: ed.andares[i].dv || NET.DV_SEM_ANDARES } : {}) });
      renderArqCorpo();
    } else if (campo === 'dv') renderArqCorpo();
  });
  arqJanela.addEventListener('click', event => {
    const ed = S.arqEditando;
    const celula = event.target.closest('[data-pos]');
    if (celula && ed && !S.arqArrastou) { escolherCelula(celula.dataset.pos); return; }
    const botao = event.target.closest('button');
    if (!botao || !ed) return;
    const pos = NET.lerPosicao(ed.sel);
    if (botao.hasAttribute('data-arq-fechar')) fecharArquitetura();
    else if (botao.hasAttribute('data-arq-mais-linha') && pos) { ed.andares = [...ed.andares, NET.limparLinha({ ...pos, tipo: 'senha', dv: NET.DV_SEM_ANDARES })]; renderArqCorpo(); }
    else if (botao.hasAttribute('data-arq-tirar-linha')) { ed.andares = ed.andares.filter((linha, i) => i !== Number(botao.closest('[data-arq-linha]').dataset.arqLinha)); renderArqCorpo(); }
    else if (botao.hasAttribute('data-arq-tirar-andar') && pos) { ed.andares = ed.andares.filter(linha => !(Number(linha.andar) === pos.andar && (linha.ramo || 'a') === pos.ramo)); renderArqCorpo(); }
    else if (botao.hasAttribute('data-arq-apagar') && ed.id && confirm(`Apagar a arquitetura ${ed.nome}?`)) op('arquitetura.apagar', { id: ed.id }).then(fecharArquitetura).catch(() => {});
  });
  arqJanela.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); fecharArquitetura(); return; }
    const celula = event.target.closest && event.target.closest('[data-pos]');
    if (celula && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); escolherCelula(celula.dataset.pos); }
  });
  // Arrastar um andar para outra célula da grade (em cima de outro andar, os dois trocam).
  arqJanela.addEventListener('pointerdown', event => {
    const no = event.target.closest('.arq-no');
    if (!no || !S.arqEditando || event.button !== 0) return;
    S.arqArrasto = { de: no.dataset.pos, x: event.clientX, y: event.clientY };
    S.arqArrastou = false;
  });
  window.addEventListener('pointermove', event => {
    const arrasto = S.arqArrasto;
    if (!arrasto) return;
    if (Math.hypot(event.clientX - arrasto.x, event.clientY - arrasto.y) > 6) S.arqArrastou = true;
    for (const celula of arqJanela.querySelectorAll('[data-pos].alvo')) celula.classList.remove('alvo');
    const sob = S.arqArrastou && document.elementFromPoint(event.clientX, event.clientY);
    const alvo = sob && sob.closest && sob.closest('#arq-janela [data-pos]');
    if (alvo && alvo.dataset.pos !== arrasto.de) alvo.classList.add('alvo');
  });
  window.addEventListener('pointerup', event => {
    const arrasto = S.arqArrasto;
    S.arqArrasto = null;
    if (!arrasto || !S.arqArrastou || !S.arqEditando) return;
    const sob = document.elementFromPoint(event.clientX, event.clientY);
    const alvo = sob && sob.closest && sob.closest('#arq-janela [data-pos]');
    if (alvo && alvo.dataset.pos !== arrasto.de) {
      S.arqEditando.andares = NET.moverAndar(S.arqEditando.andares, arrasto.de, alvo.dataset.pos);
      S.arqEditando.sel = alvo.dataset.pos;
      renderArqCorpo();
    }
    // O clique que vem depois do arrasto não escolhe a célula.
    setTimeout(() => { S.arqArrastou = false; }, 0);
  });

  // A NET no cartão: o rank de Interface, as Ações NET por turno, o cyberdeck equipado, os programas e o hardware.
  function htmlDaNet(token) {
    const n = token.netrunner;
    if (!n) return '';
    const programas = (n.programas || []).map(p => `<li><span class="info"><b>${esc(p.nome)}</b><small>${esc(NET.CLASSES_DE_PROGRAMA[p.classe] || 'Programa')}${p.atk ? ` · ATK ${p.atk}` : ''}${p.rez ? ` · REZ ${p.rezAtual}/${p.rez}` : ''}${p.qtd > 1 ? ` · ×${p.qtd}` : ''}</small></span>${p.destruido ? '<span class="tag falha">destruído</span>' : p.ativo ? '<span class="tag sucesso">ativo</span>' : ''}</li>`).join('');
    const hardware = (n.hardware || []).map(h => `<span class="tag">${esc(h.nome)}</span>`).join('');
    const deck = n.deck ? `<p class="nota"><b>${esc(n.deck.nome)}</b> · ${n.deck.slots} slots</p>` : token.tipo === 'pj' ? '<p class="nota">Sem cyberdeck equipado (na ficha, equipe um).</p>' : '';
    return `<div class="net-cartao"><div class="grupo-npc">NET · Interface ${n.rank} · ${n.acoes} Ações NET por turno</div>${deck}
      ${programas ? `<ul class="lista net-programas">${programas}</ul>` : n.deck ? '<p class="nota">Nenhum programa no deck.</p>' : ''}${hardware ? `<div>${hardware}</div>` : ''}</div>`;
  }

  // ---------------- A janela da NET (M13) ----------------
  // A aba NET mostra o netrun aberto: o do ponto que a pessoa clicou, ou o primeiro em que ela está. O jogador vê o mapa
  // que achou, o andar escolhido, as habilidades de Interface e o registro; o mestre vê a arquitetura inteira (o que eles
  // ainda não acharam fica tracejado), revela e reinicia. É a janela do NET Architect no Foundry.
  const CELULA_NET = { w: 66, h: 40, gx: 10, gy: 16 };
  const posicaoDoNo = id => (id === NET.ENTRADA ? { coluna: 0, andar: 0 } : { coluna: Math.max(0, NET.RAMOS.indexOf(String(id).replace(/^\d+/, ''))), andar: parseInt(id, 10) || 0 });
  const tituloDoNo = no => (no.id === NET.ENTRADA ? 'Ponto de acesso' : `Andar ${no.andar}${no.ramo !== 'a' ? ` · ramo ${no.ramo.toUpperCase()}` : ''}`);
  const inimigoAtivo = conteudo => Boolean(conteudo.inimigo) && !conteudo.feito;
  // O conteúdo como o mestre recebe, no formato do que vai para o jogador (o inimigo com os números da tabela).
  function conteudoDoMestre(c) {
    const base = { chave: c.chave, tipo: c.tipo, dv: c.dv, feito: c.feito, nome: c.nome, descricao: c.descricao };
    if (c.tipo === 'ice') {
      const ice = NET.iceDe(c.ice);
      return { ...base, inimigo: { nome: c.nomeInimigo, classe: ice.classe, per: ice.per, spd: ice.spd, atk: ice.atk, def: ice.def, efeito: ice.efeito, rez: ice.rez, rezAtual: c.rezAtual } };
    }
    if (c.tipo === 'demonio') {
      const demonio = NET.demonioDe(c.demonio);
      return { ...base, inimigo: { nome: c.nomeInimigo, classe: 'Demônio', interface: demonio.interface, acoes: demonio.acoes, rez: demonio.rez, rezAtual: c.rezAtual } };
    }
    if (c.tipo === 'netrunner') return { ...base, inimigo: { nome: c.nomeInimigo, classe: 'Netrunner inimigo', ativo: !c.feito } };
    return base;
  }
  // Os andares do netrun: os do jogador como vieram (o vizinho que ele não achou vem sem o conteúdo); os do mestre, todos,
  // com visto = o que os netrunners já acharam.
  function nosDoNetrun(run) {
    if (!run.completa) return run.nos;
    const vistos = new Set(run.vistos || []);
    return run.completa.map(no => ({ ...no, visto: Boolean(run.mapa) || vistos.has(no.id), conteudos: no.conteudos.map(conteudoDoMestre) }));
  }
  const resumoDoNo = no => (!no.conteudos ? '?' : no.conteudos.map(c => (c.inimigo ? c.inimigo.nome : `${NET.TIPOS_DE_ANDAR[c.tipo] || c.tipo}${c.dv ? ` DV ${c.dv}` : ''}`)).join(', ') || 'Vazio');
  // Os vizinhos de um andar: o de cima e os de baixo (para onde o netrunner vai).
  const vizinhosNoNetrun = (nos, id) => [id === NET.ENTRADA ? null : (nos.find(no => no.id === id) || {}).pai || null, ...nos.filter(no => no.pai === id).map(no => no.id)].filter(Boolean);
  function netrunAberto() {
    const runs = runsDaCena();
    return runs.find(run => run.ponto === S.netAberto) || runs.find(run => run.corredores.some(corredor => corredor.meu)) || runs[0] || null;
  }
  // O netrunner da janela: o escolhido (nas fichas de cima), o token escolhido no mapa ou o primeiro de quem olha.
  function corredorAberto(run) {
    const meus = run.corredores.filter(corredor => corredor.meu);
    return meus.find(corredor => corredor.token === S.netCorredor) || meus.find(corredor => corredor.token === S.selecionado) || meus[0] || null;
  }
  function abrirNet(ponto, token = null) {
    S.netAberto = ponto;
    if (token) S.netCorredor = token;
    S.netNo = null;
    // O netrun novo ainda não chegou (a resposta veio antes do evento): abre quando ele chegar.
    if (!runsDaCena().some(run => run.ponto === ponto)) { S.netAbrir = ponto; return; }
    S.netAbrir = null;
    renderNetruns();
    abrirAba('net');
    if (celular()) abrirPainel(true);
  }
  // A aba NET: o mestre sempre; o jogador, enquanto tem um token na NET.
  function renderAbaDaNet() {
    const botao = $('.abas [data-aba="net"]');
    const mostra = gm() || runsDaCena().length > 0 || meusNetrunners().length > 0 || (neuroportDaCena().invasores || []).length > 0 || (neuroportDaCena().pedidos || []).length > 0;
    botao.hidden = !mostra;
    if (!mostra && botao.classList.contains('ativa')) abrirAba('rolagens', { expandir: false });
  }

  function svgDoNetrun(run, nos, corredor, escolhido) {
    const { w, h, gx, gy } = CELULA_NET;
    const x = coluna => 6 + coluna * (w + gx);
    const y = andar => 6 + andar * (h + gy);
    const colunas = Math.max(1, ...nos.map(no => posicaoDoNo(no.id).coluna + 1));
    const andares = Math.max(0, ...nos.map(no => no.andar));
    const largura = x(colunas) - gx + 6;
    const altura = y(andares + 1) - gy + 6;
    const vizinhos = new Set(corredor ? vizinhosNoNetrun(nos, corredor.no) : []);
    const linhas = nos.map(no => {
      const de = posicaoDoNo(no.pai || NET.ENTRADA);
      const para = posicaoDoNo(no.id);
      return `<path${no.visto ? '' : ' class="nao-visto"'} d="M${x(de.coluna) + w / 2} ${y(de.andar) + h} V${y(para.andar) - gy / 2} H${x(para.coluna) + w / 2} V${y(para.andar)}"/>`;
    }).join('');
    const caixa = (no, rotuloDoNo) => {
      const { coluna, andar } = posicaoDoNo(no.id);
      const texto = no.id === NET.ENTRADA ? 'Entrada' : resumoDoNo(no);
      const classes = ['net-no', no.id === NET.ENTRADA && 'entrada', no.visto === false && 'nao-visto', (no.conteudos || []).some(inimigoAtivo) && 'perigo',
        corredor && corredor.no === no.id && 'aqui', vizinhos.has(no.id) && 'vizinho', escolhido === no.id && 'escolhido'].filter(Boolean).join(' ');
      const curto = texto.length > 9 ? `${texto.slice(0, 8)}…` : texto;
      // Quem está no andar: uma bolinha por netrunner (a de quem olha, em ciano).
      const marcas = run.corredores.filter(item => item.no === no.id).map((item, i) => `<circle class="net-marca${item.meu ? ' meu' : ''}" cx="${x(coluna) + w - 8 - i * 12}" cy="${y(andar) + 9}" r="5"><title>${esc(item.nome)}</title></circle>`).join('');
      return `<g class="${classes}" data-net-no="${esc(no.id)}" tabindex="0" role="button" aria-label="${esc(`${tituloDoNo(no)}: ${texto}`)}"><title>${esc(texto)}</title>
        <rect x="${x(coluna)}" y="${y(andar)}" width="${w}" height="${h}" rx="4"/><text x="${x(coluna) + 5}" y="${y(andar) + 15}" class="arq-id">${esc(rotuloDoNo)}</text><text x="${x(coluna) + 5}" y="${y(andar) + 32}">${esc(curto)}</text>${marcas}</g>`;
    };
    return `<svg class="arq-svg net-svg" viewBox="0 0 ${largura} ${altura}" width="${largura}" height="${altura}" role="group" aria-label="O mapa da arquitetura">
      <g class="arq-linhas-svg">${linhas}</g>${caixa({ id: NET.ENTRADA, andar: 0, ramo: 'a', visto: true }, 'Acesso')}${nos.map(no => caixa(no, `${no.andar}${no.ramo.toUpperCase()}`)).join('')}</svg>`;
  }
  // O andar escolhido no mapa: o que há nele (os inimigos com os números e a REZ) e, se for vizinho, o botão de ir.
  function htmlDoAndar(nos, corredor, id) {
    const no = id === NET.ENTRADA ? { id, andar: 0, ramo: 'a', visto: true, conteudos: [] } : nos.find(item => item.id === id);
    if (!no) return '<p class="nota">Escolha um andar no mapa.</p>';
    const vizinho = corredor && corredor.no !== id && vizinhosNoNetrun(nos, corredor.no).includes(id);
    const ir = vizinho ? `<button class="botao pequeno" type="button" data-net-ir="${esc(id)}">${no.pai === corredor.no ? 'Descer para cá' : 'Subir para cá'}</button>` : '';
    const cabeca = `<div class="net-andar-topo"><b>${esc(tituloDoNo(no))}</b>${gm() && no.visto === false ? '<span class="tag secreta">escondido deles</span>' : ''}${ir}</div>`;
    if (id === NET.ENTRADA) return `<div class="net-andar">${cabeca}<p class="nota">Onde a conexão começa. Andar pela arquitetura não gasta Ação NET; em combate, conectar, desconectar e cada habilidade gastam 1.</p></div>`;
    if (!no.conteudos) return `<div class="net-andar">${cabeca}<p class="nota">Ainda não revelado: chegue até ele ou use o Pathfinder.</p></div>`;
    const itens = no.conteudos.map(c => {
      if (c.inimigo) {
        const i = c.inimigo;
        const numeros = c.tipo === 'ice' ? [['PER', i.per], ['SPD', i.spd], ['ATK', i.atk], ['DEF', i.def]] : c.tipo === 'demonio' ? [['Interface', i.interface], ['Ações', i.acoes]] : [];
        const barra = i.rez ? `<div class="net-barra"><span style="width:${Math.max(0, Math.min(100, (Math.max(0, i.rezAtual) / i.rez) * 100))}%"></span><em>${i.rezAtual > 0 ? `REZ ${i.rezAtual}/${i.rez}` : 'derrubado'}</em></div>` : '';
        const texto = c.tipo === 'ice' ? i.efeito : c.tipo === 'demonio' ? 'Passa pelas senhas, sempre vence a velocidade e não se dribla com o Slide.' : c.feito ? 'Já caiu da NET.' : 'Defende com a Interface + 1d10 e ataca com o Zap ou com um programa de ataque.';
        const botoes = botoesDoInimigo(no, corredor, c);
        return `<li class="net-item perigo${c.feito ? ' feito' : ''}"><div><b>${esc(i.nome)}</b> <small>${esc(i.classe || '')}</small>${numeros.length ? ` <span class="net-stats">${numeros.map(([rotuloDoNumero, valor]) => `${rotuloDoNumero} <b>${valor}</b>`).join(' · ')}</span>` : ''}</div>${barra}${texto ? `<p class="nota">${esc(texto)}</p>` : ''}${botoes}</li>`;
      }
      const situacao = { senha: c.feito ? 'quebrada' : 'trancada', arquivo: c.feito ? 'copiado' : 'por identificar', controle: c.feito ? 'tomado' : 'livre' }[c.tipo] || '';
      // O que o arquivo guarda e o que o nó comanda: o jogador, depois de feito; o mestre, sempre.
      const segredo = (c.nome || c.descricao) && (gm() || c.feito) ? `<p class="nota">${c.nome ? `<b>${esc(c.nome)}</b>${c.descricao ? ': ' : ''}` : ''}${esc(c.descricao || '')}</p>` : '';
      return `<li class="net-item"><div><b>${esc(NET.TIPOS_DE_ANDAR[c.tipo] || c.tipo)}</b>${c.dv ? ` <small>DV ${c.dv}</small>` : ''}${situacao ? ` <span class="tag ${c.feito ? 'sucesso' : 'secreta'}">${situacao}</span>` : ''}</div>${segredo}</li>`;
    }).join('');
    return `<div class="net-andar">${cabeca}<ul class="net-itens">${itens || '<li class="nota">Andar vazio.</li>'}</ul></div>`;
  }
  // Contra o inimigo do andar onde o netrunner está: o Zap e o Slide (o Black ICE), e o mestre faz atacar, ajusta a REZ
  // e tira o netrunner inimigo da NET. O Black ICE driblado com o Slide não ataca mais este netrunner.
  function botoesDoInimigo(no, corredor, c) {
    const aqui = corredor && corredor.no === no.id;
    const partes = [];
    const token = corredor && S.tokens.get(corredor.token);
    const driblado = aqui && (corredor.escapou || []).includes(c.chave);
    if (driblado) partes.push('<span class="tag sucesso" title="O Slide passou: este Black ICE não segura nem ataca este netrunner neste andar.">driblado</span>');
    if (aqui && inimigoAtivo(c)) {
      partes.push(`<button class="botao pequeno" type="button" data-net-zap="${esc(c.chave)}" title="Zap: Interface + 1d10 contra a defesa + 1d10; 1d6 na REZ (no netrunner, no cérebro). 1 Ação NET.">Zap</button>`);
      // Os programas de ataque ativos (o anti-programa no Black ICE e no demônio; o anti-pessoal no netrunner inimigo).
      for (const p of ((token && token.netrunner && token.netrunner.programas) || []).filter(item => NET.ehDeAtaque(item) && NET.programaLigado(item))) {
        if ((p.classe === 'antipersonnelattacker') !== (c.tipo === 'netrunner')) continue;
        partes.push(`<button class="botao pequeno" type="button" data-net-atacar-programa="${esc(p.id)}" data-alvo="${esc(c.chave)}" title="${esc(`${p.nome}: Interface + ATK ${p.atk} + 1d10 contra a defesa + 1d10. 1 Ação NET; depois ele desativa.`)}">${esc(p.nome)}</button>`);
      }
      if (c.tipo === 'ice' && !driblado) partes.push(`<button class="botao vazado pequeno" type="button" data-net-slide="${esc(c.chave)}" title="Slide: Interface + 1d10 contra a PER + 1d10; passando, ele não te segura. 1 Ação NET, uma vez por turno.">Slide</button>`);
      if (gm() && c.tipo === 'netrunner' && (corredor.inimigos || []).some(item => item.chave === c.chave)) {
        const escolhido = S.netCampos.programaInimigo;
        partes.push(`<label class="campo" title="O que o netrunner inimigo usa: o Zap ou um programa de ataque (o Flak do alvo zera o ATK)"><select data-net-campo="programaInimigo"><option value="">Zap</option>${NET.PROGRAMAS_DE_ATAQUE.map(chave => `<option value="${chave}"${chave === escolhido ? ' selected' : ''}>${esc(NET.PROGRAMAS[chave].nome)}</option>`).join('')}</select></label>`);
      }
      if (gm() && (corredor.inimigos || []).some(item => item.chave === c.chave)) partes.push(`<button class="botao pequeno perigo" type="button" data-net-atacar="${esc(c.chave)}" title="${esc(c.tipo === 'ice' ? 'O Black ICE ataca: ATK + 1d10 contra a Interface + 1d10 do netrunner (ele rola a defesa).' : 'O Zap: Interface + 1d10 contra a Interface + 1d10 do netrunner (ele rola a defesa).')}">Atacar ${esc(corredor.nome)}</button>`);
    }
    if (gm() && c.inimigo && c.inimigo.rez) partes.push(`<button class="botao vazado pequeno" type="button" data-net-rez="${esc(c.chave)}" title="Pôr a REZ na mão (o programa do netrunner, o vírus, o que a mesa narrou)">REZ…</button>`);
    if (gm() && c.tipo === 'netrunner') partes.push(`<button class="botao vazado pequeno" type="button" data-net-fora="${esc(c.chave)}" data-fora="${c.feito ? '' : '1'}">${c.feito ? 'Voltar à NET' : 'Tirar da NET'}</button>`);
    return partes.length ? `<div class="combate-acoes net-contra">${partes.join('')}</div>` : '';
  }
  // Quem está na NET: onde, as Ações NET (em combate, as que sobram neste turno; fora dele, livres), o HP e o Kraken.
  function htmlDoCorredor(nos, corredor, token) {
    const aqui = nos.find(no => no.id === corredor.no);
    const onde = corredor.no === NET.ENTRADA ? 'no ponto de acesso' : aqui ? `no andar ${aqui.andar}${aqui.ramo !== 'a' ? aqui.ramo.toUpperCase() : ''}` : 'na arquitetura';
    const pips = Array.from({ length: corredor.max }, (_, i) => `<i class="net-pip${i < corredor.acoes ? ' usado' : ''}"></i>`).join('');
    const acoes = corredor.emCombate
      ? `<span title="As Ações NET que sobram neste turno (voltam no turno do netrunner)">Ações NET <span class="net-pips">${pips}</span> <b>${Math.max(0, corredor.max - corredor.acoes)}/${corredor.max}</b></span>`
      : `<span title="Fora de combate as Ações NET não contam; em combate são ${corredor.max} por turno">Ações NET <b>livres</b> <small>(${corredor.max} por turno em combate)</small></span>`;
    const hp = token && token.hp && token.hp.max ? `<span>HP <b>${token.hp.atual}/${token.hp.max}</b></span>` : '';
    const rank = token && token.netrunner ? `Interface ${token.netrunner.rank} · ` : '';
    return `<div class="net-corredor"><div><b>${esc(corredor.nome)}</b> <small>${rank}${esc(onde)}</small></div><div class="net-numeros">${acoes}${hp}</div>
      ${corredor.preso > 0 ? (corredor.colado ? '<p class="net-aviso">Colado pelo Superglue: não avança nem desconecta com segurança até ele soltar.</p>' : '<p class="net-aviso">Preso pelo Kraken: não avança nem desconecta com segurança até o fim do próximo turno.</p>') : ''}
      ${corredor.skunk ? `<p class="net-aviso">Skunk: ${corredor.skunk} no Slide enquanto ele estiver ativo.</p>` : ''}
      ${corredor.reacao ? htmlDaReacao(corredor, token) : ''}
      ${corredor.virus ? htmlDoVirus(corredor) : ''}</div>`;
  }
  // O vírus que o jogador pediu: ele espera o mestre, que define a DV e as Ações NET (a wiki, com os exemplos do livro) e
  // rola, ou recusa.
  function htmlDoVirus(corredor) {
    if (!gm()) return `<p class="net-aviso">O vírus “${esc(corredor.virus)}” espera o mestre definir a DV e as Ações NET.</p>`;
    const exemplos = NET.EXEMPLOS_DE_VIRUS.map(([oQue, dv, acoes]) => `<tr><td>${esc(oQue)}</td><td>${dv}</td><td>${acoes}</td></tr>`).join('');
    return `<div class="net-reacao net-virus" role="alert"><b>${esc(corredor.nome)} quer deixar um vírus</b><p>“${esc(corredor.virus)}”</p>
      <div class="campo-linha"><label class="campo mod">DV <input data-net-campo="dvVirus" type="number" min="2" max="30" value="${S.netCampos.dvVirus || 10}"></label>
        <label class="campo mod" title="As Ações NET que o vírus gasta (em combate)">Ações NET <input data-net-campo="acoesVirus" type="number" min="1" max="10" value="${S.netCampos.acoesVirus || 1}"></label>
        <button class="botao pequeno principal" type="button" data-net-virus="rolar">Rolar o vírus</button><button class="botao vazado pequeno" type="button" data-net-virus="recusar">Recusar</button></div>
      <details><summary>Exemplos da wiki (RED p. 200)</summary><table class="net-exemplos"><thead><tr><th>O vírus</th><th>DV</th><th>Ações</th></tr></thead><tbody>${exemplos}</tbody></table></details></div>`;
  }
  // A reação que espera o netrunner: a velocidade contra o Black ICE que chegou ou a defesa contra o ataque. O jogador
  // rola (com a Sorte); sem resposta no prazo, o servidor rola sem ela. O mestre vê e pode rolar por ele.
  function htmlDaReacao(corredor, token) {
    const r = corredor.reacao;
    const titulo = r.tipo === 'velocidade' ? `Velocidade contra o ${r.inimigo}` : `Defesa contra ${r.programa ? `o ${r.programa} de ${r.inimigo}` : `o ${r.inimigo}`}${r.ataque !== undefined ? ` (ataque ${r.ataque})` : ''}`;
    const conta = r.tipo === 'velocidade' ? 'Interface + o Speedy Gonzalvez + 1d10 contra a SPD + 1d10: se ele vencer, o efeito vem na hora.' : 'Interface + 1d10 contra o ataque: o empate é seu.';
    const sorte = token && token.sorte && token.sorte.atual ? `<label class="campo mod" title="A Sorte gasta nesta rolagem">Sorte <input data-net-campo="sorte" type="number" min="0" max="${token.sorte.atual}" value="${Math.min(S.netCampos.sorte, token.sorte.atual)}"></label>` : '';
    return `<div class="net-reacao" role="alert"><b>${esc(titulo)}</b><p class="nota">${esc(conta)}</p>
      <div class="campo-linha">${sorte}<button class="botao pequeno principal" type="button" data-net-reagir>${gm() ? 'Rolar por ele' : 'Rolar'}</button>
        ${r.prazo ? `<span class="relogio" data-net-prazo="${esc(r.prazo)}"></span>` : ''}</div></div>`;
  }
  // O relógio da reação (a janela redesenha a cada evento; o relógio anda sozinho).
  setInterval(() => {
    for (const campo of document.querySelectorAll('[data-net-prazo]')) {
      const resta = Math.max(0, Math.round((Date.parse(campo.dataset.netPrazo) - Date.now()) / 1000));
      campo.textContent = `Sem resposta em ${resta} s: o servidor rola, sem a Sorte.`;
    }
  }, 500);
  // As habilidades de Interface do andar onde o netrunner está (as que não dá, apagadas, com o porquê), o modificador e a
  // Sorte da próxima rolagem, o vírus no fundo, o nó de controle tomado e a saída.
  function htmlDaHud(nos, corredor, token) {
    const aqui = nos.find(no => no.id === corredor.no);
    const conteudos = (aqui && aqui.conteudos) || [];
    const fundo = corredor.no !== NET.ENTRADA && Boolean(aqui) && !nos.some(no => no.pai === corredor.no);
    const temInimigo = conteudos.some(inimigoAtivo);
    const livre = tipo => conteudos.some(c => c.tipo === tipo && !c.feito);
    const semCombate = 'Sem inimigo ativo neste andar.';
    const slideLivre = conteudos.some(c => c.tipo === 'ice' && inimigoAtivo(c) && !(corredor.escapou || []).includes(c.chave));
    const pode = {
      pathfinder: [true], cloak: [true],
      backdoor: [livre('senha'), 'Sem senha trancada neste andar.'],
      eyedee: [livre('arquivo'), 'Sem arquivo por identificar neste andar.'],
      control: [livre('controle'), 'Sem nó de controle livre neste andar.'],
      virus: [fundo, 'Só no andar mais fundo da arquitetura.'],
      zap: [temInimigo, semCombate], slide: [slideLivre, temInimigo ? 'Sem Black ICE para driblar neste andar (o demônio não se dribla).' : semCombate]
    };
    const botoes = Object.entries(NET.HABILIDADES).map(([chave, info]) => {
      const [ok, motivo] = pode[chave] || [false, ''];
      return `<button class="botao pequeno${ok ? '' : ' vazado'}" type="button" data-net-hab="${chave}"${ok ? '' : ' disabled'} title="${esc(ok ? info.texto : motivo)}">${esc(info.nome)}</button>`;
    }).join('');
    const campos = S.netCampos;
    const controles = conteudos.filter(c => c.tipo === 'controle' && c.feito);
    const programas = ((token && token.netrunner && token.netrunner.programas) || []).map(p => {
      const estado = p.destruido ? 'destruído' : p.salvo ? 'na Backup Drive' : p.rez && p.rezAtual <= 0 ? 'sem REZ' : '';
      const rez = p.rez ? ` <small>REZ ${p.rezAtual}/${p.rez}</small>` : '';
      return `<button class="botao pequeno${p.ativo ? ' principal' : ' vazado'}" type="button" data-net-programa="${esc(p.id)}" data-ativo="${p.ativo ? '' : '1'}"${estado && !p.ativo ? ' disabled' : ''} title="${esc(estado ? `${p.nome}: ${estado}.` : `${p.ativo ? 'Desativar' : 'Ativar'} ${p.nome} (1 Ação NET em combate; cada programa uma vez por rodada)`)}">${esc(p.nome)}${rez}${estado ? ` · ${estado}` : ''}</button>`;
    }).join('');
    const doDeck = (token && token.netrunner && token.netrunner.programas) || [];
    const salvos = doDeck.filter(p => p.salvo);
    const semRez = gm() ? doDeck.filter(p => p.rez && p.rezAtual < p.rez && !p.destruido) : [];
    const doDeckExtra = [
      salvos.length ? `<button class="botao pequeno" type="button" data-net-backup title="${esc(`Reinstalar ${salvos.map(p => p.nome).join(', ')} (uma Ação Carnal)`)}">Reinstalar da Backup Drive</button>` : '',
      ...semRez.map(p => `<button class="botao vazado pequeno" type="button" data-net-rez-programa="${esc(p.id)}" title="O mestre devolve a REZ do programa">REZ cheia: ${esc(p.nome)}</button>`)
    ].join('');
    return `<div class="net-hud"><div class="grupo-npc">Habilidades de Interface</div><div class="net-habilidades">${botoes}</div>
      ${programas ? `<div class="grupo-npc">Programas do deck</div><div class="net-habilidades">${programas}</div>` : ''}
      ${doDeckExtra ? `<div class="combate-acoes">${doDeckExtra}</div>` : ''}
      <div class="campo-linha"><label class="campo mod">Mod <input data-net-campo="mod" type="number" min="-30" max="30" value="${campos.mod}"></label>
        ${token && token.sorte ? `<label class="campo mod" title="A Sorte gasta na próxima rolagem">Sorte <input data-net-campo="sorte" type="number" min="0" max="${token.sorte.atual}" value="${Math.min(campos.sorte, token.sorte.atual)}"></label>` : ''}</div>
      ${fundo ? `<label class="campo">O vírus <input data-net-campo="virus" type="text" maxlength="120" placeholder="O que ele faz (o mestre define a DV e o custo)" value="${esc(campos.virus)}"></label>` : ''}
      ${controles.length ? `<div class="net-controle"><div class="grupo-npc">Nó de controle tomado</div>
        ${htmlDasLigacoes(corredor)}
        <div class="campo-linha"><label class="campo cresce"><input data-net-campo="comando" type="text" maxlength="200" placeholder="O comando (abrir a porta, girar a torreta…)" value="${esc(campos.comando)}"></label><button class="botao pequeno principal" type="button" data-net-comandar>Comandar</button></div></div>` : ''}
      <div class="combate-acoes"><button class="botao vazado pequeno" type="button" data-net-desconectar${corredor.preso > 0 && !gm() ? ' disabled title="O Kraken te prende: só a desconexão insegura."' : ' title="Desconectar com segurança (1 Ação NET em combate)"'}>Desconectar</button>
        <button class="botao vazado pequeno perigo" type="button" data-net-desconectar="inseguro" title="Arrancar o plugue: a desconexão insegura">${gm() ? 'Derrubar da NET' : 'Desconexão insegura'}</button></div></div>`;
  }
  // O que o nó de controle tomado comanda (1 Ação NET por comando): o estado de agora e os botões.
  function htmlDasLigacoes(corredor) {
    return (corredor.controles || []).map(controle => `<div class="net-ligacoes"><small>${esc(controle.nome)}</small>${controle.ligacoes.length ? `<ul>${controle.ligacoes.map(ligacao => `<li><span><b>${esc(ligacao.nome)}</b> · ${esc(ligacao.texto)}</span>
      <span class="net-ligacao-acoes">${ligacao.acoes.map(([acao, rotulo]) => `<button class="botao pequeno" type="button" data-net-acionar="${esc(controle.chave)}" data-indice="${ligacao.indice}" data-acao="${esc(acao)}" title="1 Ação NET em combate">${esc(rotulo)}</button>`).join('')}</span></li>`).join('')}</ul>` : '<p class="nota">O mestre não ligou nada da cena a este nó: escreva o comando.</p>'}</div>`).join('');
  }
  function htmlDoMestreNaNet(run, nos, escolhido) {
    const sel = nos.find(no => no.id === escolhido);
    return `<div class="net-mestre"><div class="grupo-npc">Mestre</div><div class="combate-acoes">
      ${sel && sel.visto === false ? `<button class="botao vazado pequeno" type="button" data-net-revelar="${esc(sel.id)}">Revelar este andar</button>` : ''}
      ${run.mapa ? '' : '<button class="botao vazado pequeno" type="button" data-net-revelar="tudo">Revelar o mapa</button>'}
      <button class="botao vazado pequeno perigo" type="button" data-net-reiniciar>Reiniciar a arquitetura</button></div></div>`;
  }
  // O registro do netrun (o mais novo em cima): o que cada um fez e, só aqui, o que o arquivo e o nó revelaram.
  const htmlDoRegistroDaNet = run => `<div class="grupo-npc">Registro da NET</div><ol class="net-log">${run.log.slice(-15).reverse().map(item => `<li class="${esc(item.tipo)}"><small>${esc(hora(item.t))}</small> ${esc(item.texto)}</li>`).join('') || '<li class="nota">Nada ainda.</li>'}</ol>`;

  // ---------------- O Neuroport (M13, fase 5) ----------------
  // Na aba NET, acima do netrun: o netrunner fora da arquitetura, os alvos à vista no alcance do Jack In, as ligações (o
  // Breach, os quickhacks do Rank e o Jack Out) e, para o dono do alvo, quem ele percebeu no Neuroport. O servidor confere
  // tudo (o Neuroport do alvo, a parede no meio, as Ações NET): a lista é só a sugestão.
  const NEUROPORT_VAZIO = { ligacoes: [], invasores: [], pedidos: [], acoes: {} };
  const neuroportDaCena = () => (S.cena && S.cena.neuroport) || NEUROPORT_VAZIO;
  const meusNetrunners = () => [...S.tokens.values()].filter(token => (gm() || token.meu) && token.netrunner && token.netrunner.rank > 0 && !token.morto && !token.naNet);
  function netrunnerDoNeuroport() {
    const lista = meusNetrunners();
    return lista.find(token => token.id === S.neuroportToken) || lista.find(token => token.id === S.selecionado) || lista[0] || null;
  }
  function htmlDoNeuroport() {
    const dados = neuroportDaCena();
    const atual = netrunnerDoNeuroport();
    const invasores = dados.invasores || [];
    const pedidos = dados.pedidos || [];
    if (!atual && !invasores.length && !pedidos.length) return '';
    // A defesa do alvo (a onda 5): quem está no Neuroport dos tokens dele (o mestre vê também quem não foi percebido), com
    // o Expulsar e, no cabo, o Arrancar; e os pedidos de conexão direta.
    const dados2 = (item, extra = '') => `data-token="${esc(item.alvo)}" data-netrunner="${esc(item.netrunner)}"${extra}`;
    const avisos = invasores.map(item => `<div class="aviso net-invasor"><p>${item.escondido ? `<span class="tag" title="O alvo não sabe: só você vê.">não percebido</span> <b>${esc(item.nome)}</b> está no Neuroport de <b>${esc(item.alvoNome)}</b>` : `<b>${esc(item.alvoNome)}</b> percebeu <b>${esc(item.nome)}</b> no Neuroport dele`}${item.direta ? ', ligado pelo cabo do Personal Link' : ''}.</p>
      <div class="campo-linha">${item.escondido ? '' : `<button class="botao pequeno" type="button" data-npd="expulsar" ${dados2(item)} title="Uma Ação: WILL + Concentração + 1d10 contra a Interface + 1d10 dele; o empate é dele">Expulsar</button>`}${item.direta ? `<button class="botao vazado pequeno" type="button" data-npd="cabo" ${dados2(item)} title="Ele cai à força (o Jack Out inseguro)">Arrancar o cabo</button>` : ''}</div></div>`).join('')
      + pedidos.map(item => `<div class="aviso net-invasor"><p><b>${esc(item.nome)}</b> quer se ligar direto ao Neuroport de <b>${esc(item.alvoNome)}</b> pelo Personal Link (o cabo).</p>
      <div class="campo-linha"><button class="botao pequeno" type="button" data-npd="aceitar" ${dados2(item)}>Aceitar</button><button class="botao vazado pequeno" type="button" data-npd="recusar" ${dados2(item)}>Recusar</button></div></div>`).join('');
    if (!atual) return `<section class="net-neuroport" aria-label="Neuroport">${avisos}</section>`;
    const lista = meusNetrunners();
    const chips = lista.length > 1 ? `<div class="net-chips">${lista.map(token => `<button class="${token === atual ? 'ativo' : ''}" type="button" data-np-token="${esc(token.id)}">${esc(token.nome)}</button>`).join('')}</div>` : '';
    const ligacoes = (dados.ligacoes || []).filter(item => item.netrunner === atual.id);
    const alcance = NET.alcanceDoJackIn(atual.netrunner);
    const alvos = [...S.tokens.values()].filter(token => token !== atual && !token.morto && !ligacoes.some(item => item.alvo === token.id))
      .map(token => ({ token, metros: medir(atual, token).metros })).filter(item => item.metros <= alcance).sort((a, b) => a.metros - b.metros);
    const escolhido = alvos.some(item => item.token.id === S.netCampos.alvoNeuroport) ? S.netCampos.alvoNeuroport : alvos.length ? alvos[0].token.id : '';
    const acoes = dados.acoes && dados.acoes[atual.id];
    const doRank = NET.quickhacksDoRank(atual.netrunner.rank);
    const quickhack = doRank.some(item => item.chave === S.netCampos.quickhack) ? S.netCampos.quickhack : doRank.length ? doRank[0].chave : '';
    const opcoes = doRank.map(item => `<option value="${esc(item.chave)}"${item.chave === quickhack ? ' selected' : ''}>${esc(item.nome)} (DV${item.dv})${item.alerta ? '' : ', não alerta'}</option>`).join('');
    const linha = ligacao => {
      const faltam = ligacao.quantos - ligacao.passados;
      const passwalls = ligacao.quantos ? `Passwalls ${ligacao.passados} de ${ligacao.quantos} (DV ${ligacao.dv})` : 'sem Passwall';
      const comando = faltam > 0
        ? `<button class="botao pequeno" type="button" data-np="breach" data-alvo="${esc(ligacao.alvo)}" title="Interface + 1d10 contra DV ${ligacao.dv} (1 Ação NET)">Breach</button>`
        : `<select data-net-campo="quickhack" aria-label="Quickhack" title="${esc((NET.quickhackDe(quickhack) || {}).texto || '')}">${opcoes}</select>
          <button class="botao pequeno" type="button" data-np="quickhack" data-alvo="${esc(ligacao.alvo)}"${ligacao.jaFez ? ' disabled title="Um quickhack por alvo por turno: já foi nesta rodada."' : ' title="Interface + 1d10 contra a DV do quickhack (1 Ação NET)"'}>Quickhack</button>`;
      return `<li><div><b>${esc(ligacao.nome)}</b> ${ligacao.direta ? '<span class="tag" title="Pelo Personal Link: uma Ação NET a mais, os Passwalls passados; a mais de 2 m, cai.">cabo</span> ' : ''}${ligacao.percebido ? '<span class="tag perigo" title="O alvo sabe que você está no Neuroport dele.">percebido</span>' : '<span class="tag sucesso" title="O alvo não sabe de você.">sem ser percebido</span>'} <small>${passwalls}</small></div>
        <small class="nota">${ligacao.andares.map(esc).join(' → ')}</small>
        <div class="campo-linha">${comando}<button class="botao vazado pequeno" type="button" data-np="jackout" data-alvo="${esc(ligacao.alvo)}" title="Sair com segurança">Jack Out</button></div></li>`;
    };
    return `<section class="net-neuroport" aria-label="Neuroport">
      <div class="net-topo"><b>Neuroport</b><small>${esc(atual.nome)} · Interface ${atual.netrunner.rank} · alcance ${alcance} m</small>${acoes ? `<span class="tag" title="As Ações NET fora da arquitetura, nesta rodada.">Ações NET ${acoes.usadas} de ${acoes.max}</span>` : ''}</div>
      ${chips}${avisos}
      <div class="campo-linha">${alvos.length
        ? `<select data-net-campo="alvoNeuroport" aria-label="Alvo do Jack In">${alvos.map(item => `<option value="${esc(item.token.id)}"${item.token.id === escolhido ? ' selected' : ''}>${esc(item.token.nome)} (${item.metros} m)</option>`).join('')}</select>
          <label class="mini">Mod <input data-net-campo="modNeuroport" type="number" min="-30" max="30" value="${Number(S.netCampos.modNeuroport) || 0}"></label>
          <button class="botao pequeno" type="button" data-np="jackin" data-alvo="${esc(escolhido)}" title="Interface + 1d10 contra o WILL + 1d10 do alvo; falhando, entra, mas ele percebe (1 Ação NET)${NET.pedeOFirewall(atual.netrunner.rank) ? '. Antes, o firewall de fábrica: Interface + 1d10 contra DV6' : ''}">Jack In</button>
          ${(alvos.find(item => item.token.id === escolhido) || {}).metros <= NET.CONEXAO_DIRETA.alcance
            ? `<button class="botao vazado pequeno" type="button" data-np="direta" data-alvo="${esc(escolhido)}" title="Pelo Personal Link, sem rolar contra o alvo: inconsciente ou agarrado, liga; acordado, o dono aceita ou não. Uma Ação NET a mais por turno e os Passwalls passados (1 Ação NET)">Conexão direta</button>`
            : `<button class="botao vazado pequeno" type="button" disabled title="O cabo do Personal Link vai até ${NET.CONEXAO_DIRETA.alcance} m.">Conexão direta</button>`}`
        : `<p class="nota">Ninguém a até ${alcance} m para o Jack In.</p>`}</div>
      ${ligacoes.length ? `<ul class="net-neuroport-ligacoes">${ligacoes.map(linha).join('')}</ul>` : ''}
    </section>`;
  }
  $('#net-runs').addEventListener('change', event => {
    const campo = event.target.dataset.netCampo;
    if (campo === 'alvoNeuroport' || campo === 'quickhack') { S.netCampos[campo] = event.target.value; renderNetruns(); }
  });
  $('#net-runs').addEventListener('click', event => {
    const defesa = event.target.closest('[data-npd]');
    if (defesa) {
      const acao = defesa.dataset.npd;
      const corpo = { token: defesa.dataset.token, netrunner: defesa.dataset.netrunner };
      const tipo = acao === 'aceitar' || acao === 'recusar' ? 'net.consentir' : `net.${acao}`;
      if (tipo === 'net.consentir') corpo.aceitar = acao === 'aceitar';
      defesa.disabled = true;
      op(tipo, corpo).then(({ resultado }) => { if (acao === 'expulsar' && resultado) aviso(resultado.expulsou ? `Expulso (${resultado.total} contra ${resultado.defesa}).` : `Não conseguiu expulsar (${resultado.total} contra ${resultado.defesa}).`); }).catch(() => {}).finally(() => renderNetruns());
      return;
    }
    const chip = event.target.closest('[data-np-token]');
    if (chip) { S.neuroportToken = chip.dataset.npToken; renderNetruns(); return; }
    const botao = event.target.closest('[data-np]');
    const atual = botao && netrunnerDoNeuroport();
    if (!atual || !botao.dataset.alvo) return;
    const tipo = botao.dataset.np;
    const corpo = { token: atual.id, alvo: botao.dataset.alvo };
    if (tipo !== 'jackout') corpo.mod = Number(S.netCampos.modNeuroport) || 0;
    if (tipo === 'quickhack') corpo.quickhack = S.netCampos.quickhack || (NET.quickhacksDoRank(atual.netrunner.rank)[0] || {}).chave;
    botao.disabled = true;
    op(`net.${tipo}`, corpo).then(() => { S.netCampos.modNeuroport = 0; }).catch(() => {}).finally(() => renderNetruns());
  });

  function renderNetruns() {
    const caixa = $('#net-runs');
    renderAbaDaNet();
    const runs = runsDaCena();
    // Quem está digitando num campo da janela continua: o campo volta com o foco e o cursor no lugar.
    const ativo = document.activeElement;
    const campo = ativo && caixa.contains(ativo) ? ativo.dataset.netCampo : '';
    const cursor = campo && ativo.type === 'text' ? [ativo.selectionStart, ativo.selectionEnd] : null;
    const neuroport = htmlDoNeuroport();
    mudou('neuroport', neuroport);
    if (!runs.length) {
      caixa.innerHTML = neuroport + (gm() ? '<p class="nota net-ninguem" title="Ponha um ponto de acesso pela ferramenta NET (K); o jogador conecta clicando nele.">Ninguém na NET nesta cena.</p>' : '');
      if (campo) { const novo = caixa.querySelector(`[data-net-campo="${campo}"]`); if (novo) novo.focus(); }
      return;
    }
    const run = netrunAberto();
    S.netAberto = run.ponto;
    const nos = nosDoNetrun(run);
    const corredor = corredorAberto(run);
    if (corredor) S.netCorredor = corredor.token;
    const escolhido = S.netNo && (S.netNo === NET.ENTRADA || nos.some(no => no.id === S.netNo)) ? S.netNo : corredor ? corredor.no : NET.ENTRADA;
    const token = corredor && S.tokens.get(corredor.token);
    const meus = run.corredores.filter(item => item.meu);
    const outros = runs.length > 1 ? `<div class="net-chips">${runs.map(item => `<button class="${item === run ? 'ativo' : ''}" type="button" data-net-run="${esc(item.ponto)}">${esc(item.nome)} <small>${item.corredores.length}</small></button>`).join('')}</div>` : '';
    const chips = meus.length > 1 ? `<div class="net-chips">${meus.map(item => `<button class="${corredor && item.token === corredor.token ? 'ativo' : ''}" type="button" data-net-corredor="${esc(item.token)}">${esc(item.nome)}</button>`).join('')}</div>` : '';
    caixa.innerHTML = `${neuroport}${outros}<div class="net-topo"><b>${esc(run.arquitetura)}</b><span>DV ${run.dv}</span><small>${esc(run.nome)}</small>${run.mapa ? '<span class="tag sucesso">mapa revelado</span>' : ''}</div>
      ${chips}${corredor ? htmlDoCorredor(nos, corredor, token) : '<p class="nota">Ninguém conectado neste ponto agora.</p>'}
      <div class="net-mapa">${svgDoNetrun(run, nos, corredor, escolhido)}</div>
      ${htmlDoAndar(nos, corredor, escolhido)}
      ${corredor ? htmlDaHud(nos, corredor, token) : ''}
      ${gm() ? htmlDoMestreNaNet(run, nos, escolhido) : ''}
      ${htmlDoRegistroDaNet(run)}`;
    if (campo) {
      const novo = caixa.querySelector(`[data-net-campo="${campo}"]`);
      if (novo) { novo.focus(); if (cursor) novo.setSelectionRange(...cursor); }
    }
    avisarReacaoDaNet(runs);
  }
  // A reação nova do netrunner do jogador (a velocidade, a defesa) abre a aba NET nele e chama a atenção, como a esquiva:
  // o prazo corre.
  function avisarReacaoDaNet(runs) {
    if (gm()) return;
    for (const run of runs) for (const corredor of run.corredores) {
      const r = corredor.meu && corredor.reacao;
      if (!r) continue;
      const chave = `${corredor.token}|${r.tipo}|${r.inimigo}|${r.prazo}`;
      if (S.netAvisada === chave) return;
      S.netAvisada = chave;
      chamarAtencao(r.tipo === 'velocidade' ? 'Black ICE!' : 'Ataque na NET!');
      if (S.netAberto !== run.ponto || S.netCorredor !== corredor.token || !abaVisivel('net')) abrirNet(run.ponto, corredor.token);
      return;
    }
  }
  $('#net-runs').addEventListener('input', event => {
    const campo = event.target.dataset.netCampo;
    if (campo) S.netCampos[campo] = event.target.type === 'number' ? Number(event.target.value) || 0 : event.target.value;
  });
  $('#net-runs').addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.closest('[data-net-no]')) { event.preventDefault(); event.target.closest('[data-net-no]').dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    if (event.key === 'Enter' && event.target.dataset.netCampo === 'comando') $('#net-runs [data-net-comandar]').click();
  });
  $('#net-runs').addEventListener('click', event => {
    const alvo = event.target.closest('[data-net-run], [data-net-corredor], [data-net-no], [data-net-ir], [data-net-hab], [data-net-comandar], [data-net-desconectar], [data-net-revelar], [data-net-reiniciar], [data-net-zap], [data-net-slide], [data-net-atacar], [data-net-reagir], [data-net-programa], [data-net-rez], [data-net-fora], [data-net-atacar-programa], [data-net-backup], [data-net-rez-programa], [data-net-acionar], [data-net-virus]');
    const run = alvo && netrunAberto();
    if (!run) return;
    const corredor = corredorAberto(run);
    const pedir = (tipo, dados = {}) => op(tipo, { ponto: run.ponto, token: corredor && corredor.token, ...dados });
    if (alvo.dataset.netRun) { S.netAberto = alvo.dataset.netRun; S.netNo = null; renderNetruns(); return; }
    if (alvo.dataset.netCorredor) { S.netCorredor = alvo.dataset.netCorredor; S.netNo = null; renderNetruns(); return; }
    if (alvo.dataset.netNo) { S.netNo = alvo.dataset.netNo; renderNetruns(); return; }
    if (alvo.dataset.netRevelar) { op('net.revelar', { ponto: run.ponto, ...(alvo.dataset.netRevelar === 'tudo' ? { tudo: true } : { no: alvo.dataset.netRevelar }) }).catch(() => {}); return; }
    if (alvo.hasAttribute('data-net-reiniciar')) {
      if (confirm('Reiniciar a arquitetura? O Black ICE e as senhas voltam, o mapa some e quem está conectado volta ao ponto de acesso.')) op('net.reiniciar', { ponto: run.ponto }).catch(() => {});
      return;
    }
    if (alvo.dataset.netRez) {
      const valor = prompt('A REZ deste inimigo agora:');
      if (valor !== null && valor.trim() !== '') op('net.inimigo.ajustar', { ponto: run.ponto, inimigo: alvo.dataset.netRez, rez: Number(valor) || 0 }).catch(() => {});
      return;
    }
    if (alvo.dataset.netFora) { op('net.inimigo.ajustar', { ponto: run.ponto, inimigo: alvo.dataset.netFora, fora: Boolean(alvo.dataset.fora) }).catch(() => {}); return; }
    if (!corredor) return;
    if (alvo.dataset.netAtacar) {
      const programa = S.netCampos.programaInimigo;
      const doNetrunner = (alvo.closest('.net-contra') || alvo).querySelector('[data-net-campo="programaInimigo"]');
      pedir('net.inimigo.atacar', { inimigo: alvo.dataset.netAtacar, ...(programa && doNetrunner ? { programa } : {}) }).catch(() => {});
      return;
    }
    if (alvo.dataset.netAtacarPrograma) {
      const { mod, sorte } = S.netCampos;
      pedir('net.programa.atacar', { programa: alvo.dataset.netAtacarPrograma, alvo: alvo.dataset.alvo, mod, sorte })
        .then(() => { Object.assign(S.netCampos, { mod: 0, sorte: 0 }); renderNetruns(); }).catch(() => {});
      return;
    }
    if (alvo.hasAttribute('data-net-backup')) { op('net.backup', { token: corredor.token }).catch(() => {}); return; }
    if (alvo.dataset.netAcionar) { pedir('net.acionar', { controle: alvo.dataset.netAcionar, indice: Number(alvo.dataset.indice), acao: alvo.dataset.acao }).catch(() => {}); return; }
    if (alvo.dataset.netVirus) {
      const recusar = alvo.dataset.netVirus === 'recusar';
      pedir('net.virus', recusar ? { recusar: true } : { dv: S.netCampos.dvVirus || 10, acoes: S.netCampos.acoesVirus || 1 }).catch(() => {});
      return;
    }
    if (alvo.dataset.netRezPrograma) { op('net.programa.rez', { token: corredor.token, programa: alvo.dataset.netRezPrograma }).catch(() => {}); return; }
    if (alvo.dataset.netZap || alvo.dataset.netSlide) {
      const { mod, sorte } = S.netCampos;
      pedir('net.habilidade', { habilidade: alvo.dataset.netZap ? 'zap' : 'slide', alvo: alvo.dataset.netZap || alvo.dataset.netSlide, mod, sorte })
        .then(() => { Object.assign(S.netCampos, { mod: 0, sorte: 0 }); renderNetruns(); }).catch(() => {});
      return;
    }
    if (alvo.hasAttribute('data-net-reagir')) {
      pedir('net.reagir', { sorte: S.netCampos.sorte }).then(() => { S.netCampos.sorte = 0; renderNetruns(); }).catch(() => {});
      return;
    }
    if (alvo.dataset.netPrograma) { pedir('net.programa', { programa: alvo.dataset.netPrograma, ativo: Boolean(alvo.dataset.ativo) }).catch(() => {}); return; }
    if (alvo.dataset.netIr) { S.netNo = null; pedir('net.mover', { destino: alvo.dataset.netIr }).catch(() => renderNetruns()); return; }
    if (alvo.dataset.netHab) {
      const habilidade = alvo.dataset.netHab;
      const { mod, sorte, virus } = S.netCampos;
      pedir('net.habilidade', { habilidade, mod, sorte, ...(habilidade === 'virus' ? { texto: virus } : {}) })
        .then(() => { Object.assign(S.netCampos, { mod: 0, sorte: 0 }, habilidade === 'virus' ? { virus: '' } : {}); renderNetruns(); }).catch(() => {});
      return;
    }
    if (alvo.hasAttribute('data-net-comandar')) {
      const texto = S.netCampos.comando.trim();
      if (!texto) { aviso('Escreva o comando.'); return; }
      pedir('net.comandar', { texto }).then(() => { S.netCampos.comando = ''; renderNetruns(); }).catch(() => {});
      return;
    }
    if (alvo.hasAttribute('data-net-desconectar')) {
      const inseguro = alvo.dataset.netDesconectar === 'inseguro';
      if (inseguro && !confirm(gm() ? `Derrubar ${corredor.nome} da NET (desconexão insegura)?` : 'Arrancar o plugue (desconexão insegura)?')) return;
      pedir('net.desconectar', { inseguro }).catch(() => {});
    }
  });

  // ---------------- Áudio ----------------
  // O tocador (mesa-tocador.js) toca o que o servidor manda; aqui ficam o que cada um vê na aba Áudio e o botão de som
  // do topo. O mestre monta as playlists e toca; o navegador do mestre avisa quando a música acaba (audio.fim), e o de
  // cada um conta quanto ela dura, para o servidor passar sozinho sem o mestre (audio.duracao).
  const CANAIS = ['musica', 'ambiente'];
  const NOME_DO_CANAL = { musica: 'Música', ambiente: 'Ambiente' };
  const tempo = segundos => { const s = Math.max(0, Math.floor(segundos || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const avisosDeSom = new Set();
  const tocador = window.MesaTocador ? window.MesaTocador.criar({
    caixa: $('#tocador'),
    aoTerminar: (canal, alvo) => { if (gm()) op('audio.fim', { canal, faixa: alvo.faixa.id, inicio: alvo.inicio }).catch(() => {}); },
    // A duração (0: o vídeo não abre): com ela, o servidor passa para a próxima mesmo sem a página do mestre.
    aoSaber: (canal, alvo, duracao) => { op('audio.duracao', { canal, faixa: alvo.faixa.id, inicio: alvo.inicio, duracao }, { quieto: true }).catch(() => {}); },
    // Um aviso por música (o erro se repete a cada conferência).
    aoErro: (canal, alvo, texto) => { const marca = `${alvo.faixa.id}@${alvo.inicio}`; if (!avisosDeSom.has(marca)) { avisosDeSom.add(marca); aviso(texto, 'erro'); } },
    aoMudar: () => { renderSom(); atualizarProgresso(); }
  }) : null;
  // O volume de cada canal fica neste aparelho.
  const nivelGuardado = canal => { const valor = Number(store.get(`som:${canal}`)); return store.get(`som:${canal}`) !== null && Number.isFinite(valor) ? Math.min(1, Math.max(0, valor)) : 0.8; };
  if (tocador) for (const canal of CANAIS) tocador.volume(canal, nivelGuardado(canal));
  // O navegador só deixa tocar depois de um clique na página: o primeiro clique (ou tecla) liga o som.
  // ---------------- O som com lugar: quem ouve quanto (M27, onda 4) ----------------
  // Quem ouve, como no Foundry 14 (getListenerPositions): o jogador, pelo token escolhido dele ou, sem escolha, por todos
  // os dele; o mestre, pelos tokens do Ver como, pelo token escolhido ou, na ferramenta Sons, de onde está o mouse; sem
  // nada disso, o mestre não ouve os sons do mapa. O volume é o do canal Ambiente de cada um; a outra aba que toca cala esta.
  const SONS = window.MesaSons && SM ? window.MesaSons.criar() : null;
  function quemOuve() {
    const ponto = token => ({ x: token.vx, y: token.vy });
    const tokens = [...S.tokens.values()];
    if (S.como) return tokens.filter(token => S.como.ids.has(token.id)).map(ponto);
    const escolhido = S.selecionado && S.tokens.get(S.selecionado);
    if (gm()) return escolhido ? [ponto(escolhido)] : S.ferramenta === 'sons' && S.mouse ? [S.mouse] : [];
    if (escolhido && escolhido.meu) return [ponto(escolhido)];
    return tokens.filter(token => token.meu).map(ponto);
  }
  function tocarSons() {
    if (!SONS) return;
    const sons = S.cena ? sonsDaCena().map(som => ({ ...somVisto(som), raio: metrosEmPx(som.raio) })) : [];
    const agora = sons.length ? SM.tocando({ sons, ouvintes: quemOuve(), paredes: S.cena.paredes || [], escuridao: (S.cena.luz && S.cena.luz.escuridao) || 0 }) : new Map();
    SONS.aplicar([...agora.values()].map(({ chave, som, ganho, abafado }) => ({ chave, url: som.url, ganho, abafado, repetir: som.repetir !== false })), tocador && tocador.calado ? 0 : nivelGuardado('ambiente'));
  }
  if (SONS) setInterval(tocarSons, 250);
  const liberarSom = () => { if (tocador && tocador.bloqueado) tocador.liberar(); if (SONS) SONS.liberar(); };
  document.addEventListener('pointerdown', liberarSom, true);
  document.addEventListener('keydown', liberarSom, true);

  // ---------------- Uma aba toca o som ----------------
  // A mesa aberta em duas abas (duas campanhas, ou a mesma duas vezes) tocaria as duas trilhas por cima uma da outra. As
  // abas combinam pelo BroadcastChannel: das que têm som tocando, toca a do último "Tocar aqui"; sem clique, a que começou
  // primeiro. As outras ficam no volume zero, no ponto certo, e o botão do som diz onde toca, com o Tocar aqui.
  // Sem pulso (a aba de fundo quase não roda): a aba avisa ao sair, e a que volta à vista pergunta quem ainda está aberto.
  const SOM = { id: Math.random().toString(36).slice(2), canal: null, outras: new Map(), clique: 0, inicio: 0, conferindo: null };
  try { SOM.canal = new BroadcastChannel('mesa:som'); } catch { SOM.canal = null; }
  const temSom = () => Boolean(tocador) && CANAIS.some(canal => { const estado = tocador.estado(canal); return Boolean(estado.alvo) && !estado.pausado; });
  const minhaAba = () => ({ id: SOM.id, nome: (S.campanhaInfo && S.campanhaInfo.nome) || 'outra mesa', tem: temSom(), clique: SOM.clique, inicio: SOM.inicio });
  const avisarAbas = tipo => { if (SOM.canal) SOM.canal.postMessage({ tipo, ...minhaAba() }); };
  const ganhaDe = (a, b) => (a.clique !== b.clique ? a.clique > b.clique : a.inicio !== b.inicio ? a.inicio < b.inicio : a.id < b.id);
  function donaDoSom() {
    let dona = null;
    for (const aba of [minhaAba(), ...SOM.outras.values()]) if (aba.tem && (!dona || ganhaDe(aba, dona))) dona = aba;
    return dona;
  }
  function combinarSom() {
    if (!tocador) return;
    const dona = donaDoSom();
    tocador.calar(Boolean(dona) && dona.id !== SOM.id);
    renderSom();
  }
  // O som desta aba começou ou parou: as outras ficam sabendo.
  function somMudou() {
    const tem = temSom();
    if (tem !== Boolean(SOM.inicio)) { SOM.inicio = tem ? Date.now() : 0; avisarAbas('estado'); }
    combinarSom();
  }
  function tocarAqui() {
    SOM.clique = Date.now();
    avisarAbas('estado');
    combinarSom();
    if (tocador.bloqueado) tocador.liberar();
  }
  if (SOM.canal) {
    SOM.canal.addEventListener('message', ({ data }) => {
      if (!data || data.id === SOM.id) return;
      if (SOM.conferindo) SOM.conferindo.add(data.id);
      if (data.tipo === 'saiu') SOM.outras.delete(data.id);
      else SOM.outras.set(data.id, { id: String(data.id), nome: String(data.nome || ''), tem: Boolean(data.tem), clique: Number(data.clique) || 0, inicio: Number(data.inicio) || 0 });
      if (data.tipo === 'quem') avisarAbas('estado');
      combinarSom();
    });
    window.addEventListener('pagehide', () => avisarAbas('saiu'));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      const responderam = new Set();
      SOM.conferindo = responderam;
      avisarAbas('quem');
      setTimeout(() => {
        if (SOM.conferindo !== responderam) return;
        SOM.conferindo = null;
        for (const id of [...SOM.outras.keys()]) if (!responderam.has(id)) SOM.outras.delete(id);
        combinarSom();
      }, 600);
    });
    avisarAbas('quem');
  }

  function receberAudio(data) {
    S.audio = data;
    if (tocador) { tocador.aplicar(data); somMudou(); }
    renderAudio();
    renderSom();
    fecharConfigsDeAudio();
    if (gm()) renderCenaPainel();
  }
  // O botão do topo: "Ligar o som" quando o navegador segurou; senão, o que toca (abre a aba Áudio).
  function renderSom() {
    const botao = $('#som');
    if (!tocador) { botao.hidden = true; return; }
    const tocando = CANAIS.map(canal => tocador.estado(canal)).filter(estado => estado.alvo);
    // Calada: o som toca noutra aba da mesa (a dona); o botão diz qual e passa o som para esta.
    const dona = tocador.calado ? donaDoSom() : null;
    const segurado = !dona && tocador.bloqueado && tocando.some(estado => !estado.pausado);
    botao.hidden = !tocando.length;
    botao.classList.toggle('bloqueado', segurado);
    botao.classList.toggle('calado', Boolean(dona));
    const principal = tocando.find(estado => !estado.pausado) || tocando[0];
    // O nome da outra campanha encurta; o Tocar aqui fica inteiro.
    if (dona) botao.innerHTML = `<span class="som-onde">♪ tocando em: ${esc(dona.nome)}</span><b class="som-aqui">Tocar aqui</b>`;
    else botao.textContent = segurado ? '♪ Ligar o som' : principal ? `♪ ${principal.alvo.faixa.nome}${principal.pausado ? ' (pausada)' : ''}` : '';
    botao.title = dona ? 'O som toca noutra aba da mesa. Clique para tocar nesta.' : segurado ? 'O navegador só toca som depois de um clique na página' : 'Áudio: o que toca e o seu volume';
  }
  $('#som').addEventListener('click', () => {
    if (tocador && tocador.calado) { tocarAqui(); return; }
    if (tocador && tocador.bloqueado) { tocador.liberar(); return; }
    abrirAba('audio');
    abrirPainel(true);
  });
  $('#tocador-min').addEventListener('click', () => {
    const minimizado = !$('#tocador').classList.contains('minimizado');
    $('#tocador').classList.toggle('minimizado', minimizado);
    $('#tocador-min').textContent = minimizado ? '▢' : '–';
    $('#tocador-min').title = minimizado ? 'Mostrar o vídeo' : 'Esconder o vídeo (a música continua)';
    store.set('tocador', minimizado ? 'min' : '');
  });
  if (store.get('tocador') === 'min') $('#tocador-min').click();

  // A posição de cada canal anda a cada segundo, sem refazer a aba (o controle que a pessoa arrasta fica onde está).
  let segurando = false;
  let audioPendente = false;
  function atualizarProgresso() {
    if (!tocador) return;
    for (const canal of CANAIS) {
      const barra = $(`#audio-painel [data-ir="${canal}"]`);
      if (!barra) continue;
      const estado = tocador.estado(canal);
      barra.max = String(Math.max(1, Math.round(estado.duracao * 10) / 10));
      if (!(segurando && document.activeElement === barra)) barra.value = String(Math.floor(estado.posicao * 10) / 10);
      const saida = $(`#audio-painel [data-tempo="${canal}"]`);
      if (saida) saida.textContent = `${tempo(estado.posicao)} / ${estado.duracao ? tempo(estado.duracao) : '–:––'}`;
    }
  }
  setInterval(atualizarProgresso, 1000);

  // A aba Áudio como as Playlists do Foundry: no alto, o Criar playlist, o Parar tudo e a busca (do mestre); o Tocando
  // agora mostra só o canal que toca (a música, o tempo, o seu volume e, do mestre, ❚❚ ⏭ ■); embaixo, as playlists
  // recolhidas. O resto (canal, ordem, repetir, renomear, mover, apagar) fica no botão direito (ou no ⋯) e nas janelas
  // Configurar.
  const ICONE_AUDIO = {
    tocar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
    pausar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.5v13M15.5 5.5v13"/></svg>',
    proxima: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5.5l9 6.5-9 6.5zM18 5.5v13"/></svg>',
    parar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="1"/></svg>',
    volume: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/></svg>',
    enviar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4.5M7.5 9 12 4.5 16.5 9M5 15v4.5h14V15"/></svg>'
  };
  const AUDIO = { busca: '' };
  const playlistsDoAudio = () => (S.audio && S.audio.playlists) || [];
  const canalTocando = canal => (S.audio && S.audio.canais ? S.audio.canais[canal] : null);
  const playlistDoAudio = id => playlistsDoAudio().find(item => item.id === id);
  function faixaDoAudio(id) {
    for (const playlist of playlistsDoAudio()) {
      const faixa = playlist.faixas.find(item => item.id === id);
      if (faixa) return { playlist, faixa };
    }
    return null;
  }
  const faixaTocando = faixa => CANAIS.find(canal => { const alvo = canalTocando(canal); return Boolean(alvo && alvo.faixa.id === faixa.id); });
  // O servidor manda o nome da playlist que toca, não o id: a que toca é a que tem a música que toca.
  const playlistTocando = playlist => { const alvo = canalTocando(playlist.canal); return Boolean(alvo && playlist.faixas.some(item => item.id === alvo.faixa.id)); };
  function htmlDoCanal(canal) {
    const alvo = canalTocando(canal);
    const nivel = tocador ? tocador.estado(canal).nivel : 0.8;
    const pausada = Boolean(alvo && alvo.pausa !== null);
    const bt = (acao, icone, titulo, classe = '') => `<button class="canal-bt${classe}" type="button" data-audio="${acao}" data-canal="${canal}" title="${titulo}" aria-label="${titulo}: ${NOME_DO_CANAL[canal]}">${icone}</button>`;
    return `<div class="canal${pausada ? ' pausada' : ''}" data-canal="${canal}">
        <div class="canal-topo"><span class="canal-rotulo">${NOME_DO_CANAL[canal]}</span><span class="canal-faixa" title="${esc(alvo.faixa.nome)}">${esc(alvo.faixa.nome)}</span>
          ${gm() ? `<span class="canal-bts">${pausada ? bt('continuar', ICONE_AUDIO.tocar, 'Continuar') : bt('pausar', ICONE_AUDIO.pausar, 'Pausar')}${bt('proxima', ICONE_AUDIO.proxima, alvo.fila ? 'Próxima' : 'Próxima (é a última da fila: para depois dela)')}${bt('parar', ICONE_AUDIO.parar, 'Parar', ' perigo')}</span>` : ''}</div>
        <small class="canal-de">${esc(alvo.playlist)}${alvo.faixa.youtube ? ' · YouTube' : ''}${alvo.faixa.repetir ? ' · repete' : ''}${pausada ? ' · pausada' : ''}</small>
        <div class="canal-barra"><input type="range" min="0" max="1" step="0.1" value="0" data-ir="${canal}" aria-label="Posição da música"${gm() ? '' : ' disabled'}><output data-tempo="${canal}">0:00</output></div>
        <label class="canal-volume" title="O seu volume: fica só neste aparelho">${ICONE_AUDIO.volume}<input type="range" min="0" max="1" step="0.01" value="${nivel}" data-volume="${canal}" aria-label="Seu volume: ${NOME_DO_CANAL[canal]}"><output>${Math.round(nivel * 100)}%</output></label>
      </div>`;
  }
  function htmlDaFaixa(faixa) {
    const canal = faixaTocando(faixa);
    const tocar = canal ? `<button class="musica-tocar parar" type="button" data-audio="parar" data-canal="${canal}" title="Parar" aria-label="Parar ${esc(faixa.nome)}">${ICONE_AUDIO.parar}</button>`
      : `<button class="musica-tocar" type="button" data-tocar-faixa="${esc(faixa.id)}" title="Tocar para todos" aria-label="Tocar ${esc(faixa.nome)}">${ICONE_AUDIO.tocar}</button>`;
    return `<li class="${canal ? 'tocando' : ''}" data-faixa-linha="${esc(faixa.id)}"><div class="musica-linha">${tocar}
        <span class="musica-nome" title="${esc(faixa.nome)}">${esc(faixa.nome)}</span><small>${faixa.youtube ? 'YouTube' : 'arquivo'}${faixa.repetir ? ' · ⟲' : ''}</small>
        <button class="musica-mais" type="button" data-faixa-menu="${esc(faixa.id)}" title="Repetir, mover, configurar e tirar (o mesmo do botão direito)" aria-label="Mais: ${esc(faixa.nome)}">⋯</button></div></li>`;
  }
  function htmlDasPlaylists() {
    const playlists = playlistsDoAudio();
    if (!playlists.length) return '<div class="dir-corpo"><p class="nota dir-dica">Nenhuma playlist ainda. <b>Criar playlist</b> pede o nome e o canal; as do Foundry e a biblioteca do yt-jukebox vêm pelo importador.</p></div>';
    return `<div class="dir-corpo"><ul class="dir-lista audio-lista">${playlists.map(playlist => {
      const tocando = playlistTocando(playlist);
      const tocar = tocando ? `<button class="pl-tocar parar" type="button" data-audio="parar" data-canal="${playlist.canal}" title="Parar" aria-label="Parar ${esc(playlist.nome)}">${ICONE_AUDIO.parar}</button>`
        : `<button class="pl-tocar" type="button" data-tocar-playlist="${esc(playlist.id)}" title="Tocar a playlist para todos" aria-label="Tocar ${esc(playlist.nome)}"${playlist.faixas.length ? '' : ' disabled'}>${ICONE_AUDIO.tocar}</button>`;
      return `<li class="audio-pl${tocando ? ' tocando' : ''}"><details class="playlist" data-playlist="${esc(playlist.id)}"${S.playlistsAbertas.has(playlist.id) ? ' open' : ''}>
        <summary data-playlist-linha="${esc(playlist.id)}">${tocar}<span class="info"><b>${esc(playlist.nome)}</b><small>${NOME_DO_CANAL[playlist.canal]} · ${playlist.faixas.length} ${playlist.faixas.length === 1 ? 'música' : 'músicas'}${playlist.modo === 'aleatorio' ? ' · aleatória' : ''}${playlist.repetir ? ' · repete' : ''}</small></span>
          <button class="pl-mais" type="button" data-playlist-menu="${esc(playlist.id)}" title="Configurar e apagar (o mesmo do botão direito)" aria-label="Mais: ${esc(playlist.nome)}">⋯</button></summary>
        <ol class="musicas">${playlist.faixas.map(htmlDaFaixa).join('')}</ol>
        <div class="pl-adicionar"><input type="text" data-yt-link="${esc(playlist.id)}" placeholder="Link do YouTube (vídeo ou playlist)" aria-label="Link do YouTube: ${esc(playlist.nome)}"><button class="pl-bt" type="button" data-yt-adicionar="${esc(playlist.id)}" title="Adicionar o link" aria-label="Adicionar o link">${DIR.mais}</button>
          <label class="pl-bt pl-enviar" title="Enviar música (MP3, OGG, M4A, WAV ou FLAC)">${ICONE_AUDIO.enviar}<input type="file" accept="audio/*,.mp3,.ogg,.opus,.m4a,.wav,.flac" multiple data-enviar-audio="${esc(playlist.id)}" aria-label="Enviar música: ${esc(playlist.nome)}"></label></div>
      </details></li>`;
    }).join('')}</ul></div>`;
  }
  function topoDoAudio() {
    const tocando = CANAIS.some(canal => canalTocando(canal));
    return `<div class="dir-topo">
        <div class="dir-acoes"><button class="botao pequeno" type="button" data-audio-criar title="O nome e o canal (a música ou o ambiente)">${DIR.mais}<span>Criar playlist</span></button>
          <button class="botao vazado pequeno" type="button" data-audio-parar-tudo title="Para a música e o ambiente"${tocando ? '' : ' disabled'}>${ICONE_AUDIO.parar}<span>Parar tudo</span></button></div>
        ${playlistsDoAudio().length ? `<input id="audio-busca" class="busca" type="search" placeholder="Buscar música ou playlist" aria-label="Buscar música ou playlist" value="${esc(AUDIO.busca)}">` : ''}</div>`;
  }
  // A busca esconde as playlists e as músicas que não batem (pelo nome, sem acento) e abre as que batem pela música.
  function filtrarAudio() {
    const caixa = $('#audio-painel');
    const termo = planoDe(AUDIO.busca.trim());
    caixa.classList.toggle('buscando', Boolean(termo));
    for (const detalhe of $$('details[data-playlist]', caixa)) {
      const playlist = playlistDoAudio(detalhe.dataset.playlist);
      if (!playlist) continue;
      const peloNome = !termo || planoDe(playlist.nome).includes(termo);
      let musicas = 0;
      for (const li of $$('[data-faixa-linha]', detalhe)) {
        const achou = faixaDoAudio(li.dataset.faixaLinha);
        const bate = peloNome || Boolean(achou && planoDe(achou.faixa.nome).includes(termo));
        li.hidden = !bate;
        if (bate && !peloNome) musicas += 1;
      }
      detalhe.closest('li').hidden = !peloNome && !musicas;
      detalhe.open = termo && musicas ? true : S.playlistsAbertas.has(playlist.id);
    }
  }
  function renderAudio() {
    const caixa = $('#audio-painel');
    // Arrastando um controle: refaz quando soltar.
    if (segurando) { audioPendente = true; return; }
    audioPendente = false;
    // O que o mestre está digitando (o link, a busca) continua lá depois de refazer.
    const digitado = $$('input[type=text], input[type=search]', caixa).map(campo => [campo.dataset.ytLink ? `[data-yt-link="${campo.dataset.ytLink}"]` : `#${campo.id}`, campo.value, campo === document.activeElement]);
    const segurado = tocador && tocador.bloqueado && CANAIS.some(canal => { const estado = tocador.estado(canal); return estado.alvo && !estado.pausado; });
    const canais = CANAIS.filter(canal => canalTocando(canal));
    caixa.innerHTML = `${gm() ? topoDoAudio() : ''}<div class="bloco audio-agora"><h3${gm() ? ' title="A música avança sozinha pela sua página: deixe a mesa aberta enquanto toca."' : ''}>Tocando agora</h3>
        ${segurado ? '<button class="botao pequeno" type="button" data-ligar-som>♪ Ligar o som</button><p class="nota">O navegador só toca som depois de um clique na página.</p>' : ''}
        ${canais.length ? canais.map(htmlDoCanal).join('') : '<p class="nota audio-nada">Nada tocando.</p>'}</div>
      ${extras.audio ? extras.audio() : ''}
      ${gm() ? htmlDasPlaylists() : ''}`;
    for (const [seletor, valor, focado] of digitado) {
      const campo = caixa.querySelector(seletor);
      if (!campo) continue;
      campo.value = valor;
      if (focado) { campo.focus(); if (campo.type === 'search') campo.setSelectionRange(valor.length, valor.length); }
    }
    filtrarAudio();
    atualizarProgresso();
  }
  const soltar = () => { if (!segurando) return; segurando = false; if (audioPendente) renderAudio(); };
  $('#audio-painel').addEventListener('pointerdown', event => { if (event.target.matches('input[type=range]')) segurando = true; });
  window.addEventListener('pointerup', () => setTimeout(soltar, 0));
  window.addEventListener('pointercancel', soltar);
  $('#audio-painel').addEventListener('toggle', event => {
    const detalhe = event.target.closest('details[data-playlist]');
    // Aberta pela busca: não conta como aberta pelo mestre.
    if (!detalhe || $('#audio-painel').classList.contains('buscando')) return;
    if (detalhe.open) S.playlistsAbertas.add(detalhe.dataset.playlist); else S.playlistsAbertas.delete(detalhe.dataset.playlist);
  }, true);
  $('#audio-painel').addEventListener('input', event => {
    const alvo = event.target;
    if (alvo.id === 'audio-busca') { AUDIO.busca = alvo.value; filtrarAudio(); return; }
    if (alvo.dataset.volume && tocador) {
      tocador.volume(alvo.dataset.volume, Number(alvo.value));
      store.set(`som:${alvo.dataset.volume}`, alvo.value);
    }
    if (alvo.matches('.canal-volume input[type=range]')) alvo.nextElementSibling.textContent = `${Math.round(Number(alvo.value) * 100)}%`;
    if (alvo.dataset.ir) { const saida = $(`#audio-painel [data-tempo="${alvo.dataset.ir}"]`); if (saida) saida.textContent = `${tempo(Number(alvo.value))} / ${tempo(Number(alvo.max))}`; }
  });
  $('#audio-painel').addEventListener('change', event => {
    const alvo = event.target;
    if (alvo.dataset.ir) op('audio.ir', { canal: alvo.dataset.ir, posicao: Number(alvo.value) }).catch(() => {});
    if (alvo.dataset.enviarAudio && alvo.files.length) enviarMusicas(alvo.dataset.enviarAudio, [...alvo.files]);
  });
  $('#audio-painel').addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    if (event.target.dataset.ytLink) { event.preventDefault(); adicionarYoutube(event.target.dataset.ytLink, event.target); }
  });
  const pararTudo = () => { for (const canal of CANAIS) if (canalTocando(canal)) op('audio.parar', { canal }).catch(() => {}); };
  const pertoDe = botao => { const r = botao.getBoundingClientRect(); return { x: r.left, y: r.bottom, acima: r.top }; };
  $('#audio-painel').addEventListener('click', event => {
    const botao = event.target.closest('button');
    if (!botao) return;
    // Os botões do summary (tocar e ⋯) não abrem nem fecham a playlist.
    if (botao.closest('summary')) event.preventDefault();
    const d = botao.dataset;
    if (botao.hasAttribute('data-ligar-som') && tocador) tocador.liberar();
    if (d.audio) op(`audio.${d.audio}`, { canal: d.canal }).catch(() => {});
    if (d.tocarFaixa) op('audio.tocar', { faixa: d.tocarFaixa }).catch(() => {});
    if (d.tocarPlaylist) op('audio.tocar', { playlist: d.tocarPlaylist }).catch(() => {});
    if (d.faixaMenu) menuDaFaixa(botao.closest('[data-faixa-linha]'), pertoDe(botao));
    if (d.playlistMenu) menuDaPlaylist(botao.closest('[data-playlist-linha]'), pertoDe(botao));
    if (d.ytAdicionar) adicionarYoutube(d.ytAdicionar, $(`#audio-painel [data-yt-link="${d.ytAdicionar}"]`));
    if (botao.hasAttribute('data-audio-criar')) abrirCriarPlaylist();
    if (botao.hasAttribute('data-audio-parar-tudo')) pararTudo();
  });
  // O botão direito na playlist (no toque, segurar o dedo) e o ⋯ dela.
  function menuDaPlaylist(linha, onde) {
    const mostrar = window.Mesa.mostrarMenu;
    const playlist = linha && playlistDoAudio(linha.dataset.playlistLinha);
    if (!mostrar || !gm() || !playlist) return;
    const linhas = [];
    if (playlistTocando(playlist)) linhas.push({ nome: 'Parar', fazer: () => op('audio.parar', { canal: playlist.canal }).catch(() => {}) });
    else if (playlist.faixas.length) linhas.push({ nome: 'Tocar a playlist', fazer: () => op('audio.tocar', { playlist: playlist.id }).catch(() => {}) });
    linhas.push({ nome: 'Configurar…', fazer: () => abrirConfigPlaylist(playlist.id) }, null,
      { nome: 'Apagar a playlist', perigo: true, fazer: () => { if (confirm(`Apagar a playlist "${playlist.nome}" e as ${playlist.faixas.length} músicas dela?`)) op('audio.playlist.apagar', { playlist: playlist.id }).catch(() => {}); } });
    mostrar(playlist.nome, linhas, onde);
  }
  // O botão direito na música e o ⋯ dela.
  function menuDaFaixa(linha, onde) {
    const mostrar = window.Mesa.mostrarMenu;
    const achou = linha && faixaDoAudio(linha.dataset.faixaLinha);
    if (!mostrar || !gm() || !achou) return;
    const { playlist, faixa } = achou;
    const i = playlist.faixas.indexOf(faixa);
    const editar = mudanca => op('audio.faixa.editar', { faixa: faixa.id, ...mudanca }).catch(() => {});
    const canal = faixaTocando(faixa);
    const outras = playlistsDoAudio().filter(item => item.id !== playlist.id);
    const linhas = [canal ? { nome: 'Parar', fazer: () => op('audio.parar', { canal }).catch(() => {}) } : { nome: 'Tocar para todos', fazer: () => op('audio.tocar', { faixa: faixa.id }).catch(() => {}) },
      { nome: faixa.repetir ? 'Não repetir' : 'Repetir esta música', fazer: () => editar({ repetir: !faixa.repetir }) }];
    if (i > 0) linhas.push({ nome: 'Para cima', fazer: () => editar({ mover: 'cima' }) });
    if (i < playlist.faixas.length - 1) linhas.push({ nome: 'Para baixo', fazer: () => editar({ mover: 'baixo' }) });
    if (outras.length) linhas.push({ nome: 'Mover para', abre: true, fazer: lugar => mostrar(`Mover "${faixa.nome}" para`, outras.map(item => ({ nome: item.nome, fazer: () => editar({ playlist: item.id }).then(() => { S.playlistsAbertas.add(item.id); renderAudio(); }) })), lugar) });
    linhas.push({ nome: 'Configurar…', fazer: () => abrirConfigFaixa(faixa.id) }, null,
      { nome: 'Tirar da playlist', perigo: true, fazer: () => { if (confirm(`Tirar "${faixa.nome}" da playlist?`)) op('audio.faixa.apagar', { faixa: faixa.id }).catch(() => {}); } });
    mostrar(faixa.nome, linhas, onde);
  }
  menuNasLinhas($('#audio-painel'), '[data-playlist-linha]', menuDaPlaylist);
  menuNasLinhas($('#audio-painel'), '[data-faixa-linha]', menuDaFaixa);

  // As janelas do Áudio: Criar playlist (o nome e o canal), Configurar a playlist e Configurar a música (o Salvar grava
  // tudo de uma vez e fecha; o Cancelar não muda nada).
  function abrirCriarPlaylist() {
    if (!gm()) return;
    const { corpo, nova } = janelas.abrir({ chave: 'criar-playlist', tipo: 'criar-playlist', titulo: 'Criar playlist', largura: 360, altura: 250, classe: 'audio-config-janela', cor: 'var(--c, #00ffd2)' });
    if (nova) {
      corpo.innerHTML = `<div class="form-grade"><label class="inteiro">Nome <input id="nova-playlist" type="text" maxlength="60" placeholder="Tiroteio, Afterlife, chuva…"></label>
        <label class="inteiro">Canal <select id="nova-playlist-canal"><option value="musica">Música</option><option value="ambiente">Ambiente</option></select></label></div>
        <p class="nota">A música e o ambiente tocam juntos; tocar outra no mesmo canal troca a que tocava.</p>
        <div class="config-rodape"><button class="botao pequeno principal" type="button" data-nova-playlist>Criar</button></div>`;
      corpo.addEventListener('click', event => { if (event.target.closest('[data-nova-playlist]')) criarPlaylist(); });
      corpo.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.id === 'nova-playlist') { event.preventDefault(); criarPlaylist(); } });
    }
    setTimeout(() => { const campo = $('#nova-playlist'); if (campo) campo.focus(); }, 0);
  }
  async function criarPlaylist() {
    const campo = $('#nova-playlist');
    const nome = campo.value.trim();
    if (!nome) { campo.focus(); return; }
    try {
      const { resultado } = await op('audio.playlist.criar', { nome, canal: $('#nova-playlist-canal').value });
      S.playlistsAbertas.add(resultado.playlist);
      janelas.fechar('criar-playlist');
      renderAudio();
    } catch { /* o aviso já saiu */ }
  }
  const opcaoDe = (valor, atual, texto) => `<option value="${valor}"${valor === atual ? ' selected' : ''}>${texto}</option>`;
  function abrirConfigPlaylist(id) {
    const playlist = playlistDoAudio(id);
    if (!gm() || !playlist) return;
    const { corpo, nova } = janelas.abrir({ chave: `playlist-config:${id}`, tipo: 'playlist-config', titulo: `Playlist: ${playlist.nome}`, largura: 380, altura: 320, classe: 'audio-config-janela', cor: 'var(--c, #00ffd2)' });
    if (!nova) return;
    corpo.innerHTML = `<div class="form-grade"><label class="inteiro">Nome <input data-pc="nome" type="text" maxlength="60" value="${esc(playlist.nome)}"></label>
      <label>Canal <select data-pc="canal">${opcaoDe('musica', playlist.canal, 'Música')}${opcaoDe('ambiente', playlist.canal, 'Ambiente')}</select></label>
      <label>Ordem <select data-pc="modo">${opcaoDe('sequencia', playlist.modo, 'Em ordem')}${opcaoDe('aleatorio', playlist.modo, 'Aleatória')}</select></label>
      <label class="marcar inteiro"><input data-pc="repetir" type="checkbox"${playlist.repetir ? ' checked' : ''}> No fim, começar de novo</label></div>
      <div class="config-rodape"><button class="botao pequeno principal" type="button" data-pc-salvar>Salvar</button><button class="botao vazado pequeno" type="button" data-pc-cancelar>Cancelar</button></div>`;
    corpo.addEventListener('click', event => {
      const chave = `playlist-config:${id}`;
      if (event.target.closest('[data-pc-cancelar]')) janelas.fechar(chave);
      if (!event.target.closest('[data-pc-salvar]')) return;
      const campo = nome => corpo.querySelector(`[data-pc="${nome}"]`);
      const mudanca = { playlist: id, canal: campo('canal').value, modo: campo('modo').value, repetir: campo('repetir').checked };
      if (campo('nome').value.trim()) mudanca.nome = campo('nome').value.trim();
      op('audio.playlist.editar', mudanca).then(() => { aviso(`${mudanca.nome || playlist.nome}: playlist salva.`); janelas.fechar(chave); }).catch(() => {});
    });
  }
  function abrirConfigFaixa(id) {
    const achou = faixaDoAudio(id);
    if (!gm() || !achou) return;
    const { playlist, faixa } = achou;
    const { corpo, nova } = janelas.abrir({ chave: `faixa-config:${id}`, tipo: 'faixa-config', titulo: `Música: ${faixa.nome}`, largura: 380, altura: 300, classe: 'audio-config-janela', cor: 'var(--c, #00ffd2)' });
    if (!nova) return;
    corpo.innerHTML = `<div class="form-grade"><label class="inteiro">Nome <input data-fc="nome" type="text" maxlength="120" value="${esc(faixa.nome)}"></label>
      <label class="inteiro">Volume (para todos) <span class="faixa"><input data-fc="volume" type="range" min="0" max="1" step="0.01" value="${faixa.volume}"><output>${Math.round(faixa.volume * 100)}%</output></span></label>
      <label class="marcar inteiro"><input data-fc="repetir" type="checkbox"${faixa.repetir ? ' checked' : ''}> Repetir esta música (ambiente, tema)</label></div>
      <p class="nota">${faixa.youtube ? 'Do YouTube' : 'Arquivo enviado'}, na playlist ${esc(playlist.nome)}.</p>
      <div class="config-rodape"><button class="botao pequeno principal" type="button" data-fc-salvar>Salvar</button><button class="botao vazado pequeno" type="button" data-fc-cancelar>Cancelar</button></div>`;
    corpo.addEventListener('input', event => { if (event.target.dataset.fc === 'volume') event.target.nextElementSibling.textContent = `${Math.round(Number(event.target.value) * 100)}%`; });
    corpo.addEventListener('click', event => {
      const chave = `faixa-config:${id}`;
      if (event.target.closest('[data-fc-cancelar]')) janelas.fechar(chave);
      if (!event.target.closest('[data-fc-salvar]')) return;
      const campo = nome => corpo.querySelector(`[data-fc="${nome}"]`);
      const mudanca = { faixa: id, volume: Number(campo('volume').value), repetir: campo('repetir').checked };
      if (campo('nome').value.trim()) mudanca.nome = campo('nome').value.trim();
      op('audio.faixa.editar', mudanca).then(() => { aviso(`${mudanca.nome || faixa.nome}: música salva.`); janelas.fechar(chave); }).catch(() => {});
    });
  }
  // A playlist ou a música que sumiu (apagada aqui ou por outra aba) fecha a janela dela.
  function fecharConfigsDeAudio() {
    for (const chave of janelas.chaves()) {
      const [tipo, id] = chave.split(':');
      if ((tipo === 'playlist-config' && !playlistDoAudio(id)) || (tipo === 'faixa-config' && !faixaDoAudio(id))) janelas.fechar(chave);
    }
  }
  // O link de um vídeo vira uma música; o de uma playlist (list=), todas as músicas dela (o navegador abre a playlist
  // num player escondido). O título vem do servidor, um pouco depois.
  async function adicionarYoutube(playlistId, campo) {
    const texto = (campo && campo.value.trim()) || '';
    if (!texto) { if (campo) campo.focus(); return; }
    const lista = (texto.match(/[?&]list=([A-Za-z0-9_-]+)/) || [])[1];
    const video = (texto.match(/[?&]v=([A-Za-z0-9_-]{11})/) || [])[1] || '';
    try {
      if (lista && (!video || confirm('Esse link é de um vídeo dentro de uma playlist. Adicionar a playlist inteira? (Cancelar adiciona só o vídeo.)'))) {
        aviso('Abrindo a playlist no YouTube…');
        const ids = await window.MesaTocador.videosDaPlaylist(lista, video).catch(error => { aviso(error.message, 'erro'); throw error; });
        await op('audio.faixa.criar', { playlist: playlistId, faixas: ids.map(id => ({ youtube: id })) });
        aviso(`${ids.length} ${ids.length === 1 ? 'música adicionada' : 'músicas adicionadas'}. Os títulos chegam aos poucos.`);
      } else {
        await op('audio.faixa.criar', { playlist: playlistId, youtube: texto });
      }
      if (campo) campo.value = '';
      S.playlistsAbertas.add(playlistId);
    } catch { /* o aviso já saiu */ }
  }
  // O tipo pela extensão (o navegador diz "video/ogg" para .ogg, ou nada para .opus e .flac); o servidor confere o
  // começo do arquivo.
  const TIPO_DO_AUDIO = { mp3: 'audio/mpeg', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac', webm: 'audio/webm' };
  async function enviarMusicas(playlistId, arquivos) {
    for (const arquivo of arquivos) {
      const tipo = TIPO_DO_AUDIO[arquivo.name.split('.').pop().toLowerCase()] || arquivo.type;
      aviso(`Enviando ${arquivo.name}…`);
      try {
        const response = await fetch(comCampanha('/api/mesa/midia'), { method: 'POST', headers: { 'Content-Type': tipo }, body: arquivo });
        const resposta = await response.json().catch(() => ({}));
        if (!response.ok) { aviso(`${arquivo.name}: ${resposta.erro || 'não subiu.'}`, 'erro'); continue; }
        await op('audio.faixa.criar', { playlist: playlistId, midia: resposta.midia, nome: arquivo.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() });
        S.playlistsAbertas.add(playlistId);
      } catch { /* o aviso já saiu */ }
    }
  }

  // ---------------- Cena (mestre) ----------------
  // A música da cena: nenhuma, uma playlist inteira ou uma música dela ("playlist|faixa").
  function htmlDaMusicaDaCena(musica) {
    const atual = musica ? `${musica.playlist}|${musica.faixa || ''}` : '';
    const opcao = (valor, texto) => `<option value="${esc(valor)}"${valor === atual ? ' selected' : ''}>${esc(texto)}</option>`;
    return opcao('', 'Nenhuma') + ((S.audio && S.audio.playlists) || []).map(playlist => `<optgroup label="${esc(playlist.nome)}">${opcao(`${playlist.id}|`, `${playlist.nome}: a playlist inteira`)}${playlist.faixas.map(faixa => opcao(`${playlist.id}|${faixa.id}`, faixa.nome)).join('')}</optgroup>`).join('');
  }
  // ---------------- Copiar para ▸ outra campanha (a onda 4 da rodada 2) ----------------
  // Só o mestre com duas campanhas ou mais: a cena (na lista de Cenas) e a ficha de NPC dele (na janela da ficha) viram uma
  // cópia independente na outra. O aviso diz o que ficou aqui (os personagens são da campanha; a música, a NET e a página
  // do diário ainda não vão junto).
  const outrasCampanhas = () => (gm() ? S.campanhas.filter(item => item.id !== S.campanha) : []);
  const htmlCopiarPara = (dado, id) => (outrasCampanhas().length
    ? `<select class="copiar-para" ${dado}="${esc(id)}" aria-label="Copiar para outra campanha" title="Uma cópia independente na outra campanha (sem os personagens dos jogadores)"><option value="">Copiar para ▸</option>${outrasCampanhas().map(item => `<option value="${esc(item.id)}">${esc(item.nome)}</option>`).join('')}</select>`
    : '');
  function oQueFicou(fora = {}) {
    const conta = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    const partes = [
      fora.personagens ? conta(fora.personagens, 'personagem de jogador', 'personagens de jogadores') : '',
      fora.musica ? 'a música da cena' : '',
      fora.net ? conta(fora.net, 'ponto da NET', 'pontos da NET') : '',
      fora.diario ? `o link para o diário de ${conta(fora.diario, 'nota', 'notas')}` : ''
    ].filter(Boolean);
    return partes.length ? ` Ficaram aqui: ${partes.join(', ')}.` : '';
  }
  function copiarPara(campo) {
    const para = campo.value;
    campo.value = '';
    campo.blur();
    const destino = S.campanhas.find(item => item.id === para);
    if (!destino) return;
    if (campo.dataset.npcCopiarPara) {
      const npc = S.meusNpcs.find(item => item.id === campo.dataset.npcCopiarPara);
      op('npc.copiarPara', { id: campo.dataset.npcCopiarPara, para }).then(() => aviso(`${npc ? npc.nome : 'A ficha'}: copiada para ${destino.nome}.`, 'destaque')).catch(() => {});
    }
  }
  // A aba Cena (as Cenas do Foundry): no alto, Criar cena (uma janela curta) e Configurar (a cena que você vê, numa janela
  // com abas); embaixo, um cartão por cena, com a miniatura do mapa. O clique vê a cena (só você; na que você já vê,
  // configura); o ▶ abre para os jogadores; o botão direito (o toque longo, no celular) tem o resto. Arrastar o cartão muda
  // a ordem, ou vai até a cena soltando no mapa (mesa-listas.js).
  // As pastas das cenas ficam abertas, menos as que o mestre fechou (guardadas neste aparelho).
  const CENAS = { busca: '', fechadas: new Set(String(store.get('cenas:fechadas') || '').split('|').filter(Boolean)) };
  const SETA_DA_PASTA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  const pastasDasCenas = () => [...new Set(S.cenas.map(item => item.pasta).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  // A busca esconde as cenas que não batem e as pastas sem nenhuma; a pasta com uma cena achada abre.
  function filtrarCenas() {
    const caixa = $('#cena-painel');
    for (const li of $$('[data-cena-linha]', caixa)) li.hidden = !cenaNaBusca(S.cenas.find(item => item.id === li.dataset.cenaLinha) || { nome: '' });
    const buscando = Boolean(planoDe(CENAS.busca).trim());
    for (const pasta of $$('.cena-pasta', caixa)) {
      const achadas = $$('[data-cena-linha]', pasta).filter(li => !li.hidden).length;
      const nome = pasta.querySelector('[data-cena-pasta]').dataset.cenaPasta;
      const aberta = buscando ? achadas > 0 : !CENAS.fechadas.has(nome);
      pasta.hidden = buscando && !achadas;
      pasta.querySelector('.cena-lista').hidden = !aberta;
      pasta.querySelector('[data-cena-pasta]').setAttribute('aria-expanded', String(aberta));
    }
  }
  const ICONE_CENA = {
    config: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8"/></svg>',
    abrir: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>'
  };
  const cenaNaBusca = item => { const busca = planoDe(CENAS.busca).trim(); return !busca || planoDe(item.nome).includes(busca); };
  function renderCenaPainel() {
    const caixa = $('#cena-painel');
    if (!gm()) { caixa.innerHTML = ''; desenharConfigCena(); return; }
    const foco = document.activeElement && caixa.contains(document.activeElement) && document.activeElement.id ? document.activeElement.id : null;
    const cena = S.cena;
    const cartao = item => {
      const vendo = Boolean(cena && cena.id === item.id);
      const fundo = item.miniatura ? `<img src="${esc(item.miniatura)}" alt="" loading="lazy" draggable="false">` : `<i aria-hidden="true">${esc(initials(item.nome))}</i>`;
      return `<li class="cena-cartao${item.ativa ? ' ativa' : ''}${vendo ? ' vendo' : ''}" data-cena-linha="${esc(item.id)}"${cenaNaBusca(item) ? '' : ' hidden'}>
        <button class="cena-ver" type="button" ${vendo ? 'data-cena-config' : `data-cena-ver="${esc(item.id)}"`} title="${vendo ? 'Configurar esta cena' : 'Ver esta cena (só você)'} · arraste para mudar a ordem · botão direito: o resto">
          <span class="cena-fundo">${fundo}</span>
          <span class="cena-texto"><b>${esc(item.nome)}</b><small>${item.ativa ? 'Aberta para os jogadores' : 'Escondida'} · ${item.tokens} ${item.tokens === 1 ? 'token' : 'tokens'}${vendo ? ' · você está vendo' : ''}</small></span></button>
        ${item.ativa ? '<span class="cena-selo" title="Os jogadores estão nesta cena">Aberta</span>' : `<button class="cena-abrir" type="button" data-cena-ativar="${esc(item.id)}" title="Abrir para os jogadores (leva todos para esta cena)" aria-label="Abrir ${esc(item.nome)} para os jogadores">${ICONE_CENA.abrir}</button>`}</li>`;
    };
    // As pastas primeiro (como no Foundry), cada uma com as cenas dela na ordem da lista; depois, as cenas soltas.
    const htmlDaPasta = nome => {
      const lista = S.cenas.filter(item => item.pasta === nome);
      return `<div class="dir-pasta cena-pasta"><button class="grupo-npc grupo-abre" type="button" data-cena-pasta="${esc(nome)}" data-cena-pasta-linha="${esc(nome)}" aria-expanded="true" title="Abre e fecha. Solte uma cena aqui para pôr nesta pasta. Botão direito: cena nova aqui, renomear e desfazer a pasta">${SETA_DA_PASTA}<span>${esc(nome)}</span>${lista.some(item => item.ativa) ? '<i class="cena-pasta-aberta" title="A cena aberta para os jogadores está aqui"></i>' : ''}<small>${lista.length}</small></button>
        <ul class="dir-lista cena-lista">${lista.map(cartao).join('')}</ul></div>`;
    };
    const soltas = S.cenas.filter(item => !item.pasta);
    const listas = `${pastasDasCenas().map(htmlDaPasta).join('')}${soltas.length ? `<ul class="dir-lista cena-lista">${soltas.map(cartao).join('')}</ul>` : ''}`;
    caixa.innerHTML = `<div class="dir-topo">
        <div class="dir-acoes"><button class="botao pequeno" type="button" data-cena-criar title="O nome e o mapa (ou nenhum mapa); o resto, depois, em Configurar">${DIR.mais}<span>Criar cena</span></button>
          <button class="botao vazado pequeno" type="button" data-cena-config title="O nome, a grade, a luz e a visão, a névoa e o som da cena que você está vendo"${cena ? '' : ' disabled'}>${ICONE_CENA.config}<span>Configurar</span></button></div>
        ${S.cenas.length ? `<input id="cena-busca" class="busca" type="search" placeholder="Buscar cena" aria-label="Buscar cena" value="${esc(CENAS.busca)}">` : ''}</div>
      <div class="dir-corpo">
        ${S.cenas.length ? listas : '<p class="nota dir-dica">Nenhuma cena ainda. <b>Criar cena</b> pede o nome e o mapa (ou nenhum mapa, só o quadriculado).</p>'}
        <label class="marcar cena-cursor"><input id="mostrar-cursor" type="checkbox"${S.mostrarCursor ? ' checked' : ''}> Mostrar meu cursor e minha régua aos jogadores</label></div>`;
    filtrarCenas();
    if (foco) { const campo = caixa.querySelector(`#${foco}`); if (campo) { campo.focus(); if (campo.type === 'search') campo.setSelectionRange(campo.value.length, campo.value.length); } }
    avisarModulos('lista', 'cenas');
    if (CONFIG_CENA.esperando && cena && cena.id === CONFIG_CENA.esperando) { CONFIG_CENA.esperando = null; setTimeout(() => abrirConfigCena(), 0); }
    desenharConfigCena();
  }
  function verCena(id) { if (!S.cena || S.cena.id !== id) op('cena.ver', { cena: id === S.cenaAtiva ? null : id }).catch(() => {}); }
  // Configurar outra cena: o mestre vai até ela (a grade se ajusta olhando o mapa), e a janela abre quando ela chega.
  function configurarCena(id) {
    if (S.cena && S.cena.id === id) { abrirConfigCena(); return; }
    CONFIG_CENA.esperando = id;
    verCena(id);
  }
  function copiarCenaPara(id, destino) {
    const cena = S.cenas.find(item => item.id === id);
    op('cena.copiarPara', { cena: id, para: destino.id })
      .then(data => aviso(`"${cena ? cena.nome : 'A cena'}" copiada para ${destino.nome}.${oQueFicou(data.resultado && data.resultado.fora)}`, 'destaque')).catch(() => {});
  }
  function menuDaCena(li, onde) {
    const mostrar = window.Mesa.mostrarMenu;
    const id = li.dataset.cenaLinha;
    const item = S.cenas.find(cena => cena.id === id);
    if (!mostrar || !gm() || !item) return;
    const linhas = [];
    if (!S.cena || S.cena.id !== id) linhas.push({ nome: 'Ver a cena (só você)', fazer: () => verCena(id) });
    if (!item.ativa) linhas.push({ nome: 'Abrir para os jogadores', fazer: () => levarTodosPara(id) });
    linhas.push({ nome: 'Configurar', fazer: () => configurarCena(id) },
      { nome: item.fixada ? 'Tirar do alto da tela' : 'Fixar no alto da tela', fazer: () => op('cena.fixar', { cena: id, fixada: !item.fixada }).catch(() => {}) });
    linhas.push({ nome: 'Pasta', abre: true, fazer: lugar => mostrar(`A pasta de "${item.nome}"`, [
      ...pastasDasCenas().filter(nome => nome !== item.pasta).map(nome => ({ nome, fazer: () => porNaPasta(id, nome) })),
      { nome: 'Nova pasta…', fazer: () => { const nome = prompt('O nome da pasta nova:', ''); if (nome && nome.trim()) porNaPasta(id, nome.trim()); } },
      ...(item.pasta ? [null, { nome: 'Tirar da pasta', fazer: () => porNaPasta(id, '') }] : [])
    ], lugar) });
    if (outrasCampanhas().length) {
      linhas.push({ nome: 'Copiar para', abre: true, fazer: lugar => mostrar(`Copiar "${item.nome}" para`, outrasCampanhas().map(campanha => ({ nome: campanha.nome, fazer: () => copiarCenaPara(id, campanha) })), lugar) });
    }
    linhas.push(null, { nome: 'Apagar a cena', perigo: true, fazer: () => { if (confirm(`Apagar a cena "${item.nome}" e os tokens dela?`)) op('cena.apagar', { cena: id }).catch(() => {}); } });
    mostrar(item.nome, linhas, onde);
  }
  menuNasLinhas($('#cena-painel'), '[data-cena-linha]', menuDaCena);
  function porNaPasta(id, pasta) {
    if (pasta) CENAS.fechadas.delete(pasta);
    op('cena.pasta', { cena: id, pasta }).catch(() => {});
  }
  // O botão direito na pasta: uma cena nova nela, trocar o nome e desfazer (as cenas ficam soltas).
  menuNasLinhas($('#cena-painel'), '[data-cena-pasta-linha]', (botao, onde) => {
    const mostrar = window.Mesa.mostrarMenu;
    const nome = botao.dataset.cenaPastaLinha;
    if (!mostrar || !gm()) return;
    mostrar(nome, [
      { nome: 'Cena nova aqui', fazer: () => abrirCriarCena(nome) },
      { nome: 'Renomear a pasta…', fazer: () => {
        const novo = prompt('O nome novo da pasta:', nome);
        if (novo && novo.trim() && novo.trim() !== nome) op('cenas.pasta', { de: nome, para: novo.trim() }).then(() => { if (CENAS.fechadas.delete(nome)) CENAS.fechadas.add(novo.trim()); }).catch(() => {});
      } },
      null, { nome: 'Desfazer a pasta', fazer: () => op('cenas.pasta', { de: nome, para: '' }).catch(() => {}) }
    ], onde);
  });

  // A janela Criar cena (a do Foundry pede pouco): o nome e o fundo, um mapa (imagem ou vídeo) ou só o quadriculado.
  function abrirCriarCena(pasta = '') {
    if (!gm()) return;
    const { corpo, nova } = janelas.abrir({ chave: 'criar-cena', tipo: 'criar-cena', titulo: 'Criar cena', largura: 420, altura: 480, classe: 'criar-cena-janela', cor: 'var(--c, #00ffd2)' });
    if (nova) {
      ligarCena(corpo);
      corpo.innerHTML = `<div class="form-grade"><label class="inteiro">Nome <input id="nova-nome" type="text" maxlength="60" placeholder="Beco atrás do clube"></label>
        <label class="inteiro">Pasta <input id="nova-pasta" type="text" maxlength="60" list="nova-pastas" placeholder="Nenhuma (a cena fica solta)"></label><datalist id="nova-pastas"></datalist>
        <fieldset class="inteiro criar-fundo"><legend>O fundo</legend>
          <label class="marcar"><input type="radio" name="nova-fundo" value="mapa" checked> Um mapa: imagem (PNG, JPEG, WebP) ou vídeo (WebM, MP4)</label>
          <label class="marcar"><input type="radio" name="nova-fundo" value="vazio"> Sem mapa: só o quadriculado</label></fieldset>
        <label class="inteiro" data-fundo="mapa">O arquivo do mapa <input id="nova-mapa" type="file" accept="image/png,image/jpeg,image/webp,video/webm,video/mp4"></label>
        <label data-fundo="vazio" hidden>Largura (quadrados) <input id="nova-largura" type="number" min="5" max="160" value="30"></label><label data-fundo="vazio" hidden>Altura (quadrados) <input id="nova-altura" type="number" min="5" max="160" value="20"></label>
        <label>Grade (px) <input id="nova-grade" type="number" min="30" max="400" value="100"></label><label>Metros por quadrado <input id="nova-metros" type="number" min="0.5" max="100" step="0.5" value="2"></label></div>
        <p class="nota">Com mapa, a cena fica do tamanho da imagem. A grade, a luz, a névoa e o som ficam em <b>Configurar</b>, olhando o mapa.</p>
        <div class="config-rodape"><button class="botao principal" type="button" data-nova-cena>Criar cena</button></div>`;
    }
    const campoDaPasta = corpo.querySelector('#nova-pasta');
    if (campoDaPasta && (nova || pasta)) campoDaPasta.value = pasta;
    const opcoes = corpo.querySelector('#nova-pastas');
    if (opcoes) opcoes.innerHTML = pastasDasCenas().map(item => `<option value="${esc(item)}">`).join('');
    const nome = corpo.querySelector('#nova-nome');
    if (nome) nome.focus();
  }

  // A janela Configurar (a da cena que o mestre vê), em abas como a do Foundry. O nome, a margem e a grade vão no Salvar
  // (a grade fica amarela enquanto ele ajusta); a luz, a visão, a névoa e o som valem na hora.
  const CONFIG_CENA = { aba: 'basico', esperando: null };
  const SALVA_NO_RODAPE = ['basico', 'grade'];
  function abrirConfigCena(aba) {
    if (!gm() || !S.cena) return;
    if (aba) CONFIG_CENA.aba = aba;
    const { corpo, nova } = janelas.abrir({ chave: 'cena-config', tipo: 'cena-config', titulo: `Configurar: ${S.cena.nome}`, largura: 460, altura: 520, classe: 'cena-config-janela', cor: 'var(--c, #00ffd2)' });
    if (nova) ligarCena(corpo);
    desenharConfigCena(true);
  }
  function trocarAbaDaConfig(corpo, aba) {
    CONFIG_CENA.aba = aba;
    for (const botao of corpo.querySelectorAll('[data-config-aba]')) botao.setAttribute('aria-selected', String(botao.dataset.configAba === aba));
    for (const pagina of corpo.querySelectorAll('[data-config-pagina]')) pagina.hidden = pagina.dataset.configPagina !== aba;
    const rodape = corpo.querySelector('.config-rodape');
    if (rodape) rodape.hidden = !SALVA_NO_RODAPE.includes(aba);
  }
  function desenharConfigCena(forcar = false) {
    const janela = janelas.aberta('cena-config');
    if (!janela) return;
    const cena = S.cena;
    if (!gm() || !cena) { janelas.fechar('cena-config'); return; }
    const { corpo } = janela;
    // Não apaga o que o mestre está digitando, nem a grade que ele ajusta e ainda não salvou (outra cena, sim). A caixa de
    // marcar não segura: a névoa ligada acende o Revelar tudo na hora.
    const digitando = corpo.contains(document.activeElement) && document.activeElement.matches('input[type="text"], input[type="number"], textarea');
    if (!forcar && corpo.dataset.cena === cena.id && (digitando || S.previaGrade)) return;
    corpo.dataset.cena = cena.id;
    janelas.titulo('cena-config', `Configurar: ${cena.nome}`);
    const g = cena.grade;
    const margem = Math.round(((cena.margem && cena.margem.x) || 0) / g.tamanho);
    const aba = (id, nome) => `<button type="button" role="tab" data-config-aba="${id}" aria-selected="${CONFIG_CENA.aba === id}">${nome}</button>`;
    const pagina = (id, html) => `<div class="criar-pagina" data-config-pagina="${id}"${CONFIG_CENA.aba === id ? '' : ' hidden'}>${html}</div>`;
    corpo.innerHTML = `<nav class="criar-abas" role="tablist" aria-label="Configurar a cena">${aba('basico', 'Básico')}${aba('grade', 'Grade')}${aba('luz', 'Luz e visão')}${aba('nevoa', 'Névoa')}${aba('som', 'Som')}${aba('andares', 'Andares')}</nav>
      ${pagina('basico', `${cena.origem ? `<p class="nota">Importada do Foundry (mundo ${esc(cena.origem.mundo)}).</p>` : ''}
        <div class="form-grade"><label class="inteiro">Nome <input id="cena-nome-campo" type="text" maxlength="60" value="${esc(cena.nome)}"></label>
        <label class="inteiro">Margem (quadrados) <input id="cena-margem" type="number" min="0" max="40" value="${margem}" data-antes="${margem}" title="Em volta do mapa: o token pode esperar ali, fora do mapa"></label></div>
        <p class="nota">A margem fica em volta do mapa: o token pode esperar ali, fora dele.</p>`)}
      ${pagina('grade', `<div class="form-grade">
        <label>Grade <select id="grade-tipo"><option value="quadrada"${g.tipo !== 'nenhuma' ? ' selected' : ''}>Quadrada</option><option value="nenhuma"${g.tipo === 'nenhuma' ? ' selected' : ''}>Sem grade</option></select></label>
        <label>Unidade <input id="grade-unidade" type="text" maxlength="8" value="${esc(g.unidade || 'm')}"></label>
        <label>Tamanho (px) <input id="grade-tamanho" type="number" min="30" max="400" value="${g.tamanho}"></label><label>Vale (por quadrado) <input id="grade-metros" type="number" min="0.1" max="1000" step="0.5" value="${g.metros}"></label>
        <label>Deslocar X <input id="grade-x" type="number" min="0" max="399" value="${g.x}"></label><label>Deslocar Y <input id="grade-y" type="number" min="0" max="399" value="${g.y}"></label>
        <label class="marcar inteiro"><input id="grade-visivel" type="checkbox"${g.visivel ? ' checked' : ''}> Mostrar a grade</label></div>
        <p class="nota">A grade fica amarela enquanto você ajusta; ninguém mais vê até salvar.</p>`)}
      ${pagina('luz', `<label class="marcar"><input id="luz-global" type="checkbox"${luzDaCena().global ? ' checked' : ''}> Luz global: a cena toda clara</label>
        <label class="campo">Escuridão <span class="faixa"><input id="luz-escuridao" type="range" min="0" max="1" step="0.05" value="${luzDaCena().escuridao || 0}"><output id="luz-escuridao-valor">${Math.round((luzDaCena().escuridao || 0) * 100)}%</output></span></label>
        <p class="nota">Sem a luz global, cada token vê o alcance dele (30 m, se você não mudar no cartão) e o que as luzes iluminam. ${contarLuzes(cena.luzes || [])}.</p>
        <div class="combate-acoes"><button class="botao vazado pequeno" type="button" data-ferramenta-luzes>Pôr luzes (L)</button></div>
        <label class="marcar"><input id="visao-ligada" type="checkbox"${cena.visao ? ' checked' : ''}> Visão pelas paredes</label>
        <p class="nota">${contarParedes(cena.paredes || [])}. Com a visão ligada, cada jogador vê só o que os tokens dele veem (o servidor nem manda os outros), e o que ele já viu fica na penumbra. Parede e porta fechada param o token do jogador, com a visão ligada ou não.</p>
        <div class="combate-acoes"><button class="botao vazado pequeno" type="button" data-ferramenta-paredes>Desenhar paredes (W)</button><button class="botao vazado pequeno" type="button" data-visao-esquecer${cena.visao ? '' : ' disabled'}>Esquecer o explorado</button></div>`)}
      ${pagina('nevoa', `<label class="marcar"><input id="nevoa-ligada" type="checkbox"${cena.nevoa.ativa ? ' checked' : ''}> Névoa ligada nesta cena</label>
        <p class="nota">Com névoa, o jogador só recebe os tokens das áreas reveladas (o servidor nem manda os outros). Pinte com a ferramenta Névoa (N).</p>
        <div class="combate-acoes"><button class="botao vazado pequeno" type="button" data-nevoa="tudo"${cena.nevoa.ativa ? '' : ' disabled'}>Revelar tudo</button><button class="botao vazado pequeno" type="button" data-nevoa="limpar"${cena.nevoa.ativa ? '' : ' disabled'}>Cobrir tudo</button></div>`)}
      ${pagina('andares', htmlDosAndares(cena))}
      ${pagina('som', `<label class="campo">Toca quando a cena abre <select id="cena-musica">${htmlDaMusicaDaCena(cena.musica)}</select></label>
        <p class="nota">Como a playlist da cena no Foundry. Se ela já está tocando, continua de onde está.</p>`)}
      <div class="config-rodape"${SALVA_NO_RODAPE.includes(CONFIG_CENA.aba) ? '' : ' hidden'}><button class="botao pequeno principal" type="button" data-salvar-cena>Salvar</button><button class="botao vazado pequeno" type="button" data-desfazer-grade>Desfazer</button><small>O Salvar guarda o nome, a margem e a grade; a luz, a visão, a névoa e o som valem na hora.</small></div>`;
  }
  // Os andares da cena (M27, onda 5), como os níveis do Foundry 14: cada um com o mapa, as paredes, as luzes, os tokens e
  // a névoa dele; a escada (uma região) leva de um ao outro.
  function htmlDosAndares(cena) {
    const novo = `<div class="campo-linha"><label class="campo cresce">Nome do novo andar <input id="andar-novo-nome" type="text" maxlength="40" placeholder="Andar de cima"></label><button class="botao vazado pequeno" type="button" data-andar-criar>${AN.varios(cena) ? 'Criar andar' : 'Criar o segundo andar'}</button></div>`;
    if (!AN.varios(cena)) return `<p class="nota">Esta cena tem um andar só. Com mais de um, cada andar tem o mapa, as paredes, as luzes, os tokens e a névoa dele, e a escada (uma região) leva de um ao outro, como os níveis do Foundry 14. O mapa de agora vira o primeiro andar, com tudo o que já está nele.</p>${novo}`;
    const vendo = cena.andares.find(andar => andar.id === S.andar) || cena.andares[0];
    const linhas = cena.andares.map((andar, i) => `<li class="andar-linha${andar === vendo ? ' atual' : ''}">
      <input type="text" maxlength="40" value="${esc(andar.nome)}" data-andar-nome="${esc(andar.id)}" aria-label="Nome do andar">
      ${andar === vendo ? '<small class="mesa-aqui">vendo</small>' : `<button class="botao vazado pequeno" type="button" data-andar-ver="${esc(andar.id)}">Ver</button>`}
      ${i === 0 ? '<small class="nota" title="O mapa do primeiro andar é o da cena (aba Cena, Trocar o mapa)">mapa da cena</small>' : `<label class="botao vazado pequeno" title="O mapa deste andar (a mesma medida da cena)">Mapa<input type="file" accept="image/png,image/jpeg,image/webp,video/webm,video/mp4" data-andar-mapa="${esc(andar.id)}" hidden></label>
      <button class="botao vazado pequeno" type="button" data-andar-mover="${esc(andar.id)},-1"${i === 1 ? ' disabled' : ''} title="Mais para baixo" aria-label="Mais para baixo">↓</button><button class="botao vazado pequeno" type="button" data-andar-mover="${esc(andar.id)},1"${i === cena.andares.length - 1 ? ' disabled' : ''} title="Mais para cima" aria-label="Mais para cima">↑</button>
      <button class="botao vazado pequeno perigo" type="button" data-andar-apagar="${esc(andar.id)}">Apagar</button>`}</li>`).join('');
    const outros = cena.andares.filter(andar => andar !== vendo);
    return `<ol class="andares-lista">${linhas}</ol>
      <label class="campo">Abre neste andar <select id="andar-inicial" title="Quem não tem token na cena (e o mestre, ao abrir) começa neste andar">${cena.andares.map(andar => `<option value="${esc(andar.id)}"${andar.id === AN.inicial(cena) ? ' selected' : ''}>${esc(andar.nome)}</option>`).join('')}</select></label>
      <fieldset class="andares-ve"><legend>Por baixo de ${esc(vendo.nome)} aparece o mapa de</legend>${outros.map(andar => `<label class="marcar"><input type="checkbox" data-andar-ve="${esc(andar.id)}"${(vendo.ve || []).includes(andar.id) ? ' checked' : ''}> ${esc(andar.nome)}</label>`).join('')}</fieldset>
      <p class="nota">O que você põe na cena (token, parede, luz, nota, região, som, desenho, névoa) vai para o andar que você está vendo. Cada jogador vê o andar do token dele; o token vai a outro andar pela escada (uma região com "Escada"), pelo teleporte para a região de outro andar, ou pelo Andar no cartão do token.</p>
      ${novo}`;
  }
  // Apagar um andar: o que sai junto, para o mestre confirmar.
  function confirmarApagarAndar(id) {
    const andar = S.cena.andares.find(item => item.id === id);
    if (!andar) return false;
    const contar = lista => (todasDa(lista) || []).filter(item => AN.andarDe(S.cena, item) === id).length;
    const tokens = [...S.tokens.todos()].filter(token => AN.andarDe(S.cena, token) === id).length;
    const plural = (n, um, varios) => (n ? `${n} ${n === 1 ? um : varios}` : '');
    const saem = [plural(contar('paredes'), 'parede', 'paredes'), plural(contar('luzes'), 'luz', 'luzes'), plural(contar('tiles'), 'tile', 'tiles'), plural(contar('notas'), 'nota', 'notas'), plural(contar('regioes'), 'região', 'regiões'), plural(contar('sons'), 'som', 'sons'), plural(contar('desenhos'), 'desenho', 'desenhos')].filter(Boolean);
    return confirm(`Apagar o andar "${andar.nome}"?${tokens ? ` ${plural(tokens, 'token vai', 'tokens vão')} para ${S.cena.andares[0].nome}.` : ''}${saem.length ? ` Sai junto: ${saem.join(', ')}.` : ''}`);
  }
  function contarLuzes(luzes) {
    const doCenario = luzes.filter(luz => luz.id).length;
    const dosTokens = luzes.length - doCenario;
    if (!luzes.length) return 'Nenhuma luz ainda';
    return [doCenario ? `${doCenario} ${doCenario === 1 ? 'luz' : 'luzes'} no cenário` : '', dosTokens ? `${dosTokens} ${dosTokens === 1 ? 'token com luz' : 'tokens com luz'}` : ''].filter(Boolean).join(' e ');
  }
  function contarParedes(paredes) {
    if (!paredes.length) return 'Nenhuma parede ainda';
    const portas = paredes.filter(parede => parede.porta).length;
    const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    return `${plural(paredes.length - portas, 'parede', 'paredes')} e ${plural(portas, 'porta', 'portas')}`;
  }
  function gradeDoFormulario() {
    const tipo = $('#grade-tipo').value;
    return { tipo, unidade: $('#grade-unidade').value.trim() || 'm', tamanho: Number($('#grade-tamanho').value) || 100, metros: Number($('#grade-metros').value) || 2, x: Number($('#grade-x').value) || 0, y: Number($('#grade-y').value) || 0, visivel: tipo !== 'nenhuma' && $('#grade-visivel').checked };
  }
  function aoDigitarNaCena(event) {
    if (event.target.id === 'cena-busca') { CENAS.busca = event.target.value; filtrarCenas(); return; }
    if (event.target.id && event.target.id.startsWith('grade-') && S.cena) { S.previaGrade = gradeDoFormulario(); redesenhar(); }
    if (event.target.id === 'luz-escuridao') $('#luz-escuridao-valor').textContent = `${Math.round(Number(event.target.value) * 100)}%`;
  }
  function aoMudarNaCena(event) {
    const id = event.target.id;
    if (event.target.name === 'nova-fundo') { const fundo = event.target.value; for (const campo of $$('.janela [data-fundo]')) campo.hidden = campo.dataset.fundo !== fundo; return; }
    // Os andares.
    const campo = event.target;
    if (campo.dataset.andarNome && S.cena) op('andar.editar', { cena: S.cena.id, andar: campo.dataset.andarNome, mudancas: { nome: campo.value } }).catch(() => {});
    if (id === 'andar-inicial' && S.cena) op('andar.editar', { cena: S.cena.id, andar: campo.value, mudancas: { inicial: true } }).catch(() => {});
    if (campo.dataset.andarVe && S.cena) {
      const ve = [...campo.closest('fieldset').querySelectorAll('[data-andar-ve]')].filter(item => item.checked).map(item => item.dataset.andarVe);
      op('andar.editar', { cena: S.cena.id, andar: S.andar, mudancas: { ve } }).catch(() => {});
    }
    if (campo.dataset.andarMapa && campo.files[0] && S.cena) {
      const cena = S.cena.id;
      enviarMidia(campo.files[0]).then(({ midia: imagem }) => op('andar.editar', { cena, andar: campo.dataset.andarMapa, mudancas: { imagem } })).catch(error => { if (error.message && !/^\d+$/.test(error.message)) aviso(error.message, 'erro'); });
    }
    if (id === 'nevoa-ligada' && S.cena) op('nevoa.ligar', { cena: S.cena.id, ativa: event.target.checked }).catch(() => {});
    if (id === 'visao-ligada' && S.cena) op('cena.editar', { cena: S.cena.id, visao: event.target.checked }).catch(() => {});
    if (id === 'luz-global' && S.cena) op('cena.editar', { cena: S.cena.id, luz: { global: event.target.checked } }).catch(() => {});
    if (id === 'cena-musica' && S.cena) {
      const [playlist, faixa] = event.target.value.split('|');
      op('cena.editar', { cena: S.cena.id, musica: playlist ? { playlist, faixa: faixa || null } : null }).catch(() => {});
      event.target.blur();
    }
    if (id === 'luz-escuridao' && S.cena) { op('cena.editar', { cena: S.cena.id, luz: { escuridao: Number(event.target.value) } }).catch(() => {}); event.target.blur(); }
    if (id === 'mostrar-cursor') {
      S.mostrarCursor = event.target.checked;
      store.set('cursor', S.mostrarCursor ? 'sim' : 'nao');
      if (!S.mostrarCursor) atividade({ cursor: null, regua: null }, true);
    }
  }
  async function aoClicarNaCena(event) {
    const botao = event.target.closest('button');
    if (!botao) return;
    if (botao.dataset.configAba) { trocarAbaDaConfig(event.currentTarget, botao.dataset.configAba); return; }
    if (botao.dataset.cenaPasta !== undefined) {
      const nome = botao.dataset.cenaPasta;
      if (botao.getAttribute('aria-expanded') === 'true') CENAS.fechadas.add(nome); else CENAS.fechadas.delete(nome);
      store.set('cenas:fechadas', [...CENAS.fechadas].join('|'));
      filtrarCenas();
      return;
    }
    if (botao.hasAttribute('data-cena-criar')) abrirCriarCena();
    if (botao.hasAttribute('data-andar-criar') && S.cena) {
      const nome = $('#andar-novo-nome') ? $('#andar-novo-nome').value : '';
      op('andar.criar', { cena: S.cena.id, nome }).then(data => { S.andarPedido = data.resultado.andar; trocarAndar(S.andarPedido); }).catch(() => {});
      return;
    }
    if (botao.dataset.andarVer) { trocarAndar(botao.dataset.andarVer); return; }
    if (botao.dataset.andarMover && S.cena) {
      const [andar, mover] = botao.dataset.andarMover.split(',');
      op('andar.editar', { cena: S.cena.id, andar, mudancas: { mover: Number(mover) } }).catch(() => {});
      return;
    }
    if (botao.dataset.andarApagar && S.cena) {
      if (confirmarApagarAndar(botao.dataset.andarApagar)) op('andar.apagar', { cena: S.cena.id, andar: botao.dataset.andarApagar }).catch(() => {});
      return;
    }
    if (botao.hasAttribute('data-cena-config')) abrirConfigCena();
    if (botao.dataset.cenaVer) verCena(botao.dataset.cenaVer);
    if (botao.dataset.cenaAtivar) levarTodosPara(botao.dataset.cenaAtivar);
    if (botao.dataset.nevoa && S.cena && confirm(botao.dataset.nevoa === 'tudo' ? 'Revelar a cena inteira?' : 'Cobrir a cena inteira de névoa?')) op(`nevoa.${botao.dataset.nevoa}`, { cena: S.cena.id }).catch(() => {});
    if (botao.hasAttribute('data-ferramenta-paredes')) escolherFerramenta('paredes');
    if (botao.hasAttribute('data-ferramenta-luzes')) escolherFerramenta('luzes');
    if (botao.hasAttribute('data-visao-esquecer') && S.cena && confirm('Todos os jogadores esquecem o que já viram nesta cena?')) op('visao.esquecer', { cena: S.cena.id }).catch(() => {});
    if (botao.hasAttribute('data-desfazer-grade')) { S.previaGrade = null; document.activeElement.blur(); renderCenaPainel(); desenharConfigCena(true); redesenhar(); }
    if (botao.hasAttribute('data-salvar-cena') && S.cena) {
      const grade = gradeDoFormulario();
      // A margem só vai se mudou (a do Foundry pode ser diferente na largura e na altura).
      const campoMargem = $('#cena-margem');
      const margemNova = campoMargem.value !== campoMargem.dataset.antes ? { margem: { x: Number(campoMargem.value) * grade.tamanho, y: Number(campoMargem.value) * grade.tamanho } } : {};
      const salvou = await op('cena.editar', { cena: S.cena.id, nome: $('#cena-nome-campo').value, grade, ...margemNova }).then(() => true, () => false);
      S.previaGrade = null;
      document.activeElement.blur();
      if (salvou) aviso('Cena salva.');
      desenharConfigCena(true);
      redesenhar();
    }
    if (botao.hasAttribute('data-nova-cena')) criarCena(botao);
  }
  function ligarCena(caixa) {
    caixa.addEventListener('input', aoDigitarNaCena);
    caixa.addEventListener('change', aoMudarNaCena);
    caixa.addEventListener('click', aoClicarNaCena);
  }
  ligarCena($('#cena-painel'));
  async function criarCena(botao) {
    const nome = $('#nova-nome').value.trim() || 'Cena nova';
    const semMapa = ($('.janela input[name="nova-fundo"]:checked') || {}).value === 'vazio';
    const arquivo = semMapa ? null : $('#nova-mapa').files[0];
    if (!semMapa && !arquivo) { aviso('Escolha o arquivo do mapa, ou marque "Sem mapa".', 'erro'); return; }
    const grade = { tamanho: Number($('#nova-grade').value) || 100, metros: Number($('#nova-metros').value) || 2 };
    const pasta = ($('#nova-pasta') || { value: '' }).value.trim();
    botao.disabled = true;
    try {
      let dados = { nome, pasta, grade, largura: (Number($('#nova-largura').value) || 30) * grade.tamanho, altura: (Number($('#nova-altura').value) || 20) * grade.tamanho };
      if (arquivo) {
        botao.textContent = 'Enviando o mapa…';
        // A cena fica do tamanho do mapa: a imagem pela largura natural, o vídeo pelo tamanho do quadro.
        const { midia: imagem, largura, altura } = await enviarMidia(arquivo);
        dados = { nome, pasta, grade, imagem, largura, altura };
      }
      const { resultado } = await op('cena.criar', dados);
      if (pasta) CENAS.fechadas.delete(pasta);
      aviso(`Cena "${nome}" criada${pasta ? ` na pasta ${pasta}` : ''}.`);
      janelas.fechar('criar-cena');
      if (resultado && resultado.cena && S.cena && resultado.cena !== S.cena.id) op('cena.ver', { cena: resultado.cena === S.cenaAtiva ? null : resultado.cena }).catch(() => {});
    } catch (error) {
      if (error.message && !/^\d+$/.test(error.message)) aviso(error.message, 'erro');
    } finally {
      botao.disabled = false;
      botao.textContent = 'Criar cena';
      if (document.activeElement) document.activeElement.blur();
      renderCenaPainel();
    }
  }

  // ---------------- Entrar ----------------
  function mostrarEntrar() {
    $('#entrar').hidden = false;
    $('#entrar-codigo').focus();
    const teste = $('#entrar-teste');
    if (config.teste && config.contas && config.contas.length) {
      teste.hidden = false;
      teste.innerHTML = `<p>Teste: entrar com um clique</p>${config.contas.map(conta => `<button class="botao vazado pequeno" type="button" data-codigo="${esc(conta.codigo)}">${esc(conta.nome)} · ${esc(conta.personagem)}</button>`).join('')}${gm() ? '<button class="link" type="button" data-fechar-entrar>Continuar como mestre</button>' : ''}`;
    }
  }
  async function entrar(codigo) {
    const response = await fetch('/api/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const erro = $('#entrar-erro'); erro.hidden = false; erro.textContent = data.erro || 'Não deu para entrar.'; return; }
    location.reload();
  }
  $('#atualizada-recarregar').addEventListener('click', () => location.reload());
  $('#entrar-form').addEventListener('submit', event => { event.preventDefault(); entrar($('#entrar-codigo').value.trim()); });
  $('#entrar-teste').addEventListener('click', event => {
    const botao = event.target.closest('button');
    if (!botao) return;
    if (botao.dataset.codigo) entrar(botao.dataset.codigo);
    if (botao.hasAttribute('data-fechar-entrar')) $('#entrar').hidden = true;
  });

  // ---------------- Começo ----------------
  async function iniciar() {
    let eu;
    try { eu = await (await fetch('/api/eu', { cache: 'no-store' })).json(); } catch { aviso('Sem conexão com a wiki.', 'erro'); setTimeout(iniciar, 4000); return; }
    if (eu.papel === 'visitante') { document.body.classList.add('jogador'); mostrarEntrar(); $('#ligacao').textContent = 'fora da mesa'; return; }
    S.campanhas = eu.campanhas || [];
    const pedida = S.campanha || new URLSearchParams(location.search).get('campanha') || store.get('campanha');
    S.campanha = (S.campanhas.find(item => item.id === pedida) || S.campanhas[0] || {}).id || '';
    // A campanha fica no endereço desta aba: recarregar volta a ela, mesmo com outra campanha aberta noutra aba.
    if (S.campanha) {
      store.set('campanha', S.campanha);
      const endereco = new URL(location.href);
      if (endereco.searchParams.get('campanha') !== S.campanha) { endereco.searchParams.set('campanha', S.campanha); history.replaceState(history.state, '', endereco); }
    }
    // O mesa-entrada.js confere se a mesa da campanha é aqui ou no Foundry, e explica quando não dá para entrar.
    if (window.MesaEntrada && !await window.MesaEntrada.podeEntrar(pedida)) return;
    if (!S.campanha) { aviso('Você não joga em nenhuma campanha.', 'erro'); return; }
    conectar();
  }

  new ResizeObserver(medirTela).observe(canvas);
  new ResizeObserver(() => { cortarPresenca(); cortarVez(); }).observe(canvas);
  medirTela();
  aplicarTela();
  aplicarChatFixo();
  barraAberta(store.get('barra') !== 'recolhida', { lembrar: false });
  abrirAba(store.get('aba') && document.querySelector(`.abas [data-aba="${store.get('aba')}"]`) ? store.get('aba') : 'rolagens', { expandir: false });
  if (document.fonts) document.fonts.load('600 12px Oxanium').then(redesenhar).catch(() => {});
  requestAnimationFrame(quadro);

  // Os atalhos dos módulos: antes dos da página, e fora dos campos de texto.
  window.addEventListener('keydown', event => {
    if (event.target.closest && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const fn = teclas.get(combinacaoDe(event));
    if (fn && fn(event) !== false) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  window.Mesa = {
    ganchos, teclas, telaParaMundo, dentro, raioDe, podeMover, fazerPing, encaixarCanto, meioLivre, celular, abrirPainel, abrirCartaoNaBarra, abrirNota, renderNotaOpcoes, iniciais: initials,
    S, $, $$, esc, gm, op, aviso, store, redesenhar, grade, ctx, canvas, config,
    ao, extras, alvo: fn => alvos.push(fn), renderFichas, camada: (lugar, fn) => camadas[lugar].push(fn), tecla: (combinacao, fn) => teclas.set(combinacao, fn), avisarModulos,
    // O som desta aba (a prova das duas abas confere qual toca).
    // Os sons com lugar (M27, onda 4): o que toca agora e quem ouve.
    sons: SONS, tocarSons, quemOuve, vistosAgora, trocarAndar, todasDa,
    somDaAba: () => ({ calado: Boolean(tocador && tocador.calado), tem: temSom(), dona: (donaDoSom() || {}).nome || null, outras: SOM.outras.size, ganho: tocador ? tocador.estado('musica').ganho : null }),
    janelas, abrirFichaJanela, abrirNpcFicha, abrirItemJanela, abrirHud, abrirCriarNpc, trazerOGrupo, menuNasLinhas, abrirCriarCena, abrirConfigCena, abrirConfigToken,
    abrirAba, barraAberta, selecionar, renderCartao, centrarEm, enquadrar, escolherFerramenta, noPainel: () => { const quem = S.eu ? quemNoPainel() : null; return quem ? dadosDoPainel(quem) : null; }, fazerDoPainel, favoritasDe, encaixar, medir, tokenEm, posicaoDoToken, moverToken, enviarMidia, adicionarRegistro, renderTudo, imagem, areaLivre, obstaculo, verComo
  };
  window.mesaVerComo.ligar(window.Mesa);
  // Os módulos vêm depois deste arquivo: a mesa conecta quando todos carregaram.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => iniciar());
  else iniciar();
})();

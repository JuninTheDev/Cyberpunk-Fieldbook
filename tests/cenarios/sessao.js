// A prova da fase 1 da mesa nova (a parte 7, Tabletop/FASE-1.md): uma sessão de verdade, com o mestre e dois jogadores
// ao mesmo tempo, contra os critérios 4, 6 e 7 da "Pronta para usar", e o que vaza para os jogadores.
// - Servidor próprio (modo hospedado), com a pasta de dados só deste cenário; o mestre usa localhost, e os jogadores
//   127.0.0.1, cada um no Edge dele (os cookies não se misturam). A Ana tem a mesa num Edge e a ficha da wiki noutro.
// - O que chega a cada jogador pelo /api/mesa/eventos fica gravado (uma conexão à parte, com o cookie dele): no fim, o
//   cenário confere que nada do que ele não pode ver chegou (tokens, HP de NPC, baús, luz, notas, sussurros, o diário e
//   as condições).
// - No meio, o servidor cai (o processo morto pelo PID, como numa queda) e sobe de novo na mesma pasta; o mestre paga a
//   Ana antes de as páginas religarem, e cada uma tem de pegar isso ao voltar.
// - Fotos em tests/.saida/sessao-*.png (o Bruno também no celular, 400 × 860).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { subir } = require('../lib/servidores');
const { abrirEdge } = require('../lib/edge');

module.exports = async ({ edge, r }) => {
  const SENHA = 'senha-longa-de-teste';
  const porta = 8779;
  const doMestre = `http://localhost:${porta}`;
  const doJogador = `http://127.0.0.1:${porta}`;
  const saida = path.join(__dirname, '..', '.saida');
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-sessao-'));
  const ambiente = { HOST: '127.0.0.1', MODO: 'hospedado', GM_KEY: SENHA, DADOS: dados };
  const js = valor => JSON.stringify(valor);
  const json = { 'Content-Type': 'application/json' };
  const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ate = async (pagina, expressao, ms = 8000) => {
    for (const fim = Date.now() + ms; Date.now() < fim; await esperar(150)) { try { if (await pagina.evaluate(expressao)) return true; } catch { /* a página carregando */ } }
    return false;
  };
  const tela = (pagina, width, height, mobile = false) => pagina.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const aoVivo = (pagina, ms = 8000) => ate(pagina, `document.querySelector('#ligacao')?.textContent === 'ao vivo' && !!window.Mesa?.S.conexao`, ms);
  // A memória do processo do servidor (o servidor de produção tem 1 GB): a usada agora, o pico e a privada, em MB.
  const memoria = pid => {
    const comando = `$p = Get-Process -Id ${Number(pid)}; "$($p.WorkingSet64) $($p.PeakWorkingSet64) $($p.PrivateMemorySize64)"`;
    const [usada, pico, privada] = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', comando], { encoding: 'utf8' }).stdout.trim().split(/\s+/).map(valor => Math.round(Number(valor) / 1048576));
    return { usada, pico, privada };
  };
  // O que chega a uma pessoa pelo /api/mesa/eventos, gravado: cada evento com a hora. Volta a ligar sozinha quando o
  // servidor cai (como o EventSource da página).
  function grampo(cookie) {
    const g = { eventos: [], ligacoes: 0, parar: false, controle: null };
    g.fim = (async () => {
      while (!g.parar) {
        try {
          g.controle = new AbortController();
          const resposta = await fetch(`${doJogador}/api/mesa/eventos`, { headers: { cookie }, signal: g.controle.signal });
          if (resposta.ok) {
            g.ligacoes += 1;
            const leitor = resposta.body.getReader();
            const texto = new TextDecoder();
            let resto = '';
            for (;;) {
              const { value, done } = await leitor.read();
              if (done) break;
              resto += texto.decode(value, { stream: true });
              for (let fim = resto.indexOf('\n\n'); fim >= 0; fim = resto.indexOf('\n\n')) {
                const bloco = resto.slice(0, fim);
                resto = resto.slice(fim + 2);
                const evento = /^event: (.*)$/m.exec(bloco);
                const dado = /^data: (.*)$/m.exec(bloco);
                if (evento && dado) g.eventos.push({ t: Date.now(), evento: evento[1], dado: dado[1] });
              }
            }
          }
        } catch { /* o servidor caiu, ou o fim */ }
        if (!g.parar) await esperar(700);
      }
    })();
    g.fechar = async () => { g.parar = true; g.controle?.abort(); await g.fim; };
    g.contem = texto => g.eventos.some(item => item.dado.includes(texto));
    // Onde chegou: o evento e um pedaço em volta.
    g.onde = texto => g.eventos.filter(item => item.dado.includes(texto)).slice(0, 2).map(item => {
      const i = item.dado.indexOf(texto);
      return `${item.evento}: …${item.dado.slice(Math.max(0, i - 70), i + texto.length + 30)}…`;
    }).join(' / ');
    return g;
  }

  let servidor = null;
  const edges = [];
  const grampos = [];
  try {
    servidor = await subir(porta, ambiente);
    const entrada = await fetch(`${doMestre}/api/mestre/entrar`, { method: 'POST', headers: json, body: js({ senha: SENHA }) });
    const cookie = (entrada.headers.get('set-cookie') || '').split(';')[0];
    const api = async (caminho, method = 'GET', body) => {
      const resposta = await fetch(doMestre + caminho, { method, headers: { ...json, cookie }, ...(body === undefined ? {} : { body: js(body) }) });
      const dado = await resposta.json().catch(() => ({}));
      if (!resposta.ok) throw new Error(`${method} ${caminho}: ${resposta.status} ${dado.erro || ''}`);
      return dado;
    };
    const op = (tipo, mais) => api('/api/mesa/op?campanha=morana', 'POST', { tipo, ...mais });

    // ---------------- A campanha na mesa da wiki, as contas e os personagens ----------------
    await api('/api/campanhas/morana', 'PUT', { mesa: 'wiki' });
    const { conta: ana } = await api('/api/contas', 'POST', { nome: 'Ana', campanhas: ['morana'] });
    const { conta: bruno } = await api('/api/contas', 'POST', { nome: 'Bruno', campanhas: ['morana'] });
    // A ficha da criação (sem ela não há a ficha viva): a pistola pesada carregada, o colete e o capacete vestidos, a faca
    // e a caixa de munição. REF 6: não esquiva de tiro (a defesa é aguentar, sem pergunta).
    const ficha = (nome, dono, dinheiro) => ({ nome, campanha: 'morana', dono, resultado: {
      stats: { INT: 5, REF: 6, DEX: 6, TECH: 5, COOL: 5, WILL: 6, LUCK: 4, MOVE: 5, BODY: 6, EMP: 5 }, derivados: { hp: 40 }, humanidade: { max: 50, atual: 50 },
      pericias: [{ nome: 'Handgun', stat: 'REF', nivel: 6 }, { nome: 'Evasion', stat: 'DEX', nivel: 4 }, { nome: 'Perception', stat: 'INT', nivel: 4 }],
      dinheiro: { saldo: dinheiro },
      itens: [
        { uid: 'p1', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada', qtd: 1, uso: 'equipado', municao: 'm1' },
        { uid: 'm1', id: 'core_ammo:heavy-pistol-basic', nome: 'Munição de pistola pesada', qtd: 30 },
        { uid: 'a1', id: 'core_armor:light-armorjack-body', nome: 'Armorjack leve (corpo)', qtd: 1, uso: 'equipado' },
        { uid: 'a2', id: 'core_armor:light-armorjack-head', nome: 'Armorjack leve (cabeça)', qtd: 1, uso: 'equipado' },
        { uid: 'f1', id: 'core_weapons:light-melee', nome: 'Faca', qtd: 1, uso: 'carregando' }
      ] } });
    const { personagem: vex } = await api('/api/personagens', 'POST', ficha('Vex Moreno', ana.id, 1000));
    const { personagem: duda } = await api('/api/personagens', 'POST', ficha('Duda Tanaka', bruno.id, 600));

    // ---------------- Quem joga ----------------
    // O jogador entra pela tela do código, no Edge dele (127.0.0.1), e abre a mesa. O mestre entra pela /mestre (localhost).
    const abrirJogador = async (pagina, codigo, destino = '/mesa') => {
      await pagina.send('Page.navigate', { url: `${doJogador}/mesa` });
      await ate(pagina, `document.readyState === 'complete'`);
      const status = await pagina.evaluate(`fetch('/api/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: ${js(codigo)} }) }).then(resposta => resposta.status)`);
      if (destino === '/mesa') { await pagina.send('Page.navigate', { url: `${doJogador}/mesa` }); return [status, await aoVivo(pagina, 12000)]; }
      await pagina.ir(`${doJogador}${destino}`, 800);
      return [status, true];
    };
    const novoEdge = async (n, largura = 1366, altura = 768) => {
      const pagina = await abrirEdge({ porta: 9350 + n, saida, prefixo: 'sessao-' });
      edges.push(pagina);
      await tela(pagina, largura, altura);
      return pagina;
    };
    // Os grampos: o que chega a cada jogador, desde antes de o mestre montar a cena.
    const cookieDe = async codigo => ((await fetch(`${doJogador}/api/entrar`, { method: 'POST', headers: json, body: js({ codigo }) })).headers.get('set-cookie') || '').split(';')[0];
    const cookies = { ana: await cookieDe(ana.codigo), bruno: await cookieDe(bruno.codigo) };
    const deAna = grampo(cookies.ana);
    const deBruno = grampo(cookies.bruno);
    grampos.push(deAna, deBruno);

    // Os nomes no inventário do painel Personagem (sem o extrato das mudanças, que conta a compra).
    const noInventario = `[...document.querySelectorAll('#fichas .inventario li b')].map(item => item.textContent).join(' | ')`;
    const edgeAna = await novoEdge(1);
    const edgeBruno = await novoEdge(2);
    const edgeFicha = await novoEdge(3);
    // A ficha da wiki ouve o personagem por um EventSource: o cenário anota o estado dele (para dizer, se a ficha não
    // voltar ao vivo depois da queda, se a ligação ficou fechada).
    await edgeFicha.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const Original = window.EventSource;
      if (!Original) return;
      window.__fontes = [];
      window.EventSource = class extends Original {
        constructor(...args) { super(...args); const fonte = { url: String(args[0]), erros: 0, aberturas: 0, avisos: 0, es: this }; window.__fontes.push(fonte);
          this.addEventListener('open', () => { fonte.aberturas += 1; }); this.addEventListener('error', () => { fonte.erros += 1; }); this.addEventListener('mesa', () => { fonte.avisos += 1; }); }
      };
    })();` });
    const fontesDaFicha = () => edgeFicha.evaluate(`JSON.stringify((window.__fontes || []).map(fonte => ({ url: fonte.url.replace(/^.*api/, 'api'), estado: fonte.es.readyState, aberturas: fonte.aberturas, erros: fonte.erros, avisos: fonte.avisos })))`);
    const [entrouAna, vivaAna] = await abrirJogador(edgeAna, ana.codigo);
    const [entrouBruno, vivaBruno] = await abrirJogador(edgeBruno, bruno.codigo);
    await tela(edge, 1366, 768);
    await edge.send('Page.navigate', { url: `${doMestre}/mestre` });
    await ate(edge, `!!document.getElementById('senha')`);
    await edge.evaluate(`(() => { document.getElementById('senha').value = ${js(SENHA)}; document.getElementById('login').requestSubmit(); })()`);
    await ate(edge, `!!document.querySelector('#side-status')`, 15000);
    await edge.send('Page.navigate', { url: `${doMestre}/mesa?campanha=morana` });
    const vivoMestre = await aoVivo(edge, 12000);
    // O que cada página recebeu dos itens no chão (o módulo dos itens guarda só para ele): para comparar depois da queda.
    const ouvirItens = pagina => pagina.evaluate(`(() => { window.__itens = null; Mesa.ao('estado', dado => { window.__itens = dado.itensNoChao || []; }); Mesa.ao('itens', dado => { window.__itens = dado.itens || []; }); return true; })()`);
    for (const pagina of [edge, edgeAna, edgeBruno]) await ouvirItens(pagina);

    // ---------------- O mestre monta a cena, com os três na mesa ----------------
    // O galpão: 30 × 20 m de área aberta e, à direita, o cofre (uma sala fechada, com a porta trancada). Luz do dia: cada
    // um vê o que a parede não tapa. O que só o mestre pode saber tem nomes que não se repetem, para o grampo procurar.
    const g = 100;
    const no = (coluna, linha) => ({ x: coluna * g + g / 2, y: linha * g + g / 2 });
    const { resultado: { cena } } = await op('cena.criar', { nome: 'O galpão', largura: 3000, altura: 2000, grade: { tamanho: g, metros: 2 } });
    await op('cena.editar', { cena, visao: true });
    await op('parede.criar', { cena, paredes: [
      { c: [2000, 500, 2800, 500] }, { c: [2800, 500, 2800, 1500] }, { c: [2800, 1500, 2000, 1500] },
      { c: [2000, 1500, 2000, 1100] }, { c: [2000, 900, 2000, 500] }, { c: [2000, 1100, 2000, 900], porta: 1, estado: 2 },
      // Um pilar no meio do galpão: andar em volta dele mostra o que estava atrás (o explorado).
      { c: [1000, 200, 1000, 700] }
    ] });
    const segredos = {
      oculto: 'Atirador Oculto', vigia: 'Vigia do Cofre', notaDoToken: 'Informante da Arasaka', notaDoMestre: 'Plano secreto do mestre',
      notaNaSala: 'Senha do cofre 7391', luz: '#13579b', sussurro: 'a porta do cofre tem alarme', paraOMestre: 'vou trair o grupo',
      // O diário: a entrada que ninguém leu, a pasta, o bloco Segredo, a página só do mestre e a carta só da Ana.
      dossie: 'Dossiê do fixer Kaito', dossieTexto: 'agente duplo da Militech', pasta: 'Missões da equipe', blocoSegredo: 'A Arasaka paga o capanga',
      paginaDoMestre: 'Mapa do esconderijo', carta: 'Carta para a Vex', cartaTexto: 'Só você sabe da saída pelo esgoto'
    };
    const tokenDe = async dados => (await op('token.criar', { cena, ...dados })).resultado.token;
    const tokVex = await tokenDe({ personagem: vex.id, ...no(4, 10) });
    const tokDuda = await tokenDe({ personagem: duda.id, ...no(4, 12) });
    const capanga = await tokenDe({ npc: 'mooks:0', nome: 'Capanga da Ponte', ...no(7, 10) });
    const oculto = await tokenDe({ npc: 'lieutenants:0', nome: segredos.oculto, escondido: true, ...no(14, 6) });
    const vigia = await tokenDe({ npc: 'mooks:2', nome: segredos.vigia, ...no(24, 10) });
    await op('token.editar', { token: capanga, notas: segredos.notaDoToken });
    await op('luz.criar', { cena, ...no(9, 4), claro: 4, penumbra: 8, cor: segredos.luz, escondido: true });
    await op('luz.criar', { cena, ...no(3, 3), claro: 4, penumbra: 8, cor: '#ffaa00' });
    await op('nota.criar', { cena, ...no(8, 8), titulo: segredos.notaDoMestre, texto: 'O capanga entrega o grupo.', mostrar: 'mestre' });
    await op('nota.criar', { cena, ...no(26, 7), titulo: segredos.notaNaSala, mostrar: 'vista' });
    await op('nota.criar', { cena, ...no(3, 15), titulo: 'Aviso na parede', mostrar: 'sempre' });
    const montes = {
      trancado: (await op('itens.criar', { cena, ...no(5, 11), nome: 'Cofre de mão', recipiente: true, trancado: true, eb: 500, itens: [{ id: 'core_weapons:assault-rifle', qtd: 1 }] })).resultado.monte,
      longe: (await op('itens.criar', { cena, ...no(17, 18), nome: 'Baú distante', recipiente: true, eb: 77, itens: [{ id: 'core_gear:bug-detector', qtd: 1 }] })).resultado.monte,
      escondido: (await op('itens.criar', { cena, ...no(6, 6), nome: 'Esconderijo', escondido: true, itens: [{ id: 'core_gear:vial-of-poison', qtd: 1 }] })).resultado.monte,
      naSala: (await op('itens.criar', { cena, ...no(25, 13), nome: 'Caixa do vigia', recipiente: true, eb: 30, itens: [{ id: 'core_gear:cryopump', qtd: 1 }] })).resultado.monte
    };
    const inicio = { primeiro: memoria(servidor.pid) };

    await r.passo('a sessão começa: o mestre e os dois jogadores ao vivo na mesma cena, cada jogador com o personagem dele e sem o que não vê', async () => {
      const prontas = await Promise.all([edge, edgeAna, edgeBruno].map(pagina => ate(pagina, `Mesa.S.cena?.id === ${js(cena)} && Mesa.S.tokens.size >= 3 && Mesa.S.presenca.length === 3`)));
      const vistos = async pagina => pagina.evaluate(`[...Mesa.S.tokens.values()].map(token => token.nome).sort().join(', ')`);
      const doMestre = await vistos(edge);
      const daAna = await vistos(edgeAna);
      const doBruno = await vistos(edgeBruno);
      await edge.shot('mestre-inicio');
      await edgeAna.shot('ana-inicio');
      await edgeBruno.shot('bruno-inicio');
      inicio.conectados = memoria(servidor.pid);
      const semSegredo = texto => !texto.includes(segredos.oculto) && !texto.includes(segredos.vigia);
      return [entrouAna === 200 && entrouBruno === 200 && vivaAna && vivaBruno && vivoMestre && prontas.every(Boolean) && doMestre.includes(segredos.oculto) && doMestre.includes(segredos.vigia)
        && semSegredo(daAna) && semSegredo(doBruno) && /Vex Moreno/.test(daAna) && /Duda Tanaka/.test(daAna) && /Capanga/.test(doBruno),
      `entrada ${entrouAna}/${entrouBruno} · ao vivo ${vivaAna}/${vivaBruno}/${vivoMestre} · prontas ${prontas} · mestre: ${doMestre} · Ana: ${daAna} · Bruno: ${doBruno} · memória ${js(inicio.conectados)}`];
    });

    // O explorado que veio do servidor: quantas células a Ana já viu (as tiras alternam não vistas e vistas, em números de
    // 7 bits por byte; mesa-explorado.js).
    const celulasVistas = `(() => { const guardado = Mesa.S.cena?.explorado; if (!guardado || !guardado.dados) return 0;
      let total = 0; let valor = 0; let peso = 1; let vista = false;
      for (const byte of Uint8Array.from(atob(guardado.dados), letra => letra.charCodeAt(0))) { valor += (byte & 127) * peso; if (byte & 128) { peso *= 128; continue; } if (vista) total += valor; vista = !vista; valor = 0; peso = 1; }
      return total; })()`;
    await r.passo('a Ana anda pelo galpão e volta: o que ela viu fica explorado, guardado no servidor', async () => {
      // Parada no começo, o que ela vê de lá (a cena mandada de novo traz o explorado de agora).
      await op('cena.editar', { cena, nome: 'O galpão' });
      await ate(edgeAna, `${celulasVistas} > 0`);
      const antes = await edgeAna.evaluate(celulasVistas);
      await edgeAna.evaluate(`Mesa.op('token.mover', { token: ${js(tokVex)}, ...${js(no(12, 10))}, caminho: [${js(no(8, 13))}] }).then(() => true)`);
      await ate(edgeAna, `Mesa.S.tokens.get(${js(tokVex)})?.x === ${no(12, 10).x}`);
      await edgeAna.evaluate(`Mesa.op('token.mover', { token: ${js(tokVex)}, ...${js(no(4, 10))} }).then(() => true)`);
      const voltou = await ate(edgeAna, `Mesa.S.tokens.get(${js(tokVex)})?.x === ${no(4, 10).x}`);
      // O explorado vem do servidor com a cena (ao abrir a página, ou quando ela muda): o mestre manda a cena de novo.
      await op('cena.editar', { cena, nome: 'O galpão' });
      const cresceu = await ate(edgeAna, `${celulasVistas} > ${antes}`);
      await edgeAna.shot('ana-explorado');
      return [antes > 0 && voltou && cresceu, `voltou ${voltou} · células vistas ${antes} parada → ${await edgeAna.evaluate(celulasVistas)} depois de andar em volta do pilar`];
    });

    // ---------------- Critério 4: a compra na wiki com a mesa aberta ----------------
    let compra = null;
    await r.passo('critério 4: a Ana compra na loja da wiki com a mesa aberta, o mestre aprova, e o item e o dinheiro mudam na mesa (Personagem) e na ficha da wiki em até 2 s, sem recarregar', async () => {
      const [entrou] = await abrirJogador(edgeFicha, ana.codigo, `/#ficha/${vex.id}`);
      const fichaAberta = await ate(edgeFicha, `/1\\.000eb/.test(document.querySelector('[data-cc-part="lado"]')?.textContent || '')`, 15000);
      await edgeAna.evaluate(`Mesa.abrirAba('fichas'), true`);
      const mesaAntes = await ate(edgeAna, `/1\\.000eb/.test(document.querySelector('#fichas')?.textContent || '')`);
      // O pedido, como a loja do criador.js manda.
      const pedido = await edgeFicha.evaluate(`fetch('api/personagens/${vex.id}/pedidos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itens: [{ id: 'core_gear:grapple-gun', qtd: 1 }], nota: 'para subir no telhado' }) }).then(resposta => resposta.json())`);
      const aprovou = await api(`/api/personagens/${vex.id}/pedidos/${pedido.pedido.id}/aprovar`, 'POST', {});
      const t0 = Date.now();
      const gancho = /Grapple Gun|Arma de gancho/;
      const quando = {};
      await Promise.all([
        ate(edgeAna, `/Grapple Gun|Arma de gancho/.test(${noInventario}) && /900eb/.test(document.querySelector('#fichas .ficha-numeros')?.textContent || '')`, 5000).then(ok => { quando.mesa = ok ? Date.now() - t0 : null; }),
        ate(edgeFicha, `/900eb/.test(document.querySelector('[data-cc-part="lado"]')?.textContent || '') && /Grapple Gun|Arma de gancho/.test(document.querySelector('[data-cc-part="inventario"]')?.textContent || '')`, 5000).then(ok => { quando.ficha = ok ? Date.now() - t0 : null; })
      ]);
      await edgeAna.shot('compra-mesa');
      await edgeFicha.evaluate(`document.querySelector('[data-cc-tab="inventario"]')?.click(), true`);
      await edgeFicha.sleep(400);
      await edgeFicha.shot('compra-ficha');
      const recarregou = await edgeFicha.evaluate('performance.getEntriesByType("navigation")[0]?.type');
      const itemDaMesa = await edgeAna.evaluate(`(Mesa.S.meus[0]?.jogo?.itens || []).find(item => /Grapple Gun|Arma de gancho/.test(item.nome))?.id || null`);
      compra = { item: itemDaMesa };
      return [entrou === 200 && fichaAberta && mesaAntes && aprovou.pedido.status === 'entregue' && quando.mesa !== null && quando.ficha !== null && quando.mesa <= 2000 && quando.ficha <= 2000 && recarregou === 'navigate' && gancho.test(await edgeAna.evaluate(noInventario)) && Boolean(itemDaMesa),
        `ficha aberta ${fichaAberta} · mesa antes ${mesaAntes} · pedido ${aprovou.pedido.status} · na mesa em ${quando.mesa} ms · na ficha da wiki em ${quando.ficha} ms · navegação ${recarregou}`];
    });

    await r.passo('a Ana larga a arma de gancho no chão: ela sai da ficha e fica no mapa para todos que veem', async () => {
      if (!compra?.item) return [false, 'sem o item comprado'];
      await edgeAna.evaluate(`Mesa.op('itens.largar', { token: ${js(tokVex)}, item: ${js(compra.item)} }).then(() => true)`);
      const noChao = await Promise.all([edge, edgeAna, edgeBruno].map(pagina => ate(pagina, `(window.__itens || []).some(monte => monte.tipo === 'chao' && (monte.itens || []).some(item => /Grapple Gun|Arma de gancho/.test(item.nome)))`)));
      const saiu = await ate(edgeAna, `!/Grapple Gun|Arma de gancho/.test(${noInventario})`);
      return [noChao.every(Boolean) && saiu, `no chão (mestre, Ana, Bruno) ${noChao} · saiu da ficha ${saiu}`];
    });

    // ---------------- O que só o mestre sabe ----------------
    await r.passo('o mestre mexe no que só ele vê, e os três conversam (sussurro, a rolagem só para o mestre e o chat de todos)', async () => {
      await op('token.mover', { token: oculto, ...no(15, 6) });
      await op('token.editar', { token: oculto, notas: 'atira quando o grupo sair' });
      await op('dano.aplicar', { token: oculto, valor: 3 });
      await op('dano.aplicar', { token: vigia, valor: 3 });
      // As condições: no escondido e no de trás da parede, ninguém do grupo vê; no capanga, todos.
      await op('token.condicao', { token: oculto, condicao: 'envenenado', ligada: true });
      await op('token.condicao', { token: vigia, condicao: 'emChamas', ligada: true });
      await op('token.condicao', { token: capanga, condicao: 'sangrando', ligada: true });
      await op('chat', { texto: `Sussurro: ${segredos.sussurro}`, para: ana.id });
      const doBruno = await edgeBruno.evaluate(`Mesa.op('chat', { texto: 'Bruno para todos: bora entrar' }).then(() => true)`);
      const daAna = await edgeAna.evaluate(`Mesa.op('chat', { texto: ${js(`Ana para o mestre: ${segredos.paraOMestre}`)}, para: 'mestre' }).then(() => true)`);
      const secreta = await edgeAna.evaluate(`Mesa.op('rolar', { modo: 'dados', expressao: '1d10', secreta: true }).then(resposta => resposta.resultado.id)`);
      segredos.rolagem = secreta;
      const chegou = await ate(edgeAna, `/${segredos.sussurro}/.test(document.querySelector('#registro')?.textContent || '')`);
      const naoChegou = !(await edgeBruno.evaluate(`/${segredos.sussurro}|${segredos.paraOMestre}/.test(document.querySelector('#registro')?.textContent || '')`));
      const sangra = await ate(edgeBruno, `(Mesa.S.tokens.get(${js(capanga)})?.condicoes || []).includes('sangrando')`);
      return [doBruno && daAna && Boolean(secreta) && chegou && naoChegou && sangra, `chat ${doBruno}/${daAna} · rolagem ${secreta} · o sussurro chegou à Ana ${chegou} · não chegou ao Bruno ${naoChegou} · o Bruno vê o capanga sangrando ${sangra}`];
    });

    await r.passo('o diário: o mestre mostra o briefing a todos (abre na tela deles) e a carta só à Ana; o jogador lê sem o bloco Segredo, sem a página do mestre e sem o que não lhe foi mostrado', async () => {
      await op('diario.salvar', { nome: segredos.dossie, pasta: 'Segredos', paginas: [{ nome: 'Quem é', tipo: 'texto', texto: `<p>O fixer é ${segredos.dossieTexto}.</p>` }] });
      const briefing = (await op('diario.salvar', { nome: 'Briefing da missão', pasta: segredos.pasta, paginas: [
        { nome: 'O plano', tipo: 'texto', texto: `<p>Entrem pelo galpão.</p><section class="segredo"><p>${segredos.blocoSegredo}.</p></section><p>Saiam antes da meia-noite.</p>` },
        { nome: segredos.paginaDoMestre, tipo: 'texto', texto: '<p>Atrás do cofre.</p>' }
      ] })).resultado;
      await op('diario.mostrar', { entrada: briefing.entrada, pagina: briefing.paginas[1], para: 'mestre' });
      await op('diario.mostrar', { entrada: briefing.entrada, para: 'todos', abrir: true });
      const carta = (await op('diario.salvar', { nome: segredos.carta, paginas: [{ nome: 'Carta', tipo: 'texto', texto: `<p>${segredos.cartaTexto}.</p>` }] })).resultado;
      await op('diario.mostrar', { entrada: carta.entrada, para: [ana.id] });
      // Abriu na tela dos dois, sozinho.
      const abriu = await Promise.all([edgeAna, edgeBruno].map(pagina => ate(pagina, `/Entrem pelo galpão/.test(document.querySelector('.aba-diario')?.textContent || '')`)));
      await edgeAna.shot('ana-diario');
      const ler = (pagina, entrada) => pagina.evaluate(`Mesa.op('diario.ler', { entrada: ${js(entrada)} }, { quieto: true }).then(resposta => JSON.stringify(resposta.resultado)).catch(erro => 'recusado: ' + erro.message)`);
      const daAna = await ler(edgeAna, briefing.entrada);
      const cartaDaAna = await ler(edgeAna, carta.entrada);
      // O Bruno pede a carta da Ana direto à API (a página dele nem mostra a entrada).
      const pedido = await fetch(`${doJogador}/api/mesa/op`, { method: 'POST', headers: { ...json, cookie: cookies.bruno }, body: js({ tipo: 'diario.ler', entrada: carta.entrada }) });
      const cartaDoBruno = `recusado: ${pedido.status} ${(await pedido.json()).erro}`;
      const buscaDoBruno = await edgeBruno.evaluate(`Mesa.op('diario.buscar', { texto: 'Arasaka paga' }, { quieto: true }).then(resposta => JSON.stringify(resposta.resultado))`);
      const doMestre = await ler(edge, briefing.entrada);
      const semSegredo = !daAna.includes(segredos.blocoSegredo) && !daAna.includes(segredos.paginaDoMestre) && !daAna.includes(segredos.pasta) && /Entrem pelo galpão/.test(daAna) && /meia-noite/.test(daAna);
      return [abriu.every(Boolean) && semSegredo && cartaDaAna.includes(segredos.cartaTexto) && cartaDoBruno.startsWith('recusado') && buscaDoBruno === '{"entradas":[]}' && doMestre.includes(segredos.blocoSegredo) && doMestre.includes(segredos.paginaDoMestre),
        `abriu na tela (Ana, Bruno) ${abriu} · a Ana lê o briefing sem o segredo ${semSegredo} · a carta: Ana ${cartaDaAna.includes(segredos.cartaTexto)}, Bruno ${cartaDoBruno.slice(0, 60)} · a busca do Bruno pelo segredo ${buscaDoBruno} · o mestre lê tudo ${doMestre.includes(segredos.blocoSegredo)}`];
    });

    // ---------------- Critério 6: um combate do começo ao fim ----------------
    const vezes = { tirosDaAna: 0, ataquesNela: 0 };
    let depoisDoCombate = null;
    await r.passo('critério 6: o combate inteiro (iniciativa, tiros de pistola, o dano que passa a armadura, a bala que sai do pente, 0 HP e o Death Save), e a ficha da wiki mostra o mesmo HP, SP, munição e Death Save', async () => {
      await edge.evaluate(`Mesa.op('combate.iniciar', { cena: ${js(cena)} }).then(() => true)`);
      const iniciativa = await ate(edgeBruno, `Mesa.S.combate?.ordem?.length === 3`);
      const ordemDoBruno = await edgeBruno.evaluate(`Mesa.S.combate.ordem.map(item => item.nome).join(', ')`);
      // A Ana atira no capanga com a pistola até acertar (cada tiro, uma bala).
      const pistola = await edgeAna.evaluate(`Mesa.S.tokens.get(${js(tokVex)}).armas.find(arma => /Heavy Pistol|Pistola pesada/.test(arma.nome))`);
      const resultado = async (pagina, ataque) => {
        await ate(pagina, `Mesa.S.registro.some(entrada => entrada.ataque?.id === ${js(ataque)} && !entrada.pendente)`);
        return pagina.evaluate(`Mesa.S.registro.find(entrada => entrada.ataque?.id === ${js(ataque)}).ataque`);
      };
      let acertouOCapanga = false;
      for (; vezes.tirosDaAna < 6 && !acertouOCapanga;) {
        vezes.tirosDaAna += 1;
        const { resultado: tiro } = await edgeAna.evaluate(`Mesa.op('ataque', { atacante: ${js(tokVex)}, arma: ${js(pistola.id)}, modo: 'tiro', alvo: ${js(capanga)} })`);
        acertouOCapanga = Boolean((await resultado(edgeAna, tiro.ataque)).alvos[0].acertou);
      }
      const pente = await edgeAna.evaluate(`Mesa.S.tokens.get(${js(tokVex)}).armas.find(arma => arma.id === ${js(pistola.id)}).pente.atual`);
      // O Bruno também atira (a vez dele não conta: na mesa, quem atira fora da vez é o mestre que segura).
      const pistolaDoBruno = await edgeBruno.evaluate(`Mesa.S.tokens.get(${js(tokDuda)}).armas.find(arma => /Heavy Pistol|Pistola pesada/.test(arma.nome)).id`);
      await edgeBruno.evaluate(`Mesa.op('ataque', { atacante: ${js(tokDuda)}, arma: ${js(pistolaDoBruno)}, modo: 'tiro', alvo: ${js(capanga)} }).then(() => true)`);
      // O capanga responde com a pistola muito pesada até o dano passar a armadura da Ana.
      let passou = null;
      for (; vezes.ataquesNela < 12 && !passou;) {
        vezes.ataquesNela += 1;
        const { resultado: tiro } = await edge.evaluate(`Mesa.op('ataque', { atacante: ${js(capanga)}, arma: 'npc:1', modo: 'tiro', alvo: ${js(tokVex)} })`);
        const alvo = (await resultado(edge, tiro.ataque)).alvos[0];
        if (alvo.acertou && alvo.dano && alvo.dano.passou > 0) passou = alvo.dano;
      }
      const ferida = await ate(edgeAna, `Mesa.S.tokens.get(${js(tokVex)}).hp.atual < 40`);
      // O resto do HP sai pelo dano à mão do mestre (a queda do telhado): a Ana fica com 0.
      const hp = await edge.evaluate(`Mesa.S.tokens.get(${js(tokVex)}).hp.atual`);
      await edge.evaluate(`Mesa.op('dano.aplicar', { token: ${js(tokVex)}, valor: ${hp}, semArmadura: true }).then(() => true)`);
      const zero = await ate(edgeAna, `Mesa.S.tokens.get(${js(tokVex)}).hp.atual === 0`);
      // A vez passa até a da Ana: no começo dela, o Death Save.
      for (let passo = 0; passo < 4 && !(await edge.evaluate(`Mesa.S.combate?.vez === ${js(tokVex)} && Mesa.S.combate?.deathSave === ${js(tokVex)}`)); passo += 1) {
        await edge.evaluate(`Mesa.op('combate.proximo', {}).then(() => true)`);
        await edge.sleep(300);
      }
      const pediu = await ate(edgeAna, `!!document.querySelector('[data-deathsave]')`);
      await edgeAna.shot('death-save');
      await tela(edgeBruno, 400, 860, true);
      await edgeBruno.sleep(600);
      await edgeBruno.shot('bruno-celular-combate');
      await tela(edgeBruno, 1366, 768);
      await edgeAna.evaluate(`document.querySelector('[data-deathsave]').click(), true`);
      const rolou = await ate(edgeAna, `(() => { const token = Mesa.S.tokens.get(${js(tokVex)}); return token.morto || token.deathSave > 0; })()`);
      const naMesa = await edgeAna.evaluate(`(() => { const token = Mesa.S.tokens.get(${js(tokVex)}); const arma = token.armas.find(item => item.id === ${js(pistola.id)}); return { hp: token.hp, sp: token.sp, pente: arma.pente, deathSave: token.deathSave, morto: Boolean(token.morto) }; })()`);
      // A ficha da wiki, aberta desde a compra, sem recarregar.
      const sp = local => (naMesa.sp[local].atual < naMesa.sp[local].max ? `${naMesa.sp[local].atual}/${naMesa.sp[local].max}` : String(naMesa.sp[local].max));
      const esperado = { hp: `${naMesa.hp.atual}/${naMesa.hp.max}`, cabeca: sp('cabeca'), corpo: sp('corpo'), pente: `${naMesa.pente.atual}/${naMesa.pente.max}` };
      const lerFicha = `(() => {
        const vital = nome => [...document.querySelectorAll('.cc-vital')].find(item => item.querySelector('span')?.textContent.trim() === nome);
        const linha = [...document.querySelectorAll('.cc-weapons tbody tr')].find(item => /Heavy Pistol|Pistola pesada/.test(item.textContent));
        return { hp: vital('HP')?.querySelector('b').textContent, cabeca: vital('SP cabeça')?.querySelector('b').textContent, corpo: vital('SP corpo')?.querySelector('b').textContent,
          deathSave: vital('Death Save')?.textContent.replace(/\\s+/g, ' ').trim(), morto: /Morto na mesa/.test(document.querySelector('[data-cc-part="lado"]')?.textContent || ''),
          pente: linha ? linha.children[4].textContent.trim() : null, navegacao: performance.getEntriesByType('navigation')[0]?.type };
      })()`;
      const igual = await ate(edgeFicha, `(() => { const f = ${lerFicha}; return f.hp === ${js(esperado.hp)} && f.cabeca === ${js(esperado.cabeca)} && f.corpo === ${js(esperado.corpo)} && f.pente === ${js(esperado.pente)}
        && (${naMesa.morto} ? f.morto : /penalidade \\+${naMesa.deathSave}/.test(f.deathSave || '')); })()`, 6000);
      const naFicha = await edgeFicha.evaluate(lerFicha);
      await edgeFicha.evaluate(`document.querySelector('[data-cc-tab="resumo"]')?.click(), true`);
      await edgeFicha.sleep(300);
      await edgeFicha.shot('ficha-depois-do-combate');
      await edge.shot('mestre-combate');
      depoisDoCombate = naMesa;
      return [iniciativa && !ordemDoBruno.includes(segredos.vigia) && acertouOCapanga && pente === pistola.pente.atual - vezes.tirosDaAna && Boolean(passou) && ferida && zero && pediu && rolou && igual && naFicha.navegacao === 'navigate',
        `iniciativa ${iniciativa} (${ordemDoBruno}) · ${vezes.tirosDaAna} tiro(s) da Ana, acertou ${acertouOCapanga}, pente ${pistola.pente.atual} → ${pente} · ${vezes.ataquesNela} ataque(s) nela, passou ${passou ? `${passou.total} − SP ${passou.spEfetivo} = ${passou.passou}` : 'não'} · 0 HP ${zero} · pediu o Death Save ${pediu} · rolou ${rolou} · na mesa ${js(esperado)} DS ${naMesa.deathSave} morto ${naMesa.morto} · na wiki ${js(naFicha)}`];
    });

    // ---------------- Critério 7: o servidor cai no meio da sessão ----------------
    const foto = pagina => pagina.evaluate(`(() => ({
      cena: Mesa.S.cena?.id, conexao: Mesa.S.conexao,
      tokens: [...Mesa.S.tokens.values()].map(token => [token.id, token.x, token.y, token.hp ? token.hp.atual : null, Boolean(token.morto)]).sort((a, b) => a[0].localeCompare(b[0])),
      itens: (window.__itens || []).map(monte => [monte.id, monte.x, monte.y, monte.eb ?? null, (monte.itens || []).map(item => item.nome).join('+')]).sort((a, b) => a[0].localeCompare(b[0])),
      explorado: Mesa.S.cena?.explorado || null, combate: Mesa.S.combate ? [Mesa.S.combate.rodada, Mesa.S.combate.vez] : null
    }))()`);
    await r.passo('critério 7: o servidor cai no meio da sessão e sobe de novo; as três páginas voltam sozinhas ao vivo, na mesma cena, com os tokens, o HP, os itens no chão e o explorado onde estavam', async () => {
      // Antes: o que cada um tem na tela, com o explorado de agora (a cena mandada de novo). Espera a mesa e o explorado
      // gravarem (o explorado espera 3 s de sossego).
      await op('cena.editar', { cena, nome: 'O galpão' });
      await edge.sleep(4500);
      const paginas = { mestre: edge, ana: edgeAna, bruno: edgeBruno };
      const antes = {};
      for (const [nome, pagina] of Object.entries(paginas)) antes[nome] = await foto(pagina);
      inicio.antesDaQueda = memoria(servidor.pid);
      const pidAntigo = servidor.pid;
      process.kill(pidAntigo);
      await new Promise(resolve => (servidor.exitCode !== null ? resolve() : servidor.once('exit', resolve)));
      const caiu = await Promise.all(Object.values(paginas).map(pagina => ate(pagina, `document.querySelector('#ligacao')?.textContent !== 'ao vivo'`, 10000)));
      await edgeAna.shot('queda');
      servidor = await subir(porta, ambiente);
      // Assim que o servidor volta, antes de as páginas religarem, o mestre paga a Ana: o aviso disso não chega a quem
      // ainda está fora, e cada página tem de pegar a mudança ao religar (a mesa e a ficha da wiki).
      const voltouEm = Date.now();
      await op('personagem.ajustar', { personagem: vex.id, campo: 'dinheiro', delta: 250, motivo: 'pagamento do fixer, com o servidor voltando' });
      const pago = {};
      const pagamento = Promise.all([
        ate(edgeAna, `/1\\.150eb/.test(document.querySelector('#fichas .ficha-numeros')?.textContent || '')`, 10000).then(ok => { pago.mesa = ok ? Date.now() - voltouEm : null; }),
        ate(edgeFicha, `/1\\.150eb/.test(document.querySelector('[data-cc-part="lado"]')?.textContent || '')`, 10000).then(ok => { pago.ficha = ok ? Date.now() - voltouEm : null; })
      ]);
      const voltou = await Promise.all(Object.values(paginas).map(pagina => aoVivo(pagina, 20000)));
      const depois = {};
      for (const [nome, pagina] of Object.entries(paginas)) {
        await ate(pagina, `Mesa.S.conexao !== ${js(antes[nome].conexao)} && Mesa.S.cena?.id === ${js(cena)} && Array.isArray(window.__itens)`, 8000);
        depois[nome] = await foto(pagina);
      }
      await edge.shot('mestre-voltou');
      await edgeAna.shot('ana-voltou');
      await edgeBruno.shot('bruno-voltou');
      const diferencas = [];
      for (const nome of Object.keys(paginas)) {
        for (const campo of ['cena', 'tokens', 'itens', 'explorado', 'combate']) if (js(antes[nome][campo]) !== js(depois[nome][campo])) diferencas.push(`${nome}.${campo}: ${js(antes[nome][campo]).slice(0, 120)} → ${js(depois[nome][campo]).slice(0, 120)}`);
        if (antes[nome].conexao === depois[nome].conexao) diferencas.push(`${nome}: a mesma conexão (não religou)`);
      }
      const explorou = Boolean(antes.ana.explorado) && Boolean(antes.bruno.explorado);
      await pagamento;
      await edgeFicha.shot('ficha-voltou');
      // Bem antes da conferência de 30 s da ficha: ela pega o que mudou quando religa (a ligação volta 3 s depois de cair).
      const pegou = pago.mesa !== null && pago.ficha !== null && pago.ficha <= 8000;
      return [caiu.every(Boolean) && voltou.every(Boolean) && explorou && !diferencas.length && servidor.pid !== pidAntigo && pegou,
        `o pagamento de quando o servidor voltava: na mesa em ${pago.mesa} ms, na ficha da wiki em ${pago.ficha} ms (a ligação da ficha ${await fontesDaFicha()}) · caiu ${caiu} · voltou ${voltou} · pid ${pidAntigo} → ${servidor.pid} · tokens ${antes.mestre.tokens.length}/${antes.ana.tokens.length}/${antes.bruno.tokens.length} · montes ${antes.mestre.itens.length}/${antes.ana.itens.length}/${antes.bruno.itens.length} · ${diferencas.length ? diferencas.join(' | ') : 'tudo igual'}`];
    });

    await r.passo('depois da volta, a mesa e a ficha da wiki continuam ao vivo: o mestre dá mais 100eb à Ana, e as duas mostram na hora', async () => {
      await edge.evaluate(`Mesa.op('personagem.ajustar', { personagem: ${js(vex.id)}, campo: 'dinheiro', delta: 100, motivo: 'a gorjeta do fixer' }).then(() => true)`);
      const t0 = Date.now();
      const quando = {};
      await Promise.all([
        ate(edgeAna, `/1\\.250eb/.test(document.querySelector('#fichas .ficha-numeros')?.textContent || '')`, 6000).then(ok => { quando.mesa = ok ? Date.now() - t0 : null; }),
        ate(edgeFicha, `/1\\.250eb/.test(document.querySelector('[data-cc-part="lado"]')?.textContent || '')`, 6000).then(ok => { quando.ficha = ok ? Date.now() - t0 : null; })
      ]);
      await edgeFicha.shot('ficha-depois-da-volta');
      return [quando.mesa !== null && quando.ficha !== null && quando.mesa <= 2000 && quando.ficha <= 2000, `na mesa em ${quando.mesa} ms · na ficha da wiki em ${quando.ficha} ms · a ligação da ficha ${await fontesDaFicha()}`];
    });

    // ---------------- O que vazou ----------------
    await edge.sleep(1500);
    await r.passo('nada vaza: o que chegou à Ana e ao Bruno pelo /api/mesa/eventos não tem o token escondido, o de trás da parede, o HP do NPC, o baú trancado ou longe, a luz escondida, a nota do mestre nem o sussurro dos outros', async () => {
      const problemas = [];
      const objetos = (valor, fn) => { if (!valor || typeof valor !== 'object') return; fn(valor); for (const filho of Object.values(valor)) objetos(filho, fn); };
      for (const [quem, gravado] of [['Ana', deAna], ['Bruno', deBruno]]) {
        const nao = (texto, oque) => { if (gravado.contem(texto)) problemas.push(`${quem} recebeu ${oque} (${gravado.onde(texto)})`); };
        nao(segredos.oculto, 'o nome do token escondido');
        nao(oculto, 'o id (e a posição) do token escondido');
        nao(segredos.vigia, 'o nome do token atrás da parede');
        nao(vigia, 'o id (e a posição) do token atrás da parede');
        nao(segredos.notaDoToken, 'a nota do mestre no token');
        nao(segredos.notaDoMestre, 'a nota só do mestre');
        nao(segredos.notaNaSala, 'a nota que nenhum token dele vê');
        nao(segredos.luz, 'a luz escondida');
        nao(montes.escondido, 'o monte escondido');
        nao(montes.naSala, 'o monte atrás da parede');
        for (const nome of ['Vial of Poison', 'Frasco de veneno']) nao(nome, 'o que há no monte escondido');
        nao('Cryopump', 'o que há atrás da parede');
        for (const nome of ['Assault Rifle', 'Rifle de assalto']) nao(nome, 'o que há no baú trancado');
        for (const nome of ['Bug Detector', 'Detector de escutas']) nao(nome, 'o que há no baú longe');
        nao(segredos.dossie, 'a entrada do diário que não foi mostrada');
        nao(segredos.dossieTexto, 'o texto da entrada que não foi mostrada');
        nao(segredos.pasta, 'a pasta do diário');
        nao(segredos.blocoSegredo, 'o bloco Segredo do diário');
        nao(segredos.paginaDoMestre, 'a página só do mestre');
        if (quem === 'Bruno') { nao(segredos.carta, 'a entrada do diário mostrada só à Ana'); nao(segredos.cartaTexto, 'o texto da carta da Ana'); }
        if (quem === 'Bruno') { nao(segredos.sussurro, 'o sussurro do mestre para a Ana'); nao(segredos.paraOMestre, 'o sussurro da Ana para o mestre'); nao(segredos.rolagem, 'a rolagem da Ana só para o mestre'); }
        for (const { evento, dado } of gravado.eventos) {
          let valor;
          try { valor = JSON.parse(dado); } catch { continue; }
          objetos(valor, objeto => {
            // O HP de NPC: nem no token, nem no cartão do ataque ou do dano.
            const doNpc = objeto.id === capanga || objeto.token === capanga || objeto.quem === 'Capanga da Ponte';
            if (doNpc && objeto.hp) problemas.push(`${quem} recebeu o HP do capanga (${evento})`);
            if (doNpc && objeto.dano && objeto.dano.hp) problemas.push(`${quem} recebeu o HP do capanga no cartão (${evento})`);
            // O que há no baú trancado e no longe.
            if ([montes.trancado, montes.longe].includes(objeto.id) && ('itens' in objeto || 'eb' in objeto)) problemas.push(`${quem} recebeu o que há em ${objeto.nome} (${evento})`);
            // As condições do escondido e do de trás da parede (o token nem chega; a condição também não).
            if (Array.isArray(objeto.condicoes) && objeto.condicoes.some(condicao => ['envenenado', 'emChamas'].includes(condicao))) problemas.push(`${quem} recebeu a condição de quem não vê (${evento})`);
          });
        }
      }
      // Os grampos funcionam: o que cada um pode ver chegou.
      const conferidos = [deAna.contem(segredos.carta), deBruno.contem('Briefing da missão'), deBruno.contem('"sangrando"'), deAna.contem(segredos.sussurro), deAna.contem(segredos.rolagem), deBruno.contem('bora entrar'), deBruno.contem('Aviso na parede'), deBruno.contem(capanga), deBruno.contem(tokVex), deBruno.contem('#ffaa00'), deBruno.contem(montes.trancado)];
      const religou = deAna.ligacoes >= 2 && deBruno.ligacoes >= 2;
      return [!problemas.length && conferidos.every(Boolean) && religou, `${problemas.length ? problemas.slice(0, 8).join(' | ') : 'nada vazou'} · o que devia chegar chegou ${conferidos} · eventos ${deAna.eventos.length} (Ana) e ${deBruno.eventos.length} (Bruno), religados ${deAna.ligacoes}/${deBruno.ligacoes}`];
    });

    await r.passo('o peso: a memória do servidor com as três pessoas na mesa, no começo e no fim (o servidor de produção tem 1 GB)', async () => {
      const fim = memoria(servidor.pid);
      const texto = `antes de abrir a mesa ${js(inicio.primeiro)} · com os três ${js(inicio.conectados)} · antes da queda ${js(inicio.antesDaQueda)} · no fim (o servidor novo) ${js(fim)} (MB: usada, pico, privada)`;
      console.log(`  (memória do servidor: ${texto})`);
      return [Math.max(inicio.conectados.pico, inicio.antesDaQueda.pico, fim.pico) < 400, texto];
    });

    await r.passo('sem erros de JS nas páginas dos jogadores e na ficha da wiki', async () => {
      const erros = edges.flatMap(pagina => pagina.erros.filter(erro => !/favicon/.test(erro)));
      return [!erros.length && depoisDoCombate !== null, erros.slice(0, 4).join(' | ')];
    });
  } finally {
    for (const gravado of grampos) await gravado.fechar();
    for (const pagina of edges) await pagina.fechar();
    await edge.send('Emulation.clearDeviceMetricsOverride');
    if (servidor) { servidor.kill(); await new Promise(resolve => (servidor.exitCode !== null ? resolve() : servidor.once('exit', resolve))); }
    await esperar(300);
    fs.rmSync(dados, { recursive: true, force: true });
  }
};

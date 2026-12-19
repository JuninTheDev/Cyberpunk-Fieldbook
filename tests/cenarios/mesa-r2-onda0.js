// A onda 0 da rodada 2 do visual da mesa (2026-12-19): os consertos que vêm antes da mesa discreta, no navegador, com o
// mestre e duas jogadoras ao mesmo tempo.
// - As cores das contas: duas jogadoras da campanha nunca ficam com a mesma, e nenhuma fica com o ciano (o token
//   escolhido) nem com o violeta (o sussurro).
// - O que está escolhido é ciano (a ferramenta e a aba); o amarelo fica com a vez e a ação principal.
// - A bolinha de algo novo é osso; amarela só quando é com você agora (o sussurro do mestre, a sua vez).
// - A tela limpa: a âncora à vista, no canto, com as mensagens novas; furam a tela limpa as mensagens do chat, as defesas
//   que o mestre espera e, na sua vez, o Painel Tático.
// Servidor próprio (modo hospedado), pasta de dados só deste cenário; o mestre em localhost, a Ana em 127.0.0.1.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { subir } = require('../lib/servidores');
const { abrirEdge } = require('../lib/edge');

module.exports = async ({ edge, r }) => {
  const SENHA = 'senha-longa-de-teste';
  const porta = 8782;
  const doMestre = `http://localhost:${porta}`;
  const doJogador = `http://127.0.0.1:${porta}`;
  const saida = path.join(__dirname, '..', '.saida');
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-mesa-r2-onda0-'));
  const js = valor => JSON.stringify(valor);
  const json = { 'Content-Type': 'application/json' };
  const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ate = async (pagina, expressao, ms = 8000) => {
    for (const fim = Date.now() + ms; Date.now() < fim; await esperar(150)) { try { if (await pagina.evaluate(expressao)) return true; } catch { /* a página carregando */ } }
    return false;
  };
  const tela = (pagina, width, height, mobile = false) => pagina.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const aoVivo = (pagina, ms = 12000) => ate(pagina, `document.querySelector('#ligacao')?.textContent === 'ao vivo' && !!window.Mesa?.S.conexao`, ms);
  const CIANO = 'rgb(0, 255, 210)';
  const AMARELO = 'rgb(248, 239, 2)';
  const OSSO = 'rgb(216, 210, 184)';
  // A tecla F de verdade, com o foco fora dos campos.
  const teclaF = async pagina => {
    await pagina.evaluate(`document.activeElement && document.activeElement !== document.body && document.activeElement.blur()`);
    await pagina.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'f', code: 'KeyF', text: 'f' });
    await pagina.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'f', code: 'KeyF' });
  };

  let servidor = null;
  let edgeAna = null;
  try {
    servidor = await subir(porta, { HOST: '127.0.0.1', MODO: 'hospedado', GM_KEY: SENHA, DADOS: dados });
    const entrada = await fetch(`${doMestre}/api/mestre/entrar`, { method: 'POST', headers: json, body: js({ senha: SENHA }) });
    const cookie = (entrada.headers.get('set-cookie') || '').split(';')[0];
    const api = async (caminho, method = 'GET', body) => {
      const resposta = await fetch(doMestre + caminho, { method, headers: { ...json, cookie }, ...(body === undefined ? {} : { body: js(body) }) });
      const dado = await resposta.json().catch(() => ({}));
      if (!resposta.ok) throw new Error(`${method} ${caminho}: ${resposta.status} ${dado.erro || ''}`);
      return dado;
    };
    const op = (tipo, mais) => api('/api/mesa/op?campanha=morana', 'POST', { tipo, ...mais });

    // ---------------- A mesa: a Vex (da Ana, REF 9: esquiva de tiro), a Duda (do mestre) e um capanga ----------------
    await api('/api/campanhas/morana', 'PUT', { mesa: 'wiki' });
    const { conta: ana } = await api('/api/contas', 'POST', { nome: 'Ana', campanhas: ['morana'] });
    const { conta: bia } = await api('/api/contas', 'POST', { nome: 'Bia', campanhas: ['morana'] });
    const ficha = (nome, dono, ref) => ({ nome, campanha: 'morana', dono, resultado: {
      stats: { INT: 5, REF: ref, DEX: 6, TECH: 5, COOL: 5, WILL: 6, LUCK: 4, MOVE: 5, BODY: 6, EMP: 5 }, derivados: { hp: 40 },
      pericias: [{ nome: 'Handgun', stat: 'REF', nivel: 6 }, { nome: 'Evasion', stat: 'DEX', nivel: 4 }],
      dinheiro: { saldo: 100 },
      itens: [
        { uid: 'p1', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada', qtd: 1, uso: 'equipado', municao: 'm1' },
        { uid: 'm1', id: 'core_ammo:heavy-pistol-basic', nome: 'Munição de pistola pesada', qtd: 30 }
      ] } });
    const { personagem: vex } = await api('/api/personagens', 'POST', ficha('Vex Moreno', ana.id, 9));
    const { personagem: duda } = await api('/api/personagens', 'POST', ficha('Duda Tanaka', null, 6));
    const g = 100;
    const no = (coluna, linha) => ({ x: coluna * g + g / 2, y: linha * g + g / 2 });
    const { resultado: { cena } } = await op('cena.criar', { nome: 'O beco', largura: 3000, altura: 2000, grade: { tamanho: g, metros: 2 } });
    await op('cena.ativar', { cena });
    const tVex = (await op('token.criar', { cena, personagem: vex.id, ...no(2, 2) })).resultado.token;
    const tDuda = (await op('token.criar', { cena, personagem: duda.id, ...no(6, 2) })).resultado.token;
    const tCapanga = (await op('token.criar', { cena, npc: 'mooks:0', ...no(10, 2) })).resultado.token;

    // A Ana no Edge dela; o mestre no Edge do cenário.
    edgeAna = await abrirEdge({ porta: 9371, saida, prefixo: 'mesa-r2-onda0-' });
    await tela(edgeAna, 1366, 768);
    await edgeAna.send('Page.navigate', { url: `${doJogador}/mesa` });
    await ate(edgeAna, `document.readyState === 'complete'`);
    await edgeAna.evaluate(`fetch('/api/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: ${js(ana.codigo)} }) }).then(resposta => resposta.status)`);
    await edgeAna.send('Page.navigate', { url: `${doJogador}/mesa` });
    const vivaAna = await aoVivo(edgeAna);
    await tela(edge, 1366, 768);
    await edge.send('Page.navigate', { url: `${doMestre}/mestre` });
    await ate(edge, `!!document.getElementById('senha')`);
    await edge.evaluate(`(() => { document.getElementById('senha').value = ${js(SENHA)}; document.getElementById('login').requestSubmit(); })()`);
    await ate(edge, `!!document.querySelector('#side-status')`, 15000);
    await edge.send('Page.navigate', { url: `${doMestre}/mesa?campanha=morana` });
    const vivoMestre = await aoVivo(edge);
    await ate(edgeAna, `Mesa.S.tokens.has(${js(tVex)}) && Mesa.S.tokens.has(${js(tCapanga)})`);

    // ---------------- 1. As cores das contas ----------------
    await r.passo('as cores: a Ana e a Bia ficam com cores diferentes, nenhuma é o ciano nem o violeta, o anel da Vex é a da Ana e o da Duda (sem dona) é o osso', async () => {
      if (!vivaAna || !vivoMestre) return [false, `ao vivo: Ana ${vivaAna}, mestre ${vivoMestre}`];
      // A Bia entra pela API (o cookie dela), a Ana já está na página.
      const login = await fetch(`${doJogador}/api/entrar`, { method: 'POST', headers: json, body: js({ codigo: bia.codigo }) });
      const daBia = (login.headers.get('set-cookie') || '').split(';')[0];
      const corDaBia = (await (await fetch(`${doJogador}/api/mesa/estado`, { headers: { cookie: daBia } })).json()).eu.cor;
      const corDaAna = await edgeAna.evaluate('Mesa.S.eu.cor');
      const anel = await edge.evaluate(`Mesa.S.tokens.get(${js(tVex)}).cor`);
      // A Duda não tem dona: o mestre a move, e o anel é o osso dele.
      const daDuda = await edge.evaluate(`Mesa.S.tokens.get(${js(tDuda)}).cor`);
      const proibidas = ['#00ffd2', '#8f7bff', '#d8d2b8', '#f8ef02', '#ff3158'];
      const ok = corDaAna && corDaBia && corDaAna !== corDaBia && !proibidas.includes(corDaAna) && !proibidas.includes(corDaBia) && anel === corDaAna && daDuda === '#d8d2b8';
      return [ok, `Ana ${corDaAna} · Bia ${corDaBia} · anel da Vex ${anel} · da Duda ${daDuda}`];
    });

    // ---------------- 2. O que está escolhido é ciano ----------------
    await r.passo('a ferramenta e a aba escolhidas são ciano, não amarelo', async () => {
      const cores = await edge.evaluate(`(() => {
        const ferramenta = document.querySelector('.ferramentas button.ativa');
        const aba = document.querySelector('.abas button.ativa');
        return { ferramenta: ferramenta ? getComputedStyle(ferramenta).borderTopColor : 'sem ferramenta', aba: aba ? getComputedStyle(aba).color : 'sem aba' };
      })()`);
      await edge.shot('escolhido-ciano');
      return [cores.ferramenta === CIANO && cores.aba === CIANO, JSON.stringify(cores)];
    });

    // ---------------- 3. A bolinha ----------------
    await r.passo('a bolinha do chat é osso para a mensagem de todos e amarela para o sussurro do mestre', async () => {
      // A Ana olhando as fichas (o chat fora de vista, com a barra aberta).
      await edgeAna.evaluate(`(() => { Mesa.barraAberta(true); document.querySelector('.abas [data-aba="fichas"]').click(); return true; })()`);
      await ate(edgeAna, `document.querySelector('.abas [data-aba="fichas"]').classList.contains('ativa')`);
      await op('chat', { texto: 'Boa noite, Night City.' });
      const apareceu = await ate(edgeAna, `!document.querySelector('#chat-selo').hidden`);
      const comum = await edgeAna.evaluate(`({ fundo: getComputedStyle(document.querySelector('#chat-selo')).backgroundColor, agora: document.querySelector('#chat-selo').classList.contains('agora') })`);
      await op('chat', { texto: 'Só você ouviu o tiro.', para: ana.id });
      const amarela = await ate(edgeAna, `document.querySelector('#chat-selo').classList.contains('agora')`);
      const sussurro = await edgeAna.evaluate(`getComputedStyle(document.querySelector('#chat-selo')).backgroundColor`);
      await edgeAna.shot('bolinha');
      // Abrir o chat apaga a bolinha e tira o amarelo.
      await edgeAna.evaluate(`(() => { document.querySelector('.abas [data-aba="rolagens"]').click(); return true; })()`);
      const limpou = await ate(edgeAna, `document.querySelector('#chat-selo').hidden && !document.querySelector('#chat-selo').classList.contains('agora')`);
      return [apareceu && comum.fundo === OSSO && !comum.agora && amarela && sussurro === AMARELO && limpou,
        `apareceu ${apareceu} · ${JSON.stringify(comum)} · sussurro ${amarela} ${sussurro} · limpou ${limpou}`];
    });

    // ---------------- 4. A tela limpa ----------------
    await r.passo('a tela limpa: a âncora fica à vista no canto, conta as mensagens novas e o chat do canto fura', async () => {
      await teclaF(edgeAna);
      const limpa = await ate(edgeAna, `document.body.classList.contains('tela-limpa')`);
      const ancora = await edgeAna.evaluate(`(() => {
        const botao = document.querySelector('.tela-limpa-voltar');
        const caixa = botao.getBoundingClientRect();
        const palco = botao.parentElement.getBoundingClientRect();
        const estilo = getComputedStyle(botao);
        return { x: Math.round(caixa.left - palco.left), y: Math.round(caixa.top - palco.top), w: Math.round(caixa.width), opacidade: estilo.opacity, rotulo: botao.getAttribute('aria-label') };
      })()`);
      await op('chat', { texto: 'Eles estão chegando.' });
      await op('chat', { texto: 'Dois carros pretos.' });
      const contou = await ate(edgeAna, `document.querySelector('.tela-limpa-voltar .cont').textContent === '2' && !document.querySelector('.tela-limpa-voltar .cont').hidden`);
      const chat = await edgeAna.evaluate(`(() => {
        const flutua = document.querySelector('#chat-flutuante');
        const caixa = flutua.querySelector('.chat-caixa');
        return { flutua: !flutua.hidden && getComputedStyle(flutua).display !== 'none', mensagens: flutua.textContent.includes('Dois carros pretos'), caixa: caixa ? getComputedStyle(caixa).display : 'sem caixa' };
      })()`);
      await edgeAna.shot('tela-limpa');
      // Voltar pela âncora: as barras voltam e o contador zera.
      await edgeAna.evaluate(`(() => { document.querySelector('.tela-limpa-voltar').click(); return true; })()`);
      const voltou = await ate(edgeAna, `!document.body.classList.contains('tela-limpa') && document.querySelector('.tela-limpa-voltar .cont').hidden`);
      const ok = limpa && ancora.x === 12 && ancora.y === 12 && ancora.w === 36 && ancora.opacidade === '1' && /Mostrar tudo/.test(ancora.rotulo || '')
        && contou && chat.flutua && chat.mensagens && chat.caixa === 'none' && voltou;
      return [ok, `limpa ${limpa} · ${JSON.stringify(ancora)} · contou ${contou} · ${JSON.stringify(chat)} · voltou ${voltou}`];
    });

    await r.passo('na tela limpa, na vez da Vex, o Painel Tático da Ana aparece e a bolinha do combate é amarela; fora da vez, some', async () => {
      await edgeAna.evaluate(`(() => { document.querySelector('.abas [data-aba="fichas"]').click(); return true; })()`);
      await op('tokens.combate', { tokens: [tVex, tCapanga] });
      await ate(edge, 'Mesa.S.combate && Mesa.S.combate.vez');
      // A vez chega à Vex (a ordem é da iniciativa).
      for (let i = 0; i < 3 && (await edge.evaluate('Mesa.S.combate.vez')) !== tVex; i += 1) {
        const antes = await edge.evaluate('Mesa.S.combate.vez');
        await op('combate.proximo');
        await ate(edge, `Mesa.S.combate.vez !== ${js(antes)}`);
      }
      const naVez = await ate(edgeAna, `Mesa.S.combate && Mesa.S.combate.vez === ${js(tVex)}`);
      const selo = await edgeAna.evaluate(`({ visivel: !document.querySelector('#combate-selo').hidden, fundo: getComputedStyle(document.querySelector('#combate-selo')).backgroundColor })`);
      await teclaF(edgeAna);
      await ate(edgeAna, `document.body.classList.contains('tela-limpa')`);
      const painel = await ate(edgeAna, `(() => { const el = document.querySelector('#painel-tatico'); return el && !el.classList.contains('pt-vazio') && getComputedStyle(el).display !== 'none'; })()`);
      await edgeAna.shot('tela-limpa-vez');
      await op('combate.proximo');
      await ate(edgeAna, `Mesa.S.combate.vez !== ${js(tVex)}`);
      const sumiu = await ate(edgeAna, `getComputedStyle(document.querySelector('#painel-tatico')).display === 'none'`);
      await teclaF(edgeAna);
      await op('combate.encerrar');
      return [naVez && selo.visivel && selo.fundo === AMARELO && painel && sumiu, `na vez ${naVez} · selo ${JSON.stringify(selo)} · painel ${painel} · sumiu ${sumiu}`];
    });

    await r.passo('na tela limpa do mestre, a defesa que a jogadora decide aparece no mapa', async () => {
      await teclaF(edge);
      await ate(edge, `document.body.classList.contains('tela-limpa')`);
      const arma = await edge.evaluate(`Mesa.S.tokens.get(${js(tDuda)}).armas.find(item => /Pistola/.test(item.nome)).id`);
      const tiro = await edge.evaluate(`Mesa.op('ataque', { atacante: ${js(tDuda)}, arma: ${js(arma)}, modo: 'tiro', alvo: ${js(tVex)} }).then(() => 'ok', erro => String(erro && erro.message || erro))`);
      const apareceu = await ate(edge, `(() => { const caixa = document.querySelector('#defesas-mestre'); if (!caixa || caixa.hidden) return false; const r = caixa.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < 120; })()`);
      const onde = await edge.evaluate(`(() => { const caixa = document.querySelector('#defesas-mestre'); const r = caixa.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), texto: caixa.textContent.replace(/\\s+/g, ' ').trim().slice(0, 80) }; })()`);
      await edge.shot('tela-limpa-defesa');
      // A Ana responde; a caixa some, e ao sair da tela limpa ela volta para o chat.
      await ate(edgeAna, `!document.querySelector('#defesa').hidden`);
      await edgeAna.evaluate(`(() => { const botao = document.querySelector('#defesa [data-defesa]'); if (botao) botao.click(); return true; })()`);
      const sumiu = await ate(edge, `document.querySelector('#defesas-mestre').hidden`);
      await teclaF(edge);
      const devolta = await ate(edge, `!document.body.classList.contains('tela-limpa') && !!document.querySelector('.aba[data-aba="rolagens"] #defesas-mestre')`);
      return [tiro === 'ok' && apareceu && /Vex/.test(onde.texto) && sumiu && devolta, `tiro ${tiro} · apareceu ${apareceu} ${JSON.stringify(onde)} · sumiu ${sumiu} · de volta ${devolta}`];
    });
  } finally {
    if (edgeAna) await edgeAna.fechar();
    await edge.send('Emulation.clearDeviceMetricsOverride');
    if (servidor) { servidor.kill(); await new Promise(resolve => (servidor.exitCode !== null ? resolve() : servidor.once('exit', resolve))); }
    await esperar(300);
    fs.rmSync(dados, { recursive: true, force: true });
  }
};

// A onda 3 da rodada 2 do visual da mesa (2026-12-19): a reorganização da tela, no navegador, com o mestre e uma jogadora.
// - A barra do combate na linha da pastilha: a rodada, os retratos na ordem com a vez marcada, as defesas que o mestre
//   espera e o Anterior/Próximo; sem lugar, vira o chip "R2 ▾", que abre a ordem.
// - O painel numa linha de 56 px (o retrato, o HP, a Sorte, a arma, Atacar e Rolar); o ▴ abre o inteiro, o ▾ volta.
// - Construir ▸: a coluna do mestre com 6 botões, as 7 de montar num 2º nível; o zoom embaixo, à esquerda da barra.
// - O chat fixo no canto (o registro com rolagem, que não some) e a defesa como cartão, sem escurecer o mapa.
// - No celular, sem a coluna: o dock com o personagem, o Chat, o Rolar e o ⋯.
// Servidor próprio (modo hospedado), pasta de dados só deste cenário; o mestre em localhost, a Ana em 127.0.0.1.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { subir } = require('../lib/servidores');
const { abrirEdge } = require('../lib/edge');

module.exports = async ({ edge, r }) => {
  const SENHA = 'senha-longa-de-teste';
  const porta = 8785;
  const doMestre = `http://localhost:${porta}`;
  const doJogador = `http://127.0.0.1:${porta}`;
  const saida = path.join(__dirname, '..', '.saida');
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-mesa-r2-onda3-'));
  const js = valor => JSON.stringify(valor);
  const json = { 'Content-Type': 'application/json' };
  const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ate = async (pagina, expressao, ms = 8000) => {
    for (const fim = Date.now() + ms; Date.now() < fim; await esperar(150)) { try { if (await pagina.evaluate(expressao)) return true; } catch { /* a página carregando */ } }
    return false;
  };
  const tela = (pagina, width, height, mobile = false) => pagina.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const aoVivo = (pagina, ms = 12000) => ate(pagina, `document.querySelector('#ligacao')?.textContent === 'ao vivo' && !!window.Mesa?.S.conexao`, ms);
  const caixaDe = (pagina, seletor) => pagina.evaluate(`(() => { const el = document.querySelector(${js(seletor)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), visivel: r.width > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' }; })()`);
  const clicar = (pagina, seletor) => pagina.evaluate(`(() => { const el = document.querySelector(${js(seletor)}); if (el) el.click(); return !!el; })()`);
  const teclar = async (pagina, key, code, modificadores = 0) => {
    await pagina.evaluate(`document.activeElement && document.activeElement !== document.body && document.activeElement.blur()`);
    await pagina.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers: modificadores, ...(key.length === 1 ? { text: key } : {}) });
    await pagina.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers: modificadores });
  };

  let servidor = null;
  let edgeAna = null;
  let canalDaBia = null;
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

    // ---------------- A mesa: a Vex (da Ana, com uma pistola), a Duda (do mestre) e dois capangas ----------------
    await api('/api/campanhas/morana', 'PUT', { mesa: 'wiki' });
    const { conta: ana } = await api('/api/contas', 'POST', { nome: 'Ana', campanhas: ['morana'] });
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
    const tCapanga2 = (await op('token.criar', { cena, npc: 'mooks:0', ...no(12, 3) })).resultado.token;

    edgeAna = await abrirEdge({ porta: 9374, saida, prefixo: 'mesa-r2-onda3-' });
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
    await ate(edgeAna, `Mesa.S.tokens.has(${js(tVex)}) && Mesa.S.tokens.has(${js(tCapanga2)})`);

    // ---------------- 0. Quantos botões à vista ----------------
    // A meta do juiz da equipe (1366, explorando): o mestre com até 20 controles à vista no mapa, a jogadora com até 15.
    // A jogadora chega a 15 sem perder nada: a caixa do chat no canto mostra só a mensagem (os botões aparecem quando ela
    // escreve), as abas Combate, Token e Áudio aparecem quando há o que mostrar, o ⟩ e o Ping saem (o ícone da aba aberta
    // recolhe; segurar o clique faz o ping) e o ▾ do painel sai (Shift+H e o ≡ › Tela). Não conta o conteúdo da barra
    // aberta (o chat do mestre).
    const controles = pagina => pagina.evaluate(`(() => {
      const fora = '#painel-conteudo, #menu, .sobreposto, .nota-janela, #dock-mais';
      return [...document.querySelectorAll('button, a[href], select, input:not([type="hidden"])')].filter(el => {
        if (el.closest(fora)) return false;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return false;
        const estilo = getComputedStyle(el);
        return estilo.visibility !== 'hidden' && estilo.display !== 'none' && Number(estilo.opacity) > 0;
      }).map(el => el.dataset.ferramenta || el.dataset.acao || el.dataset.aba || el.dataset.pt || el.dataset.dock || el.id || el.className || el.tagName);
    })()`);
    await r.passo('fora do combate, em 1366, o mestre tem até 20 controles à vista no mapa e a jogadora até 15', async () => {
      if (!vivaAna || !vivoMestre) return [false, `ao vivo: Ana ${vivaAna}, mestre ${vivoMestre}`];
      await ate(edgeAna, `!!document.querySelector('#painel-tatico .pt-uma-linha')`);
      const doMestre = await controles(edge);
      const daAna = await controles(edgeAna);
      await edgeAna.shot('jogadora-explorando');
      return [doMestre.length <= 20 && daAna.length <= 15, `Ana ${daAna.length} (${daAna.join(', ')}) · mestre ${doMestre.length} (${doMestre.join(', ')})`];
    });

    await r.passo('com 15 controles, a jogadora acha o que saiu da vista: os botões do chat quando escreve, o Token com um token escolhido, o som pelo ≡, o ping segurando o clique; o painel fica acima de quem está na mesa', async () => {
      if (!vivaAna || !vivoMestre) return [false, `ao vivo: Ana ${vivaAna}, mestre ${vivoMestre}`];
      const visivel = seletor => edgeAna.evaluate(`(() => { const el = document.querySelector(${js(seletor)}); if (!el) return false; const r = el.getBoundingClientRect(); const e = getComputedStyle(el); return r.width > 1 && r.height > 1 && e.display !== 'none' && e.visibility !== 'hidden'; })()`);
      // O chat: só a mensagem; escrevendo, o Rolar, o Para quem, o Enviar e o Fixar; o Enter manda; sem o foco, somem.
      const antes = { linha: await visivel('#chat-flutuante .chat-linha button[type="submit"]'), fixar: await visivel('#chat-fixar'), texto: await visivel('#chat-texto') };
      await edgeAna.evaluate(`document.querySelector('#chat-texto').focus(), true`);
      const escrevendo = await ate(edgeAna, `(() => { const el = document.querySelector('#chat-flutuante .chat-linha button[type="submit"]'); const r = el.getBoundingClientRect(); return r.height > 1 && getComputedStyle(el).visibility === 'visible' && getComputedStyle(document.querySelector('#chat-para')).visibility === 'visible' && getComputedStyle(document.querySelector('#chat-fixar')).visibility === 'visible'; })()`);
      await edgeAna.shot('jogadora-escrevendo');
      await edgeAna.send('Input.insertText', { text: 'Tem alguém no beco?' });
      await edgeAna.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await edgeAna.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      const chegou = await ate(edge, `[...document.querySelectorAll('#registro li')].some(li => li.textContent.includes('Tem alguém no beco?'))`);
      await edgeAna.evaluate(`document.activeElement.blur(), true`);
      const sumiu = await ate(edgeAna, `getComputedStyle(document.querySelector('#chat-flutuante .chat-linha')).visibility === 'hidden'`);
      // As abas: o Token aparece com um token escolhido; o Áudio sai pelo ≡; o ⟩ e o Combate (sem combate) não aparecem.
      const abas = async () => ({ token: await visivel('.abas [data-aba="token"]'), audio: await visivel('.abas [data-aba="audio"]'), combate: await visivel('.abas [data-aba="combate"]'), recolher: await visivel('#barra-recolher') });
      const semNada = await abas();
      await edgeAna.evaluate(`Mesa.selecionar(${js(tDuda)}), true`);
      const comToken = await ate(edgeAna, `getComputedStyle(document.querySelector('.abas [data-aba="token"]')).display !== 'none'`);
      await edgeAna.evaluate(`Mesa.selecionar(null), true`);
      const semToken = await ate(edgeAna, `getComputedStyle(document.querySelector('.abas [data-aba="token"]')).display === 'none'`);
      await clicar(edgeAna, '#menu-abrir');
      await clicar(edgeAna, '#menu-som');
      const som = await ate(edgeAna, `document.querySelector('.abas [data-aba="audio"]').classList.contains('ativa') && !document.body.classList.contains('barra-recolhida') && document.querySelector('#menu').hidden && !!document.querySelector('#audio-painel .bloco')`);
      await edgeAna.shot('jogadora-som');
      await clicar(edgeAna, '.abas [data-aba="audio"]');
      const fechouSom = await ate(edgeAna, `document.body.classList.contains('barra-recolhida') && getComputedStyle(document.querySelector('.abas [data-aba="audio"]')).display === 'none'`);
      await clicar(edgeAna, '.abas [data-aba="rolagens"]');
      await clicar(edgeAna, '.abas [data-aba="rolagens"]');
      await ate(edgeAna, `document.body.classList.contains('barra-recolhida')`);
      // O ping: sem o botão; segurar o clique no vazio faz o ping.
      const botaoPing = await visivel('#ferramentas [data-ferramenta="ping"]');
      const pings = await edgeAna.evaluate('Mesa.S.pings.length');
      const ponto = await edgeAna.evaluate(`(() => { const r = document.querySelector('#tela').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
      await edgeAna.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ponto.x, y: ponto.y });
      await edgeAna.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'left', buttons: 1, clickCount: 1 });
      await esperar(800);
      await edgeAna.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'left', buttons: 0, clickCount: 1 });
      const pingou = await ate(edgeAna, `Mesa.S.pings.length > ${pings}`, 3000);
      // O painel na base: sem o ▾ (Shift+H e o ≡ › Tela recolhem) e acima de quem está na mesa.
      const painel = await edgeAna.evaluate(`(() => { const p = document.querySelector('#painel-tatico .pt-uma-linha').getBoundingClientRect(); const rodape = document.querySelector('#rodape').getBoundingClientRect(); return { seta: !!document.querySelector('#painel-tatico .pt-uma-linha [data-pt="recolher"]'), cobre: p.left < rodape.right && p.bottom > rodape.top, presenca: Mesa.S.presenca.length }; })()`);
      const ok = !antes.linha && !antes.fixar && antes.texto && escrevendo && chegou && sumiu
        && !semNada.token && !semNada.audio && !semNada.combate && !semNada.recolher && comToken && semToken && som && fechouSom
        && !botaoPing && pingou && !painel.seta && !painel.cobre && painel.presenca === 2;
      return [ok, `chat ${JSON.stringify(antes)} escrevendo ${escrevendo} chegou ${chegou} sumiu ${sumiu} · abas ${JSON.stringify(semNada)} token ${comToken}/${semToken} som ${som}/${fechouSom} · ping ${botaoPing}/${pingou} · painel ${JSON.stringify(painel)}`];
    });

    await r.passo('quem entra na mesa alarga o rodapé, e o painel na base sobe acima dele (em 1600, ele começa embaixo)', async () => {
      await tela(edgeAna, 1600, 768);
      const ler = () => edgeAna.evaluate(`(() => { const p = document.querySelector('#painel-tatico .pt-uma-linha').getBoundingClientRect(); const rodape = document.querySelector('#rodape').getBoundingClientRect(); return { cobre: p.left < rodape.right && p.bottom > rodape.top, embaixo: p.bottom > rodape.top, junta: document.querySelector('#rodape').classList.contains('presenca-junta'), presenca: Mesa.S.presenca.length }; })()`);
      await esperar(300);
      const antes = await ler();
      // A Bia entra pelo canal de eventos, sem página.
      const { conta: bia } = await api('/api/contas', 'POST', { nome: 'Beatriz Montenegro', campanhas: ['morana'] });
      const login = await fetch(`${doJogador}/api/entrar`, { method: 'POST', headers: json, body: js({ codigo: bia.codigo }) });
      const daBia = (login.headers.get('set-cookie') || '').split(';')[0];
      canalDaBia = new AbortController();
      fetch(`${doJogador}/api/mesa/eventos?campanha=morana`, { headers: { cookie: daBia }, signal: canalDaBia.signal }).then(resposta => resposta.body.getReader().read()).catch(() => {});
      const tres = await ate(edgeAna, 'Mesa.S.presenca.length === 3');
      await esperar(300);
      const depois = await ler();
      await edgeAna.shot('jogadora-presenca-1600');
      canalDaBia.abort();
      await ate(edgeAna, 'Mesa.S.presenca.length === 2');
      await tela(edgeAna, 1366, 768);
      const ok = antes.embaixo && !antes.cobre && tres && !depois.junta && !depois.cobre;
      return [ok, `antes ${JSON.stringify(antes)} · três ${tres} · depois ${JSON.stringify(depois)}`];
    });

    // ---------------- 1. A barra do combate ----------------
    await r.passo('a barra do combate fica na linha da pastilha, com a rodada, os 4 retratos na ordem e a vez marcada; o ◀ do mestre volta a vez', async () => {
      if (!vivaAna || !vivoMestre) return [false, `ao vivo: Ana ${vivaAna}, mestre ${vivoMestre}`];
      await op('tokens.combate', { tokens: [tVex, tDuda, tCapanga, tCapanga2] });
      await ate(edge, `!document.querySelector('#vez').hidden && document.querySelectorAll('#vez .vez-pessoa').length === 4`);
      const leitura = await edge.evaluate(`(() => {
        const faixa = document.querySelector('#vez');
        const pastilha = document.querySelector('#pastilha').getBoundingClientRect();
        const caixa = faixa.getBoundingClientRect();
        const atual = faixa.querySelector('.vez-pessoa.atual');
        const ordem = [...faixa.querySelectorAll('.vez-pessoa')].map(item => item.title.split(' · ')[0]);
        return { linha: Math.abs(caixa.top - pastilha.top), alto: Math.round(caixa.height), rodada: faixa.querySelector('.vez-rodada')?.textContent, ordem, atual: atual ? atual.title.split(' · ')[0] : null, vez: Mesa.S.combate.ordem.find(item => item.token === Mesa.S.combate.vez)?.nome, anterior: !!faixa.querySelector('[data-vez="anterior"]'), proximo: faixa.querySelector('[data-vez="passar"]')?.textContent, junta: faixa.classList.contains('junta') };
      })()`);
      await edge.shot('barra-do-combate');
      const antes = await edge.evaluate('Mesa.S.combate.vez');
      await op('combate.proximo');
      await ate(edge, `Mesa.S.combate.vez !== ${js(antes)}`);
      await clicar(edge, '#vez [data-vez="anterior"]');
      const voltou = await ate(edge, `Mesa.S.combate.vez === ${js(antes)}`);
      const daAna = await edgeAna.evaluate(`({ retratos: document.querySelectorAll('#vez .vez-pessoa').length, anterior: !!document.querySelector('#vez [data-vez="anterior"]') })`);
      const ok = leitura.linha <= 4 && leitura.alto >= 38 && leitura.alto <= 44 && leitura.rodada === 'R1' && leitura.ordem.length === 4 && leitura.atual === leitura.vez && leitura.anterior && /Próximo/.test(leitura.proximo || '') && !leitura.junta
        && voltou && daAna.retratos === 4 && !daAna.anterior;
      return [ok, `${JSON.stringify(leitura)} · voltou ${voltou} · Ana ${JSON.stringify(daAna)}`];
    });

    await r.passo('sem lugar, a barra do combate vira o chip "R1 ▾" (sem os retratos), e o clique nele abre a ordem embaixo', async () => {
      await tela(edge, 900, 700);
      const juntou = await ate(edge, `document.querySelector('#vez').classList.contains('junta')`);
      const fechada = await edge.evaluate(`(() => { const ordem = document.querySelector('#vez .vez-ordem'); return { ordem: getComputedStyle(ordem).display, alto: Math.round(document.querySelector('#vez').getBoundingClientRect().height), texto: document.querySelector('#vez .vez-texto').textContent }; })()`);
      await edge.shot('barra-do-combate-chip');
      await clicar(edge, '#vez [data-vez="lista"]');
      const aberta = await ate(edge, `getComputedStyle(document.querySelector('#vez .vez-ordem')).display === 'flex' && document.querySelector('#vez [data-vez="lista"]').getAttribute('aria-expanded') === 'true'`);
      await edge.shot('barra-do-combate-lista');
      await clicar(edge, '#vez [data-vez="lista"]');
      await tela(edge, 1366, 768);
      const separou = await ate(edge, `!document.querySelector('#vez').classList.contains('junta')`);
      const ok = juntou && fechada.ordem === 'none' && fechada.alto <= 44 && /Vez de|Sua vez/.test(fechada.texto) && aberta && separou;
      return [ok, `juntou ${juntou} · ${JSON.stringify(fechada)} · abriu ${aberta} · separou ${separou}`];
    });

    await r.passo('no combate, a aba Combate da jogadora aparece (fora dele, ela não tem o que mostrar)', async () => {
      const aparece = await ate(edgeAna, `!!Mesa.S.combate && getComputedStyle(document.querySelector('.abas [data-aba="combate"]')).display !== 'none'`);
      return [aparece, `aparece ${aparece}`];
    });

    // ---------------- 2. O painel numa linha ----------------
    await r.passo('o painel da jogadora abre numa linha de 56 px com o HP, a Sorte, a arma, Atacar e Rolar; o ▴ abre o inteiro e o ▾ volta', async () => {
      await ate(edgeAna, `!!document.querySelector('#painel-tatico .pt-uma-linha')`);
      const linha = await edgeAna.evaluate(`(() => {
        const el = document.querySelector('#painel-tatico .pt-uma-linha');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const tem = seletor => !!el.querySelector(seletor);
        return { alto: Math.round(r.height), largo: Math.round(r.width), nome: el.querySelector('.pt-ul-nome')?.textContent, hp: el.querySelector('.pt-ul-hp b')?.textContent, sorte: el.querySelectorAll('.pt-ul-sorte i').length, arma: el.querySelector('.pt-ul-arma')?.textContent.trim(), atacar: tem('[data-pt="atacar"]'), rolar: tem('[data-pt="rolar"]'), fundo: getComputedStyle(el).backgroundColor };
      })()`);
      await edgeAna.shot('painel-linha');
      await clicar(edgeAna, '#painel-tatico [data-pt="expandir"]');
      const inteiro = await ate(edgeAna, `!!document.querySelector('#painel-tatico .pt-grade-stats') && localStorage.getItem('mesa:painel:linha') === '0'`);
      await clicar(edgeAna, '#painel-tatico [data-pt="linha"]');
      const deVolta = await ate(edgeAna, `!!document.querySelector('#painel-tatico .pt-uma-linha') && localStorage.getItem('mesa:painel:linha') === '1'`);
      await teclar(edgeAna, 'H', 'KeyH', 8);
      const recolheu = await ate(edgeAna, `!!document.querySelector('#painel-tatico .pt-mini')`);
      await teclar(edgeAna, 'H', 'KeyH', 8);
      const abriu = await ate(edgeAna, `!!document.querySelector('#painel-tatico .pt-uma-linha')`);
      const ok = linha && linha.alto >= 54 && linha.alto <= 60 && linha.largo <= 860 && /Vex/.test(linha.nome || '') && /\d+\/\d+/.test(linha.hp || '') && linha.sorte > 0 && /Pistola/.test(linha.arma || '')
        && linha.atacar && linha.rolar && linha.fundo === 'rgba(11, 13, 15, 0.82)' && inteiro && deVolta && recolheu && abriu;
      return [ok, `${JSON.stringify(linha)} · inteiro ${inteiro} · de volta ${deVolta} · Shift+H ${recolheu}/${abriu}`];
    });
    // ---------------- 3. Construir ▸ e o zoom ----------------
    await r.passo('a coluna do mestre tem 6 botões; o Construir ▸ abre as 7 de montar ao lado, a tecla W já abre nele, e fechar volta ao Mover', async () => {
      const coluna = await edge.evaluate(`[...document.querySelectorAll('#ferramentas > button')].filter(el => el.getBoundingClientRect().width > 0).map(el => el.dataset.ferramenta || el.dataset.acao)`);
      await clicar(edge, '[data-acao="construir"]');
      const aberto = await edge.evaluate(`(() => { const caixa = document.querySelector('#construir'); const r = caixa.getBoundingClientRect(); const coluna = document.querySelector('#ferramentas').getBoundingClientRect(); return { visivel: !caixa.hidden && r.width > 0, botoes: caixa.querySelectorAll('button').length, aoLado: r.left >= coluna.right, expandido: document.querySelector('[data-acao="construir"]').getAttribute('aria-expanded') }; })()`);
      await edge.shot('construir');
      await clicar(edge, '[data-acao="construir"]');
      const fechou = await edge.evaluate(`document.querySelector('#construir').hidden`);
      await teclar(edge, 'w', 'KeyW');
      const pelaTecla = await ate(edge, `Mesa.S.ferramenta === 'paredes' && !document.querySelector('#construir').hidden`);
      await clicar(edge, '[data-acao="construir"]');
      const voltou = await ate(edge, `Mesa.S.ferramenta === 'mover' && document.querySelector('#construir').hidden`);
      const ok = coluna.join(',') === 'mover,regua,areas,ping,nevoa,construir' && aberto.visivel && aberto.botoes === 7 && aberto.aoLado && aberto.expandido === 'true' && fechou && pelaTecla && voltou;
      return [ok, `coluna ${coluna.join(',')} · ${JSON.stringify(aberto)} · fechou ${fechou} · W ${pelaTecla} · voltou ${voltou}`];
    });

    await r.passo('o zoom fica embaixo, à esquerda da barra: + aproxima, − afasta e ⛶ volta à cena inteira', async () => {
      const zoom = await caixaDe(edge, '#zoom');
      const barra = await caixaDe(edge, '#painel-conteudo');
      const antes = await edge.evaluate('Mesa.S.vista.escala');
      await clicar(edge, '[data-acao="aproximar"]');
      const perto = await edge.evaluate('Mesa.S.vista.escala');
      await clicar(edge, '[data-acao="afastar"]');
      await clicar(edge, '[data-acao="afastar"]');
      const longe = await edge.evaluate('Mesa.S.vista.escala');
      await clicar(edge, '[data-acao="centralizar"]');
      const inteira = await ate(edge, 'Mesa.S.enquadrada === true', 3000);
      const ok = zoom && zoom.visivel && zoom.x + zoom.w <= barra.x && zoom.y + zoom.h >= 768 - 60 && Math.abs(perto / antes - 1.25) < 0.01 && Math.abs(longe / antes - 0.8) < 0.01 && inteira;
      return [ok, `zoom ${JSON.stringify(zoom)} · barra x ${barra && barra.x} · escala ${antes} → ${perto} → ${longe} · inteira ${inteira}`];
    });

    // ---------------- 4. O chat fixo no canto ----------------
    await r.passo('com a barra recolhida, o mestre fixa o chat: o canto mostra o registro com rolagem, a mensagem nova não some, e fica lembrado', async () => {
      await edge.evaluate('Mesa.barraAberta(false)');
      await ate(edge, `!document.querySelector('#chat-flutuante').hidden`);
      await clicar(edge, '#chat-fixar');
      const fixou = await ate(edge, `document.body.classList.contains('chat-fixo') && document.querySelectorAll('#chat-novas li').length >= 1`);
      await op('chat', { texto: 'Alguém viu a van preta?' });
      await ate(edge, `/van preta/.test(document.querySelector('#chat-novas').textContent)`);
      const canto = await edge.evaluate(`(() => { const lista = document.querySelector('#chat-novas'); const estilo = getComputedStyle(lista); const nova = [...lista.children].find(li => /van preta/.test(li.textContent)); return { altura: estilo.maxHeight, rola: estilo.overflowY, some: nova ? nova.dataset.ate : 'sem', botao: document.querySelector('#chat-fixar').textContent }; })()`);
      await edge.shot('chat-fixo');
      await edge.send('Page.reload', {});
      await aoVivo(edge);
      const lembrou = await ate(edge, `document.body.classList.contains('chat-fixo') && document.body.classList.contains('barra-recolhida') && /van preta/.test(document.querySelector('#chat-novas').textContent)`);
      await clicar(edge, '#chat-fixar');
      const soltou = await ate(edge, `!document.body.classList.contains('chat-fixo') && document.querySelectorAll('#chat-novas li').length === 0`);
      await edge.evaluate('Mesa.barraAberta(true)');
      const ok = fixou && canto.altura === '240px' && canto.rola === 'auto' && canto.some === '' && /Soltar/.test(canto.botao) && lembrou && soltou;
      return [ok, `fixou ${fixou} · ${JSON.stringify(canto)} · lembrou ${lembrou} · soltou ${soltou}`];
    });

    // ---------------- 5. A defesa como cartão ----------------
    await r.passo('a defesa da jogadora é um cartão embaixo, acima do painel, sem escurecer o mapa; o mestre vê "1 defesa" na barra do combate', async () => {
      const arma = await edge.evaluate(`Mesa.S.tokens.get(${js(tDuda)}).armas.find(item => /Pistola/.test(item.nome)).id`);
      const tiro = await edge.evaluate(`Mesa.op('ataque', { atacante: ${js(tDuda)}, arma: ${js(arma)}, modo: 'tiro', alvo: ${js(tVex)} }).then(() => 'ok', erro => String(erro && erro.message || erro))`);
      const apareceu = await ate(edgeAna, `!document.querySelector('#defesa').hidden`);
      const cartao = await edgeAna.evaluate(`(() => {
        const fundo = document.querySelector('#defesa');
        const caixa = document.querySelector('#defesa-caixa').getBoundingClientRect();
        const painel = document.querySelector('#painel-tatico .pt-uma-linha, #painel-tatico .pt-mini, #painel-tatico .pt-barra');
        const topoDoPainel = painel ? painel.getBoundingClientRect().top : innerHeight;
        return { fundo: getComputedStyle(fundo).backgroundColor, baixo: Math.round(caixa.bottom), topoDoPainel: Math.round(topoDoPainel), alto: Math.round(caixa.height), largo: Math.round(caixa.width), embaixo: caixa.top > innerHeight / 3, contorno: getComputedStyle(document.querySelector('#defesa-caixa')).boxShadow.includes('rgb(248, 239, 2)') };
      })()`);
      await edgeAna.shot('defesa-cartao');
      const naBarra = await ate(edge, `/1 defesa/.test(document.querySelector('#vez [data-vez="defesas"]')?.textContent || '')`);
      await edge.shot('defesa-na-barra');
      await clicar(edgeAna, '#defesa [data-defesa]');
      const respondeu = await ate(edgeAna, `document.querySelector('#defesa').hidden`);
      const limpou = await ate(edge, `!document.querySelector('#vez [data-vez="defesas"]')`);
      const ok = tiro === 'ok' && apareceu && cartao.fundo === 'rgba(0, 0, 0, 0)' && cartao.baixo <= cartao.topoDoPainel && cartao.embaixo && cartao.largo <= 560 && cartao.contorno && naBarra && respondeu && limpou;
      return [ok, `tiro ${tiro} · apareceu ${apareceu} · ${JSON.stringify(cartao)} · na barra ${naBarra} · respondeu ${respondeu} · limpou ${limpou}`];
    });

    // ---------------- 6. O celular ----------------
    await r.passo('no celular, a jogadora fica sem a coluna; o dock embaixo tem a Vex com o HP, o Chat, o Rolar e o ⋯ com a régua', async () => {
      await tela(edgeAna, 400, 860, true);
      await esperar(500);
      const leitura = await edgeAna.evaluate(`(() => {
        const dock = document.querySelector('#dock').getBoundingClientRect();
        return { coluna: getComputedStyle(document.querySelector('#ferramentas')).display, zoom: getComputedStyle(document.querySelector('#zoom')).display, dockAlto: Math.round(dock.height), dockBase: Math.round(dock.bottom), ficha: document.querySelector('#dock .dock-ficha')?.textContent.replace(/\\s+/g, ' ').trim(), botoes: [...document.querySelectorAll('#dock > button')].map(el => el.textContent.trim()) };
      })()`);
      await edgeAna.shot('celular-dock');
      await clicar(edgeAna, '[data-dock="mais"]');
      const mais = await edgeAna.evaluate(`[...document.querySelectorAll('#dock-mais button')].filter(el => el.getBoundingClientRect().width > 0).map(el => el.textContent)`);
      await edgeAna.shot('celular-mais');
      await clicar(edgeAna, '[data-dock-ferramenta="regua"]');
      const regua = await ate(edgeAna, `Mesa.S.ferramenta === 'regua' && document.querySelector('#dock-mais').hidden`);
      await clicar(edgeAna, '[data-dock="chat"]');
      const chat = await ate(edgeAna, `document.querySelector('#painel').classList.contains('aberto') && document.querySelector('.abas [data-aba="rolagens"]').classList.contains('ativa')`);
      await edgeAna.shot('celular-chat');
      await edgeAna.evaluate(`(() => { document.querySelector('#painel').classList.remove('aberto'); return true; })()`);
      await tela(edgeAna, 1366, 768);
      const ok = leitura.coluna === 'none' && leitura.zoom === 'none' && leitura.dockAlto >= 58 && leitura.dockAlto <= 64 && leitura.dockBase === 860 && /Vex/.test(leitura.ficha || '') && /\d+\/\d+/.test(leitura.ficha || '')
        && leitura.botoes.join(',') === 'Chat,Rolar,Mais' && mais.includes('Régua') && mais.includes('O seu token') && regua && chat;
      return [ok, `${JSON.stringify(leitura)} · mais ${mais.join(',')} · régua ${regua} · chat ${chat}`];
    });
  } finally {
    if (canalDaBia) canalDaBia.abort();
    if (edgeAna) await edgeAna.fechar();
    await edge.send('Emulation.clearDeviceMetricsOverride');
    if (servidor) { servidor.kill(); await new Promise(resolve => (servidor.exitCode !== null ? resolve() : servidor.once('exit', resolve))); }
    await esperar(300);
    fs.rmSync(dados, { recursive: true, force: true });
  }
};

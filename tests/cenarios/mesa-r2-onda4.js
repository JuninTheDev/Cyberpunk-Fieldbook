// A onda 4 da rodada 2 do visual da mesa (2026-12-19): Copiar para ▸ outra campanha. O mestre com duas abas no mesmo Edge,
// a Morana e a Fundição 9.
// - Na aba Cena da Morana, o botão direito no cartão da cena tem o "Copiar para" com a outra campanha (só ela); escolher
//   copia a cena, o aviso diz o que ficou (o personagem da Ana), e a aba da Fundição 9 recebe a cena nova na hora.
// - A cópia na Fundição 9 vem sem o personagem, com o capanga de HP cheio e o mapa que abre lá.
// - Na ficha de NPC do mestre, o mesmo "Copiar para ▸": a ficha (a Kiri, que não está em cena) chega na outra aba, com a
//   imagem.
// Servidor próprio (modo hospedado), pasta de dados só deste cenário.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { subir } = require('../lib/servidores');
const { abrirEdge } = require('../lib/edge');

module.exports = async ({ r }) => {
  const SENHA = 'senha-longa-de-teste';
  const porta = 8786;
  const portaDoMestre = 9375;
  const doMestre = `http://localhost:${porta}`;
  const saida = path.join(__dirname, '..', '.saida');
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-mesa-r2-onda4-'));
  const js = valor => JSON.stringify(valor);
  const json = { 'Content-Type': 'application/json' };
  const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ate = async (pagina, expressao, ms = 8000) => {
    for (const fim = Date.now() + ms; Date.now() < fim; await esperar(150)) { try { if (await pagina.evaluate(expressao)) return true; } catch { /* a página carregando */ } }
    return false;
  };
  const tela = (pagina, width, height) => pagina.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const aoVivo = (pagina, ms = 12000) => ate(pagina, `document.querySelector('#ligacao')?.textContent === 'ao vivo' && !!window.Mesa?.S.conexao && !!Mesa.S.campanhaInfo`, ms);
  // Uma segunda aba no Edge do mestre, pela porta de depuração dele.
  async function outraAba(url) {
    const alvo = await (await fetch(`http://127.0.0.1:${portaDoMestre}/json/new?${url}`, { method: 'PUT' })).json();
    const ws = new WebSocket(alvo.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    let id = 0;
    const pendentes = {};
    ws.onmessage = event => { const mensagem = JSON.parse(event.data); if (mensagem.id && pendentes[mensagem.id]) { pendentes[mensagem.id](mensagem); delete pendentes[mensagem.id]; } };
    const send = (method, params = {}) => new Promise(resolve => { const i = ++id; pendentes[i] = resolve; ws.send(JSON.stringify({ id: i, method, params })); });
    const evaluate = async expression => {
      const resposta = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      const detalhe = resposta.result?.exceptionDetails;
      if (detalhe) throw new Error(detalhe.exception?.description?.split('\n')[0] || detalhe.text);
      return resposta.result?.result?.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    const fechar = async () => {
      try { await fetch(`http://127.0.0.1:${portaDoMestre}/json/close/${alvo.id}`); } catch { /* já fechada */ }
      try { ws.close(); } catch { /* já fechado */ }
    };
    const shot = async nome => {
      const foto = await send('Page.captureScreenshot', { format: 'png' });
      if (foto.result && foto.result.data) fs.writeFileSync(path.join(saida, `mesa-r2-onda4-${nome}.png`), Buffer.from(foto.result.data, 'base64'));
    };
    return { send, evaluate, fechar, shot };
  }
  // Escolher uma opção num <select>, como a pessoa (o change sobe).
  const escolher = (pagina, seletor, valor) => pagina.evaluate(`(() => { const campo = document.querySelector(${js(seletor)}); if (!campo) return false; campo.value = ${js(valor)}; campo.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const avisos = pagina => pagina.evaluate(`[...document.querySelectorAll('#avisos .aviso')].map(item => item.textContent).join(' | ')`);

  let servidor = null;
  let abaA = null;
  let abaB = null;
  try {
    servidor = await subir(porta, { HOST: '127.0.0.1', MODO: 'hospedado', GM_KEY: SENHA, DADOS: dados });
    const entrada = await fetch(`${doMestre}/api/mestre/entrar`, { method: 'POST', headers: json, body: js({ senha: SENHA }) });
    const cookie = (entrada.headers.get('set-cookie') || '').split(';')[0];
    const api = async (caminho, method = 'GET', body, tipo) => {
      const resposta = await fetch(doMestre + caminho, { method, headers: { 'Content-Type': tipo || 'application/json', cookie }, ...(body === undefined ? {} : { body: Buffer.isBuffer(body) ? body : js(body) }) });
      const dado = await resposta.json().catch(() => ({}));
      if (!resposta.ok) throw new Error(`${method} ${caminho}: ${resposta.status} ${dado.erro || ''}`);
      return dado;
    };
    const op = (campanha, tipo, mais) => api(`/api/mesa/op?campanha=${campanha}`, 'POST', { tipo, ...mais });

    // ---------------- A Morana: o beco com o mapa, a Vex (da Ana), um capanga ferido e o Sato (ficha do mestre) ----------------
    const { campanha: { id: f9 } } = await api('/api/campanhas', 'POST', { nome: 'Fundição 9' });
    for (const id of ['morana', f9]) await api(`/api/campanhas/${id}`, 'PUT', { mesa: 'wiki' });
    // Um PNG de verdade, de uma cor só (o mapa abre na tela; cada cor dá um arquivo, e um hash, diferente).
    const png = cor => {
      const zlib = require('zlib');
      const crc = dados => { let c = ~0; for (const byte of dados) { c ^= byte; for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return (~c) >>> 0; };
      const pedaco = (tipo, dados) => { const tamanho = Buffer.alloc(4); tamanho.writeUInt32BE(dados.length); const corpo = Buffer.concat([Buffer.from(tipo), dados]); const soma = Buffer.alloc(4); soma.writeUInt32BE(crc(corpo)); return Buffer.concat([tamanho, corpo, soma]); };
      const lado = 64;
      const cabeca = Buffer.alloc(13); cabeca.writeUInt32BE(lado, 0); cabeca.writeUInt32BE(lado, 4); cabeca[8] = 8; cabeca[9] = 2;
      const linha = Buffer.concat([Buffer.from([0]), Buffer.alloc(lado * 3, cor)]);
      return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pedaco('IHDR', cabeca), pedaco('IDAT', zlib.deflateSync(Buffer.concat(Array(lado).fill(linha)))), pedaco('IEND', Buffer.alloc(0))]);
    };
    const { midia: mapa } = await api('/api/mesa/midia?campanha=morana', 'POST', png(40), 'image/png');
    const { midia: rosto } = await api('/api/mesa/midia?campanha=morana', 'POST', png(160), 'image/png');
    const { conta: ana } = await api('/api/contas', 'POST', { nome: 'Ana', campanhas: ['morana'] });
    const { personagem: vex } = await api('/api/personagens', 'POST', { nome: 'Vex Moreno', campanha: 'morana', dono: ana.id, resultado: {
      stats: { INT: 5, REF: 8, DEX: 6, TECH: 5, COOL: 5, WILL: 6, LUCK: 4, MOVE: 5, BODY: 6, EMP: 5 }, derivados: { hp: 40 }, pericias: [], dinheiro: { saldo: 0 }, itens: [] } });
    const { resultado: { cena } } = await op('morana', 'cena.criar', { nome: 'O beco', imagem: mapa, largura: 2000, altura: 1400, grade: { tamanho: 100 } });
    await op('morana', 'cena.ativar', { cena });
    await op('morana', 'token.criar', { cena, personagem: vex.id, x: 250, y: 250 });
    const capanga = (await op('morana', 'token.criar', { cena, npc: 'mooks:0', x: 950, y: 750 })).resultado.token;
    await op('morana', 'token.editar', { token: capanga, hp: { atual: 2 } });
    const sato = (await op('morana', 'npc.salvar', { npc: { nome: 'Sato', hp: 35, stats: { REF: 7, MOVE: 5 }, midia: rosto } })).resultado.id;
    await op('morana', 'token.criar', { cena, npc: sato, x: 600, y: 600 });
    // A Kiri é uma ficha do mestre que não está em cena nenhuma: só vai pela ficha.
    const kiri = (await op('morana', 'npc.salvar', { npc: { nome: 'Kiri', hp: 30, stats: { REF: 6, MOVE: 6 }, midia: rosto } })).resultado.id;
    const { resultado: { cena: doca } } = await op(f9, 'cena.criar', { nome: 'Doca 7', largura: 2000, altura: 1400, grade: { tamanho: 100 } });
    await op(f9, 'cena.ativar', { cena: doca });

    // O mestre: a aba A na Morana, a aba B na Fundição 9.
    abaA = await abrirEdge({ porta: portaDoMestre, saida, prefixo: 'mesa-r2-onda4-' });
    await tela(abaA, 1366, 768);
    await abaA.send('Page.navigate', { url: `${doMestre}/mestre` });
    await ate(abaA, `!!document.getElementById('senha')`);
    await abaA.evaluate(`(() => { document.getElementById('senha').value = ${js(SENHA)}; document.getElementById('login').requestSubmit(); })()`);
    await ate(abaA, `!!document.querySelector('#side-status')`, 15000);
    await abaA.send('Page.navigate', { url: `${doMestre}/mesa?campanha=morana` });
    const vivaA = await aoVivo(abaA);
    abaB = await outraAba(`${doMestre}/mesa?campanha=${f9}`);
    await tela(abaB, 1366, 768);
    const vivaB = await aoVivo(abaB);

    // ---------------- 1. A cena ----------------
    await r.passo('no botão direito do cartão da cena, "Copiar para" leva a cena para a Fundição 9: o aviso diz que a Vex ficou, e a outra aba recebe a cena na hora', async () => {
      if (!vivaA || !vivaB) return [false, `ao vivo: Morana ${vivaA}, Fundição 9 ${vivaB}`];
      await abaA.evaluate(`(() => { document.querySelector('.abas [data-aba="cena"]')?.click(); return true; })()`);
      await ate(abaA, `!!document.querySelector('#cena-painel [data-cena-linha]')`);
      const doMenu = `[...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].map(b => (b.querySelector('span') || b).textContent.trim())`;
      const noMenu = nome => abaA.evaluate(`(() => { const b = [...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].find(item => (item.querySelector('span') || item).textContent.trim() === ${js(nome)}); if (b) b.click(); return !!b; })()`);
      await abaA.evaluate(`(() => { const li = document.querySelector('#cena-painel [data-cena-linha]'); const caixa = li.getBoundingClientRect(); li.querySelector('.cena-ver').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: caixa.left + 60, clientY: caixa.top + 40 })); return true; })()`);
      await ate(abaA, `${doMenu}.includes('Copiar para')`, 3000);
      await noMenu('Copiar para');
      await ate(abaA, `${doMenu}.includes('Fundição 9')`, 3000);
      const opcoes = await abaA.evaluate(doMenu);
      await abaA.shot('cenas-copiar-para');
      const antes = await abaB.evaluate('Mesa.S.cenas.length');
      await noMenu('Fundição 9');
      const avisou = await ate(abaA, `/"O beco" copiada para Fundição 9\\. Ficaram aqui: 1 personagem de jogador\\./.test([...document.querySelectorAll('#avisos .aviso')].map(item => item.textContent).join(' '))`);
      const chegou = await ate(abaB, `Mesa.S.cenas.length === ${antes + 1} && Mesa.S.cenas.some(item => item.nome === 'O beco')`);
      const fechou = await ate(abaA, `!document.querySelector('.menu-token:not([hidden])')`, 3000);
      await abaA.shot('cena-copiada');
      const ok = opcoes.join(',') === 'Fundição 9' && avisou && chegou && fechou;
      return [ok, `aviso "${await avisos(abaA)}" · opções ${opcoes.join(',')} · chegou ${chegou} · o menu fechou ${fechou}`];
    });

    await r.passo('a cópia na Fundição 9 vem sem a Vex, com o capanga de HP cheio, o Sato e o mapa que abre lá', async () => {
      const copia = (await api(`/api/mesa/estado?campanha=${f9}`)).cenas.find(item => item.nome === 'O beco');
      await abaB.evaluate(`Mesa.op('cena.ver', { cena: ${js(copia && copia.id)} })`);
      const vendo = await ate(abaB, `Mesa.S.cena && Mesa.S.cena.nome === 'O beco' && Mesa.S.tokens.size === 2`);
      const leitura = await abaB.evaluate(`(() => {
        const tokens = [...Mesa.S.tokens.values()];
        return { nomes: tokens.map(item => item.nome).sort(), hp: tokens.filter(item => item.hp).map(item => item.hp.atual + '/' + item.hp.max), mapa: Mesa.S.cena.imagem };
      })()`);
      const abre = leitura.mapa ? (await fetch(doMestre + leitura.mapa, { headers: { cookie } })).status : 0;
      await abaB.shot('copia-na-fundicao');
      const cheio = leitura.hp.every(texto => { const [atual, max] = texto.split('/'); return atual === max; });
      const ok = vendo && !leitura.nomes.some(nome => /Vex/.test(nome)) && leitura.nomes.some(nome => /Sato/.test(nome)) && cheio && leitura.mapa.includes(`campanha=${f9}`) && abre === 200;
      return [ok, `vendo ${vendo} · ${JSON.stringify(leitura)} · o mapa abre ${abre}`];
    });

    // ---------------- 2. A ficha de NPC ----------------
    await r.passo('na ficha de NPC do mestre, "Copiar para ▸" leva a Kiri para a Fundição 9 (com a imagem), e a outra aba recebe a ficha', async () => {
      await abaA.evaluate(`(() => { document.querySelector('.abas [data-aba="fichas"]')?.click(); return true; })()`);
      // O Editar fica no botão direito da linha (a lista das Fichas como a do Foundry).
      const abriu = await abaA.evaluate(`(() => { const li = document.querySelector('#fichas [data-npc-linha=${js(kiri)}]'); if (!li) return false; const caixa = li.getBoundingClientRect(); li.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: caixa.left + 40, clientY: caixa.top + 10 })); const botao = [...document.querySelectorAll('.menu-token [data-linha]')].find(item => item.textContent.trim() === 'Editar'); if (botao) botao.click(); return !!botao; })()`);
      const campo = await ate(abaA, `!!document.querySelector('select[data-npc-copiar-para]')`);
      await abaA.shot('npc-copiar-para');
      const fichasAntes = await abaB.evaluate(`Mesa.S.meusNpcs.filter(npc => npc.nome === 'Kiri').length`);
      await escolher(abaA, 'select[data-npc-copiar-para]', f9);
      const avisou = await ate(abaA, `/Kiri: copiada para Fundição 9\\./.test([...document.querySelectorAll('#avisos .aviso')].map(item => item.textContent).join(' '))`);
      const chegou = await ate(abaB, `Mesa.S.meusNpcs.filter(npc => npc.nome === 'Kiri').length === 1`);
      const imagem = await abaB.evaluate(`(Mesa.S.meusNpcs.find(npc => npc.nome === 'Kiri') || {}).midia || ''`);
      const ok = abriu && campo && avisou && fichasAntes === 0 && chegou && imagem === rosto;
      return [ok, `aviso "${await avisos(abaA)}" · abriu ${abriu} · campo ${campo} · na outra antes ${fichasAntes} · depois ${chegou} · imagem ${imagem === rosto}`];
    });
  } finally {
    if (abaB) await abaB.fechar();
    if (abaA) await abaA.fechar();
    if (servidor) { servidor.kill(); await new Promise(resolve => (servidor.exitCode !== null ? resolve() : servidor.once('exit', resolve))); }
    await esperar(300);
    fs.rmSync(dados, { recursive: true, force: true });
  }
};

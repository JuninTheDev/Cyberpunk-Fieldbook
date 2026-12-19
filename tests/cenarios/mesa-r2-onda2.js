// A onda 2 da rodada 2 do visual da mesa (2026-12-19): a mesa discreta, no navegador, com o mestre e uma jogadora.
// - O que flutua no mapa é vidro (.82 com desfoque e sombra dupla, sem moldura); a barra aberta continua opaca.
// - O vermelho não é aviso da tela: a conexão caída e o erro são laranja; a defesa que o mestre espera, amarela.
// - O padrão por papel: a jogadora começa com a barra recolhida; o mestre, aberta; a escolha fica lembrada no aparelho.
// - ≡ › Tela: as chaves com palavras (Barra lateral, Painel, Quem está na mesa, Chat no canto) e o Restaurar o padrão.
// - A ordem de corte: sem lugar no rodapé, quem está na mesa vira o chip "N na mesa", que abre a lista.
// - A âncora da tela limpa carrega o pior aviso: o sussurro do mestre em amarelo; na sua vez, o contorno que pulsa (parado
//   com o movimento reduzido).
// Servidor próprio (modo hospedado), pasta de dados só deste cenário; o mestre em localhost, a Ana em 127.0.0.1.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { subir } = require('../lib/servidores');
const { abrirEdge } = require('../lib/edge');

module.exports = async ({ edge, r }) => {
  const SENHA = 'senha-longa-de-teste';
  const porta = 8784;
  const doMestre = `http://localhost:${porta}`;
  const doJogador = `http://127.0.0.1:${porta}`;
  const saida = path.join(__dirname, '..', '.saida');
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-mesa-r2-onda2-'));
  const js = valor => JSON.stringify(valor);
  const json = { 'Content-Type': 'application/json' };
  const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ate = async (pagina, expressao, ms = 8000) => {
    for (const fim = Date.now() + ms; Date.now() < fim; await esperar(150)) { try { if (await pagina.evaluate(expressao)) return true; } catch { /* a página carregando */ } }
    return false;
  };
  const tela = (pagina, width, height, mobile = false) => pagina.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const aoVivo = (pagina, ms = 12000) => ate(pagina, `document.querySelector('#ligacao')?.textContent === 'ao vivo' && !!window.Mesa?.S.conexao`, ms);
  const AMARELO = 'rgb(248, 239, 2)';
  const OSSO = 'rgb(216, 210, 184)';
  const LARANJA = 'rgb(255, 159, 64)';
  const VIDRO = 'rgba(11, 13, 15, 0.82)';
  const teclaF = async pagina => {
    await pagina.evaluate(`document.activeElement && document.activeElement !== document.body && document.activeElement.blur()`);
    await pagina.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'f', code: 'KeyF', text: 'f' });
    await pagina.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'f', code: 'KeyF' });
  };
  // Uma chave do ≡ › Tela: abre o menu se precisar e clica na caixa (o change de verdade).
  const chave = (pagina, nome) => pagina.evaluate(`(() => {
    if (document.querySelector('#menu').hidden) document.querySelector('#menu-abrir').click();
    const caixa = document.querySelector('#tela-chaves [data-tela="${nome}"]');
    caixa.click();
    return caixa.checked;
  })()`);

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

    // ---------------- A mesa: a Vex (da Ana) e um capanga ----------------
    await api('/api/campanhas/morana', 'PUT', { mesa: 'wiki' });
    // Um nome comprido, para o rodapé do mestre não caber numa linha na tela estreita.
    const { conta: ana } = await api('/api/contas', 'POST', { nome: 'Ana Beatriz Cavalcanti dos Santos', campanhas: ['morana'] });
    const { personagem: vex } = await api('/api/personagens', 'POST', { nome: 'Vex Moreno', campanha: 'morana', dono: ana.id, resultado: {
      stats: { INT: 5, REF: 9, DEX: 6, TECH: 5, COOL: 5, WILL: 6, LUCK: 4, MOVE: 5, BODY: 6, EMP: 5 }, derivados: { hp: 40 },
      pericias: [{ nome: 'Handgun', stat: 'REF', nivel: 6 }, { nome: 'Evasion', stat: 'DEX', nivel: 4 }], dinheiro: { saldo: 100 }, itens: [] } });
    const g = 100;
    const no = (coluna, linha) => ({ x: coluna * g + g / 2, y: linha * g + g / 2 });
    const { resultado: { cena } } = await op('cena.criar', { nome: 'O beco', largura: 3000, altura: 2000, grade: { tamanho: g, metros: 2 } });
    await op('cena.ativar', { cena });
    const tVex = (await op('token.criar', { cena, personagem: vex.id, ...no(2, 2) })).resultado.token;
    const tCapanga = (await op('token.criar', { cena, npc: 'mooks:0', ...no(10, 2) })).resultado.token;

    edgeAna = await abrirEdge({ porta: 9373, saida, prefixo: 'mesa-r2-onda2-' });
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
    await ate(edgeAna, `Mesa.S.tokens.has(${js(tVex)})`);
    await ate(edge, `Mesa.S.presenca.length === 2`);

    // ---------------- 1. O vidro e as cores dos avisos ----------------
    await r.passo('o vidro: a pastilha, a conexão, a presença e as ferramentas são vidro .82 com desfoque e sombra, sem moldura; a barra aberta continua opaca', async () => {
      if (!vivaAna || !vivoMestre) return [false, `ao vivo: Ana ${vivaAna}, mestre ${vivoMestre}`];
      const pecas = await edge.evaluate(`(() => {
        const ler = seletor => { const el = document.querySelector(seletor); if (!el) return 'sem ' + seletor; const estilo = getComputedStyle(el); return { fundo: estilo.backgroundColor, desfoque: estilo.backdropFilter, sombras: (estilo.boxShadow.match(/rgba?\\(/g) || []).length, moldura: estilo.borderTopWidth !== '0px' && estilo.borderTopColor !== 'rgba(0, 0, 0, 0)' }; };
        return { pastilha: ler('#pastilha'), ligacao: ler('#rodape .ligacao'), presenca: ler('#presenca span'), ferramenta: ler('.ferramentas button:not(.ativa)'), barra: getComputedStyle(document.querySelector('#painel-conteudo')).backgroundColor };
      })()`);
      await edge.shot('vidro');
      const vidro = peca => peca && peca.fundo === VIDRO && /blur\(12px\)/.test(peca.desfoque) && peca.sombras >= 2 && !peca.moldura;
      const ok = vidro(pecas.pastilha) && vidro(pecas.ligacao) && vidro(pecas.presenca) && vidro(pecas.ferramenta) && /0\.97\)$/.test(pecas.barra);
      const ruins = Object.entries(pecas).filter(([nome, peca]) => (nome === 'barra' ? !/0\.97\)$/.test(peca) : !vidro(peca)));
      return [ok, `fora do esperado: ${JSON.stringify(Object.fromEntries(ruins))}`];
    });

    await r.passo('o vermelho não é aviso da tela: a conexão caída e o erro são laranja, a defesa que o mestre espera é amarela', async () => {
      const cores = await edge.evaluate(`(() => {
        const palco = document.querySelector('#palco');
        const provar = (classe, propriedade) => { const el = document.createElement('div'); el.className = classe; palco.append(el); const cor = getComputedStyle(el)[propriedade]; el.remove(); return cor; };
        return { caiu: provar('ligacao caiu', 'color'), erro: provar('aviso erro', 'borderLeftColor'), defesa: provar('defesa-mestre', 'borderTopColor') };
      })()`);
      return [cores.caiu === LARANJA && cores.erro === LARANJA && cores.defesa === AMARELO, JSON.stringify(cores)];
    });

    // ---------------- 2. O padrão por papel ----------------
    await r.passo('a jogadora começa com a barra recolhida e o mestre com ela aberta; abrir a barra fica lembrado e o Restaurar volta ao padrão', async () => {
      const inicio = await edgeAna.evaluate(`({ recolhida: document.body.classList.contains('barra-recolhida'), lembrada: localStorage.getItem('mesa:barra') })`);
      const doMestreAberta = await edge.evaluate(`!document.body.classList.contains('barra-recolhida')`);
      await edgeAna.evaluate(`Mesa.barraAberta(true)`);
      await edgeAna.send('Page.reload', {});
      await aoVivo(edgeAna);
      const depois = await edgeAna.evaluate(`!document.body.classList.contains('barra-recolhida')`);
      await edgeAna.evaluate(`(() => { document.querySelector('#menu-abrir').click(); document.querySelector('#tela-padrao').click(); return true; })()`);
      const restaurou = await ate(edgeAna, `document.body.classList.contains('barra-recolhida') && localStorage.getItem('mesa:barra') === null`);
      await edgeAna.evaluate(`(() => { if (!document.querySelector('#menu').hidden) document.querySelector('#menu-abrir').click(); return true; })()`);
      const ok = inicio.recolhida && inicio.lembrada === null && doMestreAberta && depois && restaurou;
      return [ok, `início ${JSON.stringify(inicio)} · mestre aberta ${doMestreAberta} · lembrou ${depois} · restaurou ${restaurou}`];
    });

    // ---------------- 3. ≡ › Tela ----------------
    await r.passo('≡ › Tela: as 4 chaves com palavras; tirar quem está na mesa e o chat do canto funciona, e o Restaurar devolve tudo', async () => {
      await edge.evaluate(`(() => { document.querySelector('#menu-abrir').click(); return true; })()`);
      const chaves = await edge.evaluate(`[...document.querySelectorAll('#tela-chaves .chave')].map(label => ({ texto: label.querySelector('span').textContent, ligada: label.querySelector('input').checked, desabilitada: label.querySelector('input').disabled, dica: label.title }))`);
      await edge.shot('menu-tela');
      const presencaLigada = await chave(edge, 'presenca');
      const semPresenca = await edge.evaluate(`getComputedStyle(document.querySelector('#presenca')).display === 'none'`);
      const barraLigada = await chave(edge, 'barra');
      const recolheu = await edge.evaluate(`document.body.classList.contains('barra-recolhida')`);
      const caixaNoCanto = await edge.evaluate(`!!document.querySelector('#chat-flutuante #chat-caixa')`);
      const chatLigado = await chave(edge, 'chat');
      const caixaFora = await edge.evaluate(`!document.querySelector('#chat-flutuante #chat-caixa') && !document.querySelector('#chat-flutuante').hidden`);
      await edge.evaluate(`(() => { if (document.querySelector('#menu').hidden) document.querySelector('#menu-abrir').click(); document.querySelector('#tela-padrao').click(); return true; })()`);
      const voltou = await edge.evaluate(`({ barra: !document.body.classList.contains('barra-recolhida'), presenca: getComputedStyle(document.querySelector('#presenca')).display !== 'none', chaves: ['barra', 'painel:recolhido', 'tela:presenca', 'tela:chat'].filter(chave => localStorage.getItem('mesa:' + chave) !== null) })`);
      await edge.evaluate(`(() => { if (!document.querySelector('#menu').hidden) document.querySelector('#menu-abrir').click(); return true; })()`);
      const textos = chaves.map(item => item.texto).join(', ');
      const painel = chaves.find(item => item.texto === 'Painel');
      const ok = textos === 'Barra lateral, Painel, Quem está na mesa, Chat no canto' && chaves.filter(item => item.texto !== 'Painel').every(item => item.ligada)
        && painel && painel.desabilitada && painel.dica.length > 0
        && presencaLigada === false && semPresenca && barraLigada === false && recolheu && caixaNoCanto && chatLigado === false && caixaFora
        && voltou.barra && voltou.presenca && voltou.chaves.length === 0;
      return [ok, `${JSON.stringify(chaves)} · presença ${presencaLigada}/${semPresenca} · barra ${barraLigada}/${recolheu} · caixa no canto ${caixaNoCanto} · chat ${chatLigado}/${caixaFora} · voltou ${JSON.stringify(voltou)}`];
    });

    // ---------------- 4. A ordem de corte ----------------
    await r.passo('sem lugar no rodapé, quem está na mesa vira o chip "3 na mesa", numa linha só, e o clique abre a lista', async () => {
      // A Bia (outro nome comprido) entra na mesa pelo canal de eventos, sem página.
      const { conta: bia } = await api('/api/contas', 'POST', { nome: 'Beatriz Helena Albuquerque Montenegro', campanhas: ['morana'] });
      const login = await fetch(`${doJogador}/api/entrar`, { method: 'POST', headers: json, body: js({ codigo: bia.codigo }) });
      const daBia = (login.headers.get('set-cookie') || '').split(';')[0];
      canalDaBia = new AbortController();
      fetch(`${doJogador}/api/mesa/eventos?campanha=morana`, { headers: { cookie: daBia }, signal: canalDaBia.signal }).then(resposta => resposta.body.getReader().read()).catch(() => {});
      const tres = await ate(edge, `Mesa.S.presenca.length === 3`);
      await tela(edge, 830, 700);
      const juntou = await ate(edge, `document.querySelector('#rodape').classList.contains('presenca-junta')`);
      const estreita = await edge.evaluate(`(() => {
        const chip = document.querySelector('.presenca-n');
        return { largura: Math.round(document.querySelector('#rodape').getBoundingClientRect().width), barra: getComputedStyle(document.body).getPropertyValue('--barra'), chip: chip && getComputedStyle(chip).display !== 'none' ? chip.textContent : 'sem chip', nomes: [...document.querySelectorAll('#presenca span')].filter(el => getComputedStyle(el).display !== 'none').length, alto: Math.round(document.querySelector('#rodape').getBoundingClientRect().height), dica: chip ? chip.title : '' };
      })()`);
      await edge.shot('presenca-chip');
      await edge.evaluate(`(() => { document.querySelector('.presenca-n').click(); return true; })()`);
      const lista = await edge.evaluate(`({ nomes: [...document.querySelectorAll('#presenca span')].filter(el => getComputedStyle(el).display !== 'none').length, aberta: document.querySelector('.presenca-n').getAttribute('aria-expanded') })`);
      await edge.evaluate(`(() => { document.querySelector('.presenca-n').click(); return true; })()`);
      await tela(edge, 1366, 768);
      const separou = await ate(edge, `!document.querySelector('#rodape').classList.contains('presenca-junta')`);
      const ok = juntou && tres && estreita.chip === '3 na mesa' && estreita.nomes === 0 && estreita.alto <= 40 && /Ana Beatriz/.test(estreita.dica) && lista.nomes === 3 && lista.aberta === 'true' && separou;
      canalDaBia.abort();
      await ate(edge, `Mesa.S.presenca.length === 2`);
      return [ok, `três ${tres} · juntou ${juntou} · ${JSON.stringify(estreita)} · lista ${JSON.stringify(lista)} · separou na larga ${separou}`];
    });

    // ---------------- 5. A âncora carrega o pior aviso ----------------
    await r.passo('na tela limpa, a âncora conta em osso a mensagem de todos e fica amarela com o sussurro do mestre', async () => {
      await teclaF(edgeAna);
      await ate(edgeAna, `document.body.classList.contains('tela-limpa')`);
      await op('chat', { texto: 'Boa noite, Night City.' });
      await ate(edgeAna, `!document.querySelector('.tela-limpa-voltar .cont').hidden`);
      const comum = await edgeAna.evaluate(`({ agora: document.querySelector('.tela-limpa-voltar').classList.contains('agora'), fundo: getComputedStyle(document.querySelector('.tela-limpa-voltar .cont')).backgroundColor })`);
      await op('chat', { texto: 'Só você ouviu o tiro.', para: ana.id });
      const amarela = await ate(edgeAna, `document.querySelector('.tela-limpa-voltar').classList.contains('agora')`);
      const sussurro = await edgeAna.evaluate(`getComputedStyle(document.querySelector('.tela-limpa-voltar .cont')).backgroundColor`);
      await edgeAna.shot('ancora-sussurro');
      await teclaF(edgeAna);
      const limpou = await ate(edgeAna, `!document.body.classList.contains('tela-limpa') && !document.querySelector('.tela-limpa-voltar').classList.contains('agora')`);
      return [!comum.agora && comum.fundo === OSSO && amarela && sussurro === AMARELO && limpou, `comum ${JSON.stringify(comum)} · sussurro ${amarela} ${sussurro} · limpou ${limpou}`];
    });

    await r.passo('na vez da Vex, a âncora da Ana tem o contorno amarelo que pulsa; com o movimento reduzido, o contorno fica parado', async () => {
      await op('tokens.combate', { tokens: [tVex, tCapanga] });
      await ate(edge, 'Mesa.S.combate && Mesa.S.combate.vez');
      for (let i = 0; i < 3 && (await edge.evaluate('Mesa.S.combate.vez')) !== tVex; i += 1) {
        const antes = await edge.evaluate('Mesa.S.combate.vez');
        await op('combate.proximo');
        await ate(edge, `Mesa.S.combate.vez !== ${js(antes)}`);
      }
      const naVez = await ate(edgeAna, `document.body.classList.contains('minha-vez')`);
      await teclaF(edgeAna);
      await ate(edgeAna, `document.body.classList.contains('tela-limpa')`);
      const ler = `(() => { const estilo = getComputedStyle(document.querySelector('.tela-limpa-voltar')); return { animacao: estilo.animationName, contorno: estilo.boxShadow.includes('rgb(248, 239, 2)') && estilo.boxShadow.includes('inset') }; })()`;
      const pulsa = await edgeAna.evaluate(ler);
      await edgeAna.shot('ancora-vez');
      await edgeAna.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      const parado = await edgeAna.evaluate(ler);
      await edgeAna.send('Emulation.setEmulatedMedia', { features: [] });
      await teclaF(edgeAna);
      await op('combate.encerrar');
      const ok = naVez && pulsa.animacao === 'vez-pulsa' && pulsa.contorno && parado.animacao === 'none' && parado.contorno;
      return [ok, `na vez ${naVez} · pulsa ${JSON.stringify(pulsa)} · reduzido ${JSON.stringify(parado)}`];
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

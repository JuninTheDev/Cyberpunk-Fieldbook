// As janelas da mesa (2026-12-20), no navegador, com o mestre e uma jogadora: a ficha, o item e a ficha do NPC abrem numa
// janela por cima do mapa, como no Foundry.
// - A jogadora abre a ficha dela (Abrir a ficha): o topo, os STATs e as abas; a busca filtra as perícias e o clique rola.
// - A janela se arrasta pelo título sem sair do mapa, vem para a frente no clique, minimiza, fecha no Esc e lembra o lugar.
// - O nome do item abre a janela dele, com o que o catálogo da loja diz (a categoria, o dano, o pente, o preço).
// - O mestre: o Ficha da lista abre a janela (com o ajuste no Registro); o duplo clique no capanga abre a ficha do NPC,
//   com as armas e as perícias, o HP do token ao vivo e o clique que rola pelo token.
// - As janelas que já existiam (o Novo NPC) também se arrastam pelo título; no celular, a janela ocupa a tela.
// - A barra como a do Foundry 14: as abas em quadrados à esquerda do conteúdo, a aberta em ciano, as pastas com o
//   ícone (aberta e fechada), o chat com o cartão do sistema; recolhida, as abas ficam na beira da tela.
// Servidor próprio (modo hospedado), pasta de dados só deste cenário; o mestre em localhost, a Ana em 127.0.0.1.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { subir } = require('../lib/servidores');
const { abrirEdge } = require('../lib/edge');

module.exports = async ({ edge, r }) => {
  const SENHA = 'senha-longa-de-teste';
  const porta = 8787;
  const doMestre = `http://localhost:${porta}`;
  const doJogador = `http://127.0.0.1:${porta}`;
  const saida = path.join(__dirname, '..', '.saida');
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-mesa-janelas-'));
  const js = valor => JSON.stringify(valor);
  const json = { 'Content-Type': 'application/json' };
  const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ate = async (pagina, expressao, ms = 8000) => {
    for (const fim = Date.now() + ms; Date.now() < fim; await esperar(150)) { try { if (await pagina.evaluate(expressao)) return true; } catch { /* a página carregando */ } }
    return false;
  };
  const tela = (pagina, width, height, mobile = false) => pagina.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const aoVivo = (pagina, ms = 12000) => ate(pagina, `document.querySelector('#ligacao')?.textContent === 'ao vivo' && !!window.Mesa?.S.conexao`, ms);
  const caixaDe = (pagina, seletor) => pagina.evaluate(`(() => { const el = document.querySelector(${js(seletor)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), z: Number(getComputedStyle(el).zIndex) || 0, visivel: r.width > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' }; })()`);
  const clicar = (pagina, seletor) => pagina.evaluate(`(() => { const el = document.querySelector(${js(seletor)}); if (el) el.click(); return !!el; })()`);
  const teclar = async (pagina, key, code, modificadores = 0) => {
    await pagina.evaluate(`document.activeElement && document.activeElement !== document.body && document.activeElement.blur()`);
    await pagina.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers: modificadores, ...(key.length === 1 ? { text: key } : {}) });
    await pagina.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers: modificadores });
  };
  // Arrastar com o mouse de verdade (o pointerdown, o move e o up que o navegador gera).
  const arrastar = async (pagina, de, dx, dy) => {
    await pagina.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: de.x, y: de.y });
    await pagina.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: de.x, y: de.y, button: 'left', buttons: 1, clickCount: 1 });
    for (let passo = 1; passo <= 5; passo += 1) await pagina.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: de.x + (dx * passo) / 5, y: de.y + (dy * passo) / 5, button: 'left', buttons: 1 });
    await pagina.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: de.x + dx, y: de.y + dy, button: 'left', buttons: 0, clickCount: 1 });
    await esperar(150);
  };
  const clicarEm = async (pagina, ponto) => {
    await pagina.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'left', buttons: 1, clickCount: 1 });
    await pagina.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'left', buttons: 0, clickCount: 1 });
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

    // ---------------- A mesa: a Vex (da Ana, com uma pistola pesada) e um capanga ----------------
    await api('/api/campanhas/morana', 'PUT', { mesa: 'wiki' });
    const { conta: ana } = await api('/api/contas', 'POST', { nome: 'Ana', campanhas: ['morana'] });
    const { personagem: vex } = await api('/api/personagens', 'POST', { nome: 'Vex Moreno', role: 'solo', rankRole: 4, campanha: 'morana', dono: ana.id, resultado: {
      stats: { INT: 5, REF: 9, DEX: 6, TECH: 5, COOL: 5, WILL: 6, LUCK: 4, MOVE: 5, BODY: 6, EMP: 5 }, derivados: { hp: 40 },
      pericias: [{ nome: 'Handgun', stat: 'REF', nivel: 6 }, { nome: 'Evasion', stat: 'DEX', nivel: 4 }, { nome: 'Perception', stat: 'INT', nivel: 5 }, { nome: 'Stealth', stat: 'DEX', nivel: 3 }],
      dinheiro: { saldo: 100 },
      itens: [
        { uid: 'p1', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada', qtd: 1, uso: 'equipado', municao: 'm1' },
        { uid: 'm1', id: 'core_ammo:heavy-pistol-basic', nome: 'Munição de pistola pesada', qtd: 30 }
      ] } });
    const g = 100;
    const no = (coluna, linha) => ({ x: coluna * g + g / 2, y: linha * g + g / 2 });
    const { resultado: { cena } } = await op('cena.criar', { nome: 'O beco', largura: 3000, altura: 2000, grade: { tamanho: g, metros: 2 } });
    await op('cena.ativar', { cena });
    const tVex = (await op('token.criar', { cena, personagem: vex.id, ...no(2, 2) })).resultado.token;
    const tCapanga = (await op('token.criar', { cena, npc: 'mooks:0', ...no(10, 2) })).resultado.token;

    edgeAna = await abrirEdge({ porta: 9376, saida, prefixo: 'mesa-janelas-' });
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
    await ate(edgeAna, `Mesa.S.tokens.has(${js(tVex)}) && Mesa.S.meus.length === 1`);
    const daFicha = `.janela[data-chave="ficha:${vex.id}"]`;
    const registros = () => edge.evaluate(`document.querySelectorAll('#registro li').length`);

    // ---------------- 1. A ficha da jogadora numa janela ----------------
    await r.passo('a jogadora abre a ficha numa janela (Abrir a ficha): o topo, os 10 STATs, as 5 abas; a busca filtra as perícias e o clique rola', async () => {
      if (!vivaAna || !vivoMestre) return [false, `ao vivo: Ana ${vivaAna}, mestre ${vivoMestre}`];
      await edgeAna.evaluate(`(() => { Mesa.abrirAba('fichas'); return true; })()`);
      await ate(edgeAna, `!!document.querySelector('#fichas [data-abrir-ficha]')`);
      await clicar(edgeAna, '#fichas [data-abrir-ficha]');
      const abriu = await ate(edgeAna, `!!document.querySelector(${js(`${daFicha} .ff-atributos`)})`);
      const leitura = await edgeAna.evaluate(`(() => {
        const janela = document.querySelector(${js(daFicha)});
        const r = janela.getBoundingClientRect();
        const area = document.querySelector('#janelas').getBoundingClientRect();
        return { titulo: janela.querySelector('.janela-titulo').textContent, stats: janela.querySelectorAll('.ff-atributos li').length, abas: [...janela.querySelectorAll('.ff-abas [data-ficha-aba]')].map(b => b.textContent),
          ativa: janela.querySelector('.ff-abas [aria-selected="true"]')?.dataset.fichaAba, hp: janela.querySelector('.ff-indicador.hp .ff-valor')?.textContent, role: janela.querySelector('.ff-linha-id')?.textContent.replace(/\s+/g, ' '), pericias: janela.querySelectorAll('.pericias li').length,
          dentro: r.left >= area.left && r.right <= area.right && r.top >= area.top && r.bottom <= area.bottom, largo: Math.round(r.width) };
      })()`);
      await edgeAna.evaluate(`document.querySelector(${js(`${daFicha} [data-ficha-busca]`)}).focus(), true`);
      await edgeAna.send('Input.insertText', { text: 'EVAS' });
      const filtrou = await ate(edgeAna, `[...document.querySelectorAll(${js(`${daFicha} .pericias li`)})].filter(li => !li.hidden).length === 1`);
      const sobrou = await edgeAna.evaluate(`[...document.querySelectorAll(${js(`${daFicha} .pericias li`)})].filter(li => !li.hidden).map(li => li.textContent.trim()).join(' | ')`);
      await edgeAna.shot('ficha-da-jogadora');
      const antes = await registros();
      await edgeAna.evaluate(`[...document.querySelectorAll(${js(`${daFicha} .pericias li`)})].find(li => !li.hidden).querySelector('button').click(), true`);
      const rolou = await ate(edge, `document.querySelectorAll('#registro li').length > ${antes}`);
      const ok = abriu && leitura.titulo === 'Personagem: Vex Moreno' && /Ator:\/\/ ?Solo \/\/ Rank 4/i.test(leitura.role) && leitura.stats === 10 && leitura.abas.length === 5 && leitura.ativa === 'pericias' && /\/40$/.test(leitura.hp || '')
        && leitura.pericias === 4 && leitura.dentro && leitura.largo >= 600 && filtrou && /Evas|Esquiv/i.test(sobrou) && rolou;
      return [ok, `${JSON.stringify(leitura)} · filtrou ${filtrou} (${sobrou}) · rolou ${rolou}`];
    });

    // ---------------- 2. Arrastar, frente, minimizar, Esc e lembrar ----------------
    await r.passo('a janela se arrasta pelo título sem sair do mapa, a clicada vem para a frente, o – minimiza, o Esc fecha a da frente e o lugar fica lembrado', async () => {
      const antes = await caixaDe(edgeAna, daFicha);
      const titulo = await caixaDe(edgeAna, `${daFicha} .janela-titulo`);
      // Para onde há lugar (a janela é grande: o passo tem de caber dentro do mapa).
      const area = await caixaDe(edgeAna, '#janelas');
      const dx = antes.x - area.x >= 60 ? -60 : Math.min(60, area.x + area.w - antes.x - antes.w);
      const dy = antes.y - area.y >= 40 ? -40 : Math.min(40, area.y + area.h - antes.y - antes.h);
      await arrastar(edgeAna, { x: titulo.x + 40, y: titulo.y + 10 }, dx, dy);
      const depois = await caixaDe(edgeAna, daFicha);
      const moveu = Math.abs(dx) + Math.abs(dy) > 0 && depois.x - antes.x === dx && depois.y - antes.y === dy;
      // Para muito longe: para na borda do mapa.
      const titulo2 = await caixaDe(edgeAna, `${daFicha} .janela-titulo`);
      await arrastar(edgeAna, { x: titulo2.x + 40, y: titulo2.y + 10 }, 2000, 2000);
      const longe = await edgeAna.evaluate(`(() => { const r = document.querySelector(${js(daFicha)}).getBoundingClientRect(); const a = document.querySelector('#janelas').getBoundingClientRect(); return { direita: Math.round(a.right - r.right), baixo: Math.round(a.bottom - r.bottom) }; })()`);
      const presa = longe.direita === 0 && longe.baixo === 0;
      await arrastar(edgeAna, { x: (await caixaDe(edgeAna, `${daFicha} .janela-titulo`)).x + 40, y: (await caixaDe(edgeAna, `${daFicha} .janela-titulo`)).y + 10 }, -300, -200);
      // A do item abre na frente; o clique na ficha traz a ficha de volta.
      await clicar(edgeAna, `${daFicha} [data-ficha-aba="combate"]`);
      await ate(edgeAna, `!!document.querySelector(${js(`${daFicha} [data-item-ver]`)})`);
      // A busca do topo vale também nas tabelas (como a da ficha do Foundry): EVAS esconde a pistola; pistola a mostra.
      const linhaDaArma = `document.querySelector(${js(`${daFicha} .ff-armas tbody tr`)})`;
      const escondeuArma = await edgeAna.evaluate(`${linhaDaArma}?.hidden === true`);
      await edgeAna.evaluate(`(() => { const campo = document.querySelector(${js(`${daFicha} [data-ficha-busca]`)}); campo.value = 'pistola'; campo.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      const mostrouArma = await ate(edgeAna, `${linhaDaArma}?.hidden === false`);
      // A tabela das armas: o dano e o CDT vêm do catálogo da loja.
      const danoNaTabela = await ate(edgeAna, `/^\\dd6$/.test(document.querySelector(${js(`${daFicha} .ff-armas tbody td:nth-child(2)`)})?.textContent || '')`);
      await clicar(edgeAna, `${daFicha} [data-item-ver]`);
      await ate(edgeAna, `document.querySelectorAll('.janela').length === 2`);
      const itemNaFrente = await edgeAna.evaluate(`document.querySelector('.janela[data-tipo="item"]').classList.contains('na-frente')`);
      const corpo = await caixaDe(edgeAna, `${daFicha} .ff-topo`);
      await clicarEm(edgeAna, { x: corpo.x + 200, y: corpo.y + 10 });
      const fichaNaFrente = await ate(edgeAna, `document.querySelector(${js(daFicha)}).classList.contains('na-frente') && Number(document.querySelector(${js(daFicha)}).style.zIndex) > Number(document.querySelector('.janela[data-tipo="item"]').style.zIndex)`);
      await edgeAna.shot('duas-janelas');
      await clicar(edgeAna, `${daFicha} [data-janela="minimizar"]`);
      const minimizada = await edgeAna.evaluate(`(() => { const j = document.querySelector(${js(daFicha)}); return { classe: j.classList.contains('minimizada'), alto: Math.round(j.getBoundingClientRect().height), corpo: getComputedStyle(j.querySelector('.janela-corpo')).display }; })()`);
      await clicar(edgeAna, `${daFicha} [data-janela="minimizar"]`);
      const voltou = await edgeAna.evaluate(`Math.round(document.querySelector(${js(daFicha)}).getBoundingClientRect().height)`);
      const lugar = await caixaDe(edgeAna, daFicha);
      await teclar(edgeAna, 'Escape', 'Escape');
      const fechouUma = await ate(edgeAna, `document.querySelectorAll('.janela').length === 1 && !document.querySelector(${js(daFicha)})`);
      await teclar(edgeAna, 'Escape', 'Escape');
      const fechouTodas = await ate(edgeAna, `document.querySelectorAll('.janela').length === 0`);
      await edgeAna.evaluate(`Mesa.abrirFichaJanela(${js(vex.id)}), true`);
      await ate(edgeAna, `!!document.querySelector(${js(daFicha)})`);
      const reaberta = await caixaDe(edgeAna, daFicha);
      const lembrou = reaberta.x === lugar.x && reaberta.y === lugar.y && reaberta.w === lugar.w;
      // De novo a mesma ficha: traz a que está aberta (não abre outra).
      await clicar(edgeAna, '#fichas [data-abrir-ficha]');
      const umaSo = await edgeAna.evaluate(`document.querySelectorAll(${js(daFicha)}).length`);
      const ok = escondeuArma && mostrouArma && danoNaTabela && moveu && presa && itemNaFrente && fichaNaFrente && minimizada.classe && minimizada.alto <= 40 && minimizada.corpo === 'none' && voltou > 300 && fechouUma && fechouTodas && lembrou && umaSo === 1;
      return [ok, `busca na tabela ${escondeuArma}/${mostrouArma} · dano na tabela ${danoNaTabela} · moveu ${moveu} (${JSON.stringify(antes)} → ${JSON.stringify(depois)}) · presa ${JSON.stringify(longe)} · frente item ${itemNaFrente}/ficha ${fichaNaFrente} · minimizada ${JSON.stringify(minimizada)} voltou ${voltou} · Esc ${fechouUma}/${fechouTodas} · uma só ${umaSo} · lembrou ${lembrou} (${JSON.stringify(lugar)} → ${JSON.stringify(reaberta)})`];
    });

    // ---------------- 3. A janela do item ----------------
    await r.passo('o nome do item abre a janela dele com o catálogo da loja: a categoria, o dano, o CDT, o pente, a perícia e o preço', async () => {
      await clicar(edgeAna, `${daFicha} [data-ficha-aba="inventario"]`);
      await ate(edgeAna, `[...document.querySelectorAll(${js(`${daFicha} [data-item-ver]`)})].some(b => /Pistola/.test(b.textContent))`);
      await edgeAna.evaluate(`[...document.querySelectorAll(${js(`${daFicha} [data-item-ver]`)})].find(b => /Pistola/.test(b.textContent)).click(), true`);
      const pronta = await ate(edgeAna, `(() => { const j = document.querySelector('.janela[data-tipo="item"]'); return j && !/Carregando/.test(j.textContent) && j.querySelectorAll('.janela-dados dt').length > 3; })()`);
      const item = await edgeAna.evaluate(`(() => { const j = document.querySelector('.janela[data-tipo="item"]'); const dados = Object.fromEntries([...j.querySelectorAll('.janela-dados dt')].map(dt => [dt.textContent, dt.nextElementSibling.textContent])); return { titulo: j.querySelector('.janela-titulo').textContent, fonte: j.querySelector('.ff-linha-id')?.textContent || '', dados }; })()`);
      await edgeAna.shot('janela-do-item');
      const d = item.dados;
      const ok = pronta && /Pistola pesada/.test(item.titulo) && /Armas/.test(item.fonte) && /^\dd6$/.test(d.Dano || '') && d.CDT && /^\d+\/\d+/.test(d.Pente || '') && d['Perícia'] && /eb$/.test(d['Preço'] || '');
      await teclar(edgeAna, 'Escape', 'Escape');
      return [ok, `pronta ${pronta} · ${JSON.stringify(item)}`];
    });

    // ---------------- 4. O mestre: a ficha do personagem e a do NPC ----------------
    await r.passo('o mestre: o Ficha da lista abre a janela (o Registro com o ajuste); o duplo clique no capanga abre a ficha do NPC, com as armas, as perícias, o HP ao vivo e o clique que rola pelo token', async () => {
      await edge.evaluate(`(() => { Mesa.abrirAba('fichas'); return true; })()`);
      await ate(edge, `!!document.querySelector(${js(`#fichas [data-abrir-ficha="${vex.id}"]`)})`);
      await clicar(edge, `#fichas [data-abrir-ficha="${vex.id}"]`);
      await ate(edge, `!!document.querySelector(${js(daFicha)})`);
      await clicar(edge, `${daFicha} [data-ficha-aba="registro"]`);
      const ajuste = await ate(edge, `!!document.querySelector(${js(`${daFicha} form.ajuste`)})`);
      const ativo = await edge.evaluate(`document.querySelector(${js(`#fichas [data-abrir-ficha="${vex.id}"]`)}).classList.contains('ativo')`);
      await edge.evaluate(`Mesa.ganchos.abrirFicha(Mesa.S.tokens.get(${js(tCapanga)})), true`);
      const doNpc = `.janela[data-chave="npc:${tCapanga}"]`;
      const npcPronto = await ate(edge, `!!document.querySelector(${js(`${doNpc} .janela-tabela tbody tr`)})`);
      const npc = await edge.evaluate(`(() => { const j = document.querySelector(${js(doNpc)}); return { armas: j.querySelectorAll('.janela-tabela tbody tr').length, pericias: j.querySelectorAll('.pericias li').length, stats: j.querySelectorAll('.ff-atributos li').length, hp: j.querySelector('.ff-indicador.hp .ff-valor')?.textContent }; })()`);
      const max = Number((npc.hp || '0/0').split('/')[1]);
      await op('token.editar', { token: tCapanga, hp: { atual: max - 5, max } });
      const hp1 = await ate(edge, `document.querySelector(${js(`${doNpc} .ff-indicador.hp .ff-valor`)})?.textContent === ${js(`${max - 5}/${max}`)}`);
      // De novo (a segunda mudança não troca a lista de fichas: só o aviso do token redesenha a janela).
      await op('token.editar', { token: tCapanga, hp: { atual: max - 9, max } });
      const hpAoVivo = hp1 && await ate(edge, `document.querySelector(${js(`${doNpc} .ff-indicador.hp .ff-valor`)})?.textContent === ${js(`${max - 9}/${max}`)}`);
      await edge.shot('ficha-do-npc');
      const antes = await registros();
      await clicar(edge, `${doNpc} .pericias li button`);
      const rolou = await ate(edge, `document.querySelectorAll('#registro li').length > ${antes}`);
      // O nome do NPC na lista abre a ficha do livro (sem token: sem rolar).
      await clicar(edge, '#fichas [data-npc-ver="mooks:0"]');
      const daLista = await ate(edge, `!!document.querySelector('.janela[data-chave="npc:mooks:0"] .ff-atributos') && document.querySelector('.janela[data-chave="npc:mooks:0"] .pericias li button').disabled`);
      // Muitas janelas: a nona fecha a mais antiga (a ficha da Vex), e ficam 8.
      await edge.evaluate(`Mesa.S.npcs.slice(1, 8).forEach(npc => Mesa.abrirNpcFicha(npc.id)), true`);
      const oito = await ate(edge, `document.querySelectorAll('.janela').length === 8 && !document.querySelector(${js(daFicha)}) && !!document.querySelector(${js(doNpc)})`);
      const quantas = await edge.evaluate(`document.querySelectorAll('.janela').length`);
      const ok = ajuste && ativo && npcPronto && npc.armas > 0 && npc.pericias > 0 && npc.stats === 10 && hpAoVivo && rolou && daLista && oito;
      return [ok, `ajuste ${ajuste} · ativo ${ativo} · npc ${JSON.stringify(npc)} · HP ao vivo ${hpAoVivo} · rolou ${rolou} · da lista ${daLista} · 8 janelas ${oito} (${quantas})`];
    });

    // ---------------- 5. As janelas antigas e o celular ----------------
    await r.passo('as janelas que já existiam se arrastam pelo título (o Novo NPC sai do meio); no celular, a janela ocupa a tela acima do dock', async () => {
      await clicar(edge, '#fichas [data-npc-novo]');
      await ate(edge, `!document.querySelector('#npc-janela').hidden`);
      const antes = await caixaDe(edge, '#npc-janela');
      const topo = await caixaDe(edge, '#npc-janela .nota-janela-topo');
      await arrastar(edge, { x: topo.x + 60, y: topo.y + 8 }, -180, 40);
      const depois = await caixaDe(edge, '#npc-janela');
      const arrastou = depois.x - antes.x === -180 && depois.y - antes.y === 40 && depois.w === antes.w;
      await clicar(edge, '#npc-janela [data-npc-fechar]');
      // A tela menor: a janela aberta volta para dentro (e encolhe até caber). Antes, ela vai para o canto de baixo à
      // direita (no canto de cima à esquerda, ela já caberia sem voltar).
      const tituloDaFicha = await caixaDe(edgeAna, `${daFicha} .janela-titulo`);
      await arrastar(edgeAna, { x: tituloDaFicha.x + 40, y: tituloDaFicha.y + 10 }, 900, 700);
      const noCanto = await edgeAna.evaluate(`(() => { const j = document.querySelector(${js(daFicha)}).getBoundingClientRect(); const a = document.querySelector('#janelas').getBoundingClientRect(); return { ok: Math.round(a.right - j.right) <= 1 && Math.round(a.bottom - j.bottom) <= 1 && j.left - a.left > 100, j: [j.left, j.top, j.right, j.bottom].map(Math.round), a: [a.left, a.top, a.right, a.bottom].map(Math.round) }; })()`);
      await tela(edgeAna, 1000, 560);
      const menor = await ate(edgeAna, `(() => { const j = document.querySelector(${js(daFicha)}).getBoundingClientRect(); const a = document.querySelector('#janelas').getBoundingClientRect(); return a.width > 0 && j.left >= a.left && j.right <= a.right + 0.5 && j.top >= a.top && j.bottom <= a.bottom + 0.5; })()`);
      await tela(edgeAna, 390, 844, true);
      await edgeAna.send('Page.reload');
      await aoVivo(edgeAna);
      await ate(edgeAna, `Mesa.S.meus.length === 1`);
      await edgeAna.evaluate(`Mesa.abrirFichaJanela(${js(vex.id)}), true`);
      await ate(edgeAna, `!!document.querySelector(${js(`${daFicha} .ff-atributos`)})`);
      const celular = await edgeAna.evaluate(`(() => { const j = document.querySelector(${js(daFicha)}).getBoundingClientRect(); const dock = document.querySelector('#dock').getBoundingClientRect(); return { largura: Math.round(j.width), esquerda: Math.round(j.left), topo: Math.round(j.top), baixo: Math.round(j.bottom), dock: Math.round(dock.top), minimizar: getComputedStyle(document.querySelector(${js(`${daFicha} [data-janela="minimizar"]`)})).display }; })()`);
      await edgeAna.shot('ficha-no-celular');
      await tela(edgeAna, 1366, 768);
      const ok = arrastou && noCanto.ok && menor && celular.largura === 390 && celular.esquerda === 0 && celular.topo === 0 && celular.baixo <= celular.dock && celular.dock - celular.baixo <= 2 && celular.minimizar === 'none';
      return [ok, `no canto ${JSON.stringify(noCanto)} · tela menor ${menor} · arrastou ${arrastou} (${JSON.stringify(antes)} → ${JSON.stringify(depois)}) · celular ${JSON.stringify(celular)}`];
    });

    // ---------------- 6. A barra como a do Foundry 14 ----------------
    await r.passo('a barra como a do Foundry: os quadrados das abas à esquerda do conteúdo (recolhida, na beira da tela), a aberta em ciano, as pastas com o ícone e o chat com o cartão do sistema', async () => {
      // A aba aberta, clicada de novo, recolhe a barra: só clica na que não está aberta, e abre a barra se está recolhida.
      const abrirAba = aba => edge.evaluate(`(() => { const botao = document.querySelector('.abas [data-aba="${aba}"]'); if (!botao.classList.contains('ativa')) botao.click(); if (document.body.classList.contains('barra-recolhida')) document.querySelector('#barra-recolher').click(); return true; })()`);
      await abrirAba('fichas');
      await ate(edge, `!!document.querySelector('#fichas .grupo-abre') && !document.body.classList.contains('barra-recolhida')`);
      const barra = await edge.evaluate(`(() => {
        const abas = document.querySelector('.abas').getBoundingClientRect();
        const conteudo = document.querySelector('#painel-conteudo').getBoundingClientRect();
        const ativa = getComputedStyle(document.querySelector('.abas [data-aba="fichas"]'));
        const outra = getComputedStyle(document.querySelector('.abas [data-aba="rolagens"]'));
        const pasta = document.querySelector('#fichas .grupo-abre');
        const icone = () => { const s = getComputedStyle(pasta, '::before'); return s.maskImage || s.webkitMaskImage || ''; };
        const fechada = icone();
        pasta.click();
        const aberta = icone();
        pasta.click();
        return { esquerda: abas.right <= conteudo.left + 1, medidas: [abas.left, abas.right, conteudo.left, conteudo.right, innerWidth].map(Math.round), largo: Math.round(parseFloat(ativa.width)), raio: ativa.borderTopLeftRadius, ativa: ativa.borderTopColor, outra: outra.borderTopColor, pasta: /svg/.test(fechada), trocou: fechada !== aberta && /svg/.test(aberta) };
      })()`);
      await edge.shot('barra-fichas');
      await abrirAba('rolagens');
      const cartao = await ate(edge, `(() => { const li = document.querySelector('#registro li:not(.sistema)'); if (!li) return false; const s = getComputedStyle(li); return s.borderTopWidth === '3px' && s.borderLeftWidth === '0px'; })()`);
      await edge.shot('barra-chat');
      await clicar(edge, '#barra-recolher');
      const beira = await ate(edge, `document.body.classList.contains('barra-recolhida') && Math.abs(document.querySelector('.abas').getBoundingClientRect().right - innerWidth) <= 1`);
      await clicar(edge, '#barra-recolher');
      await ate(edge, `!document.body.classList.contains('barra-recolhida')`);
      const ok = barra.esquerda && barra.largo === 34 && barra.raio === '4px' && barra.ativa === 'rgb(0, 255, 210)' && barra.outra !== barra.ativa && barra.pasta && barra.trocou && cartao && beira;
      return [ok, `${JSON.stringify(barra)} · cartão do chat ${cartao} · recolhida na beira ${beira}`];
    });
  } finally {
    if (edgeAna) await edgeAna.fechar();
    await edge.send('Emulation.clearDeviceMetricsOverride');
    if (servidor) { servidor.kill(); await new Promise(resolve => (servidor.exitCode !== null ? resolve() : servidor.once('exit', resolve))); }
    await esperar(300);
    fs.rmSync(dados, { recursive: true, force: true });
  }
};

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
// - O HUD do token como o do Foundry 14: o botão direito abre o HUD em volta do token, com as colunas dos lados, o nome
//   em cima e o HP embaixo; a ficha, as condições, o combate, o HP e o Esc.
// - O clique esquerdo só escolhe o token e abre o painel dele (mesmo recolhido), sem o HUD; o clique esquerdo fecha o HUD;
//   no toque, segurar o dedo no token abre o HUD.
// - O painel como o do Foundry: duas linhas, compacto, a Rajdhani, os números só com o ícone, uma arma por linha e a
//   iniciativa num selo no topo.
// - As Fichas como os Atores do Foundry: a lista enxuta (os personagens, o Elenco e os NPCs do mestre em pastas; os do
//   livro e o token livre na janela Criar NPC), o ⊕ e o arrastar para o mapa põem o token, o Usar copia com o nome do
//   livro, o botão direito e o toque longo abrem o menu da linha e o Trazer o grupo põe quem falta, um por quadrado.
// - A Cena como as Cenas do Foundry: os cartões com a miniatura (sem os formulários na aba), o Criar cena numa janela curta
//   (o nome e o fundo: um mapa ou sem mapa), o Configurar em seis abas que segue a cena vista, e o botão direito no
//   cartão com Ver, Abrir para os jogadores, Configurar, Fixar e Apagar.
// - O token como a Token Config do Foundry: a engrenagem do cartão (e o ⋯ do HUD) abre a janela com Identidade, Aparência,
//   Visão e Luz; o Salvar manda tudo e fecha, o Cancelar não muda nada; o cartão fica enxuto (a aparência e a nota saem,
//   as ações do mestre de pouco uso vão para o "Mais"); a jogadora não tem a engrenagem.
// - O Combate como o Combat Tracker do Foundry: vazio, só o Começar combate; a ordem com o olho e a caveira do mestre (com
//   o mouse), o pé com ◀, Próximo ▶ e o parar, e o botão direito na linha (Ir até o token, Esconder, Morto, Tirar).
// - O Áudio como as Playlists do Foundry: o Criar playlist (uma janela), o Parar tudo e a busca; o Tocando agora só com o
//   canal que toca; as playlists recolhidas, com o ▶ (■ na que toca); o botão direito e o ⋯ (repetir, mover, configurar,
//   apagar) e as janelas Configurar da playlist e da música; a jogadora vê só o que toca e o volume dela.
// - A NET e o Diário como os diretórios do Foundry: a NET com Nova e Gerar (uma janela) no alto, a arquitetura numa linha
//   que abre o editor e o botão direito (Editar, Duplicar, Apagar); o Diário com Nova entrada e a busca no alto, a pasta
//   sem o lápis (o botão direito renomeia e cria a entrada nela), a entrada com o botão direito (Abrir, Mostrar a todos,
//   Editar, Apagar) e o leitor com o olho, o Editar e o ⋯ (Quem lê, Quem lê a página, Apagar).
// - As pastas das cenas como as do Foundry: a pasta no alto da lista, que abre e fecha e fica como estava, a busca que
//   abre a pasta da cena achada, o botão direito na cena (Pasta ▸) e na pasta (cena nova aqui, renomear, desfazer).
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
    const { conta: bia } = await api('/api/contas', 'POST', { nome: 'Bia', campanhas: ['morana'] });
    const doGrupo = nome => api('/api/personagens', 'POST', { nome, role: 'tech', rankRole: 4, campanha: 'morana', dono: bia.id, resultado: {
      stats: { INT: 6, REF: 6, DEX: 6, TECH: 7, COOL: 5, WILL: 5, LUCK: 5, MOVE: 5, BODY: 5, EMP: 6 }, derivados: { hp: 35 }, pericias: [], itens: [] } }).then(resposta => resposta.personagem);
    const kai = await doGrupo('Kai Duarte');
    const rhea = await doGrupo('Rhea Sol');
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
      // O nome do NPC do livro (na janela Criar NPC) abre a ficha do livro (sem token: sem rolar); a Criar NPC fecha.
      await clicar(edge, '#fichas [data-npc-criar]');
      await ate(edge, `!!document.querySelector('.janela[data-chave="criar-npc"] [data-npc-ver="mooks:0"]')`);
      await clicar(edge, '.janela[data-chave="criar-npc"] [data-npc-ver="mooks:0"]');
      const daLista = await ate(edge, `!!document.querySelector('.janela[data-chave="npc:mooks:0"] .ff-atributos') && document.querySelector('.janela[data-chave="npc:mooks:0"] .pericias li button').disabled`);
      await clicar(edge, '.janela[data-chave="criar-npc"] [data-janela="fechar"]');
      // Muitas janelas: a nona fecha a mais antiga (a ficha da Vex), e ficam 8.
      await edge.evaluate(`Mesa.S.npcs.slice(1, 8).forEach(npc => Mesa.abrirNpcFicha(npc.id)), true`);
      const oito = await ate(edge, `document.querySelectorAll('.janela').length === 8 && !document.querySelector(${js(daFicha)}) && !!document.querySelector(${js(doNpc)})`);
      const quantas = await edge.evaluate(`document.querySelectorAll('.janela').length`);
      const ok = ajuste && ativo && npcPronto && npc.armas > 0 && npc.pericias > 0 && npc.stats === 10 && hpAoVivo && rolou && daLista && oito;
      return [ok, `ajuste ${ajuste} · ativo ${ativo} · npc ${JSON.stringify(npc)} · HP ao vivo ${hpAoVivo} · rolou ${rolou} · da lista ${daLista} · 8 janelas ${oito} (${quantas})`];
    });

    // ---------------- 5. As janelas antigas e o celular ----------------
    await r.passo('as janelas que já existiam se arrastam pelo título (o Novo NPC sai do meio); no celular, a janela ocupa a tela acima do dock', async () => {
      await clicar(edge, '#fichas [data-npc-criar]');
      await clicar(edge, '.janela[data-chave="criar-npc"] [data-criar-aba="zero"]');
      await ate(edge, `!!document.querySelector('.janela[data-chave="criar-npc"] [data-npc-novo]')`);
      await clicar(edge, '.janela[data-chave="criar-npc"] [data-npc-novo]');
      await clicar(edge, '.janela[data-chave="criar-npc"] [data-janela="fechar"]');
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

    // ---------------- 7. O HUD do token como o do Foundry 14 ----------------
    await r.passo('o HUD como o do Foundry: o botão direito no token abre o HUD em volta dele (mesmo com o painel), as colunas dos lados, o nome em cima e o HP embaixo; a ficha, as condições, o combate que liga e desliga, o HP no campo e o Esc', async () => {
      // Sem as janelas por cima do mapa, e o capanga no meio da tela.
      await edge.evaluate(`(() => { for (const chave of Mesa.janelas.chaves()) Mesa.janelas.fechar(chave); Mesa.selecionar(null); const t = Mesa.S.tokens.get(${js(tCapanga)}); Mesa.centrarEm({ x: t.x, y: t.y }); return true; })()`);
      await esperar(600);
      const ponto = await edge.evaluate(`(() => { const t = Mesa.S.tokens.get(${js(tCapanga)}); const c = document.querySelector('#tela').getBoundingClientRect(); return { x: Math.round(c.left + (t.vx - Mesa.S.vista.x) * Mesa.S.vista.escala), y: Math.round(c.top + (t.vy - Mesa.S.vista.y) * Mesa.S.vista.escala) }; })()`);
      await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ponto.x, y: ponto.y });
      await edge.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'right', buttons: 2, clickCount: 1 });
      await edge.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'right', buttons: 0, clickCount: 1 });
      const abriu = await ate(edge, `!document.querySelector('#hud').hidden && document.querySelector('#hud').dataset.token === ${js(tCapanga)} && document.querySelector('#menu-token, .menu-token')?.hidden !== false`);
      await esperar(200);
      const forma = await edge.evaluate(`(() => {
        const caixa = seletor => { const el = document.querySelector(seletor); if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
        const hud = caixa('#hud'), esq = caixa('#hud .hud-esquerda'), dir = caixa('#hud .hud-direita'), topo = caixa('#hud .hud-topo'), baixo = caixa('#hud .hud-baixo');
        const botao = getComputedStyle(document.querySelector('#hud .hud-col button'));
        const centro = hud && { x: (hud.l + hud.r) / 2, y: (hud.t + hud.b) / 2 };
        return {
          noToken: !!centro && Math.abs(centro.x - ${ponto.x}) <= 6 && Math.abs(centro.y - ${ponto.y}) <= 6,
          centro: centro && [Math.round(centro.x), Math.round(centro.y), ${ponto.x}, ${ponto.y}],
          lados: !!(esq && dir) && esq.r <= hud.l - 6 && dir.l >= hud.r + 6,
          cimaBaixo: !!(topo && baixo) && topo.b <= hud.t - 6 && baixo.t >= hud.b + 6,
          nome: document.querySelector('#hud .hud-topo b')?.textContent || '',
          hp: !!document.querySelector('#hud .hud-baixo [data-hud-hp]'),
          botao: [botao.width, botao.borderTopLeftRadius].join(' '),
          esquerda: [...document.querySelectorAll('#hud .hud-esquerda button')].map(b => b.dataset.cartao || b.dataset.luta || b.dataset.gesto),
          direita: [...document.querySelectorAll('#hud .hud-direita button')].map(b => b.dataset.cartao || b.dataset.luta || b.dataset.gesto),
          painel: !!document.querySelector('#painel-tatico .pt-grade-stats'),
          // Por cima do painel e do mapa: o ponto do meio de cada botão é o próprio botão.
          alcanca: [...document.querySelectorAll('#hud button')].every(b => { const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && b.contains(e); })
        };
      })()`);
      await edge.shot('hud');
      // A ficha do NPC pelo HUD.
      await clicar(edge, '#hud [data-cartao="abrir-ficha"]');
      const ficha = await ate(edge, `!!document.querySelector(${js(`.janela[data-chave="npc:${tCapanga}"]`)})`);
      await edge.evaluate(`(() => { for (const chave of Mesa.janelas.chaves()) Mesa.janelas.fechar(chave); return true; })()`);
      // As condições abrem o menu delas, ao lado do botão.
      await clicar(edge, '#hud [data-gesto="condicoes"]');
      const condicoes = await ate(edge, `(() => { const m = document.querySelector('.menu-token'); return !!m && !m.hidden && /Condições/.test(m.textContent); })()`);
      // O Esc com o foco no menu (como a pessoa aperta; o teclar tira o foco antes, e isso já fecha o menu).
      await edge.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await edge.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      // O Esc fecha uma coisa só: o menu; o HUD continua.
      const soOMenu = await ate(edge, `document.querySelector('.menu-token').hidden && !document.querySelector('#hud').hidden`);
      // O combate liga (começa um, só com ele) e desliga.
      await clicar(edge, '#hud [data-cartao="combate"]');
      const entrou = await ate(edge, `!!Mesa.S.combate && Mesa.S.combate.ordem.some(item => item.token === ${js(tCapanga)}) && !!document.querySelector('#hud [data-cartao="sair-combate"].ativo')`);
      await clicar(edge, '#hud [data-cartao="sair-combate"]');
      const saiu = await ate(edge, `!(Mesa.S.combate && Mesa.S.combate.ordem.some(item => item.token === ${js(tCapanga)})) && !!document.querySelector('#hud [data-cartao="combate"]')`);
      // O HP no campo de baixo, como a barra do Foundry: "+1" soma.
      const hpAntes = await edge.evaluate(`Mesa.S.tokens.get(${js(tCapanga)}).hp.atual`);
      await edge.evaluate(`(() => { const campo = document.querySelector('#hud [data-hud-hp]'); campo.value = '+1'; campo.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      const hp = await ate(edge, `Mesa.S.tokens.get(${js(tCapanga)}).hp.atual === ${hpAntes + 1}`);
      // O Esc fecha o HUD (o painel continua mostrando o token).
      await teclar(edge, 'Escape', 'Escape');
      const fechou = await ate(edge, `document.querySelector('#hud').hidden && Mesa.S.selecionado === ${js(tCapanga)}`);
      const ok = abriu && forma.noToken && forma.lados && forma.cimaBaixo && /Guarda-costas/i.test(forma.nome) && forma.hp && forma.botao === '35px 4px' && forma.alcanca
        && forma.esquerda.includes('abrir-ficha') && forma.esquerda.includes('atacar') && forma.direita.includes('esconder') && forma.direita.includes('condicoes')
        && ficha && condicoes && soOMenu && entrou && saiu && hp && fechou;
      return [ok, `abriu ${abriu} · ficha ${ficha} · condições ${condicoes} · Esc no menu ${soOMenu} · combate ${entrou}/${saiu} · HP ${hp} · Esc ${fechou} · ${JSON.stringify(forma)}`];
    });

    await r.passo('o clique esquerdo só escolhe o token, sem o HUD, e abre o painel dele embaixo, mesmo recolhido (e com o painel fixado em outro, o HUD não aparece); o clique esquerdo fecha o HUD do botão direito; no toque, segurar o dedo no token abre o HUD', async () => {
      const pontoDe = id => edge.evaluate(`(() => { const t = Mesa.S.tokens.get(${js(id)}); const c = document.querySelector('#tela').getBoundingClientRect(); return { x: Math.round(c.left + (t.vx - Mesa.S.vista.x) * Mesa.S.vista.escala), y: Math.round(c.top + (t.vy - Mesa.S.vista.y) * Mesa.S.vista.escala) }; })()`);
      const clique = async (ponto, botao) => {
        const [button, buttons] = botao === 'direito' ? ['right', 2] : ['left', 1];
        await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ponto.x, y: ponto.y });
        await edge.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ponto.x, y: ponto.y, button, buttons, clickCount: 1 });
        await edge.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ponto.x, y: ponto.y, button, buttons: 0, clickCount: 1 });
      };
      const hudFechado = `document.querySelector('#hud').hidden`;
      // O painel recolhido, mostrando o Vex (escolhido pelo código, sem o clique).
      await edge.evaluate(`(() => { Mesa.store.set('painel:recolhido', '1'); Mesa.S.painel.fixo = null; Mesa.selecionar(null); Mesa.selecionar(${js(tVex)}); const t = Mesa.S.tokens.get(${js(tCapanga)}); Mesa.centrarEm({ x: t.x, y: t.y }); return true; })()`);
      await esperar(600);
      const recolhidoAntes = await ate(edge, `document.querySelector('#painel-tatico').classList.contains('pt-recolhido')`, 3000);
      const ponto = await pontoDe(tCapanga);
      await clique(ponto, 'esquerdo');
      const escolheu = await ate(edge, `Mesa.S.selecionado === ${js(tCapanga)}`);
      await esperar(400);
      const esquerdo = await edge.evaluate(`({ hud: ${hudFechado}, recolhido: document.querySelector('#painel-tatico').classList.contains('pt-recolhido'), guardado: Mesa.store.get('painel:recolhido'), mostra: Mesa.S.painel.mostra === ${js(tCapanga)}, inteiro: !!document.querySelector('#painel-tatico .pt-grade-stats') })`);
      // Com o painel fixado no Vex, o capanga escolhido continua sem o HUD.
      await edge.evaluate(`(() => { Mesa.selecionar(null); Mesa.S.painel.fixo = ${js(tVex)}; return true; })()`);
      await esperar(300);
      await clique(ponto, 'esquerdo');
      await ate(edge, `Mesa.S.selecionado === ${js(tCapanga)}`);
      await esperar(400);
      const comFixo = await edge.evaluate(hudFechado);
      await edge.evaluate(`(() => { Mesa.S.painel.fixo = null; Mesa.selecionar(null); return true; })()`);
      // O botão direito abre o HUD; o clique esquerdo no token o fecha e o token continua escolhido.
      await clique(ponto, 'direito');
      const abriuDireito = await ate(edge, `!document.querySelector('#hud').hidden && document.querySelector('#hud').dataset.token === ${js(tCapanga)}`);
      await clique(ponto, 'esquerdo');
      const fechouEsquerdo = await ate(edge, `${hudFechado} && Mesa.S.selecionado === ${js(tCapanga)}`);
      // No toque: segurar o dedo no token abre o HUD (o botão direito do toque).
      await edge.evaluate('(() => { Mesa.selecionar(null); return true; })()');
      await edge.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await edge.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ponto.x, y: ponto.y }] });
      await esperar(900);
      await edge.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      const toque = await ate(edge, `!document.querySelector('#hud').hidden && document.querySelector('#hud').dataset.token === ${js(tCapanga)} && document.querySelector('.menu-token').hidden`, 3000);
      await edge.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await edge.evaluate('(() => { Mesa.selecionar(null); return true; })()');
      const ok = recolhidoAntes && escolheu && esquerdo.hud && !esquerdo.recolhido && esquerdo.guardado === '0' && esquerdo.mostra && esquerdo.inteiro
        && comFixo && abriuDireito && fechouEsquerdo && toque;
      return [ok, `recolhido antes ${recolhidoAntes} · escolheu ${escolheu} · ${JSON.stringify(esquerdo)} · com o fixo, sem HUD ${comFixo} · direito ${abriuDireito} · esquerdo fecha ${fechouEsquerdo} · toque ${toque}`];
    });

    await r.passo('o painel como o do Foundry: numa linha só na tela larga (o retrato, os vitais, os atributos, as armas e as ações lado a lado); sem largura, duas linhas (em cima o retrato, os vitais e os atributos; embaixo as armas e as ações); a Rajdhani, os números só com o ícone, uma arma por linha e a iniciativa num selo no topo', async () => {
      await edge.evaluate(`(() => { for (const chave of Mesa.janelas.chaves()) Mesa.janelas.fechar(chave); Mesa.store.set('painel:recolhido', '0'); Mesa.store.tirar('painel:linha'); Mesa.S.painel.fixo = null; Mesa.selecionar(null); Mesa.selecionar(${js(tCapanga)}); return true; })()`);
      await ate(edge, `!!document.querySelector('#painel-tatico .pt-grade-stats') && !!document.querySelector('#painel-tatico .pt-arma')`);
      await op('tokens.combate', { tokens: [tCapanga] });
      const selo = await ate(edge, `/Inic\\. \\d+/.test(document.querySelector('#painel-tatico .pt-topo .pt-selo-inic')?.textContent || '')`);
      await esperar(300);
      const forma = await edge.evaluate(`(() => {
        const caixa = seletor => { const el = document.querySelector('#painel-tatico ' + seletor); if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
        const barra = caixa('.pt-barra'), retrato = caixa('.pt-moldura-caixa'), vitais = caixa('.pt-vitais'), atributos = caixa('.pt-atributos'), armas = caixa('.pt-armas'), acoes = caixa('.pt-acoes');
        const armasLinhas = [...document.querySelectorAll('#painel-tatico .pt-arma')].map(el => Math.round(el.getBoundingClientRect().height));
        // O nome e o dano lado a lado, na mesma linha.
        const ladoALado = [...document.querySelectorAll('#painel-tatico .pt-arma')].every(el => { const n = el.querySelector('.pt-arma-nome').getBoundingClientRect(), s = el.querySelector('.pt-arma-sub').getBoundingClientRect(); return s.left >= n.right && Math.abs((s.top + s.bottom) / 2 - (n.top + n.bottom) / 2) <= 4; });
        const pequenos = [...document.querySelectorAll('#painel-tatico .pt-ficha small')];
        return {
          barra: barra && [barra.w, barra.h],
          emCima: !!(retrato && vitais && atributos) && Math.abs(vitais.t - atributos.t) <= 2 && vitais.l > retrato.r && atributos.l > vitais.r - 2,
          embaixo: !!(armas && acoes && vitais) && armas.t >= vitais.b - 2 && Math.abs(armas.t - acoes.t) <= 2 && Math.abs(armas.l - retrato.l) <= 12 && Math.abs(acoes.l - atributos.l) <= 2,
          fonte: getComputedStyle(document.querySelector('#painel-tatico')).fontFamily,
          soIcone: pequenos.length > 0 && pequenos.every(el => getComputedStyle(el).display === 'none') && pequenos.some(el => /SP/.test(el.textContent)),
          armasLinhas, ladoALado,
          inicNasAcoes: !!document.querySelector('#painel-tatico .pt-acoes .pt-iniciativa'),
          linha: !!document.querySelector('#painel-tatico [data-pt="linha"] svg'),
          duas: document.querySelector('#painel-tatico').classList.contains('pt-duas-linhas')
        };
      })()`);
      await edge.shot('painel-foundry');
      // Na tela larga (1920), numa linha só, como no Foundry.
      await tela(edge, 1920, 1080);
      await esperar(700);
      const larga = await edge.evaluate(`(() => {
        const caixa = seletor => { const el = document.querySelector('#painel-tatico ' + seletor); if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
        const barra = caixa('.pt-barra'), secoes = ['.pt-moldura-caixa', '.pt-vitais', '.pt-atributos', '.pt-armas', '.pt-acoes'].map(caixa);
        return {
          duas: document.querySelector('#painel-tatico').classList.contains('pt-duas-linhas'),
          barra: barra && [barra.w, barra.h],
          ladoALado: secoes.every(Boolean) && secoes.every((s, i) => i === 0 || (s.l >= secoes[i - 1].r - 1 && Math.abs(s.t - secoes[1].t) <= 2))
        };
      })()`);
      await edge.shot('painel-foundry-larga');
      await edge.send('Emulation.clearDeviceMetricsOverride');
      await esperar(500);
      await op('tokens.combate', { tokens: [tCapanga], dentro: false });
      const ok = selo && forma.barra && forma.barra[0] <= 640 && forma.barra[1] <= 220 && forma.emCima && forma.embaixo && /^Rajdhani/.test(forma.fonte) && forma.soIcone
        && forma.armasLinhas.length >= 2 && forma.armasLinhas.every(h => h <= 30) && forma.ladoALado && !forma.inicNasAcoes && forma.linha && forma.duas
        && !larga.duas && larga.ladoALado && larga.barra && larga.barra[1] <= 170;
      return [ok, `selo da iniciativa ${selo} · na tela larga ${JSON.stringify(larga)} · ${JSON.stringify(forma)}`];
    });

    // ---------------- 11. As Fichas como os Atores do Foundry ----------------
    await r.passo('as Fichas como os Atores do Foundry: a lista enxuta (sem os NPCs do livro nem o token livre, que vão para a janela Criar NPC), o ⊕ e o arrastar põem o token, o Usar copia com o nome do livro, o botão direito e o toque longo abrem o menu e o Trazer o grupo põe quem falta', async () => {
      await edge.evaluate(`(() => { const botao = document.querySelector('.abas [data-aba="fichas"]'); if (!botao.classList.contains('ativa')) botao.click(); if (document.body.classList.contains('barra-recolhida')) document.querySelector('#barra-recolher').click(); Mesa.selecionar(null); return true; })()`);
      await ate(edge, `!!document.querySelector('#fichas .dir-topo [data-npc-criar]') && !!document.querySelector(${js(`#fichas [data-ficha-linha="${kai.id}"]`)})`);
      const lista = await edge.evaluate(`(() => {
        const f = document.querySelector('#fichas');
        return {
          livro: f.querySelectorAll('[data-npc-linha^="mooks:"], [data-npc-linha^="lieutenants:"], [data-npc-linha^="boss"], [data-npc-linha^="kit:"], [data-npc-linha^="blackChrome:"]').length,
          livre: !!f.querySelector('#livre-nome, [data-por-livre]'),
          pastas: [...f.querySelectorAll('[data-pasta]')].map(b => b.dataset.pasta + ':' + b.getAttribute('aria-expanded')),
          alturas: [...f.querySelectorAll('.dir-linha')].filter(li => li.offsetParent).map(li => Math.round(li.getBoundingClientRect().height)),
          trazer: !f.querySelector('[data-trazer-grupo]').disabled,
          olho: f.querySelector('#npc-escondido').checked
        };
      })()`);
      await edge.shot('fichas-foundry');
      // A janela Criar NPC: os grupos do livro (sem o Elenco), o Usar e o ⊕.
      await clicar(edge, '#fichas [data-npc-criar]');
      await clicar(edge, '.janela[data-chave="criar-npc"] [data-criar-aba="livro"]');
      await ate(edge, `!!document.querySelector('.janela[data-chave="criar-npc"] [data-livro-linha="mooks:1"]')`);
      const janela = await edge.evaluate(`(() => { const j = document.querySelector('.janela[data-chave="criar-npc"]'); return { grupos: [...j.querySelectorAll('[data-criar-grupo]')].map(b => b.textContent), aberto: (j.querySelector('[data-criar-grupo][aria-pressed="true"]') || {}).textContent }; })()`);
      const nomeDoLivro = await edge.evaluate(`Mesa.S.npcs.find(npc => npc.id === 'mooks:1').nome`);
      await clicar(edge, '.janela[data-chave="criar-npc"] [data-npc-usar="mooks:1"]');
      const usou = await ate(edge, `Mesa.S.meusNpcs.some(npc => npc.nome === ${js(nomeDoLivro)}) && [...document.querySelectorAll('#fichas [data-npc-linha] .dir-nome b')].some(b => b.textContent === ${js(nomeDoLivro)})`);
      await edge.shot('criar-npc');
      // O nome da cópia, na lista, abre a ficha dela numa janela.
      const idDaCopia = await edge.evaluate(`(Mesa.S.meusNpcs.find(npc => npc.nome === ${js(nomeDoLivro)}) || {}).id`);
      await clicar(edge, `#fichas [data-npc-ver="${idDaCopia}"]`);
      const abriuDaLista = await ate(edge, `!!document.querySelector(${js(`.janela[data-chave="npc:${idDaCopia}"] .ff-atributos`)})`);
      await clicar(edge, `.janela[data-chave="npc:${idDaCopia}"] [data-janela="fechar"]`);
      const meio = await edge.evaluate(`Mesa.encaixar(Mesa.meioLivre())`);
      await clicar(edge, '.janela[data-chave="criar-npc"] [data-por-npc="mooks:2"]');
      const pos = await ate(edge, `[...Mesa.S.tokens.values()].some(t => t.npc === 'mooks:2' && t.escondido && Math.abs(t.x - ${meio.x}) <= 1 && Math.abs(t.y - ${meio.y}) <= 1)`);
      // Arrastar para o mapa: um do livro (da janela) e um personagem (da lista) caem no quadrado de baixo do ponteiro.
      const soltarNoMapa = (seletor, dx, dy) => edge.evaluate(`(() => {
        const li = document.querySelector(${js(seletor)});
        if (!li || !li.draggable) return null;
        const caixa = Mesa.canvas.getBoundingClientRect();
        const dt = new DataTransfer();
        const x = caixa.left + ${dx}, y = caixa.top + ${dy};
        li.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        Mesa.canvas.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
        Mesa.canvas.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
        li.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
        return Mesa.encaixar(Mesa.telaParaMundo(${dx}, ${dy}), 1);
      })()`);
      const alvoDoLivro = await soltarNoMapa('.janela[data-chave="criar-npc"] [data-livro-linha="mooks:3"]', 260, 260);
      const arrastouLivro = Boolean(alvoDoLivro) && await ate(edge, `[...Mesa.S.tokens.values()].some(t => t.npc === 'mooks:3' && Math.abs(t.x - ${alvoDoLivro.x}) <= 1 && Math.abs(t.y - ${alvoDoLivro.y}) <= 1)`);
      await clicar(edge, '.janela[data-chave="criar-npc"] [data-janela="fechar"]');
      const alvoDoKai = await soltarNoMapa(`#fichas [data-ficha-linha="${kai.id}"]`, 420, 330);
      const arrastouKai = Boolean(alvoDoKai) && await ate(edge, `[...Mesa.S.tokens.values()].some(t => t.personagem === ${js(kai.id)} && Math.abs(t.x - ${alvoDoKai.x}) <= 1 && Math.abs(t.y - ${alvoDoKai.y}) <= 1) && !!document.querySelector(${js(`#fichas [data-ficha-linha="${kai.id}"].na-cena [data-ir-token]`)})`);
      // Trazer o grupo: só a Rhea falta; ela entra perto do centro da vista, num quadrado livre, e o botão apaga.
      const ocupado = await edge.evaluate(`Mesa.op('token.criar', { cena: Mesa.S.cena.id, npc: 'lieutenants:0', ...Mesa.encaixar(Mesa.meioLivre()) }).then(() => true)`);
      await ate(edge, `[...Mesa.S.tokens.values()].some(t => t.npc === 'lieutenants:0')`);
      await clicar(edge, '#fichas [data-trazer-grupo]');
      const trouxe = await ate(edge, `[...Mesa.S.tokens.values()].some(t => t.personagem === ${js(rhea.id)}) && document.querySelector('#fichas [data-trazer-grupo]').disabled`);
      const lugar = await edge.evaluate(`(() => {
        const tokens = [...Mesa.S.tokens.values()];
        const rhea = tokens.find(t => t.personagem === ${js(rhea.id)});
        const meio = Mesa.encaixar(Mesa.meioLivre());
        return { perto: Math.hypot(rhea.x - meio.x, rhea.y - meio.y) <= 2 * 100 * 1.5, sozinha: tokens.every(t => t === rhea || Math.hypot(t.x - rhea.x, t.y - rhea.y) >= 60), vezes: tokens.filter(t => t.personagem).length };
      })()`);
      // O botão direito (o mouse de verdade) numa ficha do mestre: o menu com Editar, Duplicar, Mover e Apagar; o Duplicar.
      const caixaDaLinha = seletor => edge.evaluate(`(() => { const el = document.querySelector(${js(seletor)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + 60), y: Math.round(r.top + r.height / 2) }; })()`);
      const doMenu = `[...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].map(b => (b.querySelector('span') || b).textContent.trim())`;
      const daCopia = await edge.evaluate(`(Mesa.S.meusNpcs.find(npc => npc.nome === ${js(nomeDoLivro)}) || {}).id`);
      const pontoDaCopia = await caixaDaLinha(`#fichas [data-npc-linha="${daCopia}"]`);
      await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pontoDaCopia.x, y: pontoDaCopia.y });
      await edge.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pontoDaCopia.x, y: pontoDaCopia.y, button: 'right', buttons: 2, clickCount: 1 });
      await edge.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pontoDaCopia.x, y: pontoDaCopia.y, button: 'right', buttons: 0, clickCount: 1 });
      await ate(edge, `${doMenu}.length > 0`);
      const menuDoNpc = await edge.evaluate(doMenu);
      await edge.shot('fichas-menu');
      const fichasAntes = await edge.evaluate(`Mesa.S.meusNpcs.length`);
      await edge.evaluate(`(() => { const b = [...document.querySelectorAll('.menu-token [data-linha]')].find(item => item.textContent.trim() === 'Duplicar'); if (b) b.click(); return !!b; })()`);
      const duplicou = await ate(edge, `Mesa.S.meusNpcs.length === ${fichasAntes + 1}`);
      // O toque longo numa linha de personagem: o menu dele (e a ficha não abre por baixo).
      const pontoDaRhea = await caixaDaLinha(`#fichas [data-ficha-linha="${rhea.id}"]`);
      await edge.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await edge.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pontoDaRhea.x, y: pontoDaRhea.y }] });
      await esperar(900);
      await edge.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      const toque = await ate(edge, `${doMenu}.includes('Abrir a ficha') && ${doMenu}.includes('Ir até o token') && document.querySelector('.menu-token .menu-token-topo b').textContent === 'Rhea Sol'`, 3000);
      await esperar(400);
      const semFicha = await edge.evaluate(`!document.querySelector(${js(`.janela[data-chave="ficha:${rhea.id}"]`)})`);
      await edge.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await teclar(edge, 'Escape', 'Escape');
      const ok = lista.livro === 0 && !lista.livre && lista.pastas[0] === 'Personagens:true' && lista.pastas.some(p => /^Elenco.*:false$/.test(p)) && lista.alturas.length >= 3 && lista.alturas.every(h => h >= 44 && h <= 48)
        && lista.trazer && lista.olho && janela.grupos.length >= 5 && !janela.grupos.some(g => /Elenco/.test(g)) && janela.aberto === 'Capangas'
        && usou && abriuDaLista && pos && arrastouLivro && arrastouKai && ocupado && trouxe && lugar.perto && lugar.sozinha && lugar.vezes === 3
        && ['Abrir a ficha', 'Editar', 'Duplicar', 'Mover para a pasta', 'Apagar a ficha'].every(nome => menuDoNpc.includes(nome)) && duplicou && toque && semFicha;
      return [ok, `lista ${JSON.stringify(lista)} · janela ${JSON.stringify(janela)} · menu ${JSON.stringify(menuDoNpc)} · usou ${usou} · abriu da lista ${abriuDaLista} · ⊕ ${pos} · arrastou o do livro ${arrastouLivro} e o Kai ${arrastouKai} · trouxe ${trouxe} ${JSON.stringify(lugar)} · duplicou ${duplicou} · toque ${toque} sem ficha ${semFicha}`];
    });

    // ---------------- 12. A aba Cena como as Cenas do Foundry ----------------
    await r.passo('a Cena como as Cenas do Foundry: os cartões de 100 px (sem o formulário de cena nova nem o da cena aberta), o Criar cena numa janela curta (o nome e o fundo, mapa ou sem mapa), o Configurar em seis abas que segue a cena vista, e o botão direito com Ver, Abrir para os jogadores, Configurar, Fixar e Apagar', async () => {
      const doPainel = `(() => { const p = document.querySelector('#cena-painel'); return { formulario: !!p.querySelector('#nova-nome, #cena-nome-campo, #grade-tamanho, #nevoa-ligada, #luz-global'), cartoes: p.querySelectorAll('[data-cena-linha]').length, cenas: Mesa.S.cenas.length,
        alturas: [...p.querySelectorAll('[data-cena-linha]')].map(li => Math.round(li.getBoundingClientRect().height)), vendo: [...p.querySelectorAll('.cena-cartao.vendo')].map(li => li.dataset.cenaLinha), selos: [...p.querySelectorAll('.cena-cartao .cena-selo')].map(s => s.closest('li').dataset.cenaLinha),
        abrir: [...p.querySelectorAll('[data-cena-ativar]')].map(b => b.dataset.cenaAtivar), arrastaveis: p.querySelectorAll('[data-cena-linha][draggable="true"]').length }; })()`;
      await edge.evaluate(`(() => { window.__confirmar = window.confirm; window.confirm = () => true; Mesa.abrirAba('cena'); return true; })()`);
      await ate(edge, `!!document.querySelector('#cena-painel [data-cena-criar]') && !!document.querySelector('#cena-painel [data-cena-linha]')`);
      const antes = await edge.evaluate(doPainel);
      // O Criar cena: a janela curta; sem o arquivo, o mapa não passa; o Sem mapa troca os campos e cria do tamanho pedido.
      const daCriar = '.janela[data-chave="criar-cena"]';
      await clicar(edge, '#cena-painel [data-cena-criar]');
      await ate(edge, `!!document.querySelector('${daCriar} #nova-nome')`);
      const visivel = seletor => `(el => !!el && !el.closest('[hidden]') && el.getBoundingClientRect().width > 0)(document.querySelector(${js(seletor)}))`;
      const comMapa = await edge.evaluate(`[${visivel('#nova-mapa')}, ${visivel('#nova-largura')}, document.activeElement && document.activeElement.id]`);
      await clicar(edge, `${daCriar} [data-nova-cena]`);
      const semArquivo = await ate(edge, `/Escolha o arquivo do mapa/.test([...document.querySelectorAll('#avisos .aviso')].map(item => item.textContent).join(' '))`, 3000) && await edge.evaluate(`Mesa.S.cenas.length === ${antes.cenas} && !!document.querySelector('${daCriar}')`);
      await edge.evaluate(`(() => { document.querySelector('${daCriar} input[name="nova-fundo"][value="vazio"]').click(); const por = (id, valor) => { document.getElementById(id).value = valor; }; por('nova-nome', 'O galpão'); por('nova-largura', '12'); por('nova-altura', '8'); return true; })()`);
      const semMapa = await edge.evaluate(`[${visivel('#nova-mapa')}, ${visivel('#nova-largura')}, ${visivel('#nova-altura')}]`);
      await edge.shot('criar-cena');
      await clicar(edge, `${daCriar} [data-nova-cena]`);
      const criou = await ate(edge, `Mesa.S.cena && Mesa.S.cena.nome === 'O galpão' && Mesa.S.cena.largura === 1200 && Mesa.S.cena.altura === 800 && !document.querySelector('${daCriar}')`);
      const galpao = await edge.evaluate(`(Mesa.S.cenas.find(item => item.nome === 'O galpão') || {}).id`);
      await ate(edge, `document.querySelectorAll('#cena-painel [data-cena-linha]').length === ${antes.cenas + 1}`);
      const depois = await edge.evaluate(doPainel);
      await edge.shot('cenas-foundry');
      // A busca esconde os cartões que não batem (sem acento e sem maiúscula).
      const buscar = texto => edge.evaluate(`(() => { const campo = document.querySelector('#cena-busca'); campo.value = ${js(texto)}; campo.dispatchEvent(new Event('input', { bubbles: true })); return [...document.querySelectorAll('#cena-painel [data-cena-linha]')].filter(li => !li.hidden).map(li => li.dataset.cenaLinha).join(); })()`);
      const busca = [await buscar('GALPAO'), await buscar('beco'), await buscar('')];
      // O clique no cartão da cena vista abre o Configurar: seis abas (a dos andares desde a M27, onda 5), uma página de cada vez, o Salvar só no Básico e na Grade.
      const daConfig = '.janela[data-chave="cena-config"]';
      await clicar(edge, `#cena-painel [data-cena-linha="${galpao}"] .cena-ver`);
      await ate(edge, `!!document.querySelector('${daConfig} [data-config-aba]')`);
      const estadoDaConfig = `(() => { const j = document.querySelector('${daConfig}'); if (!j) return null; return { titulo: j.querySelector('.janela-titulo').textContent, abas: [...j.querySelectorAll('[data-config-aba]')].map(b => b.textContent + (b.getAttribute('aria-selected') === 'true' ? '*' : '')).join(','),
        paginas: [...j.querySelectorAll('[data-config-pagina]')].filter(p => !p.hidden).map(p => p.dataset.configPagina).join(','), rodape: !j.querySelector('.config-rodape').hidden, nome: (j.querySelector('#cena-nome-campo') || {}).value, tamanho: (j.querySelector('#grade-tamanho') || {}).value,
        nevoa: (j.querySelector('#nevoa-ligada') || {}).checked, revelar: !(j.querySelector('[data-nevoa="tudo"]') || { disabled: true }).disabled }; })()`;
      const basico = await edge.evaluate(estadoDaConfig);
      await clicar(edge, `${daConfig} [data-config-aba="grade"]`);
      await edge.evaluate(`(() => { const campo = document.querySelector('${daConfig} #grade-tamanho'); campo.focus(); campo.value = '50'; campo.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      const previa = await edge.evaluate(`Mesa.S.previaGrade && Mesa.S.previaGrade.tamanho`);
      await edge.shot('cena-config');
      await clicar(edge, `${daConfig} [data-salvar-cena]`);
      const salvou = await ate(edge, `Mesa.S.cena.grade.tamanho === 50 && !Mesa.S.previaGrade`);
      const naGrade = await edge.evaluate(estadoDaConfig);
      await clicar(edge, `${daConfig} [data-config-aba="nevoa"]`);
      const naNevoa = await edge.evaluate(estadoDaConfig);
      await edge.evaluate(`(() => { const caixa = document.querySelector('${daConfig} #nevoa-ligada'); caixa.focus(); caixa.click(); return true; })()`);
      const nevoou = await ate(edge, `Mesa.S.cena.nevoa.ativa && ${estadoDaConfig}.revelar`);
      // Ver a outra cena pelo cartão: a janela segue a cena vista (o título, o nome, a névoa dela), na mesma aba.
      await clicar(edge, `#cena-painel [data-cena-ver="${cena}"]`);
      const seguiu = await ate(edge, `Mesa.S.cena.id === ${js(cena)} && ${estadoDaConfig}.titulo === 'Configurar: O beco' && ${estadoDaConfig}.nome === 'O beco' && ${estadoDaConfig}.nevoa === false && ${estadoDaConfig}.abas.includes('Névoa*')`);
      // O botão direito (o mouse de verdade) no cartão do galpão, que não está sendo visto.
      const doMenu = `[...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].map(b => (b.querySelector('span') || b).textContent.trim())`;
      const noMenu = async nome => { await ate(edge, `${doMenu}.includes(${js(nome)})`, 3000); return edge.evaluate(`(() => { const b = [...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].find(item => (item.querySelector('span') || item).textContent.trim() === ${js(nome)}); if (b) b.click(); return !!b; })()`); };
      const direito = async id => {
        const ponto = await edge.evaluate(`(() => { const el = document.querySelector('#cena-painel [data-cena-linha="${id}"]'); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
        await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ponto.x, y: ponto.y });
        await edge.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'right', buttons: 2, clickCount: 1 });
        await edge.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'right', buttons: 0, clickCount: 1 });
        await ate(edge, `${doMenu}.length > 0`, 3000);
        return edge.evaluate(doMenu);
      };
      await edge.evaluate(`Mesa.janelas.fechar('cena-config')`);
      const menuDoGalpao = await direito(galpao);
      await edge.shot('cena-menu');
      await noMenu('Configurar');
      const configurou = await ate(edge, `Mesa.S.cena.id === ${js(galpao)} && ${estadoDaConfig}.titulo === 'Configurar: O galpão' && ${estadoDaConfig}.tamanho === '50'`);
      const menuVendo = await direito(galpao);
      await noMenu('Fixar no alto da tela');
      const fixou = await ate(edge, `(Mesa.S.cenas.find(item => item.id === ${js(galpao)}) || {}).fixada && !!document.querySelector('#barra-cenas [data-cena="${galpao}"]')`);
      await direito(galpao);
      await noMenu('Abrir para os jogadores');
      const abriu = await ate(edge, `Mesa.S.cenaAtiva === ${js(galpao)} && !!document.querySelector('#cena-painel [data-cena-linha="${galpao}"] .cena-selo')`) && await ate(edgeAna, `Mesa.S.cena && Mesa.S.cena.id === ${js(galpao)}`);
      await op('cena.ativar', { cena });
      await ate(edge, `Mesa.S.cenaAtiva === ${js(cena)} && Mesa.S.cena.id === ${js(cena)}`);
      await ate(edgeAna, `Mesa.S.cena && Mesa.S.cena.id === ${js(cena)}`);
      await direito(galpao);
      await noMenu('Apagar a cena');
      const apagou = await ate(edge, `!Mesa.S.cenas.some(item => item.id === ${js(galpao)}) && !document.querySelector('#cena-painel [data-cena-linha="${galpao}"]')`);
      await edge.evaluate(`(() => { window.confirm = window.__confirmar; Mesa.janelas.fechar('cena-config'); return true; })()`);
      const ok = !antes.formulario && antes.cartoes === antes.cenas && antes.vendo.join() === cena && antes.selos.join() === cena && !antes.abrir.length
        && comMapa[0] && !comMapa[1] && comMapa[2] === 'nova-nome' && semArquivo && !semMapa[0] && semMapa[1] && semMapa[2] && criou && Boolean(galpao)
        && depois.cartoes === 2 && depois.arrastaveis === 2 && busca.join('|') === `${galpao}|${cena}|${cena},${galpao}` && depois.alturas.every(h => h >= 98 && h <= 104) && depois.vendo.join() === galpao && depois.selos.join() === cena && depois.abrir.join() === galpao
        && basico && basico.titulo === 'Configurar: O galpão' && basico.abas === 'Básico*,Grade,Luz e visão,Névoa,Som,Andares' && basico.paginas === 'basico' && basico.rodape && basico.nome === 'O galpão'
        && previa === 50 && salvou && naGrade.paginas === 'grade' && naGrade.tamanho === '50' && naGrade.rodape && naNevoa.paginas === 'nevoa' && !naNevoa.rodape && !naNevoa.revelar && nevoou && seguiu
        && ['Ver a cena (só você)', 'Abrir para os jogadores', 'Configurar', 'Fixar no alto da tela', 'Apagar a cena'].every(nome => menuDoGalpao.includes(nome)) && configurou && !menuVendo.includes('Ver a cena (só você)')
        && fixou && abriu && apagou;
      return [ok, `antes ${JSON.stringify(antes)} · criar ${JSON.stringify(comMapa)} sem arquivo ${semArquivo} sem mapa ${JSON.stringify(semMapa)} criou ${criou} · depois ${JSON.stringify(depois)} · busca ${busca.join('|')} · config ${JSON.stringify(basico)} prévia ${previa} salvou ${salvou} ${JSON.stringify(naGrade)} névoa ${JSON.stringify(naNevoa)} ${nevoou} seguiu ${seguiu} · menu ${JSON.stringify(menuDoGalpao)} configurou ${configurou} vendo ${JSON.stringify(menuVendo)} · fixou ${fixou} abriu ${abriu} apagou ${apagou}`];
    });

    // ---------------- 13. O token como a Token Config do Foundry ----------------
    await r.passo('o token como a Token Config do Foundry: a engrenagem do cartão abre a janela com Identidade, Aparência, Visão e Luz; o Salvar manda o nome, o HP máximo, o escondido, a nota, o tamanho, a cor, a visão e a luz e fecha; o Cancelar não muda nada; o ⋯ do HUD abre a mesma janela; o token que sai fecha a dele; o cartão enxuto e a jogadora sem a engrenagem', async () => {
      await edge.evaluate(`(() => { for (const chave of Mesa.janelas.chaves()) Mesa.janelas.fechar(chave); Mesa.selecionar(${js(tCapanga)}); Mesa.abrirCartaoNaBarra(); return true; })()`);
      await ate(edge, `!!document.querySelector('#cartao [data-cartao="configurar"]')`);
      const cartao = await edge.evaluate(`(() => { const c = document.querySelector('#cartao'); const mais = c.querySelector('details.cartao-mais'); return { velhos: c.querySelectorAll('[data-ap], [data-cartao-notas], details.aparencia').length, mais: !!mais && !mais.open,
        noMais: mais ? [...mais.querySelectorAll('[data-cartao]')].map(b => b.dataset.cartao).join() : '', aMostra: [...c.querySelectorAll(':scope > .cartao-acoes [data-cartao]')].map(b => b.dataset.cartao).join() }; })()`);
      const daJanela = `.janela[data-chave="token-config:${tCapanga}"]`;
      await clicar(edge, '#cartao [data-cartao="configurar"]');
      await ate(edge, `!!document.querySelector('${daJanela} [data-tc="nome"]')`);
      const estado = `(() => { const j = document.querySelector('${daJanela}'); if (!j) return null; return { titulo: j.querySelector('.janela-titulo').textContent, abas: [...j.querySelectorAll('[data-tc-aba]')].map(b => b.textContent + (b.getAttribute('aria-selected') === 'true' ? '*' : '')).join(','), paginas: [...j.querySelectorAll('[data-tc-pagina]')].filter(p => !p.hidden).map(p => p.dataset.tcPagina).join() }; })()`;
      const nomeAntes = await edge.evaluate(`Mesa.S.tokens.get(${js(tCapanga)}).nome`);
      const maxAntes = await edge.evaluate(`Mesa.S.tokens.get(${js(tCapanga)}).hp.max`);
      const inicio = await edge.evaluate(estado);
      const por = (campo, valor) => edge.evaluate(`(() => { const el = document.querySelector('${daJanela} [data-tc="${campo}"]'); if (el.type === 'checkbox') el.checked = ${js(valor)}; else el.value = ${js(valor)}; return true; })()`);
      await por('nome', 'Capanga ferido');
      await por('hp-max', String(maxAntes + 5));
      await por('escondido', true);
      await por('notas', 'Tem a chave do cofre');
      await clicar(edge, `${daJanela} [data-tc-aba="aparencia"]`);
      const naAparencia = await edge.evaluate(estado);
      await por('tamanho', '2');
      await por('cor', '#ff8800');
      await clicar(edge, `${daJanela} [data-tc-aba="visao"]`);
      await por('alcance', '12');
      await por('modo', 'escuro');
      await clicar(edge, `${daJanela} [data-tc-aba="luz"]`);
      await clicar(edge, `${daJanela} [data-tc-luz="6,12"]`);
      const luzNoCampo = await edge.evaluate(`[document.querySelector('${daJanela} [data-tc="claro"]').value, document.querySelector('${daJanela} [data-tc="penumbra"]').value].join()`);
      const naLuz = await edge.evaluate(estado);
      await edge.shot('token-config');
      await clicar(edge, `${daJanela} [data-tc-salvar]`);
      const salvou = await ate(edge, `(t => t.nome === 'Capanga ferido' && t.hp.max === ${maxAntes + 5} && t.hp.atual <= t.hp.max && t.escondido === true && t.notas === 'Tem a chave do cofre' && t.tamanho === 2 && t.cor === '#ff8800' && t.alcance === 12 && t.visao.modo === 'escuro' && t.luz.claro === 6 && t.luz.penumbra === 12)(Mesa.S.tokens.get(${js(tCapanga)})) && !document.querySelector('${daJanela}')`);
      const nota = await ate(edge, `(document.querySelector('#cartao .cartao-nota') || {}).textContent === 'Tem a chave do cofre'`, 3000);
      // O Cancelar fecha sem mudar.
      await clicar(edge, '#cartao [data-cartao="configurar"]');
      await ate(edge, `!!document.querySelector('${daJanela} [data-tc="nome"]')`);
      await por('nome', 'Outro nome');
      await clicar(edge, `${daJanela} [data-tc-cancelar]`);
      await esperar(500);
      const cancelou = await edge.evaluate(`!document.querySelector('${daJanela}') && Mesa.S.tokens.get(${js(tCapanga)}).nome === 'Capanga ferido'`);
      // O ⋯ do HUD: o Configurar o token… abre a mesma janela.
      await edge.evaluate(`(() => { Mesa.selecionar(${js(tCapanga)}); Mesa.abrirHud(${js(tCapanga)}); return true; })()`);
      await ate(edge, `!document.querySelector('#hud').hidden && !!document.querySelector('#hud [data-gesto="menu"]')`);
      await clicar(edge, '#hud [data-gesto="menu"]');
      const doMenu = `[...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].map(b => (b.querySelector('span') || b).textContent.trim())`;
      await ate(edge, `${doMenu}.includes('Configurar o token…')`, 3000);
      await edge.evaluate(`(() => { const b = [...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].find(item => (item.querySelector('span') || item).textContent.trim() === 'Configurar o token…'); if (b) b.click(); return !!b; })()`);
      const peloHud = await ate(edge, `!!document.querySelector('${daJanela} [data-tc="nome"]') && document.querySelector('${daJanela} [data-tc="nome"]').value === 'Capanga ferido'`, 3000);
      await clicar(edge, `${daJanela} [data-tc-cancelar]`);
      // O token que sai da cena fecha a janela dele.
      const { resultado: { token: tLivre } } = await op('token.criar', { cena, livre: { nome: 'Drone', hp: 10 }, ...no(14, 6) });
      await ate(edge, `Mesa.S.tokens.has(${js(tLivre)})`);
      await edge.evaluate(`Mesa.abrirConfigToken(${js(tLivre)})`);
      const abriuLivre = await ate(edge, `!!document.querySelector('.janela[data-chave="token-config:${tLivre}"]')`, 3000);
      await op('token.apagar', { token: tLivre });
      const fechouLivre = await ate(edge, `!Mesa.S.tokens.has(${js(tLivre)}) && !document.querySelector('.janela[data-chave="token-config:${tLivre}"]')`);
      // A jogadora: o cartão do token dela sem a engrenagem.
      await edgeAna.evaluate(`(() => { Mesa.selecionar(${js(tVex)}); Mesa.abrirCartaoNaBarra(); return true; })()`);
      await ate(edgeAna, `!!document.querySelector('#cartao [data-cartao="atacar"]')`);
      const daAna = await edgeAna.evaluate(`!document.querySelector('#cartao [data-cartao="configurar"]') && !document.querySelector('#cartao details.cartao-mais')`);
      await op('token.editar', { token: tCapanga, nome: nomeAntes, escondido: false });
      const ok = cartao.velhos === 0 && cartao.mais && /apagar/.test(cartao.noMais) && /morto/.test(cartao.noMais) && !/apagar|morto/.test(cartao.aMostra) && /esconder/.test(cartao.aMostra)
        && inicio && inicio.titulo === `Token: ${nomeAntes}` && inicio.abas === 'Identidade*,Aparência,Visão,Luz' && inicio.paginas === 'identidade' && naAparencia.paginas === 'aparencia' && naLuz.paginas === 'luz' && naLuz.abas.includes('Luz*')
        && luzNoCampo === '6,12' && salvou && nota && cancelou && peloHud && abriuLivre && fechouLivre && daAna;
      return [ok, `cartão ${JSON.stringify(cartao)} · janela ${JSON.stringify(inicio)} ${JSON.stringify(naAparencia)} ${JSON.stringify(naLuz)} luz ${luzNoCampo} · salvou ${salvou} nota ${nota} · cancelou ${cancelou} · pelo HUD ${peloHud} · o livre ${abriuLivre}/${fechouLivre} · a Ana ${daAna}`];
    });

    // ---------------- 14. O Combate como o Combat Tracker do Foundry ----------------
    await r.passo('o Combate como o Combat Tracker do Foundry: vazio, só o Começar combate; com combate, a ordem com o olho e a caveira do mestre (que aparecem com o mouse) e o pé com ◀, Próximo ▶ e o parar; o botão direito na linha tira do combate; a jogadora vê só a ordem', async () => {
      await edge.evaluate(`(() => { for (const chave of Mesa.janelas.chaves()) Mesa.janelas.fechar(chave); window.__confirmar = window.confirm; window.confirm = () => true; Mesa.abrirAba('combate'); return true; })()`);
      await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
      if (await edge.evaluate('!!Mesa.S.combate')) await op('combate.encerrar');
      await ate(edge, `!Mesa.S.combate && !!document.querySelector('#combate [data-combate="iniciar"]')`);
      const vazio = await edge.evaluate(`({ vazio: !!document.querySelector('#combate .combate-vazio [data-combate="iniciar"]'), ordem: !!document.querySelector('#combate .ordem'), botoes: document.querySelectorAll('#combate button').length })`);
      await clicar(edge, '#combate [data-combate="iniciar"]');
      await ate(edge, `!!Mesa.S.combate && document.querySelectorAll('#combate .ordem [data-token]').length === Mesa.S.combate.ordem.length && !!document.querySelector(${js(`#combate .ordem [data-token="${tCapanga}"]`)})`);
      await esperar(300);
      const daLinha = `#combate .ordem [data-token="${tCapanga}"]`;
      const ordem = await edge.evaluate(`(() => { const linhas = [...document.querySelectorAll('#combate .ordem [data-token]')]; const rodape = document.querySelector('#combate .combate-rodape'); return {
        linhas: linhas.length, tirar: document.querySelectorAll('#combate .tirar, #combate [data-combate="remover"]').length, controles: linhas.every(li => li.querySelector('[data-combate="olho"]') && li.querySelector('[data-combate="morto"]')),
        escondidos: linhas.filter(li => getComputedStyle(li.querySelector('.ordem-ctl')).opacity === '0').length, alturas: linhas.map(li => Math.round(li.getBoundingClientRect().height)),
        rodape: rodape ? [...rodape.querySelectorAll('[data-combate]')].map(b => b.dataset.combate).join() : '', velhas: document.querySelectorAll('#combate .combate-acoes').length }; })()`);
      await edge.shot('combate-foundry');
      // O olho e a caveira na linha do capanga, indo e voltando.
      const doCapanga = `(Mesa.S.combate.ordem.find(item => item.token === ${js(tCapanga)}) || {})`;
      await clicar(edge, `${daLinha} [data-combate="olho"]`);
      const escondeu = await ate(edge, `${doCapanga}.escondido === true && Mesa.S.tokens.get(${js(tCapanga)}).escondido === true && document.querySelector(${js(`${daLinha} [data-combate="olho"]`)}).getAttribute('aria-pressed') === 'true'`);
      await clicar(edge, `${daLinha} [data-combate="olho"]`);
      const mostrou = await ate(edge, `!${doCapanga}.escondido && !Mesa.S.tokens.get(${js(tCapanga)}).escondido`);
      await clicar(edge, `${daLinha} [data-combate="morto"]`);
      const morreu = await ate(edge, `${doCapanga}.morto === true && document.querySelector(${js(daLinha)}).classList.contains('morto')`);
      await clicar(edge, `${daLinha} [data-combate="morto"]`);
      const viveu = await ate(edge, `!${doCapanga}.morto && !document.querySelector(${js(daLinha)}).classList.contains('morto')`);
      // O pé: o Próximo passa a vez e o ◀ volta.
      const vez = await edge.evaluate('Mesa.S.combate.vez');
      await clicar(edge, '#combate [data-combate="proximo"]');
      const passou = await ate(edge, `Mesa.S.combate.vez !== ${js(vez)}`);
      await clicar(edge, '#combate [data-combate="anterior"]');
      const voltou = await ate(edge, `Mesa.S.combate.vez === ${js(vez)}`);
      // A jogadora: a ordem, sem os controles do mestre nem o pé.
      await edgeAna.evaluate(`Mesa.abrirAba('combate')`);
      await ate(edgeAna, `!!document.querySelector('#combate .ordem [data-token]')`);
      const daAna = await edgeAna.evaluate(`({ ini: document.querySelectorAll('#combate .ordem .ini').length, controles: document.querySelectorAll('#combate .ordem-ctl, #combate [data-iniciativa]').length, rodape: !!document.querySelector('#combate .combate-rodape') })`);
      // O botão direito (o mouse de verdade) na linha do capanga: o menu, e o Tirar do combate.
      const ponto = await edge.evaluate(`(() => { const r = document.querySelector(${js(daLinha)}).getBoundingClientRect(); return { x: Math.round(r.left + 60), y: Math.round(r.top + r.height / 2) }; })()`);
      await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ponto.x, y: ponto.y });
      await edge.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'right', buttons: 2, clickCount: 1 });
      await edge.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'right', buttons: 0, clickCount: 1 });
      const doMenu = `[...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].map(b => (b.querySelector('span') || b).textContent.trim())`;
      await ate(edge, `${doMenu}.length > 0`, 3000);
      const menu = await edge.evaluate(doMenu);
      await edge.evaluate(`(() => { const b = [...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].find(item => (item.querySelector('span') || item).textContent.trim() === 'Tirar do combate'); if (b) b.click(); return !!b; })()`);
      const tirou = await ate(edge, `!!Mesa.S.combate && !Mesa.S.combate.ordem.some(item => item.token === ${js(tCapanga)}) && !document.querySelector(${js(daLinha)})`);
      // O parar encerra, e a aba volta vazia.
      await clicar(edge, '#combate [data-combate="encerrar"]');
      const encerrou = await ate(edge, `!Mesa.S.combate && !!document.querySelector('#combate .combate-vazio [data-combate="iniciar"]')`);
      await edge.evaluate(`(() => { window.confirm = window.__confirmar; return true; })()`);
      const ok = vazio.vazio && !vazio.ordem && vazio.botoes === 1 && ordem.linhas >= 2 && ordem.tirar === 0 && ordem.controles && ordem.escondidos === ordem.linhas && ordem.alturas.every(h => h >= 44)
        && ordem.rodape === 'anterior,proximo,encerrar' && ordem.velhas === 0 && escondeu && mostrou && morreu && viveu && passou && voltou
        && daAna.ini >= 2 && daAna.controles === 0 && !daAna.rodape && ['Ir até o token', 'Esconder dos jogadores', 'Marcar morto', 'Tirar do combate'].every(nome => menu.includes(nome)) && tirou && encerrou;
      return [ok, `vazio ${JSON.stringify(vazio)} · ordem ${JSON.stringify(ordem)} · olho ${escondeu}/${mostrou} · morto ${morreu}/${viveu} · vez ${passou}/${voltou} · a Ana ${JSON.stringify(daAna)} · menu ${JSON.stringify(menu)} tirou ${tirou} · encerrou ${encerrou}`];
    });

    // ---------------- 15. O Áudio como as Playlists do Foundry ----------------
    await r.passo('o Áudio como as Playlists do Foundry: o Criar playlist numa janela, a busca, o Tocando agora só com o canal que toca, o ▶ que vira ■, o botão direito e o ⋯ (repetir, mover, configurar, apagar) e as janelas Configurar; a jogadora vê só o que toca', async () => {
      await edge.evaluate(`(() => { for (const chave of Mesa.janelas.chaves()) Mesa.janelas.fechar(chave); window.__confirmar = window.confirm; window.confirm = () => true; Mesa.abrirAba('audio'); return true; })()`);
      for (const canal of ['musica', 'ambiente']) if (await edge.evaluate(`!!(Mesa.S.audio && Mesa.S.audio.canais && Mesa.S.audio.canais[${js(canal)}])`)) await op('audio.parar', { canal });
      await ate(edge, `!!document.querySelector('#audio-painel .audio-nada') && !!document.querySelector('#audio-painel [data-audio-criar]')`);
      const vazio = await edge.evaluate(`({ nada: !!document.querySelector('#audio-painel .audio-agora .audio-nada'), canais: document.querySelectorAll('#audio-painel .canal').length, pararTudo: document.querySelector('#audio-painel [data-audio-parar-tudo]').disabled, velhos: document.querySelectorAll('#audio-painel #nova-playlist, #audio-painel [data-faixa-abrir], #audio-painel [data-playlist-canal]').length })`);
      // O Criar playlist abre a janela; o Criar fecha e deixa a playlist aberta.
      await clicar(edge, '#audio-painel [data-audio-criar]');
      await ate(edge, `Mesa.janelas.aberta('criar-playlist') && !!document.querySelector('#nova-playlist')`);
      await edge.evaluate(`(() => { document.querySelector('#nova-playlist').value = 'Tiroteio J'; return true; })()`);
      await clicar(edge, '[data-nova-playlist]');
      const criou = await ate(edge, `!Mesa.janelas.aberta('criar-playlist') && Mesa.S.audio.playlists.some(item => item.nome === 'Tiroteio J')`);
      const pl1 = await edge.evaluate(`Mesa.S.audio.playlists.find(item => item.nome === 'Tiroteio J').id`);
      const { resultado: { playlist: pl2 } } = await op('audio.playlist.criar', { nome: 'Chuva J', canal: 'ambiente' });
      const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.from([3, 0, 0, 0, 0, 0, 10]), Buffer.alloc(2000, 0x55)]);
      const envio = await fetch(`${doMestre}/api/mesa/midia?campanha=morana`, { method: 'POST', headers: { 'Content-Type': 'audio/mpeg', cookie }, body: MP3 });
      const { midia } = await envio.json();
      const { resultado: { faixas: [rajada, fuga] } } = await op('audio.faixa.criar', { playlist: pl1, faixas: [{ midia, nome: 'Rajada' }, { midia, nome: 'Fuga' }] });
      const { resultado: { faixas: [garoa] } } = await op('audio.faixa.criar', { playlist: pl2, faixas: [{ midia, nome: 'Garoa' }] });
      const doPl = id => `document.querySelector('#audio-painel details[data-playlist="${id}"]')`;
      await ate(edge, `${doPl(pl1)} && ${doPl(pl1)}.open && ${doPl(pl1)}.querySelectorAll('[data-faixa-linha]').length === 2 && !!${doPl(pl2)}`);
      const aberta = await edge.evaluate(`({ pl1: ${doPl(pl1)}.open, pl2: ${doPl(pl2)}.open })`);
      // A busca pela música: a outra playlist some e a da música abre só com ela; sem busca, volta como estava.
      const buscar = texto => edge.evaluate(`(() => { const campo = document.querySelector('#audio-busca'); campo.value = ${js(texto)}; campo.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      await buscar('garoa');
      await esperar(150);
      const busca = await edge.evaluate(`({ pl1: ${doPl(pl1)}.closest('li').hidden, pl2: ${doPl(pl2)}.closest('li').hidden, aberta: ${doPl(pl2)}.open, garoa: !${doPl(pl2)}.querySelector('[data-faixa-linha="${garoa}"]').hidden })`);
      await buscar('');
      await esperar(150);
      const semBusca = await edge.evaluate(`({ pl1: ${doPl(pl1)}.closest('li').hidden, pl2: ${doPl(pl2)}.open, guardou: Mesa.S.playlistsAbertas.has(${js(pl2)}) })`);
      // O ▶ da música toca: o Tocando agora só com a Música; a música e a playlist marcadas, com o ■.
      await clicar(edge, `#audio-painel [data-tocar-faixa="${rajada}"]`);
      await ate(edge, `!!Mesa.S.audio.canais.musica && Mesa.S.audio.canais.musica.faixa.id === ${js(rajada)} && !!document.querySelector('#audio-painel .audio-agora .canal[data-canal="musica"]')`);
      await esperar(200);
      const tocando = await edge.evaluate(`(() => { const canal = document.querySelector('#audio-painel .canal[data-canal="musica"]'); const li = document.querySelector('#audio-painel [data-faixa-linha="${rajada}"]'); return {
        canais: document.querySelectorAll('#audio-painel .audio-agora .canal').length, nada: !!document.querySelector('#audio-painel .audio-nada'), botoes: [...canal.querySelectorAll('[data-audio]')].map(b => b.dataset.audio).join(), volume: !!canal.querySelector('[data-volume="musica"]'),
        faixa: li.classList.contains('tocando') && !!li.querySelector('.musica-tocar.parar'), playlist: ${doPl(pl1)}.closest('li').classList.contains('tocando') && !!${doPl(pl1)}.querySelector('summary .pl-tocar.parar'), pararTudo: !document.querySelector('#audio-painel [data-audio-parar-tudo]').disabled }; })()`);
      await edge.shot('audio-foundry');
      await clicar(edge, '#audio-painel .canal[data-canal="musica"] [data-audio="pausar"]');
      const pausou = await ate(edge, `Mesa.S.audio.canais.musica.pausa !== null && !!document.querySelector('#audio-painel .canal.pausada [data-audio="continuar"]')`);
      // A jogadora: o que toca e o volume dela, sem os botões do mestre nem as playlists.
      await edgeAna.evaluate(`Mesa.abrirAba('audio')`);
      await ate(edgeAna, `!!document.querySelector('#audio-painel .audio-agora .canal[data-canal="musica"]')`);
      const daAna = await edgeAna.evaluate(`({ volume: !!document.querySelector('#audio-painel [data-volume="musica"]'), mestre: document.querySelectorAll('#audio-painel .canal-bts, #audio-painel .dir-topo, #audio-painel .audio-lista').length })`);
      // O botão direito (o mouse de verdade) na Fuga: o menu, e o Repetir.
      const doMenu = `[...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].map(b => (b.querySelector('span') || b).textContent.trim())`;
      const noMenu = async nome => { await ate(edge, `${doMenu}.includes(${js(nome)})`, 3000); return edge.evaluate(`(() => { const b = [...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].find(item => (item.querySelector('span') || item).textContent.trim() === ${js(nome)}); if (b) b.click(); return !!b; })()`); };
      const direito = async seletor => {
        const ponto = await edge.evaluate(`(() => { const r = document.querySelector(${js(seletor)}).getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
        await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ponto.x, y: ponto.y });
        await edge.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'right', buttons: 2, clickCount: 1 });
        await edge.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'right', buttons: 0, clickCount: 1 });
        await ate(edge, `${doMenu}.length > 0`, 3000);
        return edge.evaluate(doMenu);
      };
      const faixa = id => `(Mesa.S.audio.playlists.flatMap(item => item.faixas).find(item => item.id === ${js(id)}) || {})`;
      const menuFaixa = await direito(`#audio-painel [data-faixa-linha="${fuga}"] .musica-nome`);
      await noMenu('Repetir esta música');
      const repetiu = await ate(edge, `${faixa(fuga)}.repetir === true`);
      // O ⋯ da Fuga: Mover para ▸ Chuva J.
      await clicar(edge, `#audio-painel [data-faixa-menu="${fuga}"]`);
      await noMenu('Mover para');
      await noMenu('Chuva J');
      const moveu = await ate(edge, `Mesa.S.audio.playlists.find(item => item.id === ${js(pl2)}).faixas.some(item => item.id === ${js(fuga)}) && !!${doPl(pl2)}.querySelector('[data-faixa-linha="${fuga}"]')`);
      // O ⋯ da Rajada: Configurar…; o Salvar grava o nome, o volume e o repetir de uma vez e fecha.
      await clicar(edge, `#audio-painel [data-faixa-menu="${rajada}"]`);
      await noMenu('Configurar…');
      await ate(edge, `Mesa.janelas.aberta(${js(`faixa-config:${rajada}`)}) && !!document.querySelector('[data-fc="nome"]')`);
      const tituloFaixa = await edge.evaluate(`document.querySelector('.janela[data-tipo="faixa-config"] .janela-titulo').textContent`);
      await edge.evaluate(`(() => { document.querySelector('[data-fc="nome"]').value = 'Rajada 2'; document.querySelector('[data-fc="volume"]').value = '0.4'; document.querySelector('[data-fc="repetir"]').checked = true; return true; })()`);
      await clicar(edge, '[data-fc-salvar]');
      const salvouFaixa = await ate(edge, `${faixa(rajada)}.nome === 'Rajada 2' && Math.abs(${faixa(rajada)}.volume - 0.4) < 0.01 && ${faixa(rajada)}.repetir === true && !Mesa.janelas.aberta(${js(`faixa-config:${rajada}`)})`);
      // O botão direito na playlist: Parar (ela toca), Configurar… e Apagar; o Cancelar não muda nada; o Salvar grava.
      const menuPlaylist = await direito(`#audio-painel [data-playlist-linha="${pl1}"] .info`);
      await noMenu('Configurar…');
      const chavePl = `playlist-config:${pl1}`;
      await ate(edge, `Mesa.janelas.aberta(${js(chavePl)}) && !!document.querySelector('[data-pc="modo"]')`);
      await edge.evaluate(`(() => { document.querySelector('[data-pc="nome"]').value = 'Não salva'; return true; })()`);
      await clicar(edge, '[data-pc-cancelar]');
      // Um Cancelar que salvasse mandaria o nome ao servidor: espera a volta dele antes de conferir.
      const cancelou = await ate(edge, `!Mesa.janelas.aberta(${js(chavePl)})`) && await esperar(1000).then(() => true) && await edge.evaluate(`Mesa.S.audio.playlists.find(item => item.id === ${js(pl1)}).nome === 'Tiroteio J'`);
      await clicar(edge, `#audio-painel [data-playlist-menu="${pl1}"]`);
      await noMenu('Configurar…');
      await ate(edge, `Mesa.janelas.aberta(${js(chavePl)}) && !!document.querySelector('[data-pc="modo"]')`);
      await edge.evaluate(`(() => { document.querySelector('[data-pc="nome"]').value = 'Tiroteio K'; document.querySelector('[data-pc="modo"]').value = 'aleatorio'; document.querySelector('[data-pc="repetir"]').checked = true; return true; })()`);
      await clicar(edge, '[data-pc-salvar]');
      const doPl1 = `(Mesa.S.audio.playlists.find(item => item.id === ${js(pl1)}) || {})`;
      const salvouPl = await ate(edge, `${doPl1}.nome === 'Tiroteio K' && ${doPl1}.modo === 'aleatorio' && ${doPl1}.repetir === true && !Mesa.janelas.aberta(${js(chavePl)})`);
      // O Parar tudo; depois, apagar a Chuva J com a janela da Garoa aberta: a janela fecha junto.
      await clicar(edge, '#audio-painel [data-audio-parar-tudo]');
      const parou = await ate(edge, `!Mesa.S.audio.canais.musica && !Mesa.S.audio.canais.ambiente && !!document.querySelector('#audio-painel .audio-nada')`);
      await clicar(edge, `#audio-painel [data-faixa-menu="${garoa}"]`);
      await noMenu('Configurar…');
      const abriuGaroa = await ate(edge, `Mesa.janelas.aberta(${js(`faixa-config:${garoa}`)})`);
      await clicar(edge, `#audio-painel [data-playlist-menu="${pl2}"]`);
      await noMenu('Apagar a playlist');
      const apagou = await ate(edge, `!Mesa.S.audio.playlists.some(item => item.id === ${js(pl2)}) && !${doPl(pl2)} && !Mesa.janelas.aberta(${js(`faixa-config:${garoa}`)})`);
      await op('audio.playlist.apagar', { playlist: pl1 });
      await edge.evaluate(`(() => { window.confirm = window.__confirmar; return true; })()`);
      // Cada checagem com nome: o relatório diz quais falharam (a linha inteira não cabe nele).
      const checagens = {
        vazio: vazio.nada && vazio.canais === 0 && vazio.pararTudo && vazio.velhos === 0, criou, aberta: aberta.pl1 && !aberta.pl2,
        busca: busca.pl1 && !busca.pl2 && busca.aberta && busca.garoa, semBusca: !semBusca.pl1 && !semBusca.pl2 && !semBusca.guardou,
        tocando: tocando.canais === 1 && !tocando.nada && tocando.botoes === 'pausar,proxima,parar' && tocando.volume && tocando.faixa && tocando.playlist && tocando.pararTudo, pausou,
        daAna: daAna.volume && daAna.mestre === 0,
        menuFaixa: ['Tocar para todos', 'Repetir esta música', 'Para cima', 'Mover para', 'Configurar…', 'Tirar da playlist'].every(nome => menuFaixa.includes(nome)) && !menuFaixa.includes('Para baixo'), repetiu, moveu,
        tituloFaixa: tituloFaixa === 'Música: Rajada', salvouFaixa, menuPlaylist: ['Parar', 'Configurar…', 'Apagar a playlist'].every(nome => menuPlaylist.includes(nome)), cancelou, salvouPl, parou, abriuGaroa, apagou
      };
      const falhas = Object.keys(checagens).filter(nome => !checagens[nome]);
      return [!falhas.length, `${falhas.length ? `falharam: ${falhas.join(', ')} · ` : ''}tocando ${JSON.stringify(tocando)} · a Ana ${JSON.stringify(daAna)} · menu da música ${JSON.stringify(menuFaixa)} · ${tituloFaixa} · menu da playlist ${JSON.stringify(menuPlaylist)}`];
    });

    // ---------------- 16. A NET e o Diário como os diretórios do Foundry ----------------
    await r.passo('a NET e o Diário como os diretórios do Foundry: Nova e Gerar (numa janela) no alto da NET, a arquitetura que abre o editor e o botão direito (Editar, Duplicar, Apagar); Nova entrada e a busca no alto do Diário, o botão direito na pasta (renomear, entrada nova aqui) e na entrada, e o leitor com o olho, o Editar e o ⋯', async () => {
      await edge.evaluate(`(() => { for (const chave of Mesa.janelas.chaves()) Mesa.janelas.fechar(chave); window.__confirmar = window.confirm; window.confirm = () => true; window.__perguntar = window.prompt; Mesa.abrirAba('net'); return true; })()`);
      const doMenu = `[...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].map(b => (b.querySelector('span') || b).textContent.trim())`;
      const noMenu = async nome => { await ate(edge, `${doMenu}.includes(${js(nome)})`, 3000); return edge.evaluate(`(() => { const b = [...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].find(item => (item.querySelector('span') || item).textContent.trim() === ${js(nome)}); if (b) b.click(); return !!b; })()`); };
      const direito = async seletor => {
        const ponto = await edge.evaluate(`(() => { const r = document.querySelector(${js(seletor)}).getBoundingClientRect(); return { x: Math.round(r.left + Math.min(60, r.width / 2)), y: Math.round(r.top + r.height / 2) }; })()`);
        await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ponto.x, y: ponto.y });
        await edge.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'right', buttons: 2, clickCount: 1 });
        await edge.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'right', buttons: 0, clickCount: 1 });
        await ate(edge, `${doMenu}.length > 0`, 3000);
        return edge.evaluate(doMenu);
      };
      // ---- A NET ----
      for (const arq of await edge.evaluate('Mesa.S.arquiteturas.map(item => item.id)')) await op('arquitetura.apagar', { id: arq });
      await ate(edge, `!Mesa.S.arquiteturas.length && !!document.querySelector('#net-painel .dir-dica')`);
      const netVazia = await edge.evaluate(`({ nova: !!document.querySelector('#net-painel .dir-topo [data-arq-nova]'), gerar: !!document.querySelector('#net-painel .dir-topo [data-arq-gerar-abrir]'), soltos: document.querySelectorAll('#net-painel [data-arq-dificuldade], #net-painel [data-arq-exemplo]').length, ninguem: !!document.querySelector('#net-runs .net-ninguem') })`);
      await clicar(edge, '#net-painel [data-arq-gerar-abrir]');
      await ate(edge, `Mesa.janelas.aberta('gerar-arquitetura') && !!document.querySelector('.janela [data-arq-dificuldade]')`);
      await clicar(edge, '.janela [data-arq-gerar]');
      const gerou = await ate(edge, `Mesa.S.arquiteturas.length === 1 && !Mesa.janelas.aberta('gerar-arquitetura') && !document.querySelector('#arq-janela').hidden`);
      const gerada = await edge.evaluate('(Mesa.S.arquiteturas[0] || {}).id');
      await clicar(edge, '#arq-janela [data-arq-fechar]');
      await clicar(edge, '#net-painel [data-arq-gerar-abrir]');
      await ate(edge, `Mesa.janelas.aberta('gerar-arquitetura') && !!document.querySelector('.janela [data-arq-exemplo]')`);
      await clicar(edge, '.janela [data-arq-por-exemplo]');
      const pos = await ate(edge, `Mesa.S.arquiteturas.length === 2 && !Mesa.janelas.aberta('gerar-arquitetura') && document.querySelectorAll('#net-painel .arq-lista [data-arq-linha]').length === 2`);
      const exemplo = await edge.evaluate(`Mesa.S.arquiteturas.find(item => item.id !== ${js(gerada)})`);
      const linhaDoExemplo = `#net-painel [data-arq-linha="${exemplo.id}"]`;
      const lista = await edge.evaluate(`({ editar: [...document.querySelectorAll('#net-painel button')].filter(b => b.textContent.trim() === 'Editar').length, alturas: [...document.querySelectorAll('#net-painel [data-arq-linha]')].map(li => Math.round(li.getBoundingClientRect().height)) })`);
      await clicar(edge, `${linhaDoExemplo} [data-arq-editar]`);
      const abriuEditor = await ate(edge, `!document.querySelector('#arq-janela').hidden && document.querySelector('#arq-janela-titulo').textContent === ${js(exemplo.nome)}`);
      await clicar(edge, '#arq-janela [data-arq-fechar]');
      await edge.shot('net-foundry');
      const menuArq = await direito(`${linhaDoExemplo} .dir-abrir`);
      await noMenu('Duplicar');
      const copia = `${exemplo.nome} (cópia)`.slice(0, 60);
      const duplicou = await ate(edge, `Mesa.S.arquiteturas.length === 3 && Mesa.S.arquiteturas.some(item => item.nome === ${js(copia)} && item.andares.length === ${exemplo.andares.length})`);
      const idCopia = await edge.evaluate(`(Mesa.S.arquiteturas.find(item => item.nome === ${js(copia)}) || {}).id`);
      await direito(`#net-painel [data-arq-linha="${idCopia}"] .dir-abrir`);
      await noMenu('Apagar a arquitetura');
      const apagouArq = await ate(edge, `Mesa.S.arquiteturas.length === 2 && !Mesa.S.arquiteturas.some(item => item.id === ${js(idCopia)}) && !document.querySelector('#net-painel [data-arq-linha="${idCopia}"]')`);
      for (const arq of await edge.evaluate('Mesa.S.arquiteturas.map(item => item.id)')) await op('arquitetura.apagar', { id: arq });

      // ---- O Diário ----
      const { resultado: { entrada: pista } } = await op('diario.salvar', { nome: 'Pista J', pasta: 'Sessão J', paginas: [{ nome: 'P1', tipo: 'texto', texto: '<p>Um</p>' }, { nome: 'P2', tipo: 'texto', texto: '<p>Dois</p>' }] });
      const { resultado: { entrada: solta } } = await op('diario.salvar', { nome: 'Solta J', paginas: [{ nome: 'Carta', tipo: 'texto', texto: '<p>Oi</p>' }] });
      await edge.evaluate(`Mesa.abrirAba('diario')`);
      await ate(edge, `!!document.querySelector('.aba-diario [data-diario-pasta-linha="Sessão J"]') && !!document.querySelector('.aba-diario [data-diario-linha="${solta}"]')`);
      const diarioLista = await edge.evaluate(`({ nova: !!document.querySelector('.aba-diario .dir-topo [data-diario-nova]'), busca: !!document.querySelector('.aba-diario .dir-topo #diario-busca'), lapis: document.querySelectorAll('.aba-diario .diario-renomear, .aba-diario [data-diario-renomear]').length, arraste: /Arraste uma entrada/.test(document.querySelector('.aba-diario').textContent) })`);
      const menuPasta = await direito('.aba-diario [data-diario-pasta-linha="Sessão J"]');
      await edge.evaluate(`(() => { window.prompt = () => 'Sessão K'; return true; })()`);
      await noMenu('Renomear a pasta…');
      const renomeou = await ate(edge, `!!document.querySelector('.aba-diario [data-diario-pasta-linha="Sessão K"]') && !document.querySelector('.aba-diario [data-diario-pasta-linha="Sessão J"]')`);
      await edge.evaluate(`(() => { window.prompt = window.__perguntar; return true; })()`);
      await direito('.aba-diario [data-diario-pasta-linha="Sessão K"]');
      await noMenu('Entrada nova aqui');
      const novaAqui = await ate(edge, `!!document.querySelector('.aba-diario .diario-editor') && document.querySelector('#diario-pasta').value === 'Sessão K'`);
      await clicar(edge, '.aba-diario [data-diario-cancelar]');
      await ate(edge, `!!document.querySelector('.aba-diario [data-diario-linha="${solta}"]')`);
      const menuEntrada = await direito(`.aba-diario [data-diario-linha="${solta}"]`);
      await noMenu('Mostrar a todos');
      const mostrou = await ate(edgeAna, `/Solta J/.test(document.querySelector('.aba-diario')?.textContent || '')`);
      // O Editar do menu (a entrada dentro da pasta): o editor com ela; sem salvar, o leitor dela.
      if (await edge.evaluate(`document.querySelector('.aba-diario [data-diario-pasta="Sessão K"]').getAttribute('aria-expanded') !== 'true'`)) await clicar(edge, '.aba-diario [data-diario-pasta="Sessão K"]');
      await ate(edge, `!!document.querySelector('.aba-diario [data-diario-linha="${pista}"]')`);
      await direito(`.aba-diario [data-diario-linha="${pista}"]`);
      await noMenu('Editar');
      const editou = await ate(edge, `!!document.querySelector('.aba-diario .diario-editor') && document.querySelector('#diario-nome').value === 'Pista J'`);
      await clicar(edge, '.aba-diario [data-diario-cancelar]');
      await ate(edge, `!!document.querySelector('.aba-diario .diario-leitor')`);
      const leitor = await edge.evaluate(`({ olho: !!document.querySelector('.aba-diario .diario-topo [data-diario-todos]'), editar: !!document.querySelector('.aba-diario .diario-topo [data-diario-editar]'), mais: !!document.querySelector('.aba-diario .diario-topo [data-diario-leitor-menu]'), apagar: document.querySelectorAll('.aba-diario [data-diario-apagar]').length, quem: document.querySelectorAll('.aba-diario .diario-quem-linha').length })`);
      await edge.shot('diario-foundry');
      await clicar(edge, '.aba-diario [data-diario-leitor-menu]');
      await ate(edge, `${doMenu}.length > 0`, 3000);
      const menuLeitor = await edge.evaluate(doMenu);
      await noMenu('Quem lê…');
      const quemLe = await ate(edge, `!!document.querySelector('.aba-diario .diario-quem[data-diario-quem="entrada"]')`);
      await clicar(edge, '.aba-diario [data-diario-quem-fechar]');
      await clicar(edge, '.aba-diario [data-diario-leitor-menu]');
      await noMenu('Apagar a entrada');
      const apagouEntrada = await ate(edge, `!document.querySelector('.aba-diario .diario-leitor') && !document.querySelector('.aba-diario [data-diario-linha="${pista}"]') && !!document.querySelector('.aba-diario .dir-topo')`);
      // A jogadora, na lista (o Mostrar a todos abriu a entrada na tela dela): o que o mestre mostrou, sem o alto do mestre.
      await edgeAna.evaluate(`(() => { const voltar = document.querySelector('.aba-diario [data-diario-voltar]'); if (voltar) voltar.click(); return true; })()`);
      await ate(edgeAna, `!!document.querySelector('.aba-diario [data-diario-linha="${solta}"]')`);
      const daAna = await edgeAna.evaluate(`({ topo: document.querySelectorAll('.aba-diario .dir-topo, .aba-diario [data-diario-nova]').length, lista: !!document.querySelector('.aba-diario [data-diario-linha="${solta}"]') && /O que o mestre mostrou/.test(document.querySelector('.aba-diario').textContent) })`);
      await op('diario.apagar', { entrada: solta });
      await edge.evaluate(`(() => { window.confirm = window.__confirmar; return true; })()`);
      const checagens = {
        netVazia: netVazia.nova && netVazia.gerar && netVazia.soltos === 0 && netVazia.ninguem, gerou, pos, lista: lista.editar === 0 && lista.alturas.every(h => h >= 40), abriuEditor,
        menuArq: ['Editar', 'Duplicar', 'Apagar a arquitetura'].every(nome => menuArq.includes(nome)), duplicou, apagouArq,
        diarioLista: diarioLista.nova && diarioLista.busca && diarioLista.lapis === 0 && !diarioLista.arraste,
        menuPasta: ['Entrada nova aqui', 'Renomear a pasta…'].every(nome => menuPasta.includes(nome)), renomeou, novaAqui,
        menuEntrada: ['Abrir', 'Mostrar a todos', 'Editar', 'Apagar a entrada'].every(nome => menuEntrada.includes(nome)), mostrou, editou,
        leitor: leitor.olho && leitor.editar && leitor.mais && leitor.apagar === 0 && leitor.quem === 2,
        menuLeitor: ['Quem lê…', 'Quem lê esta página…', 'Apagar a entrada'].every(nome => menuLeitor.includes(nome)), quemLe, apagouEntrada, daAna: daAna.topo === 0 && daAna.lista
      };
      const falhas = Object.keys(checagens).filter(nome => !checagens[nome]);
      return [!falhas.length, `${falhas.length ? `falharam: ${falhas.join(', ')} · ` : ''}a NET ${JSON.stringify(netVazia)} ${JSON.stringify(lista)} · menu ${JSON.stringify(menuArq)} · o Diário ${JSON.stringify(diarioLista)} · menus ${JSON.stringify(menuPasta)} ${JSON.stringify(menuEntrada)} ${JSON.stringify(menuLeitor)} · leitor ${JSON.stringify(leitor)}`];
    });
    // ---------------- 17. As pastas das cenas, como as do Foundry ----------------
    await r.passo('as pastas das cenas como as do Foundry: a pasta no alto da lista com as cenas dela e a contagem, que abre e fecha (e fica como estava), a busca que abre a pasta da cena achada, o botão direito na cena (Pasta ▸ uma pasta, nova ou tirar) e na pasta (cena nova aqui, renomear, desfazer)', async () => {
      await edge.evaluate(`(() => { for (const chave of Mesa.janelas.chaves()) Mesa.janelas.fechar(chave); window.__confirmar = window.confirm; window.confirm = () => true; window.__perguntar = window.prompt; Mesa.abrirAba('cena'); return true; })()`);
      const doMenu = `[...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].map(b => (b.querySelector('span') || b).textContent.trim())`;
      const noMenu = async nome => { await ate(edge, `${doMenu}.includes(${js(nome)})`, 3000); return edge.evaluate(`(() => { const b = [...document.querySelectorAll('.menu-token:not([hidden]) [data-linha]')].find(item => (item.querySelector('span') || item).textContent.trim() === ${js(nome)}); if (b) b.click(); return !!b; })()`); };
      const direito = async seletor => {
        const ponto = await edge.evaluate(`(() => { const el = document.querySelector(${js(seletor)}); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + Math.min(60, r.width / 2)), y: Math.round(r.top + r.height / 2) }; })()`);
        await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ponto.x, y: ponto.y });
        await edge.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'right', buttons: 2, clickCount: 1 });
        await edge.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'right', buttons: 0, clickCount: 1 });
        await ate(edge, `${doMenu}.length > 0`, 3000);
        return edge.evaluate(doMenu);
      };
      const pastaDe = id => edge.evaluate(`(Mesa.S.cenas.find(item => item.id === ${js(id)}) || {}).pasta || ''`);
      const um = (await op('cena.criar', { nome: 'Doca P1', pasta: 'Pasta T' })).resultado.cena;
      const dois = (await op('cena.criar', { nome: 'Doca P2', pasta: 'Pasta T' })).resultado.cena;
      const solta = (await op('cena.criar', { nome: 'Doca solta' })).resultado.cena;
      const daPasta = nome => `#cena-painel [data-cena-pasta=${js(nome)}]`;
      await ate(edge, `!!document.querySelector(${js(daPasta('Pasta T'))}) && !!document.querySelector('#cena-painel [data-cena-linha="${solta}"]')`);
      const naLista = await edge.evaluate(`(() => { const p = document.querySelector(${js(daPasta('Pasta T'))}).closest('.cena-pasta'); const ids = [...p.querySelectorAll('[data-cena-linha]')].map(li => li.dataset.cenaLinha); return { ids, conta: p.querySelector('small').textContent, soltaFora: !p.querySelector('[data-cena-linha="${solta}"]'), umaVez: [${js(um)}, ${js(dois)}, ${js(solta)}].every(id => document.querySelectorAll('#cena-painel [data-cena-linha="' + id + '"]').length === 1), primeiro: document.querySelector('#cena-painel .dir-corpo').firstElementChild.classList.contains('cena-pasta') }; })()`);
      // Abre e fecha; fechada, continua fechada quando a lista se redesenha.
      const fechada = `document.querySelector(${js(daPasta('Pasta T'))}).getAttribute('aria-expanded') === 'false' && document.querySelector(${js(daPasta('Pasta T'))}).closest('.cena-pasta').querySelector('.cena-lista').hidden`;
      await clicar(edge, daPasta('Pasta T'));
      const fechou = await ate(edge, fechada, 3000);
      await op('cena.fixar', { cena: solta, fixada: true });
      await ate(edge, `!!document.querySelector('#barra-cenas [data-cena="${solta}"]')`);
      const ficouFechada = await edge.evaluate(fechada);
      await clicar(edge, daPasta('Pasta T'));
      const abriu = await ate(edge, `!(${fechada})`, 3000);
      // A busca: a pasta da cena achada abre (mesmo fechada), a outra cena some, e a pasta sem nada achado também.
      await clicar(edge, daPasta('Pasta T'));
      await ate(edge, fechada, 3000);
      await edge.evaluate(`(() => { const campo = document.getElementById('cena-busca'); campo.value = 'Doca P2'; campo.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      const buscando = await edge.evaluate(`(() => { const p = document.querySelector(${js(daPasta('Pasta T'))}).closest('.cena-pasta'); const visivel = id => !document.querySelector('#cena-painel [data-cena-linha="' + id + '"]').hidden; return { pasta: !p.hidden && !p.querySelector('.cena-lista').hidden, um: visivel(${js(um)}), dois: visivel(${js(dois)}), solta: visivel(${js(solta)}) }; })()`);
      await edge.evaluate(`(() => { const campo = document.getElementById('cena-busca'); campo.value = 'Doca solta'; campo.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      const semAchar = await edge.evaluate(`document.querySelector(${js(daPasta('Pasta T'))}).closest('.cena-pasta').hidden`);
      await edge.evaluate(`(() => { const campo = document.getElementById('cena-busca'); campo.value = ''; campo.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      const voltouFechada = await edge.evaluate(fechada);
      await clicar(edge, daPasta('Pasta T'));
      await ate(edge, `!(${fechada})`, 3000);
      // O botão direito na cena solta: Pasta ▸ Pasta T; depois, Pasta ▸ Tirar da pasta.
      const menuDaCena = await direito(`#cena-painel [data-cena-linha="${solta}"]`);
      await noMenu('Pasta');
      await ate(edge, `${doMenu}.includes('Nova pasta…')`, 3000);
      const subMenu = await edge.evaluate(doMenu);
      await noMenu('Pasta T');
      const entrou = await ate(edge, `(Mesa.S.cenas.find(item => item.id === ${js(solta)}) || {}).pasta === 'Pasta T' && !!document.querySelector(${js(daPasta('Pasta T'))}).closest('.cena-pasta').querySelector('[data-cena-linha="${solta}"]')`);
      await direito(`#cena-painel [data-cena-linha="${solta}"]`);
      await noMenu('Pasta');
      await ate(edge, `${doMenu}.includes('Tirar da pasta')`, 3000);
      const subDentro = await edge.evaluate(doMenu);
      await noMenu('Tirar da pasta');
      const saiu = await ate(edge, `!(Mesa.S.cenas.find(item => item.id === ${js(solta)}) || {}).pasta`) && !(await pastaDe(solta));
      // Nova pasta… (o prompt responde Pasta N): a cena vai para uma pasta nova.
      await edge.evaluate(`(() => { window.prompt = () => 'Pasta N'; return true; })()`);
      await direito(`#cena-painel [data-cena-linha="${solta}"]`);
      await noMenu('Pasta');
      await noMenu('Nova pasta…');
      const novaPasta = await ate(edge, `(Mesa.S.cenas.find(item => item.id === ${js(solta)}) || {}).pasta === 'Pasta N' && !!document.querySelector(${js(daPasta('Pasta N'))})`);
      await op('cena.pasta', { cena: solta, pasta: '' });
      await ate(edge, `!document.querySelector(${js(daPasta('Pasta N'))})`);
      // O botão direito na pasta: Renomear (o prompt responde Pasta U), Cena nova aqui e Desfazer a pasta.
      const menuDaPasta = await direito(daPasta('Pasta T'));
      await edge.evaluate(`(() => { window.prompt = () => 'Pasta U'; return true; })()`);
      await noMenu('Renomear a pasta…');
      const renomeou = await ate(edge, `!!document.querySelector(${js(daPasta('Pasta U'))}) && !document.querySelector(${js(daPasta('Pasta T'))})`) && (await pastaDe(um)) === 'Pasta U' && (await pastaDe(dois)) === 'Pasta U' && !(await pastaDe(solta));
      await direito(daPasta('Pasta U'));
      await noMenu('Cena nova aqui');
      const daCriar = '.janela[data-tipo="criar-cena"]';
      await ate(edge, `!!document.querySelector('${daCriar} #nova-pasta')`, 3000);
      const criar = await edge.evaluate(`({ pasta: document.getElementById('nova-pasta').value, opcoes: [...document.querySelectorAll('#nova-pastas option')].map(item => item.value) })`);
      await edge.evaluate(`(() => { document.querySelector('${daCriar} input[name="nova-fundo"][value="vazio"]').click(); document.getElementById('nova-nome').value = 'Doca P3'; return true; })()`);
      await clicar(edge, `${daCriar} [data-nova-cena]`);
      const criouNaPasta = await ate(edge, `(Mesa.S.cenas.find(item => item.nome === 'Doca P3') || {}).pasta === 'Pasta U' && !document.querySelector('${daCriar}')`);
      const tres = await edge.evaluate(`(Mesa.S.cenas.find(item => item.nome === 'Doca P3') || {}).id`);
      await edge.evaluate(`Mesa.op('cena.ver', { cena: null }).then(() => true)`);
      await ate(edge, `document.querySelector(${js(daPasta('Pasta U'))}).closest('.cena-pasta').querySelectorAll('[data-cena-linha]').length === 3`);
      const contaTres = await edge.evaluate(`document.querySelector(${js(daPasta('Pasta U'))}).querySelector('small').textContent`);
      await edge.shot('cenas-pastas');
      await direito(daPasta('Pasta U'));
      await noMenu('Desfazer a pasta');
      const desfez = await ate(edge, `!document.querySelector('#cena-painel .cena-pasta')`) && !(await pastaDe(um)) && !(await pastaDe(dois)) && !(await pastaDe(tres));
      await op('cena.fixar', { cena: solta, fixada: false });
      for (const id of [um, dois, solta, tres].filter(Boolean)) await op('cena.apagar', { cena: id });
      await edge.evaluate(`(() => { window.confirm = window.__confirmar; window.prompt = window.__perguntar; return true; })()`);
      const checagens = {
        naLista: naLista.ids.join() === `${um},${dois}` && naLista.conta === '2' && naLista.soltaFora && naLista.umaVez && naLista.primeiro,
        fechou, ficouFechada, abriu,
        busca: buscando.pasta && !buscando.um && buscando.dois && !buscando.solta && semAchar && voltouFechada,
        menuDaCena: menuDaCena.includes('Pasta'), subMenu: subMenu.includes('Pasta T') && subMenu.includes('Nova pasta…') && !subMenu.includes('Tirar da pasta'),
        entrou, subDentro: subDentro.includes('Tirar da pasta') && !subDentro.includes('Pasta T'), saiu, novaPasta,
        menuDaPasta: ['Cena nova aqui', 'Renomear a pasta…', 'Desfazer a pasta'].every(nome => menuDaPasta.includes(nome)), renomeou,
        criar: criar.pasta === 'Pasta U' && criar.opcoes.includes('Pasta U'), criouNaPasta, contaTres: contaTres === '3', desfez
      };
      const falhas = Object.keys(checagens).filter(nome => !checagens[nome]);
      return [!falhas.length, `${falhas.length ? `falharam: ${falhas.join(', ')} · ` : ''}lista ${JSON.stringify(naLista)} · busca ${JSON.stringify(buscando)} · menus ${JSON.stringify(menuDaCena)} ${JSON.stringify(subMenu)} ${JSON.stringify(subDentro)} ${JSON.stringify(menuDaPasta)} · criar ${JSON.stringify(criar)}`];
    });

    await r.passo('a barra de atalhos: as teclas 1 a 9 usam o que está nela, o botão direito troca, arrastar muda de lugar, e a interface esmaece sem o mouse', async () => {
      await tela(edge, 1366, 768);
      await edge.evaluate('(() => { for (const chave of Mesa.janelas.chaves()) Mesa.janelas.fechar(chave); Mesa.S.painel.fixo = null; Mesa.selecionar(null); Mesa.abrirAba("rolagens"); return true; })()');
      // Quando ajuda (o padrão): sem combate e sem token escolhido, escondida; com um dos dois, à vista. Aqui, sempre.
      const escolher = quando => edge.evaluate(`(() => { const ver = document.querySelector('[data-macros-ver]'); ver.value = ${js(quando)}; ver.dispatchEvent(new Event('change', { bubbles: true })); return !document.querySelector('#macros').hidden; })()`);
      const vista = await edge.evaluate(`(() => {
        const ver = () => { dispatchEvent(new Event('resize')); return !document.querySelector('#macros').hidden; };
        const combate = Mesa.S.combate;
        Mesa.S.combate = null;
        const nada = ver();
        Mesa.selecionar(${js(tCapanga)});
        const comToken = ver();
        Mesa.selecionar(null);
        Mesa.S.combate = { ordem: [], vez: null };
        const comCombate = ver();
        Mesa.S.combate = combate;
        return { nada, comToken, comCombate };
      })()`);
      const sempre = await escolher('sempre');
      const nomes = () => edge.evaluate(`[...document.querySelectorAll('#macros [data-lugar]')].map(el => el.querySelector('span') ? el.querySelector('span').textContent : '+').join('|')`);
      const botao = lugar => `#macros [data-lugar="${lugar}"]`;
      const editar = async (lugar, oque, campo, valor) => {
        await edge.evaluate(`(() => {
          document.querySelector(${js(botao(lugar))}).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
          const form = document.querySelector('#macro-editor');
          form.elements.oque.value = ${js(oque)};
          form.elements.oque.dispatchEvent(new Event('change', { bubbles: true }));
          if (${js(campo)}) form.elements[${js(campo)}].value = ${js(valor)};
          form.requestSubmit();
          return true;
        })()`);
        return edge.evaluate(`document.querySelector('#macro-editor').hidden`);
      };
      const geral = await nomes();
      const quantos = await edge.evaluate('Mesa.S.registro.length');
      await teclar(edge, '3', 'Digit3');
      const rolou = await ate(edge, `Mesa.S.registro.length > ${quantos} && Mesa.S.registro.at(-1).rolagem?.rotulo === '3d6'`);
      const recusou = !(await editar(3, 'dados', 'expressao', '99d6'));
      await edge.evaluate(`document.querySelector('#macro-editor').elements.expressao.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      const guardou = await editar(3, 'frase', 'texto', 'Cobre a porta!') && (await nomes()).endsWith('Cobre a porta!|+');
      await teclar(edge, '4', 'Digit4');
      const disse = await ate(edge, `Mesa.S.registro.at(-1).texto === 'Cobre a porta!'`);
      // No campo do chat, o número é texto.
      const antes = await edge.evaluate('Mesa.S.registro.length');
      await edge.evaluate(`(() => { document.querySelector('#chat-texto').focus(); return true; })()`);
      await edge.send('Input.dispatchKeyEvent', { type: 'keyDown', key: '1', code: 'Digit1', text: '1' });
      await edge.send('Input.dispatchKeyEvent', { type: 'keyUp', key: '1', code: 'Digit1' });
      await esperar(400);
      const noChat = await edge.evaluate(`(() => { const campo = document.querySelector('#chat-texto'); const ok = campo.value === '1' && Mesa.S.registro.length === ${antes}; campo.value = ''; campo.blur(); return ok; })()`);
      await edge.evaluate(`(() => {
        const [de, para] = [document.querySelector(${js(botao(0))}), document.querySelector(${js(botao(1))})];
        const dataTransfer = new DataTransfer();
        for (const [el, tipo] of [[de, 'dragstart'], [para, 'dragover'], [para, 'drop']]) el.dispatchEvent(new DragEvent(tipo, { bubbles: true, cancelable: true, dataTransfer }));
        return true;
      })()`);
      const arrastou = (await nomes()).startsWith('1d6|1d10|3d6|');
      // Com o token escolhido, a barra é a dele: a arma abre o ataque com ela, e o painel não fica debaixo da barra.
      await edge.evaluate(`(() => { Mesa.selecionar(${js(tCapanga)}); return true; })()`);
      const arma = await edge.evaluate(`Mesa.S.tokens.get(${js(tCapanga)}).armas[0]`);
      const doToken = await ate(edge, `document.querySelector('#macros [data-lugar="0"] span')?.textContent === ${js(arma.nome)}`);
      await teclar(edge, '1', 'Digit1');
      const ataque = await ate(edge, `Mesa.S.ataque?.token === ${js(tCapanga)} && Mesa.S.ataque.arma === ${js(arma.id)}`);
      await esperar(300);
      const lugar = await edge.evaluate(`(() => { const a = document.querySelector('#macros').getBoundingClientRect(), b = document.querySelector('#painel-tatico .pt-barra').getBoundingClientRect(), z = document.querySelector('#zoom').getBoundingClientRect(); return { acima: a.bottom <= b.top, dentro: a.right <= z.left, sobe: parseFloat(document.body.style.getPropertyValue('--painel-topo')) >= Math.round(innerHeight - a.top) - 1 }; })()`);
      // O esmaecer: o mouse no meio do mapa, as peças apagam; em cima delas, voltam; o chat, nunca.
      const opaco = seletor => edge.evaluate(`Number(getComputedStyle(document.querySelector(${js(seletor)})).opacity)`);
      await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500, y: 200 });
      const apagou = await ate(edge, `Math.abs(Number(getComputedStyle(document.querySelector('#ferramentas')).opacity) - 0.7) < 0.01`, 4000);
      await edge.shot('macros');
      const chatInteiro = await opaco('#painel') === 1;
      await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 32, y: 84 });
      const voltou = await ate(edge, `getComputedStyle(document.querySelector('#ferramentas')).opacity === '1'`, 2000);
      await edge.evaluate(`(() => { const el = document.querySelector('[data-esmaece]'); el.value = 'nao'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      await escolher('nunca');
      const escondida = await edge.evaluate(`document.querySelector('#macros').hidden && document.body.classList.contains('esmaece-nao')`);
      const depois = await edge.evaluate('(() => { Mesa.S.ataque = null; return Mesa.S.registro.length; })()');
      await teclar(edge, '1', 'Digit1');
      await esperar(300);
      const calada = await edge.evaluate(`Mesa.S.registro.length === ${depois} && !Mesa.S.ataque`);
      await edge.evaluate(`(() => { document.querySelector('#tela-padrao').click(); Mesa.store.tirar('macros:geral'); Mesa.selecionar(null); return true; })()`);
      const padrao = await ate(edge, `document.querySelector('[data-macros-ver]').value === 'ajuda' && document.querySelector('[data-esmaece]').value === 'pouco'`);
      const checagens = { quando: !vista.nada && vista.comToken && vista.comCombate && sempre, geral: geral === '1d10|1d6|3d6|+', rolou, recusou, guardou, disse, noChat, arrastou, doToken, ataque, acima: lugar.acima, dentro: lugar.dentro, sobe: lugar.sobe, apagou, chatInteiro, voltou, escondida, calada, padrao };
      const falhas = Object.keys(checagens).filter(nome => !checagens[nome]);
      return [!falhas.length, falhas.length ? `falharam: ${falhas.join(', ')} · ${geral} · ${await nomes()}` : 'tudo'];
    });

    await r.passo('o NPC vendedor: o mestre monta a banca pelo cartão, a jogadora propõe pelo €$, ele propõe outro preço, e ela aceita', async () => {
      const cenaDaFeira = (await op('cena.criar', { nome: 'Feira noturna', largura: 2000, altura: 1200, grade: { tamanho: g, metros: 2 } })).resultado.cena;
      const daVex = (await op('token.criar', { cena: cenaDaFeira, personagem: vex.id, ...no(4, 4) })).resultado.token;
      const vendedor = (await op('token.criar', { cena: cenaDaFeira, npc: 'mooks:0', nome: 'Dona Marlene', ...no(6, 4) })).resultado.token;
      await op('cena.ativar', { cena: cenaDaFeira });
      await ate(edge, `Mesa.S.tokens.has(${js(vendedor)})`);
      await ate(edgeAna, `Mesa.S.tokens.has(${js(vendedor)})`);
      const janela = '#banca-janela';
      const por = (pagina, seletor, valor) => pagina.evaluate(`(() => { const el = document.querySelector(${js(seletor)}); if (!el) return false; el.focus(); if (el.type === 'checkbox') el.checked = ${js(valor)}; else el.value = ${js(valor)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur(); return true; })()`);
      // O mestre: o botão do cartão abre a banca já em "Montar".
      await edge.evaluate(`Mesa.selecionar(${js(vendedor)})`);
      await ate(edge, `!!document.querySelector('#cartao [data-banca]')`);
      await clicar(edge, '#cartao [data-banca]');
      const montando = await ate(edge, `!!document.querySelector('${janela} [data-por-tudo]') && Mesa.itens.catalogo().length > 100`);
      await por(edge, `${janela} [data-editar="fala"]`, 'Olha a qualidade, meu bem.');
      await por(edge, `${janela} [data-editar="compra"]`, 'fixer');
      await por(edge, `${janela} [data-editar="eb"]`, '500');
      await por(edge, `${janela} [data-por-nome]`, 'Pistola pesada');
      await clicar(edge, `${janela} [data-por]`);
      await ate(edge, `document.querySelectorAll('${janela} [data-tirar]').length === 1`);
      await por(edge, `${janela} [data-por-cat]`, 'drogas');
      await clicar(edge, `${janela} [data-por-tudo]`);
      const montou = await ate(edge, `(() => { const { estoque } = [...document.querySelectorAll('${janela} .itens-lista small')].reduce((soma, el) => { soma.estoque.push(el.textContent); return soma; }, { estoque: [] }); return estoque.length > 2 && estoque.filter(cat => cat === 'Drogas').length === estoque.length - 1; })()`);
      const botaoMudou = await edge.evaluate(`document.querySelector('#cartao [data-banca]').textContent === 'Banca'`);
      await edge.shot('mesa-banca-montar');
      await edgeAna.evaluate(`while (Mesa.janelas.fecharDaFrente());`);
      // A jogadora: o clique no €$ do token abre a banca.
      await ate(edgeAna, `document.querySelector('#itens-perto [data-banca]')`);
      await esperar(500);
      const ponto = await edgeAna.evaluate(`(() => { const t = Mesa.S.tokens.get(${js(vendedor)}); const v = Mesa.S.vista; const r = document.querySelector('#tela').getBoundingClientRect(); return { x: r.left + (t.vx + ${g * 0.34} - v.x) * v.escala, y: r.top + (t.vy + ${g * 0.34} - v.y) * v.escala }; })()`);
      await clicarEm(edgeAna, ponto);
      const abriu = await ate(edgeAna, `!document.querySelector('${janela}').hidden && /Olha a qualidade/.test(document.querySelector('${janela}').textContent) && !!document.querySelector('${janela} [data-leva]') && /Saldo: 100eb/.test(document.querySelector('${janela} [data-conta]').textContent)`);
      const semDinheiroDele = await edgeAna.evaluate(`!/500eb/.test(document.querySelector('${janela}').textContent)`);
      await edgeAna.evaluate(`document.querySelector('${janela} [data-leva]').value = 1; document.querySelector('${janela} [data-leva]').dispatchEvent(new Event('input', { bubbles: true }))`);
      const frase = await edgeAna.evaluate(`document.querySelector('${janela} [data-conta]').textContent.replace(/\\s+/g, ' ').trim()`);
      await edgeAna.shot('mesa-banca-jogadora');
      await tela(edgeAna, 390, 844, true);
      await esperar(300);
      await edgeAna.shot('mesa-banca-celular');
      const cabe = await edgeAna.evaluate(`(() => { const r = document.querySelector('${janela}').getBoundingClientRect(); const b = document.querySelector('${janela} [data-negociar]').getBoundingClientRect(); return r.left >= 0 && r.right <= 390 && b.bottom <= innerHeight && b.width > 60; })()`);
      await tela(edgeAna, 1366, 768);
      await clicar(edgeAna, `${janela} [data-negociar]`);
      // O mestre vê a proposta e propõe 80.
      const chegou = await ate(edge, `!!document.querySelector('${janela} [data-proposta]')`);
      await por(edge, `${janela} [data-proposta-fala]`, 'Para você, 80.');
      await por(edge, `${janela} [data-proposta-preco]`, '80');
      await edge.shot('mesa-banca-proposta');
      await clicar(edge, `${janela} [data-responder="contra"]`);
      const contra = await ate(edgeAna, `!!document.querySelector('${janela} [data-aceitar]') && /Para você, 80/.test(document.querySelector('${janela}').textContent)`);
      await edgeAna.shot('mesa-banca-contra');
      await clicar(edgeAna, `${janela} [data-aceitar]`);
      const fechou = await ate(edgeAna, `/Saldo: 20eb/.test(document.querySelector('${janela} [data-conta]')?.textContent || '')`);
      const { personagem } = await api(`/api/personagens/${vex.id}`);
      const ficou = [personagem.mesa.dinheiro, personagem.mesa.itens.filter(item => item.catalogo === 'core_weapons:heavy-pistol').length];
      await teclar(edgeAna, 'Escape', 'Escape');
      const esc = await ate(edgeAna, `document.querySelector('${janela}').hidden`, 2000);
      return [montando && montou && botaoMudou && abriu && semDinheiroDele && /Você paga 100eb/.test(frase) && /Propor ao mestre/.test(frase) && cabe && chegou && contra && fechou && ficou.join() === '20,2' && esc,
        `montar ${montando} ${montou} · o €$ abre ${abriu}, sem o dinheiro dele ${semDinheiroDele} · "${frase}" · celular ${cabe} · proposta ${chegou}, outro preço ${contra}, fechou ${fechou} (${ficou}) · Esc ${esc}`];
    });

    await r.passo('a música passa para a próxima sem a página do mestre: o navegador da jogadora conta a duração, e o servidor troca', async () => {
      // Um WAV de verdade, de 2 segundos, em silêncio.
      const taxa = 8000;
      const wav = Buffer.alloc(44 + taxa * 2, 128);
      wav.write('RIFF', 0); wav.writeUInt32LE(36 + taxa * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(taxa, 24); wav.writeUInt32LE(taxa, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(taxa * 2, 40);
      const { midia } = await (await fetch(`${doMestre}/api/mesa/midia?campanha=morana`, { method: 'POST', headers: { 'Content-Type': 'audio/wav', cookie }, body: wav })).json();
      const { resultado: { playlist } } = await op('audio.playlist.criar', { nome: 'Sem o mestre' });
      const { resultado: { faixas } } = await op('audio.faixa.criar', { playlist, faixas: [{ midia, nome: 'Primeira' }, { midia, nome: 'Segunda' }] });
      await edge.send('Page.navigate', { url: 'about:blank' });
      const semMestre = await ate(edgeAna, `!Mesa.S.presenca.some(pessoa => pessoa.papel === 'mestre')`);
      await op('audio.tocar', { faixa: faixas[0] });
      const toca = nome => ate(edgeAna, `Mesa.S.audio.canais.musica?.faixa.nome === '${nome}'`, 8000);
      const primeira = await toca('Primeira');
      const segunda = await toca('Segunda');
      const acabou = await ate(edgeAna, 'Mesa.S.audio.canais.musica === null', 8000);
      const { audio } = await api('/api/mesa/estado?campanha=morana');
      const duracoes = audio.playlists.find(item => item.id === playlist).faixas.map(faixa => faixa.duracao);
      return [semMestre && primeira && segunda && acabou && duracoes.join() === '2,2', `sem o mestre ${semMestre} · ${primeira} ${segunda} · no fim da playlist, para ${acabou} · durações ${duracoes}`];
    });
  } finally {
    if (edgeAna) await edgeAna.fechar();
    await edge.send('Emulation.clearDeviceMetricsOverride');
    if (servidor) { servidor.kill(); await new Promise(resolve => (servidor.exitCode !== null ? resolve() : servidor.once('exit', resolve))); }
    await esperar(300);
    fs.rmSync(dados, { recursive: true, force: true });
  }
};

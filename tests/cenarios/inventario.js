// A aba Inventário da ficha na wiki (a Vitrine, o C144 a C147), com a ficha que a mesa mandou (sem o Foundry): a página
// inteira em cinco telas, do celular ao ultra-wide, a figura de cada item, o toque de verdade (o dedo rola a página,
// segurar levanta o item), a ação principal e o teclado.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

module.exports = async ({ edge, servidores, r }) => {
  const wiki = servidores.local;
  const raiz = path.resolve(__dirname, '../..');
  const pedir = async (caminho, method = 'GET', body) => {
    const resposta = await fetch(`${wiki}${caminho}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return { status: resposta.status, dados: await resposta.json().catch(() => null) };
  };
  const js = valor => JSON.stringify(valor);
  const espere = async (expressao, vezes = 50) => { for (let i = 0; i < vezes; i++) { if (await edge.evaluate(expressao)) return true; await edge.sleep(100); } return false; };
  const regras = await import(pathToFileURL(path.join(raiz, 'foundry-sistema/scripts/compartilhado/regras-grade.mjs')).href);
  const catalogo = JSON.parse(fs.readFileSync(path.join(raiz, 'foundry-sistema/dados/catalogo.json'), 'utf8')).itens;
  const TIPO = { arma: 'weapon', armadura: 'armor', municao: 'ammo', equipamento: 'gear', droga: 'drug' };
  const linha = (id, chave, lugar, x = 0, y = 0, mais = {}) => {
    const item = { catalogo: chave, ...catalogo[chave] };
    // O que está no corpo está em uso, como a mesa manda.
    if (lugar.startsWith('corpo:')) item.system = { ...item.system, equipada: true };
    const s = item.system;
    const girado = Boolean(mais.girado);
    return { id, nome: item.name, qtd: mais.qtd ?? 1, tipo: TIPO[item.type] ?? item.type, grade: { lugar, x, y, girado, rev: 1 }, tamanho: regras.tamanhoDoItem(item), regra: regras.regraDoItem(item), ...mais.linha,
      compat: item.type === 'arma' ? { aceita: s.municoes ?? [], soSmart: false } : item.type === 'municao' ? { calibre: s.tipo, smart: false } : null };
  };
  const lugares = regras.lugaresDoPersonagem({ moradia: { descricao: 'Cobertura de luxo', custo: 15000 }, mochila: 'G', veiculos: [{ id: 'carro', nome: 'Compact Groundcar' }] });
  const itens = [
    linha('pistola', 'core_weapons:heavy-pistol', 'coldre', 0, 0, { linha: { pente: { atual: 3, max: 8 }, dano: '3d6', cdt: 2, maos: 1 } }),
    linha('colete', 'core_armor:light-armorjack-body', 'corpo:tronco', 0, 0, { linha: { corpo: 11 } }),
    linha('balas', 'core_ammo:heavy-pistol-armor-piercing', 'cinto', 0, 0, { qtd: 24 }),
    linha('agent', 'core_gear:agent', 'bolsos', 0, 0), linha('droga', 'core_drugs:speedheal', 'bolsos', 1, 0, { qtd: 2 }),
    linha('pc', 'core_gear:computer', 'mochila', 0, 0), linha('espada', 'core_weapons:sword', 'mochila', 0, 3, { girado: true }),
    linha('smg', 'core_weapons:smg', 'esconderijo', 0, 0, { linha: { pente: { atual: 0, max: 30 }, dano: '2d6' } }), linha('solto', 'core_gear:flashlight', 'organizar')
  ];
  const { dados: { personagem: { id } } } = await pedir('/api/personagens', 'POST', { nome: 'Kaz Inventário' });
  await pedir(`/api/personagens/${id}/foundry`, 'PUT', { ator: 'inventario14', nomeAtor: 'Kaz', geracao: 14 });
  const mesa = { ator: 'inventario14', geracao: 14, quando: new Date().toISOString(), stats: { BODY: 7 }, hp: { atual: 32, max: 45 }, eddies: 1240, lugares, emCombate: false, itens };
  const mandada = await pedir(`/api/personagens/${id}/mesa`, 'PUT', mesa);
  const pedidos = async () => (await pedir(`/api/personagens/${id}/inventario/ops`)).dados.ops;
  const tela = (width, height, mobile = false) => edge.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const abrir = async () => {
    await edge.ir(`${wiki}/#ficha/${id}`, 1200);
    await espere(`!!document.querySelector('[data-cc-tab="inventario"]')`);
    await edge.evaluate(`document.querySelector('[data-cc-tab="inventario"]').click(), true`);
    return espere(`!!document.querySelector('[data-cc-grade] .grade-inventario.editavel')`);
  };
  const IT = item => `document.querySelector('[data-cc-grade] .grade-item[data-item-id="${item}"]')`;

  await tela(1600, 1000);
  const abriu = await abrir();

  await r.passo('C146: a página em cinco telas: usa a largura toda, sem rolar de lado; os quadrados são quadrados e iguais em todos os lugares; no celular, uma coluna com duas abas; no notebook, o corpo ao lado do Comigo; da tela larga em diante, três colunas', async () => {
    const telas = {};
    for (const [nome, l, a, celular] of [['celular', 390, 844, true], ['tablet', 820, 1180, true], ['notebook', 1366, 768], ['fullhd', 1920, 1080], ['ultrawide', 3440, 1440]]) {
      await tela(l, a, Boolean(celular));
      await edge.sleep(500);
      telas[nome] = await edge.evaluate(`(() => {
        const raiz = document.querySelector('[data-cc-grade]');
        const caixa = s => { const el = raiz.querySelector(s); return el && el.getClientRects().length ? el.getBoundingClientRect() : null; };
        const [corpo, comigo, guardado, tudo] = ['.grade-corpo', '[data-grupo="comigo"]', '[data-grupo="guardado"]', '.grade-inventario'].map(caixa);
        const celulas = [...raiz.querySelectorAll('.grade-lugar')].filter(el => el.getClientRects().length).map(el => { const c = el.getBoundingClientRect(); return [c.width / Number(el.style.getPropertyValue('--l')), c.height / Number(el.style.getPropertyValue('--a'))]; });
        const pagina = raiz.closest('main, .content').getBoundingClientRect();
        return { semRolar: document.documentElement.scrollWidth <= innerWidth && [...raiz.querySelectorAll('.grade-bloco')].every(el => el.scrollWidth <= el.clientWidth + 1),
          usa: tudo.width / pagina.width, celula: celulas[0][0], celulas: celulas.map(c => c.map(Math.round).join('×')).join(' '), iguais: celulas.every(([l, a]) => Math.abs(l - a) < 1.5 && Math.abs(l - celulas[0][0]) < 1.5),
          aoLado: [Boolean(comigo && corpo && comigo.left >= corpo.right), Boolean(guardado && comigo && guardado.left >= comigo.right)], guardado: Boolean(guardado), abas: Boolean(document.querySelector('.cc-grade-abas')?.getClientRects().length) };
      })()`);
      await edge.shot(`inventario-${nome}`);
    }
    const { celular, tablet, notebook, fullhd, ultrawide } = telas;
    const todas = Object.values(telas);
    const ok = abriu && mandada.status === 200 && todas.every(t => t.semRolar && t.iguais && t.usa > 0.85 && t.celula >= 36 && t.celula <= 108)
      && celular.abas && !celular.guardado && !celular.aoLado[0] && tablet.aoLado[0] && notebook.aoLado[0] && !notebook.abas
      && [fullhd, ultrawide].every(t => t.aoLado.every(Boolean)) && ultrawide.celula > fullhd.celula && fullhd.celula > 52;
    return [ok, js(telas)];
  });

  await r.passo('C144: cada item com a figura da família dele, servida e carregada; a munição diz o calibre e a variante, a arma o pente, e a sem munição aparece em alerta; a espada girada deita dentro do quadro', async () => {
    await tela(1600, 1000);
    await edge.sleep(400);
    await espere(`[...document.querySelectorAll('[data-cc-grade] .grade-item img')].every(i => i.complete)`);
    const visto = await edge.evaluate(`(() => {
      const item = id => document.querySelector('[data-cc-grade] .grade-item[data-item-id="' + id + '"]');
      const figura = id => item(id).querySelector('img').getAttribute('src').split('/').pop();
      const texto = (id, s) => item(id).querySelector(s)?.textContent ?? null;
      const e = item('espada'), q = e.getBoundingClientRect(), f = e.querySelector('img').getBoundingClientRect();
      return { figuras: ['pistola', 'colete', 'balas', 'droga', 'pc', 'espada', 'smg'].map(figura), carregadas: [...document.querySelectorAll('[data-cc-grade] .grade-item img')].every(i => i.naturalWidth > 0),
        balas: [texto('balas', '.calibre'), texto('balas', '.variante'), texto('balas', '.qtd')], smg: [texto('smg', '.carga b'), item('smg').querySelector('.carga').classList.contains('vazia')],
        espada: [f.width > 1.5 * f.height, f.width > 0.6 * q.width, f.left >= q.left - 2 && f.right <= q.right + 2 && f.top >= q.top - 2 && f.bottom <= q.bottom + 2] };
    })()`);
    // No ultra-wide o quadrado é maior, e o item de um quadrado de altura mostra também o nome: outra conta da figura.
    await tela(3440, 1440);
    await edge.sleep(500);
    visto.noUltrawide = await edge.evaluate(`(() => { const e = ${IT('espada')}, q = e.getBoundingClientRect(), f = e.querySelector('img').getBoundingClientRect(), n = e.querySelector('.nome').getBoundingClientRect(); return [q.height > 75, f.width > 1.5 * f.height, f.width > 0.5 * q.width, f.left >= q.left - 2 && f.right <= q.right + 2 && f.top >= q.top - 2 && f.bottom <= q.bottom + 2, n.height > 0]; })()`);
    const ok = js(visto) === js({ figuras: ['pistola-pesada.webp', 'colete-leve.webp', 'balas-de-pistola.webp', 'injetor.webp', 'computador.webp', 'katana.webp', 'smg.webp'], carregadas: true, balas: ['HP', 'AP', '24'], smg: ['0/30', true], espada: [true, true, true], noUltrawide: [true, true, true, true, true] });
    return [ok, js(visto)];
  });

  await r.passo('C147: no celular, com toque de verdade: o dedo que começa num item rola a página e nada é pedido; segurar o levanta e o leva a outro quadrado, sem rolar, e a wiki pede a mudança', async () => {
    await tela(390, 844, true);
    await edge.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await abrir();
    const dedo = (tipo, x, y) => edge.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: tipo === 'touchEnd' ? [] : [{ x, y }] });
    const centro = item => edge.evaluate(`(() => { const c = ${IT(item)}.getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + c.height / 2, l: c.width }; })()`);
    await edge.evaluate(`${IT('agent')}.scrollIntoView({ block: 'center' }), true`);
    await edge.sleep(300);
    const rolagem = () => edge.evaluate('Math.round(scrollY)');
    const andar = async (de, para, passos = 10) => { for (let i = 1; i <= passos; i++) { await dedo('touchMove', de.x + ((para.x - de.x) * i) / passos, de.y + ((para.y - de.y) * i) / passos); await edge.sleep(16); } };
    const antes = await rolagem();
    let p = await centro('agent');
    await dedo('touchStart', p.x, p.y);
    await andar(p, { x: p.x, y: p.y - 200 });
    await dedo('touchEnd');
    await edge.sleep(700);
    const rolou = { quanto: Math.abs((await rolagem()) - antes), pedidos: (await pedidos()).length, escolhido: await edge.evaluate(`!!document.querySelector('[data-cc-grade] .grade-item.selecionado')`) };
    await edge.evaluate(`${IT('agent')}.scrollIntoView({ block: 'center' }), true`);
    await edge.sleep(300);
    p = await centro('agent');
    const parada = await rolagem();
    await dedo('touchStart', p.x, p.y);
    await edge.sleep(500);
    const levantou = await edge.evaluate(`${IT('agent')}.classList.contains('arrastando')`);
    await andar(p, { x: p.x + 2 * p.l, y: p.y + p.l });
    const naoRolou = Math.abs((await rolagem()) - parada) < 2;
    const sombra = await edge.evaluate(`!!document.querySelector('[data-cc-grade] .grade-sombra.ok')`);
    await dedo('touchEnd');
    let op = null;
    for (let i = 0; i < 40 && !op; i++) { op = (await pedidos()).find(o => o.item === 'agent') ?? null; if (!op) await edge.sleep(100); }
    await edge.sleep(600);
    const pulo = (await rolagem()) - parada;
    await edge.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    const ok = rolou.quanto > 80 && rolou.pedidos === 0 && !rolou.escolhido && levantou && sombra && naoRolou && js(op && [op.tipo, op.para.lugar, op.para.x, op.para.y]) === js(['mover', 'bolsos', 2, 1]);
    return [ok, js({ rolou, levantou, sombra, naoRolou, pulo, op })];
  });

  await r.passo('C147: a ação principal na wiki (Empunhar a do coldre, Guardar o colete, Pegar o guardado; nada de Usar nem Recarregar) pede a mudança; pelo teclado, Enter abre o painel, Tab vai aos botões e Esc volta ao item', async () => {
    await tela(1600, 1000);
    await abrir();
    const painel = `document.querySelector('[data-cc-grade-painel]')`;
    const escolher = async item => {
      await edge.evaluate(`(() => { const el = ${IT(item)}; if (el.classList.contains('selecionado')) return true; el.scrollIntoView({ block: 'center' }); const c = el.getBoundingClientRect(); const p = { bubbles: true, cancelable: true, clientX: c.left + c.width / 2, clientY: c.top + c.height / 2, button: 0, pointerId: 1, isPrimary: true }; el.dispatchEvent(new PointerEvent('pointerdown', p)); window.dispatchEvent(new PointerEvent('pointerup', p)); return true; })()`);
      return edge.evaluate(`${painel}.querySelector('[data-painel-principal]')?.textContent ?? null`);
    };
    const acoes = [];
    for (const item of ['pistola', 'colete', 'smg', 'balas', 'droga']) acoes.push(await escolher(item));
    await escolher('pistola');
    await edge.evaluate(`${painel}.querySelector('[data-painel-principal]').click(), true`);
    let op = null;
    for (let i = 0; i < 40 && !op; i++) { op = (await pedidos()).find(o => o.item === 'pistola') ?? null; if (!op) await edge.sleep(100); }
    await espere(`!!document.querySelector('[data-cc-grade] [data-lugar="corpo:maoPrincipal"] .grade-item')`);
    const teclado = await edge.evaluate(`(() => {
      const tecla = key => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      const el = ${IT('pc')}; el.focus(); tecla('Enter');
      const nome = ${painel}.querySelector('.grade-painel-nome')?.textContent ?? null;
      tecla('Tab');
      const noPainel = ${painel}.contains(document.activeElement);
      tecla('Escape');
      return [nome, noPainel, document.activeElement === el, !${painel}.querySelector('.grade-painel-nome')];
    })()`);
    const ok = js(acoes) === js(['Empunhar', 'Guardar', 'Empunhar', null, null]) && js(op && [op.tipo, op.para.lugar]) === js(['mover', 'corpo:maoPrincipal']) && js(teclado) === js(['Computer', true, true, true]);
    await edge.send('Emulation.clearDeviceMetricsOverride');
    return [ok, js({ acoes, op, teclado })];
  });

  // ---------------- O menu de contexto (o C158) ----------------
  const MENU = `document.querySelector('[data-cc-grade] .grade-menu')`;
  // O que o menu mostra: as linhas (a apagada com !, a que se destaca com *), o foco e se ele está todo dentro da tela.
  const menu = () => edge.evaluate(`(() => { const m = ${MENU}; if (!m) return null; const c = m.getBoundingClientRect(); return { topo: m.querySelector('.grade-menu-topo').innerText.replace(/\\s+/g, ' ').replace(' ✕', '').trim(), linhas: [...m.querySelectorAll('.opcao')].map(o => (o.classList.contains('principal') ? '*' : '') + (o.hasAttribute('aria-disabled') ? '!' : '') + o.dataset.menu),
    foco: document.activeElement?.dataset.menu ?? document.activeElement?.dataset.itemId ?? '', dentro: c.left >= 0 && c.top >= 0 && c.right <= innerWidth + 0.5 && c.bottom <= innerHeight + 0.5, alturas: Math.min(...[...m.querySelectorAll('.opcao')].map(o => o.getBoundingClientRect().height)) }; })()`);
  const meio = async (seletor, ex = 0.5, ey = 0.5) => { await edge.evaluate(`${seletor}.scrollIntoView({ block: 'center' }), true`); await edge.sleep(150); return edge.evaluate(`(() => { const c = ${seletor}.getBoundingClientRect(); return { x: c.left + c.width * ${ex}, y: c.top + c.height * ${ey} }; })()`); };
  const mouse = (type, p, button = 'left', mais = {}) => edge.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: type === 'mouseMoved' && !mais.buttons ? 'none' : button, clickCount: type === 'mouseMoved' ? 0 : 1, ...mais });
  const clicar = async (p, button = 'left') => { await mouse('mouseMoved', p); await mouse('mousePressed', p, button, { buttons: button === 'right' ? 2 : 1 }); await mouse('mouseReleased', p, button); await edge.sleep(120); };
  const tecla = async (key, code = key, vk = 0, modifiers = 0) => { await edge.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, modifiers, ...(key === 'Enter' ? { text: '\r' } : {}) }); await edge.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers }); await edge.sleep(80); };
  const baixo = () => tecla('ArrowDown', 'ArrowDown', 40), enter = () => tecla('Enter', 'Enter', 13), esc = () => tecla('Escape', 'Escape', 27);
  const LINHA = id => `document.querySelector('[data-cc-grade] .grade-menu [data-menu="${id}"]')`;
  const pedidoDe = async (item, antes) => { for (let i = 0; i < 40; i++) { const nova = (await pedidos()).find(op => op.item === item && !antes.includes(op.id)); if (nova) return nova; await edge.sleep(100); } return null; };
  const idsDosPedidos = async () => (await pedidos()).map(op => op.id);

  await r.passo('C158: o botão direito num item abre o menu sem escolher nem mexer; Esc fecha e o foco volta; no teclado, Shift+F10, a letra, a gaveta "Mover para", voltar e Enter pedem uma mudança só; com um item escolhido, o botão direito num quadrado oferece pôr ali, e o clique fora só fecha', async () => {
    await tela(1600, 1000);
    await abrir();
    const antes = await idsDosPedidos();
    const visto = {};
    await clicar(await meio(IT('smg')), 'right');
    visto.smg = await menu();
    visto.parado = await edge.evaluate(`[!document.querySelector('[data-cc-grade] .selecionado'), ${IT('smg')}.classList.contains('com-menu')]`);
    await edge.shot('menu-wiki');
    await esc();
    visto.esc = [await menu(), await edge.evaluate('document.activeElement?.dataset.itemId ?? ""'), await edge.evaluate(`!!document.querySelector('[data-cc-grade] .com-menu')`)];
    // O teclado, do item que ficou com o foco.
    await tecla('F10', 'F10', 121, 8);
    await tecla('m', 'KeyM', 77);
    visto.letra = (await menu())?.foco;
    await tecla('ArrowRight', 'ArrowRight', 39);
    visto.gaveta = await menu();
    await esc();
    visto.voltou = await menu();
    await edge.evaluate(`${LINHA('lugar')}.focus(), true`);
    await enter();
    const op = await pedidoDe('smg', antes);
    await edge.sleep(500);
    visto.pedido = op && [op.tipo, op.para.lugar, (await idsDosPedidos()).length - antes.length, await menu()];
    // O pedido que espera a mesa se desfaz no próprio item.
    await clicar(await meio(IT('smg')), 'right');
    visto.pendente = (await menu())?.linhas[0];
    await clicar(await meio(LINHA('desfazer')));
    for (let i = 0; i < 40 && (await pedidos()).some(o => o.id === op?.id && o.estado === 'pendente'); i++) await edge.sleep(100);
    await edge.sleep(400);
    visto.desfeito = (await pedidos()).find(o => o.id === op?.id)?.estado ?? 'sumiu';
    // O escolhido e um quadrado vazio do cinto.
    await clicar(await meio(IT('droga')));
    const vazio = await meio(`document.querySelector('[data-cc-grade] [data-lugar="cinto"]')`, 0.9, 0.5);
    await clicar(vazio, 'right');
    visto.quadrado = [(await menu())?.linhas, await edge.evaluate(`!!document.querySelector('[data-cc-grade] .grade-menu-origem')`)];
    const meioDoBloco = await meio(`document.querySelector('[data-cc-grade] [data-lugar="mochila"]')`, 0.95, 0.95);
    await clicar(meioDoBloco);
    await edge.sleep(300);
    visto.fora = [await menu(), await edge.evaluate(`document.querySelector('[data-cc-grade] .selecionado')?.dataset.itemId ?? ''`), (await idsDosPedidos()).filter(i => !antes.includes(i) && i !== op?.id).length];
    await edge.evaluate(`document.querySelector('[data-cc-grade-painel] [data-painel="soltar"]').click(), true`);
    const ok = /SMG/i.test(visto.smg?.topo ?? '') && /0\/30/.test(visto.smg?.topo ?? '') && visto.smg?.linhas[0] === '*lugar' && visto.smg.linhas.includes('mover') && !visto.smg.linhas.some(l => /abrir|apagar|atacar|usar/.test(l)) && visto.smg.dentro && visto.smg.foco === 'lugar'
      && js(visto.parado) === js([true, true]) && js(visto.esc) === js([null, 'smg', false]) && visto.letra === 'mover' && visto.gaveta?.linhas[0] === 'voltar' && visto.gaveta.linhas.some(l => l === 'mover:corpo:maoSecundaria') && visto.gaveta.foco !== 'voltar' && visto.voltou?.foco === 'mover'
      && js(visto.pedido) === js(['mover', 'corpo:maoSecundaria', 1, null]) && visto.pendente === '*desfazer'.replace('*', '') && ['cancelada', 'sumiu'].includes(visto.desfeito)
      && js(visto.quadrado) === js([['*por'], true]) && js(visto.fora) === js([null, 'droga', 0]);
    return [ok, js(visto)];
  });

  await r.passo('C158: arrastar com o botão esquerdo e apertar o direito desiste, sem menu nem pedido; arrastar um item com outro escolhido leva só o arrastado; nos cantos, o menu fica dentro da tela; o redesenho com o menu aberto o mantém, com o foco', async () => {
    await tela(1600, 1000);
    await abrir();
    const antes = await idsDosPedidos();
    const visto = {};
    const cinto = `document.querySelector('[data-cc-grade] [data-lugar="cinto"]')`;
    // Em cima das balas: se o menu abrisse, seria o delas.
    let de = await meio(IT('droga')), para = await edge.evaluate(`(() => { const c = ${IT('balas')}.getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + c.height / 2 }; })()`);
    await mouse('mouseMoved', de); await mouse('mousePressed', de, 'left', { buttons: 1 });
    await mouse('mouseMoved', { x: (de.x + para.x) / 2, y: (de.y + para.y) / 2 }, 'left', { buttons: 1 }); await mouse('mouseMoved', para, 'left', { buttons: 1 });
    const arrastava = await edge.evaluate(`${IT('droga')}.classList.contains('arrastando')`);
    await mouse('mousePressed', para, 'right', { buttons: 3 }); await mouse('mouseReleased', para, 'right', { buttons: 1 }); await mouse('mouseReleased', para, 'left');
    await edge.sleep(400);
    visto.desiste = [arrastava, await menu(), await edge.evaluate(`!!document.querySelector('.arrastando, .grade-sombra')`), (await idsDosPedidos()).length - antes.length];
    // Com o agent escolhido, a droga vai pelo arraste: o agent fica.
    await clicar(await meio(IT('agent')));
    de = await meio(IT('droga'));
    para = await edge.evaluate(`(() => { const c = ${cinto}.getBoundingClientRect(); return { x: c.left + c.width * 0.6, y: c.top + c.height / 2 }; })()`);
    await mouse('mouseMoved', de); await mouse('mousePressed', de, 'left', { buttons: 1 });
    await mouse('mouseMoved', { x: (de.x + para.x) / 2, y: (de.y + para.y) / 2 }, 'left', { buttons: 1 }); await mouse('mouseMoved', para, 'left', { buttons: 1 }); await mouse('mouseReleased', para, 'left');
    const op = await pedidoDe('droga', antes);
    await edge.sleep(900);
    visto.soUm = [op?.para.lugar, (await pedidos()).filter(o => !antes.includes(o.id)).map(o => o.item).join()];
    await edge.evaluate(`document.querySelector('[data-cc-grade-painel] [data-painel="soltar"]')?.click(), true`);
    // Dentro do mesmo lugar, o navegador dá um clique nele no fim do arraste: com as balas escolhidas, elas não vão junto.
    await edge.evaluate(`document.querySelector('[data-cc-grade-painel] [data-painel="soltar"]')?.click(), true`);
    const antesDosBolsos = await idsDosPedidos();
    await clicar(await meio(IT('balas')));
    // O que a página pede (o pedido a mais das balas, o servidor recusaria: o quadrado já é do agent).
    await edge.evaluate(`(window.__postos = 0, window.__fetch = window.fetch, window.fetch = (...a) => { if (a[1]?.method === 'POST' && /inventario\\/ops$/.test(String(a[0]))) window.__postos++; return window.__fetch(...a); }, true)`);
    const bolsos = `document.querySelector('[data-cc-grade] [data-lugar="bolsos"]')`;
    de = await meio(IT('agent'));
    para = await edge.evaluate(`(() => { const c = ${bolsos}.getBoundingClientRect(); return { x: c.left + c.width * 0.9, y: c.top + c.height * 0.25 }; })()`);
    await mouse('mouseMoved', de); await mouse('mousePressed', de, 'left', { buttons: 1 });
    await mouse('mouseMoved', { x: (de.x + para.x) / 2, y: (de.y + para.y) / 2 }, 'left', { buttons: 1 }); await mouse('mouseMoved', para, 'left', { buttons: 1 }); await mouse('mouseReleased', para, 'left');
    const opDoAgent = await pedidoDe('agent', antesDosBolsos);
    await edge.sleep(900);
    const saiu = await edge.evaluate(`(window.fetch = window.__fetch, window.__postos)`);
    visto.noMesmo = [opDoAgent?.para.lugar, (await pedidos()).filter(o => !antesDosBolsos.includes(o.id)).map(o => o.item).join(), saiu];
    if (opDoAgent) await pedir(`/api/personagens/${id}/inventario/ops/${opDoAgent.id}/cancelada`, 'POST', {});
    await edge.sleep(500);
    // A borda da direita: com as balas escolhidas, o último quadrado do esconderijo oferece pô-las ali.
    if (!await edge.evaluate(`!!document.querySelector('[data-cc-grade] .selecionado')`)) await clicar(await meio(IT('balas')));
    const ultimo = await meio(`document.querySelector('[data-cc-grade] [data-lugar="esconderijo"]')`, 0.98, 0.5);
    await clicar(ultimo, 'right');
    const naBorda = await menu();
    visto.borda = [naBorda?.linhas.join(), naBorda?.dentro, ultimo.x > 1600 - 216];
    await esc();
    await edge.evaluate(`document.querySelector('[data-cc-grade-painel] [data-painel="soltar"]')?.click(), true`);
    // Os cantos: o item rola para o pé e para o lado, e o menu abre ali.
    visto.cantos = [];
    for (const [item, block] of [['solto', 'start'], ['espada', 'end'], ['smg', 'end']]) {
      await edge.evaluate(`${IT(item)}.scrollIntoView({ block: '${block}' }), true`);
      await edge.sleep(150);
      await clicar(await edge.evaluate(`(() => { const c = ${IT(item)}.getBoundingClientRect(); return { x: c.right - 3, y: Math.min(innerHeight - 4, c.bottom - 4) }; })()`), 'right');
      const m = await menu();
      visto.cantos.push(Boolean(m?.dentro));
      await esc();
    }
    // A mesa manda a ficha de novo com o menu aberto: ele fica, na mesma gaveta e com o foco; sumindo o item, fecha e diz.
    await clicar(await meio(IT('pc')), 'right');
    await tecla('m', 'KeyM', 77); await tecla('ArrowRight', 'ArrowRight', 39); await baixo();
    const aberto = await menu();
    const noAntigo = await edge.evaluate(`(window.__pc = ${IT('pc')}, true)`);
    await edge.evaluate(`fetch('/api/personagens/${id}/inventario/ops/${op?.id}/cancelada', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(() => true)`);
    await pedir(`/api/personagens/${id}/mesa`, 'PUT', { ...mesa, quando: new Date().toISOString() });
    const redesenhou = noAntigo && await espere('!window.__pc.isConnected', 80);
    await edge.sleep(300);
    const depois = await menu();
    // O comprimido voltou para os bolsos: ali já não cabe, e a linha apaga no lugar dela.
    const bolsosCheios = js(aberto?.linhas.map(l => (l === 'mover:bolsos' ? `!${l}` : l))) === js(depois?.linhas);
    visto.fica = [redesenhou, aberto?.foco, bolsosCheios, depois?.foco, await edge.evaluate(`document.querySelectorAll('.grade-menu').length`)];
    await edge.evaluate(`(window.__pc = ${IT('pc')}, true)`);
    await pedir(`/api/personagens/${id}/mesa`, 'PUT', { ...mesa, itens: mesa.itens.filter(item => item.id !== 'pc'), quando: new Date().toISOString() });
    await espere('!window.__pc.isConnected', 80);
    await edge.sleep(300);
    const aviso = () => edge.evaluate(`document.querySelector('[data-cc-grade] .grade-aviso')?.textContent ?? ''`);
    visto.sumiu = [await menu(), await aviso()];
    // O item que só mudou de lugar também fecha o menu: as ações eram as de lá.
    await clicar(await meio(IT('espada')), 'right');
    const daEspada = Boolean(await menu());
    await edge.evaluate(`(window.__pc = ${IT('espada')}, true)`);
    await pedir(`/api/personagens/${id}/mesa`, 'PUT', { ...mesa, itens: mesa.itens.map(item => (item.id === 'espada' ? { ...item, grade: { ...item.grade, lugar: 'esconderijo', x: 0, y: 5, rev: 2 } } : item)), quando: new Date().toISOString() });
    await espere('!window.__pc.isConnected', 80);
    await edge.sleep(300);
    visto.mudou = [daEspada, await menu(), await aviso()];
    await pedir(`/api/personagens/${id}/mesa`, 'PUT', { ...mesa, quando: new Date().toISOString() });
    const ok = js(visto.desiste) === js([true, null, false, 0]) && js(visto.soUm) === js(['cinto', 'droga']) && js(visto.cantos) === js([true, true, true])
      && visto.fica[0] && visto.fica[1] && visto.fica[2] && visto.fica[1] === visto.fica[3] && visto.fica[4] === 1 && js(visto.sumiu) === js([null, 'Isso não está mais aqui.']) && js(visto.noMesmo) === js(['bolsos', 'agent', 1]) && js(visto.borda) === js(['*por', true, true])
      && js(visto.mudou) === js([true, null, 'Sword mudou de lugar: abra o menu de novo.']);
    return [ok, js(visto)];
  });

  await r.passo('C158: no celular, segurar e soltar abre o menu numa folha no pé, com linhas de 44 px, e o ⋯ do item escolhido também; o toque rápido só escolhe; em combate, Guardar o colete aparece apagado com o porquê, e nada é pedido', async () => {
    await tela(390, 844, true);
    await edge.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await pedir(`/api/personagens/${id}/mesa`, 'PUT', { ...mesa, emCombate: true, quando: new Date().toISOString() });
    await abrir();
    await espere(`!!${IT('pc')} && /Em combate/.test(document.querySelector('[data-cc-grade-status]').textContent)`);
    await edge.sleep(400);
    const antes = await idsDosPedidos();
    const visto = {};
    const toque = async (p, ms = 40) => { await edge.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] }); await edge.sleep(ms); await edge.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await edge.sleep(450); };
    await toque(await meio(IT('pc')));
    visto.toque = [await menu(), await edge.evaluate(`document.querySelector('[data-cc-grade] .selecionado')?.dataset.itemId ?? ''`)];
    const botoes = await edge.evaluate(`[...document.querySelectorAll('[data-cc-grade-painel] .grade-painel-acoes button')].filter(b => b.getClientRects().length).map(b => b.dataset.painel ?? 'principal').join()`);
    await toque(await meio(`document.querySelector('[data-cc-grade-painel] [data-painel="menu"]')`));
    visto.pontinhos = [botoes, (await menu())?.topo];
    await toque({ x: 195, y: 60 });
    visto.fechou = [await menu(), await edge.evaluate(`document.querySelector('[data-cc-grade] .selecionado')?.dataset.itemId ?? ''`)];
    await toque(await meio(IT('colete')), 600);
    visto.segurou = await menu();
    visto.folha = await edge.evaluate(`(() => { const c = ${MENU}?.getBoundingClientRect(); return c ? [${MENU}.querySelector('img').getBoundingClientRect().width, Math.round(c.left), Math.round(c.width), Math.round(innerHeight - c.bottom), getComputedStyle(${MENU}.querySelector('.fechar-menu')).display] : null; })()`);
    visto.porque = await edge.evaluate(`${LINHA('lugar')}?.querySelector('.motivo')?.textContent ?? ''`);
    await edge.shot('menu-celular');
    await toque(await meio(LINHA('lugar')));
    visto.apagada = [(await menu())?.linhas[0], (await idsDosPedidos()).length - antes.length];
    await toque(await meio(`${MENU}.querySelector('.fechar-menu')`));
    visto.x = await menu();
    await edge.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await edge.send('Emulation.clearDeviceMetricsOverride');
    await pedir(`/api/personagens/${id}/mesa`, 'PUT', { ...mesa, quando: new Date().toISOString() });
    const ok = js(visto.toque) === js([null, 'pc']) && /menu/.test(visto.pontinhos[0]) && !/girar|dividir/.test(visto.pontinhos[0]) && /Computer/.test(visto.pontinhos[1] ?? '') && js(visto.fechou) === js([null, 'pc'])
      && visto.segurou?.linhas[0] === '!lugar' && visto.segurou.foco === 'mover' && visto.segurou.dentro && visto.segurou.alturas >= 44 && js(visto.folha) === js([56, 0, 390, 0, 'grid']) && /^Em combate/.test(visto.porque) && js(visto.apagada) === js(['!lugar', 0]) && visto.x === null;
    return [ok, js(visto)];
  });

  await r.passo('C151: o painel Grupo na página Personagens do mestre, com a última ficha que a mesa mandou: a arma, a munição, as curas e os avisos; quem não foi para a mesa fica de fora; o nome abre a ficha; cabe no celular', async () => {
    const { dados: { personagem: semMesa } } = await pedir('/api/personagens', 'POST', { nome: 'Sem Mesa' });
    const quadro = `document.querySelector('[data-cc-grupo] .grupo-ficha[data-personagem="${id}"]')`;
    const telas = {};
    for (const [nome, l, a, celular] of [['celular', 390, 844, true], ['fullhd', 1920, 1080]]) {
      await tela(l, a, Boolean(celular));
      await edge.ir(`${wiki}/#personagens`, 1200);
      const veio = await espere(`!!${quadro}`);
      await edge.sleep(400);
      telas[nome] = [veio, await edge.evaluate(`(() => { const el = ${quadro}; return [document.documentElement.scrollWidth <= innerWidth, getComputedStyle(el).display !== 'inline' && el.getBoundingClientRect().width > 200]; })()`)];
      await edge.shot(`grupo-${nome}`);
    }
    const texto = await edge.evaluate(`${quadro}.textContent.replace(/\\s+/g, ' ').trim()`);
    const semMesaFora = await edge.evaluate(`!document.querySelector('[data-cc-grupo] [data-personagem="${semMesa.id}"]')`);
    await edge.evaluate(`${quadro}.querySelector('[data-grupo-abrir]').click(), true`);
    const abriuFicha = await espere(`location.hash === '#ficha/${id}'`);
    await edge.send('Emulation.clearDeviceMetricsOverride');
    return [js(Object.values(telas)) === js([[true, [true, true]], [true, [true, true]]]) && /Kaz Inventário/.test(texto) && /HP 32\/45/.test(texto) && /2× Speedheal/.test(texto) && /1 para organizar/.test(texto) && /A mesa mandou em/.test(texto) && semMesaFora && abriuFicha,
      js({ telas, texto, semMesaFora, abriuFicha })];
  });

  await r.passo('C161: a mochila fora das costas, na wiki: no Guardado, a grade "Dentro de…" com o que está nela, no celular e na tela cheia; pegar dela vai para a fila, e ela cheia não se oferece para o bolso nem para dentro dela', async () => {
    const { dados: { personagem: { id: outro } } } = await pedir('/api/personagens', 'POST', { nome: 'Kaz Mochila' });
    await pedir(`/api/personagens/${outro}/foundry`, 'PUT', { ator: 'mochila14', nomeAtor: 'Kaz Mochila', geracao: 14 });
    const comMochila = regras.lugaresDoPersonagem({ moradia: { descricao: 'Apartamento' }, mochilas: [{ id: 'm', nome: 'Mochila de couro', tamanho: '5x7' }] });
    const couro = linha('m', 'core_gear:carryall', 'esconderijo', 0, 0, { linha: { nome: 'Mochila de couro' } });
    couro.regra = { ...couro.regra, mochila: '5x7' };
    couro.tamanho = regras.tamanhoDoItem({ ...couro.regra, name: 'Mochila de couro' });
    const enviada = await pedir(`/api/personagens/${outro}/mesa`, 'PUT', { ...mesa, ator: 'mochila14', lugares: comMochila, itens: [couro, linha('pc', 'core_gear:computer', 'mochila:m', 0, 0), linha('agent', 'core_gear:agent', 'mochila:m', 4, 6), linha('lanterna', 'core_gear:flashlight', 'bolsos', 0, 0)] });
    const telas = {};
    for (const [nome, l, a, celular] of [['celular', 390, 844, true], ['fullhd', 1920, 1080]]) {
      await tela(l, a, Boolean(celular));
      await edge.ir(`${wiki}/#ficha/${outro}`, 1200);
      await espere(`!!document.querySelector('[data-cc-tab="inventario"]')`);
      await edge.evaluate(`document.querySelector('[data-cc-tab="inventario"]').click(), true`);
      await espere(`!!document.querySelector('[data-cc-grade] .grade-inventario.editavel')`);
      if (celular) await edge.evaluate(`[...document.querySelectorAll('.cc-grade-abas [role="tab"]')].find(aba => /Guardado/.test(aba.textContent)).click(), true`);
      await espere(`!!${IT('pc')}`);
      await edge.sleep(400);
      telas[nome] = await edge.evaluate(`(() => {
        const pc = ${IT('pc')}, lugar = pc.closest('[data-lugar]'), caixa = lugar.getBoundingClientRect();
        return [lugar.dataset.lugar, lugar.getAttribute('style'), /Dentro de Mochila de couro/i.test(pc.closest('.grade-bloco').textContent), pc.closest('.grade-grades').dataset.grupo, lugar.contains(${IT('agent')}), caixa.width > 150 && caixa.right <= innerWidth + 1, document.documentElement.scrollWidth <= innerWidth];
      })()`);
      await edge.evaluate(`${IT('pc')}.scrollIntoView({ block: 'center' }), true`);
      await edge.shot(`mochila-${nome}`);
    }
    const escolher = item => edge.evaluate(`(() => { const el = ${IT(item)}; el.scrollIntoView({ block: 'center' }); const c = el.getBoundingClientRect(); const p = { bubbles: true, cancelable: true, clientX: c.left + c.width / 2, clientY: c.top + c.height / 2, button: 0, pointerId: 1, isPrimary: true }; el.dispatchEvent(new PointerEvent('pointerdown', p)); window.dispatchEvent(new PointerEvent('pointerup', p)); return true; })()`);
    await edge.evaluate(`document.querySelector('[data-cc-grade-painel] [data-painel="soltar"]')?.click(), true`);
    // Os destinos dela e o Pegar do que está dentro.
    await escolher('m');
    await espere(`/nas costas/i.test((document.querySelector('[data-cc-grade-painel] [data-painel-principal]') || {}).textContent)`);
    const dela = await edge.evaluate(`[document.querySelector('[data-cc-grade-painel] [data-painel-principal]')?.textContent.trim(), [...document.querySelectorAll('[data-cc-grade-painel] [data-painel-mover] option')].map(opcao => opcao.textContent.trim()).filter(Boolean).join('|')]`);
    await escolher('agent');
    await espere(`/Pegar/i.test((document.querySelector('[data-cc-grade-painel] [data-painel-principal]') || {}).textContent)`);
    await edge.evaluate(`document.querySelector('[data-cc-grade-painel] [data-painel-principal]').click(), true`);
    let op;
    for (let i = 0; i < 40 && !op; i++) { await edge.sleep(100); [op] = (await pedir(`/api/personagens/${outro}/inventario/ops`)).dados.ops; }
    await edge.send('Emulation.clearDeviceMetricsOverride');
    const certa = ['mochila:m', '--l: 5; --a: 7', true, 'guardado', true, true, true];
    return [enviada.status === 200 && js(telas) === js({ celular: certa, fullhd: certa }) && /^Pôr nas costas/i.test(dela[0]) && !/Bolsos|Cinto|Dentro de/i.test(dela[1]) && op?.item === 'agent' && ['bolsos', 'cinto'].includes(op?.para?.lugar),
      js({ enviada: enviada.status, telas, dela, op })];
  });
};

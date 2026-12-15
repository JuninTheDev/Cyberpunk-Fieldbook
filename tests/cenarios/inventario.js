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
  const mandada = await pedir(`/api/personagens/${id}/mesa`, 'PUT', { ator: 'inventario14', geracao: 14, quando: new Date().toISOString(), stats: { BODY: 7 }, hp: { atual: 32, max: 45 }, eddies: 1240, lugares, emCombate: false, itens });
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
};

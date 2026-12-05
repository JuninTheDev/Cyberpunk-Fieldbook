// A acessibilidade medida no navegador (a fase 4 da reestruturação de UX, 2026-12-05): o teste antigo lia as cores em hex
// do CSS, e uma regra nova por cima delas passava sem ser vista. Aqui se mede o que a tela mostra:
// - o contraste do texto (4,5:1, ou 3:1 no texto grande) em todas as páginas do menu, nas abas da ficha, na loja do
//   personagem, nas abas da loja do mestre e no NetWire;
// - a borda da busca contra o fundo dela (3:1, o mínimo para um contorno);
// - os botões − e + com 32 px quando a tela é de toque.
const fs = require('fs');
const path = require('path');
const { abrir } = require('../lib/wiki');

// O medidor roda na página: a cor do texto contra o fundo que ele tem de fato (os fundos com transparência se somam até
// o primeiro opaco; sem nenhum, o preto). Só os elementos visíveis com texto próprio; o texto desligado não conta.
const MEDIDOR = `(() => {
  const rgba = valor => { const n = (valor.match(/[\\d.]+/g) || []).map(Number); return { r: n[0] || 0, g: n[1] || 0, b: n[2] || 0, a: n.length > 3 ? n[3] : 1 }; };
  const sobre = (cima, baixo) => ({ r: cima.r * cima.a + baixo.r * (1 - cima.a), g: cima.g * cima.a + baixo.g * (1 - cima.a), b: cima.b * cima.a + baixo.b * (1 - cima.a), a: 1 });
  const fundo = el => {
    const camadas = [];
    for (let no = el; no && no.nodeType === 1; no = no.parentElement) {
      const c = rgba(getComputedStyle(no).backgroundColor);
      if (c.a > 0) camadas.push(c);
      if (c.a >= 1) break;
    }
    return camadas.reverse().reduce((baixo, cima) => sobre(cima, baixo), { r: 0, g: 0, b: 0, a: 1 });
  };
  const luz = c => { const canal = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * canal(c.r) + 0.7152 * canal(c.g) + 0.0722 * canal(c.b); };
  const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const ruins = [];
  let total = 0;
  for (const el of document.querySelectorAll('body *')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(el.tagName) || el.closest('svg, [aria-hidden="true"], [hidden]')) continue;
    if (![...el.childNodes].some(no => no.nodeType === 3 && no.textContent.trim())) continue;
    const r = el.getBoundingClientRect();
    const estilo = getComputedStyle(el);
    if (!r.width || !r.height || estilo.visibility === 'hidden' || Number(estilo.opacity) === 0) continue;
    if (el.closest(':disabled, [aria-disabled="true"]')) continue;
    total++;
    const base = fundo(el);
    const cor = sobre(rgba(estilo.color), base);
    const tamanho = parseFloat(estilo.fontSize);
    const grande = tamanho >= 24 || (tamanho >= 18.66 && Number(estilo.fontWeight) >= 700);
    const valor = contraste(cor, base);
    if (valor < (grande ? 3 : 4.5)) ruins.push(\`\${el.tagName.toLowerCase()}\${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).join('.') : ''} "\${el.textContent.trim().slice(0, 30)}" \${valor.toFixed(2)}:1\`);
  }
  return { total, ruins };
})()`;

module.exports = async ({ edge, servidores, r }) => {
  // Os roteiros das sessões ficam só na pasta de dados do servidor (fora do git); sem eles, a aba Roteiro pede o arquivo
  // e o pedido dá 404. Um roteiro curto em cada sessão deixa a aba como o mestre a vê.
  const roteiros = path.join(servidores.dados, 'campanhas', 'morana', 'roteiros');
  fs.mkdirSync(roteiros, { recursive: true });
  for (let n = 1; n <= 20; n++) fs.writeFileSync(path.join(roteiros, `sessao-${String(n).padStart(2, '0')}.md`), ['# Roteiro de teste', '', 'O texto do roteiro, para medir o contraste.', ''].join('\n'));
  const medir = () => edge.evaluate(MEDIDOR);
  const clicar = async (seletor, espera = 300) => { await edge.evaluate(`document.querySelector(${JSON.stringify(seletor)})?.click()`); await edge.sleep(espera); };
  const juntar = (lista, onde, medida) => { for (const ruim of medida.ruins) lista.push(`${onde}: ${ruim}`); return medida.total; };
  const resumo = (ruins, total) => [ruins.length === 0, ruins.length ? ruins.slice(0, 6).join(' | ') : `${total} textos medidos`];

  await edge.ir(`${servidores.local}/`);
  // O medidor mesmo: um texto de 3,3:1 (o cinza #5f5f5f no preto) cai no tamanho de leitura e passa no texto grande.
  await r.passo('o medidor acusa o texto pequeno de 3,3:1 e aceita o mesmo texto grande', async () => {
    const amostra = async tamanho => {
      await edge.evaluate(`(() => { const p = document.createElement('p'); p.id = 'medidor-amostra'; p.textContent = 'Amostra de contraste'; p.style.cssText = 'color: #5f5f5f; background: #000; font-size: ${tamanho}px; font-weight: 400'; document.getElementById('content').prepend(p); })()`);
      try { return (await medir()).ruins.some(ruim => ruim.includes('Amostra de contraste')); } finally { await edge.evaluate(`document.getElementById('medidor-amostra')?.remove()`); }
    };
    const pequeno = await amostra(16);
    const grande = await amostra(28);
    return [pequeno && !grande, `16 px acusado ${pequeno} · 28 px acusado ${grande}`];
  });
  // As páginas das duas abas da barra (Campanha e Sistema) e as abas de cada página (as partes de uma sessão). Menos os
  // Livros de referência: a página procura os PDFs, que ficam fora do git (dá 404 aqui; o cenário sistema já a confere).
  await r.passo('o contraste do texto em todas as páginas do menu (4,5:1; 3:1 no texto grande)', async () => {
    const ids = () => edge.evaluate(`[...document.querySelectorAll('nav [data-page], .sidebar [data-page], .page-tabs [data-page]')].map(b => b.dataset.page)`);
    const fila = [...await ids()];
    await clicar('#tab-system', 400);
    fila.push(...await ids());
    const vistas = new Set(['sources']);
    const ruins = [];
    let total = 0;
    while (fila.length) {
      const pagina = fila.shift();
      if (vistas.has(pagina)) continue;
      vistas.add(pagina);
      await abrir(edge, pagina, 400);
      total += juntar(ruins, pagina, await medir());
      fila.push(...await ids());
    }
    return [vistas.size >= 40 && ruins.length === 0, ruins.length ? ruins.slice(0, 6).join(' | ') : `${vistas.size} páginas, ${total} textos`];
  });
  await r.passo('o contraste de um grupo fechado da barra', async () => {
    const fechou = await edge.evaluate(`(() => { const botao = document.querySelector('.nav-group:not(.collapsed) .nav-group-toggle'); botao?.click(); return !!document.querySelector('.nav-group.collapsed'); })()`);
    await edge.sleep(300);
    const ruins = [];
    const total = juntar(ruins, 'barra', await medir());
    await edge.evaluate(`document.querySelector('.nav-group.collapsed .nav-group-toggle')?.click()`);
    return [fechou && ruins.length === 0, `fechou ${fechou} · ${resumo(ruins, total)[1]}`];
  });

  const criado = await edge.evaluate(`fetch('/api/personagens', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: 'Contraste', role: 'solo' }) }).then(res => res.json())`);
  const id = criado.personagem && criado.personagem.id;
  await edge.evaluate(`wikiApp.openPage('criador', { section: ${JSON.stringify(id)} })`);
  await edge.sleep(1200);
  await clicar('.cc-steps [data-step="1"]');
  await clicar('[data-role="solo"]', 200);
  await clicar('[data-method="edgerunner"]', 1200);
  await r.passo('o contraste nas abas da ficha', async () => {
    await clicar('[data-cc-sheet]', 1200);
    const abas = await edge.evaluate(`[...document.querySelectorAll('[data-cc-tab]')].map(b => b.dataset.ccTab)`);
    const ruins = [];
    let total = 0;
    for (const aba of abas) {
      await clicar(`[data-cc-tab="${aba}"]`, 400);
      total += juntar(ruins, `ficha/${aba}`, await medir());
    }
    return [abas.length >= 8 && resumo(ruins, total)[0], `${abas.length} abas · ${resumo(ruins, total)[1]}`];
  });
  await r.passo('o contraste na loja do personagem, com um item no pedido', async () => {
    await edge.evaluate(`fetch('/api/personagens/${id}/foundry', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ator: 'abc', nomeAtor: 'Contraste', versao: 1 }) })`);
    await edge.evaluate(`wikiApp.openPage('loja', { section: ${JSON.stringify(id)} })`);
    await edge.sleep(1500);
    await edge.evaluate(`(() => { const s = document.querySelector('[data-shop-busca]'); s.value = 'pistola pesada'; s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await edge.sleep(300);
    await clicar('[data-pedido-por="core_weapons:heavy-pistol"]', 400);
    const noPedido = await edge.evaluate(`document.querySelectorAll('.shop-stepper button').length`);
    const ruins = [];
    const total = juntar(ruins, 'loja do personagem', await medir());
    return [noPedido > 0 && ruins.length === 0, `${noPedido} botões − e + · ${resumo(ruins, total)[1]}`];
  });
  await r.passo('o contraste nas abas da loja do mestre e no NetWire', async () => {
    const ruins = [];
    let total = 0;
    await abrir(edge, 'loja', 1500);
    for (const aba of ['pedidos', 'catalogo', 'regras']) {
      await clicar(`[data-gm-tab="${aba}"]`, 300);
      total += juntar(ruins, `loja do mestre/${aba}`, await medir());
    }
    await abrir(edge, 'netwire', 1200);
    total += juntar(ruins, 'netwire', await medir());
    return resumo(ruins, total);
  });
  await r.passo('a borda da busca tem 3:1 contra o fundo dela', async () => {
    await abrir(edge, 'home', 400);
    const medida = await edge.evaluate(`(() => {
      const rgba = valor => (valor.match(/[\\d.]+/g) || []).map(Number);
      const luz = ([r, g, b]) => { const canal = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b); };
      const estilo = getComputedStyle(document.getElementById('search'));
      const [x, y] = [luz(rgba(estilo.borderTopColor)), luz(rgba(estilo.backgroundColor))].sort((p, q) => q - p);
      return { borda: estilo.borderTopColor, fundo: estilo.backgroundColor, valor: (x + 0.05) / (y + 0.05), alfa: rgba(estilo.backgroundColor)[3] };
    })()`);
    return [medida.valor >= 3 && (medida.alfa === undefined || medida.alfa === 1), `${medida.borda} sobre ${medida.fundo}: ${medida.valor.toFixed(2)}:1`];
  });
  await r.passo('na tela de toque, os botões − e + têm 32 px (o criador e o pedido da loja)', async () => {
    await edge.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    try {
      const toque = await edge.evaluate(`matchMedia('(pointer: coarse)').matches`);
      const tamanhos = seletor => edge.evaluate(`[...document.querySelectorAll(${JSON.stringify(seletor)})].filter(b => b.offsetWidth).map(b => Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height))`);
      await edge.evaluate(`wikiApp.openPage('loja', { section: ${JSON.stringify(id)} })`);
      await edge.sleep(1500);
      const loja = await tamanhos('.shop-stepper button');
      await edge.evaluate(`wikiApp.openPage('criador', { section: ${JSON.stringify(id)} })`);
      await edge.sleep(1200);
      await clicar('.cc-steps [data-step="3"]', 400);
      const criador = await tamanhos('.cc-level .action');
      const menor = Math.min(...loja, ...criador);
      return [toque && loja.length > 0 && criador.length > 0 && menor >= 32, `toque ${toque} · loja ${loja.length} · criador ${criador.length} · o menor ${menor.toFixed(1)} px`];
    } finally {
      await edge.send('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {});
    }
  });
  if (id) await edge.evaluate(`fetch('/api/personagens/${id}', { method: 'DELETE' })`).catch(() => {});
};

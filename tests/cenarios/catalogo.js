// Tabela comparável (Armas e Cyberware de 2077: os do Mission Kit e os do suplemento de fã aprovados) e Índice A–Z.
const { abrir, buscar, tecla, ondeParou } = require('../lib/wiki');

module.exports = async ({ edge, servidores, r }) => {
  await edge.ir(`${servidores.local}/`);
  await edge.evaluate(`document.querySelector('#tab-system').click()`);
  const linhas = () => edge.evaluate(`[...document.querySelectorAll('.compare-table tbody tr')].map(tr => [...tr.cells].map(td => td.textContent))`);
  const verComo = vista => edge.evaluate(`document.querySelector('.view-switch [data-view="${vista}"]').click()`);
  const filtrar = (rotulo, valor) => edge.evaluate(`(() => { const s = document.querySelector('[data-filter="${rotulo}"]'); s.value = ${JSON.stringify(valor)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const ordenar = coluna => edge.evaluate(`[...document.querySelectorAll('.compare-table [data-sort]')].find(b => b.textContent === ${JSON.stringify(coluna)}).click()`);

  // Colunas das armas: Arma, Origem, Tipo, Classe, Qualidade, Perícia, Dano, CDT, Pente, Mãos, Oculta, Preço.
  await abrir(edge, 'weapons2077');
  await r.passo('Armas de 2077: vista de tabela com as 41 armas (13 do Kit e 28 do suplemento de fã)', async () => {
    await verComo('table');
    const l = await linhas();
    const cartoesVisiveis = await edge.evaluate(`[...document.querySelectorAll('#content .entry')].filter(e => e.offsetParent).length`);
    return [l.length === 41 && cartoesVisiveis === 0, `${l.length} linhas, ${cartoesVisiveis} cartões visíveis`];
  });
  await r.passo('ordenar por dano põe as de 5d6 no topo', async () => {
    await ordenar('Dano');
    const l = await linhas();
    return [l[0][6].startsWith('5d6') && l[1][6].startsWith('5d6') && !l[40][6].startsWith('5d6'), l.slice(0, 3).map(x => `${x[0]} ${x[6]}`).join(' | ')];
  });
  await r.passo('ordenar por preço (maior primeiro)', async () => {
    await ordenar('Preço');
    const l = await linhas();
    return [/1\.000eb/.test(l[0][11]), l.slice(0, 2).map(x => `${x[0]} ${x[11]}`).join(' | ')];
  });
  await r.passo('filtro Classe = Smart dá 9 armas (3 do Kit e 6 do suplemento)', async () => {
    await filtrar('Classe', 'Smart');
    const l = await linhas();
    const contagem = await edge.evaluate(`document.querySelector('.compare-count').textContent`);
    return [l.length === 9 && l.every(x => x[3] === 'Smart'), `${l.length} | ${contagem}`];
  });
  await r.passo('filtro Origem = Mission Kit dá as 13 armas do Kit', async () => {
    await filtrar('Classe', '');
    await filtrar('Origem', 'Mission Kit');
    const l = await linhas();
    await filtrar('Origem', '');
    return [l.length === 13 && l.every(x => x[1] === 'Mission Kit'), `${l.length} | ${l.map(x => x[0].split(' ').pop()).join(', ')}`];
  });
  await edge.shot('tabela-armas');
  await r.passo('a vista fica salva ao voltar à página', async () => {
    await abrir(edge, 'combat');
    await abrir(edge, 'weapons2077', 400);
    const tabela = await edge.evaluate(`!document.querySelector('.compare-panel').hidden`);
    return [tabela, ''];
  });
  await r.passo('clicar numa linha abre o cartão', async () => {
    await edge.evaluate(`[...document.querySelectorAll('.compare-table tbody tr')].find(tr => tr.cells[0].textContent === 'Arasaka HJKE-11 Yukimura').click()`);
    await edge.sleep(900);
    const parou = await ondeParou(edge);
    const hash = await edge.evaluate('decodeURIComponent(location.hash)');
    return [parou.foco === 'Arasaka HJKE-11 Yukimura' && hash === '#weapons2077/arasaka-hjke-11-yukimura', `foco "${parou.foco}" | ${hash}`];
  });
  await r.passo('com a tabela salva, a busca abre o cartão visível', async () => {
    await verComo('table');
    await buscar(edge, 'Militech M-76E Omaha');
    await tecla(edge, 'Enter');
    await edge.sleep(900);
    const visivel = await edge.evaluate(`!![...document.querySelectorAll('#content .entry')].find(e => e.dataset.toc === 'Militech M-76E Omaha')?.offsetParent`);
    return [visivel, ''];
  });
  await r.passo('a tabela não vira seção da barra "Nesta página"', async () => {
    const chips = await edge.evaluate(`[...document.querySelectorAll('.page-toc [data-toc-index]')].map(b => b.textContent)`);
    return [!chips.includes('Comparar') && !chips.includes('Tabela') && chips.includes('Pistolas'), chips.slice(0, 6).join(', ')];
  });
  await verComo('cards');

  // Colunas do cyberware: Implante, Origem, Categoria, Instalação, Humanidade, Preço.
  await abrir(edge, 'cyberware2077');
  await r.passo('Cyberware de 2077: tabela com os 37 implantes (os Berserk e Sandevistan incluídos), Humanidade do maior para o menor', async () => {
    await verComo('table');
    await ordenar('Humanidade');
    const l = await linhas();
    return [l.length === 37 && l[0][4].startsWith('14') && l.some(x => x[0] === 'Militech Falcon Sandevistan'), `${l.length} | ${l[0][0]} ${l[0][4]}`];
  });
  await r.passo('filtro de instalação no hospital', async () => {
    await filtrar('Instalação', 'Hospital');
    const l = await linhas();
    return [l.length > 0 && l.every(x => x[3] === 'Hospital'), `${l.length} implantes`];
  });
  await verComo('cards');

  await r.passo('Índice A–Z lista cartões e fichas', async () => {
    await abrir(edge, 'indice', 400);
    const itens = await edge.evaluate(`[...document.querySelectorAll('.index-item strong')].map(s => s.textContent)`);
    return [itens.length > 200 && itens.includes('Arasaka HJKE-11 Yukimura') && itens.includes('Guarda-costas'), `${itens.length} itens`];
  });
  await r.passo('filtro do índice ("yukimura")', async () => {
    const visiveis = await edge.evaluate(`(() => { const f = document.getElementById('index-filter'); f.value = 'yukimura'; f.dispatchEvent(new Event('input')); return [...document.querySelectorAll('.index-item')].filter(i => i.offsetParent).map(i => i.querySelector('strong').textContent); })()`);
    return [visiveis.length === 1, visiveis.join(', ')];
  });
  await edge.shot('indice');
  await r.passo('clicar no item abre o cartão', async () => {
    await edge.evaluate(`[...document.querySelectorAll('.index-item')].find(i => i.offsetParent).click()`);
    await edge.sleep(900);
    const parou = await ondeParou(edge);
    return [parou.pagina === 'weapons2077' && parou.foco === 'Arasaka HJKE-11 Yukimura', `${parou.pagina} | foco "${parou.foco}"`];
  });

  if (!servidores.rede) return;
  await r.passo('visão dos jogadores: índice sem as fichas de NPC do mestre', async () => {
    await edge.ir(`${servidores.rede}/#indice`, 2500);
    const itens = await edge.evaluate(`[...document.querySelectorAll('.index-item strong')].map(s => s.textContent)`);
    return [itens.includes('Arasaka HJKE-11 Yukimura') && !itens.includes('Guarda-costas'), `${itens.length} itens`];
  });
  // O modelo de catálogo (a fase 4 da reestruturação de UX, 2026-12-05): a grade vem primeiro; as regras ficam recolhidas,
  // com um chip por seção (o chip, o endereço da seção e o "Nesta página" abrem o bloco); os números do item numa linha
  // só; e o "Recursos: —" de um item sem recurso sai do cartão.
  await r.passo('catálogo: a grade primeiro, as regras em chips recolhidos; o chip e o endereço da seção abrem; sem "Recursos: —"', async () => {
    await edge.ir(`${servidores.local}/?catalogo#weapons2077`, 1500);
    const inicio = await edge.evaluate(`({
      primeiro: Math.round(document.querySelector('#content .entry').getBoundingClientRect().top + scrollY),
      chips: [...document.querySelectorAll('#content [data-regra]')].map(b => b.textContent),
      fechado: !document.querySelector('.catalogo-regras-corpo').open,
      vazios: [...document.querySelectorAll('#content .entry')].filter(e => /Recursos: —/.test(e.textContent)).length,
      comRecurso: [...document.querySelectorAll('#content .entry-excellent')].length,
      linha: getComputedStyle(document.querySelector('#content .entry-stats')).display
    })`);
    await edge.evaluate(`[...document.querySelectorAll('#content [data-regra]')].find(b => b.textContent === 'Power').click()`);
    await edge.sleep(700);
    const peloChip = await edge.evaluate(`(() => { const s = [...document.querySelectorAll('.catalogo-regras-corpo > .section')].find(x => x.querySelector('h3').textContent.trim().startsWith('Power')); return document.querySelector('.catalogo-regras-corpo').open && Math.abs(s.getBoundingClientRect().top) < 400; })()`);
    await edge.ir(`${servidores.local}/?catalogo-secao#weapons2077/tech`, 1500);
    const peloEndereco = await edge.evaluate(`(() => { const s = [...document.querySelectorAll('.catalogo-regras-corpo > .section')].find(x => x.querySelector('h3').textContent.trim().startsWith('Tech')); return document.querySelector('.catalogo-regras-corpo').open && Math.abs(s.getBoundingClientRect().top) < 400; })()`);
    await verComo('table');
    const naTabela = await edge.evaluate(`getComputedStyle(document.querySelector('.catalogo-regras')).display`);
    await verComo('cards');
    const ok = inicio.primeiro < 1000 && inicio.chips.join() === 'Rebuilds,Power,Smart,Munição Smart melhorada,Tech,Qualidade das armas' && inicio.fechado && inicio.vazios === 0 && inicio.comRecurso > 0 && inicio.linha === 'flex' && peloChip && peloEndereco && naTabela === 'none';
    return [ok, JSON.stringify({ ...inicio, peloChip, peloEndereco, naTabela })];
  });
  // As tabelas longas (a fase 4 da reestruturação de UX): com mais de 12 linhas, a caixa fica com até 70% da altura da
  // tela e rola por dentro, com o cabeçalho fixo (e opaco) no alto dela; a curta fica como era. Vale para a tabela de
  // comparação do catálogo. No celular, a tabela que vira cartões fica inteira; a que continua tabela mantém a caixa.
  await r.passo('tabelas longas: até 70% da tela, rolando por dentro com o cabeçalho fixo; no celular, os cartões inteiros', async () => {
    const medir = `(() => {
      const caixas = [...document.querySelectorAll('#content .table-wrap')].filter(w => w.offsetHeight);
      const longa = caixas.reduce((maior, w) => (w.querySelectorAll('tbody tr').length > (maior ? maior.querySelectorAll('tbody tr').length : 0) ? w : maior), null);
      const curta = caixas.find(w => w.querySelectorAll('tbody tr').length <= 12);
      const th = longa.querySelector('thead th');
      longa.scrollTop = 400;
      const fundo = getComputedStyle(th).backgroundColor;
      return {
        linhas: longa.querySelectorAll('tbody tr').length,
        altura: Math.round(longa.getBoundingClientRect().height), tela: innerHeight,
        rola: longa.scrollTop > 0,
        cabecalho: Math.round(th.getBoundingClientRect().top - longa.getBoundingClientRect().top),
        opaco: !/rgba\\(.*, 0(\\.\\d+)?\\)$/.test(fundo) && fundo !== 'transparent',
        curta: curta ? getComputedStyle(curta).maxHeight : 'sem curta',
        treze: caixas.filter(w => w.querySelectorAll('tbody tr').length === 13).map(w => getComputedStyle(w).maxHeight !== 'none')
      };
    })()`;
    await edge.ir(`${servidores.local}/?tabelas#gear`, 1500);
    const equipamento = await edge.evaluate(medir);
    await edge.ir(`${servidores.local}/?tabelas-cyber#cyberware`, 1500);
    const cyberware = await edge.evaluate(medir);
    await edge.ir(`${servidores.local}/?tabelas-comparar#weapons2077`, 1500);
    await verComo('table');
    const comparar = await edge.evaluate(medir);
    await verComo('cards');
    await edge.celular(true);
    await edge.ir(`${servidores.local}/?tabelas-celular#skills`, 1500);
    const cartoes = await edge.evaluate(`(() => { const w = [...document.querySelectorAll('#content .table-wrap')].find(x => x.querySelector('.tabela-cartao') && x.querySelectorAll('tbody tr').length > 12); return w ? getComputedStyle(w).maxHeight : 'sem tabela'; })()`);
    await edge.ir(`${servidores.local}/?tabelas-celular-gear#gear`, 1500);
    const celularTabela = await edge.evaluate(`(() => { const w = [...document.querySelectorAll('#content .table-wrap')].find(x => !x.querySelector('.tabela-cartao') && x.querySelectorAll('tbody tr').length > 12); return w ? getComputedStyle(w).maxHeight : 'sem tabela'; })()`);
    await edge.celular(false);
    const caixa = m => m.linhas > 12 && Math.abs(m.altura - Math.round(m.tela * 0.7)) <= 2 && m.rola && Math.abs(m.cabecalho) <= 1 && m.opaco;
    const ok = caixa(equipamento) && equipamento.curta === 'none' && caixa(comparar) && cyberware.treze.length > 0 && cyberware.treze.every(Boolean)
      && cartoes === 'none' && celularTabela !== 'none' && celularTabela !== 'sem tabela';
    return [ok, JSON.stringify({ cartoes, celularTabela, cyberware: cyberware.treze, equipamento, comparar })];
  });
  // Lista e detalhe (a fase 4 da reestruturação de UX): a partir de 1600 px, a Tabela é a vista padrão enquanto a
  // pessoa não escolhe uma, e a linha (clique ou Enter) mostra o cartão na coluna da direita (380 px), sem sair da
  // tabela; "Ver na página de cartões" leva ao cartão. Abaixo de 1600 px, como antes: cartões, e a linha abre o cartão.
  await r.passo('tela larga: a Tabela com o cartão do item fixo à direita; o clique e o Enter trocam o cartão; abaixo de 1600 px, como antes', async () => {
    const largura = width => edge.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
    const limpar = `['vista-weapons2077', 'vista-escolhida-weapons2077'].forEach(k => localStorage.removeItem('night-city-' + k))`;
    const estado = `(() => {
      const painel = document.querySelector('.compare-panel');
      const linhas = [...document.querySelectorAll('.compare-table tr[data-card]')];
      const cartao = document.querySelector('.nw-side .compare-detalhe .entry');
      return {
        tabela: !painel.hidden, pagina: wikiApp.currentPage(),
        cartao: cartao ? cartao.querySelector('h3, h4').textContent.trim() : '',
        lado: Math.round(document.querySelector('.nw-side').getBoundingClientRect().width),
        ativa: linhas.findIndex(l => l.getAttribute('aria-current') === 'true'),
        nomes: linhas.map(l => l.cells[0].textContent.trim()),
        foco: linhas.every(l => l.tabIndex === 0)
      };
    })()`;
    let largo, guardada, clique, enter, encolheu, cresceu, voltar, escolhido, estreito, estreitoClique;
    try {
      await largura(1700);
      await edge.ir(`${servidores.local}/?largo#weapons2077`, 800);
      await edge.evaluate(limpar);
      await edge.ir(`${servidores.local}/?largo-limpo#weapons2077`, 1200);
      largo = await edge.evaluate(estado);
      // A Tabela automática não fica guardada como a vista da página (numa tela menor, o padrão segue os cartões).
      guardada = await edge.evaluate(`localStorage.getItem('night-city-vista-weapons2077')`);
      await edge.evaluate(`document.querySelectorAll('.compare-table tr[data-card]')[5].click()`);
      await edge.sleep(300);
      clique = await edge.evaluate(estado);
      await edge.evaluate(`document.querySelectorAll('.compare-table tr[data-card]')[8].focus()`);
      for (const type of ['keyDown', 'keyUp']) await edge.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await edge.sleep(300);
      enter = await edge.evaluate(estado);
      // A janela estreita no meio: o cartão sai da coluna (volta o "Nesta página"); larga de novo, ele volta.
      await largura(1400);
      await edge.sleep(400);
      encolheu = await edge.evaluate(`({ cartao: !!document.querySelector('.nw-side .compare-detalhe'), foco: [...document.querySelectorAll('.compare-table tr[data-card]')].some(l => l.tabIndex === 0) })`);
      await largura(1700);
      await edge.sleep(400);
      cresceu = (await edge.evaluate(estado)).cartao;
      await edge.evaluate(`document.querySelector('.nw-side [data-detalhe-abrir]').click()`);
      await edge.sleep(900);
      voltar = { ...(await ondeParou(edge)), tabela: (await edge.evaluate(estado)).tabela };
      // Quem escolhe os Cartões no "Ver como" fica com eles, mesmo na tela larga.
      await edge.ir(`${servidores.local}/?largo-escolha#weapons2077`, 1200);
      await verComo('cards');
      await edge.ir(`${servidores.local}/?largo-escolhido#weapons2077`, 1200);
      escolhido = await edge.evaluate(estado);
      await largura(1400);
      await edge.evaluate(limpar);
      await edge.ir(`${servidores.local}/?estreito#weapons2077`, 1200);
      estreito = await edge.evaluate(estado);
      await verComo('table');
      await edge.sleep(300);
      await edge.evaluate(`document.querySelectorAll('.compare-table tr[data-card]')[5].click()`);
      await edge.sleep(900);
      estreitoClique = await ondeParou(edge);
    } finally {
      await edge.evaluate(limpar).catch(() => {});
      await edge.send('Emulation.clearDeviceMetricsOverride');
    }
    const ok = largo.tabela && largo.cartao === largo.nomes[0] && largo.ativa === 0 && largo.lado === 380 && largo.foco
      && clique.tabela && clique.pagina === 'weapons2077' && clique.cartao === clique.nomes[5] && clique.ativa === 5
      && enter.cartao === enter.nomes[8] && enter.ativa === 8 && guardada === 'cards'
      && !encolheu.cartao && !encolheu.foco && cresceu === enter.nomes[8]
      && voltar.pagina === 'weapons2077' && !voltar.tabela && voltar.foco === enter.nomes[8]
      && !escolhido.tabela && escolhido.cartao === ''
      && !estreito.tabela && estreito.cartao === '' && estreitoClique.foco === clique.nomes[5];
    return [ok, JSON.stringify({ guardada, encolheu, cresceu, largo: { ...largo, nomes: largo.nomes.slice(0, 2) },clique: [clique.cartao, clique.ativa], enter: [enter.cartao, enter.ativa], voltar, escolhido: [escolhido.tabela, escolhido.cartao], estreito: [estreito.tabela, estreito.cartao], estreitoClique })];
  });
};

// A aba Narrar da sessão, no navegador: o mestre abre a sessão, lê a abertura, segue para a entrada, escolhe um caminho,
// fixa cartões, volta pelo Voltar do navegador, mexe na hora e no alarme (que mostram os gatilhos) e abre no celular. A
// aba Roteiro continua com o texto inteiro, sem as linhas de marcação. Servidor e pasta de dados só deste cenário; o
// roteiro é inventado (a trama de verdade fica no servidor).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { subir } = require('../lib/servidores');
const { semRolagemLateral } = require('../lib/wiki');

const ROTEIRO = [
  '# Sessão 01: O teste',
  '',
  '## Página de mesa',
  '',
  '### O relógio',
  '',
  '- **Consulta:** relogio',
  '',
  '| Hora | Na casa |',
  '|---|---|',
  '| 22:00 | A porta abre. |',
  '| 22:30 | O carro chega: [O carro](momento:carro). |',
  '',
  '### O alarme',
  '',
  '- **Consulta:** alarme',
  '',
  '| Degrau | O que faz subir | O que a casa faz |',
  '|---|---|---|',
  '| **Calmo** | — | Nada acontece. |',
  '| **Cerco** | Um tiro. | Todos acordam. [A fuga](momento:fuga) |',
  '',
  '### As válvulas',
  '',
  '- **Consulta:** valvulas',
  '',
  '- Se a mesa travar, o telefone toca.',
  '',
  '## 1. A abertura',
  '',
  '- **Momento:** abertura',
  '',
  '> A chuva cai no telhado da casa velha.',
  '',
  'Entregue o **H-01**. Depois: [A entrada](momento:entrada).',
  '',
  '## 2. A entrada',
  '',
  '- **Momento:** entrada',
  '',
  '**Escolha:** Por onde o grupo entra?',
  '',
  '- [A janela](momento:janela) · Atletismo DV13',
  '- [O telhado](momento:telhado) · sem câmeras',
  '',
  '### Caminho 1 · A janela',
  '',
  '- **Momento:** janela',
  '',
  '> Uma janela aberta, com a cortina batendo.',
  '',
  '- **Se der certo** → [O carro](momento:carro).',
  '',
  '### Caminho 2 · O telhado',
  '',
  '- **Momento:** telhado',
  '',
  'Telhas soltas. Vai para [o sótão](momento:sotao).',
  '',
  '## 3. O carro',
  '',
  '- **Momento:** carro',
  '',
  'O carro chega.',
  '',
  '## 4. A fuga',
  '',
  '- **Momento:** fuga',
  '',
  'Correm.',
  '',
  '## Handouts',
  '',
  '### H-01 · O bilhete',
  '',
  '> Venha sozinho.'
].join('\n');

module.exports = async ({ edge, r }) => {
  const porta = 8776;
  const base = `http://127.0.0.1:${porta}`;
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-narrar-'));
  const api = async (caminho, { method = 'GET', body } = {}) => {
    const resposta = await fetch(base + caminho, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const texto = await resposta.text();
    let json = null;
    try { json = JSON.parse(texto); } catch { /* texto puro */ }
    return { status: resposta.status, json, texto };
  };
  let servidor = null;
  try {
    servidor = await subir(porta, { HOST: '127.0.0.1', GM_KEY: '', DADOS_PERSONAGENS: dados });
    const campanha = (await api('/api/campanhas', { method: 'POST', body: { nome: 'Cena de teste' } })).json.campanha;
    await api(`/api/campanhas/${campanha.id}/roteiros/01-sessao`, { method: 'PUT', body: { texto: ROTEIRO } });
    // Um roteiro sem marcação: sem a aba Narrar.
    await api(`/api/campanhas/${campanha.id}/roteiros/02-sem-marcas`, { method: 'PUT', body: { texto: '# Sessão 02: Simples\n\nSó texto.\n\n### H-02 · Um papel\n\n> Oi.\n' } });
    // A página dos NPCs da sessão 01 (a aba NPCs), com o retrato do Jonas (na pasta de dados, fora do git) no quadro e ao
    // lado da ficha, e imagens de fora do site (que ficam só como o nome).
    const imagens = path.join(dados, 'campanhas', campanha.id, 'roteiros', 'imagens');
    fs.mkdirSync(imagens, { recursive: true });
    fs.writeFileSync(path.join(imagens, 'jonas.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
    const retrato = `api/campanhas/${campanha.id}/imagens/jonas`;
    await api(`/api/campanhas/${campanha.id}/roteiros/01-sessao--npcs`, { method: 'PUT', body: { texto: `# Sessão 01: os NPCs\n\n| Retrato | Nome |\n|---|---|\n| ![Jonas](${retrato}) | Velho Jonas |\n\n## Velho Jonas\n\n![Velho Jonas](${retrato})\n\nO caseiro da casa velha.\n\n## De fora\n\n![Rastreador](https://exemplo.invalid/x.png) ![Fora](api/../segredo) ![Dado](data:image/png;base64,AAAA) \`![Código](${retrato})\`\n` } });
    const roteiro = `roteiro-${campanha.id}-01-sessao`;
    const narrarId = `${roteiro}--narrar`;
    const tela = () => edge.evaluate(`(() => {
      const cartao = document.querySelector('.narrar-cartao');
      return {
        hash: location.hash, titulo: cartao?.querySelector('.narrar-titulo')?.textContent || '', foco: document.activeElement?.classList.contains('narrar-titulo') || false,
        ler: [...document.querySelectorAll('.narrar-ler')].map(s => s.textContent.replace(/\\s+/g, ' ').trim()),
        botoes: [...document.querySelectorAll('.narrar-palco [data-narrar-ir]')].map(b => b.dataset.narrarIr),
        fixados: [...document.querySelectorAll('.narrar-fixados [data-narrar-ir]')].map(b => b.dataset.narrarIr),
        avisos: document.querySelector('.narrar-avisos')?.textContent.replace(/\\s+/g, ' ') || '',
        hora: document.querySelector('.narrar-hora')?.textContent || '', selo: document.querySelector('.narrar-selo')?.textContent || '',
        gatilhos: [...document.querySelectorAll('.narrar-gatilho')].map(b => b.dataset.narrarIr)
      };
    })()`);
    const esperarTitulo = async titulo => { for (let i = 0; i < 30 && (await tela()).titulo !== titulo; i++) await edge.sleep(150); return tela(); };
    const clicar = seletor => edge.evaluate(`(() => { const b = document.querySelector(${JSON.stringify(seletor)}); if (!b) throw new Error('não achei ${seletor.replace(/'/g, '')}'); b.click(); return true; })()`);

    await edge.send('Network.setBypassServiceWorker', { bypass: true });
    await edge.ir(`${base}/`, 1200);
    await edge.evaluate(`(() => { const s = document.getElementById('campaign-picker'); s.value = ${JSON.stringify(campanha.id)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await edge.sleep(900);

    await r.passo('o menu: a sessão marcada tem Roteiro, Narrar, NPCs e Handouts; a sem marcação, só Roteiro e Handouts; a aba NPCs mostra a página', async () => {
      await edge.evaluate(`wikiApp.openPage(${JSON.stringify(roteiro)})`);
      await edge.sleep(600);
      const abas = await edge.evaluate(`[...document.querySelectorAll('.page-tabs .page-tab')].map(b => b.textContent).join()`);
      const noMenu = await edge.evaluate(`[...document.querySelectorAll('#navigation .nav-item')].map(b => b.dataset.page).filter(id => id.includes('--npcs')).length`);
      await edge.evaluate(`wikiApp.openPage(${JSON.stringify(`${roteiro}--npcs`)})`);
      let npcs = '';
      for (let i = 0; i < 25 && !/Velho Jonas/.test(npcs); i++) { await edge.sleep(200); npcs = (await edge.evaluate(`document.getElementById('md-doc')?.textContent || ''`)).replace(/\s+/g, ' '); }
      await edge.evaluate(`wikiApp.openPage(${JSON.stringify(`roteiro-${campanha.id}-02-sem-marcas`)})`);
      await edge.sleep(600);
      const simples = await edge.evaluate(`[...document.querySelectorAll('.page-tabs .page-tab')].map(b => b.textContent).join()`);
      return [abas === 'Roteiro,Narrar,NPCs,Handouts' && noMenu === 0 && /Velho Jonas\s*O caseiro da casa velha/.test(npcs) && simples === 'Roteiro,Handouts', `${abas} · no menu ${noMenu} · NPCs: ${npcs.slice(0, 80)} · ${simples}`];
    });

    await r.passo('a aba NPCs mostra os retratos: ao lado da ficha e no quadro, carregados do servidor; imagem de fora do site fica só o nome', async () => {
      await edge.evaluate(`wikiApp.openPage(${JSON.stringify(`${roteiro}--npcs`)})`);
      const ler = () => edge.evaluate(`(() => {
        const doc = document.getElementById('md-doc');
        const imgs = [...(doc?.querySelectorAll('img') || [])];
        const figura = doc?.querySelector('figure.md-retrato img');
        return { n: imgs.length, carregadas: imgs.filter(i => i.complete && i.naturalWidth > 0).length, fontes: imgs.map(i => i.getAttribute('src')),
          figura: Boolean(figura), lado: figura ? getComputedStyle(figura.parentElement).float : '', alt: figura?.alt || '',
          naTabela: Boolean(doc?.querySelector('td img.md-img')), texto: (doc?.textContent || '').replace(/\\s+/g, ' ') };
      })()`);
      let t = await ler();
      for (let i = 0; i < 25 && !(t.n && t.carregadas === t.n); i++) { await edge.sleep(200); t = await ler(); }
      await edge.shot('narrar-npcs-retratos');
      const ok = t.n === 2 && t.carregadas === 2 && t.fontes.every(f => f === `api/campanhas/${campanha.id}/imagens/jonas`) && t.figura && t.lado === 'right' && t.alt === 'Velho Jonas' && t.naTabela
        && /Rastreador Fora Dado/.test(t.texto) && /Código/.test(t.texto);
      return [ok, JSON.stringify({ ...t, texto: t.texto.slice(-160) })];
    });

    await r.passo('a aba Narrar abre no primeiro momento: o texto para ler com o rótulo, o botão para a entrada e o aviso do link quebrado', async () => {
      await edge.evaluate(`wikiApp.openPage(${JSON.stringify(narrarId)})`);
      const t = await esperarTitulo('A abertura');
      await edge.shot('narrar-abertura');
      const ok = t.ler.length === 1 && /^Leia em voz alta\s*A chuva cai/.test(t.ler[0]) && t.botoes.join() === 'entrada' && /"sotao", que não existe/.test(t.avisos)
        && /data-narrar-handout="H-01"/.test(await edge.evaluate(`document.querySelector('.narrar-cartao').innerHTML`));
      return [ok, JSON.stringify(t)];
    });

    await r.passo('seguir para a entrada: o endereço guarda o momento, o foco vai ao título e a escolha mostra os dois caminhos', async () => {
      await clicar('.narrar-palco [data-narrar-ir="entrada"]');
      const t = await esperarTitulo('A entrada');
      const opcoes = await edge.evaluate(`[...document.querySelectorAll('.narrar-opcao')].map(b => b.dataset.narrarIr + ':' + b.textContent.replace(/\\s+/g, ' ').trim()).join(' | ')`);
      return [t.hash === `#${narrarId}/entrada` && t.foco && /janela:A janela\s?Atletismo DV13/.test(opcoes) && /telhado:O telhado\s?sem câmeras/.test(opcoes), `${t.hash} · foco ${t.foco} · ${opcoes}`];
    });

    await r.passo('o grupo se divide: fixar a janela e a entrada, alternar pelos cartões fixados e voltar pelo Voltar do navegador', async () => {
      await clicar('.narrar-palco [data-narrar-fixar="entrada"]');
      await clicar('.narrar-opcao[data-narrar-ir="janela"]');
      await esperarTitulo('Caminho 1 · A janela');
      await clicar('.narrar-palco [data-narrar-fixar="janela"]');
      const fixados = (await tela()).fixados.join();
      await clicar('.narrar-fixados [data-narrar-ir="entrada"]');
      const pelaFaixa = (await esperarTitulo('A entrada')).titulo;
      await edge.evaluate('history.back()');
      const voltou = await esperarTitulo('Caminho 1 · A janela');
      await edge.shot('narrar-janela');
      return [fixados === 'entrada,janela' && pelaFaixa === 'A entrada' && voltou.titulo === 'Caminho 1 · A janela' && voltou.fixados.join() === 'entrada,janela' && voltou.hash === `#${narrarId}/janela`,
        `fixados ${fixados} · pela faixa: ${pelaFaixa} · depois do Voltar: ${voltou.titulo} (${voltou.hash}), fixados ${voltou.fixados}`];
    });

    await r.passo('recarregar: com o momento no endereço abre nele; sem, abre no último aberto; um momento que saiu cai no primeiro, com aviso', async () => {
      await edge.ir(`${base}/?recarregar#${narrarId}/telhado`, 600);
      const peloEndereco = (await esperarTitulo('Caminho 2 · O telhado')).titulo;
      await edge.ir(`${base}/?recarregar#${narrarId}`, 600);
      const peloUltimo = (await esperarTitulo('Caminho 2 · O telhado')).titulo;
      await edge.ir(`${base}/?recarregar#${narrarId}/nao-existe`, 600);
      const sumiu = await esperarTitulo('Caminho 2 · O telhado');
      return [peloEndereco === 'Caminho 2 · O telhado' && peloUltimo === 'Caminho 2 · O telhado' && /O momento "nao-existe" saiu do roteiro/.test(sumiu.avisos),
        `pelo endereço: ${peloEndereco} · pelo último: ${peloUltimo} · ${sumiu.titulo} / ${sumiu.avisos.slice(-80)}`];
    });

    await r.passo('a Mesa: a hora anda e mostra o gatilho das 22:30; o alarme em Cerco mostra o da fuga; a consulta abre num toque', async () => {
      const antes = (await tela()).hora;
      await clicar('[data-narrar-hora="30"]');
      await edge.sleep(300);
      const depois = await tela();
      await clicar('[data-narrar-alarme="1"]');
      await edge.sleep(300);
      const cerco = await tela();
      await clicar('.narrar-consulta[data-narrar-ir="valvulas"]');
      const valvulas = await esperarTitulo('As válvulas');
      return [antes === '22:00' && depois.hora === '22:30' && depois.gatilhos.includes('carro') && cerco.selo === 'Cerco' && cerco.gatilhos.includes('fuga') && valvulas.titulo === 'As válvulas',
        `${antes} → ${depois.hora} (gatilhos ${depois.gatilhos}) · alarme ${cerco.selo} (gatilhos ${cerco.gatilhos}) · consulta: ${valvulas.titulo}`];
    });

    await r.passo('a aba Roteiro continua com o texto inteiro, sem as linhas de marcação e com os links só como texto', async () => {
      await edge.evaluate(`wikiApp.openPage(${JSON.stringify(roteiro)})`);
      for (let i = 0; i < 25 && !/Telhas soltas/.test(await edge.evaluate(`document.getElementById('md-doc')?.textContent || ''`)); i++) await edge.sleep(200);
      const texto = (await edge.evaluate(`document.getElementById('md-doc').textContent`)).replace(/\s+/g, ' ');
      const ok = /A chuva cai no telhado/.test(texto) && /Telhas soltas/.test(texto) && /Escolha: Por onde o grupo entra\?/.test(texto) && !/Momento: /.test(texto) && !/Consulta: /.test(texto) && !/momento:/.test(texto);
      return [ok, texto.slice(0, 200)];
    });

    await r.passo('modo sessão: painéis lado a lado pela largura, cada um sem o topo; a troca de páginas fica guardada; M entra e sai', async () => {
      const esperar = async (expressao, vezes = 40) => { for (let i = 0; i < vezes; i++) { if (await edge.evaluate(expressao).catch(() => false)) return true; await edge.sleep(250); } return false; };
      const largura = (width, height = 1080) => edge.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      const escolhas = `[...document.querySelectorAll('[data-sessao-escolha]')].map(s => s.value)`;
      await largura(1920);
      await edge.ir(`${base}/#${roteiro}`, 1500);
      await edge.evaluate(`localStorage.removeItem('night-city-sessao-${campanha.id}')`);
      // M, de uma página da campanha (o Início seria o da Morana), abre o modo sessão; M de novo volta para ela.
      await edge.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }))`);
      await esperar(`document.querySelectorAll('.sessao-painel iframe').length > 0`);
      // Os painéis carregam a página no modo moldura (sem o topo da wiki).
      await esperar(`[...document.querySelectorAll('.sessao-painel iframe')].every(f => f.contentDocument?.querySelector('#content h2'))`, 60);
      const em1920 = await edge.evaluate(`({
        escolhas: ${escolhas},
        moldura: [...document.querySelectorAll('.sessao-painel iframe')].map(f => f.contentDocument.documentElement.hasAttribute('data-painel') && getComputedStyle(f.contentDocument.querySelector('.topbar')).display === 'none'),
        // Cada painel abre na campanha desta página, e o que ele abre não muda a campanha escolhida no aparelho.
        campanhas: [...document.querySelectorAll('.sessao-painel iframe')].map(f => f.contentWindow.wikiApp.activeCampaign().id)
      })`);
      // Pôr no 1º painel a página do 3º: os dois trocam de lugar (nada aparece duas vezes) e a escolha fica no aparelho.
      await edge.evaluate(`(() => { const s = document.querySelectorAll('[data-sessao-escolha]'); s[0].value = s[2].value; s[0].dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await edge.sleep(300);
      const trocado = await edge.evaluate(escolhas);
      await edge.ir(`${base}/?de-novo#sessao`, 2000);
      await esperar(`document.querySelectorAll('[data-sessao-escolha]').length > 0`);
      const guardado = await edge.evaluate(escolhas);
      await largura(3000);
      await esperar(`document.querySelectorAll('.sessao-painel').length === 5`);
      const em3000 = await edge.evaluate(`document.querySelectorAll('.sessao-painel').length`);
      // Na tela estreita, um painel só e um trilho para trocar.
      await largura(1000, 800);
      await esperar(`document.querySelectorAll('[data-sessao-ver]').length > 0`);
      await edge.evaluate(`document.querySelector('[data-sessao-ver="1"]').click()`);
      const em1000 = await edge.evaluate(`({ paineis: document.querySelectorAll('.sessao-painel').length, trilho: document.querySelectorAll('[data-sessao-ver]').length, mostrado: document.querySelector('[data-sessao-escolha]').value })`);
      const cabe = await semRolagemLateral(edge);
      await edge.ir(`${base}/?outra#${narrarId}`, 1500);
      await edge.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }))`);
      await edge.sleep(300);
      await edge.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }))`);
      await edge.sleep(300);
      const volta = await edge.evaluate(`wikiApp.currentPage()`);
      const ativa = await edge.evaluate(`localStorage.getItem('night-city-active-campaign')`);
      await edge.evaluate(`localStorage.removeItem('night-city-sessao-${campanha.id}')`);
      await edge.send('Emulation.clearDeviceMetricsOverride');
      const [a, b, c] = em1920.escolhas;
      const ok = em1920.escolhas.length === 3 && new Set(em1920.escolhas).size === 3 && a === `roteiro-${campanha.id}-02-sem-marcas` && b === 'screen' && c === 'notas'
        && em1920.campanhas.every(id => id === campanha.id) && ativa === campanha.id
        && em1920.moldura.length === 3 && em1920.moldura.every(Boolean)
        && trocado.join() === [c, b, a].join() && guardado.join() === trocado.join()
        && em3000 === 5 && em1000.paineis === 1 && em1000.trilho === 5 && em1000.mostrado === b && cabe && volta === narrarId;
      return [ok, `1920: ${JSON.stringify(em1920)} · trocado ${trocado.join()} · depois de recarregar ${guardado.join()} · 3000: ${em3000} · 1000: ${JSON.stringify(em1000)} cabe ${cabe} · M M volta a ${volta} · campanha ${ativa}`];
    });

    // Segurar os pedidos da Loja durante a sessão (a fase 6 da reestruturação de UX): a chave no alto do modo sessão grava
    // a regra da campanha (sem mudar as outras) e diz o que faz agora: nada sem sessão no horário, e até quando segura
    // com uma sessão da Agenda em andamento.
    await r.passo('modo sessão: a chave Segurar os pedidos da Loja grava a regra e diz até quando segura pela Agenda', async () => {
      const esperar = async (expressao, vezes = 40) => { for (let i = 0; i < vezes; i++) { if (await edge.evaluate(expressao).catch(() => false)) return true; await edge.sleep(250); } return false; };
      const nota = () => edge.evaluate(`document.querySelector('[data-sessao-segurar-nota]')?.textContent || ''`);
      const regras = async () => (await api(`/api/loja/regras?campanha=${campanha.id}`)).json.regras;
      const antes = await regras();
      await edge.ir(`${base}/?segurar#sessao`, 1500);
      await esperar(`!!document.querySelector('[data-sessao-segurar]')`);
      const desligada = [await edge.evaluate(`document.querySelector('[data-sessao-segurar]').checked`), await nota()];
      await edge.evaluate(`document.querySelector('[data-sessao-segurar]').click()`);
      await esperar(`/Ligada/.test(document.querySelector('[data-sessao-segurar-nota]')?.textContent)`);
      const semSessao = await nota();
      const ligada = await regras();
      const marcada = (await api('/api/agenda', { method: 'POST', body: { campanha: campanha.id, inicio: new Date(Date.now() - 5 * 60000).toISOString(), duracao: 60, titulo: 'Agora' } })).json.sessao;
      let comSessao = '';
      try {
        await edge.ir(`${base}/?segurar-agora#sessao`, 1500);
        await esperar(`/Segurando/.test(document.querySelector('[data-sessao-segurar-nota]')?.textContent)`);
        comSessao = await nota();
        await edge.evaluate(`document.querySelector('[data-sessao-segurar]').click()`);
        await esperar(`/Desligada/.test(document.querySelector('[data-sessao-segurar-nota]')?.textContent)`);
      } finally {
        await api(`/api/agenda/${marcada.id}`, { method: 'DELETE' });
      }
      const depois = await regras();
      const ate = new Date(Date.parse(marcada.inicio) + 60 * 60000);
      const hora = h => [h.getHours(), h.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
      const ok = antes.segurarNaSessao === false && desligada[0] === false && /Desligada/.test(desligada[1])
        && /nenhuma sessão desta campanha/.test(semSessao) && ligada.segurarNaSessao === true && ligada.teto === antes.teto && JSON.stringify(ligada.esconder) === JSON.stringify(antes.esconder)
        && /^Segurando até \d\d:\d\d/.test(comSessao) && comSessao.includes(hora(ate))
        && depois.segurarNaSessao === false;
      return [ok, `desligada ${desligada.join(' · ')} · ligada sem sessão "${semSessao}" (${ligada.segurarNaSessao}, teto ${ligada.teto}) · com sessão "${comSessao}" (esperado ${hora(ate)}) · desligada de novo ${depois.segurarNaSessao}`];
    });

    // A tela dividida (as ideias do relatório de UX de 2026-12-04): nas telas de 1600 px ou mais, a fixada abre ao lado
    // (o ◫ dela na barra lateral), numa moldura sem o topo e com a sua rolagem; a escolha fica guardada; abaixo de 1600 px
    // ela some e a coluna "Nesta página" volta. "Destacar" leva a página para uma janela própria (sem o topo, porque a
    // wiki a abriu; o mesmo endereço visitado direto fica com tudo); o modo sessão também destaca.
    await r.passo('tela dividida: a fixada abre ao lado com a sua rolagem, fica guardada, some na tela menor; Destacar abre a janela própria', async () => {
      const esperar = async (expressao, vezes = 40) => { for (let i = 0; i < vezes; i++) { if (await edge.evaluate(expressao).catch(() => false)) return true; await edge.sleep(250); } return false; };
      const largura = (width, height = 1000) => edge.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      const moldura = `document.querySelector('.nw-dividida iframe')`;
      const pronta = `!!${moldura}?.contentDocument?.querySelector('#content h2')`;
      const res = {};
      try {
        await largura(1920);
        await edge.ir(`${base}/#${roteiro}`, 1200);
        await edge.evaluate(`localStorage.setItem('night-city-fixadas', JSON.stringify(['notas', 'screen'])); localStorage.removeItem('night-city-dividida')`);
        await edge.ir(`${base}/?fixadas#screen`, 1500);
        res.botao = await edge.evaluate(`getComputedStyle(document.querySelector('[data-lado-abrir="notas"]')).display`);
        res.fechada = await edge.evaluate(`document.querySelector('.nw-dividida').hidden && !!document.querySelector('.nw-side .nw-side-toc')`);
        await edge.evaluate(`document.querySelector('[data-lado-abrir="notas"]').click()`);
        await esperar(pronta, 60);
        res.aberta = await edge.evaluate(`(() => {
          const f = ${moldura}; const lado = document.querySelector('.nw-dividida').getBoundingClientRect(); const pagina = document.querySelector('#content').getBoundingClientRect();
          // A rolagem da moldura não mexe na da página.
          f.contentWindow.scrollTo(0, 600);
          return { src: f.getAttribute('src'), painel: f.contentDocument.documentElement.hasAttribute('data-painel'), topo: getComputedStyle(f.contentDocument.querySelector('.topbar')).display,
            titulo: f.contentDocument.querySelector('#content h2').textContent.trim(), aoLado: lado.left >= pagina.right && lado.width > 400, alto: Math.round(lado.height),
            rolou: f.contentWindow.scrollY > 0 && window.scrollY === 0, nestaPagina: document.querySelector('.nw-side').childElementCount, chips: getComputedStyle(document.querySelector('.page-toc')).display,
            lista: [...document.querySelectorAll('[data-lado-escolha] option')].map(o => o.value), cabe: document.documentElement.scrollWidth <= innerWidth };
        })()`);
        // A página rola, e a coluna fica colada no alto da tela (sticky), sem sair dela.
        res.colada = await edge.evaluate(`(async () => {
          window.scrollTo(0, 1500); await new Promise(r => setTimeout(r, 200));
          const lado = document.querySelector('.nw-dividida').getBoundingClientRect();
          const visto = { rolou: Math.round(window.scrollY), topo: Math.round(lado.top), baixo: Math.round(lado.bottom), tela: innerHeight };
          window.scrollTo(0, 0);
          return visto;
        })()`);
        // Trocar pela lista, e a escolha volta depois de recarregar.
        await edge.evaluate(`(() => { const s = document.querySelector('[data-lado-escolha]'); s.value = 'screen'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        await esperar(`${moldura}?.getAttribute('src').endsWith('#screen')`);
        await edge.ir(`${base}/?de-novo#screen`, 1500);
        await esperar(pronta, 60);
        res.guardada = await edge.evaluate(`[${moldura}?.getAttribute('src'), localStorage.getItem('night-city-dividida')]`);
        // Na tela menor, a coluna some (e o ◫), e o "Nesta página" volta; na larga, volta.
        await largura(1400);
        await esperar(`document.querySelector('.nw-dividida').hidden`);
        res.estreita = await edge.evaluate(`({ escondida: document.querySelector('.nw-dividida').hidden, classe: document.querySelector('main').classList.contains('com-dividida'), botao: getComputedStyle(document.querySelector('[data-lado-abrir="notas"]')).display, nestaPagina: !!document.querySelector('.nw-side .nw-side-toc') })`);
        await largura(1920);
        await esperar(pronta, 60);
        res.deNovo = await edge.evaluate(`${moldura}?.getAttribute('src') || ''`);
        // Destacar: a janela própria com a página da moldura; a coluna fecha.
        await edge.evaluate(`window.__abertas = []; window.__abrir = window.open; window.open = (...args) => { window.__abertas.push(args); return {}; }`);
        await edge.evaluate(`document.querySelector('[data-lado-destacar]').click()`);
        await edge.sleep(300);
        res.destacar = await edge.evaluate(`({ abertas: window.__abertas, fechou: document.querySelector('.nw-dividida').hidden, guardada: localStorage.getItem('night-city-dividida') })`);
        // A janela de verdade, aberta pela wiki, fica sem o topo; o mesmo endereço visitado direto, com tudo.
        const endereco = res.destacar.abertas[0]?.[0] || '';
        // Como um clique (userGesture): sem ele, o navegador bloqueia a janela.
        await edge.send('Runtime.evaluate', { expression: `window.__janela = window.__abrir.call(window, ${JSON.stringify(endereco)}, 'fieldbook-teste', 'popup,width=900,height=900')`, userGesture: true });
        res.janela = await edge.evaluate(`(async () => {
          const w = window.__janela;
          if (!w) return 'bloqueada';
          for (let i = 0; i < 60 && !w.document.querySelector('#content h2'); i++) await new Promise(r => setTimeout(r, 250));
          const visto = { painel: w.document.documentElement.hasAttribute('data-painel'), topo: getComputedStyle(w.document.querySelector('.topbar')).display, titulo: w.document.querySelector('#content h2')?.textContent.trim(), campanha: w.wikiApp.activeCampaign().id };
          w.close();
          return visto;
        })()`);
        await edge.ir(`${base}${endereco}`, 1500);
        res.direto = await edge.evaluate(`[document.documentElement.hasAttribute('data-painel'), getComputedStyle(document.querySelector('.topbar')).display]`);
        // ↗ leva a página da coluna para a página inteira, e a coluna fecha.
        await edge.ir(`${base}/?aqui#screen`, 1200);
        await edge.evaluate(`document.querySelector('[data-lado-abrir="notas"]').click()`);
        await esperar(pronta, 60);
        await edge.evaluate(`document.querySelector('[data-lado-aqui]').click()`);
        await edge.sleep(400);
        res.aqui = await edge.evaluate(`[wikiApp.currentPage(), document.querySelector('.nw-dividida').hidden]`);
        // O modo sessão também destaca o painel (que continua lá).
        await edge.ir(`${base}/?destacar#sessao`, 1500);
        await esperar(`document.querySelectorAll('[data-sessao-destacar]').length > 0`);
        await edge.evaluate(`window.__abertas = []; window.open = (...args) => { window.__abertas.push(args); return {}; }`);
        await edge.evaluate(`document.querySelector('[data-sessao-destacar="1"]').click()`);
        res.sessao = await edge.evaluate(`[window.__abertas, document.querySelector('[data-sessao-escolha="1"]').value, document.querySelectorAll('.sessao-painel').length]`);
      } finally {
        await edge.evaluate(`localStorage.removeItem('night-city-fixadas'); localStorage.removeItem('night-city-dividida')`).catch(() => {});
        await edge.send('Emulation.clearDeviceMetricsOverride');
      }
      const a = res.aberta || {};
      const [sessaoAbertas = [], sessaoPagina] = res.sessao || [];
      // Cada checagem com o nome: o detalhe diz qual falhou (o relatório corta o texto longo).
      const destacada = (res.destacar || {}).abertas || [];
      const janela = res.janela || {};
      const checagens = {
        botao: res.botao !== 'none' && res.fechada,
        aberta: a.src === `/?painel=${campanha.id}#notas` && a.painel && a.topo === 'none' && /Estado da campanha/.test(a.titulo) && a.aoLado && a.alto > 800,
        rolagem: a.rolou,
        colada: Boolean(res.colada && res.colada.rolou > 1000 && res.colada.topo > 0 && res.colada.topo < 120 && res.colada.baixo <= res.colada.tela),
        coluna: a.nestaPagina === 0 && a.chips !== 'none' && (a.lista || []).join() === 'notas,screen' && a.cabe,
        guardada: (res.guardada || [])[0] === `/?painel=${campanha.id}#screen` && res.guardada[1] === 'screen',
        estreita: Boolean(res.estreita && res.estreita.escondida && !res.estreita.classe && res.estreita.botao === 'none' && res.estreita.nestaPagina),
        deNovo: String(res.deNovo).endsWith('#screen'),
        destacar: destacada.length === 1 && destacada[0][0] === `/?painel=${campanha.id}#screen` && destacada[0][1] === 'fieldbook-screen' && /popup/.test(destacada[0][2]) && res.destacar.fechou && res.destacar.guardada === '',
        janela: janela.painel === true && janela.topo === 'none' && /Escudo/.test(janela.titulo) && janela.campanha === campanha.id,
        direto: (res.direto || [])[0] === false && res.direto[1] !== 'none',
        aqui: (res.aqui || [])[0] === 'notas' && res.aqui[1] === true,
        sessao: sessaoAbertas.length === 1 && sessaoAbertas[0][0] === `/?painel=${campanha.id}#${encodeURIComponent(sessaoPagina)}` && res.sessao[2] > 1
      };
      const falhas = Object.keys(checagens).filter(nome => !checagens[nome]);
      // O que falhou vem primeiro, com o que se viu (rolagem e coluna são da aberta).
      const visto = nome => JSON.stringify(res[nome] === undefined ? a : res[nome]);
      return [!falhas.length, `${falhas.map(nome => `falhou ${nome}: ${visto(nome)}`).join(' · ')}${falhas.length ? ' · ' : ''}${JSON.stringify(res)}`];
    });

    await r.passo('no celular: sem rolagem lateral, a Mesa fechada até o botão, e os botões com pelo menos 40 px', async () => {
      await edge.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await edge.ir(`${base}/?recarregar#${narrarId}/entrada`, 600);
      await esperarTitulo('A entrada');
      const cabe = await semRolagemLateral(edge);
      const fechada = await edge.evaluate(`getComputedStyle(document.getElementById('narrar-mesa')).display === 'none'`);
      await clicar('[data-narrar-mesa]');
      await edge.sleep(200);
      // Aberta de verdade: à vista, dentro da tela e com a hora (não só "display" diferente de none).
      const aberta = await edge.evaluate(`(() => { const mesa = document.getElementById('narrar-mesa'); const estilo = getComputedStyle(mesa); const caixa = mesa.getBoundingClientRect(); const hora = mesa.querySelector('.narrar-hora')?.getBoundingClientRect();
        return estilo.display !== 'none' && estilo.visibility === 'visible' && caixa.left >= 0 && caixa.right <= innerWidth && caixa.height > 100 && Boolean(hora) && hora.top >= 0 && hora.top < innerHeight; })()`);
      const menor = await edge.evaluate(`Math.min(...[...document.querySelectorAll('.narrar-opcao, .narrar-abrir, .narrar-ir')].filter(b => b.offsetParent).map(b => b.getBoundingClientRect().height))`);
      await edge.shot('narrar-celular');
      await edge.send('Emulation.clearDeviceMetricsOverride');
      return [cabe && fechada && aberta && menor >= 40, `sem rolagem lateral: ${cabe} · Mesa fechada ${fechada}, aberta ${aberta} · menor botão ${menor} px`];
    });
  } finally {
    await edge.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
    if (servidor) servidor.kill();
    await edge.sleep(400);
    try { fs.rmSync(dados, { recursive: true, force: true }); } catch { /* o Windows às vezes segura a pasta por um instante */ }
  }
};

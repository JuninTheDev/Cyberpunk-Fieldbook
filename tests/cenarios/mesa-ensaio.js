// O ensaio da virada (M21): uma sessão inteira numa campanha só para isso, com o mestre, a Ana no computador e o Bruno no
// celular (400 x 860, com o toque de verdade), pelo caminho do roteiro (Tabletop/ENSAIO.md).
// - A Morana continua no Foundry, com uma ficha que veio de lá: no fim, o arquivo dela tem de estar igual.
// - A campanha "Ensaio" nasce, vira a chave e recebe a cena copiada da Morana; a Ana, que joga nas duas, entra na certa.
// - A sessão: a música, a escada para o outro andar, o combate com a vez de cada um, a luta, a NET, a banca, a loja, a
//   troca de cena e o servidor que cai e volta. O Bruno faz tudo tocando na tela: cada toque confere se o botão cabe na
//   tela e se nada o cobre.
// Servidor próprio (modo hospedado), pasta de dados só deste cenário; o mestre em localhost, os jogadores em 127.0.0.1.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { subir } = require('../lib/servidores');
const { abrirEdge } = require('../lib/edge');
const exemplos = require('../lib/fichas-de-exemplo');

module.exports = async ({ edge, r }) => {
  const SENHA = 'senha-longa-de-teste';
  const porta = 8791;
  const doMestre = `http://localhost:${porta}`;
  const doJogador = `http://127.0.0.1:${porta}`;
  const saida = path.join(__dirname, '..', '.saida');
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-mesa-ensaio-'));
  const ambiente = { HOST: '127.0.0.1', MODO: 'hospedado', GM_KEY: SENHA, DADOS: dados };
  const js = valor => JSON.stringify(valor);
  const json = { 'Content-Type': 'application/json' };
  const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ate = async (pagina, expressao, ms = 8000) => {
    for (const fim = Date.now() + ms; Date.now() < fim; await esperar(150)) { try { if (await pagina.evaluate(expressao)) return true; } catch { /* a página carregando */ } }
    return false;
  };
  const tela = (pagina, width, height, mobile = false) => pagina.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const aoVivo = (pagina, ms = 15000) => ate(pagina, `document.querySelector('#ligacao')?.textContent === 'ao vivo' && !!window.Mesa?.S.conexao`, ms);
  const clicar = (pagina, seletor) => pagina.evaluate(`(() => { const el = document.querySelector(${js(seletor)}); if (el) el.click(); return !!el; })()`);

  // O toque do Bruno: o dedo no meio do botão. O que não cabe na tela, ou tem outra coisa por cima, vira um problema.
  const problemas = [];
  const dedo = async (pagina, ponto) => {
    await pagina.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [ponto] });
    await esperar(40);
    await pagina.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await esperar(250);
  };
  const tocar = async (pagina, seletor, ms = 6000) => {
    const visivel = await ate(pagina, `[...document.querySelectorAll(${js(seletor)})].some(el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')`, ms);
    if (!visivel) { problemas.push(`${seletor}: não apareceu`); return false; }
    const lugar = await pagina.evaluate(`(() => {
      const el = [...document.querySelectorAll(${js(seletor)})].find(item => item.getClientRects().length > 0 && getComputedStyle(item).visibility !== 'hidden');
      let r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) { el.scrollIntoView({ block: 'center', inline: 'center' }); r = el.getBoundingClientRect(); }
      const x = r.left + r.width / 2; const y = r.top + r.height / 2;
      const cima = document.elementFromPoint(x, y);
      return { x, y, w: Math.round(r.width), h: Math.round(r.height), livre: !!cima && (el.contains(cima) || cima.contains(el)), cima: cima ? (cima.id ? '#' + cima.id : cima.tagName + '.' + cima.className) : 'fora da tela' };
    })()`);
    if (!lugar.livre) { problemas.push(`${seletor}: coberto por ${lugar.cima}`); await pagina.shot(`ensaio-coberto-${problemas.length}`); return false; }
    await dedo(pagina, { x: lugar.x, y: lugar.y });
    return true;
  };
  const naTela = (pagina, x, y) => pagina.evaluate(`(() => { const v = Mesa.S.vista; const c = document.querySelector('#tela').getBoundingClientRect(); return { x: c.left + (${x} - v.x) * v.escala, y: c.top + (${y} - v.y) * v.escala }; })()`);
  const escolher = (pagina, seletor, valor) => pagina.evaluate(`(() => { const el = document.querySelector(${js(seletor)}); if (!el) return false; el.value = ${js(valor)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value === ${js(valor)}; })()`);
  // Um WAV em silêncio, de alguns segundos.
  const silencio = segundos => {
    const taxa = 8000;
    const wav = Buffer.alloc(44 + taxa * segundos, 128);
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + taxa * segundos, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(taxa, 24); wav.writeUInt32LE(taxa, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(taxa * segundos, 40);
    return wav;
  };

  let servidor = null;
  const edges = [];
  try {
    servidor = await subir(porta, ambiente);
    const entrada = await fetch(`${doMestre}/api/mestre/entrar`, { method: 'POST', headers: json, body: js({ senha: SENHA }) });
    const cookie = (entrada.headers.get('set-cookie') || '').split(';')[0];
    const api = async (caminho, method = 'GET', body) => {
      const resposta = await fetch(doMestre + caminho, { method, headers: { ...json, cookie }, ...(body === undefined ? {} : { body: js(body) }) });
      const dado = await resposta.json().catch(() => ({}));
      if (!resposta.ok) throw new Error(`${method} ${caminho}: ${resposta.status} ${dado.erro || ''}`);
      return dado;
    };
    const opEm = (campanha, tipo, mais) => api(`/api/mesa/op?campanha=${campanha}`, 'POST', { tipo, ...mais }).then(({ resultado }) => resultado);

    // ---------------- A campanha de verdade: a Morana, no Foundry ----------------
    const { conta: ana } = await api('/api/contas', 'POST', { nome: 'Ana', campanhas: ['morana'] });
    const { conta: bruno } = await api('/api/contas', 'POST', { nome: 'Bruno', campanhas: ['morana'] });
    const pasta = path.join(dados, 'personagens');
    fs.mkdirSync(pasta, { recursive: true });
    const arquivoReal = path.join(pasta, 'anareal.json');
    fs.writeFileSync(arquivoReal, js({ ...exemplos.doFoundry14(), id: 'anareal', dono: ana.id, campanha: 'morana', criado: '2026-12-01T00:00:00.000Z', atualizado: '2026-12-01T00:00:00.000Z' }));
    const antesDoEnsaio = fs.readFileSync(arquivoReal, 'utf8');
    const g = 100;
    const no = (coluna, linha) => ({ x: coluna * g + g / 2, y: linha * g + g / 2 });
    const original = (await opEm('morana', 'cena.criar', { nome: 'O galpão', largura: 2000, altura: 1200, grade: { tamanho: g, metros: 2 } })).cena;
    await opEm('morana', 'parede.criar', { cena: original, paredes: [{ c: [1200, 0, 1200, 400] }] });
    await opEm('morana', 'token.criar', { cena: original, npc: 'mooks:0', nome: 'Capanga', ...no(8, 4) });

    // ---------------- A campanha do ensaio ----------------
    const criada = await api('/api/campanhas', 'POST', { nome: 'Ensaio' });
    const ensaio = (criada.campanha || criada).id;
    const op = (tipo, mais) => opEm(ensaio, tipo, mais);
    await api(`/api/campanhas/${ensaio}`, 'PUT', { mesa: 'wiki' });
    for (const conta of [ana, bruno]) await api(`/api/contas/${conta.id}`, 'PUT', { campanhas: ['morana', ensaio] });
    await opEm('morana', 'cena.copiarPara', { cena: original, para: ensaio });
    const estado = () => api(`/api/mesa/estado?campanha=${ensaio}`);
    const cena = (await estado()).cenas.find(item => /galpão/.test(item.nome)).id;
    await op('cena.ativar', { cena });
    const ficha = (nome, dono, resto) => api('/api/personagens', 'POST', { nome, campanha: ensaio, dono, ...resto }).then(({ personagem }) => personagem);
    const vex = await ficha('Vex', ana.id, { role: 'solo', rankRole: 4, resultado: {
      stats: { INT: 5, REF: 9, DEX: 8, TECH: 5, COOL: 5, WILL: 6, LUCK: 4, MOVE: 6, BODY: 8, EMP: 5 }, derivados: { hp: 45 }, humanidade: { max: 50, atual: 50 },
      pericias: [{ nome: 'Handgun', stat: 'REF', nivel: 6 }, { nome: 'Evasion', stat: 'DEX', nivel: 4 }, { nome: 'Brawling', stat: 'DEX', nivel: 6 }], dinheiro: { saldo: 500 },
      itens: [{ uid: 'p1', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada', qtd: 1, uso: 'equipado', municao: 'm1' }, { uid: 'm1', id: 'core_ammo:heavy-pistol-basic', nome: 'Munição', qtd: 30 },
        { uid: 'a1', id: 'core_armor:light-armorjack-body', nome: 'Armorjack leve (corpo)', qtd: 1, uso: 'equipado' }] } });
    const nyx = await ficha('Nyx', bruno.id, { role: 'netrunner', rankRole: 6, resultado: {
      stats: { INT: 8, REF: 8, DEX: 6, TECH: 6, COOL: 5, WILL: 6, LUCK: 5, MOVE: 6, BODY: 5, EMP: 5 }, derivados: { hp: 35 }, humanidade: { max: 50, atual: 50 },
      pericias: [{ nome: 'Handgun', stat: 'REF', nivel: 5 }, { nome: 'Evasion', stat: 'DEX', nivel: 4 }], dinheiro: { saldo: 500 },
      itens: [{ uid: 'p1', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada', qtd: 1, uso: 'equipado', municao: 'm1' }, { uid: 'm1', id: 'core_ammo:heavy-pistol-basic', nome: 'Munição', qtd: 30 },
        { uid: 'd1', id: 'core_gear:cyberdeck', nome: 'Cyberdeck', uso: 'equipado' }, { uid: 's1', id: 'core_programs:sword', nome: 'Sword' }] } });

    // ---------------- Quem joga ----------------
    const abrir = async (n, codigo, largura, altura, celular) => {
      const pagina = await abrirEdge({ porta: 9385 + n, saida, prefixo: 'ensaio-' });
      edges.push(pagina);
      await tela(pagina, largura, altura, celular);
      if (celular) await pagina.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await pagina.send('Page.navigate', { url: `${doJogador}/mesa` });
      await ate(pagina, `document.readyState === 'complete'`);
      await pagina.evaluate(`fetch('/api/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: ${js(codigo)} }) }).then(resposta => resposta.status)`);
      await pagina.send('Page.navigate', { url: `${doJogador}/mesa` });
      return [pagina, await aoVivo(pagina)];
    };
    const [edgeAna, vivaAna] = await abrir(1, ana.codigo, 1366, 768, false);
    const [cel, vivoBruno] = await abrir(2, bruno.codigo, 400, 860, true);
    await tela(edge, 1366, 768);
    await edge.send('Page.navigate', { url: `${doMestre}/mestre` });
    await ate(edge, `!!document.getElementById('senha')`);
    await edge.evaluate(`(() => { document.getElementById('senha').value = ${js(SENHA)}; document.getElementById('login').requestSubmit(); })()`);
    await ate(edge, `!!document.querySelector('#side-status')`, 15000);
    await edge.send('Page.navigate', { url: `${doMestre}/mesa?campanha=${ensaio}` });
    const vivoMestre = await aoVivo(edge);
    let tVex = '';
    let tNyx = '';
    const capanga = (await estado()).cena.tokens.find(token => token.nome === 'Capanga').id;

    await r.passo('o ensaio começa: quem joga na Morana e no Ensaio cai na mesa do Ensaio, com a cena copiada; o mestre põe os dois em jogo', async () => {
      tVex = (await op('token.criar', { cena, personagem: vex.id, ...no(3, 4) })).token;
      tNyx = (await op('token.criar', { cena, personagem: nyx.id, ...no(3, 6) })).token;
      const prontas = await Promise.all([[edge, ''], [edgeAna, tVex], [cel, tNyx]].map(([pagina, meu]) => ate(pagina, `Mesa.S.cena?.id === ${js(cena)} && Mesa.S.tokens.size === 3 && Mesa.S.presenca.length === 3 && (${js(meu)} === '' || Mesa.S.meus.includes(${js(meu)}) || !!Mesa.S.tokens.get(${js(meu)})?.meu)`)));
      const viva = (await api(`/api/personagens/${vex.id}`)).personagem.mesa?.dona;
      await cel.shot('celular-inicio');
      await edgeAna.shot('ana-inicio');
      return [vivaAna && vivoBruno && vivoMestre && prontas.every(Boolean) && viva === 'wiki', `ao vivo ${vivaAna}/${vivoBruno}/${vivoMestre} · prontas ${prontas} · a ficha é da ${viva}`];
    });

    await r.passo('a música: o mestre toca, os dois ouvem o mesmo, e o navegador de quem joga conta a duração', async () => {
      const { midia } = await (await fetch(`${doMestre}/api/mesa/midia?campanha=${ensaio}`, { method: 'POST', headers: { 'Content-Type': 'audio/wav', cookie }, body: silencio(60) })).json();
      const { playlist } = await op('audio.playlist.criar', { nome: 'O ensaio' });
      const { faixas } = await op('audio.faixa.criar', { playlist, faixas: [{ midia, nome: 'Chuva em Watson' }] });
      await op('audio.tocar', { faixa: faixas[0] });
      const ouvem = await Promise.all([edgeAna, cel].map(pagina => ate(pagina, `Mesa.S.audio?.canais.musica?.faixa.nome === 'Chuva em Watson'`)));
      return [ouvem.every(Boolean), `ouvem ${ouvem}`];
    });

    await r.passo('os andares, no celular: o Bruno toca no token e arrasta até a escada, sobe, a Ana deixa de ver o token, e ele desce', async () => {
      const cima = (await op('andar.criar', { cena, nome: 'Mezanino' })).andar;
      const rua = (await estado()).cena.andares[0].id;
      const formas = [{ tipo: 'retangulo', x: 500, y: 600, w: 100, h: 100 }];
      await op('regiao.criar', { cena, andar: rua, regiao: { nome: 'Escada', formas, leva: cima } });
      await op('regiao.criar', { cena, andar: cima, regiao: { nome: 'Escada', formas, leva: rua } });
      const arrastar = async (dx, dy) => {
        const { x, y } = await cel.evaluate(`(({ x, y }) => ({ x, y }))(Mesa.S.tokens.get(${js(tNyx)}))`);
        const de = await naTela(cel, x, y);
        const para = await naTela(cel, x + dx, y + dy);
        await cel.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [de] });
        for (let passo = 1; passo <= 6; passo += 1) { await cel.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: de.x + (para.x - de.x) * passo / 6, y: de.y + (para.y - de.y) * passo / 6 }] }); await esperar(40); }
        await cel.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      const andarDaNyx = async () => (await estado()).cena.tokens.find(token => token.id === tNyx).andar || rua;
      const chegou = async qual => { for (let n = 0; n < 30; n += 1) { if (await andarDaNyx() === qual) return true; await esperar(150); } return false; };
      await arrastar(200, 0);
      const subiu = await chegou(cima);
      const sumiu = await ate(edgeAna, `!Mesa.S.tokens.has(${js(tNyx)}) || (Mesa.S.tokens.get(${js(tNyx)}).andar || ${js(rua)}) !== (Mesa.S.tokens.get(${js(tVex)}).andar || ${js(rua)})`);
      await cel.shot('celular-mezanino');
      await arrastar(200, 0);
      await esperar(600);
      await arrastar(-200, 0);
      const desceu = await chegou(rua);
      await op('token.mover', { token: tNyx, ...no(3, 6) });
      const volta = await ate(edgeAna, `Mesa.S.tokens.has(${js(tNyx)})`);
      return [subiu && sumiu && desceu && volta, `subiu ${subiu} · a Ana não a vê ${sumiu} · desceu ${desceu} · a Ana a vê de novo ${volta}`];
    });

    await r.passo('o combate: a vez passa por todos; no celular, o Bruno ataca e encerra o turno só com o dedo; a Ana agarra e solta o capanga', async () => {
      await op('token.mover', { token: capanga, ...no(6, 4) });
      await op('combate.iniciar', { cena });
      const vezDe = async quem => { for (let n = 0; n < 6; n += 1) { if ((await estado()).combate.vez === quem) return true; await op('combate.proximo', {}); await esperar(200); } return false; };
      const ordem = await ate(cel, `Mesa.S.combate?.ordem.length === 3`);
      const naVezDoBruno = await vezDe(tNyx);
      const avisado = await ate(cel, `/Fim do turno/.test(document.querySelector('#vez')?.textContent || '')`);
      await cel.shot('celular-vez');
      const antes = (await estado()).cena.tokens.find(token => token.id === tNyx).armas[0].pente.atual;
      await tocar(cel, '#dock .dock-ficha');
      await cel.shot('celular-cartao');
      await tocar(cel, '#cartao [data-cartao="atacar"]');
      const aVista = await ate(cel, `(() => { const b = document.querySelector('#cartao [data-at="disparar"]')?.getBoundingClientRect(); return !!b && b.bottom <= innerHeight && b.top > innerHeight / 2; })()`, 2000);
      await escolher(cel, '#cartao [data-at="alvo"]', capanga);
      await cel.shot('celular-ataque');
      await tocar(cel, '#cartao [data-at="disparar"]');
      const atirou = await ate(cel, `Mesa.S.tokens.get(${js(tNyx)}).armas[0].pente.atual === ${antes - 1}`);
      const cartao = await ate(cel, `Mesa.S.registro.some(item => item.ataque && !item.pendente)`);
      await cel.shot('celular-depois-do-ataque');
      // A folha de baixo não pode esconder a vez: o Fim do turno se toca logo depois do ataque.
      const encerrou = await tocar(cel, '[data-vez="passar"]') && await ate(cel, `Mesa.S.combate?.vez !== ${js(tNyx)}`);
      const naVezDaAna = await vezDe(tVex);
      // O mestre também no celular: a defesa que falta, na barra do combate, sobe a folha no Chat.
      await tela(edge, 400, 860, true);
      await op('ataque', { atacante: capanga, arma: 'npc:1', modo: 'tiro', alvo: tVex });
      await ate(edge, `!!document.querySelector('#vez [data-vez="defesas"]')`);
      const estavaFechada = await edge.evaluate(`!document.querySelector('#painel').classList.contains('aberto')`);
      await clicar(edge, '#vez [data-vez="defesas"]');
      const defesas = estavaFechada && await ate(edge, `document.querySelector('#painel').classList.contains('aberto') && document.querySelector('.aba[data-aba="rolagens"]').classList.contains('ativa')`, 2000);
      await edge.shot('mestre-celular-defesas');
      await tela(edge, 1366, 768);
      // A Ana responde à defesa no computador dela.
      const defendeu = await ate(edgeAna, `!document.querySelector('#defesa').hidden`, 3000) && await clicar(edgeAna, '#defesa-caixa button') && await ate(edgeAna, `document.querySelector('#defesa').hidden`);
      await op('token.mover', { token: tVex, ...no(5, 4) });
      let agarrou = false;
      for (let n = 0; n < 12 && !agarrou; n += 1) agarrou = (await op('luta.agarrar', { token: tVex, alvo: capanga })).agarrou;
      const preso = await ate(cel, `!!Mesa.S.tokens.get(${js(capanga)})?.agarrao`);
      await op('luta.soltar', { token: tVex });
      await op('combate.encerrar', {});
      const acabou = await ate(cel, `!Mesa.S.combate`);
      return [ordem && naVezDoBruno && avisado && aVista && atirou && cartao && encerrou && naVezDaAna && defesas && defendeu && agarrou && preso && acabou,
        `ordem ${ordem} · a vez dele ${naVezDoBruno}, com o Fim do turno ${avisado} · o Atacar à vista ${aVista} · atirou ${atirou} (cartão ${cartao}) · encerrou ${encerrou} · a vez dela ${naVezDaAna} · a defesa: o mestre no celular ${defesas}, a Ana ${defendeu} · agarrou ${agarrou}, todos veem ${preso} · acabou ${acabou} · ${problemas.join(' / ')}`];
    });

    await r.passo('a NET, no celular: o Bruno toca no ponto de acesso, conecta, desce, quebra a senha e sai, só com o dedo', async () => {
      const { id: arquitetura } = await op('arquitetura.salvar', { arquitetura: { nome: 'Câmeras do galpão', andares: [{ andar: 1, ramo: 'a', tipo: 'senha', dv: 6 }, { andar: 2, ramo: 'a', tipo: 'arquivo', dv: 6, descricao: 'A escala dos guardas' }] } });
      const { ponto } = await op('net.ponto.criar', { cena, ...no(4, 7), ponto: { nome: 'Terminal do galpão', arquitetura } });
      await ate(cel, `(Mesa.S.cena.pontosNet || []).some(item => item.id === ${js(ponto)})`);
      if (await cel.evaluate(`document.querySelector('#painel').classList.contains('aberto')`)) await tocar(cel, '#painel-abrir');
      await tocar(cel, '[data-dock="mais"]');
      await tocar(cel, '[data-dock-acao="meu-token"]');
      await esperar(700);
      await cel.shot('celular-terminal');
      await dedo(cel, await naTela(cel, 450, 750));
      const entrou = await ate(cel, `!!Mesa.S.tokens.get(${js(tNyx)})?.naNet`);
      // A folha sobe sozinha na aba NET: quem conectou tocando no mapa vê o netrun.
      const abriu = await ate(cel, `document.querySelector('#painel').classList.contains('aberto') && document.querySelector('.aba[data-aba="net"]').classList.contains('ativa')`);
      await cel.shot('celular-net');
      await tocar(cel, '#net-runs [data-net-no="1a"]');
      await tocar(cel, '#net-runs [data-net-ir="1a"]');
      let quebrou = false;
      for (let n = 0; n < 8 && !quebrou; n += 1) {
        if (!(await tocar(cel, '#net-runs [data-net-hab="backdoor"]'))) break;
        quebrou = await ate(cel, `Mesa.S.cena.net?.some(run => run.nos.some(item => item.id === '1a' && (item.conteudos || []).some(c => c.feito)))`, 1500);
      }
      await cel.shot('celular-net-senha');
      await tocar(cel, '#net-runs [data-net-no="2a"]');
      const desceu = await tocar(cel, '#net-runs [data-net-ir="2a"]');
      await tocar(cel, '#net-runs [data-net-desconectar]');
      const saiu = await ate(cel, `!Mesa.S.tokens.get(${js(tNyx)})?.naNet`);
      // Segurar o dedo no token abre o HUD; o Neuroport dele sobe a folha na aba NET.
      if (await cel.evaluate(`document.querySelector('#painel').classList.contains('aberto')`)) await tocar(cel, '#painel-abrir');
      const { x, y } = await cel.evaluate(`(({ x, y }) => ({ x, y }))(Mesa.S.tokens.get(${js(tNyx)}))`);
      const noToken = await naTela(cel, x, y);
      await cel.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [noToken] });
      await esperar(900);
      await cel.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cel.shot('celular-hud');
      await tocar(cel, '#hud [data-cartao="neuroport"]');
      const neuroport = await ate(cel, `document.querySelector('#painel').classList.contains('aberto') && document.querySelector('.aba[data-aba="net"]').classList.contains('ativa')`, 2000);
      const vazou = JSON.stringify((await estado()).registro).includes('A escala dos guardas');
      return [entrou && abriu && quebrou && desceu && saiu && neuroport && !vazou, `entrou ${entrou} · a folha abriu ${abriu} · senha ${quebrou} · desceu ${desceu} · saiu ${saiu} · o Neuroport do HUD ${neuroport} · no chat não vaza ${!vazou} · ${problemas.join(' / ')}`];
    });

    await r.passo('a compra: a Ana paga o vendedor da rua, e o Bruno compra na loja da wiki; o dinheiro e os itens mudam nas fichas', async () => {
      const vendedor = (await op('token.criar', { cena, npc: 'mooks:0', nome: 'Dona Marlene', ...no(4, 4) })).token;
      await op('banca.editar', { token: vendedor, aberta: true, jeito: 'mestre', por: [{ catalogo: 'core_weapons:heavy-pistol', qtd: 1 }] });
      const daBanca = async () => (await estado()).bancas.find(item => item.estoque.length);
      const [oferta] = (await daBanca()).estoque;
      const pediu = await edgeAna.evaluate(`Mesa.op('banca.negociar', { token: ${js(tVex)}, vendedor: ${js(vendedor)}, leva: [{ id: ${js(oferta.id)}, qtd: 1 }], da: [], total: 100 }).then(() => true)`);
      const { propostas } = await daBanca();
      await op('banca.responder', { vendedor, proposta: propostas[0].id, resposta: 'fechar' });
      const pagou = await ate(edgeAna, `/400eb/.test(document.body.textContent)`);
      const naLoja = await cel.evaluate(`fetch('/api/personagens/${nyx.id}/pedidos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itens: [{ id: 'core_gear:agent', qtd: 1 }] }) }).then(resposta => resposta.json())`);
      await api(`/api/personagens/${nyx.id}/pedidos/${naLoja.pedido.id}/aprovar`, 'POST', {});
      const mesaDe = async id => (await api(`/api/personagens/${id}`)).personagem.mesa;
      const [daVex, daNyx] = [await mesaDe(vex.id), await mesaDe(nyx.id)];
      const pistolas = daVex.itens.filter(item => item.catalogo === 'core_weapons:heavy-pistol').length;
      const agente = daNyx.itens.some(item => item.catalogo === 'core_gear:agent');
      return [pediu && pagou && daVex.dinheiro === 400 && pistolas === 2 && agente && daNyx.dinheiro === 400, `pediu ${pediu} · a Vex: ${daVex.dinheiro}eb, ${pistolas} pistolas · a Nyx: ${daNyx.dinheiro}eb, agente ${agente}`];
    });

    await r.passo('o servidor cai e volta, e a cena troca: todos voltam sozinhos e vão juntos para a cena nova', async () => {
      await esperar(2500);
      servidor.kill();
      await new Promise(resolve => (servidor.exitCode !== null ? resolve() : servidor.once('exit', resolve)));
      const caiu = await Promise.all([edge, edgeAna, cel].map(pagina => ate(pagina, `document.querySelector('#ligacao')?.textContent !== 'ao vivo'`, 10000)));
      servidor = await subir(porta, ambiente);
      const voltou = await Promise.all([edge, edgeAna, cel].map(pagina => aoVivo(pagina, 20000)));
      const { cena: afterlife } = await op('cena.criar', { nome: 'Afterlife', largura: 1200, altura: 800, grade: { tamanho: g, metros: 2 } });
      await op('token.criar', { cena: afterlife, personagem: nyx.id, ...no(2, 2) });
      await op('cena.ativar', { cena: afterlife });
      const juntos = await Promise.all([edgeAna, cel].map(pagina => ate(pagina, `Mesa.S.cena?.id === ${js(afterlife)}`)));
      await cel.shot('celular-fim');
      return [caiu.every(Boolean) && voltou.every(Boolean) && juntos.every(Boolean), `caiu ${caiu} · voltou ${voltou} · juntos ${juntos}`];
    });

    await r.passo('a Morana não mudou: a chave dela continua no Foundry, e a ficha de lá está igual, byte a byte', async () => {
      const lista = await api('/api/campanhas');
      const morana = (lista.campanhas || lista).find(item => item.id === 'morana');
      const igual = fs.readFileSync(arquivoReal, 'utf8') === antesDoEnsaio;
      const copias = fs.existsSync(path.join(pasta, 'antes-da-mesa')) && fs.readdirSync(path.join(pasta, 'antes-da-mesa')).some(nome => nome.startsWith('anareal'));
      return [morana.mesa !== 'wiki' && igual && !copias, `a mesa da Morana: ${morana.mesa || 'foundry'} · a ficha igual ${igual} · sem cópia ${!copias}`];
    });

    await r.passo('no celular, nenhum botão coberto nem fora da tela; sem erros de JS nas páginas de quem joga', async () => {
      const erros = [...(edgeAna.erros || edgeAna.errors || []), ...(cel.erros || cel.errors || [])];
      return [!problemas.length && !erros.length, `problemas: ${problemas.join(' / ') || 'nenhum'} · erros: ${erros.map(String).join(' / ').slice(0, 400) || 'nenhum'}`];
    });
  } finally {
    for (const pagina of edges) await pagina.fechar();
    await edge.send('Emulation.clearDeviceMetricsOverride');
    if (servidor) { servidor.kill(); await new Promise(resolve => (servidor.exitCode !== null ? resolve() : servidor.once('exit', resolve))); }
    await esperar(300);
    fs.rmSync(dados, { recursive: true, force: true });
  }
};

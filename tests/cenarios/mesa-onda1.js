// A onda 1 do visual da mesa (2026-12-18): os consertos pequenos que o juiz da equipe mesa-* confirmou, no navegador, com o
// mestre e uma jogadora ao mesmo tempo.
// - O alvo padrão é do outro lado (o personagem mira o NPC, não o aliado ao lado), e o segundo tiro vai no mesmo alvo.
// - A tecla . e o botão da faixa da vez: o mestre passa (e fica com o token da vez escolhido); a jogadora encerra a dela,
//   também no celular, onde o Painel Tático não aparece.
// - H esconde o token (mestre); Shift+H recolhe o painel; a lista de atalhos com o que faltava.
// - O painel: a roda não mexe no HP, a Sorte e o MOVE não rolam, o DMG é só do mestre, e a Sorte soma no teste (pelo
//   painel e pela bandeja).
// - Levar todos para outra cena pergunta antes.
// - O título da aba avisa a vez de quem está noutra aba; a faixa da vez é lida pelo leitor de tela.
// - A cor por função (o botão pequeno neutro, o principal amarelo) e o registro do que cobre o mapa (Mesa.obstaculo).
// Servidor próprio (modo hospedado), pasta de dados só deste cenário; o mestre em localhost, a jogadora em 127.0.0.1.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { subir } = require('../lib/servidores');
const { abrirEdge } = require('../lib/edge');

module.exports = async ({ edge, r }) => {
  const SENHA = 'senha-longa-de-teste';
  const porta = 8781;
  const doMestre = `http://localhost:${porta}`;
  const doJogador = `http://127.0.0.1:${porta}`;
  const saida = path.join(__dirname, '..', '.saida');
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-mesa-onda1-'));
  const js = valor => JSON.stringify(valor);
  const json = { 'Content-Type': 'application/json' };
  const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ate = async (pagina, expressao, ms = 8000) => {
    for (const fim = Date.now() + ms; Date.now() < fim; await esperar(150)) { try { if (await pagina.evaluate(expressao)) return true; } catch { /* a página carregando */ } }
    return false;
  };
  const tela = (pagina, width, height, mobile = false) => pagina.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const aoVivo = (pagina, ms = 12000) => ate(pagina, `document.querySelector('#ligacao')?.textContent === 'ao vivo' && !!window.Mesa?.S.conexao`, ms);
  // Uma tecla de verdade (o Edge manda o keydown como o teclado), com o foco fora dos campos.
  const TECLAS = { '.': ['.', 'Period'], h: ['h', 'KeyH'], H: ['H', 'KeyH'], '?': ['?', 'Slash'], Escape: ['Escape', 'Escape'] };
  const tecla = async (pagina, nome, shift = false) => {
    await pagina.evaluate(`document.activeElement && document.activeElement !== document.body && document.activeElement.blur()`);
    const [key, code] = TECLAS[nome];
    const texto = key.length === 1 ? { text: key } : {};
    await pagina.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers: shift ? 8 : 0, ...texto });
    await pagina.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers: shift ? 8 : 0 });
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

    // ---------------- A mesa: a Vex (da Ana), a Duda (aliada, ao lado) e um capanga longe ----------------
    await api('/api/campanhas/morana', 'PUT', { mesa: 'wiki' });
    const { conta: ana } = await api('/api/contas', 'POST', { nome: 'Ana', campanhas: ['morana'] });
    // REF 6: de tiro, não esquiva (a defesa é aguentar, sem pergunta). LUCK 4.
    const ficha = (nome, dono) => ({ nome, campanha: 'morana', dono, resultado: {
      stats: { INT: 5, REF: 6, DEX: 6, TECH: 5, COOL: 5, WILL: 6, LUCK: 4, MOVE: 5, BODY: 6, EMP: 5 }, derivados: { hp: 40 },
      pericias: [{ nome: 'Handgun', stat: 'REF', nivel: 6 }, { nome: 'Evasion', stat: 'DEX', nivel: 4 }, { nome: 'Perception', stat: 'INT', nivel: 4 }],
      dinheiro: { saldo: 100 },
      itens: [
        { uid: 'p1', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada', qtd: 1, uso: 'equipado', municao: 'm1' },
        { uid: 'm1', id: 'core_ammo:heavy-pistol-basic', nome: 'Munição de pistola pesada', qtd: 30 }
      ] } });
    const { personagem: vex } = await api('/api/personagens', 'POST', ficha('Vex Moreno', ana.id));
    const { personagem: duda } = await api('/api/personagens', 'POST', ficha('Duda Tanaka', null));
    // O Rato: REF 9 (esquiva de tiro) e sem dono: a pergunta da defesa vai ao mestre.
    const doRato = ficha('Rato', null);
    doRato.resultado.stats.REF = 9;
    const { personagem: rato } = await api('/api/personagens', 'POST', doRato);
    const g = 100;
    const no = (coluna, linha) => ({ x: coluna * g + g / 2, y: linha * g + g / 2 });
    const { resultado: { cena } } = await op('cena.criar', { nome: 'O beco', largura: 3000, altura: 2000, grade: { tamanho: g, metros: 2 } });
    await op('cena.ativar', { cena });
    const tVex = (await op('token.criar', { cena, personagem: vex.id, ...no(2, 2) })).resultado.token;
    const tDuda = (await op('token.criar', { cena, personagem: duda.id, ...no(3, 2) })).resultado.token;
    const tCapanga = (await op('token.criar', { cena, npc: 'mooks:0', ...no(10, 2) })).resultado.token;
    const tRato = (await op('token.criar', { cena, personagem: rato.id, ...no(2, 5) })).resultado.token;

    // A Ana no Edge dela; o mestre no Edge do cenário.
    edgeAna = await abrirEdge({ porta: 9370, saida, prefixo: 'mesa-onda1-' });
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
    await ate(edgeAna, `Mesa.S.tokens.has(${js(tVex)}) && Mesa.S.tokens.has(${js(tCapanga)})`);

    // ---------------- 1. O alvo ----------------
    await r.passo('o alvo padrão é o capanga (do outro lado), não a aliada ao lado; o segundo tiro vai no mesmo alvo', async () => {
      if (!vivaAna || !vivoMestre) return [false, `ao vivo: Ana ${vivaAna}, mestre ${vivoMestre}`];
      const abrirAtaque = `(() => { Mesa.selecionar(${js(tVex)}); Mesa.abrirCartaoNaBarra(); document.querySelector('#cartao [data-cartao="atacar"]').click(); return true; })()`;
      await edgeAna.evaluate(abrirAtaque);
      await ate(edgeAna, `!!document.querySelector('#cartao [data-at="alvo"]')`);
      const antes = await edgeAna.evaluate(`({ alvo: document.querySelector('#cartao [data-at="alvo"]').value, lista: [...document.querySelectorAll('#cartao [data-at="alvo"] option')].map(opcao => opcao.textContent) })`);
      // Atira na Duda (a escolha de propósito), fecha o ataque e abre de novo: a Duda continua escolhida.
      await edgeAna.evaluate(`(() => { const alvo = document.querySelector('#cartao [data-at="alvo"]'); alvo.value = ${js(tDuda)}; alvo.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      const registros = await edgeAna.evaluate('Mesa.S.registro.length');
      await edgeAna.evaluate(`document.querySelector('#cartao [data-at="disparar"]').click()`);
      const atirou = await ate(edgeAna, `Mesa.S.registro.length > ${registros} && Mesa.S.registro.some(item => item.tipo === 'ataque' && !item.pendente)`);
      await edgeAna.evaluate(`(() => { Mesa.S.ataque = null; return true; })()`);
      await edgeAna.evaluate(abrirAtaque);
      await ate(edgeAna, `!!document.querySelector('#cartao [data-at="alvo"]')`);
      const segundo = await edgeAna.evaluate(`document.querySelector('#cartao [data-at="alvo"]').value`);
      // O cartão do tiro diz por que a Duda (REF 6) não esquivou.
      const cartao = await edgeAna.evaluate(`[...document.querySelectorAll('#registro li')].map(item => item.textContent).filter(texto => /Duda/.test(texto)).pop() || ''`);
      await edgeAna.shot('alvo');
      await edgeAna.evaluate(`(() => { Mesa.S.ataque = null; Mesa.renderTudo(); return true; })()`);
      return [antes.alvo === tCapanga && /^Capanga|Guarda/.test(antes.lista[0] || '') && atirou && segundo === tDuda && /sem esquiva: REF 6/.test(cartao),
        `${JSON.stringify(antes)} · atirou ${atirou} · segundo ${segundo === tDuda ? 'Duda' : segundo} · ${cartao.replace(/\s+/g, ' ').slice(-140)}`];
    });

    await r.passo('a pergunta da defesa chega com o foco no botão padrão e o título da aba avisa', async () => {
      await edge.evaluate(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); return true; })()`);
      const tiro = await edgeAna.evaluate(`Mesa.op('ataque', { atacante: ${js(tVex)}, arma: Mesa.S.tokens.get(${js(tVex)}).armas.find(arma => /Pistola/.test(arma.nome)).id, modo: 'tiro', alvo: ${js(tRato)} }).then(() => 'ok', erro => String(erro && erro.message || erro))`);
      const chegou = await ate(edge, `!document.querySelector('#defesa').hidden`);
      const foco = await edge.evaluate(`({ defesa: document.activeElement && document.activeElement.dataset.defesa, titulo: document.title })`);
      await edge.shot('defesa');
      await edge.evaluate(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); document.activeElement.click(); return true; })()`);
      const respondeu = await ate(edge, `document.querySelector('#defesa').hidden`);
      return [tiro === 'ok' && chegou && foco.defesa === 'esquivar' && /^▶ Ataque! · /.test(foco.titulo) && respondeu, `tiro ${tiro} · chegou ${chegou} · ${JSON.stringify(foco)} · respondeu ${respondeu}`];
    });

    // ---------------- 2. A vez ----------------
    await op('tokens.combate', { tokens: [tVex, tDuda, tCapanga] });
    await ate(edge, 'Mesa.S.combate && Mesa.S.combate.vez');
    await ate(edgeAna, 'Mesa.S.combate && Mesa.S.combate.vez');
    await r.passo('a tecla . do mestre passa a vez e escolhe o token da vez; a faixa tem o Próximo', async () => {
      const passos = [];
      let certo = true;
      for (let i = 0; i < 3; i += 1) {
        const antes = await edge.evaluate('`${Mesa.S.combate.rodada}:${Mesa.S.combate.vez}`');
        await tecla(edge, '.');
        const passou = await ate(edge, `\`\${Mesa.S.combate.rodada}:\${Mesa.S.combate.vez}\` !== ${js(antes)} && Mesa.S.selecionado === Mesa.S.combate.vez`);
        passos.push(passou);
        if (!passou) certo = false;
      }
      const faixa = await edge.evaluate(`(() => { const botao = document.querySelector('#vez [data-vez="passar"]'); return botao ? botao.textContent : ''; })()`);
      await edge.shot('vez-mestre');
      return [certo && /Próximo/.test(faixa), `${passos.join(',')} · faixa "${faixa}"`];
    });
    await r.passo('a jogadora: o título da aba avisa a vez, a faixa tem o Fim do turno (também no celular) e a tecla . encerra a vez dela', async () => {
      // A Ana noutra aba (o document.hidden de mentira) quando a vez chega à Vex.
      await edgeAna.evaluate(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); return true; })()`);
      // A vez passa ao menos uma vez (a Vex pode já estar na vez: a do mestre deu a volta), até chegar à Vex.
      for (let i = 0; i < 4 && (i === 0 || (await edge.evaluate('Mesa.S.combate.vez')) !== tVex); i += 1) {
        const antes = await edge.evaluate('Mesa.S.combate.vez');
        await op('combate.proximo');
        await ate(edge, `Mesa.S.combate.vez !== ${js(antes)}`);
      }
      const naVez = await ate(edgeAna, `Mesa.S.combate.vez === ${js(tVex)}`);
      const titulo = await edgeAna.evaluate('document.title');
      await edgeAna.evaluate(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); return true; })()`);
      const tituloDepois = await edgeAna.evaluate('document.title');
      const faixa = await edgeAna.evaluate(`({ botao: document.querySelector('#vez [data-vez="passar"]')?.textContent || '', vivo: document.querySelector('#vez').getAttribute('aria-live') })`);
      await tela(edgeAna, 400, 860, true);
      await esperar(400);
      const noCelular = await edgeAna.evaluate(`(() => { const botao = document.querySelector('#vez [data-vez="passar"]'); if (!botao) return 'sem botão'; const caixa = botao.getBoundingClientRect(); return caixa.width > 0 && caixa.right <= innerWidth && caixa.bottom <= innerHeight ? 'à vista' : JSON.stringify(caixa); })()`);
      await edgeAna.shot('vez-celular');
      await tela(edgeAna, 1366, 768);
      await tecla(edgeAna, '.');
      const encerrou = await ate(edgeAna, `Mesa.S.combate.vez !== ${js(tVex)}`);
      // Fora da vez dela, o . não passa a vez de ninguém.
      const vezAgora = await edgeAna.evaluate('Mesa.S.combate.vez');
      await tecla(edgeAna, '.');
      await esperar(600);
      const parada = (await edge.evaluate('Mesa.S.combate.vez')) === vezAgora;
      return [naVez && /^▶ Sua vez · /.test(titulo) && !/▶/.test(tituloDepois) && faixa.botao === 'Fim do turno' && faixa.vivo === 'polite' && noCelular === 'à vista' && encerrou && parada,
        `na vez ${naVez} · "${titulo}" → "${tituloDepois}" · ${JSON.stringify(faixa)} · celular ${noCelular} · encerrou ${encerrou} · parada ${parada}`];
    });

    // ---------------- 3. Os atalhos ----------------
    await r.passo('H esconde e mostra o token escolhido (mestre); Shift+H recolhe e abre o Painel Tático', async () => {
      await edge.evaluate(`(() => { Mesa.selecionar(${js(tCapanga)}); return true; })()`);
      await tecla(edge, 'h');
      const escondeu = await ate(edge, `Mesa.S.tokens.get(${js(tCapanga)}).escondido === true`);
      const painelAntes = await edge.evaluate(`!!document.querySelector('#painel-tatico .pt-mini')`);
      await tecla(edge, 'H', true);
      const recolheu = await ate(edge, `!!document.querySelector('#painel-tatico .pt-mini') !== ${js(painelAntes)}`, 3000);
      const aindaEscondido = await edge.evaluate(`Mesa.S.tokens.get(${js(tCapanga)}).escondido === true`);
      await tecla(edge, 'H', true);
      const voltou = await ate(edge, `!!document.querySelector('#painel-tatico .pt-mini') === ${js(painelAntes)}`, 3000);
      await tecla(edge, 'h');
      const mostrou = await ate(edge, `Mesa.S.tokens.get(${js(tCapanga)}).escondido === false`);
      return [escondeu && recolheu && aindaEscondido && voltou && mostrou, `escondeu ${escondeu} · recolheu ${recolheu} (o Shift+H não mexe no token: ${aindaEscondido}) · voltou ${voltou} · mostrou ${mostrou}`];
    });
    await r.passo('a lista de atalhos (?) tem o . , o Shift+H, o G, o O e o I; o C do jogador não aparece para o mestre', async () => {
      await tecla(edge, '?');
      await ate(edge, `!!document.querySelector('.atalhos-caixa')`);
      const doMestre = await edge.evaluate(`[...document.querySelectorAll('.atalhos-caixa dt')].map(item => item.textContent)`);
      await edge.shot('atalhos-mestre');
      await tecla(edge, 'Escape');
      await tecla(edgeAna, '?');
      await ate(edgeAna, `!!document.querySelector('.atalhos-caixa')`);
      const daJogadora = await edgeAna.evaluate(`[...document.querySelectorAll('.atalhos-caixa dt')].map(item => item.textContent)`);
      await tecla(edgeAna, 'Escape');
      const tem = (lista, ...nomes) => nomes.every(nome => lista.includes(nome));
      return [tem(doMestre, '.', 'Shift+H', 'G', 'O', 'I', 'H') && !doMestre.includes('C') && tem(daJogadora, '.', 'Shift+H', 'I', 'C') && !daJogadora.includes('G') && !daJogadora.includes('O'),
        `mestre ${doMestre.join(' ')} · jogadora ${daJogadora.join(' ')}`];
    });

    // ---------------- 4. O painel ----------------
    await r.passo('o painel: a roda não muda o HP, a Sorte e o MOVE não rolam, o DMG é só do mestre', async () => {
      // Desde a onda 3 da rodada 2, o painel abre numa linha: o ▴ abre o inteiro, que este passo confere.
      await edgeAna.evaluate(`(() => { Mesa.selecionar(${js(tVex)}); return true; })()`);
      await ate(edgeAna, `!!document.querySelector('#painel-tatico .pt-uma-linha [data-pt="expandir"]')`);
      await edgeAna.evaluate(`document.querySelector('#painel-tatico [data-pt="expandir"]').click(), true`);
      await ate(edgeAna, `!!document.querySelector('#painel-tatico .pt-grade-stats')`);
      const hpAntes = await edgeAna.evaluate(`Mesa.S.tokens.get(${js(tVex)}).hp.atual`);
      await edgeAna.evaluate(`(() => { const barra = document.querySelector('#painel-tatico .pt-hp-barra'); if (barra) for (let i = 0; i < 4; i += 1) barra.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })); return !!barra; })()`);
      await esperar(900);
      const hpDepois = await edgeAna.evaluate(`Mesa.S.tokens.get(${js(tVex)}).hp.atual`);
      const daAna = await edgeAna.evaluate(`({ rolam: [...document.querySelectorAll('#painel-tatico button[data-pt="atributo"]')].map(botao => botao.dataset.stat), fixos: [...document.querySelectorAll('#painel-tatico .pt-stat-fixo small')].map(item => item.textContent), dmg: document.querySelectorAll('#painel-tatico [data-pt="dano"]').length })`);
      await edgeAna.shot('painel');
      // O painel do mestre começa recolhido: abre para conferir e recolhe de novo.
      await edge.evaluate(`(() => { Mesa.selecionar(${js(tVex)}); const mini = document.querySelector('#painel-tatico .pt-mini [data-pt="recolher"]'); if (mini) mini.click(); return !!mini; })()`);
      await ate(edge, `!!document.querySelector('#painel-tatico .pt-uma-linha [data-pt="expandir"]')`);
      await edge.evaluate(`document.querySelector('#painel-tatico [data-pt="expandir"]').click(), true`);
      await ate(edge, `!!document.querySelector('#painel-tatico .pt-grade-stats')`);
      await ate(edge, `/Vex/.test(document.querySelector('#painel-tatico .pt-nome')?.textContent || '')`);
      const dmgDoMestre = await edge.evaluate(`document.querySelectorAll('#painel-tatico [data-pt="dano"]').length`);
      const armasDoMestre = await edge.evaluate(`[...document.querySelectorAll('#painel-tatico .pt-arma')].map(item => item.textContent.replace(/\\s+/g, ' ').trim()).join(' | ') || document.querySelector('#painel-tatico')?.textContent.slice(0, 200)`);
      await edge.shot('painel-mestre');
      await tecla(edge, 'H', true);
      return [hpAntes === hpDepois && !daAna.rolam.includes('LUCK') && !daAna.rolam.includes('MOVE') && daAna.rolam.includes('REF') && daAna.fixos.join() === 'LUCK,MOVE' && daAna.dmg === 0 && dmgDoMestre > 0,
        `HP ${hpAntes} → ${hpDepois} · ${JSON.stringify(daAna)} · DMG do mestre ${dmgDoMestre} (${armasDoMestre})`];
    });
    await r.passo('a Sorte soma no teste: um clique arma +1 no painel; a bandeja tem o campo Sorte para o token da Vex', async () => {
      const sorte = () => edgeAna.evaluate(`Mesa.S.tokens.get(${js(tVex)}).sorte.atual`);
      const antes = await sorte();
      await edgeAna.evaluate(`document.querySelector('#painel-tatico [data-pt="sorte"]').click()`);
      const armada = await edgeAna.evaluate(`[...document.querySelectorAll('#painel-tatico .pt-ficha small')].map(item => item.textContent).find(texto => /Sorte/.test(texto)) || ''`);
      await edgeAna.evaluate(`document.querySelector('#painel-tatico button[data-pt="atributo"][data-stat="REF"]').click()`);
      const gastouPainel = await ate(edgeAna, `Mesa.S.tokens.get(${js(tVex)}).sorte.atual === ${antes - 1}`);
      const rotulo = await edgeAna.evaluate(`[...document.querySelectorAll('#painel-tatico .pt-ficha small')].map(item => item.textContent).find(texto => /Sorte/.test(texto)) || ''`);
      // A bandeja: quem rola é o token da Vex; o campo Sorte aparece, gasta 1 e volta a 0.
      const campo = await edgeAna.evaluate(`(() => {
        const quem = document.querySelector('#rolar-quem');
        const opcao = [...quem.options].find(item => item.value === 'token:' + ${js(tVex)});
        if (!opcao) return 'sem a opção do token';
        quem.value = opcao.value; quem.dispatchEvent(new Event('change'));
        return document.querySelector('#rolar-sorte-campo').hidden ? 'escondido' : document.querySelector('#rolar-sorte').max;
      })()`);
      await edgeAna.evaluate(`(() => { document.querySelector('#rolar-sorte').value = '1'; document.querySelector('#rolar').requestSubmit(); return true; })()`);
      const gastouBandeja = await ate(edgeAna, `Mesa.S.tokens.get(${js(tVex)}).sorte.atual === ${antes - 2}`);
      const zerou = await ate(edgeAna, `document.querySelector('#rolar-sorte').value === '0'`, 3000);
      return [armada === 'Sorte +1' && gastouPainel && rotulo === 'Sorte' && campo === String(antes - 1) && gastouBandeja && zerou,
        `${antes} · armada "${armada}" · painel ${gastouPainel} → "${rotulo}" · bandeja ${campo} · gastou ${gastouBandeja} · zerou ${zerou}`];
    });

    await r.passo('no toque, segurar o dedo no vazio abre o menu do mapa (com o ping), em vez de fazer um ping sem querer', async () => {
      await edgeAna.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      const ponto = await edgeAna.evaluate(`(() => {
        const caixa = document.querySelector('#tela').getBoundingClientRect();
        for (let i = 0; i < 40; i += 1) {
          const x = Math.round(caixa.left + caixa.width * (0.3 + (i % 8) * 0.05)), y = Math.round(caixa.top + caixa.height * (0.35 + Math.floor(i / 8) * 0.08));
          const mundo = Mesa.telaParaMundo(x - caixa.left, y - caixa.top);
          if (!Mesa.tokenEm(mundo) && document.elementFromPoint(x, y) === document.querySelector('#tela')) return { x, y };
        }
        return null;
      })()`);
      if (!ponto) return [false, 'sem ponto vazio no mapa'];
      const pings = await edgeAna.evaluate('Mesa.S.pings.length');
      await edgeAna.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ponto.x, y: ponto.y }] });
      await esperar(900);
      await edgeAna.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      const abriu = await ate(edgeAna, `(() => { const menu = document.querySelector('.menu-token'); return menu && !menu.hidden && /Ping aqui/.test(menu.textContent); })()`, 3000);
      await edgeAna.shot('toque-longo');
      const semPing = (await edgeAna.evaluate('Mesa.S.pings.length')) === pings;
      await edgeAna.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await tecla(edgeAna, 'Escape');
      return [abriu && semPing, `ponto ${JSON.stringify(ponto)} · menu ${abriu} · sem ping ${semPing}`];
    });

    // ---------------- 5. Levar todos ----------------
    await r.passo('Levar todos para outra cena pergunta antes, com o nome das duas; sem o sim, a mesa fica', async () => {
      const { resultado: { cena: cofre } } = await op('cena.criar', { nome: 'O cofre', largura: 1000, altura: 1000 });
      await ate(edge, `Mesa.S.cenas.some(item => item.id === ${js(cofre)})`);
      await edge.evaluate(`(() => { window.__perguntas = []; window.__resposta = false; window.confirm = texto => { window.__perguntas.push(texto); return window.__resposta; }; Mesa.abrirAba('cena'); return true; })()`);
      await ate(edge, `!!document.querySelector('[data-cena-ativar="${cofre}"]')`);
      await edge.evaluate(`document.querySelector('[data-cena-ativar="${cofre}"]').click()`);
      await esperar(700);
      const ficou = (await api('/api/mesa/estado?campanha=morana')).cenaAtiva === cena;
      await edge.evaluate(`(() => { window.__resposta = true; document.querySelector('[data-cena-ativar="${cofre}"]').click(); return true; })()`);
      const levou = await ate(edgeAna, `Mesa.S.cena && Mesa.S.cena.id === ${js(cofre)}`);
      const perguntas = await edge.evaluate('window.__perguntas');
      await op('cena.ativar', { cena });
      await ate(edgeAna, `Mesa.S.cena && Mesa.S.cena.id === ${js(cena)}`);
      return [ficou && levou && perguntas.length === 2 && /O cofre/.test(perguntas[0]) && /O beco/.test(perguntas[0]) && /combate/.test(perguntas[0]),
        `ficou ${ficou} · levou ${levou} · ${perguntas[0]}`];
    });

    // ---------------- 6. A cor por função e o que cobre o mapa ----------------
    await r.passo('o botão pequeno é neutro e o principal é amarelo; um obstáculo registrado tira o pedaço dele da área livre', async () => {
      const cores = await edge.evaluate(`(() => {
        const fundo = seletor => { const elemento = document.querySelector(seletor); return elemento ? getComputedStyle(elemento).backgroundColor : 'sem ' + seletor; };
        return { proximo: fundo('#vez [data-vez="passar"]'), enviar: fundo('#chat .botao.principal') };
      })()`);
      const area = await edge.evaluate(`(() => {
        const antes = Mesa.areaLivre();
        const tampa = document.createElement('div');
        tampa.id = 'tampa-de-teste';
        Object.assign(tampa.style, { position: 'absolute', top: '0', left: '0', width: '400px', height: '200px' });
        document.querySelector('#tela').parentElement.appendChild(tampa);
        Mesa.obstaculo('#tampa-de-teste', 'esquerda');
        const depois = Mesa.areaLivre();
        let recusou = false;
        try { Mesa.obstaculo('#tampa-de-teste', 'meio'); } catch { recusou = true; }
        tampa.remove();
        const semEle = Mesa.areaLivre();
        return { antes: Math.round(antes.x0), depois: Math.round(depois.x0), semEle: Math.round(semEle.x0), recusou };
      })()`);
      const ok = cores.proximo === 'rgb(35, 41, 43)' && cores.enviar === 'rgb(248, 239, 2)' && area.depois >= 395 && area.depois > area.antes && area.semEle === area.antes && area.recusou;
      return [ok, `${JSON.stringify(cores)} · ${JSON.stringify(area)}`];
    });
  } finally {
    if (edgeAna) await edgeAna.fechar();
    await edge.send('Emulation.clearDeviceMetricsOverride');
    if (servidor) { servidor.kill(); await new Promise(resolve => (servidor.exitCode !== null ? resolve() : servidor.once('exit', resolve))); }
    await esperar(300);
    fs.rmSync(dados, { recursive: true, force: true });
  }
};

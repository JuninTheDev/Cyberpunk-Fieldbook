// A troca pela wiki na tela (o C127; o servidor é o C126): a Lia, pela rede, com a ficha do Vex aberta na aba Trocas,
// propõe ao Moss do Teo (só os itens que se trocam, a pilha com − e +); o Teo responde pela API e a ficha aberta da Lia
// muda sozinha (o aviso troca do SSE); a mudança com a versão velha avisa e passa para a nova; os dois aceitam e a troca
// fica pronta, esperando a mesa; a Lia recusa uma proposta com a frase; o mestre vê as trocas da campanha junto dos
// pedidos e cancela uma; e o celular. Os personagens entram na mesa do Foundry 14 pela API do mestre (o vínculo e a ficha
// da mesa), como o Foundry faria.
const path = require('path');
const { pathToFileURL } = require('url');
const { semRolagemLateral } = require('../lib/wiki');

module.exports = async ({ edge, servidores, r }) => {
  if (!servidores.rede) { await r.passo('rede: sem IP de rede nesta máquina, cenário pulado', async () => [true, '']); return; }
  const gm = servidores.local;
  const rede = servidores.rede;
  const js = value => JSON.stringify(value);
  const api = async (base, caminho, { method = 'GET', body, cookie } = {}) => {
    const resposta = await fetch(`${base}${caminho}`, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const texto = await resposta.text();
    let dados = null;
    try { dados = JSON.parse(texto); } catch { /* texto puro */ }
    return { status: resposta.status, dados, cookie: (resposta.headers.get('set-cookie') || '').split(';')[0] };
  };
  const clicar = async (seletor, espera = 300) => { await edge.evaluate(`document.querySelector(${js(seletor)}).click()`); await edge.sleep(espera); };
  const espere = async (expressao, vezes = 30) => { for (let i = 0; i < vezes; i++) { if (await edge.evaluate(expressao)) return true; await edge.sleep(200); } return false; };
  // O texto com um espaço depois de cada elemento (o textContent juntaria "Você dá" e o primeiro item; o innerText traria a
  // caixa alta do CSS).
  const TEXTO = `const t = el => { if (!el) return ''; const c = el.cloneNode(true); c.querySelectorAll('*').forEach(n => n.append(' ')); return c.textContent.replace(/\\s+/g, ' ').trim(); };`;
  const texto = seletor => edge.evaluate(`(() => { ${TEXTO} return t(document.querySelector(${js(seletor)})); })()`);
  const popupAberto = () => edge.evaluate(`!!document.querySelector('dialog.popup[open]:not(.popup-closing)')`);
  const responderPopup = async (frase, espera = 600) => {
    await espere(`!!document.querySelector('dialog.popup[open]:not(.popup-closing) .popup-field input')`);
    await edge.evaluate(`(() => { const campo = document.querySelector('dialog.popup[open]:not(.popup-closing) .popup-field input'); campo.value = ${js(frase)}; campo.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await clicar('dialog.popup[open]:not(.popup-closing) [data-popup-ok]', espera);
  };
  // O cartão de uma troca na aba (as ofertas, as marcas de quem aceitou, a frase e os botões).
  const cartao = id => edge.evaluate(`(() => {
    ${TEXTO}
    const li = document.querySelector('[data-cc-trocas] [data-cc-troca=${js(id)}]');
    if (!li) return null;
    return {
      estado: t(li.querySelector('.cc-troca-estado')), lados: [...li.querySelectorAll('.cc-troca-lado')].map(t), frase: t(li.querySelector('.cc-troca-frase')),
      botoes: [...li.querySelectorAll('[data-cc-troca-acao]')].map(b => b.dataset.ccTrocaAcao + ':' + t(b)), terminada: !!li.closest('.cc-trocas-velhas')
    };
  })()`);

  // Os jogadores e os personagens na mesa do Foundry 14 (a ficha da mesa com os itens do catálogo e a grade).
  const regras = await import(pathToFileURL(path.join(servidores.raiz, 'foundry-sistema', 'scripts', 'compartilhado', 'regras-grade.mjs')).href);
  const catalogo = require(path.join(servidores.raiz, 'foundry-sistema', 'dados', 'catalogo.json')).itens;
  const jogador = async nome => {
    const conta = (await api(gm, '/api/contas', { method: 'POST', body: { nome } })).dados.conta;
    return { conta, cookie: (await api(rede, '/api/entrar', { method: 'POST', body: { codigo: conta.codigo } })).cookie };
  };
  const naMesa = async (dono, nome, dinheiro, itens, extras = []) => {
    const id = (await api(rede, '/api/personagens', { method: 'POST', cookie: dono.cookie, body: { nome } })).dados.personagem.id;
    await api(gm, `/api/personagens/${id}/foundry`, { method: 'PUT', body: { ator: `ator-${id}`, nomeAtor: nome, geracao: 14 } });
    const linhas = itens.map(([idDoItem, cat, qtd = 1], i) => {
      const item = { catalogo: cat, ...catalogo[cat] };
      return { id: idDoItem, nome: item.name, qtd, grade: { lugar: 'mochila', x: i, y: 0, rev: 1 }, tamanho: regras.tamanhoDoItem(item), regra: regras.regraDoItem(item) };
    });
    const lugares = regras.lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, mochila: 'G' });
    const ficha = { ator: `ator-${id}`, geracao: 14, quando: new Date().toISOString(), stats: { BODY: 6 }, dinheiro, lugares, itens: [...linhas, ...extras] };
    const gravou = await api(gm, `/api/personagens/${id}/mesa`, { method: 'PUT', body: ficha });
    if (gravou.status !== 200) throw new Error(`a ficha da mesa de ${nome} não entrou: ${gravou.status}`);
    return id;
  };
  const lia = await jogador('Lia Trocas');
  const teo = await jogador('Teo Trocas');
  const vex = await naMesa(lia, 'Vex', 200, [['faca-vex', 'core_weapons:light-melee'], ['balas-vex', 'core_ammo:heavy-pistol-basic', 30]], [{ id: 'braco-vex', nome: 'Cyberarm', tipo: 'cyberware', qtd: 1, instalado: true }]);
  const moss = await naMesa(teo, 'Moss', 50, [['escopeta-moss', 'core_weapons:shotgun']]);
  const doTeo = (caminho, method, body) => api(rede, caminho, { method, body, cookie: teo.cookie });

  // A Lia entra pela rede e abre a ficha do Vex na aba Trocas.
  await edge.ir(`${rede}/#personagens`, 1500);
  await edge.evaluate(`fetch('api/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: ${js(lia.conta.codigo)} }) })`);
  await edge.ir(`${rede}/#personagens`, 1500);
  await edge.evaluate(`wikiApp.openPage('ficha', { section: ${js(vex)} })`);
  await espere(`!!document.querySelector('[data-cc-tab="trocas"]')`);
  await clicar('[data-cc-tab="trocas"]', 300);

  let primeira;
  await r.passo('jogadora: a aba Trocas da ficha mostra "Propor troca" e nenhuma troca em andamento', async () => {
    const pronto = await espere(`!!document.querySelector('[data-cc-troca-acao="nova"]')`);
    const t = await texto('[data-cc-trocas]');
    return [pronto && /Nenhuma troca em andamento/.test(t) && !/Foundry 14 ainda|recarregue/.test(t), t.slice(0, 160)];
  });
  await r.passo('propor: com quem (o Moss), só os itens que se trocam (o cyberware instalado nos "Não entram"), a pilha com − e +; manda a faca, 10 balas, 20eb e o recado', async () => {
    await clicar('[data-cc-troca-acao="nova"]');
    const form = await edge.evaluate(`(() => {
      const f = document.querySelector('[data-cc-troca-form]');
      return { com: [...f.querySelectorAll('select[name="para"] option')].map(o => o.textContent), itens: [...f.querySelectorAll('.cc-troca-escolha label')].map(l => l.textContent.replace(/\\s+/g, ' ').trim()), presos: (f.querySelector('.cc-troca-presos')?.textContent || '').replace(/\\s+/g, ' ').trim(), foco: document.activeElement?.name || '' };
    })()`);
    await edge.evaluate(`(() => {
      const f = document.querySelector('[data-cc-troca-form]');
      f.querySelector('select[name="para"]').value = ${js(moss)};
      f.querySelector('input[value="faca-vex"]').checked = true;
      f.querySelector('[data-cc-troca-qtd="balas-vex"]').value = '11';
    })()`);
    await edge.evaluate(`document.querySelector('[data-cc-troca-qtd="balas-vex"]').parentElement.querySelector('[data-cc-troca-mais="-1"]').click()`);
    const balas = await edge.evaluate(`[document.querySelector('[data-cc-troca-qtd="balas-vex"]').value, document.querySelector('input[value="balas-vex"]').checked]`);
    await edge.evaluate(`document.querySelector('[data-cc-troca-form]').scrollIntoView()`);
    await edge.shot('trocas-proposta');
    await edge.evaluate(`(() => { const f = document.querySelector('[data-cc-troca-form]'); f.elements.eb.value = '20'; f.elements.recado.value = 'Quero a escopeta.'; f.requestSubmit(); })()`);
    await espere(`!!document.querySelector('[data-cc-trocas-lista] [data-cc-troca]') && !document.querySelector('[data-cc-troca-form]')`);
    primeira = await edge.evaluate(`document.querySelector('[data-cc-trocas-lista] [data-cc-troca]')?.dataset.ccTroca || ''`);
    const c = await cartao(primeira);
    const ok = form.com.includes('Moss') && !form.com.includes('Vex') && form.foco === 'para'
      && form.itens.some(item => /Light Melee/.test(item)) && form.itens.some(item => /Heavy Pistol.*\(tem 30\)/.test(item)) && !form.itens.some(item => /Cyberarm/.test(item))
      && /Não entram na troca \(1\).*Cyberarm: cyberware instalado não se troca/.test(form.presos)
      && balas[0] === '10' && balas[1] === true
      && c && /Aberta/.test(c.estado) && /Você dá Heavy Pistol \(Basic\) ×10 Light Melee 20eb ◆ Você aceitou/.test(c.lados[0]) && /Você recebe Nada.*◇ Moss ainda não aceitou/.test(c.lados[1])
      && /Falta Moss aceitar/.test(c.frase) && c.botoes.join() === 'mudar:Mudar a minha oferta,cancelar:Retirar a proposta'
      && /Proposta mandada para Moss/.test(await texto('[data-cc-trocas-msg]'));
    return [ok, `foco ${form.foco} · com ${form.com} · itens ${form.itens.join(' | ')} · ${form.presos} · balas ${balas} · ${JSON.stringify(c)}`];
  });
  await r.passo('o Teo põe a escopeta (pela API): a ficha aberta da Lia muda sozinha, pelo aviso troca, sem recarregar', async () => {
    const resposta = await doTeo(`/api/trocas/${primeira}`, 'PUT', { oferta: { itens: [{ id: 'escopeta-moss', quantidade: 1 }] }, versao: 0 });
    const mudou = await espere(`/Shotgun/.test(document.querySelector('[data-cc-troca=${js(primeira)}]')?.textContent || '')`, 25);
    const c = await cartao(primeira);
    return [resposta.status === 200 && mudou && /Você recebe Shotgun.*◆ Moss aceitou/.test(c.lados[1]) && /◇ Você ainda não aceitou/.test(c.lados[0]) && /Moss aceitou esta versão/.test(c.frase) && c.botoes.some(b => b === 'aceitar:Aceitar'), `${resposta.status} · ${JSON.stringify(c)}`];
  });
  await r.passo('mudar: o formulário vem com a oferta dela e a do Moss; o Teo muda no meio e o formulário avisa; mandar com a versão velha volta o erro, e de novo passa', async () => {
    await clicar(`[data-cc-troca=${js(primeira)}] [data-cc-troca-acao="mudar"]`);
    const antes = await edge.evaluate(`(() => { const f = document.querySelector('[data-cc-troca-form]'); return { titulo: f.querySelector('h4').textContent, dele: f.querySelector('h4 + p').textContent, faca: f.querySelector('input[value="faca-vex"]').checked, balas: f.querySelector('[data-cc-troca-qtd="balas-vex"]').value, eb: f.elements.eb.value, versao: f.dataset.versao }; })()`);
    await doTeo(`/api/trocas/${primeira}`, 'PUT', { oferta: { itens: [{ id: 'escopeta-moss', quantidade: 1 }], eb: 5 }, versao: 1 });
    const avisou = await espere(`!!document.querySelector('[data-cc-troca-form] [data-cc-troca-mudou]')`, 25);
    await edge.evaluate(`(() => { const f = document.querySelector('[data-cc-troca-form]'); f.elements.eb.value = '30'; f.requestSubmit(); })()`);
    await espere(`/mudou enquanto você mexia/.test(document.querySelector('[data-cc-troca-erro]')?.textContent || '')`);
    const erro = await texto('[data-cc-troca-erro]');
    const versao = await edge.evaluate(`document.querySelector('[data-cc-troca-form]')?.dataset.versao`);
    await edge.evaluate(`document.querySelector('[data-cc-troca-form]').requestSubmit()`);
    await espere(`!document.querySelector('[data-cc-troca-form]')`);
    const c = await cartao(primeira);
    const ok = /Mudar a sua oferta na troca com Moss/.test(antes.titulo) && /Moss dá: Shotgun\./.test(antes.dele) && antes.faca && antes.balas === '10' && antes.eb === '20' && antes.versao === '1'
      && avisou && versao === '2' && /30eb.*◆ Você aceitou/.test(c.lados[0]) && /Shotgun.*5eb.*◇ Moss ainda não aceitou/.test(c.lados[1]) && /Oferta mudada/.test(await texto('[data-cc-trocas-msg]'));
    return [ok, `${JSON.stringify(antes)} · avisou ${avisou} · ${erro} · v${versao} · ${JSON.stringify(c)}`];
  });
  await r.passo('o Teo aceita: a troca fica pronta, esperando a mesa; só sobra o Desistir', async () => {
    const resposta = await doTeo(`/api/trocas/${primeira}/aceitar`, 'POST', { versao: 3 });
    await espere(`/Pronta/.test(document.querySelector('[data-cc-troca=${js(primeira)}] .cc-troca-estado')?.textContent || '')`, 25);
    const c = await cartao(primeira);
    return [resposta.status === 200 && /Pronta/.test(c.estado) && /espera|abrir a mesa no Foundry 14/.test(c.frase) && c.botoes.join() === 'cancelar:Desistir', `${resposta.status} ${resposta.dados?.troca?.estado} · ${JSON.stringify(c)}`];
  });

  let segunda;
  let terceira;
  await r.passo('recusar com a frase: a troca vai para as Terminadas com o motivo, e o Teo vê o mesmo', async () => {
    terceira = (await doTeo('/api/trocas', 'POST', { de: moss, para: vex, oferta: { eb: 1 } })).dados?.troca?.id;
    await espere(`!!document.querySelector('[data-cc-trocas-lista] [data-cc-troca=${js(terceira)}]')`, 25);
    await clicar(`[data-cc-troca=${js(terceira)}] [data-cc-troca-acao="cancelar"]`, 400);
    const titulo = await texto('dialog.popup[open] .popup-title');
    await responderPopup('Agora não.');
    await espere(`!!document.querySelector('.cc-trocas-velhas [data-cc-troca=${js(terceira)}]')`);
    const c = await cartao(terceira);
    const dele = (await doTeo(`/api/trocas/${terceira}`)).dados?.troca;
    return [/Recusar a proposta/.test(titulo) && c?.terminada && /Cancelada/.test(c.estado) && /Vex recusou a proposta\. Agora não\./.test(c.frase) && !c.botoes.length && dele?.estado === 'cancelada' && /Agora não/.test(dele.motivo), `${titulo} · ${JSON.stringify(c)} · Teo: ${dele?.estado} ${dele?.motivo}`];
  });
  await r.passo('a troca que termina com o formulário aberto fecha o formulário; na proposta nova, o que está noutra troca fica nos "Não entram", e Cancelar fecha', async () => {
    const quarta = (await doTeo('/api/trocas', 'POST', { de: moss, para: vex, oferta: { eb: 2 } })).dados?.troca?.id;
    await espere(`!!document.querySelector('[data-cc-trocas-lista] [data-cc-troca=${js(quarta)}]')`, 25);
    await clicar(`[data-cc-troca=${js(quarta)}] [data-cc-troca-acao="mudar"]`);
    const abriu = await edge.evaluate(`document.querySelector('[data-cc-troca-form]')?.dataset.ccTrocaForm`);
    const retirou = await doTeo(`/api/trocas/${quarta}/cancelar`, 'POST', {});
    const fechou = await espere(`!document.querySelector('[data-cc-troca-form]') && !!document.querySelector('.cc-trocas-velhas [data-cc-troca=${js(quarta)}]')`, 25);
    const frase = (await cartao(quarta))?.frase || '';
    await clicar('[data-cc-troca-acao="nova"]');
    const presos = await texto('[data-cc-troca-form] .cc-troca-presos');
    const livres = await edge.evaluate(`[...document.querySelectorAll('[data-cc-troca-form] input[name="item"]')].map(i => i.value).join()`);
    await clicar('[data-cc-troca-fechar]', 500);
    const depois = await edge.evaluate(`[!!document.querySelector('[data-cc-troca-form]'), document.activeElement?.dataset.ccTrocaAcao || '']`);
    const ok = abriu === quarta && retirou.status === 200 && fechou && /Moss retirou a proposta\./.test(frase)
      && /Não entram na troca \(3\)/.test(presos) && /Heavy Pistol \(Basic\): já está noutra troca\./.test(presos) && /Light Melee: já está noutra troca\./.test(presos) && livres === ''
      && depois[0] === false && depois[1] === 'nova';
    return [ok, `abriu ${abriu === quarta} · retirou ${retirou.status} · fechou ${fechou} · ${frase} · ${presos} · livres [${livres}] · depois ${depois}`];
  });
  await r.passo('o Teo propõe 5eb pelo nada: aparece na ficha aberta; a Lia aceita pelo botão e a troca fica pronta', async () => {
    segunda = (await doTeo('/api/trocas', 'POST', { de: moss, para: vex, oferta: { eb: 5 }, recado: 'Pelo favor de ontem.' })).dados?.troca?.id;
    const chegou = await espere(`!!document.querySelector('[data-cc-troca=${js(segunda)}]')`, 25);
    const antes = await cartao(segunda);
    await clicar(`[data-cc-troca=${js(segunda)}] [data-cc-troca-acao="aceitar"]`, 600);
    const c = await cartao(segunda);
    const recado = await texto(`[data-cc-troca=${js(segunda)}] .cc-troca-recado`);
    return [chegou && antes.botoes.join() === 'mudar:Mudar a minha oferta,aceitar:Aceitar,cancelar:Recusar' && /Você recebe 5eb/.test(antes.lados[1]) && recado === '“Pelo favor de ontem.”' && /Pronta/.test(c.estado) && /Os dois aceitaram: a troca espera/.test(await texto('[data-cc-trocas-msg]')), `${JSON.stringify(antes)} → ${JSON.stringify(c)}`];
  });
  await r.passo('celular: a aba Trocas sem rolagem lateral, as duas ofertas uma embaixo da outra e os botões com 44 px', async () => {
    await edge.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await edge.sleep(500);
    const medidas = await edge.evaluate(`(() => {
      const li = document.querySelector('[data-cc-troca=${js(primeira)}]');
      const lados = [...li.querySelectorAll('.cc-troca-lado')].map(l => l.getBoundingClientRect());
      const botao = li.querySelector('[data-cc-troca-acao]').getBoundingClientRect();
      return { empilhadas: lados[1].top >= lados[0].bottom - 1, larguras: lados.map(l => Math.round(l.width)), botao: Math.round(botao.height) };
    })()`);
    const semLateral = await semRolagemLateral(edge);
    await edge.evaluate(`document.querySelector('[data-cc-trocas]').scrollIntoView()`);
    await edge.sleep(200);
    await edge.shot('trocas-celular');
    await edge.send('Emulation.clearDeviceMetricsOverride');
    await edge.sleep(300);
    return [semLateral && medidas.empilhadas && medidas.botao >= 44, `sem rolagem lateral ${semLateral} · ${JSON.stringify(medidas)}`];
  });

  // O mestre (local): as trocas da campanha junto dos pedidos.
  await r.passo('mestre: "Trocas da campanha" em Personagens, com as duas prontas; cancelar uma com a frase (os dois veem)', async () => {
    await edge.ir(`${gm}/#personagens`, 1500);
    const apareceu = await espere(`!!document.querySelector('[data-cc-trades-gm-box] [data-cc-troca=${js(primeira)}]')`);
    const painel = await texto('[data-cc-trades-gm-box]');
    await clicar(`[data-cc-trades-gm-box] [data-cc-troca=${js(segunda)}] [data-cc-troca-gm-cancelar]`, 400);
    const pediu = await popupAberto();
    await responderPopup('Sem favor pela wiki.', 800);
    await espere(`!document.querySelector('[data-cc-trades-gm-box] [data-cc-troca=${js(segunda)}]')`);
    const depois = await texto('[data-cc-trades-gm-box]');
    const dele = (await doTeo(`/api/trocas/${segunda}`)).dados?.troca;
    const ok = apareceu && /Trocas da campanha/.test(painel) && /Vex ⇄ Moss/.test(painel) && /Moss ⇄ Vex/.test(painel) && /As 2 prontas esperam o seu Foundry/.test(painel)
      && /Vex dá: Heavy Pistol \(Basic\) ×10, Light Melee, 30eb · Moss dá: Shotgun, 5eb/.test(painel) && pediu
      && (await edge.evaluate(`[...document.querySelectorAll('[data-cc-trades-gm-box] [data-cc-troca]')].map(li => li.dataset.ccTroca).sort().join()`)) === [primeira].join()
      && /1 em andamento/.test(depois) && /A pronta espera/.test(depois) && dele?.estado === 'cancelada' && /O mestre cancelou a troca\. Sem favor pela wiki\./.test(dele.motivo);
    return [ok, `apareceu ${apareceu} · popup ${pediu} · ${painel.slice(0, 400)} → ${depois.slice(0, 160)} · Teo: ${dele?.estado} ${dele?.motivo}`];
  });
};

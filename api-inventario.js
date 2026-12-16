// A fila do inventário da wiki para o Foundry 14 (o C111; o plano em foundry-sistema/inventario-plano/PLANO.md, 4 e 5.2).
// Carregada pelo api-personagens.js, que dá as rotas e quem é quem.
//
// O jogador (ou o mestre) mexe no inventário na wiki: mover (equipar, guardar e girar são mover), dividir e juntar pilhas.
// O servidor confere cada operação com a regra do sistema (foundry-sistema/scripts/compartilhado/regras-grade.mjs, o mesmo
// arquivo do Foundry e da página, carregado com import()), contra o estado projetado (a ficha da mesa com as pendentes por
// cima), e a guarda em personagens/inventario/<id>.json: { seq, ops }. O Foundry do mestre ouve (/api/inventario/eventos,
// SSE; sem ele, pergunta a cada 15 s em /api/inventario/pendentes), aplica com o item de verdade e confirma ou recusa, com
// o motivo. Com o Foundry fechado, a fila espera. As decididas saem depois de 24 h.
//
// Antes da importação (o C113, parte 2), não há fila: o personagem no criador tem a grade da criação
// (foundry-sistema/scripts/grade-da-criacao.mjs, com o catálogo do sistema), e o que o dono ou o mestre mexe fica salvo no
// personagem (doc.inventarioCriacao, por uid); a importação leva o lugar de cada item.
//
// Com a mesa da campanha na wiki (a mesa nova, parte 2), também não há fila: a ficha é da wiki (ficha-viva.js), e o
// api-personagens.js aplica a operação na hora. Aqui só sai o estado dela (view) e a prova da Loja (trial).
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { viva } = require('./ficha-viva.js');

const DIA = 24 * 60 * 60 * 1000;
const regrasDaGrade = path.join(__dirname, 'foundry-sistema', 'scripts', 'compartilhado', 'regras-grade.mjs');
const gradeDaCriacao = path.join(__dirname, 'foundry-sistema', 'scripts', 'grade-da-criacao.mjs');
const catalogoDoSistema = path.join(__dirname, 'foundry-sistema', 'dados', 'catalogo.json');
const texto = (valor, maximo) => String(valor ?? '').slice(0, maximo);

// O pedido como a fila o guarda: só os campos do tipo dele.
function cleanRequest(input = {}) {
  const tipo = texto(input.tipo, 20);
  const pedido = { tipo, item: texto(input.item, 64) };
  const para = input.para && typeof input.para === 'object' ? input.para : null;
  if ((tipo === 'mover' || tipo === 'dividir') && para) {
    pedido.para = { lugar: texto(para.lugar, 80), x: Number.isSafeInteger(para.x) ? para.x : -1, y: Number.isSafeInteger(para.y) ? para.y : -1, girado: para.girado === true };
  }
  if (tipo === 'dividir') pedido.qtd = Number.isSafeInteger(input.qtd) ? input.qtd : 0;
  if (tipo === 'juntar') pedido.alvo = texto(input.alvo, 64);
  return pedido;
}

module.exports.createInventory = function createInventory({ charactersDir, writeJsonAtomic, lockOn, newId, isGameMaster, mesaAberta = async () => false, reservados = () => new Set() }) {
  const dir = path.join(charactersDir, 'inventario');
  const fileOf = id => path.join(dir, `${id}.json`);
  let rules = null;
  const loadRules = () => rules || (rules = import(pathToFileURL(regrasDaGrade).href));
  const read = id => {
    try {
      const data = JSON.parse(fs.readFileSync(fileOf(id), 'utf8'));
      return { seq: Number(data.seq) || 0, ops: Array.isArray(data.ops) ? data.ops : [] };
    } catch { return { seq: 0, ops: [] }; }
  };
  const recent = (ops, now) => ops.filter(op => op.estado === 'pendente' || !(Date.parse(op.decidido) <= now - DIA));
  const pendingOf = ops => ops.filter(op => op.estado === 'pendente').sort((x, y) => x.seq - y.seq);

  // A quantidade da linha (o quantidadeDaPilha da regra, o C136): sem número, 1; 0 é 0 (a caixa vazia).
  const qtyOf = valor => (valor === undefined || valor === null || valor === '' ? 1 : Math.max(0, Number(valor) || 0));
  // A ficha da mesa como a regra a lê: os itens com a regra (o Foundry 14 manda desde o C111), os lugares e o BODY.
  const itemsOf = mesa => (Array.isArray(mesa && mesa.itens) ? mesa.itens : [])
    .filter(linha => linha && linha.regra && typeof linha.regra === 'object')
    .map(linha => ({ ...linha.regra, id: String(linha.id ?? ''), name: String(linha.nome ?? ''), qtd: qtyOf(linha.qtd), grade: linha.grade || null }));
  const bodyOf = mesa => Number(mesa && mesa.stats && mesa.stats.BODY) || 0;
  const onTable = doc => viva(doc) || Boolean(doc.mesa && Number(doc.mesa.geracao) === 14 && Array.isArray(doc.mesa.lugares) && doc.mesa.lugares.length && itemsOf(doc.mesa).length);

  // A grade da criação: a regra e o catálogo do sistema (770 KB), carregados no primeiro pedido.
  let creation = null;
  const loadCreation = () => creation || (creation = Promise.all([import(pathToFileURL(gradeDaCriacao).href), loadRules(), fs.promises.readFile(catalogoDoSistema, 'utf8')])
    .then(([mod, rules, texto]) => ({ mod, rules, catalogo: JSON.parse(texto).itens }), erro => { creation = null; throw erro; }));
  // A grade do personagem no criador: { projetado, lugares, body }, ou null sem a ficha pronta (o resultado).
  function creationGrid(loaded, doc) {
    if (!doc.resultado) return null;
    const { dados, lugares, body } = loaded.mod.gradeDaCriacao(doc.resultado, loaded.catalogo, doc.inventarioCriacao || {});
    return { projetado: loaded.mod.itensDaGradeDaCriacao(dados), lugares, body };
  }
  // Mexer na grade da criação: só mover (dividir e juntar são na mesa, depois da importação), conferido com a regra.
  // Devolve { motivo } ou { lugares: { uid: lugar } }, para quem grava (o api-personagens.js, na fila do arquivo do personagem):
  // o item e, com a mochila que sai das costas ou vai para elas, o que está dentro dela (o C161).
  function checkCreationMove(loaded, doc, input) {
    const pedido = cleanRequest(input);
    if (pedido.tipo !== 'mover') return { motivo: 'Antes da importação, a grade só muda de lugar: dividir e juntar são na mesa.' };
    const grid = creationGrid(loaded, doc);
    if (!grid) return { motivo: `${doc.nome || 'Este personagem'} ainda não tem a ficha pronta: abra no criador e deixe salvar.` };
    const motivo = loaded.rules.conferirOperacao(grid.projetado, grid.lugares, pedido, { body: grid.body });
    if (motivo) return { motivo };
    const r = loaded.rules;
    const nasCostas = itens => (r.mochilaNasCostas(itens) || {}).id || null;
    const depois = r.aplicarOperacao(grid.projetado, pedido);
    return { lugares: { ...r.levarOConteudo(depois, nasCostas(grid.projetado), nasCostas(depois)), [pedido.item]: pedido.para } };
  }

  // As operações do personagem (as pendentes e as decididas nas últimas 24 h) e o estado projetado. emCriacao: o
  // personagem ainda não foi para mesa nenhuma (a grade da criação).
  async function view(id, doc, { emCriacao = false } = {}) {
    const { seq, ops } = read(id);
    const shown = recent(ops, Date.now());
    if (!onTable(doc) && emCriacao && doc.resultado) {
      const grid = creationGrid(await loadCreation(), doc);
      return { seq, ops: [], criacao: true, ...grid };
    }
    if (!onTable(doc)) return { seq, ops: shown, projetado: null };
    // A ficha da wiki: nada espera. desfazer: o último movimento, que ainda dá para voltar.
    if (viva(doc)) {
      const ultimo = doc.mesa.desfazer;
      return { seq, ops: [], projetado: itemsOf(doc.mesa), lugares: Array.isArray(doc.mesa.lugares) ? doc.mesa.lugares : [], mesaAberta: false, naHora: true, desfazer: ultimo ? { id: ultimo.op, autor: ultimo.autor, quando: ultimo.quando } : null };
    }
    const r = await loadRules();
    // A mesa aberta vai junto (o C136): a página confere a sombra do arraste com as mesmas travas do pedido.
    return { seq, ops: shown, projetado: r.projetar(itemsOf(doc.mesa), pendingOf(shown), doc.mesa.lugares, { body: bodyOf(doc.mesa) }), mesaAberta: await mesaAberta(doc) };
  }

  // Uma operação nova. autor: o nome de quem pediu ('mestre' para o mestre). Devolve { status, data }.
  async function add(id, doc, input, autor) {
    const aberta = await mesaAberta(doc);
    if (!onTable(doc)) return { status: 409, data: { erro: `${doc.nome || 'Este personagem'} ainda não está na mesa do Foundry 14: mexa no inventário depois da importação.` } };
    const r = await loadRules();
    return lockOn(fileOf(id), async () => {
      const now = Date.now();
      const data = read(id);
      const ops = recent(data.ops, now);
      const waiting = pendingOf(ops);
      if (waiting.length >= r.MAXIMO_PENDENTE) return { status: 429, data: { erro: `Já há ${waiting.length} mudanças esperando a mesa: espere o Foundry aplicar.` } };
      const lugares = doc.mesa.lugares;
      const body = bodyOf(doc.mesa);
      const estado = r.projetar(itemsOf(doc.mesa), waiting, lugares, { body });
      const op = { id: newId(), seq: data.seq + 1, autor: texto(autor, 80), quando: new Date(now).toISOString(), ...cleanRequest(input), estado: 'pendente' };
      // O item oferecido numa troca da wiki (o C126) fica como está até a troca acabar.
      const naTroca = reservados(id);
      const preso = [op.item, op.alvo].find(item => item && naTroca.has(item));
      if (preso) return { status: 409, data: { erro: `${(itemsOf(doc.mesa).find(item => item.id === preso) || {}).name || 'Este item'} está numa troca na wiki: ele fica como está até a troca acabar.` } };
      // A pilha nova de uma divisão que ainda espera a mesa só existe na wiki: o Foundry não a conhece pelo id da operação.
      if (waiting.some(outra => outra.tipo === 'dividir' && (outra.id === op.item || outra.id === op.alvo))) return { status: 409, data: { erro: 'Espere a mesa criar a pilha nova.' } };
      // As travas (o C114): o combate que a mesa mandou e a mesa aberta (a sessão).
      const motivo = r.conferirOperacao(estado, lugares, op, { body, emCombate: doc.mesa.emCombate === true, mesaAberta: aberta });
      if (motivo) return { status: 409, data: { erro: motivo } };
      // base: o rev do item como a wiki o via. O Foundry compara para dizer, na recusa, que o item mudou na mesa.
      const item = estado.find(outro => outro.id === op.item);
      op.base = Number(item && item.grade && item.grade.rev) || 0;
      fs.mkdirSync(dir, { recursive: true });
      await writeJsonAtomic(fileOf(id), { seq: op.seq, ops: [...ops, op] });
      return { status: 201, data: { op } };
    });
  }

  // Provar antes de comprar (as ideias do relatório de UX de 2026-12-04): onde as linhas de um pedido da Loja devem cair
  // na grade. A entrega do Foundry (wiki.mjs, entregarUmPedido) cria os itens com o uso "carregando", e cada um vai para o
  // primeiro lugar livre desse uso, sem mexer nos outros (o aoCriar do inventario-grade.mjs, com o gradeParaUso): a mesma
  // conta aqui, na ordem do pedido, cada item novo ocupando o lugar dele para o seguinte. A pilha acima do teto vira
  // várias (o dividirPeloTeto); o que vai dentro de outro (o acessório na arma, o programa no deck) não ocupa lugar.
  // linhas: [{ id (do catálogo), qtd, em }]. Devolve { lugares, body, itens (os de agora, com lugar), novos: [{ linha,
  // id, name, type, catalogo, system, qtd, grade }] }, ou null sem a grade (o personagem fora da mesa do Foundry 14: a Loja
  // da campanha é de quem já foi para a mesa).
  async function trial(id, doc, linhas) {
    const base = await view(id, doc);
    if (!base.projetado) return null;
    const { rules: r, catalogo } = await loadCreation();
    const lugares = doc.mesa.lugares;
    const body = bodyOf(doc.mesa);
    const itens = base.projetado.filter(item => item.grade && r.tamanhoDoItem(item));
    const fixos = itens.map(item => ({ item, grade: item.grade }));
    // Primeiro os itens de cada linha (a entrega cria todos), depois as pilhas extras (o dividirPeloTeto, em seguida).
    const primeiros = [];
    const extras = [];
    (Array.isArray(linhas) ? linhas : []).slice(0, 40).forEach((linha, indice) => {
      const dados = catalogo[texto(linha && linha.id, 120)];
      if (!dados || (linha.em && linha.em !== '-')) return;
      const qtd = Math.max(1, Math.min(9999, Math.floor(Number(linha.qtd)) || 1));
      // O cyberware do catálogo vem sem instalar, como a entrega o cria: ocupa lugar.
      const item = { name: dados.name, type: dados.type, catalogo: texto(linha.id, 120), system: dados.system || {}, montada: false, grade: null };
      const pilhas = r.EMPILHAVEIS.includes(dados.type) ? r.pilhasDoItem(item, qtd) : Array.from({ length: Math.min(qtd, 20) }, () => 1);
      pilhas.forEach((quantas, copia) => {
        const novo = { linha: indice, ...item, id: `#${indice}:${copia}`, qtd: quantas };
        if (r.tamanhoDoItem(novo)) (copia && r.EMPILHAVEIS.includes(dados.type) ? extras : primeiros).push(novo);
      });
    });
    const novos = [...primeiros, ...extras].map(novo => {
      const grade = r.arrumar([{ ...novo, uso: 'carregando' }], lugares, { body, fixos })[novo.id];
      fixos.push({ item: novo, grade });
      return { ...novo, grade };
    });
    return { lugares, body, itens, novos };
  }

  // O Foundry aplicou ou recusou. Decidir de novo do mesmo jeito não muda nada (o Foundry confirma outra vez quando a
  // resposta se perde); a decidida não volta a esperar.
  function decide(id, opId, estado, motivo) {
    return lockOn(fileOf(id), async () => {
      const data = read(id);
      const op = data.ops.find(item => item.id === opId);
      if (!op) return { status: 404, data: { erro: 'Operação não encontrada.' } };
      if (op.estado !== 'pendente') return op.estado === estado ? { status: 200, data: { op } } : { status: 409, data: { erro: `Esta operação já foi ${op.estado}.`, op } };
      Object.assign(op, { estado, decidido: new Date().toISOString(), ...(estado === 'recusada' ? { motivo: texto(motivo, 300) || 'A mesa recusou.' } : {}) });
      await writeJsonAtomic(fileOf(id), { seq: data.seq, ops: recent(data.ops, Date.now()) });
      return { status: 200, data: { op } };
    });
  }

  // O Desfazer da wiki (o C138): o dono (ou o mestre) cancela o último pedido que ainda espera a mesa. Só o último, porque
  // cada pedido foi conferido sobre os anteriores; o que a mesa já aplicou ou recusou não volta.
  function cancel(id, opId) {
    return lockOn(fileOf(id), async () => {
      const data = read(id);
      const op = data.ops.find(item => item.id === opId);
      if (!op) return { status: 404, data: { erro: 'Operação não encontrada.' } };
      if (op.estado !== 'pendente') return { status: 409, data: { erro: op.estado === 'aplicada' ? 'A mesa já aplicou este pedido.' : `Esta operação já foi ${op.estado}.`, op } };
      if (pendingOf(data.ops).at(-1)?.id !== op.id) return { status: 409, data: { erro: 'Só o último pedido pode ser desfeito.', op } };
      Object.assign(op, { estado: 'cancelada', decidido: new Date().toISOString() });
      await writeJsonAtomic(fileOf(id), { seq: data.seq, ops: recent(data.ops, Date.now()) });
      return { status: 200, data: { op } };
    });
  }

  // A campanha passou a mesa para a wiki: as pendentes são aplicadas na ficha agora, na ordem, ou recusadas com o motivo.
  // aplicar(op) devolve { erro } quando não dá.
  function resolvePending(id, aplicar) {
    return lockOn(fileOf(id), async () => {
      const data = read(id);
      const esperando = pendingOf(data.ops);
      if (!esperando.length) return;
      for (const op of esperando) {
        const { erro } = aplicar({ autor: op.autor, ...cleanRequest(op) });
        Object.assign(op, { estado: erro ? 'recusada' : 'aplicada', decidido: new Date().toISOString(), ...(erro ? { motivo: texto(erro, 300) } : {}) });
      }
      await writeJsonAtomic(fileOf(id), { seq: data.seq, ops: recent(data.ops, Date.now()) });
    });
  }

  // As pendentes de todos os personagens: [{ id, ops }], na ordem do seq.
  function allPending() {
    let files = [];
    try { files = fs.readdirSync(dir).filter(file => file.endsWith('.json')); } catch { return []; }
    return files.map(file => ({ id: file.slice(0, -5), ops: pendingOf(read(file.slice(0, -5)).ops) })).filter(item => item.ops.length);
  }

  // ---------------- Na hora: /api/inventario/eventos (SSE, o Foundry de quem aplica) ----------------
  // O aviso só diz de quem é a operação nova; o Foundry pede as pendentes. O mestre ouve a campanha; o jogador dono (o
  // C114: sem o mestre, ele aplica), só os personagens dele (ouve: o filtro de cada um). A cada 20 s, um pulso e a
  // conferência (valido: quem saiu da conta perde a conexão).
  const MAX_STREAMS = 60;
  const streams = new Set(); // { campaign, request, response }
  let pulse = null;
  function close(stream) {
    if (!streams.delete(stream)) return;
    try { stream.response.end(); } catch { /* já fechada */ }
    if (!streams.size && pulse) { clearInterval(pulse); pulse = null; }
  }
  const write = (stream, text) => { try { stream.response.write(text); } catch { close(stream); } };
  function notify(campaign, personagem) {
    for (const stream of [...streams]) if ((!stream.campaign || stream.campaign === campaign) && stream.ouve(personagem)) write(stream, `event: inventario\ndata: ${JSON.stringify({ personagem })}\n\n`);
  }
  function openStream(request, response, campaign, headers, { ouve = () => true, valido = isGameMaster } = {}) {
    if (streams.size >= MAX_STREAMS) {
      response.writeHead(503, { ...headers, 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '30' });
      return response.end('Conexões demais.');
    }
    response.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    response.write('retry: 3000\n\n');
    const stream = { campaign, request, response, ouve, valido };
    streams.add(stream);
    request.on('close', () => close(stream));
    if (!pulse) {
      pulse = setInterval(() => {
        for (const item of [...streams]) {
          if (!item.valido(item.request)) { close(item); continue; }
          write(item, ': pulso\n\n');
        }
      }, 20000);
      if (pulse.unref) pulse.unref();
    }
  }

  return { view, add, trial, decide, cancel, resolvePending, allPending, notify, openStream, onTable, loadCreation, checkCreationMove };
};
module.exports.cleanRequest = cleanRequest;

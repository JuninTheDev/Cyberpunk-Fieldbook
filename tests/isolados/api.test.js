const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

test('cookie do mestre malformado não interrompe a wiki nem concede acesso', async t => {
  const { pedir } = criarServidorIsolado(t);
  for (const valor of ['%', '%E0%A4%A', '%FF']) {
    const cookie = `gm=${valor}`;
    const estado = await pedir('/api/estado', { cookie });
    assert.equal(estado.status, 200);
    assert.equal(estado.json.mestre, false);
    assert.equal((await pedir('/api/contas', { cookie })).status, 403);
    assert.equal((await pedir('/index.html', { cookie })).status, 403);
  }
  assert.equal((await pedir('/api/eu')).json.papel, 'visitante');
});

test('cookie do jogador malformado é tratado como visitante, inclusive em /api/estado', async t => {
  const { pedir } = criarServidorIsolado(t);
  for (const valor of ['%', '%E0%A4%A', '%FF']) {
    const cookie = `jogador=${valor}`;
    const eu = await pedir('/api/eu', { cookie });
    assert.equal(eu.status, 200);
    assert.equal(eu.json.papel, 'visitante');
    assert.equal((await pedir('/api/estado', { cookie })).status, 200);
    assert.equal((await pedir('/api/personagens', { method: 'POST', cookie, body: { nome: 'Sem acesso' } })).status, 401);
  }
});

test('login assinado do mestre continua válido e um cookie adulterado é recusado', async t => {
  const servidor = criarServidorIsolado(t);
  const cookie = await servidor.entrarComoMestre();
  assert.ok(cookie.startsWith('gm='));
  assert.ok(!cookie.includes(servidor.senha));
  const estado = await servidor.pedir('/api/estado', { cookie });
  assert.equal(estado.json.mestre, true);
  assert.equal((await servidor.pedir('/api/contas', { cookie: `${cookie}0` })).status, 403);
  assert.equal((await servidor.pedir('/api/contas', { cookie: `${cookie}; jogador=%` })).status, 200);
  assert.equal((await servidor.pedir('/api/mestre/entrar', { method: 'POST', body: { senha: 'errada' } })).status, 403);
});

test('a própria senha no cookie do mestre não vale (sem o limite de tentativas, ela servia para testar senhas)', async t => {
  const servidor = criarServidorIsolado(t);
  for (const cookie of [`gm=${servidor.senha}`, `gm=${encodeURIComponent(servidor.senha)}`]) {
    assert.equal((await servidor.pedir('/api/estado', { cookie })).json.mestre, false);
    assert.equal((await servidor.pedir('/api/contas', { cookie })).status, 403);
    assert.equal((await servidor.pedir('/index.html', { cookie })).status, 403);
  }
  // O cookie assinado continua valendo.
  const assinado = await servidor.entrarComoMestre();
  assert.equal((await servidor.pedir('/api/estado', { cookie: assinado })).json.mestre, true);
});

async function criarJogador(servidor, mestre, nome) {
  const resposta = await servidor.pedir('/api/contas', { method: 'POST', cookie: mestre, body: { nome } });
  assert.equal(resposta.status, 201);
  const login = await servidor.pedir('/api/entrar', { method: 'POST', body: { codigo: resposta.json.conta.codigo } });
  assert.equal(login.status, 200);
  assert.match(login.headers['set-cookie'], /HttpOnly.*Secure/);
  return { cookie: servidor.cookieDe(login), conta: resposta.json.conta };
}

test('sessão do jogador continua válida ao lado de cookie do mestre malformado', async t => {
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const jogador = await criarJogador(servidor, mestre, 'Ana');
  const eu = await servidor.pedir('/api/eu', { cookie: `gm=%; ${jogador.cookie}` });
  assert.equal(eu.status, 200);
  assert.equal(eu.json.papel, 'jogador');
  assert.equal(eu.json.jogador.nome, 'Ana');
});

test('API protege autoria e versão da ficha sem navegador ou servidor de rede', async t => {
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const ana = await criarJogador(servidor, mestre, 'Ana');
  const bruno = await criarJogador(servidor, mestre, 'Bruno');
  const criada = await servidor.pedir('/api/personagens', {
    method: 'POST', cookie: ana.cookie,
    body: { nome: 'V', role: 'solo', dono: bruno.conta.id, versao: 99, stats: { INT: 6 }, notas: 'Pista particular' }
  });
  assert.equal(criada.status, 201);
  const ficha = criada.json.personagem;
  assert.equal(ficha.dono, ana.conta.id);
  assert.equal(ficha.versao, 1);
  const url = `/api/personagens/${ficha.id}`;
  const resumo = await servidor.pedir(url, { cookie: bruno.cookie });
  assert.equal(resumo.status, 200);
  assert.equal(resumo.json.personagem.publico, true);
  assert.equal(resumo.json.personagem.stats, undefined);
  assert.equal(resumo.json.personagem.notas, undefined);
  assert.equal((await servidor.pedir(url, { method: 'PUT', cookie: bruno.cookie, body: { ...ficha, nome: 'Outro dono' } })).status, 403);
  const atualizada = await servidor.pedir(url, { method: 'PUT', cookie: ana.cookie, body: { ...ficha, nome: 'V atualizado' } });
  assert.equal(atualizada.status, 200);
  assert.equal(atualizada.json.personagem.versao, 2);
  const antiga = await servidor.pedir(url, { method: 'PUT', cookie: ana.cookie, body: { ...ficha, nome: 'Edição antiga' } });
  assert.equal(antiga.status, 409);
  assert.equal(antiga.json.personagem.nome, 'V atualizado');
});

test('instâncias de teste não compartilham dados ou sessões', async t => {
  const primeira = criarServidorIsolado(t);
  const segunda = criarServidorIsolado(t);
  assert.notEqual(primeira.dados, segunda.dados);
  const jogador = await criarJogador(primeira, await primeira.entrarComoMestre(), 'Só na primeira');
  assert.equal((await primeira.pedir('/api/eu', { cookie: jogador.cookie })).json.papel, 'jogador');
  assert.equal((await segunda.pedir('/api/eu', { cookie: jogador.cookie })).json.papel, 'visitante');
  const contas = await segunda.pedir('/api/contas', { cookie: await segunda.entrarComoMestre() });
  assert.deepEqual(contas.json.contas, []);
});

test('o roteiro da sessão fica na pasta de dados e só o mestre lê', async t => {
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const pasta = path.join(servidor.dados, 'campanhas', 'morana', 'roteiros');
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, 'sessao-02.md'), '# Sessão 2\n\nSó o mestre.\n');
  const lido = await servidor.pedir('/api/campanhas/morana/roteiros/sessao-02', { cookie: mestre });
  assert.equal(lido.status, 200);
  assert.match(lido.headers['content-type'], /text\/markdown/);
  assert.equal(lido.headers['cache-control'], 'private, no-store');
  assert.equal(lido.text, '# Sessão 2\n\nSó o mestre.\n');
  assert.equal((await servidor.pedir('/api/campanhas/morana/roteiros/sessao-03', { cookie: mestre })).status, 404);
  // Nome fora do padrão (um caminho para fora da pasta) não lê nada.
  assert.equal((await servidor.pedir('/api/campanhas/morana/roteiros/..%2Fmesa', { cookie: mestre })).status, 404);
  assert.equal((await servidor.pedir('/api/campanhas/morana/roteiros/sessao-02', { method: 'DELETE', cookie: mestre })).status, 405);
  // O mestre manda (ou troca) o roteiro pela aba; vazio ou nome fora do padrão, não.
  const enviado = await servidor.pedir('/api/campanhas/morana/roteiros/sessao-03', { method: 'PUT', cookie: mestre, body: { texto: '# Sessão 3\n' } });
  assert.equal(enviado.status, 200);
  assert.equal(fs.readFileSync(path.join(pasta, 'sessao-03.md'), 'utf8'), '# Sessão 3\n');
  assert.equal((await servidor.pedir('/api/campanhas/morana/roteiros/sessao-03', { cookie: mestre })).text, '# Sessão 3\n');
  assert.equal((await servidor.pedir('/api/campanhas/morana/roteiros/sessao-03', { method: 'PUT', cookie: mestre, body: { texto: '  ' } })).status, 400);
  assert.equal((await servidor.pedir('/api/campanhas/morana/roteiros/..%2Fmesa', { method: 'PUT', cookie: mestre, body: { texto: 'x' } })).status, 400);
  assert.ok(!fs.existsSync(path.join(servidor.dados, 'campanhas', 'morana', 'mesa.md')));
  // Jogador e visitante: não.
  const jogador = await criarJogador(servidor, mestre, 'Ana');
  assert.equal((await servidor.pedir('/api/campanhas/morana/roteiros/sessao-02', { cookie: jogador.cookie })).status, 403);
  assert.equal((await servidor.pedir('/api/campanhas/morana/roteiros/sessao-02', { method: 'PUT', cookie: jogador.cookie, body: { texto: 'x' } })).status, 403);
  assert.equal((await servidor.pedir('/api/campanhas/morana/roteiros/sessao-02')).status, 403);
  assert.equal(fs.readFileSync(path.join(pasta, 'sessao-02.md'), 'utf8'), '# Sessão 2\n\nSó o mestre.\n');
  // A lista das campanhas, para o menu do mestre, traz os roteiros (o título e os handouts "### H-xx · Título", uma vez
  // cada); o jogador não vê a lista dos roteiros.
  fs.writeFileSync(path.join(pasta, '00-a-campanha.md'), '# A campanha\n\n### H-01 · A mensagem\n\n> Tô viva.\n\n### H-02 · A planta\n\n### H-01 · A mensagem\n');
  const lista = await servidor.pedir('/api/campanhas', { cookie: mestre });
  assert.deepEqual(lista.json.campanhas.find(item => item.id === 'morana').roteiros, [
    { nome: '00-a-campanha', titulo: 'A campanha', handouts: ['H-01', 'H-02'] },
    { nome: 'sessao-02', titulo: 'Sessão 2', handouts: [] },
    { nome: 'sessao-03', titulo: 'Sessão 3', handouts: [] }
  ]);
  const doJogador = await servidor.pedir('/api/campanhas', { cookie: jogador.cookie });
  assert.ok(doJogador.json.campanhas.length && doJogador.json.campanhas.every(item => item.roteiros === undefined));
  // O roteiro com momentos marcados ("- **Momento:** id") ganha a aba Narrar: a lista traz narrar: true; sem a marcação,
  // a chave não vem (o deepEqual de cima).
  fs.writeFileSync(path.join(pasta, 'sessao-04.md'), '# Sessão 4\n\n## A abertura\n\n- **Momento:** abertura\n\n> A chuva cai.\n');
  const comNarrar = (await servidor.pedir('/api/campanhas', { cookie: mestre })).json.campanhas.find(item => item.id === 'morana').roteiros.find(item => item.nome === 'sessao-04');
  assert.deepEqual(comNarrar, { nome: 'sessao-04', titulo: 'Sessão 4', handouts: [], narrar: true });
  // "<nome>--npcs.md" é a página dos NPCs da sessão (a aba NPCs): a lista não a mostra como roteiro, e o roteiro dela
  // traz npcs: true. Sem o roteiro, ela continua na lista (não some).
  fs.writeFileSync(path.join(pasta, 'sessao-04--npcs.md'), '# Sessão 4: os NPCs\n\nO bartender.\n');
  fs.writeFileSync(path.join(pasta, 'sessao-09--npcs.md'), '# Sem roteiro\n');
  const roteiros = (await servidor.pedir('/api/campanhas', { cookie: mestre })).json.campanhas.find(item => item.id === 'morana').roteiros;
  assert.deepEqual(roteiros.find(item => item.nome === 'sessao-04'), { nome: 'sessao-04', titulo: 'Sessão 4', handouts: [], narrar: true, npcs: true });
  assert.ok(!roteiros.some(item => item.nome === 'sessao-04--npcs'));
  assert.ok(roteiros.some(item => item.nome === 'sessao-09--npcs'));
  assert.equal((await servidor.pedir('/api/campanhas/morana/roteiros/sessao-04--npcs', { cookie: mestre })).text, '# Sessão 4: os NPCs\n\nO bartender.\n');
});

test('as imagens dos roteiros (os retratos da aba NPCs) ficam na pasta de dados e só o mestre vê', async t => {
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const pasta = path.join(servidor.dados, 'campanhas', 'morana', 'roteiros', 'imagens');
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, 'malho.webp'), 'RIFF0000WEBP-malho');
  fs.writeFileSync(path.join(pasta, 'bunsen.png'), 'PNG-bunsen');
  const malho = await servidor.pedir('/api/campanhas/morana/imagens/malho', { cookie: mestre });
  assert.equal(malho.status, 200);
  assert.equal(malho.headers['content-type'], 'image/webp');
  assert.equal(malho.headers['cache-control'], 'private, max-age=3600');
  assert.equal(malho.text, 'RIFF0000WEBP-malho');
  const bunsen = await servidor.pedir('/api/campanhas/morana/imagens/bunsen', { cookie: mestre });
  assert.equal(bunsen.headers['content-type'], 'image/png');
  assert.equal(bunsen.text, 'PNG-bunsen');
  assert.equal((await servidor.pedir('/api/campanhas/morana/imagens/neutro', { cookie: mestre })).status, 404);
  // Nome fora do padrão (um caminho para fora da pasta) não lê nada; só GET.
  fs.writeFileSync(path.join(servidor.dados, 'campanhas', 'morana', 'roteiros', 'fora.webp'), 'fora');
  assert.equal((await servidor.pedir('/api/campanhas/morana/imagens/..%2Ffora', { cookie: mestre })).status, 404);
  // A função também recusa o nome fora do padrão (o caminho decodificado não sai da pasta das imagens).
  const { createCampaigns } = require('../../api-campanhas');
  const campanhas = createCampaigns({ dataDir: servidor.dados, writeJsonAtomic: async () => {} });
  assert.equal(campanhas.readScriptImage('morana', 'malho').type, 'image/webp');
  assert.equal(campanhas.readScriptImage('morana', '../fora'), null);
  assert.equal((await servidor.pedir('/api/campanhas/morana/imagens/malho', { method: 'PUT', cookie: mestre, body: {} })).status, 405);
  assert.equal((await servidor.pedir('/api/campanhas/nenhuma/imagens/malho', { cookie: mestre })).status, 404);
  // Jogador e visitante: não.
  const jogador = await criarJogador(servidor, mestre, 'Ana');
  assert.equal((await servidor.pedir('/api/campanhas/morana/imagens/malho', { cookie: jogador.cookie })).status, 403);
  assert.equal((await servidor.pedir('/api/campanhas/morana/imagens/malho')).status, 403);
});

test('o resumo do personagem traz a Humanidade (EMP × 10 sem ficha da mesa), para o cartão do Início', async t => {
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const jogador = await criarJogador(servidor, mestre, 'Ana');
  const criado = await servidor.pedir('/api/personagens', { method: 'POST', cookie: jogador.cookie, body: { nome: 'Ricky', stats: { EMP: 6 } } });
  assert.equal(criado.status, 201, criado.text);
  const lista = await servidor.pedir('/api/personagens', { cookie: jogador.cookie });
  const meu = lista.json.personagens.find(item => item.id === criado.json.personagem.id);
  assert.deepEqual(meu.numeros.humanidade, { atual: 60, max: 60 });
  // Sem EMP ainda: nada (o cartão não mostra a barra).
  const vazio = await servidor.pedir('/api/personagens', { method: 'POST', cookie: jogador.cookie, body: { nome: 'Sem STATs' } });
  const semEmp = (await servidor.pedir('/api/personagens', { cookie: jogador.cookie })).json.personagens.find(item => item.id === vazio.json.personagem.id);
  assert.equal(semEmp.numeros.humanidade, null);
});

// A Visão dos jogadores lê da base (B6 do worldbuilding): o item do Publicar que vem de um registro guarda o id dele, e
// o servidor monta o que vai para os jogadores com a base de verdade (documentos/morana/base-da-campanha.md) e os pontos
// do mapa do mestre (campaign-map.js).
test('a Visão dos jogadores lê da base: dos registros revelados, só o nome, o "Para os jogadores" e a posição do ponto', async t => {
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const raiz = path.resolve(__dirname, '../..');
  const arquivoDaBase = path.join(raiz, 'documentos', 'morana', 'base-da-campanha.md');
  const base = require(path.join(raiz, 'campanha-base.js')).ler(fs.readFileSync(arquivoDaBase, 'utf8'));
  const registro = id => base.todos.get(id);
  const mapa = { window: {} };
  require('node:vm').runInNewContext(fs.readFileSync(path.join(raiz, 'campaign-map.js'), 'utf8'), mapa);
  const ponto = id => mapa.window.campaignMapData.markers.find(marker => marker.id === id);
  const pachinko = registro('pachinko-de-wakako');
  const doMapa = ponto(pachinko.campos.mapa);
  const daBase = {
    resumo: '', noticias: [], sessoes: [],
    npcs: [
      { id: 'p-wakako', base: 'wakako-okada', papel: 'Quem contratou o grupo', nota: 'NOTA-DO-MESTRE', revelado: true },
      // O que vier a mais no item não vai: o texto e o Lado são do registro.
      { id: 'p-endo', base: 'endo', nome: 'O mensageiro', texto: 'TEXTO-INJETADO', lado: 'LADO-INJETADO', revelado: true },
      { id: 'p-mina', base: 'mina-kuroda', revelado: false },
      { id: 'p-maleta', base: 'a-maleta', revelado: true },
      { id: 'p-sumiu', base: 'registro-que-nao-existe', revelado: true },
      { id: 'p-digitado', nome: 'Tomas Vale', papel: 'Vizinho', texto: 'Digitado no Publicar.', nota: 'NOTA-DO-MESTRE', revelado: true }
    ],
    lugares: [
      { id: 'l-pachinko', base: 'pachinko-de-wakako', x: 1, y: 1, revelado: true },
      { id: 'l-ricky', base: 'consultorio-do-ricky', x: 2360, y: 1500, revelado: true },
      { id: 'l-armazem', base: 'armazem-de-kabuki', revelado: false }
    ]
  };
  const publicar = mestreView => servidor.pedir('/api/campanhas/morana/publicar', { method: 'POST', cookie: mestre, body: { mestre: mestreView } });
  assert.equal((await publicar(daBase)).status, 200);
  const jogador = await criarJogador(servidor, mestre, 'Ana');
  const visao = await servidor.pedir('/api/visao?campanha=morana', { cookie: jogador.cookie });
  assert.equal(visao.status, 200);
  assert.deepEqual(visao.json.npcs, [
    { id: 'p-wakako', nome: 'Wakako Okada', papel: 'Quem contratou o grupo', texto: registro('wakako-okada').campos.publico },
    { id: 'p-endo', nome: 'O mensageiro', papel: '', texto: registro('endo').campos.publico },
    { id: 'p-digitado', nome: 'Tomas Vale', papel: 'Vizinho', texto: 'Digitado no Publicar.' }
  ]);
  assert.deepEqual(visao.json.lugares, [
    { id: 'l-pachinko', nome: 'Pachinko de Wakako', distrito: pachinko.campos.distrito, x: doMapa.x, y: doMapa.y, texto: pachinko.campos.publico },
    // Sem ponto no mapa: a posição do item.
    { id: 'l-ricky', nome: 'Consultório do Ricky', distrito: registro('consultorio-do-ricky').campos.distrito, x: 2360, y: 1500, texto: registro('consultorio-do-ricky').campos.publico }
  ]);
  // Nunca chegam ao jogador: o registro não revelado, a nota, o texto do mestre, o Lado e as relações do registro, nem
  // o id da base.
  const recebido = JSON.stringify(visao.json);
  const proibidos = ['NOTA-DO-MESTRE', 'TEXTO-INJETADO', 'LADO-INJETADO', 'p-mina', 'l-armazem', 'p-maleta', 'p-sumiu', '"base"',
    registro('wakako-okada').texto, registro('endo').texto, pachinko.texto, registro('wakako-okada').campos.relacoes, registro('wakako-okada').campos.lado];
  assert.deepEqual(proibidos.filter(texto => recebido.includes(JSON.stringify(texto).slice(1, -1))), []);
  // O mestre continua lendo o Publicar como gravou: o id do registro e a nota.
  const doMestre = (await servidor.pedir('/api/campanhas/morana/publicar', { cookie: mestre })).json;
  assert.deepEqual(doMestre.npcs[0], daBase.npcs[0]);
  // A base que muda (o publicar.bat manda o arquivo novo) atualiza a página dos jogadores, quando algum item revelado
  // vem dela.
  const arquivoDoPublicar = path.join(servidor.dados, 'campanhas', 'morana', 'publicar.json');
  const antigo = () => fs.writeFileSync(arquivoDoPublicar, JSON.stringify({ ...JSON.parse(fs.readFileSync(arquivoDoPublicar, 'utf8')), atualizado: '2000-01-01T00:00:00.000Z' }));
  antigo();
  assert.equal((await servidor.pedir('/api/visao?campanha=morana', { cookie: jogador.cookie })).json.atualizado, new Date(fs.statSync(arquivoDaBase).mtimeMs).toISOString());
  assert.equal((await publicar({ ...daBase, npcs: daBase.npcs.slice(-1), lugares: daBase.lugares.map(item => ({ ...item, revelado: false })) })).status, 200);
  antigo();
  const soDigitado = (await servidor.pedir('/api/visao?campanha=morana', { cookie: jogador.cookie })).json;
  assert.equal(soDigitado.atualizado, '2000-01-01T00:00:00.000Z');
  assert.deepEqual(soDigitado.npcs, [{ id: 'p-digitado', nome: 'Tomas Vale', papel: 'Vizinho', texto: 'Digitado no Publicar.' }]);
});

// A base de agora: o arquivo que mudou (o publicar.bat mandou outro) vale na próxima leitura, sem publicar de novo. Os
// pontos do mapa do mestre são só do Protocolo Morana, e sem o arquivo da base o item dela não vai. As campanhas e os
// documentos ficam na pasta temporária do servidor isolado.
test('a Visão dos jogadores lê a base de agora, e os pontos do mapa são só do Protocolo Morana', async t => {
  const { dados } = criarServidorIsolado(t);
  const { createCampaigns } = require('../../api-campanhas');
  const docs = path.join(dados, 'documentos');
  const writeJsonAtomic = async (arquivo, valor) => { fs.mkdirSync(path.dirname(arquivo), { recursive: true }); fs.writeFileSync(arquivo, JSON.stringify(valor)); };
  const campaigns = createCampaigns({ dataDir: path.join(dados, 'direto'), writeJsonAtomic, docsDir: docs });
  const escreverBase = (campanha, publico, quando) => {
    const arquivo = path.join(docs, campanha, 'base-da-campanha.md');
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, ['## Lugares', '### Bar Azul', '- **Distrito:** Watson', '- **Mapa:** wakako-jig-jig', `- **Para os jogadores:** ${publico}`, ''].join('\n'));
    fs.utimesSync(arquivo, quando, quando);
  };
  const mapa = { window: {} };
  require('node:vm').runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../campaign-map.js'), 'utf8'), mapa);
  const ponto = mapa.window.campaignMapData.markers.find(marker => marker.id === 'wakako-jig-jig');
  for (const id of ['morana', 'outra']) await campaigns.writePublish(id, { resumo: '', npcs: [], noticias: [], lugares: [{ id: 'l1', base: 'bar-azul', x: 10, y: 20, revelado: true }] });
  assert.deepEqual(campaigns.readPublish('morana').publicado.lugares, []);
  assert.equal(campaigns.readPublish('morana').daBase, null);
  const antes = new Date('2026-01-01T00:00:00.000Z');
  const depois = new Date('2026-02-01T00:00:00.000Z');
  escreverBase('morana', 'O bar de antes.', antes);
  escreverBase('outra', 'O bar da outra.', antes);
  assert.deepEqual(campaigns.readPublish('morana').publicado.lugares, [{ id: 'l1', nome: 'Bar Azul', distrito: 'Watson', x: ponto.x, y: ponto.y, texto: 'O bar de antes.' }]);
  assert.equal(campaigns.readPublish('morana').daBase, antes.toISOString());
  // Na outra campanha, o ponto do mapa do Morana não vale: fica a posição do item.
  assert.deepEqual(campaigns.readPublish('outra').publicado.lugares, [{ id: 'l1', nome: 'Bar Azul', distrito: 'Watson', x: 10, y: 20, texto: 'O bar da outra.' }]);
  escreverBase('morana', 'O bar de depois.', depois);
  assert.equal(campaigns.readPublish('morana').publicado.lugares[0].texto, 'O bar de depois.');
  assert.equal(campaigns.readPublish('morana').daBase, depois.toISOString());
});

test('a fase 2 da auditoria: a saúde do servidor mostra a última cópia fora dele; o Baixar backup do mestre marca', async t => {
  const backups = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'fieldbook-api-isolada-backups-'));
  t.after(() => require('node:fs').rmSync(backups, { recursive: true, force: true }));
  require('node:fs').writeFileSync(require('node:path').join(backups, 'backup-2026-11-20.tar.gz'), 'backup');
  const servidor = criarServidorIsolado(t, { env: { BACKUPS: backups } });
  const mestre = await servidor.entrarComoMestre();
  const saude = async () => (await servidor.pedir('/api/estado', { cookie: mestre })).json.servidor;
  assert.equal((await saude()).copiaFora, null, 'nenhuma cópia ainda');
  const baixou = await servidor.pedir('/api/backup', { cookie: mestre });
  assert.equal(baixou.status, 200);
  await new Promise(r => setTimeout(r, 100));
  const marcada = (await saude()).copiaFora;
  assert.ok(marcada && Date.now() - Date.parse(marcada) < 60000, `marcada agora: ${marcada}`);
  // Só o mestre baixa (e marca).
  assert.equal((await servidor.pedir('/api/backup')).status, 403);
});

test('a fase 2 da auditoria: o mestre entra com uma sessão por aparelho; sair tira a deste, e sair de todos tira todas', async t => {
  const servidor = criarServidorIsolado(t);
  const tablet = await servidor.entrarComoMestre();
  const pc = await servidor.entrarComoMestre();
  assert.notEqual(tablet, pc, 'uma sessão por aparelho');
  const mestre = async cookie => (await servidor.pedir('/api/estado', { cookie })).json.mestre;
  assert.equal(await mestre(tablet), true);
  assert.equal(await mestre(pc), true);
  // O arquivo guarda o hash, não o identificador do cookie.
  const arquivo = require('node:fs').readFileSync(require('node:path').join(servidor.dados, 'sessoes-mestre.json'), 'utf8');
  assert.ok(!arquivo.includes(decodeURIComponent(tablet.slice(3))));
  // O cookie antigo, a assinatura fixa da senha, não vale mais.
  const assinatura = require('node:crypto').createHmac('sha256', servidor.senha).update('fieldbook-mestre-v1').digest('hex');
  assert.equal(await mestre(`gm=${assinatura}`), false);
  // Sair no tablet: o PC continua.
  assert.equal((await servidor.pedir('/api/mestre/sair', { method: 'POST', cookie: tablet, body: {} })).status, 200);
  assert.equal(await mestre(tablet), false);
  assert.equal(await mestre(pc), true);
  // Sair de todos: só com a sessão do mestre; tira todas.
  const outro = await servidor.entrarComoMestre();
  assert.equal((await servidor.pedir('/api/mestre/sair-de-todos', { method: 'POST', body: {} })).status, 403);
  const todos = await servidor.pedir('/api/mestre/sair-de-todos', { method: 'POST', cookie: pc, body: {} });
  assert.equal(todos.status, 200);
  assert.match(todos.headers['set-cookie'], /gm=;.*Max-Age=0/);
  assert.equal(await mestre(pc), false);
  assert.equal(await mestre(outro), false);
});

test('a fase 2 da auditoria: o jogador tem 30 escritas pesadas por hora (criar, apagar, retrato), e sem disco ninguém grava personagem', async t => {
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const conta = (await servidor.pedir('/api/contas', { method: 'POST', cookie: mestre, body: { nome: 'Laço' } })).json.conta;
  await servidor.pedir(`/api/contas/${conta.id}`, { method: 'PUT', cookie: mestre, body: { campanhas: ['morana'] } });
  const login = await servidor.pedir('/api/entrar', { method: 'POST', body: { codigo: conta.codigo } });
  const jogador = servidor.cookieDe(login);
  const estados = [];
  for (let i = 0; i < 16; i++) {
    const criado = await servidor.pedir('/api/personagens', { method: 'POST', cookie: jogador, body: { nome: `Laço ${i}` } });
    estados.push(criado.status);
    if (criado.status !== 201) break;
    estados.push((await servidor.pedir(`/api/personagens/${criado.json.personagem.id}`, { method: 'DELETE', cookie: jogador })).status);
  }
  assert.deepEqual(estados.slice(0, 30), Array.from({ length: 30 }, (_, i) => (i % 2 ? 200 : 201)), 'as 30 primeiras passam');
  assert.equal(estados[30], 429, 'a 31ª espera');
  // O mestre não tem esse limite.
  assert.equal((await servidor.pedir('/api/personagens', { method: 'POST', cookie: mestre, body: { nome: 'Do mestre', dono: conta.id } })).status, 201);
});

test('a fase 2 da auditoria: sem o espaço mínimo em disco, nenhuma escrita de personagem (507), nem do mestre', async t => {
  const servidor = criarServidorIsolado(t, { env: { DISCO_MIN_LIVRE_MB: String(1e12) } });
  const mestre = await servidor.entrarComoMestre();
  const resposta = await servidor.pedir('/api/personagens', { method: 'POST', cookie: mestre, body: { nome: 'Sem disco' } });
  assert.equal(resposta.status, 507);
  assert.match(resposta.json.erro, /sem espaço em disco/);
});

test('a fase 3 da auditoria: as páginas saem com a CSP só avisando (os scripts da própria página pelo hash), e o /api/csp guarda o aviso', async t => {
  const crypto = require('node:crypto');
  const fs = require('node:fs');
  const path = require('node:path');
  const servidor = criarServidorIsolado(t);
  const pagina = await servidor.pedir('/jogadores.html');
  assert.equal(pagina.status, 200);
  const csp = pagina.headers['content-security-policy-report-only'];
  assert.ok(csp, 'só avisando: o cabeçalho que não bloqueia');
  assert.equal(pagina.headers['content-security-policy'], undefined, 'ainda não bloqueia');
  // frame-ancestors 'self': só a própria wiki põe uma página dela numa moldura (os painéis do modo sessão, a fase 5 da
  // reestruturação de UX, 2026-12-04); outro site, não. Nenhuma outra origem entra.
  for (const parte of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'self'", "img-src 'self' data: blob:", 'report-uri /api/csp']) assert.ok(csp.includes(parte), parte);
  assert.doesNotMatch(csp, /frame-ancestors[^;]*(\*|https?:)/, 'nenhuma outra origem põe a wiki numa moldura');
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'jogadores.html'), 'utf8');
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(inline.length >= 1);
  // O hash do navegador: o HTML com as quebras de linha trocadas por \n (o arquivo é CRLF; o hash dos bytes crus não bate).
  assert.ok(html.includes('\r\n'), 'o jogadores.html é CRLF: é o caso que o teste confere');
  for (const [, codigo] of inline) assert.ok(csp.includes(`'sha256-${crypto.createHash('sha256').update(codigo.replace(/\r\n?/g, '\n'), 'utf8').digest('base64')}'`), 'o hash do script da página');
  // O aviso do navegador vira uma linha no csp-avisos.log, e a saúde do servidor conta.
  const aviso = await servidor.pedir('/api/csp', { method: 'POST', headers: { 'content-type': 'application/csp-report' }, body: JSON.stringify({ 'csp-report': { 'document-uri': 'https://wiki/jogadores.html', 'violated-directive': 'script-src', 'blocked-uri': 'inline', 'line-number': 12, 'script-sample': 'alert(1)' } }) });
  assert.equal(aviso.status, 204);
  await new Promise(r => setTimeout(r, 100));
  const linhas = fs.readFileSync(path.join(servidor.dados, 'csp-avisos.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual([linhas[0].pagina, linhas[0].diretiva, linhas[0].bloqueado, linhas[0].amostra], ['https://wiki/jogadores.html', 'script-src', 'inline', 'alert(1)']);
  const mestre = await servidor.entrarComoMestre();
  assert.equal((await servidor.pedir('/api/estado', { cookie: mestre })).json.servidor.csp, 1);
  // O lixo não grava nada.
  assert.equal((await servidor.pedir('/api/csp', { method: 'POST', body: 'não é JSON' })).status, 204);
  await new Promise(r => setTimeout(r, 100));
  const linhasDoLog = () => fs.readFileSync(path.join(servidor.dados, 'csp-avisos.log'), 'utf8').trim().split('\n').length;
  assert.equal(linhasDoLog(), 1);
  // Um aviso com mais de 16 KB também não (e não conta no limite).
  const aviso1 = amostra => JSON.stringify({ 'csp-report': { 'document-uri': 'https://wiki/index.html', 'violated-directive': 'script-src', 'blocked-uri': 'inline', 'script-sample': amostra } });
  assert.equal((await servidor.pedir('/api/csp', { method: 'POST', body: aviso1('x'.repeat(17000)) })).status, 204);
  await new Promise(r => setTimeout(r, 100));
  assert.equal(linhasDoLog(), 1, 'o aviso grande não grava');
  // E 60 por 10 minutos de cada IP: o válido e o lixo já contaram 2, então destes 60 só 58 gravam.
  for (let i = 0; i < 60; i += 1) assert.equal((await servidor.pedir('/api/csp', { method: 'POST', body: aviso1(`n${i}`) })).status, 204);
  await new Promise(r => setTimeout(r, 200));
  assert.equal(linhasDoLog(), 59, 'o limite por IP');
});

test('C110: a volta rápida do inventário entra por cima da ficha da mesa do mesmo Foundry e do mesmo ator; sem ela, atrasada ou de outro ator, não grava; só o mestre manda', async t => {
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const jogador = await criarJogador(servidor, mestre, 'Ana');
  const outro = await criarJogador(servidor, mestre, 'Bia');
  const criado = await servidor.pedir('/api/personagens', { method: 'POST', cookie: jogador.cookie, body: { nome: 'Ricky' } });
  assert.equal(criado.status, 201, criado.text);
  const id = criado.json.personagem.id;
  const rota = `/api/personagens/${id}/inventario/estado`;
  const grade = { lugar: 'coldre', x: 0, y: 0, girado: false, rev: 2 };
  const inventario = (quando, extra = {}) => ({ ator: 'ator14', geracao: 14, quando, itens: [{ id: 'pistola', nome: 'Heavy Pistol', tipo: 'weapon', uso: 'carried', grade, tamanho: { l: 2, a: 1, pilha: 1 }, ocupa: ['coldre'] }], lugares: [{ id: 'coldre', nome: 'Coldre', tipo: 'encaixe', uso: 'carregando' }], emCombate: true, ...extra });
  const mesa = async () => (await servidor.pedir(`/api/personagens/${id}`, { cookie: jogador.cookie })).json.personagem.mesa;
  const mandar = (body, cookie = mestre) => servidor.pedir(rota, { method: 'PUT', cookie, body });
  // Sem a ficha da mesa, não grava: a inteira vem logo depois.
  let r = await mandar(inventario('2026-11-28T10:00:01.000Z'));
  assert.deepEqual([r.status, r.json.guardado], [200, false]);
  assert.equal(await mesa(), undefined);
  // O mestre manda; desde o C114, o dono também (quando aplica sem o mestre); outro jogador, não.
  assert.equal((await mandar(inventario('2026-11-28T10:00:01.000Z'), outro.cookie)).status, 403);
  // A ficha inteira do Foundry 14, e o inventário por cima dela: o resto da ficha fica.
  const ficha = { ator: 'ator14', geracao: 14, quando: '2026-11-28T10:00:00.000Z', hp: { atual: 30, max: 40 }, itens: [{ id: 'pistola', nome: 'Heavy Pistol', tipo: 'weapon', uso: 'carried' }] };
  assert.equal((await servidor.pedir(`/api/personagens/${id}/mesa`, { method: 'PUT', cookie: mestre, body: ficha })).status, 200);
  r = await mandar(inventario('2026-11-28T10:00:01.000Z'));
  assert.deepEqual([r.status, r.json.guardado], [200, true]);
  let agora = await mesa();
  assert.deepEqual(agora.itens[0].grade, grade);
  assert.deepEqual(agora.itens[0].ocupa, ['coldre']);
  assert.deepEqual([agora.lugares.map(lugar => lugar.id), agora.emCombate, agora.hp.atual, agora.quando, agora.inventarioQuando], [['coldre'], true, 30, ficha.quando, '2026-11-28T10:00:01.000Z']);
  assert.equal(agora.recebido, r.json.recebido);
  // Atrasado (mais velho que o guardado), de outro ator ou de outro Foundry: não grava.
  for (const corpo of [inventario('2026-11-28T10:00:00.500Z', { emCombate: false }), inventario('2026-11-28T10:00:02.000Z', { ator: 'outro', emCombate: false }), inventario('2026-11-28T10:00:02.000Z', { geracao: 12, emCombate: false })]) {
    r = await mandar(corpo);
    assert.deepEqual([r.status, r.json.guardado], [200, false]);
  }
  assert.equal((await mesa()).emCombate, true);
  // O seguinte, mais novo, grava; a ficha inteira depois troca tudo, como sempre.
  assert.equal((await mandar(inventario('2026-11-28T10:00:03.000Z', { emCombate: false }))).json.guardado, true);
  assert.equal((await mesa()).emCombate, false);
  // O dono manda o inventário (o C114), mas o combate é o da mesa: ele não tira a trava (nem a põe).
  r = await mandar(inventario('2026-11-28T10:00:04.000Z', { emCombate: true }), jogador.cookie);
  assert.deepEqual([r.status, r.json.guardado, (await mesa()).emCombate], [200, true, false]);
  assert.equal((await mandar(inventario('2026-11-28T10:00:05.000Z', { emCombate: false }))).json.guardado, true);
  assert.equal((await mandar(inventario('2026-11-28T10:00:06.000Z', { emCombate: true }))).json.guardado, true);
  assert.equal((await mandar(inventario('2026-11-28T10:00:07.000Z', { emCombate: false }), jogador.cookie)).json.guardado, true);
  assert.equal((await mesa()).emCombate, true);
  // Só o PUT, e só o "estado".
  assert.equal((await servidor.pedir(rota, { cookie: mestre })).status, 405);
  assert.equal((await servidor.pedir(`/api/personagens/${id}/inventario/outra`, { method: 'PUT', cookie: mestre, body: {} })).status, 404);
  // O aviso na hora (o SSE) é do dono e do mestre: outro jogador não ouve, e o visitante nem fica sabendo.
  assert.equal((await servidor.pedir(`/api/personagens/${id}/eventos`, { cookie: outro.cookie })).status, 403);
  assert.equal((await servidor.pedir(`/api/personagens/${id}/eventos`, { method: 'POST', cookie: jogador.cookie, body: {} })).status, 405);
  assert.notEqual((await servidor.pedir(`/api/personagens/${id}/eventos`)).status, 200);
});

test('C111: a fila do inventário da wiki: o dono e o mestre pedem (conferido com a regra do sistema contra o estado projetado), o Foundry do mestre lê as pendentes da campanha e responde; o teto de 200 e as decididas que saem depois de 24 h', async t => {
  const { pathToFileURL } = require('node:url');
  const regras = await import(pathToFileURL(path.join(__dirname, '..', '..', 'foundry-sistema', 'scripts', 'compartilhado', 'regras-grade.mjs')).href);
  const catalogo = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'foundry-sistema', 'dados', 'catalogo.json'), 'utf8')).itens;
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const jogador = await criarJogador(servidor, mestre, 'Ana');
  const outro = await criarJogador(servidor, mestre, 'Bia');
  const criado = await servidor.pedir('/api/personagens', { method: 'POST', cookie: jogador.cookie, body: { nome: 'Ricky' } });
  const id = criado.json.personagem.id;
  const url = `/api/personagens/${id}`;
  const ops = `${url}/inventario/ops`;
  const pedir = (body, cookie = jogador.cookie) => servidor.pedir(ops, { method: 'POST', cookie, body });
  // Antes de a ficha da mesa do Foundry 14 chegar, não há grade para mexer.
  let r = await pedir({ tipo: 'mover', item: 'agent', para: { lugar: 'bolsos', x: 2, y: 0 } });
  assert.equal(r.status, 409);
  assert.match(r.json.erro, /ainda não está na mesa do Foundry 14/);
  // A ficha da mesa do Foundry 12 (sem os lugares nem a regra dos itens) também não.
  assert.equal((await servidor.pedir(`${url}/mesa`, { method: 'PUT', cookie: mestre, body: { ator: 'ator12', hp: { atual: 10, max: 40 }, itens: [{ id: 'agent', nome: 'Agent', tipo: 'gear' }] } })).status, 200);
  r = await pedir({ tipo: 'mover', item: 'agent', para: { lugar: 'bolsos', x: 2, y: 0 } });
  assert.deepEqual([r.status, /ainda não está na mesa do Foundry 14/.test(r.json.erro)], [409, true]);
  // O vínculo do Foundry 14 e a ficha da mesa com a regra de cada item (o C111).
  assert.equal((await servidor.pedir(`${url}/foundry`, { method: 'PUT', cookie: mestre, body: { ator: 'ator14', nomeAtor: 'Ricky', geracao: 14 } })).status, 200);
  const linha = (idDoItem, cat, grade, qtd = 1) => {
    const item = { catalogo: cat, ...catalogo[cat] };
    return { id: idDoItem, nome: item.name, qtd, grade: { ...grade, rev: 3 }, tamanho: regras.tamanhoDoItem(item), regra: regras.regraDoItem(item) };
  };
  const lugares = regras.lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, mochila: 'P' });
  const ficha = { ator: 'ator14', geracao: 14, quando: new Date().toISOString(), stats: { BODY: 6 }, lugares, itens: [
    linha('agent', 'core_gear:agent', { lugar: 'bolsos', x: 0, y: 0 }), linha('pc', 'core_gear:computer', { lugar: 'mochila', x: 0, y: 0 }),
    linha('balas', 'core_ammo:heavy-pistol-basic', { lugar: 'cinto', x: 0, y: 0 }, 20), linha('balas2', 'core_ammo:heavy-pistol-basic', { lugar: 'cinto', x: 2, y: 0 }, 3),
    { id: 'velho', nome: 'Sem regra', qtd: 1 }
  ] };
  assert.equal((await servidor.pedir(`${url}/mesa`, { method: 'PUT', cookie: mestre, body: ficha })).status, 200);
  // Outro jogador da campanha não mexe; o visitante nem fica sabendo.
  assert.equal((await pedir({ tipo: 'mover', item: 'agent', para: { lugar: 'bolsos', x: 2, y: 0 } }, outro.cookie)).status, 403);
  assert.equal((await servidor.pedir(ops, { cookie: outro.cookie })).status, 403);
  assert.notEqual((await servidor.pedir(ops)).status, 200);
  // O dono pede: na fila, com o seq, o autor e o rev que a wiki via.
  r = await pedir({ tipo: 'mover', item: 'agent', para: { lugar: 'esconderijo', x: 0, y: 0, girado: false }, extra: 'fora' });
  assert.equal(r.status, 201, r.text);
  const primeira = r.json.op;
  assert.deepEqual({ ...primeira, id: '', quando: '' }, { id: '', quando: '', seq: 1, autor: 'Ana', tipo: 'mover', item: 'agent', para: { lugar: 'esconderijo', x: 0, y: 0, girado: false }, estado: 'pendente', base: 3 });
  // Contra o estado projetado: o mesmo quadrado já está pedido; fora da regra, o motivo; o que a wiki não faz, também.
  r = await pedir({ tipo: 'mover', item: 'pc', para: { lugar: 'esconderijo', x: 0, y: 0 } });
  assert.deepEqual([r.status, r.json.erro], [409, 'Esconderijo: Agent já está ali.']);
  r = await pedir({ tipo: 'mover', item: 'velho', para: { lugar: 'bolsos', x: 0, y: 0 } });
  assert.deepEqual([r.status, r.json.erro], [409, 'Esse item não está mais na ficha da mesa.']);
  r = await pedir({ tipo: 'apagar', item: 'agent' });
  assert.deepEqual([r.status, r.json.erro], [409, 'A wiki só move, divide e junta: o resto é na mesa.']);
  // O mestre também pede; dividir e juntar entram.
  r = await pedir({ tipo: 'dividir', item: 'balas', qtd: 5, para: { lugar: 'cinto', x: 1, y: 0 } }, mestre);
  assert.deepEqual([r.status, r.json.op.seq, r.json.op.autor, r.json.op.qtd], [201, 2, 'mestre', 5]);
  const divisao = r.json.op;
  // A pilha nova ainda só existe na wiki: nada com ela até a mesa a criar.
  for (const corpo of [{ tipo: 'juntar', item: divisao.id, alvo: 'balas' }, { tipo: 'juntar', item: 'balas', alvo: divisao.id }, { tipo: 'mover', item: divisao.id, para: { lugar: 'bolsos', x: 3, y: 1 } }]) {
    r = await pedir(corpo);
    assert.deepEqual([r.status, r.json.erro], [409, 'Espere a mesa criar a pilha nova.']);
  }
  // Juntar duas pilhas de verdade.
  r = await pedir({ tipo: 'juntar', item: 'balas2', alvo: 'balas' });
  assert.equal(r.status, 201, r.text);
  // O dono lê a fila e o estado projetado.
  r = await servidor.pedir(ops, { cookie: jogador.cookie });
  const projetado = Object.fromEntries(r.json.projetado.map(item => [item.id, [item.grade && item.grade.lugar, item.qtd]]));
  assert.deepEqual([r.json.seq, r.json.ops.map(op => op.estado), projetado.agent, projetado.balas, projetado[divisao.id], projetado.balas2, projetado.velho], [3, ['pendente', 'pendente', 'pendente'], ['esconderijo', 1], ['cinto', 18], ['cinto', 5], undefined, undefined]);
  // O Foundry do mestre: as pendentes da campanha (com o vínculo); o jogador não lê; a campanha que não existe, 404.
  r = await servidor.pedir('/api/inventario/pendentes', { cookie: mestre });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.personagens.map(item => [item.id, item.foundry14.ator, item.ops.map(op => op.seq)]), [[id, 'ator14', [1, 2, 3]]]);
  const campanha = criado.json.personagem.campanha;
  assert.equal((await servidor.pedir(`/api/inventario/pendentes?campanha=${campanha}`, { cookie: mestre })).json.personagens.length, 1);
  assert.equal((await servidor.pedir('/api/inventario/pendentes?campanha=nao-existe', { cookie: mestre })).status, 404);
  const outraMesa = await servidor.pedir('/api/campanhas', { method: 'POST', cookie: mestre, body: { nome: 'Outra mesa' } });
  assert.deepEqual((await servidor.pedir(`/api/inventario/pendentes?campanha=${outraMesa.json.campanha.id}`, { cookie: mestre })).json.personagens, []);
  // O jogador (o C114: sem o mestre, o dono aplica) lê só as pendentes dos personagens dele; o visitante, nada.
  assert.deepEqual((await servidor.pedir('/api/inventario/pendentes', { cookie: jogador.cookie })).json.personagens.map(item => item.id), [id]);
  assert.deepEqual((await servidor.pedir('/api/inventario/pendentes?campanha=nao-existe', { cookie: outro.cookie })).json.personagens, []);
  assert.equal((await servidor.pedir('/api/inventario/pendentes')).status, 403);
  assert.equal((await servidor.pedir('/api/inventario/eventos')).status, 403);
  // A resposta do Foundry: só o mestre, só do ator ligado; a mesma resposta de novo não muda nada; outra, não.
  const responder = (op, estado, body = { ator: 'ator14' }, cookie = mestre) => servidor.pedir(`${ops}/${op}/${estado}`, { method: 'POST', cookie, body });
  assert.equal((await responder(primeira.id, 'aplicada', { ator: 'ator14' }, outro.cookie)).status, 403);
  assert.equal((await responder(primeira.id, 'aplicada', { ator: 'velho' })).status, 409);
  assert.equal((await responder(primeira.id, 'perdida')).status, 404);
  assert.equal((await responder('nao-existe', 'aplicada')).status, 404);
  assert.equal((await servidor.pedir(`${ops}/${primeira.id}/aplicada`, { cookie: mestre })).status, 405);
  r = await responder(primeira.id, 'aplicada');
  assert.deepEqual([r.status, r.json.op.estado, typeof r.json.op.decidido], [200, 'aplicada', 'string']);
  assert.equal((await responder(primeira.id, 'aplicada')).status, 200);
  assert.equal((await responder(primeira.id, 'recusada', { ator: 'ator14', motivo: 'x' })).status, 409);
  r = await responder(divisao.id, 'recusada', { ator: 'ator14', motivo: 'Cinto: Heavy Pistol (Basic) já está ali.' });
  assert.deepEqual([r.json.op.estado, r.json.op.motivo], ['recusada', 'Cinto: Heavy Pistol (Basic) já está ali.']);
  assert.deepEqual((await servidor.pedir('/api/inventario/pendentes', { cookie: mestre })).json.personagens[0].ops.map(op => op.seq), [3]);
  // O teto: 200 esperando a mesa, e a seguinte recusa. As decididas há mais de 24 h saem da fila.
  const arquivo = path.join(servidor.dados, 'personagens', 'inventario', `${id}.json`);
  const guardado = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  const velha = { ...primeira, id: 'velha', seq: 0, estado: 'aplicada', decidido: new Date(Date.now() - 25 * 3600 * 1000).toISOString() };
  const espera = Array.from({ length: 199 }, (_, i) => ({ ...guardado.ops[2], id: `e${i}`, seq: 4 + i }));
  fs.writeFileSync(arquivo, JSON.stringify({ seq: 202, ops: [velha, ...guardado.ops, ...espera] }));
  r = await servidor.pedir(ops, { cookie: jogador.cookie });
  assert.deepEqual([r.json.ops.length, r.json.ops.some(op => op.id === 'velha')], [202, false]);
  r = await pedir({ tipo: 'mover', item: 'pc', para: { lugar: 'esconderijo', x: 4, y: 0 } });
  assert.deepEqual([r.status, r.json.erro], [429, 'Já há 200 mudanças esperando a mesa: espere o Foundry aplicar.']);
});

test('C113 (parte 2): a grade antes da importação: o dono e o mestre a veem e mexem (só mover, conferido com a regra do sistema); o lugar fica salvo no personagem, o criador que salva não o apaga, e depois da importação ela sai', async t => {
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const jogador = await criarJogador(servidor, mestre, 'Ana');
  const outro = await criarJogador(servidor, mestre, 'Bia');
  const resultado = {
    stats: { BODY: 6 }, moradia: { moradia: 'Quitinete', aluguel: 1500 },
    itens: [
      { uid: 'rifle', id: 'core_weapons:assault-rifle', qtd: 1, uso: 'equipado' },
      { uid: 'agent', id: 'core_gear:agent', qtd: 1, uso: 'carregando' },
      { uid: 'pc', id: 'core_gear:computer', qtd: 1, uso: 'guardado' }
    ],
    veiculos: [{ uid: 'carro', nome: 'Compact Groundcar', foundry: { nome: 'Compact Groundcar' } }]
  };
  // O lugar salvo é do servidor: quem cria não o escolhe por fora da regra.
  const criado = await servidor.pedir('/api/personagens', { method: 'POST', cookie: jogador.cookie, body: { nome: 'Ricky', resultado, inventarioCriacao: { agent: { lugar: 'bolsos', x: 3, y: 1 } } } });
  assert.equal(criado.status, 201, criado.text);
  const id = criado.json.personagem.id;
  const url = `/api/personagens/${id}`;
  assert.equal((await servidor.pedir(url, { cookie: jogador.cookie })).json.personagem.inventarioCriacao, undefined);
  const ops = `${url}/inventario/ops`;
  const pedir = (body, cookie = jogador.cookie) => servidor.pedir(ops, { method: 'POST', cookie, body });
  // A grade da criação: os itens arrumados, os lugares (o porta-malas pelo uid do carro).
  let r = await servidor.pedir(ops, { cookie: jogador.cookie });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.criacao, true);
  assert.ok(r.json.lugares.some(lugar => lugar.id === 'veiculo:carro'));
  const lugarDe = (resposta, item) => { const achado = resposta.json.projetado.find(outro => outro.id === item); return achado && [achado.grade.lugar, achado.grade.x, achado.grade.y]; };
  assert.deepEqual([lugarDe(r, 'rifle')[0], lugarDe(r, 'pc')[0]], ['corpo:maoPrincipal', 'esconderijo']);
  const pc = lugarDe(r, 'pc');
  // Mover: fica salvo; a grade de novo já o mostra lá, e o rifle no porta-malas.
  r = await pedir({ tipo: 'mover', item: 'agent', para: { lugar: 'esconderijo', x: 5, y: 3, girado: false } });
  assert.deepEqual([r.status, r.json.grade], [200, { lugar: 'esconderijo', x: 5, y: 3, girado: false }]);
  assert.equal((await pedir({ tipo: 'mover', item: 'rifle', para: { lugar: 'veiculo:carro', x: 0, y: 0, girado: false } }, mestre)).status, 200);
  r = await servidor.pedir(ops, { cookie: jogador.cookie });
  assert.deepEqual([lugarDe(r, 'agent'), lugarDe(r, 'rifle')], [['esconderijo', 5, 3], ['veiculo:carro', 0, 0]]);
  // Fora da regra, o motivo; dividir e juntar, só na mesa; o mesmo lugar, nada a fazer; outro jogador não mexe.
  r = await pedir({ tipo: 'mover', item: 'agent', para: { lugar: pc[0], x: pc[1], y: pc[2], girado: false } });
  assert.deepEqual([r.status, r.json.erro], [409, 'Esconderijo: Computer já está ali.']);
  r = await pedir({ tipo: 'dividir', item: 'agent', qtd: 1, para: { lugar: 'bolsos', x: 0, y: 0 } });
  assert.deepEqual([r.status, r.json.erro], [409, 'Antes da importação, a grade só muda de lugar: dividir e juntar são na mesa.']);
  r = await pedir({ tipo: 'mover', item: 'agent', para: { lugar: 'esconderijo', x: 5, y: 3, girado: false } });
  assert.deepEqual([r.status, r.json.erro], [409, 'Agent já está aí.']);
  assert.equal((await pedir({ tipo: 'mover', item: 'agent', para: { lugar: 'bolsos', x: 0, y: 0 } }, outro.cookie)).status, 403);
  // O criador salva o personagem inteiro (outra montagem, o mesmo resultado): o lugar continua.
  const doc = (await servidor.pedir(url, { cookie: jogador.cookie })).json.personagem;
  assert.equal(doc.inventarioCriacao.agent.lugar, 'esconderijo');
  const salvo = await servidor.pedir(url, { method: 'PUT', cookie: jogador.cookie, body: { ...doc, notas: 'mudou', inventarioCriacao: { agent: { lugar: 'bolsos', x: 0, y: 0 } } } });
  assert.equal(salvo.status, 200, salvo.text);
  r = await servidor.pedir(ops, { cookie: jogador.cookie });
  assert.deepEqual(lugarDe(r, 'agent'), ['esconderijo', 5, 3]);
  // Importado no Foundry 14: a grade da criação sai (a da mesa vem com a ficha da mesa), e mexer é pela fila.
  assert.equal((await servidor.pedir(`${url}/foundry`, { method: 'PUT', cookie: mestre, body: { ator: 'ator14', nomeAtor: 'Ricky', geracao: 14 } })).status, 200);
  r = await servidor.pedir(ops, { cookie: jogador.cookie });
  assert.deepEqual([r.json.criacao, r.json.projetado], [undefined, null]);
  r = await pedir({ tipo: 'mover', item: 'agent', para: { lugar: 'bolsos', x: 0, y: 0 } });
  assert.equal(r.status, 409);
  assert.match(r.json.erro, /ainda não está na mesa do Foundry 14/);
});

test('C161: a mochila na grade da criação: tirada das costas, o que está nela vai junto e fica salvo; de volta às costas, volta com ela; com coisas, não se dobra', async t => {
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const jogador = await criarJogador(servidor, mestre, 'Ana');
  const resultado = { stats: { BODY: 6 }, moradia: { moradia: 'Quitinete', aluguel: 1500 }, itens: [
    { uid: 'mochila', id: 'casa:carryall-media', qtd: 1, uso: 'equipado' }, { uid: 'agent', id: 'core_gear:agent', qtd: 1, uso: 'carregando' }, { uid: 'pc', id: 'core_gear:computer', qtd: 1, uso: 'guardado' }] };
  const criado = await servidor.pedir('/api/personagens', { method: 'POST', cookie: jogador.cookie, body: { nome: 'Ricky', resultado } });
  const ops = `/api/personagens/${criado.json.personagem.id}/inventario/ops`;
  const mover = (item, lugar, x = 0, y = 0) => servidor.pedir(ops, { method: 'POST', cookie: jogador.cookie, body: { tipo: 'mover', item, para: { lugar, x, y, girado: false } } });
  const onde = async () => {
    const { projetado, lugares } = (await servidor.pedir(ops, { cookie: jogador.cookie })).json;
    return [...['mochila', 'agent', 'pc'].map(id => { const { grade } = projetado.find(item => item.id === id); return [grade.lugar, grade.x, grade.y].join(':'); }), lugares.filter(lugar => lugar.id.startsWith('mochila')).map(lugar => lugar.id).join()];
  };
  assert.equal((await onde())[0], 'corpo:mochila:0:0');
  assert.equal((await mover('agent', 'mochila', 4, 4)).status, 200);
  assert.equal((await mover('mochila', 'esconderijo', 4, 0)).status, 200);
  assert.deepEqual((await onde()).filter((_, i) => i !== 2), ['esconderijo:4:0', 'mochila:mochila:4:4', 'mochila:mochila']);
  // Dentro dela, em casa; e ela cheia não vai no bolso.
  assert.equal((await mover('pc', 'mochila:mochila', 0, 0)).status, 200);
  const dobrar = await mover('mochila', 'bolsos');
  assert.deepEqual([dobrar.status, /tem coisas dentro/.test(dobrar.json.erro)], [409, true]);
  assert.equal((await mover('mochila', 'corpo:mochila')).status, 200);
  assert.deepEqual(await onde(), ['corpo:mochila:0:0', 'mochila:4:4', 'mochila:0:0', 'mochila']);
});

test('C114: as travas no servidor: em combate (o que a mesa mandou), a wiki só move dentro do mesmo uso; com a mesa aberta (o Foundry com um mundo aberto), nada entra nem sai do esconderijo e do porta-malas', async t => {
  const { pathToFileURL } = require('node:url');
  const regras = await import(pathToFileURL(path.join(__dirname, '..', '..', 'foundry-sistema', 'scripts', 'compartilhado', 'regras-grade.mjs')).href);
  const catalogo = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'foundry-sistema', 'dados', 'catalogo.json'), 'utf8')).itens;
  // O Foundry com o mundo aberto (o /api/status), de nenhuma campanha: na dúvida, a trava vale.
  const servidor = criarServidorIsolado(t, { env: { FOUNDRY_STATUS: 'http://mesa.teste/api/status' }, fetch: async () => ({ json: async () => ({ active: true, world: 'mundo-teste', users: 2, version: '14' }) }) });
  const mestre = await servidor.entrarComoMestre();
  const jogador = await criarJogador(servidor, mestre, 'Ana');
  const criado = await servidor.pedir('/api/personagens', { method: 'POST', cookie: jogador.cookie, body: { nome: 'Ricky' } });
  const id = criado.json.personagem.id;
  const url = `/api/personagens/${id}`;
  assert.equal((await servidor.pedir(`${url}/foundry`, { method: 'PUT', cookie: mestre, body: { ator: 'ator14', nomeAtor: 'Ricky', geracao: 14 } })).status, 200);
  const linha = (idDoItem, cat, grade, qtd = 1, sistema = {}) => {
    const item = { catalogo: cat, ...catalogo[cat], system: { ...catalogo[cat].system, ...sistema } };
    return { id: idDoItem, nome: item.name, qtd, grade: { ...grade, girado: false, rev: 1 }, tamanho: regras.tamanhoDoItem(item), regra: regras.regraDoItem(item) };
  };
  const lugares = regras.lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, veiculos: [{ id: 'carro', nome: 'Carro' }] });
  const ficha = emCombate => ({ ator: 'ator14', geracao: 14, quando: new Date().toISOString(), stats: { BODY: 6 }, lugares, emCombate, itens: [
    linha('pistola', 'core_weapons:heavy-pistol', { lugar: 'coldre', x: 0, y: 0 }), linha('agent', 'core_gear:agent', { lugar: 'bolsos', x: 0, y: 0 }, 1, { uso: 'carregando' }),
    linha('guardadas', 'core_ammo:heavy-pistol-basic', { lugar: 'esconderijo', x: 0, y: 0 }, 10),
    linha('faca', 'core_weapons:light-melee', { lugar: 'mochila', x: 0, y: 0 }),
    linha('vazia', 'core_ammo:heavy-pistol-basic', { lugar: 'bolsos', x: 1, y: 0 }, 0)
  ] });
  const pedir = body => servidor.pedir(`${url}/inventario/ops`, { method: 'POST', cookie: jogador.cookie, body });
  // Em combate (e com a mesa aberta): sacar da mochila não; do coldre, sim (o C135: o coldre é "fácil acesso"); mudar de
  // bolso, sim; dentro do esconderijo, sim.
  assert.equal((await servidor.pedir(`${url}/mesa`, { method: 'PUT', cookie: mestre, body: ficha(true) })).status, 200);
  // A lista diz se a mesa está aberta (o C136), para a sombra da página conferir com as travas.
  const lista = (await servidor.pedir(`${url}/inventario/ops`, { cookie: jogador.cookie })).json;
  assert.equal(lista.mesaAberta, true);
  // A caixa vazia continua com 0, e juntá-la é recusado com o motivo (o C136; antes, contava 1).
  assert.equal(lista.projetado.find(item => item.id === 'vazia')?.qtd, 0);
  const vazia = await pedir({ tipo: 'juntar', item: 'vazia', alvo: 'guardadas' });
  assert.deepEqual([vazia.status, vazia.json.erro], [409, regras.MOTIVO_DA_VAZIA('Heavy Pistol (Basic)')]);
  let r = await pedir({ tipo: 'mover', item: 'faca', para: { lugar: 'corpo:maoPrincipal', x: 0, y: 0 } });
  assert.deepEqual([r.status, r.json.erro], [409, regras.MOTIVO_DO_COMBATE]);
  assert.equal((await pedir({ tipo: 'mover', item: 'pistola', para: { lugar: 'corpo:maoSecundaria', x: 0, y: 0 } })).status, 201);
  const doDono = await pedir({ tipo: 'mover', item: 'agent', para: { lugar: 'bolsos', x: 2, y: 0 } });
  assert.equal(doDono.status, 201);
  // Sem o mestre, quem aplica é o dono (o C114): ele mesmo responde.
  r = await servidor.pedir(`${url}/inventario/ops/${doDono.json.op.id}/aplicada`, { method: 'POST', cookie: jogador.cookie, body: { ator: 'ator14' } });
  assert.deepEqual([r.status, r.json.op.estado], [200, 'aplicada']);
  assert.equal((await pedir({ tipo: 'mover', item: 'guardadas', para: { lugar: 'esconderijo', x: 3, y: 2 } })).status, 201);
  // Fora de combate, com a mesa aberta: sacar, sim; o esconderijo e o porta-malas, não.
  assert.equal((await servidor.pedir(`${url}/mesa`, { method: 'PUT', cookie: mestre, body: ficha(false) })).status, 200);
  assert.equal((await pedir({ tipo: 'mover', item: 'pistola', para: { lugar: 'corpo:maoPrincipal', x: 0, y: 0 } })).status, 201);
  for (const para of [{ lugar: 'esconderijo', x: 5, y: 0 }, { lugar: 'veiculo:carro', x: 0, y: 0 }]) {
    r = await pedir({ tipo: 'mover', item: 'agent', para });
    assert.deepEqual([r.status, r.json.erro], [409, regras.MOTIVO_DA_SESSAO]);
  }
  r = await pedir({ tipo: 'mover', item: 'guardadas', para: { lugar: 'bolsos', x: 3, y: 1 } });
  assert.deepEqual([r.status, r.json.erro], [409, regras.MOTIVO_DA_SESSAO]);
});

test('C138: o Desfazer da wiki: o dono (ou o mestre) cancela o último pedido que espera a mesa; o do meio, o aplicado e o de outro jogador, não; o cancelado sai do estado projetado e a mesa não o aplica mais', async t => {
  const { pathToFileURL } = require('node:url');
  const regras = await import(pathToFileURL(path.join(__dirname, '..', '..', 'foundry-sistema', 'scripts', 'compartilhado', 'regras-grade.mjs')).href);
  const catalogo = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'foundry-sistema', 'dados', 'catalogo.json'), 'utf8')).itens;
  // O Foundry com o mundo aberto (o /api/status), de nenhuma campanha: na dúvida, a trava vale.
  const servidor = criarServidorIsolado(t, { env: { FOUNDRY_STATUS: 'http://mesa.teste/api/status' }, fetch: async () => ({ json: async () => ({ active: true, world: 'mundo-teste', users: 2, version: '14' }) }) });
  const mestre = await servidor.entrarComoMestre();
  const jogador = await criarJogador(servidor, mestre, 'Ana');
  const criado = await servidor.pedir('/api/personagens', { method: 'POST', cookie: jogador.cookie, body: { nome: 'Ricky' } });
  const id = criado.json.personagem.id;
  const url = `/api/personagens/${id}`;
  assert.equal((await servidor.pedir(`${url}/foundry`, { method: 'PUT', cookie: mestre, body: { ator: 'ator14', nomeAtor: 'Ricky', geracao: 14 } })).status, 200);
  const linha = (idDoItem, cat, grade, qtd = 1, sistema = {}) => {
    const item = { catalogo: cat, ...catalogo[cat], system: { ...catalogo[cat].system, ...sistema } };
    return { id: idDoItem, nome: item.name, qtd, grade: { ...grade, girado: false, rev: 1 }, tamanho: regras.tamanhoDoItem(item), regra: regras.regraDoItem(item) };
  };
  const lugares = regras.lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, veiculos: [{ id: 'carro', nome: 'Carro' }] });
  const ficha = emCombate => ({ ator: 'ator14', geracao: 14, quando: new Date().toISOString(), stats: { BODY: 6 }, lugares, emCombate, itens: [
    linha('pistola', 'core_weapons:heavy-pistol', { lugar: 'coldre', x: 0, y: 0 }), linha('agent', 'core_gear:agent', { lugar: 'bolsos', x: 0, y: 0 }, 1, { uso: 'carregando' }),
    linha('guardadas', 'core_ammo:heavy-pistol-basic', { lugar: 'esconderijo', x: 0, y: 0 }, 10),
    linha('faca', 'core_weapons:light-melee', { lugar: 'mochila', x: 0, y: 0 }),
    linha('vazia', 'core_ammo:heavy-pistol-basic', { lugar: 'bolsos', x: 1, y: 0 }, 0)
  ] });
  const pedir = body => servidor.pedir(`${url}/inventario/ops`, { method: 'POST', cookie: jogador.cookie, body });
  assert.equal((await servidor.pedir(`${url}/mesa`, { method: 'PUT', cookie: mestre, body: ficha(false) })).status, 200);
  const aplicado = await pedir({ tipo: 'mover', item: 'agent', para: { lugar: 'bolsos', x: 2, y: 0 } });
  assert.equal((await servidor.pedir(`${url}/inventario/ops/${aplicado.json.op.id}/aplicada`, { method: 'POST', cookie: mestre, body: { ator: 'ator14' } })).status, 200);
  const primeiro = await pedir({ tipo: 'mover', item: 'pistola', para: { lugar: 'corpo:maoSecundaria', x: 0, y: 0 } });
  const segundo = await pedir({ tipo: 'mover', item: 'faca', para: { lugar: 'bolsos', x: 3, y: 0 } });
  const terceiro = await pedir({ tipo: 'mover', item: 'pistola', para: { lugar: 'corpo:maoPrincipal', x: 0, y: 0 } });
  assert.deepEqual([primeiro.status, segundo.status, terceiro.status], [201, 201, 201], segundo.json.erro);
  const cancelar = (op, cookie = jogador.cookie) => servidor.pedir(`${url}/inventario/ops/${op.json.op.id}/cancelada`, { method: 'POST', cookie, body: {} });
  let r = await cancelar(primeiro);
  assert.deepEqual([r.status, r.json.erro], [409, 'Só o último pedido pode ser desfeito.']);
  r = await cancelar(aplicado);
  assert.deepEqual([r.status, r.json.erro], [409, 'A mesa já aplicou este pedido.']);
  const outro = await criarJogador(servidor, mestre, 'Bia');
  assert.equal((await cancelar(terceiro, outro.cookie)).status, 403);
  r = await cancelar(terceiro);
  assert.deepEqual([r.status, r.json.op.estado], [200, 'cancelada']);
  // O projetado volta ao que os outros pendentes pedem: a pistola na mão secundária (o primeiro), a faca nos bolsos.
  let lista = (await servidor.pedir(`${url}/inventario/ops`, { cookie: jogador.cookie })).json;
  const lugarDe = id => lista.projetado.find(item => item.id === id)?.grade?.lugar;
  assert.deepEqual([lugarDe('pistola'), lugarDe('faca')], ['corpo:maoSecundaria', 'bolsos']);
  assert.deepEqual(lista.ops.filter(op => op.estado === 'pendente').map(op => op.id), [primeiro.json.op.id, segundo.json.op.id]);
  r = await cancelar(terceiro);
  assert.deepEqual([r.status, r.json.erro], [409, 'Esta operação já foi cancelada.']);
  // A mesa não aplica o cancelado (a resposta dela chega tarde): fica cancelado.
  r = await servidor.pedir(`${url}/inventario/ops/${terceiro.json.op.id}/aplicada`, { method: 'POST', cookie: mestre, body: { ator: 'ator14' } });
  assert.equal(r.status, 409);
  // O mestre também desfaz: agora o segundo é o último.
  r = await cancelar(segundo, mestre);
  assert.deepEqual([r.status, r.json.op.estado], [200, 'cancelada']);
  lista = (await servidor.pedir(`${url}/inventario/ops`, { cookie: jogador.cookie })).json;
  assert.deepEqual([lugarDe('pistola'), lugarDe('faca')], ['corpo:maoSecundaria', 'mochila']);
  assert.equal((await servidor.pedir(`${url}/inventario/ops/${primeiro.json.op.id}/cancelada`, { method: 'GET', cookie: jogador.cookie })).status, 405);
});

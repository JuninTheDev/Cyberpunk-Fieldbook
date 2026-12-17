// Testes do diário da mesa (mesa-diario.js): quem lê o quê (a página não mostrada não sai do servidor), o HTML perigoso, o
// importar sem repetir, a nota do mapa ligada à página e o arquivo próprio.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { limparHtml, semSegredos } = require('./mesa-diario');
const { converterDiario } = require('./importar-foundry-14');
const { montar, fichaJax, fichaNyx } = require('./teste-ajuda');

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
const certo = resposta => { assert.equal(resposta.status, 200, resposta.text); return resposta.json.resultado; };
const recusado = (resposta, status) => assert.equal(resposta.status, status, resposta.text);
const diarioDe = async (m, cookie) => (await m.pedir('/api/mesa/estado', { cookie })).json.diario;
const enviar = async m => (await m.pedir('/api/mesa/midia', { method: 'POST', body: png, type: 'image/png' })).json.midia;

test('diário: cada jogador só recebe o que foi mostrado a ele, e na hora', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const midia = await enviar(m);
  recusado(await m.op('diario.salvar', { nome: 'Minha' }, ana.cookie), 403);
  const { entrada, paginas: [plano, foto] } = certo(await m.op('diario.salvar', { nome: 'A traição do Sato', pasta: ' Sessão 1 /  Segredos ', paginas: [
    { nome: 'O plano', texto: '<p>O Sato vende o grupo no cais.</p>' }, { nome: 'Foto do cais', tipo: 'imagem', midia, texto: 'Tirada ontem.' }] }));
  const telas = { ana: await m.ouvir(ana.cookie), bruno: await m.ouvir(bruno.cookie) };
  assert.deepEqual([telas.ana.estado.diario, telas.bruno.estado.diario], [{ entradas: [] }, { entradas: [] }]);
  recusado(await m.op('diario.ler', { entrada }, ana.cookie), 404);
  const doMestre = (await diarioDe(m)).entradas[0];
  assert.deepEqual([doMestre.pasta, doMestre.mostrar, doMestre.paginas.length], ['Sessão 1 / Segredos', 'mestre', 2]);
  assert.deepEqual((await diarioDe(m)).leitores.map(item => item.conta).sort(), [ana.conta.id, bruno.conta.id].sort());

  // Só a foto, só à Ana: ela recebe a página, com o nome da página, sem o nome da entrada nem a pasta.
  recusado(await m.op('diario.mostrar', { entrada, pagina: foto, para: 'todos' }, ana.cookie), 403);
  recusado(await m.op('diario.mostrar', { entrada, pagina: foto, para: ['ninguem'] }), 404);
  certo(await m.op('diario.mostrar', { entrada, pagina: foto, para: [ana.conta.id], abrir: true }));
  assert.ok(await telas.ana.esperar(item => item.evento === 'diario.abrir' && item.data.entrada === entrada && item.data.pagina === foto));
  const dela = (await diarioDe(m, ana.cookie)).entradas[0];
  assert.deepEqual([dela.nome, dela.paginas], ['Foto do cais', [{ id: foto, nome: 'Foto do cais', tipo: 'imagem' }]]);
  const lida = certo(await m.op('diario.ler', { entrada }, ana.cookie));
  assert.deepEqual([lida.paginas.length, lida.paginas[0].texto, lida.pasta, lida.mostrar], [1, '<p>Tirada ontem.</p>', undefined, undefined]);
  const imagem = await m.pedir(lida.paginas[0].imagem, { cookie: ana.cookie });
  assert.equal(imagem.status, 200);
  recusado(await m.op('diario.ler', { entrada }, bruno.cookie), 404);
  assert.deepEqual(certo(await m.op('diario.buscar', { texto: 'cais' }, ana.cookie)).entradas, [], 'a busca não conta da página que ela não lê');
  assert.deepEqual(certo(await m.op('diario.buscar', { texto: 'ONTEM' }, ana.cookie)).entradas, [entrada]);
  assert.deepEqual(certo(await m.op('diario.buscar', { texto: 'cais' })).entradas, [entrada]);
  // As notas do mapa: a ligada à página que ela lê leva até lá; a ligada à página escondida chega sem a ligação.
  const cena = certo(await m.op('cena.importar', { cena: { nome: 'Cais', largura: 1000, altura: 1000, grade: { tamanho: 100, metros: 2 }, origem: { mundo: 'teste', id: 'cais' } } })).cena;
  certo(await m.op('cena.ativar', { cena }));
  const nota = async (titulo, pagina) => certo(await m.op('nota.criar', { cena, x: 300, y: 300, titulo, mostrar: 'sempre', diario: { entrada, pagina } })).nota;
  const [daFoto, doPlano] = [await nota('A foto', foto), await nota('O plano', plano)];
  const notasDela = (await m.pedir('/api/mesa/estado', { cookie: ana.cookie })).json.cena.notas;
  assert.deepEqual(notasDela.find(item => item.id === daFoto).diario, { entrada, pagina: foto, nome: 'Foto do cais' });
  assert.equal(notasDela.find(item => item.id === doPlano).diario, undefined, 'a nota não conta da página escondida');
  assert.equal((await m.pedir('/api/mesa/estado', { cookie: bruno.cookie })).json.cena.notas.find(item => item.id === daFoto).diario, undefined);
  await m.op('ping', {});
  for (const tela of Object.values(telas)) assert.ok(!/trai|Segredos|vende/.test(JSON.stringify(tela.eventos)), 'nada do que é do mestre passou pelos eventos');
  assert.ok(!telas.bruno.eventos.some(item => item.evento.startsWith('diario')), 'o Bruno nem soube');

  // O mestre muda só a parte dele: a versão da Ana continua.
  telas.ana.limpar();
  certo(await m.op('diario.salvar', { entrada, paginas: [{ id: plano, texto: '<p>Outro plano.</p>' }, { id: foto }] }));
  assert.equal((await diarioDe(m, ana.cookie)).entradas[0].versao, dela.versao);
  assert.ok(!telas.ana.eventos.some(item => item.evento === 'diario'));
  assert.deepEqual((await diarioDe(m)).entradas[0].paginas[1].mostrar, [ana.conta.id], 'salvar não mexe em quem lê');

  // A entrada inteira para todos; depois recolhida: some das telas.
  certo(await m.op('diario.mostrar', { entrada, para: 'todos', abrir: true }));
  assert.ok(await telas.bruno.esperar(item => item.evento === 'diario.abrir'));
  assert.deepEqual((await diarioDe(m, bruno.cookie)).entradas[0].paginas.map(pagina => pagina.nome), ['O plano'], 'a foto continua só da Ana');
  certo(await m.op('diario.mostrar', { entrada, pagina: foto, para: null }));
  assert.equal((await diarioDe(m, bruno.cookie)).entradas[0].paginas.length, 2);
  certo(await m.op('diario.mostrar', { entrada, para: 'mestre' }));
  assert.deepEqual([(await diarioDe(m, ana.cookie)).entradas, (await diarioDe(m, bruno.cookie)).entradas], [[], []]);
  recusado(await m.op('diario.ler', { entrada }, ana.cookie), 404);
  certo(await m.op('diario.pasta', { pasta: 'Sessão 1', nome: 'Arquivo' }));
  assert.equal((await diarioDe(m)).entradas[0].pasta, 'Arquivo / Segredos');
  certo(await m.op('diario.apagar', { entrada }));
  assert.deepEqual((await diarioDe(m)).entradas, []);
});

test('diário: o HTML que chega sai só com as marcas da lista, sem script, sem evento e sem javascript:', () => {
  const casos = [
    ['<p>Oi <b>você</b></p>', '<p>Oi <b>você</b></p>'],
    ['Só texto\ncom < e &\n\nOutro', '<p>Só texto<br>com &lt; e &amp;</p><p>Outro</p>'],
    ['<script>alert(1)</script><p onclick="x()">a</p>', '<p>a</p>'],
    ['<img src=x onerror=alert(1)>b', '<p>b</p>'],
    ['<a href="javascript:alert(1)">c</a>', '<p>c</p>'],
    ['<a href="java&#115;cript&colon;alert(1)">c</a>', '<p>c</p>'],
    ['<a href="https://exemplo.com/?a=1&amp;b=2" onmouseover="x">d</a>', '<a href="https://exemplo.com/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">d</a>'],
    ['<a href="#sessao-01">e</a>', '<a href="/#sessao-01" target="_blank" rel="noopener noreferrer">e</a>'],
    ['<svg onload=alert(1)><p>f</p></svg>g', '<p>g</p>'],
    ['<iframe src="https://x"></iframe><style>*{}</style>h', '<p>h</p>'],
    ['<p title="a>b"><i>i', '<p><i>i</i></p>'],
    ['<scr<script>ipt>alert(1)</script>j', '<p>ipt&gt;alert(1)j</p>'],
    ['<p>1 < 2 <3</p>', '<p>1 &lt; 2 &lt;3</p>'],
    ['<math><mtext><img src=x onerror=1></mtext></math>k', '<p>k</p>'],
    ['<!--><img src=x onerror=1>-->l', '<p>l</p>'],
    ['Fale com @UUID[Actor.abc]{o Sato} <b>já</b>', 'Fale com o Sato <b>já</b>'],
    ['<textarea></p><img src=x onerror=1></textarea>m', '<p>m</p>'],
    [`<img src="/api/mesa/midia/${'a'.repeat(40)}.png?campanha=x" alt='"><script>'>`, `<img data-midia="${'a'.repeat(40)}.png" alt="&quot;&gt;&lt;script&gt;">`],
    ['<p style="position:fixed">n</p><form action="/x"><button>o</button></form>', '<p>n</p>o']
  ];
  for (const [entra, sai] of casos) assert.equal(limparHtml(entra), sai, entra);
  // Limpar de novo não muda nada (a entrada salva sem mexer continua igual).
  for (const [entra] of casos) assert.equal(limparHtml(limparHtml(entra)), limparHtml(entra), entra);
  // Qualquer entrada torta: nenhum "<" sai que não seja das marcas da lista.
  const pedacos = ['<', '>', '"', '\'', '=', '/', 'script', 'img', ' src', 'onerror', 'a', ' href', 'javascript:', '<!--', '-->', '&lt;', 'p', 'section class="secret"', '</section>', '\n', 'x'];
  let semente = 7;
  const sorte = n => { semente = (semente * 48271) % 2147483647; return semente % n; };
  for (let i = 0; i < 4000; i += 1) {
    const torto = Array.from({ length: 4 + sorte(20) }, () => pedacos[sorte(pedacos.length)]).join('');
    const sai = limparHtml(torto);
    const marcas = sai.replace(/<\/?(?:p|a href="[^"<>]*" target="_blank" rel="noopener noreferrer"|a|img data-midia="[a-f0-9]{40}\.\w+" alt="[^"<>]*"|section(?: class="segredo")?|br|b|i|u|s)>/g, '');
    assert.ok(!marcas.includes('<'), `${JSON.stringify(torto)} -> ${sai}`);
  }
});

test('diário: o bloco secreto do texto fica com o mestre, mesmo com marcas perdidas dentro dele', async t => {
  const limpo = limparHtml('<p>Antes</p><b><section class="secret" id="s1"><p>A senha é 1234</p></b><p>ainda segredo</p><section><p>dentro</p></section>fim</section></b><p>Depois</p>');
  assert.ok(!/1234|ainda|dentro|fim/.test(semSegredos(limpo)) && /Antes/.test(semSegredos(limpo)) && /Depois/.test(semSegredos(limpo)), limpo);
  assert.equal(semSegredos(limparHtml('<p>a</p><section class="secret">sem fechar<p>b</p>')), '<p>a</p>');
  assert.match(semSegredos(limparHtml('<section class="secret revealed">revelado</section>')), /revelado/);
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const { entrada } = certo(await m.op('diario.salvar', { nome: 'Bar', paginas: [{ nome: 'O bar', texto: '<p>Cheio.</p><section class="segredo"><p>O dono é da Arasaka.</p></section>' }] }));
  certo(await m.op('diario.mostrar', { entrada, para: 'todos' }));
  assert.equal(certo(await m.op('diario.ler', { entrada }, ana.cookie)).paginas[0].texto, '<p>Cheio.</p>');
  assert.match(certo(await m.op('diario.ler', { entrada })).paginas[0].texto, /Arasaka/);
  assert.deepEqual(certo(await m.op('diario.buscar', { texto: 'arasaka' }, ana.cookie)).entradas, []);
  assert.equal(certo(await m.op('diario.limpar', { texto: '<b onclick=1>x</b>' })).texto, '<b>x</b>');
  recusado(await m.op('diario.limpar', { texto: 'x' }, ana.cookie), 403);
});

test('diário: importar do Foundry sem repetir, e a nota do mapa abre a página certa para quem a pode ler', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  // O que o importador do 14 faz com um diário inventado: uma entrada aberta com uma página fechada.
  const banco = new Map([
    ['!journal!j1', { _id: 'j1', name: 'O bar', folder: 'f2', sort: 1, ownership: { default: 2 } }],
    ['!journal.pages!j1.p1', { _id: 'p1', name: 'Fachada', type: 'text', sort: 1, text: { content: '<p>Neon rosa.</p>' }, ownership: { default: -1 } }],
    ['!journal.pages!j1.p2', { _id: 'p2', name: 'Cofre', type: 'text', sort: 2, text: { content: '<p>Atrás do espelho.</p>' }, ownership: { default: 0 } }]
  ]);
  const pastas = new Map([['!folders!f1', { name: 'Sessão 1' }], ['!folders!f2', { name: 'Lugares', folder: 'f1' }]]);
  const { entradas } = converterDiario(banco, pastas, 'mundo');
  assert.equal(entradas.length, 2);
  assert.deepEqual(certo(await m.op('diario.importar', { entradas: [] })), { criadas: 0, trocadas: 0, puladas: 0 });
  recusado(await m.op('diario.importar', { entradas }, ana.cookie), 403);
  assert.deepEqual(certo(await m.op('diario.importar', { entradas: [...entradas, entradas[0]] })), { criadas: 2, trocadas: 0, puladas: 1 });
  recusado(await m.op('diario.importar', { entradas }), 409);
  const antes = (await diarioDe(m)).entradas;
  assert.deepEqual(antes.map(item => [item.nome, item.pasta, item.mostrar]), [['O bar', 'Sessão 1 / Lugares', 'todos'], ['O bar (mestre)', 'Sessão 1 / Lugares', 'mestre']]);
  assert.deepEqual((await diarioDe(m, ana.cookie)).entradas.map(item => item.paginas.map(pagina => pagina.nome)), [['Fachada']]);

  // As notas do mapa, com os ids do Foundry: cada uma acha a sua página.
  const nota = (titulo, pagina) => ({ x: 100, y: 100, titulo, mostrar: 'sempre', diario: { mundo: 'mundo', entrada: 'j1', pagina } });
  const { cena } = certo(await m.op('cena.importar', { cena: { nome: 'Rua', origem: { mundo: 'mundo', id: 'c1' }, notas: [nota('Porta', 'p1'), nota('Cofre', 'p2'), { ...nota('Nada', 'p9'), diario: { mundo: 'mundo', entrada: 'j9', pagina: '' } }] } }));
  certo(await m.op('cena.ativar', { cena }));
  const notasDe = async cookie => new Map((await m.pedir('/api/mesa/estado', { cookie })).json.cena.notas.map(item => [item.titulo, item]));
  const doMestre = await notasDe();
  assert.deepEqual([doMestre.get('Porta').diario.entrada, doMestre.get('Cofre').diario.entrada, doMestre.get('Nada').diario], [antes[0].id, antes[1].id, undefined]);
  assert.equal(doMestre.get('Cofre').diario.nome, 'Cofre');
  const daAna = await notasDe(ana.cookie);
  assert.deepEqual([daAna.get('Porta').diario.pagina, daAna.get('Cofre').diario], [antes[0].paginas[0].id, undefined], 'a ligação com a página fechada não sai do servidor');

  // O mestre fecha a entrada e importa de novo, trocando: o texto muda, os ids e o "quem lê" ficam.
  const tela = await m.ouvir(ana.cookie);
  certo(await m.op('diario.mostrar', { entrada: antes[0].id, para: 'mestre' }));
  assert.ok(await tela.esperar(item => item.evento === 'notas' && item.data.notas.every(outra => !outra.diario)), 'a nota dela perde a ligação na hora');
  banco.get('!journal.pages!j1.p1').text.content = '<p>Neon verde.</p>';
  assert.deepEqual(certo(await m.op('diario.importar', { entradas: converterDiario(banco, pastas, 'mundo').entradas, substituir: true })), { criadas: 0, trocadas: 2, puladas: 0 });
  const depois = (await diarioDe(m)).entradas;
  assert.deepEqual(depois.map(item => [item.id, item.mostrar, item.paginas[0].id]), [[antes[0].id, 'mestre', antes[0].paginas[0].id], [antes[1].id, 'mestre', antes[1].paginas[0].id]]);
  assert.match(certo(await m.op('diario.ler', { entrada: antes[0].id })).paginas[0].texto, /verde/);

  // Ligar à mão, e tirar.
  const porta = doMestre.get('Porta').id;
  recusado(await m.op('nota.editar', { nota: porta, diario: { entrada: 'nada' } }), 404);
  certo(await m.op('nota.editar', { nota: porta, diario: { entrada: antes[1].id } }));
  assert.equal((await notasDe()).get('Porta').diario.nome, 'O bar (mestre)');
  certo(await m.op('nota.editar', { nota: porta, titulo: 'Porta' }));
  assert.ok((await notasDe()).get('Porta').diario, 'mudar o título não tira a ligação');
  certo(await m.op('nota.editar', { nota: porta, diario: null }));
  assert.equal((await notasDe()).get('Porta').diario, undefined);
});

test('diário: fica num arquivo próprio, que só é gravado quando ele muda', async t => {
  const m = await montar(t);
  certo(await m.op('diario.salvar', { nome: 'Guardada', paginas: [{ nome: 'Uma', texto: 'Oi' }] }));
  certo(await m.op('cena.criar', { nome: 'Beco' }));
  const pasta = path.join(m.dados, 'mesa');
  const limite = Date.now() + 4000;
  while (!fs.existsSync(pasta) && Date.now() < limite) await new Promise(resolve => setTimeout(resolve, 50));
  const arquivo = path.join(pasta, fs.readdirSync(pasta)[0], 'diario.json');
  while (!fs.existsSync(arquivo) && Date.now() < limite) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(JSON.parse(fs.readFileSync(arquivo, 'utf8')).entradas[0].nome, 'Guardada');
  while (!fs.existsSync(path.join(path.dirname(arquivo), 'mesa.json')) && Date.now() < limite) await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(!fs.readFileSync(path.join(path.dirname(arquivo), 'mesa.json'), 'utf8').includes('Guardada'));
  const guarda = require('./mesa-guarda')(path.dirname(arquivo));
  const lida = guarda.ler();
  assert.equal(lida.diario.entradas[0].nome, 'Guardada');
  assert.equal((await guarda.gravar(lida, () => 1)).arquivos, 0);
  lida.diario.entradas[0].nome = 'Outra';
  assert.equal((await guarda.gravar(lida, () => 1)).arquivos, 1);
  assert.ok(fs.existsSync(arquivo));
});

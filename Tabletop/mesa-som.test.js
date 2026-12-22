// O som com lugar (M27, onda 4): a conta de quem ouve quanto (mesa-som.js, como os sons ambiente do Foundry 14) e a camada
// dos sons no servidor (som.criar, som.editar e som.apagar; o que cada um recebe; as paredes; a cópia, a importação, o
// desfazer e o grupo).
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const SM = require('./mesa-som');
const { montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

const ogg = nome => Buffer.concat([Buffer.from('OggS'), Buffer.alloc(300, nome.charCodeAt(0))]);
const cenaDe = async (m, cookie) => (await m.pedir('/api/mesa/estado', { cookie })).json.cena;
const certo = resposta => { assert.equal(resposta.status, 200, resposta.text); return resposta.json.resultado; };
const recusado = (resposta, status, texto) => { assert.equal(resposta.status, status, resposta.text); if (texto) assert.match(resposta.json.erro, texto); };
const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} não é ${b}`);

// ---------------- A conta ----------------
test('o volume cai na curva do Foundry até o raio; sem a curva, é o mesmo até o raio', () => {
  assert.equal(SM.quanto(0, 100), 1);
  perto(SM.quanto(50, 100), 0.5);
  perto(SM.quanto(25, 100), (Math.cos(Math.PI / 4) + 1) / 2);
  assert.equal(SM.quanto(100, 100), 0);
  assert.equal(SM.quanto(101, 100), 0);
  assert.equal(SM.quanto(99, 100, false), 1);
  assert.equal(SM.quanto(101, 100, false), 0);
  assert.equal(SM.quanto(10, 0), 0, 'sem raio, não se ouve');
  assert.equal(SM.quanto(0, 0), 0, 'nem em cima do som');
  assert.equal(SM.quanto(5, undefined), 0, 'nem sem o raio');
  perto(SM.ganhoDo(0.25), 0.125);
  assert.equal(SM.ganhoDo(2), 1);
});

test('quem ouve: a parede de som cala o limitado e abafa o outro; a limitada deixa passar uma; a porta aberta deixa passar', () => {
  const som = (extra = {}) => ({ id: 's', x: 0, y: 0, raio: 1000, url: '/a.ogg', volume: 1, ...extra });
  const ouvinte = { x: 100, y: 0 };
  const parede = (extra = {}) => ({ c: [50, -50, 50, 50], porta: 0, estado: 0, movimento: 20, visao: 20, luz: 20, ...extra });
  const tocar = (sons, paredes, ouvintes = [ouvinte], escuridao = 0) => [...SM.tocando({ sons, ouvintes, paredes, escuridao }).values()].map(({ chave, ganho, abafado }) => ({ chave, ganho: Math.round(ganho * 1000) / 1000, abafado }));
  assert.deepEqual(tocar([som()], []), [{ chave: '/a.ogg', ganho: 0.976, abafado: false }]);
  assert.deepEqual(tocar([som()], [parede()]), [], 'limitado pelas paredes: a parede cala');
  assert.deepEqual(tocar([som({ paredes: false })], [parede()]), [{ chave: '/a.ogg', ganho: 0.976, abafado: true }], 'sem o limite: passa abafado');
  assert.deepEqual(tocar([som()], [parede({ som: 0 })]), [{ chave: '/a.ogg', ganho: 0.976, abafado: false }], 'a parede que deixa o som passar');
  assert.deepEqual(tocar([som()], [parede({ som: 10 })]), [{ chave: '/a.ogg', ganho: 0.976, abafado: false }], 'uma limitada passa');
  assert.deepEqual(tocar([som()], [parede({ som: 10 }), parede({ som: 10, c: [70, -50, 70, 50] })]), [], 'duas limitadas seguram');
  assert.deepEqual(tocar([som()], [parede({ porta: 1, estado: 1 })]), [{ chave: '/a.ogg', ganho: 0.976, abafado: false }], 'a porta aberta');
  assert.deepEqual(tocar([som()], [parede({ porta: 1, estado: 0 })]), [], 'a porta fechada');
  // Sem o número do som, a parede segura o som como segura o passo.
  assert.deepEqual(tocar([som()], [parede({ visao: 0, luz: 0 })]), [], 'a janela (deixa ver, não deixa passar)');
  assert.deepEqual(tocar([som()], [parede({ movimento: 0 })]), [{ chave: '/a.ogg', ganho: 0.976, abafado: false }], 'a que não segura o passo');
  assert.deepEqual(tocar([som({ suave: false, volume: 0.25 })], []), [{ chave: '/a.ogg', ganho: 0.125, abafado: false }], 'sem a curva: o volume do som, inteiro');
  assert.deepEqual(tocar([som({ raio: 99 })], []), [], 'fora do raio');
});

test('o som que toca: o escondido não, o da faixa de escuridão só nela; o mesmo arquivo uma vez, pelo mais alto; o ouvinte mais perto', () => {
  const som = (extra = {}) => ({ x: 0, y: 0, raio: 400, url: '/a.ogg', volume: 1, ...extra });
  const tocar = (sons, ouvintes, escuridao = 0) => [...SM.tocando({ sons, ouvintes, paredes: [], escuridao }).values()].map(({ chave, ganho, som: qual }) => [chave, Math.round(ganho * 1000) / 1000, qual.id]);
  assert.deepEqual(tocar([som({ escondido: true })], [{ x: 0, y: 0 }]), []);
  assert.deepEqual(tocar([som({ escuro: { min: 0.5, max: 1 } })], [{ x: 0, y: 0 }], 0.4), [], 'de dia não toca');
  assert.deepEqual(tocar([som({ escuro: { min: 0.5, max: 1 } })], [{ x: 0, y: 0 }], 0.5).length, 1, 'na faixa, toca');
  assert.deepEqual(tocar([som({ url: '' })], [{ x: 0, y: 0 }]), [], 'sem o arquivo');
  // Dois sons do mesmo arquivo: um só, o que soa mais alto (o mais perto de alguém).
  assert.deepEqual(tocar([som({ id: 'longe', x: 300 }), som({ id: 'perto', x: 100 })], [{ x: 0, y: 0 }]), [['/a.ogg', 0.854, 'perto']]);
  // Dois ouvintes: vale o mais perto.
  assert.deepEqual(tocar([som({ id: 'um' })], [{ x: 300, y: 0 }, { x: 0, y: 100 }]), [['/a.ogg', 0.854, 'um']]);
  assert.deepEqual(tocar([som({ id: 'um' }), som({ id: 'outro', url: '/b.ogg' })], [{ x: 0, y: 0 }]).map(([chave]) => chave), ['/a.ogg', '/b.ogg']);
});

// ---------------- O servidor ----------------
async function mesaComSom(t) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const tokens = await cenaComTokens(m, ana, bruno);
  const enviar = async nome => (await m.pedir('/api/mesa/midia', { method: 'POST', body: ogg(nome), type: 'audio/ogg' })).json.midia;
  return { m, ana, bruno, enviar, ...tokens };
}

test('o mestre põe, muda e tira um som; o jogador recebe só os que tocam, sem o nome e o arquivo', async t => {
  const { m, ana, cena, enviar } = await mesaComSom(t);
  const chuva = await enviar('chuva');
  recusado(await m.op('som.criar', { cena, som: { midia: chuva, x: 100, y: 100 } }, ana.cookie), 403);
  recusado(await m.op('som.criar', { cena, som: { x: 100, y: 100 } }), 400, /arquivo do som/);
  recusado(await m.op('som.criar', { cena, som: { midia: 'a'.repeat(40) + '.ogg', x: 100, y: 100 } }), 400, /arquivo do som/);
  const tela = await m.ouvir(ana.cookie);
  const som = certo(await m.op('som.criar', { cena, som: { nome: 'Chuva', midia: chuva, x: 100.4, y: 200, raio: 500, volume: 3, escuro: { min: 0.9, max: 0.2 } } })).som;
  assert.ok(await tela.esperar(item => item.evento === 'sons' && item.data.sons.length === 1), 'a jogadora recebe o som');
  const doMestre = (await cenaDe(m)).sons;
  assert.deepEqual(doMestre.map(({ url, ...item }) => [item, /\/api\/mesa\/midia\//.test(url)]), [[{ id: som, nome: 'Chuva', midia: chuva, x: 100, y: 200, raio: 200, volume: 1, paredes: true, suave: true, repetir: true, escondido: false, escuro: { min: 0.2, max: 0.9 } }, true]]);
  const daAna = (await cenaDe(m, ana.cookie)).sons;
  assert.deepEqual(Object.keys(daAna[0]).sort(), ['escuro', 'id', 'paredes', 'raio', 'repetir', 'suave', 'url', 'volume', 'x', 'y']);
  // Editar troca só o que veio; a faixa toda (0 a 1) sai.
  certo(await m.op('som.editar', { som, mudancas: { raio: 0.1, paredes: false, suave: false, repetir: false, escuro: { min: 0, max: 1 }, nome: 'Garoa' } }));
  const mudado = (await cenaDe(m)).sons[0];
  assert.deepEqual([mudado.nome, mudado.raio, mudado.paredes, mudado.suave, mudado.repetir, 'escuro' in mudado, mudado.x, mudado.midia], ['Garoa', 0.5, false, false, false, false, 100, chuva]);
  recusado(await m.op('som.editar', { som, mudancas: { midia: 'nada.ogg' } }), 400, /arquivo do som/);
  assert.equal((await cenaDe(m)).sons[0].midia, chuva, 'o recusado não muda');
  // O escondido não vai ao jogador.
  tela.limpar();
  certo(await m.op('som.editar', { som, mudancas: { escondido: true } }));
  assert.ok(await tela.esperar(item => item.evento === 'sons' && item.data.sons.length === 0));
  assert.deepEqual((await cenaDe(m, ana.cookie)).sons, []);
  assert.equal((await cenaDe(m)).sons[0].escondido, true);
  recusado(await m.op('som.apagar', { som }, ana.cookie), 403);
  certo(await m.op('som.apagar', { som }));
  assert.deepEqual((await cenaDe(m)).sons, []);
  recusado(await m.op('som.apagar', { som }), 404, /Som não encontrado/);
  recusado(await m.op('som.editar', { som, mudancas: {} }), 404);
});

test('as paredes do som: o mestre muda; o jogador recebe as que seguram o som só com um som ligado na cena', async t => {
  const { m, ana, cena, enviar } = await mesaComSom(t);
  const midia = await enviar('gerador');
  certo(await m.op('parede.criar', { cena, paredes: [{ c: [500, 0, 500, 400], porta: 0, visao: 0, luz: 0, movimento: 20 }, { c: [600, 0, 600, 400], porta: 0, visao: 0, luz: 0, movimento: 0, som: 0 }] }));
  const [janela, aberta] = (await cenaDe(m)).paredes;
  assert.equal('som' in janela, false, 'sem o número, a parede usa o do passo');
  assert.equal(aberta.som, 0);
  assert.deepEqual((await cenaDe(m, ana.cookie)).paredes, [], 'sem som, sem visão: nenhuma parede');
  const tela = await m.ouvir(ana.cookie);
  const som = certo(await m.op('som.criar', { cena, som: { midia, x: 700, y: 200 } })).som;
  assert.ok(await tela.esperar(item => item.evento === 'paredes' || item.evento === 'paredes.mudou'), 'as paredes vão junto');
  assert.deepEqual((await cenaDe(m, ana.cookie)).paredes.map(parede => parede.id), [janela.id], 'só a que segura o som');
  certo(await m.op('parede.editar', { parede: janela.id, som: 0 }));
  assert.equal((await cenaDe(m)).paredes.find(parede => parede.id === janela.id).som, 0);
  assert.deepEqual((await cenaDe(m, ana.cookie)).paredes, []);
  certo(await m.op('parede.editar', { parede: janela.id, som: 99 }));
  assert.equal((await cenaDe(m)).paredes.find(parede => parede.id === janela.id).som, 30, 'até 30');
  certo(await m.op('som.editar', { som, mudancas: { escondido: true } }));
  assert.deepEqual((await cenaDe(m, ana.cookie)).paredes, [], 'o som desligado não manda as paredes');
});

test('a cena copiada leva os sons; a importada troca os do Foundry e mantém os do mestre; o desfazer e o grupo valem nos sons', async t => {
  const { m, ana, cena, enviar } = await mesaComSom(t);
  const midia = await enviar('boate');
  const meu = certo(await m.op('som.criar', { cena, som: { nome: 'Boate', midia, x: 100, y: 100 } })).som;
  // O desfazer (a jogadora fica sabendo: o som some para ela também).
  const tela = await m.ouvir(ana.cookie);
  assert.match(certo(await m.op('mapa.desfazer')).texto, /pôr 1 som/);
  assert.ok(await tela.esperar(item => item.evento === 'sons' && item.data.sons.length === 0), 'a jogadora recebe os sons depois do desfazer');
  assert.deepEqual((await cenaDe(m)).sons, []);
  const a = certo(await m.op('som.criar', { cena, som: { nome: 'A', midia, x: 100, y: 100 } })).som;
  const b = certo(await m.op('som.criar', { cena, som: { nome: 'B', midia, x: 300, y: 300 } })).som;
  certo(await m.op('som.editar', { som: a, mudancas: { volume: 0.2 } }));
  assert.match(certo(await m.op('mapa.desfazer')).texto, /mudar 1 som/);
  assert.equal((await cenaDe(m)).sons.find(item => item.id === a).volume, 0.5);
  // O grupo: mover e apagar os dois.
  assert.deepEqual(certo(await m.op('camada.mover', { cena, lista: 'sons', ids: [a, b], dx: 50, dy: -20 })), { feitos: 2 });
  assert.deepEqual((await cenaDe(m)).sons.map(item => [item.x, item.y]), [[150, 80], [350, 280]]);
  assert.match(certo(await m.op('mapa.desfazer')).texto, /mover 2 sons/);
  assert.deepEqual((await cenaDe(m)).sons.map(item => [item.x, item.y]), [[100, 100], [300, 300]]);
  assert.deepEqual(certo(await m.op('camada.apagar', { cena, lista: 'sons', ids: [a, b] })), { feitos: 2 });
  assert.match(certo(await m.op('mapa.desfazer')).texto, /apagar 2 sons/);
  assert.equal((await cenaDe(m)).sons.length, 2);
  assert.ok(meu);
  // Copiar para ▸ outra campanha: os sons vão com ids novos, e o arquivo de cada um vai junto.
  const outra = (await m.pedir('/api/campanhas', { method: 'POST', body: { nome: 'Corpo e Alma' } })).json.campanha.id;
  certo(await m.op('cena.copiarPara', { cena, para: outra }));
  const copiados = (await m.pedir(`/api/mesa/estado?campanha=${outra}`)).json.cena.sons;
  assert.deepEqual(copiados.map(item => [item.nome, item.midia]), [['A', midia], ['B', midia]]);
  assert.ok(copiados.every(item => item.id !== a && item.id !== b));
  assert.ok(fs.existsSync(path.join(m.dados, 'mesa', outra, 'midia', midia)), 'o arquivo do som na pasta da outra campanha');
  // A importação: os do Foundry trocam, os do mestre ficam, o sem arquivo fica de fora.
  const importar = (sons, substituir) => m.op('cena.importar', { cena: { nome: 'Galpão', origem: { mundo: 'teste', id: 'g1' }, sons }, substituir });
  const resultado = certo(await importar([{ nome: 'Do Foundry', midia, x: 10, y: 10, raio: 8 }, { nome: 'Sem arquivo', midia: 'b'.repeat(40) + '.ogg', x: 0, y: 0 }], false));
  assert.equal(resultado.sons, 1);
  certo(await m.op('cena.ativar', { cena: resultado.cena }));
  certo(await m.op('som.criar', { cena: resultado.cena, som: { nome: 'Do mestre', midia, x: 50, y: 50 } }));
  certo(await importar([{ nome: 'Do Foundry, de novo', midia, x: 20, y: 20 }], true));
  assert.deepEqual((await cenaDe(m)).sons.map(item => item.nome).sort(), ['Do Foundry, de novo', 'Do mestre']);
  const semSons = certo(await m.op('cena.importar', { cena: { nome: 'Vazio', origem: { mundo: 'teste', id: 'g2' } } }));
  assert.equal('sons' in semSons, false, 'sem sons, o resultado não fala deles');
  // Até 100 sons por cena: a importação corta, e pôr mais um é recusado.
  const cheia = certo(await m.op('cena.importar', { cena: { nome: 'Feira', origem: { mundo: 'teste', id: 'g3' }, sons: Array.from({ length: 101 }, (_, i) => ({ midia, x: i, y: 0 })) } }));
  assert.equal(cheia.sons, 101, 'o resultado conta os que vieram');
  certo(await m.op('cena.ativar', { cena: cheia.cena }));
  assert.equal((await cenaDe(m)).sons.length, 100);
  recusado(await m.op('som.criar', { cena: cheia.cena, som: { midia, x: 0, y: 0 } }), 400, /Até 100 sons/);
});

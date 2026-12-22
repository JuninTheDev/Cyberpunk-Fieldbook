// Testes da onda 3 do mapa (M27): o grupo do Construir (camada.mover e camada.apagar, mesa-gestos-servidor.js) e o desfazer
// em todas as camadas (as regiões, os pontos de acesso, a névoa), guardado com a mesa (o desfazer.json, mesa-guarda.js):
// reiniciar o servidor não esquece.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { iniciar } = require('./testar');
const { montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
const cenaDe = async (m, cookie) => (await m.pedir('/api/mesa/estado', { cookie })).json.cena;
const certo = resposta => { assert.equal(resposta.status, 200, resposta.text); return resposta.json.resultado; };
const recusado = (resposta, status, texto) => { assert.equal(resposta.status, status, resposta.text); if (texto) assert.match(resposta.json.erro, texto); };
async function mesaPronta(t) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  return { m, ana, bruno, ...(await cenaComTokens(m, ana, bruno)) };
}
// Duas de cada camada, a primeira em (100, 100) e a segunda em (300, 300).
async function duasDeCada(m, cena) {
  const midia = (await m.pedir('/api/mesa/midia', { method: 'POST', body: png, type: 'image/png' })).json.midia;
  const ret = (x, y) => ({ tipo: 'retangulo', x, y, w: 100, h: 100 });
  const ids = {
    paredes: certo(await m.op('parede.criar', { cena, paredes: [{ c: [100, 100, 200, 100] }, { c: [300, 300, 300, 400] }] })).paredes,
    luzes: [certo(await m.op('luz.criar', { cena, x: 100, y: 100, claro: 2, penumbra: 4 })).luz, certo(await m.op('luz.criar', { cena, x: 300, y: 300, claro: 2, penumbra: 4 })).luz],
    tiles: [certo(await m.op('tile.criar', { cena, midia, x: 100, y: 100, largura: 100, altura: 100 })).tile, certo(await m.op('tile.criar', { cena, midia, x: 300, y: 300, largura: 100, altura: 100 })).tile],
    notas: [certo(await m.op('nota.criar', { cena, x: 100, y: 100, titulo: 'Um' })).nota, certo(await m.op('nota.criar', { cena, x: 300, y: 300, titulo: 'Dois' })).nota],
    regioes: [certo(await m.op('regiao.criar', { cena, regiao: { nome: 'A', formas: [ret(100, 100)] } })).regiao],
    desenhos: [certo(await m.op('desenho.criar', { cena, desenho: { tipo: 'circulo', x: 100, y: 100, dist: 50 } })).desenho, certo(await m.op('desenho.criar', { cena, desenho: { tipo: 'livre', pontos: [[300, 300], [350, 320]] } })).desenho]
  };
  ids.regioes.push(certo(await m.op('regiao.criar', { cena, regiao: { nome: 'B', formas: [ret(300, 300)], teleporte: ids.regioes[0] } })).regiao);
  return ids;
}
// Onde cada uma está (o primeiro ponto dela).
const lugarDe = (lista, item) => (lista === 'paredes' ? item.c.slice(0, 2) : lista === 'regioes' ? [item.formas[0].x, item.formas[0].y] : item.tipo === 'livre' ? item.pontos[0] : [item.x, item.y]);
const lugares = async (m, lista, ids) => (await cenaDe(m))[lista].filter(item => ids.includes(item.id)).map(item => lugarDe(lista, item));

test('o grupo: cada camada anda junto e sai junto, numa ação só do desfazer; só o mestre', async t => {
  const { m, ana, cena } = await mesaPronta(t);
  const ids = await duasDeCada(m, cena);
  const nomes = { paredes: 'paredes', luzes: 'luzes', tiles: 'tiles', notas: 'notas', regioes: 'regiões', desenhos: 'desenhos' };
  for (const [lista, dois] of Object.entries(ids)) {
    const antes = await lugares(m, lista, dois);
    assert.deepEqual(antes, [[100, 100], [300, 300]], lista);
    recusado(await m.op('camada.mover', { cena, lista, ids: dois, dx: 50, dy: 0 }, ana.cookie), 403);
    assert.deepEqual(certo(await m.op('camada.mover', { cena, lista, ids: dois, dx: 50, dy: -20 })), { feitos: 2 }, lista);
    assert.deepEqual(await lugares(m, lista, dois), [[150, 80], [350, 280]], `${lista}: as duas andaram`);
    assert.match(certo(await m.op('mapa.desfazer')).texto, new RegExp(`mover 2 ${nomes[lista]}`), lista);
    assert.deepEqual(await lugares(m, lista, dois), antes, `${lista}: um desfazer volta as duas`);
    const inteiras = JSON.stringify((await cenaDe(m))[lista]);
    assert.deepEqual(certo(await m.op('camada.apagar', { cena, lista, ids: dois })), { feitos: 2 }, lista);
    assert.deepEqual((await cenaDe(m))[lista].filter(item => dois.includes(item.id)), [], `${lista}: as duas saíram`);
    assert.match(certo(await m.op('mapa.desfazer')).texto, new RegExp(`apagar 2 ${nomes[lista]}`), lista);
    assert.equal(JSON.stringify((await cenaDe(m))[lista]), inteiras, `${lista}: voltam como estavam, na mesma ordem`);
  }
  // A região de destino que sai leva o teleporte junto; o desfazer devolve os dois.
  certo(await m.op('camada.apagar', { cena, lista: 'regioes', ids: [ids.regioes[0]] }));
  assert.equal((await cenaDe(m)).regioes.find(item => item.id === ids.regioes[1]).teleporte, null);
  certo(await m.op('mapa.desfazer'));
  assert.equal((await cenaDe(m)).regioes.find(item => item.id === ids.regioes[1]).teleporte, ids.regioes[0]);
  // O que não vale: outra camada, nada escolhido, o que é de outra cena (fica de fora) e o passo zero.
  recusado(await m.op('camada.mover', { cena, lista: 'tokens', ids: ids.paredes, dx: 10 }), 400, /camada/);
  recusado(await m.op('camada.apagar', { cena, lista: 'paredes', ids: [] }), 400, /Nada escolhido/);
  const outra = certo(await m.op('cena.criar', { nome: 'Outra' })).cena;
  recusado(await m.op('camada.apagar', { cena: outra, lista: 'paredes', ids: ids.paredes }), 400, /Nada escolhido/);
  recusado(await m.op('camada.mover', { cena, lista: 'paredes', ids: ids.paredes, dx: 0, dy: 0 }), 400, /Nada para mover/);
  assert.deepEqual(certo(await m.op('camada.mover', { cena, lista: 'notas', ids: [...ids.notas, 'nao-existe'], dx: 10 })), { feitos: 2 });
});

test('o desfazer das regiões e dos pontos de acesso', async t => {
  const { m, ana, cena, jax } = await mesaPronta(t);
  const regiao = certo(await m.op('regiao.criar', { cena, regiao: { nome: 'Lama', formas: [{ tipo: 'retangulo', x: 0, y: 0, w: 100, h: 100 }], terreno: 2 } })).regiao;
  certo(await m.op('regiao.editar', { regiao, mudancas: { nome: 'Lodo', dx: 100 } }));
  const tela = await m.ouvir();
  tela.limpar();
  assert.match(certo(await m.op('mapa.desfazer')).texto, /mover 1 região/);
  assert.ok(await tela.esperar(item => item.evento === 'regioes'), 'a tela recebe as regiões');
  assert.deepEqual((await cenaDe(m)).regioes.map(item => [item.nome, item.formas[0].x]), [['Lama', 0]]);
  certo(await m.op('regiao.apagar', { regiao }));
  assert.match(certo(await m.op('mapa.desfazer')).texto, /apagar 1 região/);
  assert.match(certo(await m.op('mapa.desfazer')).texto, /pôr 1 região/);
  assert.deepEqual((await cenaDe(m)).regioes, []);
  // O ponto de acesso: pôr, mudar e tirar se desfazem; tirar pelo desfazer desconecta quem estava nele.
  const arquitetura = certo(await m.op('arquitetura.salvar', { arquitetura: { nome: 'Teste', andares: [{ andar: 1, ramo: 'a', tipo: 'arquivo', dv: 6 }] } })).id;
  const ponto = certo(await m.op('net.ponto.criar', { cena, x: 350, y: 150, ponto: { nome: 'Terminal', arquitetura } })).ponto;
  certo(await m.op('net.ponto.editar', { ponto, nome: 'Cofre' }));
  assert.match(certo(await m.op('mapa.desfazer')).texto, /mudar 1 ponto de acesso/);
  assert.deepEqual((await cenaDe(m)).pontosNet.map(item => item.nome), ['Terminal']);
  certo(await m.op('net.ponto.apagar', { ponto }));
  tela.limpar();
  assert.match(certo(await m.op('mapa.desfazer')).texto, /apagar 1 ponto de acesso/);
  assert.ok(await tela.esperar(item => item.evento === 'net'), 'a tela recebe a NET');
  assert.deepEqual((await cenaDe(m)).pontosNet.map(item => item.id), [ponto]);
  certo(await m.op('net.conectar', { ponto, token: jax }));
  assert.equal((await cenaDe(m)).tokens.find(item => item.id === jax).naNet, true);
  // O pôr do ponto ainda está na pilha (debaixo do tirar desfeito): desfazer o tira e desconecta.
  assert.match(certo(await m.op('mapa.desfazer')).texto, /pôr 1 ponto de acesso/);
  assert.deepEqual((await cenaDe(m)).pontosNet, []);
  assert.equal((await cenaDe(m)).tokens.find(item => item.id === jax).naNet, undefined, 'quem estava conectado caiu fora');
  recusado(await m.op('mapa.desfazer', {}, ana.cookie), 409, /Nada para desfazer/);
});

test('o desfazer da névoa: a pincelada inteira (vários pedidos), revelar e cobrir tudo, ligar', async t => {
  const { m, cena } = await mesaPronta(t);
  const nevoa = async () => (await cenaDe(m)).nevoa;
  certo(await m.op('nevoa.ligar', { cena, ativa: true }));
  const traco = (x, gesto) => m.op('nevoa.traco', { cena, modo: 'revelar', r: 100, pontos: [{ x, y: 100 }], gesto });
  certo(await traco(100, 'a1'));
  const depoisDaPrimeira = await nevoa();
  // A segunda pincelada vai em dois pedidos (o mesmo gesto): um desfazer tira os dois.
  certo(await traco(300, 'b2'));
  certo(await traco(400, 'b2'));
  assert.equal((await nevoa()).tracos.length, 3);
  const tela = await m.ouvir();
  tela.limpar();
  assert.match(certo(await m.op('mapa.desfazer')).texto, /pintar a névoa/);
  assert.deepEqual(await nevoa(), depoisDaPrimeira, 'a pincelada inteira saiu');
  assert.ok(await tela.esperar(item => item.evento === 'cena'), 'a tela recebe a cena com a névoa');
  // Sem o gesto, cada pedido é um desfazer.
  certo(await traco(500));
  certo(await traco(600));
  certo(await m.op('mapa.desfazer'));
  assert.equal((await nevoa()).tracos.length, 2);
  certo(await m.op('mapa.desfazer'));
  assert.deepEqual(await nevoa(), depoisDaPrimeira);
  // Revelar tudo e cobrir tudo voltam ao que era.
  certo(await m.op('nevoa.tudo', { cena }));
  assert.match(certo(await m.op('mapa.desfazer')).texto, /revelar tudo/);
  assert.deepEqual(await nevoa(), depoisDaPrimeira);
  certo(await m.op('nevoa.limpar', { cena }));
  assert.match(certo(await m.op('mapa.desfazer')).texto, /cobrir tudo/);
  assert.deepEqual(await nevoa(), depoisDaPrimeira);
  // Ligar e desligar.
  certo(await m.op('nevoa.ligar', { cena, ativa: false }));
  assert.match(certo(await m.op('mapa.desfazer')).texto, /ligar ou desligar a névoa/);
  assert.equal((await nevoa()).ativa, true);
  // Ligar a que já está ligada não muda nada: não entra na pilha (o desfazer seguinte é o da primeira pincelada).
  certo(await m.op('nevoa.ligar', { cena, ativa: true }));
  assert.match(certo(await m.op('mapa.desfazer')).texto, /pintar a névoa/);
  assert.deepEqual((await nevoa()).tracos, []);
  // Revelar tudo com a névoa desligada a liga; o desfazer a deixa desligada de novo.
  certo(await m.op('nevoa.ligar', { cena, ativa: false }));
  certo(await m.op('nevoa.tudo', { cena }));
  certo(await m.op('mapa.desfazer'));
  assert.deepEqual(await nevoa(), { ativa: false, tracos: [] });
});

test('o desfazer da névoa que mudou por fora (a cena importada de novo) não volta', async t => {
  const { m } = await mesaPronta(t);
  const importar = substituir => m.op('cena.importar', { cena: { nome: 'Galpão', nevoa: true, origem: { mundo: 'teste', id: 'g1' } }, substituir });
  const cena = certo(await importar(false)).cena;
  certo(await m.op('cena.ativar', { cena }));
  certo(await m.op('nevoa.traco', { cena, modo: 'revelar', r: 100, pontos: [{ x: 100, y: 100 }], gesto: 'x' }));
  certo(await importar(true));
  recusado(await m.op('mapa.desfazer'), 409, /pintar a névoa.*mudou de novo/);
});

test('o desfazer fica guardado: no desfazer.json (não no mesa.json), e outro servidor com os mesmos dados desfaz', async t => {
  const { m, ana, cena, jax } = await mesaPronta(t);
  const regiao = certo(await m.op('regiao.criar', { cena, regiao: { nome: 'Lama', formas: [{ tipo: 'retangulo', x: 0, y: 0, w: 100, h: 100 }] } })).regiao;
  certo(await m.op('token.mover', { token: jax, x: 450, y: 150 }, ana.cookie));
  await m.mesa.tableApi.flush();
  const pasta = path.join(m.dados, 'mesa', 'morana');
  const guardado = JSON.parse(fs.readFileSync(path.join(pasta, 'desfazer.json'), 'utf8'));
  assert.deepEqual(Object.keys(guardado).sort(), ['conta:' + ana.conta.id, 'mestre'].sort());
  assert.equal(guardado.mestre.at(-1).lista, 'regioes');
  assert.equal('desfazer' in JSON.parse(fs.readFileSync(path.join(pasta, 'mesa.json'), 'utf8')), false, 'o mesa.json não leva');
  await m.mesa.fechar();
  const outro = await iniciar({ porta: 0, dados: m.dados, semente: false, silencioso: true, chave: true });
  try {
    const base = outro.url.replace('localhost', '127.0.0.1');
    const op = (tipo, corpo, cookie) => fetch(`${base}/api/mesa/op`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify({ tipo, ...corpo }) }).then(async r => ({ status: r.status, json: await r.json() }));
    const estado = cookie => fetch(`${base}/api/mesa/estado`, { headers: cookie ? { Cookie: cookie } : {} }).then(r => r.json());
    const depois = await op('mapa.desfazer', {}, ana.cookie);
    assert.equal(depois.status, 200, JSON.stringify(depois.json));
    assert.deepEqual((await estado()).cena.tokens.filter(item => item.id === jax).map(item => [item.x, item.y]), [[150, 150]], 'a Ana desfaz o passo de antes de reiniciar');
    assert.match((await op('mapa.desfazer', {})).json.resultado.texto, /pôr 1 região/);
    assert.deepEqual((await estado()).cena.regioes.filter(item => item.id === regiao), []);
    // A cena apagada leva o que se desfaria nela.
    const nova = (await op('cena.criar', { nome: 'Outra' })).json.resultado.cena;
    await op('regiao.criar', { cena: nova, regiao: { nome: 'X', formas: [{ tipo: 'retangulo', x: 0, y: 0, w: 100, h: 100 }] } });
    await op('cena.apagar', { cena: nova });
    await outro.tableApi.flush();
    const restou = JSON.parse(fs.readFileSync(path.join(pasta, 'desfazer.json'), 'utf8'));
    assert.ok(Object.values(restou).flat().every(acao => acao.cena !== nova), 'nada da cena apagada');
  } finally { await outro.fechar(); }
});

test('o desfazer.json estragado (uma lista no lugar do objeto) começa uma pilha nova, que fica guardada', async t => {
  const { m, cena } = await mesaPronta(t);
  await m.mesa.tableApi.flush();
  await m.mesa.fechar();
  const pasta = path.join(m.dados, 'mesa', 'morana');
  fs.writeFileSync(path.join(pasta, 'desfazer.json'), JSON.stringify([{ cena, lista: 'tokens' }]));
  const outro = await iniciar({ porta: 0, dados: m.dados, semente: false, silencioso: true, chave: true });
  try {
    const base = outro.url.replace('localhost', '127.0.0.1');
    const op = (tipo, corpo) => fetch(`${base}/api/mesa/op`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo, ...corpo }) }).then(async r => ({ status: r.status, json: await r.json() }));
    assert.equal((await op('mapa.desfazer', {})).status, 409, 'a lista estragada não vale como pilha');
    assert.equal((await op('regiao.criar', { cena, regiao: { nome: 'Lama', formas: [{ tipo: 'retangulo', x: 0, y: 0, w: 100, h: 100 }] } })).status, 200);
    await outro.tableApi.flush();
    const guardado = JSON.parse(fs.readFileSync(path.join(pasta, 'desfazer.json'), 'utf8'));
    assert.equal(Array.isArray(guardado), false);
    assert.equal(guardado.mestre.at(-1).lista, 'regioes');
  } finally { await outro.fechar(); }
});

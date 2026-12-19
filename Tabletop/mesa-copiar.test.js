// Testes do Copiar para ▸ outra campanha (a onda 4 da rodada 2): a cena e a ficha de NPC do mestre viram uma cópia
// independente na outra campanha do mestre, com ids novos, o estado de jogo zerado e as imagens em bytes. Os personagens
// dos jogadores, o desenho do jogador e a névoa pintada ficam. A original não muda, e nada grava nas fichas (o canário).
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 7)]);
const png2 = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 9)]);
const certo = resposta => { assert.equal(resposta.status, 200, resposta.text); return resposta.json.resultado; };
// As fichas dos personagens no disco (a pasta inteira, com as subpastas): o caminho e o hash de cada arquivo.
const fichasNoDisco = dados => {
  const raiz = path.join(dados, 'personagens');
  const lista = pasta => (fs.existsSync(pasta) ? fs.readdirSync(pasta, { withFileTypes: true }) : []).flatMap(item => (item.isDirectory() ? lista(path.join(pasta, item.name)) : [path.join(pasta, item.name)]));
  const arquivos = lista(raiz).sort();
  assert.ok(arquivos.length >= 2, 'as fichas da Ana e do Bruno estão no disco');
  return Object.fromEntries(arquivos.map(arquivo => [path.relative(raiz, arquivo), crypto.createHash('md5').update(fs.readFileSync(arquivo)).digest('hex')]));
};

async function preparar(t) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const mapa = (await m.pedir('/api/mesa/midia', { method: 'POST', body: png, type: 'image/png' })).json.midia;
  const rosto = (await m.pedir('/api/mesa/midia', { method: 'POST', body: png2, type: 'image/png' })).json.midia;
  const ids = await cenaComTokens(m, ana, bruno, { imagem: mapa, nevoa: true });
  await m.op('nevoa.traco', { cena: ids.cena, modo: 'revelar', r: 300, pontos: [{ x: 950, y: 750 }] });
  // O capanga levou um tiro; a ficha do mestre (com rosto) entra como token; um desenho do mestre e um da Ana.
  certo(await m.op('token.editar', { token: ids.capanga, hp: { atual: 3 } }));
  const sato = certo(await m.op('npc.salvar', { npc: { nome: 'Sato', hp: 35, stats: { REF: 7, MOVE: 5 }, midia: rosto } })).id;
  const tokSato = certo(await m.op('token.criar', { cena: ids.cena, npc: sato, x: 600, y: 600 })).token;
  certo(await m.op('desenho.criar', { cena: ids.cena, desenho: { tipo: 'circulo', x: 800, y: 600, dist: 300 } }));
  certo(await m.op('desenho.criar', { cena: ids.cena, desenho: { tipo: 'circulo', x: 300, y: 300, dist: 200 } }, ana.cookie));
  const outra = (await m.pedir('/api/campanhas', { method: 'POST', body: { nome: 'Corpo e Alma' } })).json.campanha.id;
  return { m, ana, bruno, mapa, rosto, sato, tokSato, outra, ...ids };
}

test('Copiar para ▸ outra campanha: a cena vai sem os personagens, com ids novos, o estado zerado e as imagens; a original não muda', async t => {
  const { m, mapa, rosto, sato, outra, cena, jax, nyx, capanga, tokSato } = await preparar(t);
  const antes = (await m.pedir('/api/mesa/estado')).json.cena;
  const fichas = fichasNoDisco(m.dados);
  const feito = certo(await m.op('cena.copiarPara', { cena, para: outra }));
  assert.equal(feito.campanha, outra);
  assert.deepEqual(feito.fora, { personagens: 2, musica: 0, net: 0, diario: 0 });
  // A original igual, e as fichas também (o canário: nada da cópia grava em personagens/*.json).
  assert.deepEqual((await m.pedir('/api/mesa/estado')).json.cena, antes);
  assert.deepEqual(fichasNoDisco(m.dados), fichas);
  // A cópia é a cena da outra campanha (a primeira de lá vira a ativa).
  const copia = (await m.pedir(`/api/mesa/estado?campanha=${outra}`)).json.cena;
  assert.equal(copia.id, feito.cena);
  assert.notEqual(copia.id, cena);
  assert.equal(copia.nome, antes.nome);
  assert.deepEqual(copia.nevoa, { ativa: true, tracos: [] }, 'a névoa liga, sem o que o mestre revelou');
  const nomes = copia.tokens.map(token => token.nome).sort();
  assert.deepEqual(nomes, antes.tokens.filter(token => ![jax, nyx].includes(token.id)).map(token => token.nome).sort(), 'os personagens ficam');
  const velhos = new Set([...antes.tokens.map(token => token.id), ...antes.desenhos.map(desenho => desenho.id)]);
  assert.ok([...copia.tokens, ...copia.desenhos].every(item => !velhos.has(item.id)), 'ids novos');
  const capangaAntes = antes.tokens.find(token => token.id === capanga);
  const capangaCopia = copia.tokens.find(token => token.nome === capangaAntes.nome);
  assert.equal(capangaAntes.hp.atual, 3);
  assert.equal(capangaCopia.hp.atual, capangaCopia.hp.max, 'o HP volta ao cheio');
  assert.equal(copia.desenhos.length, 1, 'o desenho da Ana fica; o do mestre vai');
  // As imagens existem na outra campanha: o mapa e o rosto do Sato.
  assert.ok(copia.imagem.includes(mapa) && copia.imagem.includes(`campanha=${outra}`));
  assert.equal((await m.pedir(copia.imagem)).status, 200);
  const satoCopia = copia.tokens.find(token => token.nome === antes.tokens.find(token => token.id === tokSato).nome);
  assert.ok(satoCopia, 'o Sato foi');
  // A ficha do Sato foi junto, com id novo e o rosto, e o token aponta para ela.
  const meus = (await m.pedir(`/api/mesa/estado?campanha=${outra}`)).json.meusNpcs;
  const fichaCopiada = meus.find(npc => npc.nome === 'Sato');
  assert.ok(fichaCopiada, `a ficha do Sato está na outra campanha (${JSON.stringify(meus.map(npc => npc.nome))})`);
  assert.notEqual(fichaCopiada.id, sato);
  assert.equal(fichaCopiada.midia, rosto);
  assert.equal(satoCopia.npc, fichaCopiada.id, 'o token do Sato aponta para a ficha copiada, não para a da Morana');
  assert.equal(capangaCopia.npc, capangaAntes.npc, 'a ficha da wiki vale nas duas: o capanga continua nela');
  assert.ok(fs.existsSync(path.join(m.dados, 'mesa', outra, 'midia', rosto)), 'o rosto em bytes na pasta da outra campanha');
  // Copiar de novo não duplica a ficha.
  certo(await m.op('cena.copiarPara', { cena, para: outra }));
  const depois = (await m.pedir(`/api/mesa/estado?campanha=${outra}`)).json;
  assert.equal(depois.meusNpcs.filter(npc => npc.nome === 'Sato').length, 1);
  assert.equal(depois.cenas.length, 2);
});

test('Copiar para ▸: só o mestre, só para outra campanha dele; a ficha de NPC vai sozinha, sem duplicar', async t => {
  const { m, ana, sato, outra, cena } = await preparar(t);
  assert.equal((await m.op('cena.copiarPara', { cena, para: outra }, ana.cookie)).status, 403);
  assert.equal((await m.op('cena.copiarPara', { cena, para: 'nao-existe' })).status, 404);
  const propria = (await m.pedir('/api/mesa/estado')).json;
  assert.equal((await m.op('cena.copiarPara', { cena, para: propria.campanha.id })).status, 404, 'a própria campanha não');
  const ficha = certo(await m.op('npc.copiarPara', { id: sato, para: outra }));
  const outraVez = certo(await m.op('npc.copiarPara', { id: sato, para: outra }));
  assert.equal(outraVez.id, ficha.id, 'a segunda cópia é a mesma ficha');
  assert.equal((await m.op('npc.copiarPara', { id: 'mooks:0', para: outra })).status, 404, 'a ficha da wiki já vale em todas');
  const dela = (await m.pedir(`/api/mesa/estado?campanha=${outra}`)).json.meusNpcs;
  assert.deepEqual(dela.map(npc => npc.nome), ['Sato']);
});

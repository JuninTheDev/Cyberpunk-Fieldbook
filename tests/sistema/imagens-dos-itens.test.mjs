import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { ARQUIVO, familiasDoCatalogo, moduloDasFamilias } from '../../foundry-sistema/build/familias.mjs';
import { htmlDaGrade, htmlDoPainel, modeloDaGrade, siglasDaMunicao } from '../../foundry-sistema/scripts/compartilhado/grade-ui.mjs';
import { familiaDoItem, familiaPeloTipo, imagemDoItem } from '../../foundry-sistema/scripts/compartilhado/imagens-dos-itens.mjs';
import { lugaresDoConteiner, lugaresDoPersonagem, tamanhoDoItem } from '../../foundry-sistema/scripts/compartilhado/regras-grade.mjs';

const raiz = new URL('../../foundry-sistema/', import.meta.url);
const catalogo = JSON.parse(fs.readFileSync(new URL('dados/catalogo.json', raiz), 'utf8')).itens;
const figuras = new Set(fs.readdirSync(new URL('icones/itens/', raiz)).filter(nome => nome.endsWith('.webp')).map(nome => nome.slice(0, -5)));
const noLugar = (lugar, x = 0, y = 0, girado = false) => ({ lugar, x, y, girado, rev: 1 });
const LUGARES = lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, mochila: 'P' });

test('C145: cada item do catálogo que ocupa lugar na grade tem uma família, com a figura no disco, e nenhuma figura sobra; a tabela é a do build', () => {
  const usadas = new Set();
  for (const [id, item] of Object.entries(catalogo)) {
    const familia = familiaDoItem({ catalogo: id, ...item });
    if (!tamanhoDoItem({ catalogo: id, ...item })) continue;
    assert.ok(familia && figuras.has(familia), `${id}: ${familia}`);
    usadas.add(familia);
  }
  // As do tipo, sem catálogo (o item feito à mão), também estão no disco.
  for (const [type, tipos] of Object.entries({ arma: ['medPistol', 'lightMelee', 'rocketLauncher'], municao: ['', 'rifle', 'grenade'], armadura: [''], droga: [''], equipamento: [''], roupa: [''], programa: [''], cyberware: [''], cyberdeck: [''], upgrade: [''] })) {
    for (const tipo of tipos) assert.ok(figuras.has(familiaPeloTipo({ type, system: { tipo } })), `${type} ${tipo}`);
  }
  assert.equal(familiaPeloTipo({ type: 'arma', system: {} }), null);
  assert.ok(usadas.size > 80, String(usadas.size));
  const tabela = familiasDoCatalogo(catalogo, familiaPeloTipo);
  assert.deepEqual([...figuras].filter(figura => !tabela[figura]), []);
  assert.equal(fs.readFileSync(ARQUIVO, 'utf8').replace(/\r\n/g, '\n'), moduloDasFamilias(tabela), 'rode node build/familias.mjs');
});

test('C145: as famílias certas: a arma pelo tipo e a exceção pelo nome, a munição pelo calibre, o equipamento pelo nome', () => {
  const doCatalogo = id => familiaDoItem({ catalogo: id, ...catalogo[id] });
  assert.deepEqual(['core_weapons:heavy-pistol', 'core_weapons:assault-rifle', 'core_weapons:flamethrower', 'core_weapons:combat-knife', 'core_weapons:baseball-bat', 'core_ammo:rifle-basic', 'core_ammo:heavy-pistol-basic',
    'core_ammo:grenade-flashbang', 'core_ammo:grenade-armor-piercing', 'core_armor:light-armorjack-head', 'core_armor:light-armorjack-body', 'core_drugs:speedheal', 'core_drugs:boost', 'core_gear:computer', 'core_gear:carryall'].map(doCatalogo),
  ['pistola-pesada', 'rifle-de-assalto', 'lanca-chamas', 'faca', 'taco', 'balas-de-rifle', 'balas-de-pistola', 'granada-cilindrica', 'granada', 'capacete', 'colete-leve', 'injetor', 'comprimidos', 'computador', 'mochila']);
});

test('C145: a figura que o mestre escolheu fica; o ícone neon do tipo (ou nenhum) dá lugar à da família', () => {
  const pistola = { catalogo: 'core_weapons:heavy-pistol', ...catalogo['core_weapons:heavy-pistol'] };
  assert.equal(imagemDoItem({ ...pistola, img: '' }, 'pasta'), 'pasta/pistola-pesada.webp');
  assert.equal(imagemDoItem({ ...pistola, img: 'systems/cpr-fieldbook/icones/neon/arma.svg' }, 'pasta'), 'pasta/pistola-pesada.webp');
  assert.equal(imagemDoItem({ ...pistola, img: 'worlds/mesa/minha-arma.png' }, 'pasta'), 'worlds/mesa/minha-arma.png');
});

test('C144: as siglas da munição no quadrado: o calibre e a variante, do tipo e do nome; a básica, a granada e o que não é munição', () => {
  const sigla = id => Object.values(siglasDaMunicao({ catalogo: id, ...catalogo[id] }));
  assert.deepEqual(sigla('core_ammo:heavy-pistol-armor-piercing'), ['HP', 'AP']);
  assert.deepEqual(sigla('core_ammo:rifle-basic'), ['RIF', '']);
  assert.deepEqual(sigla('core_ammo:shotgun-shell-incendiary'), ['SH', 'INC']);
  assert.deepEqual(sigla('core_ammo:grenade-flashbang'), ['', 'FLSH']);
  assert.deepEqual(sigla('armas-2077:smart-melhorada-rifle'), ['RIF', 'SMT+']);
  assert.deepEqual(sigla('core_weapons:assault-rifle'), ['', '']);
  // A wiki manda o calibre no compat; a variante que a tabela não tem sai das primeiras letras, sem marcação.
  assert.deepEqual(Object.values(siglasDaMunicao({ tipo: 'municao', name: 'Balas (<b>x!)', compat: { calibre: 'rifle' } })), ['RIF', 'BX']);
});

test('C144: o cartão: as marcas por cima da figura, a barra do pente (tracejada, vazia), o item girado e a arma em pé que deita no encaixe', () => {
  const itens = [
    { id: 'ap', name: 'Rifle (Armor-Piercing)', type: 'municao', system: { tipo: 'rifle' }, qtd: 10, grade: noLugar('cinto', 0, 0), img: 'a.webp' },
    { id: 'smg', name: 'SMG', type: 'arma', qtd: 1, grade: noLugar('mochila', 0, 0), tamanho: { l: 2, a: 2 }, detalhe: { pente: { atual: 6, max: 30 } } },
    { id: 'vazia', name: 'Vazia', type: 'arma', qtd: 1, grade: noLugar('mochila', 2, 0), tamanho: { l: 2, a: 1 }, detalhe: { pente: { atual: 0, max: 8 } } },
    { id: 'faca', name: 'Faca', type: 'arma', qtd: 1, grade: noLugar('mochila', 0, 2, true), tamanho: { l: 1, a: 2 } },
    { id: 'espada', name: 'Espada', type: 'arma', qtd: 1, grade: noLugar('costas'), tamanho: { l: 1, a: 3 } },
    { id: 'pistola', name: 'Pistola', type: 'arma', qtd: 1, grade: noLugar('coldre'), tamanho: { l: 2, a: 1 } }
  ];
  const html = htmlDaGrade(modeloDaGrade(LUGARES, itens));
  const botao = id => html.match(new RegExp(`<button[^>]*data-item-id="${id}".*?</button>`))[0];
  assert.match(botao('ap'), /<span class="qtd">10<\/span><span class="calibre" aria-hidden="true">RIF<\/span><span class="variante" aria-hidden="true">AP<\/span><\/button>$/);
  assert.match(botao('smg'), /<span class="carga" style="--cheio: 20%" aria-hidden="true"><b>6\/30<\/b><\/span><\/button>$/);
  assert.match(botao('vazia'), /<span class="carga vazia" style="--cheio: 0%" aria-hidden="true"><b>0\/8<\/b><\/span>/);
  assert.match(botao('faca'), /data-tipo="arma" data-girado>/);
  assert.match(botao('espada'), /data-tipo="arma" data-deitar>/);
  for (const id of ['ap', 'smg', 'vazia', 'pistola']) assert.doesNotMatch(botao(id), /data-girado|data-deitar/);
  // A folha do escolhido mostra a figura.
  assert.match(htmlDoPainel({ ...itens[0] }), /<span class="grade-painel-figura"><img src="a\.webp" alt=""><\/span>/);
  assert.doesNotMatch(htmlDoPainel({ ...itens[1] }), /grade-painel-figura/);
});

test('C146: a página: o que está com o personagem numa coluna e o guardado noutra, cada lugar com a ocupação na barra; o contêiner, numa só, sem grupo', () => {
  const lugares = lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, mochila: 'P', veiculos: [{ id: 'carro', nome: 'Compact Groundcar' }] });
  const html = htmlDaGrade(modeloDaGrade(lugares, [{ id: 'pc', name: 'PC', type: 'equipamento', qtd: 1, grade: noLugar('mochila'), tamanho: { l: 2, a: 2 } }]));
  const coluna = nome => [...html.split('data-grupo="' + nome + '" role="group"')[1].split('class="grade-grades"')[0].split('grade-organizar')[0].matchAll(/data-lugar="([^"]+)"/g)].map(([, id]) => id);
  assert.deepEqual(coluna('comigo'), ['bolsos', 'cinto', 'mochila']);
  assert.deepEqual(coluna('guardado'), lugares.filter(lugar => lugar.id === 'esconderijo' || lugar.id.startsWith('veiculo:')).map(lugar => lugar.id));
  assert.ok(coluna('guardado').length === 2);
  assert.match(html, /<div class="grade-bloco" style="--ocupado: 25%"><span class="rotulo">Mochila/);
  const conteiner = htmlDaGrade(modeloDaGrade(lugaresDoConteiner({ l: 4, a: 3 }), []));
  assert.match(conteiner, /<div class="grade-grades"><div class="grade-bloco"/);
  assert.doesNotMatch(conteiner, /data-grupo/);
});

// A arma do cyberware aberta ocupa a mão do braço dela (o C150; a decisão do mestre de 2026-12-15).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { armasAbertas, ARMAS_QUE_OCUPAM_A_MAO, ladoDaArma, ocupaAMao, ondeAbrir } from '../../foundry-sistema/scripts/regras-armas-abertas.mjs';
import { maosLivres, maosParaAgarrar } from '../../foundry-sistema/scripts/regras.mjs';
import { arrumar, conferirLugar, lugaresDoPersonagem } from '../../foundry-sistema/scripts/compartilhado/regras-grade.mjs';
import { planoDeEmpunhar } from '../../foundry-sistema/scripts/compartilhado/planos-da-grade.mjs';
import { htmlDaGrade, modeloDaGrade } from '../../foundry-sistema/scripts/compartilhado/grade-ui.mjs';
import { itemNaRegra, lugaresDoAtor } from '../../foundry-sistema/scripts/regras-grade-ator.mjs';

const ler = arquivo => fs.readFileSync(new URL(`../../${arquivo}`, import.meta.url), 'utf8');
const mantis = (mais = {}, system = {}) => ({ id: 'mantis', name: 'Mantis Blade', type: 'cyberware', catalogo: 'cyberware-2077:mantis-blade', aberta: true, system: { instalado: true, tipo: 'cyberArm', lado: 'braco-direito', instaladoEm: '', ...system }, ...mais });
const pistola = (id = 'pistola', grade = null) => ({ id, name: id, type: 'arma', catalogo: '', system: { tipo: 'medPistol', maos: 1, aDistancia: true }, grade });
const rifle = { id: 'rifle', name: 'rifle', type: 'arma', catalogo: '', system: { tipo: 'assaultRifle', maos: 2, aDistancia: true }, grade: null };
const naMao = mao => ({ lugar: `corpo:mao${mao}`, x: 0, y: 0, girado: false });

test('só as armas que a regra diz ocupam a mão; as garras, o Monowire e a Gorilla Arm não', () => {
  const catalogo = JSON.parse(ler('foundry-sistema/dados/catalogo.json')).itens;
  for (const [id, nome] of Object.entries(ARMAS_QUE_OCUPAM_A_MAO)) {
    assert.equal(catalogo[id]?.name, nome);
    assert.equal(catalogo[id].system.arma.ataca, true);
    assert.equal(ocupaAMao({ type: 'cyberware', catalogo: id, name: 'outro nome' }), true);
  }
  // Todo cyberware que é arma e cujo texto diz que a mão não segura nada está na lista, e nenhum outro.
  const diz = Object.entries(catalogo).filter(([, item]) => item.type === 'cyberware' && item.system.arma?.ataca
    && /Can't hold\s+anything\s+with\s+this\s+hand|a mão desse braço não segura nada/.test(JSON.stringify(item.system).replace(/\\n/g, ' '))).map(([id]) => id);
  assert.deepEqual(diz.sort(), Object.keys(ARMAS_QUE_OCUPAM_A_MAO).sort());
  for (const id of ['core_cyberware:wolvers', 'cyberware-2077:monowire', 'cyberware-2077:gorilla-arm']) assert.equal(ocupaAMao({ type: 'cyberware', catalogo: id, name: catalogo[id].name }), false);
  assert.equal(ocupaAMao({ type: 'cyberware', catalogo: '', name: 'Popup Shotgun' }), true, 'feita à mão, pelo nome');
  assert.equal(ocupaAMao({ type: 'arma', catalogo: 'cyberware-2077:mantis-blade', name: 'Mantis Blade' }), false);
});

test('a aberta conta uma mão; a fechada, a tirada e a que não ocupa, nenhuma', () => {
  assert.deepEqual(armasAbertas([mantis()]), [{ id: 'mantis', nome: 'Mantis Blade', mao: 'corpo:maoPrincipal' }]);
  assert.deepEqual(armasAbertas([mantis({ aberta: false }), mantis({}, { instalado: false }), mantis({ catalogo: 'core_cyberware:wolvers' })]), []);
  assert.equal(armasAbertas([mantis({}, { lado: '' })])[0].mao, '', 'sem o lado, conta sem dizer a mão');
  assert.equal(maosLivres({ abertas: 1 }), 1);
  assert.equal(maosLivres({ abertas: 1, armas: [{ equipada: true, maos: 1 }] }), 0);
  assert.equal(maosParaAgarrar({ abertas: 2 }), 0);
});

test('o braço: o do cyberbraço onde ela está vale antes do dela', () => {
  const braco = { id: 'braco', type: 'cyberware', name: 'Cyberarm', system: { instalado: true, fundacional: true, tipo: 'cyberArm', lado: 'braco-esquerdo' } };
  const dentro = mantis({}, { instaladoEm: 'braco' });
  assert.equal(ladoDaArma(dentro, [braco, dentro]), 'braco-esquerdo');
  assert.equal(ladoDaArma(dentro, [{ ...braco, system: { ...braco.system, lado: '' } }, dentro]), 'braco-direito');
  assert.equal(ladoDaArma(mantis({}, { lado: '' }), []), '');
  assert.equal(armasAbertas([braco, dentro])[0].mao, 'corpo:maoSecundaria');
});

test('abrir: com o braço escolhido, só se a mão dele está livre; sem ele, na mão livre, a secundária primeiro', () => {
  const fechada = mantis({ aberta: false });
  assert.deepEqual(ondeAbrir(fechada, [fechada], { 'corpo:maoSecundaria': 'Faca' }), { lado: 'braco-direito', motivo: '' });
  assert.match(ondeAbrir(fechada, [fechada], { 'corpo:maoPrincipal': 'Faca' }).motivo, /está com Faca/);
  const semLado = mantis({ aberta: false }, { lado: '' });
  assert.equal(ondeAbrir(semLado, [semLado], {}).lado, 'braco-esquerdo');
  assert.equal(ondeAbrir(semLado, [semLado], { 'corpo:maoSecundaria': 'Faca' }).lado, 'braco-direito');
  assert.match(ondeAbrir(semLado, [semLado], { 'corpo:maoSecundaria': 'Faca', 'corpo:maoPrincipal': 'Faca' }).motivo, /duas mãos estão ocupadas/);
});

test('na grade, a mão da arma aberta recusa outra, com o motivo; a outra mão aceita; a de duas mãos não vai', () => {
  const ator = { _source: { type: 'personagem', system: { moradia: {} } }, system: {} };
  const lugares = lugaresDoAtor(ator, [mantis()]);
  assert.deepEqual(lugares.find(lugar => lugar.id === 'corpo:maoPrincipal').aberta, { id: 'mantis', nome: 'Mantis Blade' });
  assert.equal(conferirLugar(lugares, [], pistola(), naMao('Principal')), 'Mão principal: Mantis Blade está aberta nesse braço. Feche antes (não gasta Ação).');
  assert.equal(conferirLugar(lugares, [], pistola(), naMao('Secundaria')), null);
  for (const mao of ['Principal', 'Secundaria']) assert.match(conferirLugar(lugares, [], rifle, naMao(mao)), /Mantis Blade está aberta/);
  assert.equal(conferirLugar(lugares, [], pistola(), { lugar: 'coldre', x: 0, y: 0 }), null);
  assert.equal(lugaresDoAtor(ator, [mantis({ aberta: false })]).some(lugar => lugar.aberta), false);
  // O equipar por outro caminho arruma na mão que sobrou.
  assert.equal(arrumar([{ ...pistola(), uso: 'equipado' }], lugares).pistola.lugar, 'corpo:maoSecundaria');
});

test('empunhar trocando: a mão da arma aberta não troca; com as duas abertas, o motivo', () => {
  const lugares = lugaresDoPersonagem({ abertas: { 'corpo:maoPrincipal': { id: 'mantis', nome: 'Mantis Blade' } } });
  const naOutra = pistola('velha', naMao('Secundaria')), nova = pistola('nova', { lugar: 'coldre', x: 0, y: 0, girado: false });
  const plano = planoDeEmpunhar(nova, [naOutra, nova], lugares);
  assert.deepEqual(plano.grades, { nova: naMao('Secundaria'), velha: { lugar: 'coldre', x: 0, y: 0, girado: false } });
  assert.match(planoDeEmpunhar({ ...rifle, grade: { lugar: 'costas', x: 0, y: 0 } }, [naOutra], lugares).motivo, /Mantis Blade está aberta/);
});

test('a tela: o encaixe diz a arma aberta, e o Fechar só com quem feche', () => {
  const lugares = lugaresDoPersonagem({ abertas: { 'corpo:maoPrincipal': { id: 'mantis', nome: 'Mantis <b>' } } });
  const com = htmlDaGrade(modeloDaGrade(lugares, []), { fechar: true });
  assert.match(com, /data-lugar="corpo:maoPrincipal"><span class="rotulo">Mão principal<\/span><span class="aberta"><b>Mantis &lt;b&gt;<\/b><button type="button" data-fechar-arma="mantis"/);
  assert.equal((com.match(/com-aberta/g) ?? []).length, 1);
  assert.doesNotMatch(htmlDaGrade(modeloDaGrade(lugares, [])), /data-fechar-arma/);
  assert.doesNotMatch(htmlDaGrade(modeloDaGrade(lugares, []), { fechar: true, editavel: false }), /data-fechar-arma/);
});

test('o item na regra traz a flag aberta', () => {
  const item = { _id: 'm', type: 'cyberware', name: 'Mantis Blade', system: { instalado: true }, flags: { 'cpr-fieldbook': { catalogo: 'cyberware-2077:mantis-blade', aberta: true } } };
  assert.equal(itemNaRegra(item).aberta, true);
  assert.equal('aberta' in itemNaRegra({ ...item, flags: {} }), false);
});

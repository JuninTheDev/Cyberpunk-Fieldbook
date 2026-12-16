import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { destinoDoPonto, htmlDaGrade, htmlDoPainel, modeloDaGrade, moverCursor, ocupacaoDoLugar } from '../../foundry-sistema/scripts/compartilhado/grade-ui.mjs';
import { lugaresDoConteiner, lugaresDoPersonagem } from '../../foundry-sistema/scripts/compartilhado/regras-grade.mjs';

const catalogo = JSON.parse(fs.readFileSync(new URL('../../foundry-sistema/dados/catalogo.json', import.meta.url), 'utf8')).itens;
const doCatalogo = (id, extra = {}) => ({ id, catalogo: id, ...structuredClone(catalogo[id]), ...extra });
const noLugar = (lugar, x = 0, y = 0, girado = false) => ({ lugar, x, y, girado, rev: 1 });
const LUGARES = lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, mochila: 'P' });
const porId = modelo => Object.fromEntries(modelo.map(lugar => [lugar.id, lugar]));

test('C109: o modelo da tela: o fuzil nas duas mãos (a secundária mostra o par), a armadura inteira, a lista e a grade com o tamanho girado', () => {
  const itens = [
    doCatalogo('core_weapons:assault-rifle', { id: 'rifle', grade: noLugar('corpo:maoPrincipal') }),
    doCatalogo('core_armor:bodyweight-suit', { id: 'traje', grade: noLugar('corpo:tronco') }),
    doCatalogo('core_gear:agent', { id: 'agent', grade: noLugar('corpo:emUso') }),
    doCatalogo('core_weapons:light-melee', { id: 'faca', grade: noLugar('cinto', 2, 0, true) }),
    doCatalogo('core_gear:computer', { id: 'pc', grade: noLugar('mochila', 1, 2) }),
    doCatalogo('core_gear:tech-bag', { id: 'perdida', grade: { ...noLugar('organizar'), uso: 'guardado' } }),
    doCatalogo('core_gear:flashlight', { id: 'semLugar' }),
    { id: 'lesao', name: 'Costela', type: 'lesao', system: {}, grade: noLugar('bolsos') }
  ];
  const m = porId(modeloDaGrade(LUGARES, itens));
  assert.equal(m['corpo:maoPrincipal'].item.id, 'rifle');
  assert.equal(m['corpo:maoPrincipal'].deOutro, false);
  assert.equal(m['corpo:maoSecundaria'].item.id, 'rifle');
  assert.equal(m['corpo:maoSecundaria'].deOutro, true);
  assert.equal(m['corpo:cabeca'].item.id, 'traje');
  assert.equal(m['corpo:cabeca'].deOutro, true);
  assert.equal(m['corpo:tronco'].deOutro, false);
  assert.equal(m.coldre.item, null);
  assert.deepEqual(m['corpo:emUso'].itens.map(item => item.id), ['agent']);
  assert.deepEqual(m.organizar.itens.map(item => item.id), ['perdida']);
  assert.deepEqual(m.cinto.itens.map(({ id, l, a }) => [id, l, a]), [['faca', 2, 1]]);
  assert.deepEqual(m.mochila.itens.map(({ id, l, a }) => [id, l, a]), [['pc', 2, 2]]);
  // O sem lugar e o que não ocupa lugar ficam de fora.
  assert.deepEqual(Object.values(m).flatMap(lugar => lugar.itens ?? (lugar.item ? [lugar.item] : [])).map(item => item.id).sort(), ['agent', 'faca', 'pc', 'perdida', 'rifle', 'rifle', 'traje', 'traje'].sort());
  // Com BODY 8, a espada de duas mãos fica numa só.
  const espada = doCatalogo('core_weapons:sword', { id: 'espada', grade: noLugar('corpo:maoPrincipal') });
  assert.equal(porId(modeloDaGrade(LUGARES, [espada], { body: 8 }))['corpo:maoSecundaria'].item, null);
  assert.equal(porId(modeloDaGrade(LUGARES, [espada], { body: 4 }))['corpo:maoSecundaria'].item.id, 'espada');
});

test('C109: o HTML da tela: cada lugar com o data-lugar, o item na grade pela coluna e pela linha, o nome escapado e a quantidade', () => {
  const itens = [
    { ...doCatalogo('core_gear:computer', { id: 'pc', grade: noLugar('mochila', 1, 2) }), name: '<b>PC</b> "do Rato"', img: 'icones/pc.svg' },
    { id: 'balas', name: 'Balas', type: 'municao', system: { tipo: 'rifle' }, qtd: 20, grade: noLugar('cinto', 3, 0), img: '' },
    doCatalogo('core_weapons:assault-rifle', { id: 'rifle', name: 'Rifle', grade: noLugar('corpo:maoPrincipal') }),
    doCatalogo('core_gear:tech-bag', { id: 'perdida', name: 'Bolsa', grade: { ...noLugar('organizar'), uso: 'carregando' } })
  ];
  const html = htmlDaGrade(modeloDaGrade(LUGARES, itens), { editavel: true, selecionado: 'balas', organizar: 1 });
  for (const lugar of LUGARES) assert.ok(html.includes(`data-lugar="${lugar.id}"`), lugar.id);
  assert.match(html, /data-lugar="mochila" style="--l: 4; --a: 4"/);
  assert.match(html, /data-item-id="pc" style="grid-column: 2 \/ span 2; grid-row: 3 \/ span 2"/);
  // O nome aparece no item largo (dois quadrados ou mais); o de um quadrado mostra só a imagem.
  assert.match(html, /class="grade-item largo" data-item-id="pc"/);
  assert.doesNotMatch(html, /class="grade-item largo[^"]*" data-item-id="balas"/);
  assert.match(html, /data-item-id="balas"[^>]*style="grid-column: 4 \/ span 1; grid-row: 1 \/ span 1"/);
  assert.ok(!html.includes('<b>PC</b>'));
  assert.ok(html.includes('&lt;b&gt;PC&lt;/b&gt; &quot;do Rato&quot;'));
  assert.match(html, /<img src="icones\/pc.svg"/);
  assert.match(html, /class="grade-item selecionado" data-item-id="balas"/);
  assert.match(html, /aria-label="Balas \(20\)"/);
  assert.match(html, /<span class="qtd">20<\/span>/);
  // O pendente (a wiki, o C112): só os itens pedidos.
  assert.doesNotMatch(html, /pendente/);
  const comPendente = htmlDaGrade(modeloDaGrade(LUGARES, itens), { editavel: true, pendentes: new Set(['balas', 'sumiu']) });
  assert.match(comPendente, /class="grade-item pendente" data-item-id="balas"/);
  assert.equal(comPendente.match(/ pendente"/g).length, 1);
  assert.match(htmlDaGrade(modeloDaGrade(LUGARES, itens), { pendentes: ['pc'] }), /class="grade-item largo pendente" data-item-id="pc"/);
  // A dica do navegador só a pedido (a wiki, o C110; o Foundry tem a dele).
  assert.doesNotMatch(html, / title=/);
  assert.match(htmlDaGrade(modeloDaGrade(LUGARES, itens), { editavel: false, titulo: true }), /data-item-id="balas"[^>]* title="Balas \(20\)"/);
  // A mão secundária mostra o par (não é outro botão do mesmo item).
  assert.equal(html.match(/data-item-id="rifle"/g).length, 2);
  assert.match(html, /<span class="par" data-item-id="rifle">Rifle<\/span>/);
  assert.match(html, /class="grade-organizar com-itens"/);
  assert.match(html, /class="grade-inventario editavel"/);
  // O contêiner (só o Conteúdo): sem a coluna do corpo, numa coluna só.
  const doConteiner = htmlDaGrade(modeloDaGrade(lugaresDoConteiner({ l: 4, a: 3 }), []), { editavel: true });
  assert.match(doConteiner, /class="grade-inventario editavel sem-corpo"/);
  assert.doesNotMatch(doConteiner, /grade-corpo/);
  assert.match(doConteiner, /data-lugar="conteudo" style="--l: 4; --a: 3"/);
  assert.doesNotMatch(html, /sem-corpo/);
  const soLer = htmlDaGrade(modeloDaGrade(LUGARES, itens), { editavel: false });
  assert.match(soLer, /class="grade-inventario"/);
  assert.match(soLer, /aria-disabled="true"/);
  assert.doesNotMatch(soLer, /com-itens/);
});

test('C129: o visual Espectro: o tipo no data-tipo (depois dos atributos de antes), a sigla do tipo, a ocupação de cada grade e o aviso do destino', () => {
  const itens = [
    { ...doCatalogo('core_gear:computer', { id: 'pc', grade: noLugar('mochila', 1, 2) }), name: 'PC' },
    { id: 'balas', name: 'Balas', type: 'municao', system: { tipo: 'rifle' }, qtd: 20, grade: noLugar('cinto', 3, 0) },
    { id: 'faca', name: 'Faca', type: 'arma', system: {}, grade: noLugar('cinto', 5, 0, true), tamanho: { l: 1, a: 2 } },
    doCatalogo('core_weapons:assault-rifle', { id: 'rifle', name: 'Rifle', grade: noLugar('corpo:maoPrincipal') }),
    // A linha da mesa na wiki diz tipo; sem tipo nenhum, a sigla são as três primeiras letras do nome.
    { id: 'chip', name: 'Ção-7 chip', tipo: 'programa', qtd: 1, grade: noLugar('bolsos', 0, 0), tamanho: { l: 1, a: 1 } },
    { id: 'coisa', name: 'Ção-7 coisa', qtd: 1, grade: noLugar('bolsos', 1, 0), tamanho: { l: 1, a: 1 } }
  ];
  const html = htmlDaGrade(modeloDaGrade(LUGARES, itens), { editavel: true, titulo: true });
  // O data-tipo vem depois de tudo o que já havia no botão (os testes de antes leem a ordem).
  assert.match(html, /class="grade-item" data-item-id="balas" style="[^"]*" aria-label="Balas \(20\)" aria-pressed="false" data-tooltip="Balas \(20\)" title="Balas \(20\)" data-tipo="municao"><span class="sigla" aria-hidden="true">MUN<\/span><span class="nome">Balas<\/span><span class="qtd">20<\/span><span class="calibre" aria-hidden="true">RIF<\/span><\/button>/);
  assert.match(html, /data-item-id="rifle"[^>]* data-tipo="arma"><img src="[^"]*" alt="" draggable="false"><span class="sigla" aria-hidden="true">ARM<\/span>/);
  assert.match(html, /data-item-id="pc"[^>]* data-tipo="equipamento"><img src="[^"]*" alt="" draggable="false"><span class="sigla" aria-hidden="true">EQP<\/span>/);
  assert.match(html, /data-item-id="chip"[^>]* data-tipo="programa"><span class="sigla" aria-hidden="true">PRG<\/span>/);
  assert.match(html, /data-item-id="coisa"[^>]*title="Ção-7 coisa"><span class="sigla" aria-hidden="true">ÇÃO<\/span>/);
  assert.doesNotMatch(html, /data-item-id="coisa"[^>]*data-tipo/);
  // A ocupação: o computador (2×2) na mochila 4×4; no cinto 6×1, as balas e a faca girada (1×2), que passa da borda e
  // conta só o quadrado de dentro.
  assert.match(html, /Mochila <small>4×4<\/small><span class="ocupacao">4\/16<\/span><\/span><div class="grade-lugar" data-lugar="mochila"/);
  assert.match(html, /<small>6×1<\/small><span class="ocupacao">2\/6<\/span><\/span><div class="grade-lugar" data-lugar="cinto"/);
  assert.match(html, /<small>4×2<\/small><span class="ocupacao">2\/8<\/span><\/span><div class="grade-lugar" data-lugar="bolsos"/);
  assert.match(html, /<small>8×6<\/small><span class="ocupacao">0\/48<\/span>/);
  // O aviso do destino: um só, vazio até o arraste, e lido pelo leitor de tela.
  assert.equal(html.match(/<p class="grade-aviso" aria-live="polite"><\/p>/g).length, 1);
  assert.match(htmlDaGrade(modeloDaGrade(lugaresDoConteiner({ l: 4, a: 3 }), []), {}), /<p class="grade-aviso" aria-live="polite"><\/p>/);
  // A sigla escapa o nome do jogador.
  assert.match(htmlDaGrade(modeloDaGrade(LUGARES, [{ id: 'x', name: '<b>"', qtd: 1, grade: noLugar('bolsos'), tamanho: { l: 1, a: 1 } }])), /<span class="sigla" aria-hidden="true">B<\/span>/);
});

test('C130: o painel do item escolhido: os dados, o anel do pente, e só os botões que valem (Girar na grade e fora do quadrado; Dividir na pilha; sem editar, só Abrir e Soltar)', () => {
  assert.match(htmlDoPainel(null), /^<p class="grade-painel-vazio">Escolha um item/);
  const pistola = { id: 'p', name: 'Pistola <b>', type: 'arma', qtd: 1, grade: noLugar('coldre'), tamanho: { l: 2, a: 1 },
    detalhe: { dano: '3d6', cdt: 2, maos: 1, pente: { atual: 6, max: 8 }, municao: 'Balas "AP"' } };
  const html = htmlDoPainel(pistola, { lugar: { nome: 'Coldre', tipo: 'encaixe' } });
  assert.match(html, /<div class="grade-painel-item" data-item-id="p" data-tipo="arma">/);
  assert.match(html, /<span class="sigla">ARM<\/span><span class="tipo">Arma<\/span>/);
  assert.match(html, /<h3 class="grade-painel-nome">Pistola &lt;b&gt;<\/h3>/);
  assert.match(html, /<div class="grade-painel-pente" style="--cheio: 75%" role="img" aria-label="Pente: 6 de 8"><b>6\/8<\/b><\/div>/);
  assert.match(html, /<p class="grade-painel-municao">Balas &quot;AP&quot;<\/p>/);
  assert.deepEqual([...html.matchAll(/<dt>([^<]+)<\/dt><dd>([^<]+)<\/dd>/g)].map(m => m[1] + '=' + m[2]), ['Dano=3d6', 'CDT=2', 'Mãos=1', 'Tamanho=2×1', 'Lugar=Coldre']);
  // No encaixe não gira; sem pilha, não divide.
  assert.deepEqual([...html.matchAll(/data-painel="(\w+)"/g)].map(m => m[1]), ['abrir', 'soltar']);
  const acoes = (item, opcoes) => [...htmlDoPainel(item, opcoes).matchAll(/data-painel="(\w+)"/g)].map(m => m[1]);
  const naGrade = { lugar: { nome: 'Mochila', tipo: 'grade' } };
  assert.deepEqual(acoes(pistola, naGrade), ['girar', 'abrir', 'soltar']);
  assert.deepEqual(acoes({ ...pistola, tamanho: { l: 2, a: 2 } }, naGrade), ['abrir', 'soltar']);
  const balas = { id: 'b', name: 'Balas', type: 'municao', qtd: 20, grade: noLugar('bolsos'), tamanho: { l: 1, a: 1 } };
  assert.deepEqual(acoes(balas, naGrade), ['dividir', 'abrir', 'soltar']);
  assert.match(htmlDoPainel(balas, naGrade), /<dt>Qtd<\/dt><dd>20<\/dd>/);
  assert.deepEqual(acoes(balas, { ...naGrade, editavel: false }), ['abrir', 'soltar']);
  assert.deepEqual(acoes(pistola, { ...naGrade, editavel: false }), ['abrir', 'soltar']);
  // O tamanho girado; o pente vazio, vermelho e dito; a arma sem munição diz.
  assert.match(htmlDoPainel({ ...pistola, grade: { ...noLugar('mochila'), girado: true } }, naGrade), /<dt>Tamanho<\/dt><dd>1×2<\/dd>/);
  const vazia = htmlDoPainel({ ...pistola, detalhe: { pente: { atual: 0, max: 8 }, municao: '' } }, naGrade);
  assert.match(vazia, /class="grade-painel-pente vazio" style="--cheio: 0%" role="img" aria-label="Pente: 0 de 8"/);
  assert.match(vazia, /Sem munição no pente/);
  // Com balas no pente e a munição fora da ficha, não diz que o pente está vazio.
  const semNome = htmlDoPainel({ ...pistola, detalhe: { pente: { atual: 3, max: 8 }, municao: '' } }, naGrade);
  assert.match(semNome, /Munição do pente fora da ficha/);
  assert.doesNotMatch(semNome, /Sem munição no pente/);
  // A armadura mostra o SP de cada parte que cobre; sem detalhe, nada de pente nem de SP.
  assert.match(htmlDoPainel({ id: 'a', name: 'Jaqueta', type: 'armadura', qtd: 1, tamanho: { l: 2, a: 2 }, detalhe: { sp: { cabeca: 0, corpo: 9 } } }), /<dt>SP corpo<\/dt><dd>9<\/dd>/);
  assert.doesNotMatch(htmlDoPainel({ id: 'a', name: 'Jaqueta', type: 'armadura', qtd: 1, tamanho: { l: 2, a: 2 }, detalhe: { sp: { cabeca: 0, corpo: 9 } } }), /SP cabeça/);
  assert.doesNotMatch(htmlDoPainel(balas), /grade-painel-pente|SP /);
});

test('C131: a silhueta do corpo (só enfeite, só com encaixes) e o estado do encaixe: o pente, o VAZIO e o SP da parte, nunca no par', () => {
  const itens = [
    { id: 'rifle', name: 'Rifle', type: 'arma', qtd: 1, grade: noLugar('corpo:maoPrincipal'), tamanho: { l: 4, a: 1 }, ocupa: ['corpo:maoPrincipal', 'corpo:maoSecundaria'], detalhe: { pente: { atual: 0, max: 25 } } },
    { id: 'pistola', name: 'Pistola', type: 'arma', qtd: 1, grade: noLugar('coldre'), tamanho: { l: 2, a: 1 }, detalhe: { pente: { atual: 6, max: 8 } } },
    { id: 'jaqueta', name: 'Jaqueta', type: 'armadura', qtd: 1, grade: noLugar('corpo:tronco'), tamanho: { l: 2, a: 2 }, detalhe: { sp: { cabeca: 0, corpo: 9 } } },
    { id: 'faca', name: 'Faca', type: 'arma', qtd: 1, grade: noLugar('costas'), tamanho: { l: 1, a: 2 }, detalhe: { pente: null } }
  ];
  const html = htmlDaGrade(modeloDaGrade(LUGARES, itens));
  assert.equal(html.match(/<svg class="grade-silhueta" viewBox="20 10 220 540" aria-hidden="true" focusable="false">/g).length, 1);
  // As duas cascas que acendem com a armadura (a Vitrine, o C146).
  assert.equal(html.match(/<path class="casca (cabeca|tronco)" d="M[^"]+Z"\/>/g).length, 2);
  assert.match(html, /<div class="grade-corpo"><svg class="grade-silhueta"/);
  assert.doesNotMatch(htmlDaGrade(modeloDaGrade(lugaresDoConteiner({ l: 4, a: 3 }), [])), /grade-silhueta/);
  const doLugar = id => html.match(new RegExp(`data-lugar="${id}">(.*?)</div>`))[1];
  assert.match(doLugar('corpo:maoPrincipal'), /<\/button><span class="estado sem-municao">Vazio<\/span>$/);
  // A mão secundária mostra o par, sem o estado (o mesmo rifle).
  assert.doesNotMatch(doLugar('corpo:maoSecundaria'), /estado/);
  assert.match(doLugar('coldre'), /<\/button><span class="estado">6\/8<\/span>$/);
  assert.match(doLugar('corpo:tronco'), /<\/button><span class="estado">SP 9<\/span>$/);
  // A faca sem pente, a cabeça vazia e o item sem detalhe: nada.
  assert.doesNotMatch(doLugar('costas'), /estado/);
  assert.doesNotMatch(doLugar('corpo:cabeca'), /estado/);
  assert.doesNotMatch(htmlDaGrade(modeloDaGrade(LUGARES, [{ ...itens[1], detalhe: undefined }])), /class="estado/);
  // A armadura inteira: o SP da cabeça na cabeça, o do corpo no tronco.
  const inteira = htmlDaGrade(modeloDaGrade(LUGARES, [{ id: 'traje', name: 'Traje', type: 'armadura', qtd: 1, grade: noLugar('corpo:tronco'), tamanho: { l: 2, a: 2 }, ocupa: ['corpo:cabeca', 'corpo:tronco'], detalhe: { sp: { cabeca: 7, corpo: 11 } } }]));
  assert.match(inteira, /data-lugar="corpo:tronco">.*?<span class="estado">SP 11<\/span><\/div>/);
  // Na cabeça, a armadura inteira é o par (o tronco é o dono): sem o estado.
  assert.doesNotMatch(inteira.match(/data-lugar="corpo:cabeca">(.*?)<\/div>/)[1], /estado/);
  // O capacete (só a cabeça): o SP da cabeça no encaixe dela.
  const capacete = htmlDaGrade(modeloDaGrade(LUGARES, [{ id: 'elmo', name: 'Elmo', type: 'armadura', qtd: 1, grade: noLugar('corpo:cabeca'), tamanho: { l: 2, a: 2 }, ocupa: ['corpo:cabeca'], detalhe: { sp: { cabeca: 7, corpo: 0 } } }]));
  assert.match(capacete, /data-lugar="corpo:cabeca">.*?<span class="estado">SP 7<\/span><\/div>/);
});

test('C132: a ocupação de cada lugar (as abas da wiki contam por ela) e o painel sem Abrir quando ninguém abre, com Cancelar', () => {
  const itens = [
    { id: 'rifle', name: 'Rifle', type: 'arma', qtd: 1, grade: noLugar('corpo:maoPrincipal'), tamanho: { l: 4, a: 1 }, ocupa: ['corpo:maoPrincipal', 'corpo:maoSecundaria'] },
    { id: 'pc', name: 'PC', qtd: 1, grade: noLugar('mochila', 1, 2), tamanho: { l: 2, a: 2 } },
    { id: 'faca', name: 'Faca', qtd: 1, grade: noLugar('cinto', 5, 0, true), tamanho: { l: 1, a: 2 } },
    { id: 'agent', name: 'Agent', qtd: 1, grade: noLugar('corpo:emUso'), tamanho: { l: 1, a: 1 } }
  ];
  const m = porId(modeloDaGrade(LUGARES, itens));
  assert.deepEqual(['corpo:maoPrincipal', 'corpo:maoSecundaria', 'corpo:cabeca', 'mochila', 'cinto', 'bolsos', 'corpo:emUso', 'corpo:roupa'].map(id => ocupacaoDoLugar(m[id])), [1, 1, 0, 4, 1, 0, 1, 0]);
  assert.equal(ocupacaoDoLugar(null), 0);
  const balas = { id: 'b', name: 'Balas', type: 'municao', qtd: 20, grade: noLugar('bolsos'), tamanho: { l: 1, a: 1 } };
  const acoes = opcoes => [...htmlDoPainel(balas, opcoes).matchAll(/data-painel="(\w+)">([^<]+)</g)].map(m => `${m[1]}:${m[2]}`);
  assert.deepEqual(acoes({ lugar: { nome: 'Bolsos', tipo: 'grade' } }), ['dividir:⇅ Dividir', 'abrir:Abrir', 'soltar:✕ Cancelar']);
  assert.deepEqual(acoes({ lugar: { nome: 'Bolsos', tipo: 'grade' }, abrir: false }), ['dividir:⇅ Dividir', 'soltar:✕ Cancelar']);
});

test('C109: o destino pelo ponto do ponteiro: o quadrado sob ele, menos o quadrado do item onde foi pego', () => {
  const mochila = LUGARES.find(lugar => lugar.id === 'mochila');
  const caixa = { left: 100, top: 50, width: 136, height: 136 };
  assert.deepEqual(destinoDoPonto(mochila, caixa, { x: 100, y: 50 }), { lugar: 'mochila', x: 0, y: 0, girado: false });
  assert.deepEqual(destinoDoPonto(mochila, caixa, { x: 175, y: 120 }), { lugar: 'mochila', x: 2, y: 2, girado: false });
  assert.deepEqual(destinoDoPonto(mochila, caixa, { x: 235, y: 185 }, { x: 1, y: 0 }, true), { lugar: 'mochila', x: 2, y: 3, girado: true });
  // Fora da grade, o destino sai dela (o conferir diz "passa da borda").
  assert.deepEqual(destinoDoPonto(mochila, caixa, { x: 90, y: 40 }), { lugar: 'mochila', x: -1, y: -1, girado: false });
});

test('C109: o cursor do teclado anda sem passar da borda, troca de lugar com PageUp e PageDown e gira com R', () => {
  const bolsos = { lugar: 'bolsos', x: 0, y: 0, girado: false };
  assert.deepEqual(moverCursor(bolsos, 'ArrowRight', LUGARES), { ...bolsos, x: 1 });
  assert.deepEqual(moverCursor(bolsos, 'ArrowLeft', LUGARES), bolsos);
  assert.deepEqual(moverCursor(bolsos, 'ArrowUp', LUGARES), bolsos);
  assert.deepEqual(moverCursor({ ...bolsos, x: 3, y: 1 }, 'ArrowRight', LUGARES), { ...bolsos, x: 3, y: 1 });
  assert.deepEqual(moverCursor({ ...bolsos, x: 3, y: 1 }, 'ArrowDown', LUGARES), { ...bolsos, x: 3, y: 1 });
  assert.deepEqual(moverCursor({ ...bolsos, x: 2, y: 0 }, 'ArrowDown', LUGARES), { ...bolsos, x: 2, y: 1 });
  const ordem = LUGARES.map(lugar => lugar.id);
  assert.deepEqual(moverCursor({ ...bolsos, x: 2 }, 'PageDown', LUGARES), { ...bolsos, lugar: ordem[ordem.indexOf('bolsos') + 1] });
  assert.deepEqual(moverCursor(bolsos, 'PageUp', LUGARES), { ...bolsos, lugar: ordem[ordem.indexOf('bolsos') - 1] });
  assert.deepEqual(moverCursor({ ...bolsos, lugar: ordem[0] }, 'PageUp', LUGARES), { ...bolsos, lugar: ordem.at(-1) });
  assert.deepEqual(moverCursor({ ...bolsos, lugar: ordem.at(-1) }, 'PageDown', LUGARES), { ...bolsos, lugar: ordem[0] });
  assert.deepEqual(moverCursor(bolsos, 'r', LUGARES), { ...bolsos, girado: true });
  assert.deepEqual(moverCursor({ ...bolsos, girado: true }, 'R', LUGARES), bolsos);
  // No encaixe e na lista, as setas não andam.
  assert.deepEqual(moverCursor({ ...bolsos, lugar: 'coldre' }, 'ArrowRight', LUGARES), { ...bolsos, lugar: 'coldre' });
  assert.equal(moverCursor(bolsos, 'Enter', LUGARES), null);
  assert.equal(moverCursor({ ...bolsos, lugar: 'sumiu' }, 'ArrowRight', LUGARES), null);
});

test('C109: a tela não usa o Foundry nem o DOM no carregamento (a wiki usa o mesmo arquivo); a ficha tem a aba e o estilo', () => {
  const fonte = fs.readFileSync(new URL('../../foundry-sistema/scripts/compartilhado/grade-ui.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(fonte, /\b(game|foundry|ui|Hooks|CONFIG)\./);
  assert.deepEqual([...fonte.matchAll(/^import .* from '([^']+)';/gm)].map(m => m[1]), ['./regras-grade.mjs', './menu-da-grade.mjs']);
  // O menu de contexto (o C158) também: ele vai junto para a wiki, e não importa nada.
  const menu = fs.readFileSync(new URL('../../foundry-sistema/scripts/compartilhado/menu-da-grade.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(menu, /\b(game|foundry|ui|Hooks|CONFIG)\.|^import /m);
  const ficha = fs.readFileSync(new URL('../../foundry-sistema/scripts/ficha-personagem.mjs', import.meta.url), 'utf8');
  assert.match(ficha, /\{ id: 'inventario', label: 'Inventário', icon: 'fa-solid fa-table-cells' \}/);
  assert.match(ficha, /inventario: aba\('inventario'\)/);
  const sistema = JSON.parse(fs.readFileSync(new URL('../../foundry-sistema/system.json', import.meta.url), 'utf8'));
  assert.ok(sistema.styles.some(estilo => estilo.src === 'styles/grade.css'));
  assert.ok(fs.existsSync(new URL('../../foundry-sistema/templates/personagem/inventario.hbs', import.meta.url)));
});

test('C110: a wiki serve ao jogador a tela e a regra da grade (o módulo e o que ele importa) e o CSS dela, como JavaScript', async () => {
  const { createRequire } = await import('node:module');
  const publicos = createRequire(import.meta.url)('../../arquivos-publicos.js');
  const raiz = new URL('../../', import.meta.url);
  // Desde o C134, também o quadro de prontidão; desde o C144, a figura de cada família de item.
  const modulos = ['foundry-sistema/scripts/compartilhado/grade-ui.mjs', 'foundry-sistema/scripts/compartilhado/prontidao.mjs', 'foundry-sistema/scripts/compartilhado/imagens-dos-itens.mjs'];
  // Cada import relativo de um módulo da lista entra na lista também: sem ele, a página do jogador não carrega a grade.
  for (let i = 0; i < modulos.length; i++) {
    const texto = fs.readFileSync(new URL(modulos[i], raiz), 'utf8');
    for (const [, de] of texto.matchAll(/^import [^;]*? from '(\.[^']+)';/gm)) {
      const caminho = new URL(de, new URL(modulos[i], raiz)).href.slice(raiz.href.length);
      if (!modulos.includes(caminho)) modulos.push(caminho);
    }
  }
  assert.deepEqual(modulos, ['foundry-sistema/scripts/compartilhado/grade-ui.mjs', 'foundry-sistema/scripts/compartilhado/prontidao.mjs', 'foundry-sistema/scripts/compartilhado/imagens-dos-itens.mjs',
    'foundry-sistema/scripts/compartilhado/regras-grade.mjs', 'foundry-sistema/scripts/compartilhado/menu-da-grade.mjs', 'foundry-sistema/scripts/compartilhado/familias-do-catalogo.mjs']);
  for (const arquivo of [...modulos, 'foundry-sistema/styles/grade.css']) assert.ok(publicos.guardados.includes(`/${arquivo}`), arquivo);
  assert.match(fs.readFileSync(new URL('server.js', raiz), 'utf8'), /'\.mjs': 'text\/javascript; charset=utf-8'/);
  // A ficha da wiki carrega os mesmos módulos (a tela e, desde o C112, a regra, para mexer) e o CSS, e tem a aba.
  const criador = fs.readFileSync(new URL('criador.js', raiz), 'utf8');
  assert.match(criador, /const pasta = new URL\('foundry-sistema\/scripts\/compartilhado\/', document\.baseURI\)\.href;/);
  assert.match(criador, /Promise\.all\(\[import\(`\$\{pasta\}grade-ui\.mjs`\), import\(`\$\{pasta\}regras-grade\.mjs`\), import\(`\$\{pasta\}prontidao\.mjs`\), import\(`\$\{pasta\}imagens-dos-itens\.mjs`\)\]\)/);
  assert.match(criador, /href: 'foundry-sistema\/styles\/grade\.css'/);
  assert.match(criador, /\['inventario', 'Inventário'\]/);
});

test('C136: a grade da mesa na wiki mantém a caixa vazia com 0 (a arma, sem quantidade, 1); a prévia da página confere com as travas do pedido (o combate e a mesa aberta, que o servidor manda)', async () => {
  const { gradeDaMesa } = await import('../../foundry-sistema/scripts/compartilhado/grade-ui.mjs');
  const linha = (id, qtd) => ({ id, nome: id, ...(qtd === undefined ? {} : { qtd }), grade: { lugar: 'cinto', x: 0, y: 0 }, tamanho: { l: 1, a: 1 } });
  const grade = gradeDaMesa({ lugares: [{ id: 'cinto', tipo: 'grade', l: 6, a: 1 }], itens: [linha('vazia', 0), linha('arma'), linha('cheia', 20)] });
  assert.deepEqual(grade.itens.map(item => [item.id, item.qtd]), [['vazia', 0], ['arma', 1], ['cheia', 20]]);
  // A mesa aberta só existe com o Foundry da mesa no ar: o G4 não a liga. A página passa as duas travas ao conferir.
  const criador = fs.readFileSync(new URL('../../criador.js', import.meta.url), 'utf8');
  assert.match(criador, /const travas = criacao \? \{\} : \{ emCombate: doc\.mesa\.emCombate === true, mesaAberta: answer\.data\.mesaAberta === true \};/);
  assert.match(criador, /conferirOperacao\(projetado, lugares, \{ tipo: 'mover', item: item\.id, para: destino \}, \{ body, \.\.\.travas \}\)/);
});

test('C137: o "Mover para…": cada lugar em que o item cabe, fora o dele, com o primeiro espaço livre (girado quando só assim cabe); o painel só o mostra para quem edita', async () => {
  const { destinosDoItem } = await import('../../foundry-sistema/scripts/compartilhado/grade-ui.mjs');
  const { conferirOperacao } = await import('../../foundry-sistema/scripts/compartilhado/regras-grade.mjs');
  const itens = [
    doCatalogo('core_weapons:heavy-pistol', { id: 'pistola', qtd: 1, grade: noLugar('bolsos', 0, 0) }),
    doCatalogo('core_weapons:assault-rifle', { id: 'rifle', qtd: 1, grade: noLugar('costas') }),
    doCatalogo('core_gear:computer', { id: 'pc', qtd: 1, grade: noLugar('mochila', 0, 0) }),
    doCatalogo('core_gear:flashlight', { id: 'lanterna', qtd: 1, grade: noLugar('cinto', 0, 0) })
  ];
  const conferir = (item, destino) => conferirOperacao(itens, LUGARES, { tipo: 'mover', item: item.id, para: destino }, { body: 6 });
  const pistola = itens[0];
  const destinos = destinosDoItem(pistola, LUGARES, conferir);
  const porLugar = Object.fromEntries(destinos.map(d => [d.id, d.destino]));
  // As duas mãos e o coldre (vazios), a mochila depois do computador, o esconderijo e "Para organizar"; não os bolsos
  // (é onde ela está), nem a cabeça, o tronco, as costas (o fuzil) ou o cinto (ela tem 2×2; o cinto, uma linha).
  assert.deepEqual(destinos.map(d => d.id), ['corpo:maoPrincipal', 'corpo:maoSecundaria', 'coldre', 'mochila', 'esconderijo', 'organizar']);
  assert.deepEqual(porLugar.coldre, { lugar: 'coldre', x: 0, y: 0, girado: false });
  assert.deepEqual(porLugar.mochila, { lugar: 'mochila', x: 2, y: 0, girado: false });
  // Cada destino é aceito pela mesma conferência do arraste.
  for (const d of destinos) assert.equal(conferir(pistola, d.destino), null, d.id);
  // A faca (1×2) só cabe no cinto deitada: o primeiro espaço livre depois da lanterna, girado.
  const faca = doCatalogo('core_weapons:light-melee', { id: 'faca', qtd: 1, grade: noLugar('esconderijo', 0, 0) });
  const comFaca = [...itens, faca];
  const conferirFaca = (item, destino) => conferirOperacao(comFaca, LUGARES, { tipo: 'mover', item: item.id, para: destino }, { body: 6 });
  assert.deepEqual(destinosDoItem(faca, LUGARES, conferirFaca).find(d => d.id === 'cinto')?.destino, { lugar: 'cinto', x: 1, y: 0, girado: true });
  // Nos bolsos, a faca cabe reta (o primeiro livre, depois da pistola 2×2).
  assert.deepEqual(destinosDoItem(faca, LUGARES, conferirFaca).find(d => d.id === 'bolsos')?.destino, { lugar: 'bolsos', x: 2, y: 0, girado: false });
  // Sem item, nada.
  assert.deepEqual(destinosDoItem(null, LUGARES, conferir), []);
  // O painel: a lista com os nomes, para quem edita; sem destinos, o aviso; sem editar, nada.
  const html = htmlDoPainel(pistola, { lugar: { nome: 'Bolsos', tipo: 'grade' }, destinos });
  assert.match(html, /<label class="grade-painel-mover"><span>Mover para<\/span><select data-painel-mover><option value="">Escolha o lugar…<\/option><option value="corpo:maoPrincipal">Mão principal<\/option>/);
  assert.deepEqual([...html.matchAll(/<option value="([^"]+)">/g)].map(m => m[1]), destinos.map(d => d.id));
  assert.match(htmlDoPainel(pistola, { destinos: [] }), /<p class="grade-painel-mover vazio">Não cabe em outro lugar.<\/p>/);
  assert.doesNotMatch(htmlDoPainel(pistola, { editavel: false, destinos }), /grade-painel-mover/);
  assert.doesNotMatch(htmlDoPainel(pistola), /grade-painel-mover/);
});

test('C143: o leitor de tela ouve onde o cursor do teclado está: o lugar, a coluna e a linha (a contar de 1) e o girado; no encaixe e na lista, só o lugar', async () => {
  const { descreverCursor } = await import('../../foundry-sistema/scripts/compartilhado/grade-ui.mjs');
  assert.equal(descreverCursor({ lugar: 'bolsos', x: 1, y: 0, girado: false }, LUGARES), 'Bolsos, coluna 2, linha 1');
  assert.equal(descreverCursor({ lugar: 'mochila', x: 0, y: 2, girado: true }, LUGARES), 'Mochila, coluna 1, linha 3, girado');
  assert.equal(descreverCursor({ lugar: 'coldre', x: 0, y: 0 }, LUGARES), 'Coldre');
  assert.equal(descreverCursor({ lugar: 'nenhum', x: 0, y: 0 }, LUGARES), '');
  assert.equal(descreverCursor(null, LUGARES), '');
});

test('C147: a ação principal diz o que se faz com o item ali: Empunhar, Vestir, Guardar o do corpo, Pegar o guardado; nos bolsos, nada', async () => {
  const { acaoPrincipal } = await import('../../foundry-sistema/scripts/compartilhado/grade-ui.mjs');
  const para = (...ids) => ids.map(id => ({ id, destino: { lugar: id, x: 0, y: 0, girado: false } }));
  const acao = (lugar, ...ids) => { const a = acaoPrincipal({ grade: { lugar } }, para(...ids)); return a && [a.texto, a.destino.lugar]; };
  assert.deepEqual(acao('coldre', 'corpo:maoSecundaria', 'costas', 'corpo:maoPrincipal'), ['Empunhar', 'corpo:maoPrincipal']);
  assert.deepEqual(acao('mochila', 'bolsos', 'corpo:tronco'), ['Vestir', 'corpo:tronco']);
  // A da mão principal também serviria na outra mão: ali, o que se faz é guardar.
  assert.deepEqual(acao('corpo:maoPrincipal', 'corpo:maoSecundaria', 'mochila', 'coldre'), ['Guardar', 'coldre']);
  assert.deepEqual(acao('corpo:tronco', 'esconderijo'), ['Guardar', 'esconderijo']);
  for (const longe of ['esconderijo', 'veiculo:carro', 'organizar']) assert.deepEqual(acao(longe, 'mochila', 'bolsos'), ['Pegar', 'bolsos'], longe);
  assert.equal(acao('bolsos', 'mochila', 'esconderijo'), null);
  assert.equal(acao('esconderijo', 'organizar'), null);
});

test('C147: o botão da ação principal: cheio quando dá; apagado e com o motivo quando não dá; sem editar, nenhum', () => {
  const pistola = doCatalogo('core_weapons:heavy-pistol', { id: 'p', qtd: 1, grade: noLugar('coldre') });
  assert.match(htmlDoPainel(pistola, { principal: { texto: 'Empunhar' } }), /<button type="button" class="principal" data-painel-principal>Empunhar<\/button>/);
  assert.match(htmlDoPainel(pistola, { principal: { texto: 'Usar', motivo: 'sem "doses"' } }), /data-painel-principal aria-disabled="true" title="sem &quot;doses&quot;">Usar</);
  assert.doesNotMatch(htmlDoPainel(pistola, { editavel: false, principal: { texto: 'Empunhar' } }), /data-painel-principal/);
});

test('C146: a grade diz as colunas do guardado mais largo, e nunca menos de 8', () => {
  const colunas = moradia => /--guardado: (\d+)/.exec(htmlDaGrade(modeloDaGrade(lugaresDoPersonagem({ moradia }), [])))?.[1];
  assert.deepEqual([colunas({ descricao: 'Cobertura de luxo', custo: 15000 }), colunas({ descricao: 'Quitinete' })].map(Number), [lugaresDoPersonagem({ moradia: { descricao: 'Cobertura de luxo', custo: 15000 } }), lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' } })].map(l => Math.max(8, l.find(x => x.id === 'esconderijo').l)));
  const pequeno = lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' } }).map(l => (l.id === 'esconderijo' ? { ...l, l: 4 } : l));
  assert.match(htmlDaGrade(modeloDaGrade(pequeno, [])), /--guardado: 8"/);
});

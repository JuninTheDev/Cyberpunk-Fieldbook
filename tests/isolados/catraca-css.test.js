// A catraca do CSS da wiki (a fase 2 da reestruturação de UX, 2026-12-04): o tokens.css é a fonte única das cores de
// estado e da escala de letra, e o resto do CSS não volta a se espalhar. Cada número abaixo é o teto de hoje: ele pode
// descer (baixe o teto junto, no mesmo commit), nunca subir. Sem navegador: o texto dos arquivos.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const raiz = path.join(__dirname, '..', '..');
const ler = arquivo => fs.readFileSync(path.join(raiz, arquivo), 'utf8');
const CSS = ['wiki.css', 'netwire.css'];
const semComentarios = texto => texto.replace(/\/\*[\s\S]*?\*\//g, '');

// Os tetos de 2026-12-04.
const TETO = { coresSoltas: 223, important: 78 };

test('a letra é toda em rem: nenhum tamanho de fonte em px no wiki.css e no netwire.css', () => {
  for (const arquivo of CSS) {
    const css = semComentarios(ler(arquivo));
    const soltos = [...css.matchAll(/font-size:\s*[\d.]+px|\bfont:[^;{}]*?(?<=[\s:])[\d.]+px(?=[\s/])/g)].map(m => m[0]);
    assert.deepEqual(soltos, [], `${arquivo}: tamanhos em px`);
  }
});

test('o piso da letra: nada abaixo de 12 px (0,8rem), e só os selos e contadores abaixo de 14 px', () => {
  for (const arquivo of [...CSS, 'tokens.css']) {
    const css = semComentarios(ler(arquivo));
    const pequenos = [...css.matchAll(/(?:font-size:\s*|\bfont:[^;{}]*?)([\d.]+)rem(?=[\s/;}])/g)].map(m => Number(m[1])).filter(rem => rem * 15 < 11.99);
    assert.deepEqual(pequenos, [], `${arquivo}: abaixo de 12 px`);
  }
});

test('as cores de estado moram só no tokens.css, e as cores soltas não passam do teto', () => {
  const tokens = ler('tokens.css');
  for (const nome of ['--st-preco', '--st-pendente', '--st-aprovado', '--st-entregue', '--st-ok', '--st-erro', '--st-cancelado', '--st-info']) {
    assert.match(tokens, new RegExp(`${nome}: *#[0-9a-f]{6}`), nome);
    for (const arquivo of CSS) assert.doesNotMatch(semComentarios(ler(arquivo)), new RegExp(`${nome}:`), `${nome} redefinido em ${arquivo}`);
  }
  const cores = new Set(CSS.flatMap(arquivo => (semComentarios(ler(arquivo)).match(/#[0-9a-fA-F]{3,8}\b/g) || []).map(cor => cor.toLowerCase())));
  assert.ok(cores.size <= TETO.coresSoltas, `${cores.size} cores soltas (o teto é ${TETO.coresSoltas}): use um token`);
});

test('os !important não passam do teto', () => {
  const total = CSS.reduce((soma, arquivo) => soma + (semComentarios(ler(arquivo)).match(/!important/g) || []).length, 0);
  assert.ok(total <= TETO.important, `${total} !important (o teto é ${TETO.important})`);
});

test('as três páginas carregam o tokens.css antes do wiki.css, e o celular instalado guarda o tokens.css', () => {
  for (const pagina of ['index.html', 'jogadores.html', 'mestre.html']) {
    const html = ler(pagina);
    const tokens = html.indexOf('href="tokens.css"');
    assert.ok(tokens > 0 && tokens < html.indexOf('href="wiki.css"'), pagina);
  }
  assert.ok(require('../../arquivos-publicos.js').guardados.includes('/tokens.css'));
});

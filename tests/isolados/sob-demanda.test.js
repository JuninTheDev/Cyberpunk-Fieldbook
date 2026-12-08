// O carregamento sob demanda (a fase 4 da reestruturação de UX, 2026-12-05): o criador, a ficha e a loja só carregam
// quando uma página deles abre (sob-demanda.js). Sem navegador: as páginas de espera têm o mesmo texto das de verdade
// (o menu e a busca usam o da espera), os arquivos do pacote estão só no <template> das duas wikis (com a versão do
// cache longo, conferida no cache-longo.test.js) e os jogadores podem baixá-los.
// No navegador: o cenário inicio (o Início sem o criador) e os cenários da loja e do criador.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const raiz = path.join(__dirname, '..', '..');
const ler = arquivo => fs.readFileSync(path.join(raiz, arquivo), 'utf8');
const texto = (trecho, campo) => (trecho.match(new RegExp(`${campo}: '([^']*)'`)) || [])[1];

test('as páginas de espera têm o texto e o manterAlvo das páginas do criador', () => {
  const criador = ler('criador.js');
  const espera = ler('sob-demanda.js');
  const ids = ['personagens', 'ficha', 'criador', 'loja'];
  for (const id of ids) {
    const real = (criador.match(new RegExp(`\\n {6}${id}: \\{ (eyebrow[^\\n]*)`)) || [])[1];
    const stub = (espera.match(new RegExp(`\\n {4}${id}: pagina\\('${id}', \\{ (eyebrow[^\\n]*)`)) || [])[1];
    assert.ok(real && stub, id);
    for (const campo of ['eyebrow', 'title', 'lede']) assert.equal(texto(stub, campo), texto(real, campo), `${id}.${campo}`);
    assert.equal(/manterAlvo: true/.test(stub), /manterAlvo: true/.test(real), `${id}.manterAlvo`);
  }
  const todas = [...criador.matchAll(/\n {6}([a-z]+): \{ eyebrow/g)].map(m => m[1]);
  assert.deepEqual(todas, ids, 'cada página do criador tem a sua espera');
});

test('o pacote do criador saiu das duas wikis, termina no criador.js e os jogadores podem baixá-lo', () => {
  // O pacote fica num <template> da página: as tags dali não rodam nem baixam, e o servidor põe a versão nelas.
  const pacoteDe = html => {
    const molde = (html.match(/<template id="sob-demanda-criador">([\s\S]*?)<\/template>/) || [])[1] || '';
    return { fora: html.replace(molde, ''), arquivos: [...molde.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]) };
  };
  const pacote = pacoteDe(ler('index.html')).arquivos;
  assert.equal(pacote[pacote.length - 1], 'criador.js');
  assert.ok(pacote.includes('loja-catalogo.js') && pacote.includes('system-criacao.js'));
  const publicos = ler('arquivos-publicos.js');
  for (const pagina of ['index.html', 'jogadores.html']) {
    const html = ler(pagina);
    const { fora, arquivos } = pacoteDe(html);
    assert.deepEqual(arquivos, pacote, `${pagina}: o mesmo pacote`);
    assert.match(fora, /<\/template>\r?\n {2}<script src="sob-demanda\.js"><\/script>/, `${pagina}: o carregador logo depois do pacote`);
    for (const arquivo of pacote) assert.doesNotMatch(fora, new RegExp(`<script src="${arquivo.replace('.', '\\.')}"`), `${pagina}: ${arquivo} fora do pacote`);
  }
  for (const arquivo of [...pacote, 'sob-demanda.js']) assert.ok(publicos.includes(`'/${arquivo}'`), `público: ${arquivo}`);
});

test('o "Pedir na loja" dos cartões só na wiki dos jogadores (o mestre não pede para si)', () => {
  // No navegador: o cenário criador (o botão nos catálogos, só o catálogo baixado, a Loja aberta no item).
  assert.match(ler('jogadores.html'), /\n {8}pedirNaLoja: true,\r?\n/);
  assert.doesNotMatch(ler('index.html'), /pedirNaLoja/);
  assert.match(ler('sob-demanda.js'), /window\.fieldbookSobDemanda = \{ carregar, catalogo, pages \}/);
});

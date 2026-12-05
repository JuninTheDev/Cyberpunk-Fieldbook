// A acessibilidade da wiki (a fase 3 da auditoria de 2026-11-16): o leitor de tela não relê a página inteira a cada troca
// (nem o feed do NetWire a cada mensagem), o título da página nova recebe o foco, os botões − e + dizem de quê, os alvos
// de toque do celular têm 32 px e a borda da busca do tema 2077 passa de 3:1 de contraste. Sem navegador: o código.
// O contraste e o tamanho se medem no navegador (o cenário acessibilidade, a fase 4 da reestruturação de UX): ler as cores
// em hex do CSS deixava passar uma regra nova por cima delas.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const raiz = path.join(__dirname, '..', '..');
const ler = arquivo => fs.readFileSync(path.join(raiz, arquivo), 'utf8');
test('o #content das duas wikis e o feed do NetWire não são regiões aria-live; o título da página nova recebe o foco', () => {
  for (const pagina of ['index.html', 'jogadores.html']) {
    assert.match(ler(pagina), /<article class="content" id="content"><\/article>/, pagina);
  }
  assert.doesNotMatch(ler('netwire.js'), /class="nw-feed" aria-live/);
  const app = ler('wiki-app.js');
  assert.match(app, /<h2 class="cyber-h" tabindex="-1">\$\{page\.title\}<\/h2>/);
  assert.match(app, /if \(historyMode !== 'none' && !target\) content\.querySelector\('h2\.cyber-h'\)\?\.focus\(\{ preventScroll: true \}\);/);
});

test('os botões − e + do criador e da loja dizem de quê (o nome da perícia ou do item)', () => {
  const criador = ler('criador.js');
  assert.match(criador, /data-skill-minus="\$\{esc\(name\)\}" aria-label="Diminuir \$\{esc\(special \? special\.nome : info\.pt \|\| name\)\}"/);
  assert.match(criador, /data-skill-plus="\$\{esc\(name\)\}" aria-label="Aumentar \$\{esc\(special \? special\.nome : info\.pt \|\| name\)\}"/);
  assert.match(criador, /data-extra-minus="\$\{index\}" aria-label="Diminuir \$\{esc\(C\.specializedSkills\[extra\.base\]\.nome\)\}"/);
  assert.match(criador, /data-pedido-menos="\$\{index\}" aria-label="Menos \$\{esc\(item\.nome \|\| line\.id\)\}"/);
  assert.doesNotMatch(criador, /aria-label="(Diminuir|Aumentar|Menos|Mais)">/, 'nenhum só com o verbo');
});

test('o contraste, a borda da busca e os alvos de toque se medem no navegador (o cenário acessibilidade)', () => {
  const cenario = ler(path.join('tests', 'cenarios', 'acessibilidade.js'));
  assert.match(cenario, /valor < \(grande \? 3 : 4\.5\)/, 'o texto: 4,5:1, ou 3:1 no grande');
  assert.match(cenario, /medida\.valor >= 3/, 'a borda da busca: 3:1');
  assert.match(cenario, /Emulation\.setTouchEmulationEnabled/, 'a tela de toque');
  assert.match(cenario, /menor >= 32/, 'os botões − e +: 32 px');
});

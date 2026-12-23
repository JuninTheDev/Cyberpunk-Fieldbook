// A página da mesa: os arquivos que o navegador pede, numa lista só, para o server.js (a wiki) e o testar.js (o teste).
// Um arquivo novo da página entra aqui, com a tag no mesa.html. Nada de segredo: todos vão para os jogadores.
//
// carregarPagina() lê tudo quando o servidor liga e calcula a versão (a página e o código do servidor juntos). O Node
// carrega o código do servidor uma vez só: entregar a página do disco, editada depois, junta página nova com servidor
// velho ("Operação desconhecida"). Quando o servidor reinicia com código novo, a página aberta avisa para recarregar.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const TIPOS = { '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const ARQUIVOS = [
  'mesa.html', 'mesa.css', 'mesa-gestos.css', 'mesa-diario.css',
  'mesa-condicoes.js', 'mesa-janelas.js', 'mesa-gestos.js', 'mesa-listas.js', 'mesa-diario-pagina.js',
  'mesa-visao.js', 'mesa-som.js', 'mesa-som-tela.js', 'mesa-andares.js', 'mesa-luz.js', 'mesa-explorado.js', 'mesa-luz-tela.js', 'mesa-caminho.js', 'mesa-token-tela.js', 'mesa-ver-como.js', 'mesa-tocador.js', 'mesa-painel.js', 'mesa-areas.js', 'mesa-regioes.js', 'mesa-net.js',
  'mesa.js', 'mesa-itens-tela.js', 'mesa-banca-tela.js', 'mesa-entrada.js', 'mesa-efeitos.js', 'mesa-efeitos-tela.js', 'mesa-arte.js', 'mesa-arte-tela.js', 'mesa-dados.js', 'mesa-dados-tela.js', 'mesa-macros.js', 'mesa-macros-tela.js'
];
// Os efeitos do combate e os tokens dinâmicos usam as regras e os sons do sistema do Foundry 14: a mesma fonte, servida em /mesa-efeitos/ (só
// estes arquivos do foundry-sistema/).
const REGRAS_DOS_EFEITOS = ['regras-coreografia.mjs', 'catalogo-efeitos.mjs', 'regras-sons.mjs', 'regras.mjs', 'regras-black-chrome.mjs', 'regras-token-dinamico.mjs', 'regras-cortador.mjs'];
const SONS_NO_FOUNDRY = 'systems/cpr-fieldbook/efeitos/sons/';
const ROTAS = new Map([['/mesa', 'mesa.html'], ...ARQUIVOS.map(nome => [`/${nome}`, nome])]);

// O que os efeitos pedem: as regras, o banco (com o endereço daqui) e os sons do banco. Sem o arquivo de um som, ele sai do
// banco: a mesa abre do mesmo jeito.
function arquivosDosEfeitos(DOS_EFEITOS) {
  const arquivos = new Map(REGRAS_DOS_EFEITOS.map(nome => [`/mesa-efeitos/${nome}`, { conteudo: fs.readFileSync(path.join(DOS_EFEITOS, 'scripts', nome)), tipo: TIPOS['.js'] }]));
  const banco = JSON.parse(fs.readFileSync(path.join(DOS_EFEITOS, 'efeitos', 'sons', 'banco.json'), 'utf8'));
  const sons = {};
  for (const [chave, lista] of Object.entries(banco.sons)) {
    sons[chave] = lista.filter(src => src.startsWith(SONS_NO_FOUNDRY)).map(src => src.slice(SONS_NO_FOUNDRY.length)).filter(nome => {
      if (!/^[a-z-]+\/[a-z0-9-]+\.ogg$/.test(nome)) return false;
      try { arquivos.set(`/mesa-efeitos/sons/${nome}`, { conteudo: fs.readFileSync(path.join(DOS_EFEITOS, 'efeitos', 'sons', nome)), tipo: 'audio/ogg' }); return true; } catch { return false; }
    }).map(nome => `/mesa-efeitos/sons/${nome}`);
  }
  arquivos.set('/mesa-efeitos/sons/banco.json', { conteudo: Buffer.from(JSON.stringify({ sons })), tipo: 'application/json; charset=utf-8' });
  return arquivos;
}

function carregarPagina({ sistema = path.join(__dirname, '..', 'foundry-sistema') } = {}) {
  let pagina = new Map();
  try { pagina = arquivosDosEfeitos(sistema); } catch (error) { console.error('Mesa: sem os efeitos do combate', error.message); }
  for (const [rota, nome] of ROTAS) pagina.set(rota, { conteudo: fs.readFileSync(path.join(__dirname, nome)), tipo: TIPOS[path.extname(nome)] });
  const hash = crypto.createHash('sha1');
  const servidor = fs.readdirSync(__dirname).filter(nome => /^mesa-[\w-]+\.js$/.test(nome) && !nome.endsWith('.test.js'));
  for (const nome of [...new Set([...ARQUIVOS, ...servidor])].sort()) hash.update(fs.readFileSync(path.join(__dirname, nome)));
  for (const [rota, { conteudo }] of pagina) if (rota.startsWith('/mesa-efeitos/')) hash.update(conteudo);
  hash.update(fs.readFileSync(path.join(__dirname, '..', 'personagem-jogo.js')));
  return { pagina, versao: hash.digest('hex').slice(0, 12) };
}

module.exports = { ARQUIVOS, ROTAS, carregarPagina };

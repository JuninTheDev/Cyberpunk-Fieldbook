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
  'mesa.js', 'mesa-itens-tela.js', 'mesa-entrada.js'
];
const ROTAS = new Map([['/mesa', 'mesa.html'], ...ARQUIVOS.map(nome => [`/${nome}`, nome])]);

function carregarPagina() {
  const pagina = new Map();
  for (const [rota, nome] of ROTAS) pagina.set(rota, { conteudo: fs.readFileSync(path.join(__dirname, nome)), tipo: TIPOS[path.extname(nome)] });
  const hash = crypto.createHash('sha1');
  const servidor = fs.readdirSync(__dirname).filter(nome => /^mesa-[\w-]+\.js$/.test(nome) && !nome.endsWith('.test.js'));
  for (const nome of [...new Set([...ARQUIVOS, ...servidor])].sort()) hash.update(fs.readFileSync(path.join(__dirname, nome)));
  hash.update(fs.readFileSync(path.join(__dirname, '..', 'personagem-jogo.js')));
  return { pagina, versao: hash.digest('hex').slice(0, 12) };
}

module.exports = { ARQUIVOS, ROTAS, carregarPagina };

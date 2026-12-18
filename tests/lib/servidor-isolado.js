// Executa o servidor e a API reais em memória: sem listen, navegador, Foundry ou rede.
// Cada instância recebe seus próprios dados temporários; nenhuma porta é reservada.
const fs = require('node:fs');
const { createRequire, wrap } = require('node:module');
const os = require('node:os');
const path = require('node:path');
const { Readable, Writable } = require('node:stream');
const vm = require('node:vm');

// opcoes: { env } soma variáveis ao ambiente do servidor; { fetch } troca a rede bloqueada por uma resposta falsa
// (a IA do NetWire, nos testes); { dados } usa a pasta de outra instância, para ver o que sobra quando o servidor reinicia;
// { modulos: { './arquivo': real => outro } } troca o que um require do server.js devolve.
function criarServidorIsolado(t, { env: extra = {}, fetch: falso, dados: deAntes, modulos = {} } = {}) {
  const raiz = path.resolve(__dirname, '../..');
  const dados = deAntes || fs.mkdtempSync(path.join(os.tmpdir(), 'fieldbook-api-isolada-'));
  if (!deAntes) t.after(() => {
    if (path.dirname(dados) !== path.resolve(os.tmpdir()) || !path.basename(dados).startsWith('fieldbook-api-isolada-')) {
      throw new Error('A limpeza deve ficar na pasta temporária criada por este teste.');
    }
    fs.rmSync(dados, { recursive: true, force: true });
  });
  const arquivo = path.join(raiz, 'server.js');
  const carregar = createRequire(arquivo);
  const senha = 'somente-neste-teste';
  let atender;
  const env = {
    HOST: '127.0.0.1', PORT: '0', MODO: 'hospedado', GM_KEY: senha,
    DADOS: dados, SYSTEMD_DIR: path.join(dados, 'systemd-inexistente'), ...extra
  };
  const requireIsolado = nome => {
    if (modulos[nome]) return modulos[nome](() => carregar(nome));
    if (nome === 'http') return { createServer(fn) { atender = fn; return { listen() {}, close(fim) { fim?.(); } }; } };
    if (nome === 'child_process') return { execFile() { throw new Error('Este teste não permite iniciar serviços ou processos externos.'); } };
    if (nome === './revertidos') return { runGit: async () => '', findRevertedFiles: async () => [] };
    return carregar(nome);
  };
  // Os sinais que o servidor ouve, e as saídas que pediu: desligar('SIGTERM') chama o dele e espera a saída.
  const sinais = new Map();
  const saidas = [];
  const desligar = async sinal => {
    if (!sinais.has(sinal)) throw new Error(`O servidor não ouve o ${sinal}.`);
    await sinais.get(sinal)();
    return saidas[0];
  };
  const iniciar = vm.runInNewContext(wrap(fs.readFileSync(arquivo, 'utf8')), {
    Buffer, URL, AbortSignal, console, setTimeout, clearTimeout, process: { env, pid: process.pid, on: (sinal, fn) => sinais.set(sinal, fn), exit: codigo => saidas.push(codigo) },
    fetch: falso || (() => { throw new Error('Este teste não permite acesso à rede.'); })
  }, { filename: arquivo });
  iniciar({}, requireIsolado, { exports: {} }, arquivo, raiz);
  if (!atender) throw new Error('O servidor não registrou o atendimento das requisições.');

  // ip: o endereço da conexão (o padrão é o do próprio servidor, como atrás do Caddy ou do túnel).
  function pedir(url, { method = 'GET', body, cookie, headers = {}, ip = '127.0.0.1' } = {}) {
    return new Promise((resolve, reject) => {
      const texto = body === undefined ? '' : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
      const request = Readable.from(texto.length ? [Buffer.from(texto)] : []);
      request.url = url;
      request.method = method;
      request.headers = Object.fromEntries(Object.entries({
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(cookie ? { cookie } : {}), ...headers
      }).map(([key, value]) => [key.toLowerCase(), value]));
      request.socket = { remoteAddress: ip };
      const partes = [];
      const response = new Writable({ write(chunk, encoding, done) { partes.push(Buffer.from(chunk)); done(); } });
      response.headersSent = false;
      response.writeHead = (status, cabecalhos = {}) => {
        response.status = status;
        response.cabecalhos = Object.fromEntries(Object.entries(cabecalhos).map(([key, value]) => [key.toLowerCase(), value]));
        response.headersSent = true;
        return response;
      };
      const prazo = setTimeout(() => reject(new Error(`A requisição ${method} ${url} não terminou.`)), 5000);
      const falhou = error => { clearTimeout(prazo); reject(error); };
      response.once('error', falhou);
      response.once('finish', () => {
        clearTimeout(prazo);
        const text = Buffer.concat(partes).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* uma resposta de arquivo ou texto */ }
        resolve({ status: response.status, headers: response.cabecalhos, text, json });
      });
      try { Promise.resolve(atender(request, response)).catch(falhou); } catch (error) { falhou(error); }
    });
  }

  // Uma conexão ao vivo (Server-Sent Events): fica aberta e junta o que chega, até fechar().
  function ouvir(url, { cookie, headers = {}, ip = '127.0.0.1' } = {}) {
    const request = Readable.from([]);
    Object.assign(request, { url, method: 'GET', headers: { ...headers, ...(cookie ? { cookie } : {}) }, socket: { remoteAddress: ip } });
    let texto = '';
    const response = new Writable({ write(chunk, encoding, done) { texto += chunk; done(); } });
    response.writeHead = status => { response.status = status; response.headersSent = true; return response; };
    atender(request, response);
    return { response, texto: () => texto, fechar: () => { response.destroy(); request.emit('close'); } };
  }

  const cookieDe = resposta => (resposta.headers['set-cookie'] || '').split(';')[0];
  const entrarComoMestre = async () => {
    const resposta = await pedir('/api/mestre/entrar', { method: 'POST', body: { senha } });
    if (resposta.status !== 200) throw new Error(`Login do mestre falhou: ${resposta.text}`);
    return cookieDe(resposta);
  };
  return { pedir, ouvir, desligar, atender, cookieDe, entrarComoMestre, senha, dados };
}

module.exports = { criarServidorIsolado };

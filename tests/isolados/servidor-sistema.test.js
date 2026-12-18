// O C28 do sistema do Foundry 14: o servidor/atualizar.sh instala no Foundry 14 o foundry-sistema/ do master quando a
// versão dele (ou a do documento das arquiteturas da campanha) não é a instalada, com a mesa do 14 vazia, e o
// iniciar-foundry.sh reabre o mundo que estava aberto. Roda os scripts de verdade, num repositório de mentira com origin e
// com comandos de mentira (systemctl, runuser e getent) na frente do PATH; o /api/status do Foundry é um status.json que o
// curl de verdade lê por um file:// (o bash do Git põe o curl dele na frente do PATH; sem o arquivo, o curl falha, como
// com o Foundry desligado), e o instalar.mjs também é de mentira. Sem servidor nem Foundry. Precisa do bash: no Windows, o do Git (o "bash" do PATH pode ser o do WSL); sem ele, pula.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const raiz = path.join(__dirname, '..', '..');

function acharBash() {
  if (process.platform !== 'win32') return spawnSync('bash', ['-c', 'true']).status === 0 ? 'bash' : null;
  const execucao = spawnSync('git', ['--exec-path'], { encoding: 'utf8' }).stdout?.trim();
  const candidatos = [execucao && path.join(execucao, '..', '..', '..', 'bin', 'bash.exe'), 'C:\\Program Files\\Git\\bin\\bash.exe'];
  return candidatos.find(caminho => caminho && fs.existsSync(caminho)) ?? null;
}
const BASH = acharBash();
// Roda e confere a saída 0, com a saída do script na mensagem.
const certo = r => { assert.equal(r.status, 0, `${r.stdout}${r.stderr}`); return r; };

const escrever = (arquivo, texto) => { fs.mkdirSync(path.dirname(arquivo), { recursive: true }); fs.writeFileSync(arquivo, texto.replace(/\r\n/g, '\n')); };
// Os caminhos vão para o bash com barras normais (o Git Bash entende C:/...).
const p = caminho => caminho.replace(/\\/g, '/');

function preparar() {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'servidor-sistema-'));
  const pasta = nome => path.join(t, nome);
  // Os comandos de mentira: o systemctl guarda o estado do foundry14 num arquivo e anota cada comando.
  escrever(pasta('bin/systemctl'), `#!/usr/bin/env bash
echo "$*" >> "${p(pasta('systemctl.log'))}"
estado=$(cat "${p(pasta('foundry14.estado'))}" 2>/dev/null || echo inactive)
case "$1" in
  is-active) [ "$estado" = active ] ;;
  stop) [ "\${@: -1}" = foundry14 ] && echo inactive > "${p(pasta('foundry14.estado'))}" ;;
  start) [ "\${@: -1}" = foundry14 ] && echo active > "${p(pasta('foundry14.estado'))}" ;;
esac
`);
  escrever(pasta('bin/runuser'), '#!/usr/bin/env bash\nwhile [ "$1" != -- ]; do shift; done\nshift\nexec "$@"\n');
  // O sudo de mentira: anota o comando e roda (desde a fase 2 da auditoria, o atualizar.sh roda como o usuário da mesa e
  // chama o systemctl pelo sudo).
  escrever(pasta('bin/sudo'), `#!/usr/bin/env bash
echo "$*" >> "${p(pasta('sudo.log'))}"
[ "$1" = -n ] && shift
exec "$@"
`);
  escrever(pasta('bin/getent'), `#!/usr/bin/env bash\necho "mesa:x:1000:1000::${p(pasta('home'))}:/bin/bash"\n`);
  fs.mkdirSync(pasta('home'));
  fs.mkdirSync(pasta('dados'));
  fs.mkdirSync(pasta('foundry14/data/Data'), { recursive: true });
  const git = (cwd, ...args) => {
    const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'user.name=Teste', '-c', 'user.email=teste@example.com', ...args], { cwd, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  // O repositório: o origin, a cópia de quem publica (dev) e a do servidor (wiki), com os scripts de verdade.
  git(t, 'init', '-q', '--bare', '-b', 'master', 'origin.git');
  git(t, 'clone', '-q', 'origin.git', 'dev');
  for (const script of ['atualizar.sh', 'atualizar-sistema.sh', 'atualizar-modulo.sh', 'iniciar-foundry.sh']) {
    escrever(pasta(`dev/servidor/${script}`), fs.readFileSync(path.join(raiz, 'servidor', script), 'utf8'));
  }
  // O instalar.mjs de mentira: anota cada instalação (com o Foundry 14 parado ou não) e falha se houver o FALHAR.
  escrever(pasta('dev/foundry-sistema/instalar.mjs'), `import fs from 'node:fs';
if (fs.existsSync(${JSON.stringify(pasta('FALHAR'))})) { console.error('Erro: o build dos compêndios falhou'); process.exit(1); }
const estado = fs.existsSync(${JSON.stringify(pasta('foundry14.estado'))}) ? fs.readFileSync(${JSON.stringify(pasta('foundry14.estado'))}, 'utf8').trim() : 'inactive';
fs.appendFileSync(${JSON.stringify(pasta('instalacoes.log'))}, [process.env.FOUNDRY_DATA, process.env.FOUNDRY_VERSAO, estado].join(' ') + '\\n');
`);
  escrever(pasta('dev/foundry-sistema/system.json'), '{ "id": "cpr-fieldbook", "version": "1" }\n');
  escrever(pasta('dev/documentos/morana/arquiteturas-da-campanha.md'), '# Arquiteturas\n');
  escrever(pasta('dev/index.html'), '<p>wiki</p>\n');
  const publicar = mensagem => { git(pasta('dev'), 'add', '-A'); git(pasta('dev'), 'commit', '-q', '-m', mensagem); git(pasta('dev'), 'push', '-q', 'origin', 'HEAD:master'); };
  publicar('Primeira');
  git(t, 'clone', '-q', 'origin.git', 'wiki');
  git(pasta('wiki'), 'config', 'core.autocrlf', 'false');
  const env = {
    ...process.env, PATH: `${pasta('bin')}${path.delimiter}${process.env.PATH}`, FIELDBOOK_WIKI: p(pasta('wiki')), FIELDBOOK_DADOS: p(pasta('dados')),
    FOUNDRY14_DADOS: p(pasta('foundry14/data')), FOUNDRY_STATUS: `file:///${p(pasta('status.json')).replace(/^\//, '')}`, GIT_CONFIG_PARAMETERS: "'core.autocrlf=false'",
    // A wiki respondendo depois de reiniciar: o saude.json existe (o teste da volta o apaga). Um segundo de espera.
    FIELDBOOK_SAUDE: `file:///${p(pasta('saude.json')).replace(/^\//, '')}`, FIELDBOOK_ESPERA: '1',
    // Quantos estão na mesa da wiki: o pessoas.json, quando existe (sem ele, é a wiki que não responde).
    FIELDBOOK_PESSOAS: `file:///${p(pasta('pessoas.json')).replace(/^\//, '')}`
  };
  fs.writeFileSync(pasta('saude.json'), '{}');
  const rodar = (script, ...args) => spawnSync(BASH, [p(path.join(pasta('wiki'), 'servidor', script)), ...args], { env, encoding: 'utf8' });
  const ler = nome => (fs.existsSync(pasta(nome)) ? fs.readFileSync(pasta(nome), 'utf8') : '');
  const linhas = nome => ler(nome).split('\n').filter(Boolean);
  const mesa14 = (estado, status = null) => {
    fs.writeFileSync(pasta('foundry14.estado'), `${estado}\n`);
    if (status) fs.writeFileSync(pasta('status.json'), JSON.stringify(status)); else fs.rmSync(pasta('status.json'), { force: true });
  };
  return { t, pasta, git, publicar, rodar, ler, linhas, mesa14, limpar: () => fs.rmSync(t, { recursive: true, force: true }) };
}

test('C28: com o Foundry 12 no ar, o atualizar.sh instala o sistema do master no 14 sem parar nada, uma vez por versão', { skip: !BASH && 'sem o bash', timeout: 120000 }, t => {
  const s = preparar();
  t.after(s.limpar);
  s.mesa14('inactive');
  const primeira = s.rodar('atualizar.sh');
  assert.equal(primeira.status, 0, primeira.stderr + primeira.stdout);
  assert.deepEqual(s.linhas('instalacoes.log'), [`${p(s.pasta('foundry14/data'))}/Data 14 inactive`]);
  const versao = s.ler('dados/.sistema-instalado').trim();
  assert.match(versao, /^[0-9a-f]{40}:[0-9a-f]{40}$/, 'a versão do foundry-sistema/ e a do documento das arquiteturas');
  assert.match(s.ler('dados/atualizacoes.log'), /sistema do Foundry 14 instalado/);
  assert.ok(!s.linhas('systemctl.log').some(l => /^(stop|start)/.test(l)), s.ler('systemctl.log'));
  // A mesma versão: nada de novo. Uma publicação fora do sistema também não reinstala.
  certo(s.rodar('atualizar.sh'));
  fs.writeFileSync(s.pasta('dev/index.html'), '<p>wiki nova</p>\n');
  s.publicar('Só a wiki');
  certo(s.rodar('atualizar.sh'));
  assert.match(s.ler('wiki/index.html'), /wiki nova/);
  assert.equal(s.linhas('instalacoes.log').length, 1);
  // O documento das arquiteturas da campanha entra num compêndio: mudar só ele reinstala.
  fs.writeFileSync(s.pasta('dev/documentos/morana/arquiteturas-da-campanha.md'), '# Arquiteturas\n\nOutra\n');
  s.publicar('Arquitetura nova');
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.linhas('instalacoes.log').length, 2);
  assert.notEqual(s.ler('dados/.sistema-instalado').trim(), versao);
  assert.equal(s.ler('dados/.sistema-instalado').trim(), s.rodar('atualizar-sistema.sh', '--versao').stdout.trim());
});

test('C28: com gente na mesa do 14, o sistema espera (o .sistema-pendente); com a mesa vazia, para, instala e reabre o mesmo mundo', { skip: !BASH && 'sem o bash', timeout: 120000 }, t => {
  const s = preparar();
  t.after(s.limpar);
  s.mesa14('active', { active: true, world: 'protocolo-morana', users: 2, version: '14.369' });
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.linhas('instalacoes.log').length, 0);
  assert.ok(fs.existsSync(s.pasta('dados/.sistema-pendente')));
  assert.ok(!s.linhas('systemctl.log').some(l => /^(stop|start)/.test(l)));
  // A mesa esvaziou (o mundo continua aberto): no minuto seguinte, para o 14, instala com ele parado e liga de novo.
  s.mesa14('active', { active: true, world: 'protocolo-morana', users: 0, version: '14.369' });
  certo(s.rodar('atualizar.sh'));
  assert.deepEqual(s.linhas('instalacoes.log').map(l => l.split(' ').at(-1)), ['inactive']);
  assert.deepEqual(s.linhas('systemctl.log').filter(l => /^(stop|start)/.test(l)), ['stop foundry14', 'start foundry14']);
  assert.equal(s.ler('foundry14.estado').trim(), 'active');
  assert.ok(!fs.existsSync(s.pasta('dados/.sistema-pendente')));
  assert.equal(s.ler('foundry14/data/.mundo-ao-ligar').trim(), 'protocolo-morana');
  // O iniciar-foundry.sh abre esse mundo uma vez (o --world do Foundry) e apaga o aviso.
  s.git(s.pasta('wiki'), 'status', '--short');
  const app = s.pasta('app');
  escrever(path.join(app, 'resources/app/main.mjs'), '');
  escrever(s.pasta('node-falso'), '#!/usr/bin/env bash\necho "$*"\n');
  const iniciar = () => spawnSync(BASH, [p(s.pasta('wiki/servidor/iniciar-foundry.sh')), p(app), p(s.pasta('foundry14/data')), p(s.pasta('node-falso'))], { encoding: 'utf8' });
  const comMundo = iniciar();
  assert.equal(comMundo.status, 0, comMundo.stderr);
  assert.match(comMundo.stdout, /main\.mjs --dataPath=\S+foundry14\/data --world=protocolo-morana$/m);
  assert.ok(!fs.existsSync(s.pasta('foundry14/data/.mundo-ao-ligar')));
  assert.doesNotMatch(iniciar().stdout, /--world/);
  // Com a mesa ocupada, o --agora (o instalar-sistema-v14.sh) instala mesmo assim; sem mundo aberto, não deixa o aviso.
  s.mesa14('active', { active: false, world: null, users: 3, version: '14.369' });
  const agora = s.rodar('atualizar-sistema.sh', '--agora');
  assert.equal(agora.status, 0, agora.stderr + agora.stdout);
  assert.equal(s.linhas('instalacoes.log').length, 2);
  assert.ok(!fs.existsSync(s.pasta('foundry14/data/.mundo-ao-ligar')));
  assert.equal(s.ler('foundry14.estado').trim(), 'active');
});

test('a auditoria de 2026-11-16: o 14 ligado sem responder ao /api/status não conta como mesa vazia; o --agora instala mesmo assim', { skip: !BASH && 'sem o bash', timeout: 120000 }, t => {
  const s = preparar();
  t.after(s.limpar);
  // Ligado, sem o status.json: o curl falha, como com o Foundry travado ou com a memória no limite.
  s.mesa14('active');
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.linhas('instalacoes.log').length, 0, 'não instala');
  assert.ok(!s.linhas('systemctl.log').some(l => /^(stop|start)/.test(l)), 'não para o 14');
  assert.ok(fs.existsSync(s.pasta('dados/.sistema-pendente')));
  // A resposta que não é JSON, também.
  fs.writeFileSync(s.pasta('status.json'), '<html>502</html>');
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.linhas('instalacoes.log').length, 0);
  // Respondeu, vazia: instala.
  s.mesa14('active', { active: true, world: 'protocolo-morana', users: 0, version: '14.369' });
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.linhas('instalacoes.log').length, 1);
  // O --agora (o instalar-sistema-v14.sh) não espera a resposta.
  s.mesa14('active');
  const agora = s.rodar('atualizar-sistema.sh', '--agora');
  assert.equal(agora.status, 0, agora.stderr + agora.stdout);
  assert.equal(s.linhas('instalacoes.log').length, 2);
});

test('a auditoria de 2026-11-16: com uma sessão marcada na Agenda (de 1 h antes até 30 min depois), o 14 não para nem com a mesa vazia', { skip: !BASH && 'sem o bash', timeout: 120000 }, t => {
  const s = preparar();
  t.after(s.limpar);
  s.mesa14('active', { active: true, world: 'protocolo-morana', users: 0, version: '14.369' });
  const agenda = sessoes => fs.writeFileSync(s.pasta('dados/agenda.json'), JSON.stringify({ sessoes }));
  const daqui = minutos => new Date(Date.now() + minutos * 60000).toISOString();
  // Começa daqui a 40 minutos.
  agenda([{ id: 's3', campanha: 'morana', inicio: daqui(40), duracao: 180, titulo: 'Sessão 03' }]);
  const espera = s.rodar('atualizar-sistema.sh');
  assert.equal(espera.status, 2, espera.stdout + espera.stderr);
  assert.match(espera.stdout, /Sessão marcada na Agenda \(Sessão 03, /);
  assert.equal(s.linhas('instalacoes.log').length, 0);
  // Acabou há 20 minutos (começou há 200, com 180 de duração): ainda espera. Há 40: instala.
  agenda([{ id: 's3', campanha: 'morana', inicio: daqui(-200), duracao: 180, titulo: 'Sessão 03' }]);
  assert.equal(s.rodar('atualizar-sistema.sh').status, 2);
  agenda([{ id: 's3', campanha: 'morana', inicio: daqui(-220), duracao: 180, titulo: 'Sessão 03' }, { id: 's4', inicio: daqui(120), titulo: 'Sessão 04' }]);
  certo(s.rodar('atualizar-sistema.sh'));
  assert.equal(s.linhas('instalacoes.log').length, 1);
  // A agenda que não se lê não segura nada.
  fs.writeFileSync(s.pasta('dados/agenda.json'), '{ quebrado');
  certo(s.rodar('atualizar-sistema.sh'));
  assert.equal(s.linhas('instalacoes.log').length, 2);
});

test('C28: o erro na instalação registra uma vez e religa o 14; a mesma versão não tenta de novo, a próxima tenta', { skip: !BASH && 'sem o bash', timeout: 120000 }, t => {
  const s = preparar();
  t.after(s.limpar);
  s.mesa14('active', { active: true, world: 'protocolo-morana', users: 0, version: '14.369' });
  fs.writeFileSync(s.pasta('FALHAR'), '');
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.ler('foundry14.estado').trim(), 'active', 'o 14 volta ligado mesmo com o erro');
  assert.match(s.ler('dados/atualizacoes.log'), /sistema do Foundry 14: ERRO: Erro: o build dos compêndios falhou \(tudo em sistema-ultimo-erro.log\)/);
  assert.match(s.ler('dados/sistema-ultimo-erro.log'), /o build dos compêndios falhou/);
  assert.equal(s.ler('dados/.sistema-falhou').trim(), s.rodar('atualizar-sistema.sh', '--versao').stdout.trim());
  const comandos = s.linhas('systemctl.log').length;
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.linhas('systemctl.log').filter(l => /^(stop|start)/.test(l)).length, 2, 'não para o 14 a cada minuto');
  assert.ok(s.linhas('systemctl.log').length >= comandos);
  // Consertado e publicado de novo: instala.
  fs.rmSync(s.pasta('FALHAR'));
  fs.writeFileSync(s.pasta('dev/foundry-sistema/system.json'), '{ "id": "cpr-fieldbook", "version": "2" }\n');
  s.publicar('Sistema consertado');
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.linhas('instalacoes.log').length, 1);
  assert.ok(!fs.existsSync(s.pasta('dados/.sistema-falhou')));
  assert.match(s.ler('dados/atualizacoes.log'), /sistema do Foundry 14 instalado/);
});

test('C28: sem o Foundry 14 preparado, ou sem o foundry-sistema/ no master, não há o que instalar nem o que esperar', { skip: !BASH && 'sem o bash', timeout: 120000 }, t => {
  const s = preparar();
  t.after(s.limpar);
  fs.rmSync(s.pasta('foundry14/data/Data'), { recursive: true });
  assert.equal(s.rodar('atualizar-sistema.sh').status, 3);
  certo(s.rodar('atualizar.sh'));
  assert.ok(!fs.existsSync(s.pasta('dados/.sistema-pendente')));
  assert.ok(!fs.existsSync(s.pasta('dados/.sistema-falhou')));
  assert.equal(s.linhas('instalacoes.log').length, 0);
  fs.mkdirSync(s.pasta('foundry14/data/Data'));
  s.git(s.pasta('dev'), 'rm', '-q', '-r', 'foundry-sistema');
  s.git(s.pasta('dev'), 'commit', '-q', '-m', 'Sem o sistema');
  s.git(s.pasta('dev'), 'push', '-q', 'origin', 'HEAD:master');
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.rodar('atualizar-sistema.sh', '--versao').stdout.trim(), '');
  assert.equal(s.rodar('atualizar-sistema.sh').status, 3);
  assert.equal(s.linhas('instalacoes.log').length, 0);
});

// O servidor da wiki carrega, além do server.js e da API, o campanha-base.js (a visão dos jogadores lê a base desde o
// B6 do worldbuilding) e o wiki-nomes.js (que o campanha-base.js usa desde o B7): mudar qualquer um deles reinicia a
// wiki. Uma página, não. O campanha-base.js também deixa o módulo do Foundry 12 pendente: aqui, sem o Foundry 12, o
// atualizar-modulo.sh deixa para depois.
test('a wiki reinicia quando muda o que o servidor carrega: o server.js, a API, o campanha-base.js e o wiki-nomes.js', { skip: !BASH && 'sem o bash', timeout: 120000 }, t => {
  const s = preparar();
  t.after(s.limpar);
  s.mesa14('inactive');
  const reinicios = () => s.linhas('systemctl.log').filter(linha => linha === 'restart fieldbook').length;
  const mudar = arquivo => {
    escrever(s.pasta(`dev/${arquivo}`), `// ${arquivo}, ${reinicios()}\n`);
    s.publicar(`Muda ${arquivo}`);
    certo(s.rodar('atualizar.sh'));
    return reinicios();
  };
  certo(s.rodar('atualizar.sh'));
  assert.equal(reinicios(), 0);
  assert.equal(mudar('index.html'), 0);
  assert.equal(mudar('campanha-base.js'), 1);
  assert.equal(mudar('wiki-nomes.js'), 2);
  assert.equal(mudar('api-campanhas.js'), 3);
  assert.equal(mudar('server.js'), 4);
  assert.equal(mudar('jogadores.html'), 4);
  assert.equal(s.ler('dados/atualizacoes.log').match(/wiki reiniciada/g).length, 4);
  // Os scripts do sistema do Foundry 14 que a wiki importa (a regra da grade do C111, a grade da criação do C113 e o que
  // eles importam) e o catálogo dele ficam na memória: mudar um reinicia a wiki. O resto do sistema, não.
  assert.equal(mudar('foundry-sistema/scripts/compartilhado/regras-grade.mjs'), 5);
  assert.equal(mudar('foundry-sistema/scripts/regras-grade-ator.mjs'), 6);
  assert.equal(mudar('foundry-sistema/dados/catalogo.json'), 7);
  assert.equal(mudar('foundry-sistema/README.md'), 7);
  assert.equal(s.ler('dados/atualizacoes.log').match(/wiki reiniciada/g).length, 7);
  // A lista do que os jogadores podem baixar (o arquivos-publicos.js) também fica na memória: um arquivo novo nela só
  // passa depois de reiniciar (os ícones da Loja, na fase 3 da reestruturação de UX, ficaram em 403 até o reinício).
  assert.equal(mudar('arquivos-publicos.js'), 8);
  assert.equal(s.ler('dados/atualizacoes.log').match(/wiki reiniciada/g).length, 8);
  // Os módulos que a API carrega (a fase 6b da reestruturação de UX: a vitrine nova do Night Market só valeu no servidor
  // depois de um reinício). Um script da página que o servidor não carrega, não.
  assert.equal(mudar('loja-vitrine.js'), 9);
  assert.equal(mudar('narrar.js'), 10);
  assert.equal(mudar('personagem-jogo.js'), 11);
  assert.equal(mudar('personagem-roles.js'), 12);
  assert.equal(mudar('system-criacao.js'), 13);
  assert.equal(mudar('criador.js'), 13);
  assert.equal(s.ler('dados/atualizacoes.log').match(/wiki reiniciada/g).length, 13);
  // A mesa da wiki: o servidor dela e a página, que sai da memória com a versão. Um teste dela, não.
  assert.equal(mudar('Tabletop/mesa-api.js'), 14);
  assert.equal(mudar('Tabletop/pagina.js'), 15);
  escrever(s.pasta('dev/Tabletop/mesa.css'), 'body {}\n');
  s.publicar('Muda o estilo da mesa');
  certo(s.rodar('atualizar.sh'));
  assert.equal(reinicios(), 16);
  assert.equal(mudar('Tabletop/mesa.test.js'), 16);
});

test('a fase 2 da auditoria: o server.js com erro de sintaxe não reinicia a wiki; o atualizar.sh volta para a versão de antes e não tenta de novo a mesma', { skip: !BASH && 'sem o bash', timeout: 120000 }, t => {
  const s = preparar();
  t.after(s.limpar);
  s.mesa14('inactive');
  escrever(s.pasta('dev/server.js'), '// a wiki\n');
  s.publicar('Wiki boa');
  certo(s.rodar('atualizar.sh'));
  const boa = s.git(s.pasta('wiki'), 'rev-parse', 'HEAD');
  const reinicios = () => s.linhas('systemctl.log').filter(l => l === 'restart fieldbook').length;
  assert.equal(reinicios(), 1);
  assert.ok(s.linhas('sudo.log').includes('-n systemctl restart fieldbook'), 'como o usuário da mesa, pelo sudo');
  // A publicação quebrada.
  escrever(s.pasta('dev/server.js'), 'const x = {;\n');
  s.publicar('Wiki quebrada');
  const quebrada = s.git(s.pasta('dev'), 'rev-parse', 'HEAD');
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.git(s.pasta('wiki'), 'rev-parse', 'HEAD'), boa, 'voltou para a de antes');
  assert.equal(reinicios(), 1, 'não reiniciou');
  assert.equal(s.ler('dados/.commit-recusado').trim(), quebrada);
  assert.match(s.ler('dados/atualizacoes.log'), /ERRO: erro de sintaxe em server\.js \(a wiki não reiniciou\)\. Voltou para \w+ e não tenta de novo/);
  // No minuto seguinte, nada (nem o "no ar" de novo).
  const linhas = s.linhas('dados/atualizacoes.log').length;
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.linhas('dados/atualizacoes.log').length, linhas);
  assert.equal(s.git(s.pasta('wiki'), 'rev-parse', 'HEAD'), boa);
  // O conserto vai.
  escrever(s.pasta('dev/server.js'), '// consertada\n');
  s.publicar('Wiki consertada');
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.git(s.pasta('wiki'), 'rev-parse', 'HEAD'), s.git(s.pasta('dev'), 'rev-parse', 'HEAD'));
  assert.equal(reinicios(), 2);
});

test('a mesa da wiki: com jogadores nela, a publicação que reinicia espera eles saírem (até 6 horas); a que só muda páginas vai na hora', { skip: !BASH && 'sem o bash', timeout: 120000 }, t => {
  const s = preparar();
  t.after(s.limpar);
  s.mesa14('inactive');
  certo(s.rodar('atualizar.sh'));
  const reinicios = () => s.linhas('systemctl.log').filter(l => l === 'restart fieldbook').length;
  const noAr = () => s.git(s.pasta('wiki'), 'rev-parse', 'HEAD') === s.git(s.pasta('dev'), 'rev-parse', 'HEAD');
  const pendente = s.pasta('dados/.wiki-pendente');
  const mesa = jogadores => fs.writeFileSync(s.pasta('pessoas.json'), JSON.stringify({ pessoas: jogadores + 1, jogadores }));
  // Uma página, com gente na mesa: na hora.
  mesa(2);
  escrever(s.pasta('dev/index.html'), '<p>a notícia nova</p>\n');
  s.publicar('Só a página');
  certo(s.rodar('atualizar.sh'));
  assert.ok(noAr());
  // O servidor: espera, com a marca e uma linha só no registro.
  escrever(s.pasta('dev/server.js'), '// a wiki nova\n');
  s.publicar('Wiki nova');
  certo(s.rodar('atualizar.sh'));
  certo(s.rodar('atualizar.sh'));
  assert.equal(noAr(), false);
  assert.equal(reinicios(), 0);
  assert.match(fs.readFileSync(pendente, 'utf8'), /^\d+\n$/);
  assert.equal(s.ler('dados/atualizacoes.log').match(/há jogadores na mesa da wiki \(2\)/g).length, 1);
  // Só o mestre na mesa: vai, e a marca sai.
  mesa(0);
  certo(s.rodar('atualizar.sh'));
  assert.ok(noAr());
  assert.equal(reinicios(), 1);
  assert.equal(fs.existsSync(pendente), false);
  // Mais de 6 horas esperando: vai do mesmo jeito.
  mesa(1);
  escrever(s.pasta('dev/Tabletop/mesa.css'), 'body {}\n');
  s.publicar('O estilo da mesa');
  certo(s.rodar('atualizar.sh'));
  assert.equal(noAr(), false);
  fs.writeFileSync(pendente, `${Math.floor(Date.now() / 1000) - 6 * 3600 - 5}\n`);
  certo(s.rodar('atualizar.sh'));
  assert.ok(noAr());
  assert.equal(reinicios(), 2);
  // À mão, com --ja: sem esperar.
  escrever(s.pasta('dev/server.js'), '// o conserto urgente\n');
  s.publicar('Conserto');
  certo(s.rodar('atualizar.sh', '--ja'));
  assert.ok(noAr());
  assert.equal(reinicios(), 3);
});

test('a fase 2 da auditoria: a wiki que não responde depois de reiniciar volta para a versão de antes, que reinicia de novo', { skip: !BASH && 'sem o bash', timeout: 120000 }, t => {
  const s = preparar();
  t.after(s.limpar);
  s.mesa14('inactive');
  certo(s.rodar('atualizar.sh'));
  const boa = s.git(s.pasta('wiki'), 'rev-parse', 'HEAD');
  escrever(s.pasta('dev/api-campanhas.js'), '// sobe, mas não responde\n');
  s.publicar('API que não responde');
  fs.rmSync(s.pasta('saude.json'));
  certo(s.rodar('atualizar.sh'));
  assert.equal(s.git(s.pasta('wiki'), 'rev-parse', 'HEAD'), boa);
  assert.equal(s.linhas('systemctl.log').filter(l => l === 'restart fieldbook').length, 2, 'reiniciou na nova e na de antes');
  assert.match(s.ler('dados/atualizacoes.log'), /ERRO: a wiki não respondeu em 1 s depois de reiniciar\. Voltou para/);
  assert.match(s.ler('dados/atualizacoes.log'), /ERRO: a wiki também não respondeu na versão de antes/);
  assert.ok(fs.existsSync(s.pasta('dados/.commit-recusado')));
});

test('a fase 2 da auditoria: o backup para o Foundry com a mesa vazia (e o religa com o mesmo mundo), leva o /etc e grava o sha256; com gente, copia ligado', { skip: !BASH && 'sem o bash', timeout: 120000 }, t => {
  const s = preparar();
  t.after(s.limpar);
  const falsa = s.pasta('raiz'), destino = s.pasta('backups');
  for (const [nome, texto] of [['srv/fieldbook/dados/personagens.json', '[]'], ['srv/foundry14/data/Data/worlds/protocolo-morana/data/actors/000001.ldb', 'banco'],
    ['srv/foundry14/data/Config/options.json', '{}'], ['etc/fieldbook.env', 'GM_KEY=segredo\n'], ['etc/caddy/Caddyfile', 'wiki.exemplo {}\n'],
    ['srv/fieldbook/dados/mesa/morana/mesa.json', '{}'], ['srv/fieldbook/dados/mesa/morana/midia/mapa.webp', 'mapa'], ['srv/fieldbook/dados/mesa/morana/midia/.envio-1.tmp', 'pela metade'],
    ['srv/foundry14/data/Data/mapas/beco.webp', 'beco']]) escrever(path.join(falsa, nome), texto);
  fs.mkdirSync(destino);
  // No Git Bash, o tar lê o C: de um caminho como um servidor remoto: os caminhos vão como /c/...
  const msys = caminho => p(caminho).replace(/^([A-Za-z]):/, (_, letra) => '/' + letra.toLowerCase());
  const ambiente = { ...process.env, PATH: `${s.pasta('bin')}${path.delimiter}${process.env.PATH}`, FIELDBOOK_RAIZ: msys(falsa), FIELDBOOK_BACKUPS: msys(destino),
    FOUNDRY_STATUS: `file:///${p(s.pasta('status.json')).replace(/^\//, '')}` };
  const backup = () => spawnSync(BASH, [p(path.join(raiz, 'servidor', 'backup.sh'))], { env: ambiente, encoding: 'utf8' });
  const conteudo = nome => spawnSync(BASH, ['-c', `tar -tzf '${msys(path.join(destino, nome))}'`], { encoding: 'utf8' }).stdout.split('\n').map(l => l.replace(/^\.\//, '')).filter(Boolean);
  const hoje = `backup-${new Date().toISOString().slice(0, 10)}.tar.gz`;
  // A mesa vazia: para, copia, religa.
  s.mesa14('active', { active: true, world: 'protocolo-morana', users: 0, version: '14.369' });
  const vazia = backup();
  assert.equal(vazia.status, 0, vazia.stdout + vazia.stderr);
  assert.match(vazia.stdout, /com o foundry14 parado enquanto copiava os mundos/);
  assert.deepEqual(s.linhas('systemctl.log').filter(l => /^(stop|start)/.test(l)), ['stop foundry14', 'start foundry14']);
  assert.equal(s.ler('foundry14.estado').trim(), 'active');
  assert.equal(fs.readFileSync(path.join(falsa, 'srv/foundry14/data/.mundo-ao-ligar'), 'utf8').trim(), 'protocolo-morana');
  const lista = conteudo(hoje);
  for (const parte of ['srv/foundry14/data/Data/worlds/protocolo-morana/data/actors/000001.ldb', 'srv/foundry14/data/Config/options.json', 'srv/fieldbook/dados/personagens.json', 'etc/fieldbook.env', 'etc/caddy/Caddyfile']) {
    assert.ok(lista.includes(parte), `${parte} no backup: ${lista.join(', ')}`);
  }
  // A mesa da wiki: as cenas vão todo dia; a mídia, no pacote que só se refaz quando ela muda, com a do Foundry.
  assert.ok(lista.includes('srv/fieldbook/dados/mesa/morana/mesa.json'));
  assert.ok(!lista.some(parte => parte.includes('/midia')), lista.join(', '));
  const pacotes = () => fs.readdirSync(destino).filter(nome => /^arquivos-.*\.tar$/.test(nome));
  assert.equal(pacotes().length, 1);
  const doPacote = spawnSync(BASH, ['-c', `tar -tf '${msys(path.join(destino, pacotes()[0]))}'`], { encoding: 'utf8' }).stdout.split('\n').filter(linha => linha && !linha.endsWith('/')).sort();
  assert.deepEqual(doPacote, ['srv/fieldbook/dados/mesa/morana/midia/mapa.webp', 'srv/foundry14/data/Data/mapas/beco.webp']);
  const conferido = spawnSync(BASH, ['-c', `cd '${p(destino)}' && sha256sum -c '${hoje}.sha256'`], { encoding: 'utf8' });
  assert.equal(conferido.status, 0, conferido.stdout + conferido.stderr);
  // Com gente na mesa: não para, e avisa.
  fs.rmSync(path.join(destino, hoje));
  s.mesa14('active', { active: true, world: 'protocolo-morana', users: 2, version: '14.369' });
  const cheia = backup();
  assert.equal(cheia.status, 0, cheia.stdout + cheia.stderr);
  assert.match(cheia.stdout, /Arquivos soltos: nada mudou desde/);
  assert.match(cheia.stdout, /com o foundry14 ligado \(2 na mesa\): o banco dos mundos pode ter saído pela metade/);
  assert.equal(s.linhas('systemctl.log').filter(l => /^(stop|start)/.test(l)).length, 2, 'não parou de novo');
  assert.ok(conteudo(hoje).includes('etc/fieldbook.env'));
});

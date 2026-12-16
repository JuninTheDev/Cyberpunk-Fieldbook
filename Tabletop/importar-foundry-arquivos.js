// De onde vêm e para onde vão os arquivos do importador do Foundry (importar-foundry.js): o backup (.tar ou .tar.gz) ou a
// pasta Data, os bancos dos mundos, e o envio da mídia para a mesa sem mandar de novo o que já está lá.
const crypto = require('crypto');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const TIPOS = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', webm: 'video/webm', mp4: 'video/mp4', m4v: 'video/mp4',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac'
};
// A extensão que a mesa dá a cada tipo e o limite dela, em MB (o MEDIA_TYPES e o MEDIA_LIMIT_MB do mesa-api.js). LIMITE_MB:
// o teto de qualquer arquivo, porque o túnel da wiki no servidor não passa pedido de mais de 100 MB.
const NA_MESA = {
  'image/png': ['png', 80], 'image/jpeg': ['jpg', 80], 'image/webp': ['webp', 80], 'image/svg+xml': ['svg', 2], 'video/webm': ['webm', 150], 'video/mp4': ['mp4', 150],
  'audio/mpeg': ['mp3', 60], 'audio/ogg': ['ogg', 60], 'audio/mp4': ['m4a', 60], 'audio/wav': ['wav', 150], 'audio/flac': ['flac', 150]
};
const LIMITE_MB = 95;
// De quanto para cima um arquivo pesa para quem joga (cada jogador baixa o mapa inteiro).
const PESADO_MB = 20;
const emMB = bytes => `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0).replace('.', ',')} MB`;

// O começo do arquivo (ou o fim): para reconhecer sem ler tudo.
function pedaco(arquivo, tamanho, doFim = false) {
  const fd = fs.openSync(arquivo, 'r');
  try {
    const total = fs.fstatSync(fd).size;
    const buffer = Buffer.alloc(Math.min(tamanho, total));
    fs.readSync(fd, buffer, 0, buffer.length, doFim ? total - buffer.length : 0);
    return buffer;
  } finally { fs.closeSync(fd); }
}
// O tipo pelo começo do arquivo: no Foundry há WebP salvo como .jpeg e .png (o Foundry e o navegador não ligam; a
// mesa confere). Sem reconhecer, vale a extensão.
function tipoDe(arquivo, caminho) {
  const cabeca = Buffer.concat([pedaco(arquivo, 16), Buffer.alloc(16)]).subarray(0, 16);
  if (cabeca.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (cabeca[0] === 0xff && cabeca[1] === 0xd8 && cabeca[2] === 0xff) return 'image/jpeg';
  if (cabeca.toString('latin1', 0, 4) === 'RIFF' && cabeca.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (cabeca.toString('latin1', 0, 4) === 'RIFF' && cabeca.toString('latin1', 8, 12) === 'WAVE') return 'audio/wav';
  if (cabeca.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return 'video/webm';
  // O MP4 só de som (M4A) vira música; o resto, vídeo.
  if (cabeca.toString('latin1', 4, 8) === 'ftyp') return cabeca.toString('latin1', 8, 11) === 'M4A' || /\.m4a$/i.test(caminho) ? 'audio/mp4' : 'video/mp4';
  if (cabeca.toString('latin1', 0, 3) === 'ID3' || (cabeca[0] === 0xff && (cabeca[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (cabeca.toString('latin1', 0, 4) === 'OggS') return 'audio/ogg';
  if (cabeca.toString('latin1', 0, 4) === 'fLaC') return 'audio/flac';
  return TIPOS[path.extname(caminho).slice(1).toLowerCase()];
}
// Por que um arquivo não vai, ou '' se vai. tipo: o do tipoDe. limite: o teto em MB (--limite-mb).
function porQueNaoVai(arquivo, tipo, limite = LIMITE_MB) {
  if (!NA_MESA[tipo]) return 'tipo que a mesa não abre';
  const { size } = fs.statSync(arquivo);
  const teto = Math.min(limite, NA_MESA[tipo][1]);
  if (!size) return 'arquivo vazio';
  if (size > teto * 1048576) return `grande demais: ${emMB(size)} (até ${teto} MB)`;
  // O vídeo em HEVC (o do iPhone) toca no computador de quem gravou e fica preto no navegador dos outros.
  if (tipo === 'video/mp4' && [pedaco(arquivo, 262144), pedaco(arquivo, 1048576, true)].some(parte => parte.includes('hvc1') || parte.includes('hev1'))) {
    return `vídeo em HEVC, que o navegador não abre (${emMB(size)}): converta para H.264 ou WebM`;
  }
  // O PNG maior do que o navegador desenha num canvas.
  const cabeca = tipo === 'image/png' ? pedaco(arquivo, 24) : Buffer.alloc(0);
  if (cabeca.length === 24 && Math.max(cabeca.readUInt32BE(16), cabeca.readUInt32BE(20)) > 16384) {
    return `imagem de ${cabeca.readUInt32BE(16)}×${cabeca.readUInt32BE(20)}, maior do que o navegador desenha (${emMB(size)})`;
  }
  return '';
}

// ---------------- O banco do Foundry ----------------
// O classic-level do Foundry instalado (o 12 tem binário N-API, que roda em qualquer Node; o 14 também traz o dele).
function classicLevel(pasta) {
  const candidatas = [pasta, pasta && path.join(pasta, 'resources', 'app'),
    'C:\\Program Files\\Foundry Virtual Tabletop\\resources\\app', path.join(process.env.LOCALAPPDATA || '', 'FieldbookTeste', 'foundry14-app'),
    '/srv/foundry14/app', '/srv/foundry/app', '/opt/foundryvtt/resources/app'].filter(Boolean);
  for (const candidata of candidatas) {
    const modulo = path.join(candidata, 'node_modules', 'classic-level');
    if (fs.existsSync(path.join(modulo, 'package.json'))) return require(modulo).ClassicLevel;
  }
  throw new Error('Não achei o Foundry instalado (o classic-level). Diga onde ele está com --foundry-app.');
}
async function lerBanco(ClassicLevel, pasta) {
  const banco = new ClassicLevel(pasta, { valueEncoding: 'json' });
  await banco.open();
  const tudo = new Map();
  for await (const [chave, valor] of banco.iterator()) tudo.set(chave, valor);
  await banco.close();
  return tudo;
}
const lerJson = arquivo => { try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return {}; } };

// ---------------- De onde vêm os arquivos: o backup ou a pasta Data do Foundry ----------------
// As duas origens têm as mesmas funções: mundo (o world.json), banco(nome) e pacotes (as pastas dos bancos, numa cópia),
// tamanho(caminho), buscar(caminhos) e arquivo(caminho), que devolve '' no que não existe.
// Os bancos do mundo que a importação lê (o yt-jukebox guarda a biblioteca nas configurações do mundo).
const BANCOS = ['scenes', 'actors', 'folders', 'playlists', 'settings', 'items', 'journal'];
// No Windows, o tar do sistema: o do Git Bash (GNU) lê "C:" como outro computador.
const TAR = process.platform === 'win32' && fs.existsSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'))
  ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
// O tar do Windows (bsdtar) lê os nomes a extrair como um padrão: o "[" de um arquivo é escapado. O do GNU, ao pé da letra.
const ehBsd = () => { ehBsd.sabe ??= /bsdtar/i.test(String(spawnSync(TAR, ['--version'], { encoding: 'utf8' }).stdout)); return ehBsd.sabe; };
const comoPadrao = nome => (ehBsd() ? nome.replace(/[\\*?[\]]/g, '\\$&') : nome);
// Os acentos: os nomes no backup são UTF-8 (o servidor é Linux), mas o tar do Windows escreve e lê os dele na página de
// código do Windows, e o do GNU troca o acento por números, se não se pede o contrário. Guarda os bytes como vieram, para
// pedir o arquivo do mesmo jeito.
const comAcento = () => (ehBsd() ? ['--options', 'hdrcharset=UTF-8'] : ['--quoting-style=literal']);
const legivel = cru => {
  const bytes = Buffer.from(cru, 'latin1');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
};
// A lista do backup: { tamanho, cru (o nome em bytes) } de cada arquivo (a mesma para todos os mundos dele). O tar do Windows e o do GNU
// escrevem a linha de jeitos diferentes.
const LINHA_DO_BSD = /^[-dlh]\S+\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\S+\s+\S+\s+\S+\s(.+)$/;
const LINHA_DO_GNU = /^[-dlh]\S+\s+\S+\/\S+\s+(\d+)\s+\d{4}-\S+\s+\S+\s(.+)$/;
const listas = new Map();
function listaDoTar(tar) {
  if (!listas.has(tar)) {
    const membros = new Map();
    for (const linha of execFileSync(TAR, [...comAcento(), '-tvf', tar], { maxBuffer: 512 * 1024 * 1024, encoding: 'latin1' }).split(/\r?\n/)) {
      const achado = LINHA_DO_BSD.exec(linha) || LINHA_DO_GNU.exec(linha);
      const cru = achado && achado[2].replace(/ -> .*$/, '').replace(/\/$/, '');
      if (cru) membros.set(legivel(cru), { tamanho: Number(achado[1]), cru });
    }
    listas.set(tar, membros);
  }
  return listas.get(tar);
}
function origemTar(tar, mundo, trabalho) {
  const existe = listaDoTar(tar);
  const sufixo = `worlds/${mundo}/world.json`;
  const achado = [...existe.keys()].find(membro => membro === sufixo || membro.endsWith(`/${sufixo}`));
  if (!achado) throw new Error(`O mundo "${mundo}" não está neste backup.`);
  const prefixo = achado.slice(0, achado.length - sufixo.length);
  // O Foundry roda num Linux (o servidor) ou num Windows, que não liga para as maiúsculas: sem o nome exato, vale o igual
  // sem diferenciar.
  const semCaixa = new Map([...existe.keys()].map(membro => [membro.toLowerCase(), membro]));
  const membroDe = caminho => (existe.has(`${prefixo}${caminho}`) ? `${prefixo}${caminho}` : semCaixa.get(`${prefixo}${caminho}`.toLowerCase()) || '');
  const extrair = lista => {
    if (!lista.length) return;
    const arquivoLista = path.join(trabalho, `lista-${Date.now()}.txt`);
    fs.writeFileSync(arquivoLista, lista.map(membro => comoPadrao(existe.get(membro).cru)).join('\n'), 'latin1');
    // Membro que falta não para o resto (o tar avisa e segue): quem chama confere arquivo por arquivo.
    spawnSync(TAR, [...comAcento(), '-xf', tar, '-C', path.join(trabalho, 'arquivos'), '-T', arquivoLista], { stdio: 'ignore' });
  };
  fs.mkdirSync(path.join(trabalho, 'arquivos'), { recursive: true });
  // Os bancos, o world.json e os compêndios do mundo (o NET Architect guarda as arquiteturas no "Arquiteturas da NET").
  extrair([...BANCOS.map(nome => `${prefixo}worlds/${mundo}/data/${nome}`), `${prefixo}worlds/${mundo}/packs`, achado].filter(membro => existe.has(membro)));
  const casa = path.join(trabalho, 'arquivos', prefixo, 'worlds', mundo);
  return {
    mundo: lerJson(path.join(casa, 'world.json')), banco: nome => path.join(casa, 'data', nome), pacotes: path.join(casa, 'packs'),
    tamanho: caminho => { const membro = membroDe(caminho); return membro ? existe.get(membro).tamanho : null; },
    buscar(caminhos) { extrair([...new Set(caminhos.map(membroDe).filter(Boolean))]); },
    arquivo(caminho) { const membro = membroDe(caminho); const extraido = membro && path.join(trabalho, 'arquivos', membro); return extraido && fs.existsSync(extraido) ? extraido : ''; }
  };
}
// A pasta Data pode vir pelo caminho dela ou pela de cima (a pasta de dados do Foundry).
const pastaData = dados => (!fs.existsSync(path.join(dados, 'worlds')) && fs.existsSync(path.join(dados, 'Data', 'worlds')) ? path.join(dados, 'Data') : dados);
function origemDados(dados, mundo, trabalho) {
  const base = pastaData(dados);
  const casa = path.join(base, 'worlds', mundo);
  if (!fs.existsSync(path.join(casa, 'world.json'))) throw new Error(`O mundo "${mundo}" não está em ${dados}.`);
  // O banco é copiado: com o Foundry aberto, ele fica trancado.
  const copiar = (de, para) => { if (fs.existsSync(de)) fs.cpSync(de, path.join(trabalho, para), { recursive: true, filter: origem => path.basename(origem) !== 'LOCK' }); };
  for (const nome of BANCOS) copiar(path.join(casa, 'data', nome), nome);
  copiar(path.join(casa, 'packs'), 'packs');
  const arquivo = caminho => {
    const direto = path.join(base, caminho);
    if (fs.existsSync(direto)) return direto;
    let pasta = base;
    for (const parte of caminho.split('/')) {
      let igual = '';
      try { igual = fs.readdirSync(pasta).find(nome => nome.toLowerCase() === parte.toLowerCase()) || ''; } catch { /* não é uma pasta */ }
      if (!igual) return '';
      pasta = path.join(pasta, igual);
    }
    return pasta;
  };
  return {
    mundo: lerJson(path.join(casa, 'world.json')), banco: nome => path.join(trabalho, nome), pacotes: path.join(trabalho, 'packs'), buscar() {}, arquivo,
    tamanho: caminho => { const achado = arquivo(caminho); return achado ? fs.statSync(achado).size : null; }
  };
}
// Os mundos que estão no backup, ou na pasta Data.
function mundosDe({ tar, dados }) {
  if (tar) return [...listaDoTar(tar).keys()].map(membro => /(?:^|\/)worlds\/([^/]+)\/world\.json$/.exec(membro)).filter(Boolean).map(achado => achado[1]).sort();
  const casa = path.join(pastaData(dados), 'worlds');
  return fs.existsSync(casa) ? fs.readdirSync(casa).filter(nome => fs.existsSync(path.join(casa, nome, 'world.json'))).sort() : [];
}
// O backup completo do Foundry mais novo deste computador (o do 14 antes do do 12), ou ''.
function backupMaisNovo(pasta = process.env.BACKUPS_FOUNDRY || path.join(process.env.USERPROFILE || process.env.HOME || '', 'Backups', 'Night City Fieldbook')) {
  let nomes = [];
  try { nomes = fs.readdirSync(pasta); } catch { /* sem a pasta */ }
  const [melhor] = nomes.map(nome => /^foundry(\d+)-.*?(\d{4}-\d{2}-\d{2})\.tar(?:\.gz)?$/.exec(nome)).filter(Boolean)
    .sort((a, b) => Number(b[1]) - Number(a[1]) || b[2].localeCompare(a[2]));
  return melhor ? path.join(pasta, melhor[0]) : '';
}

// ---------------- O envio da mídia ----------------
const resumoDe = arquivo => new Promise((resolve, reject) => {
  const hash = crypto.createHash('sha1');
  fs.createReadStream(arquivo).on('data', parte => hash.update(parte)).on('error', reject).on('end', () => resolve(hash.digest('hex')));
});
// Manda um arquivo para a mesa e devolve { midia, novo } ou { erro, status }. O nome dele lá é o resumo do conteúdo: se já está,
// nada vai de novo (é assim que a importação que caiu no meio continua de onde parou). O corpo vai do disco, sem passar
// inteiro pela memória.
async function enviarMidia(pedir, arquivo, tipo) {
  const nome = `${await resumoDe(arquivo)}.${NA_MESA[tipo][0]}`;
  if ((await pedir(`/api/mesa/midia/${nome}`, { method: 'HEAD' })).status === 200) return { midia: nome, novo: false };
  const envio = await pedir('/api/mesa/midia', { method: 'POST', tipo, corpo: () => (fs.openAsBlob ? fs.openAsBlob(arquivo) : fs.readFileSync(arquivo)) });
  if (envio.status !== 200) return { status: envio.status, erro: (envio.dados && envio.dados.erro) || `o servidor respondeu ${envio.status}` };
  return { midia: envio.dados.midia, novo: true };
}

module.exports = { tipoDe, porQueNaoVai, classicLevel, lerBanco, origemTar, origemDados, mundosDe, backupMaisNovo, enviarMidia, emMB, LIMITE_MB, PESADO_MB };

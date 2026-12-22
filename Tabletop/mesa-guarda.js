// Onde a mesa de uma campanha fica gravada: o mesa.json (tudo, menos as cenas, o diário e o desfazer), o diario.json (os
// textos do mestre, que pesam e mudam pouco), o desfazer.json (o que cada pessoa pode desfazer no mapa, que muda a cada
// passo) e um arquivo por cena, em cenas/. Um token
// que anda grava só a cena dele, e não a mesa inteira (como no Foundry, que grava só o documento que mudou).
//
// - Quem muda a mesa não diz o que mudou: cada cena vira texto e é comparada com o que está no disco. Nenhuma mudança se
//   perde por uma operação que esqueceu de avisar.
// - Entre uma cena e outra, o servidor atende quem está esperando (a wiki e a mesa são o mesmo processo). Se algo muda no
//   meio, começa de novo: o que vai para o disco é sempre um instante só (o token que troca de cena não some nem dobra).
// - Um arquivo estragado não apaga nada: ele fica ao lado, com outro nome, e o resto da mesa abre.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const marcaDe = texto => crypto.createHash('sha1').update(texto).digest('base64');
const respirar = () => new Promise(resolve => setImmediate(resolve));
const TENTATIVAS = 4;
let contador = 0;

async function escrever(file, texto) {
  contador = (contador + 1) % 1e6;
  const temporario = `${file}.${process.pid}-${contador}.tmp`;
  await fs.promises.writeFile(temporario, texto);
  for (let vez = 1; ; vez += 1) {
    try { await fs.promises.rename(temporario, file); return; } catch (error) {
      // No Windows, o antivírus e o OneDrive seguram o arquivo por um instante.
      if (vez >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) { await fs.promises.rm(temporario, { force: true }); throw error; }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
}

module.exports = function criarGuarda(pasta) {
  const base = path.join(pasta, 'mesa.json');
  const pastaDasCenas = path.join(pasta, 'cenas');
  // '' é o mesa.json, DIARIO o diario.json e DESFAZER o desfazer.json (nenhuma cena tem um id com espaço).
  const DIARIO = ' diario';
  const DESFAZER = ' desfazer';
  const ARQUIVOS = { [DIARIO]: 'diario.json', [DESFAZER]: 'desfazer.json' };
  const arquivoDa = id => (Object.hasOwn(ARQUIVOS, id) ? path.join(pasta, ARQUIVOS[id]) : path.join(pastaDasCenas, `${id}.json`));
  const ID = /^[\w-]{1,80}$/;
  // O que está no disco agora: o texto de cada arquivo, pela marca dele ('' é o mesa.json).
  const noDisco = new Map();

  // O arquivo lido: { texto, dado }, null (não existe) ou undefined (estragado: foi posto de lado).
  function lerArquivo(file) {
    let texto;
    try { texto = fs.readFileSync(file, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    try {
      const dado = JSON.parse(texto);
      if (dado && typeof dado === 'object' && !Array.isArray(dado)) return { texto, dado };
    } catch { /* estragado */ }
    const ao = `${file}.estragado-${Date.now()}`;
    fs.renameSync(file, ao);
    console.error(`Mesa: ${file} estava estragado e foi guardado como ${path.basename(ao)}. O resto da mesa abriu.`);
    return undefined;
  }
  function idsNaPasta() {
    try { return fs.readdirSync(pastaDasCenas).filter(nome => nome.endsWith('.json')).map(nome => nome.slice(0, -5)).filter(id => ID.test(id)); } catch { return []; }
  }

  return {
    // A mesa gravada, ou null (mesa nova). O formato de antes (as cenas dentro do mesa.json) abre também, e a primeira
    // gravação passa para o novo.
    ler() {
      const lido = lerArquivo(base);
      const guardado = lido ? lido.dado : {};
      const lista = Array.isArray(guardado.cenas) ? guardado.cenas : null;
      if (lista && lista.some(item => item && typeof item === 'object')) return guardado;
      // Sem o mesa.json (ou com ele estragado), valem as cenas que estão na pasta.
      const ids = lista ? lista.filter(id => ID.test(String(id))) : idsNaPasta();
      const diario = lerArquivo(arquivoDa(DIARIO));
      if (!lido && !ids.length && !diario) return null;
      if (diario) noDisco.set(DIARIO, marcaDe(diario.texto));
      const desfazer = lerArquivo(arquivoDa(DESFAZER));
      if (desfazer) noDisco.set(DESFAZER, marcaDe(desfazer.texto));
      const cenas = [];
      for (const id of ids) {
        const cena = lerArquivo(arquivoDa(id));
        if (!cena) { if (cena === null) console.error(`Mesa: a cena ${id} está na lista e não na pasta ${pastaDasCenas}.`); continue; }
        noDisco.set(id, marcaDe(cena.texto));
        cenas.push(cena.dado);
      }
      if (lido) noDisco.set('', marcaDe(lido.texto));
      return { ...guardado, ...(diario ? { diario: diario.dado } : {}), ...(desfazer ? { desfazer: desfazer.dado } : {}), cenas };
    },
    // Grava o que mudou. versao(): um número que sobe a cada mudança da mesa. Devolve quantos arquivos e bytes gravou.
    async gravar(state, versao) {
      let mudou = [];
      for (let vez = 1; vez <= TENTATIVAS; vez += 1) {
        const inicio = versao();
        mudou = [];
        const conferir = (id, dado) => { const texto = JSON.stringify(dado); const marca = marcaDe(texto); if (noDisco.get(id) !== marca) mudou.push({ id, texto, marca }); };
        const { cenas, diario, desfazer, ...resto } = state;
        let inteiro = true;
        for (const cena of cenas) {
          conferir(cena.id, cena);
          // Na última vez vai direto, sem parar: a mesa cheia de gente não adia a gravação para sempre.
          if (vez < TENTATIVAS) { await respirar(); if (versao() !== inicio) { inteiro = false; break; } }
        }
        if (!inteiro) continue;
        if (diario) conferir(DIARIO, diario);
        if (desfazer) conferir(DESFAZER, desfazer);
        conferir('', { ...resto, cenas: cenas.map(cena => cena.id) });
        break;
      }
      const vivas = new Set(state.cenas.map(cena => cena.id));
      await fs.promises.mkdir(pastaDasCenas, { recursive: true });
      // As cenas antes do mesa.json, que diz quais valem; as apagadas saem por último.
      let bytes = 0;
      for (const { id, texto, marca } of mudou) {
        await escrever(id ? arquivoDa(id) : base, texto);
        noDisco.set(id, marca);
        bytes += Buffer.byteLength(texto);
      }
      for (const id of [...noDisco.keys()]) {
        if (!id || Object.hasOwn(ARQUIVOS, id) || vivas.has(id)) continue;
        await fs.promises.rm(arquivoDa(id), { force: true });
        noDisco.delete(id);
      }
      return { arquivos: mudou.length, bytes };
    }
  };
};
// A escrita de um arquivo só (o temporário e a troca), para quem guarda ao lado da mesa (mesa-nevoa.js).
module.exports.escrever = escrever;

// Converte o conteúdo do sistema oficial Cyberpunk RED - CORE (v0.92.4, GPL-3, The Project Red Team) para o formato
// deste sistema: armas, armaduras, munição e cyberware (com os efeitos), as perícias e as tabelas de DV.
// Uso: node build/conteudo.mjs
// Na primeira vez baixa os compêndios-fonte (YAML) da tag do GitLab para .cache/; o js-yaml vem da CDN (sem npm).
// Saída:
//   dados/catalogo.json  os itens, pelo mesmo id da loja da wiki ("core_weapons:assault-rifle"; os do Black Chrome,
//                        "black-chrome_weapons:..." e "dlc_black-chrome-plus:..."), e os Black ICE da tabela da wiki
//                        como programas ("black-ice:hellhound");
//   scripts/gerado.mjs   as perícias (com os nomes em português da wiki), as tabelas de DV, as Roles de 2077 com as
//                        habilidades (do criador de personagens da wiki), os Black ICE e demônios (das regras da wiki)
//                        e as tabelas de andares da NET (do CORE).
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { converter2077 } from './conteudo-2077.mjs';
import { corrigirBlackChrome } from './conteudo-blackchrome.mjs';
import { converterMochilas } from './conteudo-mochilas.mjs';
import { converterMods } from './conteudo-mods.mjs';
import { iconeNeon } from '../scripts/regras-icones.mjs';

const VERSAO = 'v0.92.4';
const PROJETO = 'cyberpunk-red-team%2Ffvtt-cyberpunk-red-core';
// O que se baixa é conferido: a tag tem de ser deste commit (o arquivo do GitLab vem numa pasta com o hash dele), e o
// js-yaml, que é código e roda aqui, tem de ter este SHA-256. Qualquer diferença para o build.
const COMMIT_DA_TAG = '75b8c9d7cb76ed1ea2797a3404ce77172d424b6b';
const JS_YAML = { url: 'https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.mjs', sha256: '16f210b939b359b6ec8dde581eb62c157185711dc7b719b33779c43db5c31a91' };
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = path.join(raiz, '.cache');
const pastaDaFonte = path.join(cache, `cpr-core-${VERSAO}`);
const fonte = path.join(pastaDaFonte, 'src', 'packs');
const sha256 = arquivo => crypto.createHash('sha256').update(fs.readFileSync(arquivo)).digest('hex');

// Pelo https do Node e não pelo fetch: o GitLab responde 406 aos cabeçalhos que o fetch acrescenta, e uma página de
// desafio a pedidos sem cara de navegador.
function baixar(url, destino) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } }, resposta => {
      if (resposta.statusCode !== 200) { resposta.resume(); reject(new Error(`${url} respondeu ${resposta.statusCode}`)); return; }
      const partes = [];
      resposta.on('data', parte => partes.push(parte)).on('end', () => { fs.writeFileSync(destino, Buffer.concat(partes)); resolve(); }).on('error', reject);
    }).on('error', reject);
  });
}

async function prepararFonte() {
  fs.mkdirSync(cache, { recursive: true });
  // Cache sem a marca do commit (de antes da conferência) ou de outro commit: baixa de novo.
  const marca = path.join(pastaDaFonte, 'COMMIT');
  if (fs.existsSync(pastaDaFonte) && (!fs.existsSync(marca) || fs.readFileSync(marca, 'utf8').trim() !== COMMIT_DA_TAG)) fs.rmSync(pastaDaFonte, { recursive: true, force: true });
  if (!fs.existsSync(fonte)) {
    const arquivo = path.join(cache, `packs-${VERSAO}.tar.gz`);
    await baixar(`https://gitlab.com/api/v4/projects/${PROJETO}/repository/archive.tar.gz?sha=${VERSAO}&path=src/packs`, arquivo);
    const tmp = fs.mkdtempSync(path.join(cache, 'extrair-'));
    try {
      // Caminhos relativos: o tar do Git Bash lê "C:\..." como endereço de outra máquina; o do Windows aceita os dois.
      execFileSync('tar', ['-xzf', path.basename(arquivo), '-C', path.basename(tmp)], { cwd: cache });
      // O arquivo vem numa pasta com o hash do commit ("fvtt-cyberpunk-red-core-v0.92.4-<commit>-src-packs"): confere e
      // guarda como cpr-core-<versão>.
      const [pasta] = fs.readdirSync(tmp);
      if (!new RegExp(`-${COMMIT_DA_TAG}(-|$)`).test(pasta)) throw new Error(`A tag ${VERSAO} do GitLab não é mais do commit ${COMMIT_DA_TAG} (veio ${pasta}). Confira a mudança antes de aceitar.`);
      fs.renameSync(path.join(tmp, pasta), pastaDaFonte);
      fs.writeFileSync(marca, COMMIT_DA_TAG);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.rmSync(arquivo, { force: true });
    }
  }
  const yamlJs = path.join(cache, 'js-yaml-4.1.0.mjs');
  if (!fs.existsSync(yamlJs)) await baixar(JS_YAML.url, yamlJs);
  if (sha256(yamlJs) !== JS_YAML.sha256) {
    fs.rmSync(yamlJs, { force: true });
    throw new Error(`O js-yaml baixado de ${JS_YAML.url} não tem o SHA-256 esperado. Nada foi executado.`);
  }
  return (await import(pathToFileURL(yamlJs).href)).default;
}

export const slug = text => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// "Wardrobe & Style" → "wardrobeAndStyle": como o sistema oficial chama a perícia nas chaves dos efeitos. A barra vira
// "Or" na maioria ("concealOrRevealObject") e "And" em algumas ("electronicsAndSecurityTech"): valem as duas.
const camelOficial = (nome, barra = 'Or') => nome.replace(/&/g, ' And ').replace(/\//g, ` ${barra} `).split(/[^A-Za-z0-9]+/).filter(Boolean)
  .map((parte, i) => i ? parte[0].toUpperCase() + parte.slice(1).toLowerCase() : parte.toLowerCase()).join('');

// Lê um compêndio-fonte: os documentos e os embutidos (efeitos dos itens, resultados das tabelas), pela chave _key.
function lerPack(yaml, nome) {
  const pasta = path.join(fonte, nome);
  const docs = [];
  const filhos = new Map();
  for (const arquivo of fs.readdirSync(pasta).filter(f => f.endsWith('.yaml'))) {
    const doc = yaml.load(fs.readFileSync(path.join(pasta, arquivo), 'utf8'));
    const chave = String(doc._key || '');
    const embutido = chave.match(/^!(?:items\.effects|tables\.results)!([^.]+)\./);
    if (embutido) {
      if (!filhos.has(embutido[1])) filhos.set(embutido[1], []);
      filhos.get(embutido[1]).push(doc);
    } else if (/^!(items|tables)!/.test(chave)) docs.push(doc);
  }
  return docs.map(doc => ({ ...doc, filhos: filhos.get(doc._id) || [] }));
}

const fonteDo = s => ({ livro: s.source?.book || '', pagina: Number(s.source?.page) || 0 });

// ---------------- Perícias ----------------
// A lista do sistema oficial (atributo, grupo, x2) com o nome em português da tabela de perícias da wiki.
const FAMILIAS = {
  language: { en: 'Language', atributo: 'int', dificil: false },
  'local-expert': { en: 'Local Expert', atributo: 'int', dificil: false },
  science: { en: 'Science', atributo: 'int', dificil: false },
  'martial-arts': { en: 'Martial Arts', atributo: 'dex', dificil: true },
  'play-instrument': { en: 'Play Instrument', atributo: 'tech', dificil: false }
};
const GRUPOS = {
  awarenessSkills: 'Percepção', bodySkills: 'Corpo', controlSkills: 'Controle', educationSkills: 'Educação', fightingSkills: 'Luta',
  performanceSkills: 'Performance', rangedweaponSkills: 'Armas à distância', socialSkills: 'Social', techniqueSkills: 'Técnica'
};
function nomesDaWiki() {
  const texto = fs.readFileSync(path.join(raiz, '..', 'system-rules.js'), 'utf8');
  const nomes = {};
  for (const [, pt, en, , grupo, , basica] of texto.matchAll(/\['([^']+)', '([^']+)', '(INT|REF|DEX|TECH|COOL|WILL|EMP)', '([^']+)', (true|false), (true|false)\]/g)) nomes[en] = { pt, grupo, basica: basica === 'true' };
  return nomes;
}
// As Roles que a mesa usa (as 10 do RED, desde o Mission Kit) e as sub-habilidades de Role (Solo, Tech, Medtech), com os
// nomes, as descrições e as notas do criador de personagens da wiki (system-criacao.js): a aba Role da ficha. Os pontos e
// o máximo são os do Rank 4, como a wiki os dá. As Roles do suplemento de fã que saíram (Face, Corpo) vêm com a do RED
// de onde vinham (o roleAliases da wiki).
function rolesDaWiki() {
  const contexto = { window: {} };
  for (const arquivo of ['system-catalog.js', 'system-rules.js', 'system-criacao.js']) vm.runInNewContext(fs.readFileSync(path.join(raiz, '..', arquivo), 'utf8'), contexto);
  const { roles, roleAbilities, roleAliases = {} } = contexto.window.systemCreation;
  for (const [antiga, atual] of Object.entries(roleAliases)) {
    if (!roles.some(role => role.id === atual)) throw new Error(`A Role ${antiga} da wiki vira ${atual}, que não está entre as Roles dela.`);
  }
  return {
    roles: roles.map(({ id, nome, habilidade, en, resumo }) => ({ id, nome, habilidade, en, resumo })),
    antigas: roleAliases,
    habilidades: Object.fromEntries(Object.entries(roleAbilities).map(([id, r]) => [id, {
      titulo: r.titulo, pagina: r.pagina, pontos: r.pontos, max: r.max, nota: r.nota, itens: r.itens.map(({ id: chave, nome, desc }) => ({ id: chave, nome, desc })),
      // As perícias que vêm das especialidades (a Cirurgia e a Tecnologia Médica do Medtech): { id, de: { especialidade: fator }, max }.
      ...(r.derivadas ? { derivadas: r.derivadas.map(({ id: chave, de, max }) => ({ id: chave, de, ...(max ? { max } : {}) })) } : {})
    }]))
  };
}

// Os Black ICE e os demônios do RED (as tabelas da wiki em system-rules.js, "Black ICE" e "Demônios", RED p. 204–212), para
// preencher as fichas desses atores. O dano do Black ICE é o do efeito ("3d6 no cérebro", "6d6 no REZ de um programa");
// vazio quando o efeito não tem dano (o Asp, o Liche, o Scorpion, o Skunk). A classe vai com o id do CORE.
const CLASSES_DO_ICE = { 'Anti-pessoal': 'antipersonnel', 'Anti-programa': 'antiprogram' };
function netDaWiki() {
  const texto = fs.readFileSync(path.join(raiz, '..', 'system-rules.js'), 'utf8');
  const tabela = cabecalho => texto.split(`table([${cabecalho.map(nome => `'${nome}'`).join(', ')}], [`)[1]?.split("], 'dense')")[0] ?? '';
  const ice = [...tabela(['ICE', 'Classe', 'PER', 'SPD', 'ATK', 'DEF', 'REZ', 'Efeito', 'Custo'])
    .matchAll(/\['([^']+)', '(Anti-pessoal|Anti-programa)', '(\d+)', '(\d+)', '(\d+)', '(\d+)', '(\d+)', '([^']+)', '([\d.]+)eb'\]/g)]
    .map(([, nome, classe, per, spd, atk, def, rez, efeito, custo]) => ({
      id: slug(nome), nome, classe: CLASSES_DO_ICE[classe], per: Number(per), spd: Number(spd), atk: Number(atk), def: Number(def), rez: Number(rez),
      efeito, dano: efeito.match(/(?:^|\s)(\d+d6) (?:direto )?no (?:cérebro|REZ)/)?.[1] ?? '', custo: Number(custo.replace(/\./g, ''))
    }));
  const demonios = [...tabela(['Demônio', 'REZ', 'Interface', 'Ações NET', 'Valor de combate']).matchAll(/\['([^']+)', '(\d+)', '(\d+)', '(\d+)', '(\d+)'\]/g)]
    .map(([, nome, rez, interfaceDoDemonio, acoes, valorDeCombate]) => ({ id: slug(nome), nome, rez: Number(rez), interface: Number(interfaceDoDemonio), acoes: Number(acoes), valorDeCombate: Number(valorDeCombate) }));
  if (!ice.length || !demonios.length) throw new Error('As tabelas de Black ICE e de demônios não estão no system-rules.js da wiki.');
  return { ice, demonios };
}

// Um Black ICE da tabela da wiki como programa do netrunner (o Black ICE próprio: "ocupa 2 slots no deck"; o CORE 0.92.4
// e a loja da wiki não trazem nenhum), com o efeito na descrição e o dano do efeito.
function programaDeBlackIce(ice) {
  const id = `black-ice:${ice.id}`;
  return {
    name: ice.nome, type: 'programa', img: iconeNeon('blackice'),
    system: {
      descricao: `<p>${ice.efeito}</p>`, classe: 'blackice', tipoDeIce: ice.classe, per: ice.per, spd: ice.spd, atk: ice.atk, def: ice.def, rez: ice.rez,
      dano: { padrao: ice.dano || '0', blackIce: '0' }, tamanho: 2, instaladoEm: '', preco: ice.custo, fonte: { livro: 'Core', pagina: 204 }
    },
    effects: [],
    flags: { 'cpr-fieldbook': { catalogo: id, origem: { fonte: 'wiki', livro: 'Core' } } }
  };
}

// As tabelas de andares da NET do CORE (internal/net-rolltables; RED p. 210–211): o lobby (1d6, os dois primeiros
// andares) e os demais andares de cada dificuldade (3d6). Cada resultado vira os conteúdos do andar, com o rótulo em
// português: "Password DV8" é a senha DV 8 ("File" o arquivo, "Control Node" o nó de controle); "Hellhound x2, Liche" é
// um Black ICE por linha (o modelo da wiki).
const TABELAS_DA_NET_DO_CORE = {
  'First Two Floors (The Lobby)': 'lobby', 'All Other Floors (Basic)': 'basica', 'All Other Floors (Standard)': 'padrao',
  'All Other Floors (Uncommon)': 'incomum', 'All Other Floors (Advanced)': 'avancada'
};
const COM_DV_DO_CORE = { Password: ['senha', 'Senha'], File: ['arquivo', 'Arquivo'], 'Control Node': ['controle', 'Nó de controle'] };
function andarDaTabela(texto, ices) {
  const comDv = texto.match(/^(Password|File|Control Node) DV(\d+)$/);
  if (comDv) {
    const [tipo, rotulo] = COM_DV_DO_CORE[comDv[1]];
    return { rotulo: `${rotulo} DV ${comDv[2]}`, conteudos: [{ tipo, dv: Number(comDv[2]) }] };
  }
  const partes = texto.split(/,\s*/).map(parte => {
    const [, nome, vezes] = parte.match(/^(\w+)(?: x(\d+))?$/) ?? [];
    const ice = ices.find(modelo => modelo.id === nome?.toLowerCase());
    if (!ice) throw new Error(`Tabela de andares da NET do CORE: resultado desconhecido "${texto}"`);
    return { ice, vezes: Number(vezes) || 1 };
  });
  return {
    rotulo: partes.map(({ ice, vezes }) => (vezes > 1 ? `${ice.nome} ×${vezes}` : ice.nome)).join(', '),
    conteudos: partes.flatMap(({ ice, vezes }) => Array.from({ length: vezes }, () => ({ tipo: 'ice', ice: ice.id })))
  };
}
function tabelasDaNet(yaml, ices) {
  const tabelas = {};
  for (const doc of lerPack(yaml, 'internal/net-rolltables')) {
    const id = TABELAS_DA_NET_DO_CORE[doc.name];
    if (!id) continue;
    const resultados = doc.filhos.map(r => ({ min: r.range[0], max: r.range[1], ...andarDaTabela(String(r.text ?? r.name ?? '').trim(), ices) })).sort((a, b) => a.min - b.min);
    tabelas[id] = { formula: doc.formula, resultados };
  }
  if (Object.keys(tabelas).length !== Object.keys(TABELAS_DA_NET_DO_CORE).length) throw new Error('As tabelas de andares da NET do CORE não estão todas no compêndio internal/net-rolltables.');
  return tabelas;
}

function converterPericias(yaml) {
  const wiki = nomesDaWiki();
  const familias = {};
  for (const [id, f] of Object.entries(FAMILIAS)) familias[id] = { ...f, nome: wiki[f.en]?.pt || f.en, grupo: wiki[f.en]?.grupo || 'Educação', basica: Boolean(wiki[f.en]?.basica) };
  const pericias = [];
  const camel = {};
  for (const doc of lerPack(yaml, 'internal/skills')) {
    const s = doc.system;
    // "Language (Streetslang)" e "Local Expert (Your Home)" são perícias de família: ficam nas famílias.
    if (/^(Language|Local Expert) \(/.test(doc.name)) continue;
    const id = slug(doc.name);
    pericias.push({ id, en: doc.name, nome: wiki[doc.name]?.pt || doc.name, atributo: s.stat, grupo: wiki[doc.name]?.grupo || GRUPOS[s.category] || s.category, dificil: s.difficulty === 'difficult', basica: Boolean(wiki[doc.name]?.basica) });
    camel[camelOficial(doc.name)] = id;
    camel[camelOficial(doc.name, 'And')] = id;
  }
  for (const [id, f] of Object.entries(FAMILIAS)) camel[camelOficial(f.en)] = id;
  pericias.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const semNome = pericias.filter(p => p.nome === p.en).map(p => p.en);
  return { pericias, familias, camel, semNome };
}

// ---------------- Tabelas de DV ----------------
// "DV Assault Rifle": [[0, 6, 17], [7, 12, 16], ...] em metros; "N/A" = fora do alcance (sem faixa).
function converterTabelas(yaml) {
  const tabelas = {};
  for (const doc of lerPack(yaml, 'internal/dv-tables')) {
    const faixas = doc.filhos.map(r => [r.range[0], r.range[1], parseInt(r.text, 10)]).filter(([, , dv]) => Number.isFinite(dv)).sort((a, b) => a[0] - b[0]);
    tabelas[doc.name] = faixas;
  }
  return tabelas;
}

// ---------------- Efeitos ----------------
// Chaves do sistema oficial → campos deste sistema. As situacionais (só valem em certas rolagens) ficam de fora por
// enquanto: aplicar sempre seria errado. O relatório lista o que ficou de fora.
const MODOS = { 0: 'custom', 1: 'multiply', 2: 'add', 3: 'downgrade', 4: 'upgrade', 5: 'override' };
const BONUS_DIRETOS = {
  initiative: 'iniciativa', aimedShot: 'tiroMirado', singleShot: 'tiroUnico', hands: 'maos', hasPainSuppression: 'supressaoDeDor',
  // Das lesões: −2 em todas as ações (Concussão, Lesão Cerebral), no corpo a corpo (Músculo Rompido) e nos tiros (Olho).
  allActions: 'todasAcoes', melee: 'corpoACorpo', ranged: 'distancia'
};
// As habilidades de Interface do CORE (os boosters: bonuses.cloak, pathfinder, backdoor e speed) → regras.HABILIDADES_DE_INTERFACE.
const BONUS_DE_INTERFACE = {
  scanner: 'scanner', backdoor: 'backdoor', cloak: 'cloak', control: 'control', eyedee: 'eyedee', pathfinder: 'pathfinder', slide: 'slide', virus: 'virus', zap: 'zap',
  defense: 'defesa', speed: 'velocidade'
};
function chaveNova(chave, camel) {
  let m = chave.match(/^system\.stats\.([a-z]+)\.value$/);
  if (m) return `system.atributos.${m[1]}.valor`;
  m = chave.match(/^bonuses\.([A-Za-z]+)$/);
  if (m && BONUS_DIRETOS[m[1]]) return `system.bonus.${BONUS_DIRETOS[m[1]]}`;
  if (m && BONUS_DE_INTERFACE[m[1]]) return `system.bonus.interface.${BONUS_DE_INTERFACE[m[1]]}`;
  if (m && camel[m[1]]) return `system.bonus.pericias.${camel[m[1]]}`;
  return null;
}
// Os situacionais do CORE (isSituational) que a janela de rolagem oferece: numa perícia (a Percepção pela audição ou pela
// visão é a Percepção, com o "quando"), em toda ação (com as mãos, com a fala) ou na iniciativa (o Sandevistan).
const SITUACIONAIS = {
  perceptionHearing: ['perception', 'pela audição'], perceptionSight: ['perception', 'pela visão'],
  allActionsHands: ['todasAcoes', 'com as mãos'], allActionsSpeech: ['todasAcoes', 'com a fala'], initiative: ['iniciativa', '']
};
function chaveSituacional(chave, camel, nomes) {
  const m = chave.match(/^bonuses\.([A-Za-z]+)$/);
  const [alvo, quando] = SITUACIONAIS[m?.[1]] ?? (camel[m?.[1]] ? [camel[m[1]], ''] : []);
  if (!alvo) return null;
  if (alvo === 'todasAcoes') return { key: 'system.bonus.todasAcoes', alvo: `Todas as ações ${quando}` };
  if (alvo === 'iniciativa') return { key: 'system.bonus.iniciativa', alvo: 'Iniciativa' };
  return { key: `system.bonus.pericias.${alvo}`, alvo: [nomes[alvo], quando].filter(Boolean).join(' ') };
}
// Cada efeito do CORE vira um efeito com as mudanças que valem sempre e um efeito à parte para cada mudança situacional,
// que não soma sozinho (DadosEfeito.isSuppressed): a janela de rolagem o oferece, ligado ou não (onByDefault).
function converterEfeitos(doc, camel, foraDoMapa, nomes) {
  return doc.filhos.flatMap(efeito => {
    const situacional = efeito.flags?.['cyberpunk-red-core']?.changes?.situational || {};
    const changes = [];
    const situacionais = [];
    (efeito.changes || []).forEach((c, i) => {
      // O ATL do Foundry 12 vira a alteração nativa de token do v14; duas luzes não somam o alcance.
      if (c.key === 'ATL.light.bright' && ['Flashlight', 'Road Flare'].includes(doc.name)) {
        changes.push({ key: 'token.light.bright', type: 'upgrade', value: '100', phase: 'initial', priority: null });
        return;
      }
      if (situacional[i]?.isSituational) {
        const alvo = chaveSituacional(c.key, camel, nomes);
        if (!alvo) { foraDoMapa.push(`${doc.name}: ${c.key} (situacional)`); return; }
        situacionais.push({
          name: `${alvo.alvo} (situacional)`, img: iconeNeon('efeito'), type: 'base', transfer: true, disabled: false, description: efeito.description || '',
          system: { changes: [{ key: alvo.key, type: MODOS[c.mode] || 'add', value: String(c.value), phase: 'initial', priority: null }], situacional: { sim: true, ligadoPorPadrao: Boolean(situacional[i].onByDefault), alvo: alvo.alvo } }
        });
        return;
      }
      const chave = chaveNova(c.key, camel);
      if (!chave) { foraDoMapa.push(`${doc.name}: ${c.key}`); return; }
      const valor = chave.endsWith('supressaoDeDor') ? 'true' : String(c.value);
      changes.push({ key: chave, type: MODOS[c.mode] || 'add', value: valor, phase: 'initial', priority: null });
    });
    const sempre = { name: efeito.name, img: iconeNeon('efeito'), type: 'base', system: { changes }, disabled: Boolean(efeito.disabled), transfer: true, description: efeito.description || '' };
    return [...(changes.length ? [sempre] : []), ...situacionais];
  });
}

// ---------------- Itens ----------------
function arma(doc, s) {
  return {
    name: doc.name, type: 'arma', img: iconeNeon('arma'),
    system: {
      descricao: s.description?.value || '', tipo: s.weaponType || '', pericia: slug(s.weaponSkill || ''), dano: s.damage || '1d6', cdt: Number(s.rof) || 1,
      pente: { value: 0, max: Number(s.magazine?.max) || 0 }, municoes: s.ammoVariety || [], aDistancia: Boolean(s.isRanged), maos: Number(s.handsReq) || 1,
      autofogo: Number(s.fireModes?.autoFire) || 0, supressivo: Boolean(s.fireModes?.suppressiveFire), bonusAtaque: Number(s.attackmod) || 0,
      qualidade: s.quality || 'standard', falhaCritica: s.critFailEffect || 'jammed', ocultavel: Boolean(s.concealable?.concealable), tabelaDV: s.dvTable || '',
      ignorarArmadura: Number(s.ignoreArmorPercent) || 0, ignorarAbaixo: Number(s.ignoreBelowSP) || 0, slots: Number(s.installedItems?.slots) || 0, equipada: false,
      preco: Number(s.price?.market) || 0, fonte: fonteDo(s)
    }
  };
}
function armadura(doc, s) {
  const local = (sim, l) => sim ? { value: Math.max(0, (Number(l?.sp) || 0) - (Number(l?.ablation) || 0)), max: Number(l?.sp) || 0 } : { value: 0, max: 0 };
  return {
    name: doc.name, type: 'armadura', img: iconeNeon('armadura'),
    system: {
      descricao: s.description?.value || '', sp: { cabeca: local(s.isHeadLocation, s.headLocation), corpo: local(s.isBodyLocation, s.bodyLocation) },
      penalidade: Number(s.penalty) || 0, escudo: Boolean(s.isShield), pvEscudo: { value: Number(s.shieldHitPoints?.value) || 0, max: Number(s.shieldHitPoints?.max) || 0 },
      equipada: false, preco: Number(s.price?.market) || 0, fonte: fonteDo(s)
    }
  };
}
// O lote é o pacote do CORE, e o preço é o dele: 10 balas, 1 granada, 8 baterias; no Black Chrome, a munição sucata em
// 50, a de caça pequena em 100 e as de arma própria (a rede, o ácido) em 1.
function municao(doc, s) {
  return {
    name: doc.name, type: 'municao', img: iconeNeon('municao'),
    system: { descricao: s.description?.value || '', tipo: s.variety || '', efeito: s.type || 'basic', quantidade: Number(s.amount) || 0, lote: Number(s.amount) || 0, ablacao: Number(s.ablationValue ?? 1), preco: Number(s.price?.market) || 0, fonte: fonteDo(s) }
  };
}
// Os slots de opção das fundações pela wiki (system-catalog.js), onde ela diz; nas outras, os do CORE (installedItems).
// O Sensor Array: 5 na wiki ("Acrescenta cinco slots de opção ao Cyberaudio"), 3 no CORE.
const SLOTS_DA_WIKI = { 'Neural Link': 5, Cybereye: 3, 'Cyberaudio Suite': 3, Cyberarm: 4, Cyberleg: 3, 'Sensor Array': 5 };
// O cyberware e o acessório que são arma (o C11; o isWeapon do cyberware e o secondaryWeapon do itemUpgrade do CORE): os
// campos de arma deles, como os da arma (o attackable e o loadable).
function armaMontada(doc, s, ataca) {
  if (!ataca) return {};
  const { tipo, pericia, dano, cdt, aDistancia, pente, municoes, autofogo, supressivo, bonusAtaque, qualidade, falhaCritica, ocultavel, tabelaDV, ignorarArmadura, ignorarAbaixo } = arma(doc, s).system;
  return { arma: { ataca: true, tipo, pericia, dano, cdt, aDistancia, pente: pente.max, municoes, autofogo, supressivo, bonusAtaque, qualidade, falhaCritica, ocultavel, tabelaDV, ignorarArmadura, ignorarAbaixo } };
}
function cyberware(doc, s) {
  const fundacional = Boolean(s.isFoundational);
  return {
    name: doc.name, type: 'cyberware', img: iconeNeon('cyberware'),
    system: {
      descricao: s.description?.value || '', tipo: s.type || '', fundacional, tamanho: Number(s.size) || 0,
      slots: fundacional ? (SLOTS_DA_WIKI[doc.name] ?? (Number(s.installedItems?.slots) || 0)) : 0, instaladoEm: '',
      perdaHumanidade: { formula: s.humanityLoss?.roll || '0', media: Number(s.humanityLoss?.static) || 0, sofrida: 0 },
      local: s.installLocation || 'mall', instalado: false, ...armaMontada(doc, s, s.isWeapon), preco: Number(s.price?.market) || 0, fonte: fonteDo(s)
    }
  };
}
// Lesão crítica: local, se aumenta a penalidade de base do Death Save, e as DVs do paliativo e do tratamento (0 = não
// serve aquela perícia).
function lesao(doc, s) {
  return {
    name: doc.name, type: 'lesao', img: iconeNeon('lesao'),
    system: {
      descricao: s.description?.value || '', local: s.location === 'head' ? 'cabeca' : 'corpo', aumentaDeathSave: Boolean(s.deathSaveIncrease),
      paliativo: { primeirosSocorros: Number(s.quickFix?.dvFirstAid) || 0, paramedico: Number(s.quickFix?.dvParamedic) || 0 },
      tratamento: { paramedico: Number(s.treatment?.dvParamedic) || 0, cirurgia: Number(s.treatment?.dvSurgery) || 0 },
      fonte: fonteDo(s)
    }
  };
}
// Inventário: equipamento, roupa e droga, em pilha. O "usage" do CORE diz quando o efeito do equipamento vale: carregado,
// equipado, ou ligado à mão ("toggled" e o resto).
const ATIVACAO_DO_CORE = { carried: 'carregando', equipped: 'equipado' };
function equipamento(doc, s) {
  return {
    name: doc.name, type: 'equipamento', img: iconeNeon('equipamento'),
    system: {
      descricao: s.description?.value || '', quantidade: Number(s.amount) || 1, uso: 'carregando', ativacao: ATIVACAO_DO_CORE[s.usage] || 'manual',
      eletronico: Boolean(s.isElectronic), ocultavel: Boolean(s.concealable?.concealable), preco: Number(s.price?.market) || 0, fonte: fonteDo(s)
    }
  };
}
function roupa(doc, s) {
  return {
    name: doc.name, type: 'roupa', img: iconeNeon('roupa'),
    system: {
      descricao: s.description?.value || '', quantidade: Number(s.amount) || 1, uso: 'equipado', tipo: s.type || '', estilo: s.style || '',
      preco: Number(s.price?.market) || 0, fonte: fonteDo(s)
    }
  };
}
// Droga: "consumed" é o nome do efeito principal ("None" quando não tem).
function droga(doc, s) {
  return {
    name: doc.name, type: 'droga', img: iconeNeon('droga'),
    system: {
      descricao: s.description?.value || '', quantidade: Number(s.amount) || 1, uso: 'carregando', consumo: s.consumed && s.consumed !== 'None' ? s.consumed : '',
      preco: Number(s.price?.market) || 0, fonte: fonteDo(s)
    }
  };
}
// NET: o cyberdeck (os slots) e o programa (ATK, DEF, REZ, o dano e o tamanho no deck).
function cyberdeck(doc, s) {
  return {
    name: doc.name, type: 'cyberdeck', img: iconeNeon('cyberdeck'),
    system: {
      descricao: s.description?.value || '', slots: Number(s.installedItems?.slots) || 0, qualidade: s.quality || 'standard', uso: 'carregando',
      preco: Number(s.price?.market) || 0, fonte: fonteDo(s)
    }
  };
}
function programa(doc, s) {
  return {
    name: doc.name, type: 'programa', img: iconeNeon('programa'),
    system: {
      descricao: s.description?.value || '', classe: s.class || '', atk: Number(s.atk) || 0, def: Number(s.def) || 0, rez: Number(s.rez?.max ?? s.rez) || 0,
      dano: { padrao: String(s.damage?.standard ?? '0'), blackIce: String(s.damage?.blackIce ?? '0') }, tamanho: Number(s.size ?? 1), instaladoEm: '',
      preco: Number(s.price?.market) || 0, fonte: fonteDo(s)
    }
  };
}
// Upgrade: onde instala (o "type" do CORE), os slots e os modificadores que o sistema aplica: o pente do carregador (o
// CORE dá como "override"), o bônus de ataque, o SDP e os assentos (como "modifier"). O situacional (a luneta de
// precisão) fica de fora daqui: a regra dela, pela distância do alvo, está em regras.lunetaVale. O build lista.
const ALVO_DO_CORE = { weapon: 'arma', cyberdeck: 'cyberdeck', vehicle: 'veiculo' };
const MODIFICADORES = { pente: 'magazine', ataque: 'attackmod', sdp: 'sdp', assentos: 'seats' };
function upgrade(doc, s, foraDoMapa) {
  const modificadores = Object.fromEntries(Object.entries(MODIFICADORES).map(([nosso, doCore]) => {
    const m = s.modifiers?.[doCore];
    if (m?.isSituational && m.value) foraDoMapa.push(`${doc.name}: ${doCore} ${m.value} (situacional)`);
    return [nosso, m && !m.isSituational ? Number(m.value) || 0 : 0];
  }));
  return {
    name: doc.name, type: 'upgrade', img: iconeNeon('upgrade'),
    system: {
      descricao: s.description?.value || '', alvo: ALVO_DO_CORE[s.type] || 'arma', tamanho: Number(s.size) || 0, instaladoEm: '', modificadores,
      ...armaMontada(doc, s, s.modifiers?.secondaryWeapon?.configured), preco: Number(s.price?.market) || 0, fonte: fonteDo(s)
    }
  };
}
// Veículo: SDP, assentos e a velocidade (a de combate, que a wiki chama de MOVE, e a narrativa).
function veiculo(doc, s) {
  return {
    name: doc.name, type: 'veiculo', img: iconeNeon('veiculo'),
    system: {
      descricao: s.description?.value || '', sdp: { value: Number(s.sdp) || 0, max: Number(s.sdp) || 0 }, assentos: Number(s.seats) || 0,
      velocidade: { combate: Number(s.speedCombat) || 0, narrativa: s.speedNarrative || '' }, familia: false, preco: Number(s.price?.market) || 0, fonte: fonteDo(s)
    }
  };
}
// O pack de equipamento do CORE traz também os cyberdecks e duas bases de cyberware externas (Battleglove e Smart
// Glasses). Um tipo que este sistema não tem devolve null: fica de fora, e o build lista.
const TIPOS_DO_PACK_DE_EQUIPAMENTO = { gear: equipamento, cyberware, cyberdeck };
const doPackDeEquipamento = (doc, s) => TIPOS_DO_PACK_DE_EQUIPAMENTO[doc.type]?.(doc, s) ?? null;

// Itens em que a regra é a da wiki, e não o efeito do CORE: a regra fica nas regras do sistema, e o efeito sai.
const REGRA_DA_WIKI = {
  // A wiki: "+1 em tiros mirados contra alvos a 51 m ou mais"; o CORE dá +1 no mirado e no tiro único, sempre. Decisão do
  // usuário (2026-10-12): a da wiki, pela distância (regras.TELEOPTICS).
  'core_cyberware:teleoptics': 'a regra da wiki, pela distância, está em regras.TELEOPTICS'
};
const CONVERSORES = {
  'core/weapons': arma, 'core/armor': armadura, 'core/ammo': municao, 'core/cyberware': cyberware,
  'core/critical-injuries-body': lesao, 'core/critical-injuries-head': lesao,
  'core/gear': doPackDeEquipamento, 'core/clothing': roupa, 'core/drugs': droga, 'core/programs': programa, 'core/upgrades': upgrade,
  'core/vehicles': veiculo,
  // O Black Chrome (o C48): os pacotes do livro e o Black Chrome Plus (o DLC grátis, com tipos misturados); os veículos
  // desde a parte 4 (o tipo de cada um, as proteções de fábrica e o Acesso Nômade: build/conteudo-blackchrome.mjs).
  'black-chrome/weapons': arma, 'black-chrome/armor': armadura, 'black-chrome/ammo': municao, 'black-chrome/cyberware': cyberware,
  'black-chrome/gear': doPackDeEquipamento, 'black-chrome/clothing': roupa, 'black-chrome/upgrades': upgrade, 'black-chrome/vehicles': veiculo,
  'dlc/black-chrome-plus': (doc, s) => ({ weapon: arma, armor: armadura, ammo: municao, gear: equipamento, drug: droga })[doc.type]?.(doc, s) ?? null
};

// Tabelas de Lesão Crítica (2d6): faixas [mín, máx, id do item no catálogo], uma do corpo e uma da cabeça.
function converterLesoes(yaml) {
  const tabelas = {};
  for (const doc of lerPack(yaml, 'internal/critical-injury-tables')) {
    const local = /head/i.test(doc.name) ? 'cabeca' : 'corpo';
    const pack = local === 'cabeca' ? 'core_critical-injuries-head' : 'core_critical-injuries-body';
    tabelas[local] = doc.filhos.map(r => [r.range[0], r.range[1], `${pack}:${slug(r.text)}`]).sort((a, b) => a[0] - b[0]);
  }
  return tabelas;
}

// As tabelas de lesão em português da wiki (critBody e critHead em system-rules.js), pelo resultado do 2d6:
// [2d6, nome, efeito, paliativo, tratamento].
function lesoesDaWiki() {
  const texto = fs.readFileSync(path.join(raiz, '..', 'system-rules.js'), 'utf8');
  const tabela = nome => {
    const bloco = texto.match(new RegExp(`const ${nome} = \\[([\\s\\S]*?)\\n  \\];`))?.[1] || '';
    return Object.fromEntries([...bloco.matchAll(/\[(\d+), '([^']+)', '([^']+)', '([^']+)', '([^']+)'\]/g)].map(([, n, ...resto]) => [Number(n), resto]));
  };
  return { corpo: tabela('critBody'), cabeca: tabela('critHead') };
}

// Nome e descrição em português nos itens de lesão (o id do catálogo continua o do nome em inglês).
function traduzirLesoes(itens, tabelas) {
  const wiki = lesoesDaWiki();
  for (const [local, faixas] of Object.entries(tabelas)) {
    for (const [min, , id] of faixas) {
      const linha = wiki[local][min];
      const item = itens[id];
      if (!linha || !item) continue;
      const [nome, efeito, paliativo, tratamento] = linha;
      item.flags['cpr-fieldbook'].nomeOriginal = item.name;
      item.name = nome;
      item.system.descricao = `<p>${efeito}</p><p><b>Paliativo:</b> ${paliativo}. <b>Tratamento:</b> ${tratamento}.</p>`;
    }
  }
}

async function main() {
  const yaml = await prepararFonte();
  const { pericias, familias, camel, semNome } = converterPericias(yaml);
  const nomesDasPericias = Object.fromEntries(pericias.map(p => [p.id, p.nome]));
  const tabelas = converterTabelas(yaml);
  const lesoes = converterLesoes(yaml);
  const itens = {};
  const foraDoMapa = [];
  const semTipo = [];
  const contagem = {};
  for (const [pack, converter] of Object.entries(CONVERSORES)) {
    const curto = pack.replace('/', '_');
    for (const doc of lerPack(yaml, pack)) {
      const item = converter(doc, doc.system || {}, foraDoMapa);
      if (!item) { semTipo.push(`${doc.name} (${doc.type})`); continue; }
      if (['cyberware', 'equipamento', 'cyberdeck', 'armadura', 'roupa', 'upgrade'].includes(item.type)) {
        item.system.eletronico = Boolean(doc.system.isElectronic);
        item.system.endurecido = Boolean(doc.system.providesHardening);
      }
      const id = `${curto}:${slug(doc.name)}`;
      item.effects = REGRA_DA_WIKI[id] ? [] : converterEfeitos(doc, camel, foraDoMapa, nomesDasPericias);
      if (REGRA_DA_WIKI[id]) foraDoMapa.push(`${doc.name}: os efeitos do CORE (${REGRA_DA_WIKI[id]})`);
      item.flags = { 'cpr-fieldbook': { catalogo: id, origem: { sistema: 'cyberpunk-red-core', versao: VERSAO, id: doc._id } } };
      if ('endurecido' in item.system) item.flags['cpr-fieldbook'].eletronicaMigrada = true;
      itens[id] = item;
      contagem[curto] = (contagem[curto] || 0) + 1;
    }
  }
  traduzirLesoes(itens, lesoes);
  // As armas e a munição do Black Chrome que o CORE traz diferentes da wiki (build/conteudo-blackchrome.mjs).
  const doBlackChrome = corrigirBlackChrome(itens);
  // O conteúdo de 2077, da própria wiki (build/conteudo-2077.mjs), com os ids da loja.
  const de2077 = converter2077({ raizDaWiki: path.join(raiz, '..'), itensDoCore: itens, slug });
  for (const id of Object.keys(de2077)) {
    const prefixo = id.split(':')[0];
    contagem[prefixo] = (contagem[prefixo] || 0) + 1;
  }
  Object.assign(itens, de2077);
  // As modificações de armas, a regra da casa (build/conteudo-mods.mjs, da wiki: system-modificacoes.js).
  const mods = converterMods({ raizDaWiki: path.join(raiz, '..'), slug });
  contagem['mods-armas'] = Object.keys(mods).length;
  Object.assign(itens, mods);
  // A mochila média e a grande (o C115), a regra da casa: o Carryall do CORE com outro tamanho (build/conteudo-mochilas.mjs).
  const mochilas = converterMochilas(itens);
  contagem.casa = Object.keys(mochilas).length;
  Object.assign(itens, mochilas);
  // Os Black ICE da tabela da wiki, como programas do netrunner.
  const net = netDaWiki();
  for (const ice of net.ice) itens[`black-ice:${ice.id}`] = programaDeBlackIce(ice);
  contagem['black-ice'] = net.ice.length;
  fs.mkdirSync(path.join(raiz, 'dados'), { recursive: true });
  const catalogo = { fonte: `Cyberpunk RED - CORE ${VERSAO} (GPL-3, The Project Red Team), convertido por build/conteudo.mjs`, itens };
  fs.writeFileSync(path.join(raiz, 'dados', 'catalogo.json'), JSON.stringify(catalogo));
  const roles = rolesDaWiki();
  const gerado = [
    `// Gerado por build/conteudo.mjs a partir do Cyberpunk RED - CORE ${VERSAO} (GPL-3), da tabela de perícias e do criador da wiki.`,
    '// Não edite à mão: rode o build de novo.',
    `export const PERICIAS = ${JSON.stringify(pericias)};`,
    `export const FAMILIAS = ${JSON.stringify(familias)};`,
    `export const TABELAS_DV = ${JSON.stringify(tabelas)};`,
    `export const TABELAS_LESAO = ${JSON.stringify(lesoes)};`,
    `export const ROLES = ${JSON.stringify(roles.roles)};`,
    `export const ROLES_ANTIGAS = ${JSON.stringify(roles.antigas)};`,
    `export const HABILIDADES_DE_ROLE = ${JSON.stringify(roles.habilidades)};`,
    `export const BLACK_ICE = ${JSON.stringify(net.ice)};`,
    `export const DEMONIOS = ${JSON.stringify(net.demonios)};`,
    `export const TABELAS_DA_NET = ${JSON.stringify(tabelasDaNet(yaml, net.ice))};`,
    ''
  ].join('\n');
  fs.writeFileSync(path.join(raiz, 'scripts', 'gerado.mjs'), gerado);

  const semItem = Object.values(lesoes).flat().filter(([, , id]) => !itens[id]).map(([, , id]) => id);
  console.log(`Itens: ${Object.entries(contagem).map(([k, n]) => `${k} ${n}`).join(' · ')}`);
  console.log(`Black ICE: ${net.ice.length} · demônios: ${net.demonios.length} · Black Chrome corrigidos: ${doBlackChrome.length}`);
  console.log(`Perícias: ${pericias.length} (+${Object.keys(familias).length} famílias) · tabelas de DV: ${Object.keys(tabelas).length} · tabelas de lesão: ${Object.keys(lesoes).join(', ')}`);
  if (semItem.length) console.log(`Resultados de lesão sem item no catálogo: ${semItem.join(', ')}`);
  if (semNome.length) console.log(`Perícias sem nome em português na wiki: ${semNome.join(', ')}`);
  if (semTipo.length) console.log(`Sem tipo neste sistema, ficaram de fora (${semTipo.length}): ${semTipo.join(', ')}`);
  if (foraDoMapa.length) console.log(`Mudanças de efeito que ficaram de fora (${foraDoMapa.length}):\n  ${foraDoMapa.join('\n  ')}`);
}

main().catch(error => { console.error(error.message); process.exit(1); });

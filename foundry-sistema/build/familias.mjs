// As famílias de imagem dos itens do catálogo (o C144): lê o dados/catalogo.json e grava, por família, os ids em
// scripts/compartilhado/familias-do-catalogo.mjs. A família sai do tipo do item (o familiaPeloTipo) e, onde o tipo diz
// pouco (o corpo a corpo, o equipamento, a armadura, o acessório), do nome. Rode de novo quando o catálogo mudar:
// node build/familias.mjs. Não precisa do CORE.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const primeira = (nome, regras) => regras.find(([expressao]) => expressao.test(nome))?.[1] ?? null;

// Do nome para a família, por tipo do item. A primeira que casa vale; sem nenhuma, a do tipo.
const PELO_NOME = {
  arma: [[/Flamethrower|Pozhar/, 'lanca-chamas'], [/Stun Gun|Microwaver|Shrieker/, 'arma-de-choque'], [/Crossbow/, 'besta']],
  corpoACorpo: [[/Tomahawk/, 'machadinha'], [/Bat \(|Bat$/, 'taco'], [/Crowbar|Pipe/, 'pe-de-cabra'], [/Stun Baton|Bouncer/, 'bastao-de-choque'],
    [/Knuckles|FangFist|Klô|Rhinocefist/, 'soqueira'], [/Chainsaw/, 'motosserra'], [/Helicopter|Kleaver|Very Heavy Melee|Sledge/, 'marreta'],
    [/Naginata|Mono-Three/, 'naginata'], [/Combat Knife|Light Melee|Tanto/, 'faca'], [/Machete|Medium Melee|Mono-Star/, 'facao'], [/./, 'katana']],
  municao: [[/Flashbang|Smoke|Teargas|Sleep|Poison|Biotoxin|EMP/, 'granada-cilindrica']],
  armadura: [[/Skin Weave|Subdermal/, 'malha-subdermica'], [/Trench/, 'sobretudo-blindado'], [/Mimic|Corporate Island|Executive|Montage/, 'traje-social-blindado'],
    [/Leathers|Jacket|Street Viper|AirRider/, 'jaqueta-blindada'], [/Bodyweight|Netsuit|Bunker/, 'traje-inteirico'],
    [/Kevlar|Light Armorjack|Shock|Scavenged/, 'colete-leve'], [/./, 'armadura-pesada']],
  droga: [[/Antibiotic|Rapidetox|Speedheal|Stim|Surge|Immuno/, 'injetor']],
  cyberware: [[/Skin Weave|Subdermal/, 'malha-subdermica']],
  upgrade: [[/Magazine|Pente/, 'pente'], [/Scope|Mira (holo|de)/, 'mira'], [/Underbarrel|Bayonet|Bipé|Lanterna/, 'acoplado'],
    [/Supressor|Compensador|Cano|Defletor/, 'supressor'],
    [/DNA|Smartgun|Backup|Circuitry|Wiring|KRASH|Range|4Tify|Digital|NCPD|Trauma|Ziggurat|biom/, 'chip']],
  equipamento: [[/Agent|Cell Phone/, 'agent'], [/^Computer/, 'computador'], [/Carryall/, 'mochila'], [/Garment Bag/, 'bolsa'], [/Medtech Bag|CarePak/, 'kit-medico'],
    [/Tech Bag|Techtool|Duct|Lock Pick/, 'ferramentas'], [/Airhypo/, 'injetor'], [/Medscanner|Techscanner|Chemical Analyzer|Bug Det|Radar Det/, 'scanner'],
    [/Radio|Scrambler|Audio Recorder/, 'radio'], [/Braindance|Virtuality/, 'oculos-vr'], [/Binoc/, 'binoculo'], [/Video Camera|WorldSat/, 'camera'],
    [/Breathing|Aqualung|AirWell/, 'mascara'], [/Ear Prot/, 'abafador'], [/Flashlight/, 'lanterna'], [/Flare|Glow/, 'sinalizador'], [/Handcuffs/, 'algemas'],
    [/Rope/, 'corda'], [/Grapple/, 'lanca-gancho'], [/Food Stick|Kibble|MRE|Triti/, 'comida'], [/Tent|Habitat/, 'barraca'], [/Bed|Bodypillow/, 'saco-de-dormir'],
    [/Radiation Suit/, 'traje-inteirico'], [/Cryo|CO2/, 'tanque'], [/Linear Frame/, 'quadro-linear'], [/Guitar/, 'guitarra'], [/Drum|Amp|Speaker|Microphone/, 'caixa-de-som'],
    [/Vial|Lubricant|Nitro|Shower/, 'frasco'], [/Memory Chip|ChipVault|Tracer/, 'chip'], [/Streetcase|Porta-Printer|Biscuit|Drink Master/, 'maleta'],
    [/Doberman/, 'robo'], [/Sheath/, 'faca'], [/Bullet To/, 'balas-de-pistola']]
};

// A família de um item do catálogo; o que não ocupa lugar na grade (a lesão, o veículo, a arma natural) não tem.
export function familiaDoCatalogo(item, familiaPeloTipo) {
  const s = item.system ?? {};
  const doTipo = familiaPeloTipo(item);
  if (!doTipo) return null;
  if (item.type === 'arma') return primeira(item.name, PELO_NOME.arma) ?? (/Melee$/i.test(s.tipo) ? primeira(item.name, PELO_NOME.corpoACorpo) : doTipo);
  if (item.type === 'municao') return s.tipo === 'grenade' ? primeira(item.name, PELO_NOME.municao) ?? doTipo : doTipo;
  if (item.type === 'armadura') return ['escudo', 'capacete'].includes(doTipo) ? doTipo : primeira(item.name, PELO_NOME.armadura);
  return primeira(item.name, PELO_NOME[item.type] ?? []) ?? doTipo;
}
// { família: [ids] }, as famílias e os ids em ordem.
export function familiasDoCatalogo(itens, familiaPeloTipo) {
  const familias = {};
  for (const [id, item] of Object.entries(itens)) {
    const familia = familiaDoCatalogo(item, familiaPeloTipo);
    if (familia) (familias[familia] ??= []).push(id);
  }
  return Object.fromEntries(Object.keys(familias).sort().map(familia => [familia, familias[familia].sort()]));
}
export const moduloDasFamilias = familias => `// Gerado pelo build/familias.mjs; não edite. A família de imagem de cada item do catálogo (o C144): { família: 'ids' }.
export const FAMILIAS_DO_CATALOGO = {
${Object.entries(familias).map(([familia, ids]) => `  '${familia}': '${ids.join(' ')}'`).join(',\n')}
};
`;
export const ARQUIVO = path.join(raiz, 'scripts', 'compartilhado', 'familias-do-catalogo.mjs');

async function main() {
  // Na primeira vez, o arquivo ainda não existe, e o imagens-dos-itens.mjs o importa.
  if (!fs.existsSync(ARQUIVO)) fs.writeFileSync(ARQUIVO, moduloDasFamilias({}));
  const { familiaPeloTipo } = await import('../scripts/compartilhado/imagens-dos-itens.mjs');
  const familias = familiasDoCatalogo(JSON.parse(fs.readFileSync(path.join(raiz, 'dados', 'catalogo.json'), 'utf8')).itens, familiaPeloTipo);
  fs.writeFileSync(ARQUIVO, moduloDasFamilias(familias));
  console.log(`Famílias: ${Object.keys(familias).length}, com ${Object.values(familias).flat().length} itens do catálogo`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

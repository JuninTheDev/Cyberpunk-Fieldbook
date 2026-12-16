// A imagem de cada item no inventário (o C144 e o C145, a Vitrine): uma por família (a pistola pesada, o colete leve, a
// munição de rifle), no lugar de um ícone para o tipo inteiro. Serve à ficha do Foundry e à da wiki, sem o game. Os
// arquivos: icones/itens/<família>.webp (a origem deles, no ORIGEM.md de lá).
// O item do catálogo tem a família dele em familias-do-catalogo.mjs (o build/familias.mjs a decide pelo nome e pelo tipo);
// o item feito à mão, a do tipo dele.
import { FAMILIAS_DO_CATALOGO } from './familias-do-catalogo.mjs';

const DO_CATALOGO = new Map(Object.entries(FAMILIAS_DO_CATALOGO).flatMap(([familia, ids]) => ids.split(' ').map(id => [id, familia])));

const ARMAS = {
  medPistol: 'pistola-media', heavyPistol: 'pistola-pesada', vHeavyPistol: 'pistola-muito-pesada', smg: 'smg', heavySmg: 'smg-pesada', shotgun: 'escopeta',
  assaultRifle: 'rifle-de-assalto', sniperRifle: 'rifle-de-precisao', bow: 'arco', grenadeLauncher: 'lanca-granadas', rocketLauncher: 'lanca-foguetes',
  lightMelee: 'faca', medMelee: 'facao', heavyMelee: 'katana', vHeavyMelee: 'marreta', thrownWeapon: 'explosivo'
};
const MUNICOES = {
  medPistol: 'balas-de-pistola', heavyPistol: 'balas-de-pistola', vHeavyPistol: 'balas-de-pistola', paintball: 'balas-de-pistola', custom: 'balas-de-pistola',
  rifle: 'balas-de-rifle', shotgunShell: 'cartucho', shotgunSlug: 'cartucho', arrow: 'flecha', grenade: 'granada', rocket: 'foguete', battery: 'bateria'
};
const ROUPAS = {
  bottoms: 'calca', top: 'camiseta', jacket: 'jaqueta', footwear: 'calcado', hats: 'chapeu', glasses: 'oculos', mirrorshades: 'oculos', contactLenses: 'lentes', jewelry: 'joia'
};
const CYBERWARES = {
  cyberArm: 'cyber-braco', cyberLeg: 'cyber-perna', cyberEye: 'cyber-olho', cyberAudioSuite: 'cyber-audio', neuralWare: 'cyber-neural', cyberwareInternal: 'cyber-interno',
  cyberwareExternal: 'cyber-pele', fashionware: 'cyber-pele', borgware: 'quadro-linear'
};

// A família pelo tipo do item e pelos dados dele: a do item feito à mão, e o ponto de partida do build. Sem tipo
// conhecido, null (fica a imagem do item).
export function familiaPeloTipo({ type, tipo, system = {}, compat = null } = {}) {
  const t = system.tipo ?? '';
  switch (type ?? tipo) {
    case 'arma': return ARMAS[t] ?? null;
    case 'municao': return MUNICOES[t || compat?.calibre] ?? 'balas-de-pistola';
    case 'armadura': return system.escudo ? 'escudo' : system.sp && !(Number(system.sp.corpo?.max) > 0) ? 'capacete' : 'colete-leve';
    case 'roupa': return ROUPAS[t] ?? 'camiseta';
    case 'cyberware': return CYBERWARES[t] ?? 'cyber-interno';
    case 'droga': return 'comprimidos';
    case 'cyberdeck': return 'cyberdeck';
    case 'programa': return system.classe === 'blackice' ? 'black-ice' : 'programa';
    case 'upgrade': return system.alvo === 'veiculo' ? 'peca-de-veiculo' : 'peca-de-arma';
    case 'equipamento': return 'bolsa';
    default: return null;
  }
}
// O equipamento com o tamanho de mochila (o C160) é uma mochila, de onde quer que venha.
export const familiaDoItem = item => (item?.mochila ? 'mochila' : DO_CATALOGO.get(item?.catalogo) ?? familiaPeloTipo(item));

// A imagem: a que o mestre escolheu fica; no lugar do ícone neon do tipo (ou de nenhuma), a da família. pasta: onde estão
// os arquivos (cada lado tem o endereço dele). Sem família, a que o item tinha.
export function imagemDoItem(item, pasta) {
  const atual = String(item?.img ?? '');
  if (atual && !/(^|\/)icones\/neon\/[\w-]+\.svg$/.test(atual)) return atual;
  const familia = familiaDoItem(item);
  return familia ? `${pasta}/${familia}.webp` : atual;
}

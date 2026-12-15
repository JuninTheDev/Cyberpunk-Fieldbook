// A arma do cyberware que, aberta, ocupa a mão do braço dela (o C150, a decisão do mestre de 2026-12-15). Só a que a regra
// diz: a wiki (system-2077.js, a Mantis Blade e o Projectile Launch System: "a mão desse braço não segura nada";
// system-blackchrome.js, a Popup Shotgun e o Popup Net Launcher, "aberta, a mão do braço não segura nada") e o CORE 0.92.4
// (as três Popup: "Can't hold anything with this hand while activated"). As garras (Wolvers, Rippers...), o Monowire, a
// Gorilla Arm e as do pé, da boca e do dedo não dizem isso, e seguem sem ocupar a mão. Abrir e fechar não gasta Ação.
// Leitura minha: o braço direito é o da mão principal, e o esquerdo, o da secundária. Puro, sem o game: o item é o do
// itemNaRegra ({ id, name, type, catalogo, system, aberta }).
export const ARMAS_QUE_OCUPAM_A_MAO = Object.freeze({
  'core_cyberware:popup-grenade-launcher': 'Popup Grenade Launcher', 'core_cyberware:popup-melee-weapon': 'Popup Melee Weapon',
  'core_cyberware:popup-ranged-weapon': 'Popup Ranged Weapon', 'black-chrome_cyberware:popup-net-launcher': 'Popup Net Launcher',
  'black-chrome_cyberware:popup-shotgun': 'Popup Shotgun', 'cyberware-2077:mantis-blade': 'Mantis Blade',
  'cyberware-2077:projectile-launch-system': 'Projectile Launch System'
});
// Pelo catálogo ou, sem ele (o item feito à mão), pelo nome, como o ehCarryall.
export const ocupaAMao = item => item?.type === 'cyberware'
  && (item.catalogo ? Object.hasOwn(ARMAS_QUE_OCUPAM_A_MAO, item.catalogo) : Object.values(ARMAS_QUE_OCUPAM_A_MAO).includes(String(item.name ?? '').trim()));

export const MAO_DO_LADO = Object.freeze({ 'braco-direito': 'corpo:maoPrincipal', 'braco-esquerdo': 'corpo:maoSecundaria' });
export const LADO_DA_MAO = Object.freeze({ 'corpo:maoPrincipal': 'braco-direito', 'corpo:maoSecundaria': 'braco-esquerdo' });

// O lado da arma: o da fundação (o cyberbraço) onde ela está; sem fundação, ou com uma sem lado, o dela.
export function ladoDaArma(item, itens = []) {
  const fundacao = item?.system?.instaladoEm ? itens.find(outro => outro.id === item.system.instaladoEm) : null;
  return [fundacao?.system?.lado, item?.system?.lado].find(lado => Object.hasOwn(MAO_DO_LADO, lado ?? '')) ?? '';
}

// As abertas agora: [{ id, nome, mao }]. A mao sai vazia sem o lado (o capanga): ela conta nas mãos livres, sem dizer qual.
export const armasAbertas = (itens = []) => itens.filter(item => ocupaAMao(item) && item.aberta && item.system?.instalado)
  .map(item => ({ id: item.id, nome: item.name, mao: MAO_DO_LADO[ladoDaArma(item, itens)] ?? '' }));

// Em que braço abrir: o dela; sem lado, o da mão livre (a secundária primeiro, para a arma da mão principal ficar). livres:
// { [mão]: o que está nela, ou '' }, como o maosOcupadas do ator. Devolve { lado, motivo }.
export function ondeAbrir(item, itens, ocupadas = {}) {
  const lado = ladoDaArma(item, itens);
  if (lado) {
    const dentro = ocupadas[MAO_DO_LADO[lado]];
    return dentro ? { lado, motivo: `a mão desse braço está com ${dentro}. Largue (não gasta Ação) ou guarde antes de abrir.` } : { lado, motivo: '' };
  }
  const livre = ['corpo:maoSecundaria', 'corpo:maoPrincipal'].find(mao => !ocupadas[mao]);
  return livre ? { lado: LADO_DA_MAO[livre], motivo: '' } : { lado: '', motivo: 'as duas mãos estão ocupadas. Largue (não gasta Ação) ou guarde uma arma antes de abrir.' };
}

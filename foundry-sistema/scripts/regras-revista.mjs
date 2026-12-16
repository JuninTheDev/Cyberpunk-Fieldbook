// A revista (o C154; a escolha 19A do usuário, 2026-12-15), a parte pura: o que os outros veem no personagem. As mãos e as
// costas ficam à vista, como o que está vestido. O coldre, os bolsos e o cinto escondem só o que é ocultável (o campo do
// catálogo, na arma e no equipamento); a munição, a droga, o programa e o acessório não têm o campo e se escondem, por
// serem pequenos (leitura minha). A mochila esconde tudo até ser revistada. A arma do cyberware só aparece aberta (o C150).
import { ehArmaMontadaEmItem } from './armas-cyberware.mjs';
import { estaAMao } from './compartilhado/prontidao.mjs';
import { mochilaDoLugar } from './compartilhado/regras-grade.mjs';
import { ocupaAMao } from './regras-armas-abertas.mjs';

const MIUDOS = ['municao', 'droga', 'programa', 'upgrade', 'cyberware'];
const ESCONDEM = ['coldre', 'bolsos', 'cinto', 'corpo:emUso'];
export const GRUPOS_DA_REVISTA = { vista: 'À vista', escondido: 'Escondido sob a roupa', mochila: 'Na mochila', cyberware: 'No cyberware, fechado', organizar: 'Sem lugar definido' };

const seEsconde = item => (['arma', 'equipamento'].includes(item.type) ? Boolean(item.system.ocultavel) : MIUDOS.includes(item.type));

// Onde o item aparece na revista: uma chave de GRUPOS_DA_REVISTA, ou null (o que ficou em casa ou no veículo, o que está
// dentro de outro item, a lesão, o cyberware que não é arma). item: o da regra (itemNaRegra); itens: os do personagem, para a
// mochila que está com ele e fora das costas ("Para organizar"; o C161).
export function grupoNaRevista(item, itens = []) {
  if (item.type === 'cyberware' && item.system.instalado) return ocupaAMao(item) ? (item.aberta ? 'vista' : 'cyberware') : null;
  if (item.montada || ehArmaMontadaEmItem(item)) return null;
  const lugar = item.grade?.lugar;
  if (lugar === 'organizar') return 'organizar';
  const dona = mochilaDoLugar(lugar);
  if (dona !== null) return itens.find(outro => outro.id === dona)?.grade?.lugar === 'organizar' ? 'mochila' : null;
  if (!lugar || !estaAMao(lugar)) return null;
  if (lugar === 'mochila') return 'mochila';
  return ESCONDEM.includes(lugar) && seEsconde(item) ? 'escondido' : 'vista';
}

// Os itens pelos grupos, na ordem da lista: [{ id, rotulo, itens }], sem os vazios.
export function revistar(itens) {
  return Object.entries(GRUPOS_DA_REVISTA).map(([id, rotulo]) => ({ id, rotulo, itens: itens.filter(item => grupoNaRevista(item, itens) === id) })).filter(grupo => grupo.itens.length);
}

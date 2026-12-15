// A trava das drogas e dos remédios na mesa (o C153; as regras em regras-remedios.mjs): o jogador que usa uma droga sem o
// Airhypo, um remédio sem ser Medtech ou acima do limite não usa; o pedido vai para o mestre ativo, com os motivos, e quem
// usa é o navegador do mestre, se ele liberar. O mestre, pela ficha, usa direto, e o cartão diz o que ele liberou. O capanga
// não tem travas (é do mestre).
import { CANAL, esc, souOMestreAtivo } from './combate/apoio.mjs';
import { SISTEMA } from './config.mjs';
import { estaComOPersonagem } from './regras-grade-ator.mjs';
import { ehAirhypo, remedioDoItem, textoDasTravas, travasDoUso } from './regras-remedios.mjs';

const TIPO = 'liberarDroga';
const FLAG_DOS_USOS = 'remedios';
const catalogoDe = item => item.getFlag(SISTEMA, 'catalogo') ?? '';

// As travas de uma droga, agora, para o personagem que está com ela.
export function travasDa(droga) {
  const ator = droga.actor;
  if (ator?.type !== 'personagem') return [];
  const airhypo = ator.items.some(item => ehAirhypo({ type: item.type, name: item.name, catalogo: catalogoDe(item), instalado: item.system.instalado, quantidade: item.system.quantidade })
    && (item.type === 'cyberware' || estaComOPersonagem(item)));
  return travasDoUso({ catalogo: catalogoDe(droga), name: droga.name }, {
    airhypo, medtech: ator.system.roles.some(role => role.nome === 'Medtech'), hp: ator.system.hp.value,
    usos: ator.getFlag(SISTEMA, FLAG_DOS_USOS) ?? {}, agora: game.time.worldTime
  });
}

// Depois de usar: o remédio com limite anota a hora em quem tomou.
export async function anotarUso(droga) {
  const remedio = remedioDoItem({ catalogo: catalogoDe(droga), name: droga.name });
  if (remedio && droga.actor?.type === 'personagem') await droga.actor.setFlag(SISTEMA, FLAG_DOS_USOS, { [remedio]: game.time.worldTime });
}

// O jogador travado: o aviso com os motivos e o pedido ao mestre (sem mestre conectado, só o aviso).
export function pedirLiberacao(droga, motivos) {
  const mestre = game.users.activeGM;
  ui.notifications.warn(`${textoDasTravas(droga.name, motivos)} ${mestre ? 'Pedi ao mestre para liberar.' : 'Só o mestre libera, e ele não está conectado.'}`);
  if (mestre) game.socket.emit(CANAL, { tipo: TIPO, acao: 'pedir', droga: droga.uuid });
}

// No mestre: a pergunta, com os motivos conferidos de novo aqui. usar: a função que usa a droga (drogas.mjs).
async function receber({ droga: uuid }, remetente, usar) {
  const droga = fromUuidSync(uuid), usuario = game.users.get(remetente);
  if (droga?.type !== 'droga' || !usuario || !droga.actor?.testUserPermission(usuario, 'OWNER')) return;
  const motivos = travasDa(droga);
  const libera = !motivos.length || await foundry.applications.api.DialogV2.confirm({
    window: { title: `Liberar ${droga.name}?`, icon: 'fa-solid fa-syringe' }, classes: [SISTEMA, 'liberar-droga', 'themed', 'theme-dark'], rejectClose: false,
    content: `<p><b>${esc(usuario.name)}</b> quer usar ${esc(droga.name)} em <b>${esc(droga.actor.name)}</b>.</p><ul>${motivos.map(motivo => `<li>${esc(motivo)}</li>`).join('')}</ul>`,
    yes: { label: 'Liberar o uso' }, no: { label: 'Não liberar' }
  });
  if (libera) await usar(droga);
  else game.socket.emit(CANAL, { tipo: TIPO, acao: 'recusar', para: usuario.id, nome: droga.name });
}

export function registrarLiberacao(usar) {
  Hooks.once('ready', () => game.socket.on(CANAL, (mensagem, remetente) => {
    if (mensagem?.tipo !== TIPO) return;
    if (mensagem.acao === 'pedir' && souOMestreAtivo()) receber(mensagem, remetente, usar).catch(erro => console.error(`${SISTEMA} | liberar a droga`, erro));
    if (mensagem.acao === 'recusar' && mensagem.para === game.user.id && game.users.get(remetente)?.isGM) ui.notifications.warn(`O mestre não liberou ${esc(mensagem.nome)}.`);
  }));
}

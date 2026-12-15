// As travas das drogas e dos remédios (o C153; a escolha 20B do usuário, 2026-12-15: o sistema trava, e só o mestre libera),
// a parte pura. A regra é a da wiki: tomar uma droga pede um Airhypo (Regras, "Drogas de rua", p. 227–229); os remédios do
// Medtech, "só um Medtech sabe aplicar", com o limite de cada um (Equipamento médico, "Farmacêuticos do Medtech", p.
// 149–150): o Speedheal e o Stim, 1 por dia; o Surge, 1 por semana; o Antibiótico, um efeito por vez (ele dura uma semana);
// o Speedheal não funciona em quem está Mortalmente Ferido.
import { REMEDIOS, remedioDoItem } from './compartilhado/grupo.mjs';

const DIA = 86400, SEMANA = 7 * DIA;
export const LIMITE_DOS_REMEDIOS = {
  antibiotic: { segundos: SEMANA, texto: 'um efeito por vez, e o dele dura uma semana' },
  speedheal: { segundos: DIA, texto: 'só 1 por dia' },
  stim: { segundos: DIA, texto: 'só 1 por dia' },
  surge: { segundos: SEMANA, texto: 'só 1 por semana' }
};

// O Airhypo: o item, ou o Cyberdedo Airhypo instalado (Black Chrome, p. 24). Pelo catálogo ou, sem ele, pelo nome.
const AIRHYPOS = { equipamento: 'core_gear:airhypo', cyberware: 'black-chrome_cyberware:airhypo-cyberfinger' };
export const ehAirhypo = ({ type = '', name = '', catalogo = '', instalado = false, quantidade = 1 } = {}) => Object.hasOwn(AIRHYPOS, type)
  && (type === 'cyberware' ? Boolean(instalado) : Number(quantidade) > 0) && (catalogo ? catalogo === AIRHYPOS[type] : /airhypo/i.test(name));

const falta = segundos => (segundos >= DIA ? `${Math.ceil(segundos / DIA)} dia${Math.ceil(segundos / DIA) === 1 ? '' : 's'}` : segundos >= 3600 ? `${Math.ceil(segundos / 3600)} h` : `${Math.ceil(segundos / 60)} min`);

// O que impede o uso agora: uma lista de motivos (vazia: pode usar). droga: { catalogo, name }; usos: { [remédio]: quando foi
// o último, no tempo do mundo }, do personagem que toma.
export function travasDoUso(droga, { airhypo = false, medtech = false, hp = null, usos = {}, agora = 0 } = {}) {
  const motivos = [];
  if (!airhypo) motivos.push('falta um Airhypo com o personagem');
  const remedio = remedioDoItem(droga);
  if (!remedio) return motivos;
  if (!medtech) motivos.push('só um Medtech sabe aplicar');
  if (remedio === 'speedheal' && hp !== null && hp < 1) motivos.push('não funciona em quem está Mortalmente Ferido');
  const limite = LIMITE_DOS_REMEDIOS[remedio], ultimo = usos?.[remedio];
  // O relógio do mundo que voltou atrás (o mestre corrigiu a hora) não prende ninguém.
  if (limite && Number.isFinite(ultimo) && ultimo <= agora && agora - ultimo < limite.segundos) motivos.push(`${limite.texto} (falta ${falta(limite.segundos - (agora - ultimo))})`);
  return motivos;
}

export const textoDasTravas = (nome, motivos) => `${nome}: ${motivos.join('; ')}.`;
export { REMEDIOS, remedioDoItem };

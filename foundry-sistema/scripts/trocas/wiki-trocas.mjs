// As trocas combinadas na wiki (o C126; o plano em trocas-plano/PLANO.md). Os jogadores combinam a troca na página do
// personagem, com a mesa fechada; com os dois de acordo na mesma versão, ela fica pronta e espera o Foundry
// (api-trocas.js). Aqui, o mestre ativo, com "Mandar a ficha para a wiki" ligado, lê as prontas da campanha deste mundo
// (/api/trocas/pendentes), faz cada uma pelo trocas/troca.mjs (a ação daWiki: o Balcão, o executor, o recibo e o
// registro, com o mesmo id da wiki) e responde à wiki: feita, com o número do recibo, ou recusada, com o motivo. A
// resposta sai do estado do Foundry (a troca e o registro): a que se perdeu vai de novo na volta seguinte, sem fazer a
// troca duas vezes. A troca só fica pronta com a mesa fechada: o mestre a faz quando o mundo abre (a pergunta de 15 s,
// a mesma do inventário), e responde quando a troca da wiki muda aqui (o mestre aprovou ou recusou no Balcão).
import { SISTEMA } from '../config.mjs';
import { souOMestreAtivo } from '../combate/apoio.mjs';
import * as R from '../compartilhado/regras-troca.mjs';
import { atorLigado, campanhaDoMundo, wikiFetch } from '../wiki.mjs';
import { CONFIGURACAO, numeroDoRecibo, pedir, registroDasTrocas, todasAsTrocas, trocaPorId } from './troca.mjs';

const PERGUNTA = 15000;
const souQuemFaz = () => Boolean(game.settings.get(SISTEMA, 'wikiMesa')) && souOMestreAtivo();

// O que a mesa diz desta troca agora: feita (com o recibo), recusada (com o motivo) ou nada (ainda não chegou, ou anda:
// na fila do Balcão, sendo feita).
export function respostaDaMesa(id) {
  const linha = registroDasTrocas().find(l => l.id === id);
  if (linha) return { estado: 'feita', recibo: linha.numero };
  const troca = trocaPorId(id);
  if (troca?.estado === 'concluida') return { estado: 'feita', recibo: numeroDoRecibo(troca) };
  if (troca?.estado === 'cancelada' || troca?.estado === 'falhou') return { estado: 'recusada', motivo: troca.motivo || 'A troca não fechou.' };
  return null;
}

// Faz a troca que chegou: os atores ligados aos dois personagens, e a ação do mestre. Sem um deles neste mundo: o mundo
// da campanha recusa; o mundo sem campanha espera (a troca pode ser de outra mesa).
async function fazer(daWiki, campanha) {
  const atores = Object.fromEntries(R.LADOS.map(lado => [lado, atorLigado(daWiki.personagens?.[lado], daWiki.lados?.[lado]?.personagem)]));
  const falta = R.LADOS.find(lado => !atores[lado]);
  if (falta) return campanha?.id ? { estado: 'recusada', motivo: `${daWiki.lados[falta].nome || 'Um personagem'} não está neste mundo.` } : null;
  const troca = R.trocaDaWikiNoFoundry(daWiki, {
    a: { id: atores.a.id, nome: atores.a.name }, b: { id: atores.b.id, nome: atores.b.name }, criador: game.user.id, agora: Date.now()
  });
  const feito = await pedir('daWiki', { troca });
  // Espera (as trocas travadas, o combate): a volta seguinte tenta de novo.
  if (!feito.ok && !feito.espera) return { estado: 'recusada', motivo: feito.motivo };
  return respostaDaMesa(daWiki.id);
}

async function responder(id, resposta) {
  const corpo = resposta.estado === 'feita' ? { recibo: resposta.recibo } : { motivo: resposta.motivo };
  await wikiFetch(`/api/trocas/${encodeURIComponent(id)}/${resposta.estado}`, { method: 'POST', body: corpo });
}

// Uma volta: as prontas da campanha deste mundo. Devolve quantas respondeu.
async function umaVolta() {
  if (!souQuemFaz()) return 0;
  const campanha = await campanhaDoMundo();
  if (campanha?.erro) return 0;
  const { trocas = [] } = await wikiFetch(`/api/trocas/pendentes${campanha?.id ? `?campanha=${encodeURIComponent(campanha.id)}` : ''}`);
  let respondidas = 0;
  for (const daWiki of trocas) {
    let resposta = respostaDaMesa(daWiki.id);
    if (!resposta && !trocaPorId(daWiki.id)) resposta = await fazer(daWiki, campanha);
    if (!resposta) continue;
    await responder(daWiki.id, resposta);
    respondidas++;
  }
  return respondidas;
}

// Faz e responde o que está pronto na wiki (a pergunta de 15 s, a mudança no Balcão, as macros e os testes). Uma volta
// por vez: o pedido que chega no meio pede outra volta no fim.
let rodando = null;
let deNovo = false;
export function aplicarTrocasDaWiki() {
  if (rodando) { deNovo = true; return rodando; }
  rodando = (async () => {
    let total = 0;
    do { deNovo = false; total += await umaVolta(); } while (deNovo);
    return total;
  })().finally(() => { rodando = null; });
  return rodando;
}
const tentar = () => aplicarTrocasDaWiki().catch(erro => console.debug(`${SISTEMA} | trocas da wiki:`, erro.message));

// As trocas da wiki aqui (o id e o estado): mudou uma (o Balcão aprovou ou recusou), a wiki fica sabendo.
const marcaDasDaWiki = () => todasAsTrocas().filter(troca => troca.origem === 'wiki').map(troca => `${troca.id}:${troca.estado}`).join(',');

export function registrarTrocasDaWiki() {
  Hooks.once('ready', () => {
    let marca = marcaDasDaWiki();
    Hooks.on('updateSetting', configuracao => {
      if (configuracao.key !== `${SISTEMA}.${CONFIGURACAO}` || !souQuemFaz()) return;
      const nova = marcaDasDaWiki();
      if (nova === marca) return;
      marca = nova;
      tentar();
    });
    setTimeout(() => { if (souQuemFaz()) tentar(); }, 5000);
    setInterval(() => { if (souQuemFaz()) tentar(); }, PERGUNTA);
  });
}

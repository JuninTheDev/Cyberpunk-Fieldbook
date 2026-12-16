// O menu de contexto do inventário na mesa (o C158): as ações de cada item e de cada lugar, na ficha do personagem e na do
// contêiner. A grade já traz as dela (mover, girar, dividir, juntar, abrir), e a ordem, a marcação e os gestos são do
// compartilhado/menu-da-grade.mjs. Aqui só se chama o que a ficha já fazia por um botão: nada de regra nova.
import { CATEGORIAS_DO_CONTEINER, SISTEMA } from './config.mjs';
import { abrirArma, conferirAbrir, cyberwareQueAbre, estaAberta, fecharArma } from './armas-abertas.mjs';
import { instalarComCirurgia } from './cirurgia.mjs';
import { pegarDoConteiner } from './conteiner.mjs';
import { acabouOEfeito, usarDroga } from './drogas.mjs';
import { alternarItemFavorito, FLAG_FAVORITO } from './macros.mjs';
import { abrirInstalarEm, tipoDaPeca } from './montagem-da-arma.mjs';
import { comJanela, trocarMunicao } from './painel/acoes.mjs';
import { custoDaCompra, quantidadeDe } from './regras.mjs';
import { estaComOPersonagem } from './regras-grade-ator.mjs';
import { MAO_DO_LADO } from './regras-armas-abertas.mjs';
import { pedeCirurgia } from './regras-cirurgia.mjs';
import { abrirSegredo } from './segredo-do-item.mjs';
import { motivoDoItem } from './compartilhado/regras-troca.mjs';
import { abrirEntregar } from './trocas/entregar.mjs';

const { DialogV2 } = foundry.applications.api;
const esc = texto => foundry.utils.escapeHTML(String(texto));
const MAOS = ['corpo:maoPrincipal', 'corpo:maoSecundaria'];
// O que se cria pelo menu: o que tem lugar na grade.
const TIPOS_QUE_SE_CRIAM = CATEGORIAS_DO_CONTEINER.filter(tipo => !['veiculo', 'programa', 'arquitetura'].includes(tipo));
// A mochila (o C160) é um equipamento com o tamanho, logo depois dele.
const criar = fazer => ({ id: 'criar', texto: 'Criar item', icone: 'criar', filhos: TIPOS_QUE_SE_CRIAM.flatMap(tipo => (tipo === 'equipamento' ? [tipo, 'mochila'] : [tipo]))
  .map(tipo => ({ id: `criar:${tipo}`, texto: tipo === 'mochila' ? 'Mochila' : game.i18n.localize(`TYPES.Item.${tipo}`), fazer: () => fazer(tipo) })) });
const doMestre = doc => (game.user.isGM ? { segredo: { texto: 'Segredo…', icone: 'segredo', fazer: () => abrirSegredo(doc) } } : {});
const apagar = fazer => ({ apagar: { texto: 'Apagar…', icone: 'apagar', perigo: true, fazer } });
// Ao abrir, o menu do Foundry e a dica que estavam na tela saem.
export const aoAbrirOMenu = () => { ui.context?.close?.({ animate: false }); game.tooltip?.deactivate(); };

// A instalação que não pede cirurgia é na hora, e leva a Humanidade: pelo menu, pergunta antes.
async function instalar(ator, doc) {
  if (!pedeCirurgia(doc.system.local)) {
    const { formula, media } = doc.system.perdaHumanidade ?? {};
    const perda = formula && formula !== '0' ? ` A perda de Humanidade (${esc(formula)}) se rola agora.` : Number(media) ? ` A perda de Humanidade é ${Number(media)}.` : '';
    const ok = await DialogV2.confirm({ window: { title: `Instalar ${doc.name}` }, rejectClose: false, content: `<p>Instalar <b>${esc(doc.name)}</b>? Não pede cirurgia.${perda}</p>` });
    if (!ok || !ator.items.has(doc.id)) return null;
  }
  return instalarComCirurgia(ator, doc);
}

// O item na ficha do personagem. ficha: { principal() ({ texto, motivo } ou null),
// fazerPrincipal(), bancada(), apagar() }. Só leitura (a ficha de outro): fica o Abrir da grade.
export function acoesDoPersonagem(doc, { editavel, ficha }) {
  if (!doc || !editavel) return {};
  const ator = doc.actor, s = doc.system, onde = doc.getFlag(SISTEMA, 'grade')?.lugar ?? '';
  const comEle = estaComOPersonagem(doc), naMao = MAOS.includes(onde);
  const acoes = {};
  if (doc.type === 'arma') {
    // Empunhar, ou trocar com o que está na mão (o C147), como a ação principal do painel.
    const principal = naMao ? null : ficha.principal();
    if (principal) acoes.lugar = { ...principal, icone: 'mao', move: true, fazer: () => ficha.fazerPrincipal() };
    const max = Number(s.pente?.max) || 0, atual = Number(s.pente?.value) || 0;
    if (s.aDistancia !== false && max && comEle) {
      const servem = ator.items.filter(outro => doc.municaoAMao(outro));
      const guardada = !servem.length && ator.items.some(outro => doc.municaoCompativel(outro));
      acoes.recarregar = { texto: 'Recarregar', icone: 'recarregar', atalho: `${atual}/${max}`, fazer: () => doc.recarregar(),
        motivo: atual >= max ? 'O pente está cheio.' : servem.length ? '' : guardada ? 'A munição está guardada ou em "Para organizar".' : 'Nenhuma munição serve.' };
      if (servem.length > 1) acoes.trocarMunicao = { texto: 'Trocar munição…', icone: 'municao', fazer: () => trocarMunicao(ator, doc.id) };
    }
    if (max && atual) acoes.descarregar = { texto: 'Descarregar', icone: 'guardar', fazer: () => doc.descarregar() };
    if (naMao) acoes.atacar = { texto: 'Atacar', icone: 'atacar', motivo: doc.motivoSemAtaque, fazer: evento => doc.atacar({ perguntar: comJanela(evento) }) };
    acoes.bancada = { texto: 'Bancada', icone: 'ferramenta', fazer: () => ficha.bancada() };
  }
  if (doc.type === 'municao' && comEle) {
    // Na arma da mão principal, na da outra mão ou na primeira que está com o personagem.
    const vez = arma => { const i = MAOS.indexOf(arma.getFlag(SISTEMA, 'grade')?.lugar); return i < 0 ? MAOS.length : i; };
    const arma = ator.items.filter(outro => outro.type === 'arma' && !outro.system.instaladoEm && outro.system.pente?.max && estaComOPersonagem(outro) && outro.municaoAMao(doc)
      && (outro.system.pente.value < outro.system.pente.max || outro.system.carregada !== doc.id)).sort((a, b) => vez(a) - vez(b))[0];
    if (arma) acoes.carregar = { texto: `Carregar em ${arma.name}`, icone: 'recarregar', atalho: `${arma.system.pente.value}/${arma.system.pente.max}`, fazer: () => arma.recarregar({ municao: doc }) };
  }
  if (doc.type === 'droga') {
    if (comEle) acoes.usar = { texto: 'Usar', icone: 'usar', motivo: s.quantidade < 1 ? 'Sem doses.' : '', fazer: () => usarDroga(doc) };
    if (doc.getFlag(SISTEMA, 'sobEfeito')) acoes.acabou = { texto: 'O efeito acabou', icone: 'desfazer', fazer: () => acabouOEfeito(doc) };
  }
  if (doc.usavelAMao && (comEle || doc.emUso)) acoes.usar = { texto: doc.emUso ? 'Desligar' : 'Usar', icone: 'usar', motivo: doc.inoperante ? `Parado: ${doc.motivoInoperante}.` : '', fazer: () => doc.usar() };
  if (doc.type === 'armadura' && ['cabeca', 'corpo'].some(local => s.sp[local].max && s.sp[local].value < s.sp[local].max)) acoes.consertar = { texto: 'Consertar', icone: 'ferramenta', fazer: () => doc.consertar() };
  if (tipoDaPeca(doc) && !s.instaladoEm) acoes.instalarEm = { texto: 'Instalar em…', icone: 'instalar', fazer: () => abrirInstalarEm(doc) };
  if (doc.type === 'cyberware' && !s.instalado) acoes.instalar = { texto: 'Instalar…', icone: 'instalar', fazer: () => instalar(ator, doc) };
  if (ator.type === 'personagem' && !ator.isToken && !motivoDoItem(doc, ator.items.contents)) acoes.entregar = { texto: 'Entregar…', icone: 'entregar', fazer: () => abrirEntregar(doc) };
  const favorito = Boolean(doc.getFlag(SISTEMA, FLAG_FAVORITO));
  acoes.favoritar = { texto: favorito ? 'Tirar dos favoritos' : 'Favoritar', icone: 'favorito', fazer: () => alternarItemFavorito(doc) };
  return { ...acoes, ...doMestre(doc), ...apagar(() => ficha.apagar()) };
}

// Um lugar da ficha: a mão com a arma de cyberware aberta (o C150), a mão livre onde uma abre, e a grade.
export function acoesDoLugar(ator, lugar, { editavel, ficha, podeCriar = false }) {
  if (!editavel) return [];
  const armaDe = cyber => ator.items.find(item => item.type === 'arma' && item.getFlag(SISTEMA, 'armaDoCyberware') === cyber.id);
  if (lugar.aberta) {
    const cyber = ator.items.get(lugar.aberta.id), arma = cyber && armaDe(cyber);
    return cyber ? [[
      { id: 'fechar', texto: `Fechar ${cyber.name}`, icone: 'fechar', fazer: () => fecharArma(cyber) },
      ...(arma ? [{ id: 'atacar', texto: 'Atacar', icone: 'atacar', motivo: arma.motivoSemAtaque, fazer: evento => arma.atacar({ perguntar: comJanela(evento) }) }] : []),
      { id: 'abrir', texto: 'Abrir ficha', icone: 'abrir', fazer: () => cyber.sheet.render(true) }
    ]] : [];
  }
  if (MAOS.includes(lugar.id)) {
    const abrem = ator.items.filter(item => item.type === 'cyberware' && item.system.instalado && !estaAberta(item) && cyberwareQueAbre(item)).filter(item => {
      const { lado, motivo } = conferirAbrir(item);
      return !motivo && (!lado || MAO_DO_LADO[lado] === lugar.id);
    });
    return [abrem.map(item => ({ id: `armar:${item.id}`, texto: `Abrir ${item.name}`, icone: 'usar', fazer: () => abrirArma(item) }))];
  }
  if (lugar.tipo === 'encaixe') return [];
  const arrumar = { id: 'arrumar', texto: 'Arrumar tudo', icone: 'arrumar', fazer: () => ficha.arrumar() };
  if (lugar.id === 'organizar') return [[arrumar]];
  return [[arrumar, { id: 'kits', texto: 'Kits…', icone: 'kit', fazer: () => ficha.kits() }], podeCriar ? [criar(tipo => ficha.criar(tipo))] : []];
}

// O item no contêiner (o saque, o esconderijo). para: com quem a ficha troca; ficha: { parte(), apagar() }.
export function acoesDoConteiner(doc, { para, podeApagar, ficha }) {
  if (!doc) return {};
  const conteiner = doc.actor, quantidade = quantidadeDe(doc.type, doc.system);
  const acoes = {};
  if (conteiner.isOwner) {
    const semQuem = para ? '' : 'Escolha com quem trocar, ao lado.';
    const custo = conteiner.system.permissoes.deGraca ? 0 : custoDaCompra(doc.type, doc.system, quantidade);
    const levar = async () => {
      if (custo && !await DialogV2.confirm({ window: { title: `Comprar ${doc.name}` }, rejectClose: false, content: `<p>${esc(para.name)} compra ${quantidade > 1 ? `${quantidade}× ` : ''}<b>${esc(doc.name)}</b> por ${custo}eb?</p>` })) return null;
      return pegarDoConteiner(conteiner, doc, { para });
    };
    acoes.levar = { texto: custo ? `Comprar por ${custo}eb…` : para ? `Pegar para ${para.name}` : 'Pegar', icone: 'guardar', motivo: semQuem, fazer: levar };
    if (quantidade > 1) acoes.levarParte = { texto: custo ? 'Comprar uma parte…' : 'Pegar uma parte…', icone: 'dividir', motivo: semQuem, fazer: () => ficha.parte() };
  }
  return { ...acoes, ...doMestre(doc), ...(podeApagar ? apagar(() => ficha.apagar()) : {}) };
}
export const lugarDoConteiner = ({ editavel, podeCriar, ficha }) => [
  editavel ? [{ id: 'arrumar', texto: 'Arrumar tudo', icone: 'arrumar', fazer: () => ficha.arrumar() }] : [],
  podeCriar ? [criar(tipo => ficha.criar(tipo))] : []
];

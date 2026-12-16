// O menu de contexto do inventário (o C158, pedido pelo usuário em 2026-12-16): o botão direito, a tecla Menu, o Shift+F10 e,
// no toque, segurar e soltar ou o ⋯ da folha abrem, num item ou num lugar, o que se faz com ele ali. Um menu só para a ficha
// do Foundry, o contêiner e a wiki: quem usa a grade diz as ações (a opção menu do ligarGrade), e aqui ficam a ordem
// delas, a marcação e os gestos do menu. Sem o Foundry: a wiki carrega o mesmo arquivo.
// Uma ação: { id, texto, icone, motivo (apagada, com o porquê), atalho, perigo, filhos (a gaveta), move, fazer(evento) }.
const esc = texto => String(texto ?? '').replace(/[&<>"']/g, letra => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letra]);

// ---------------- A ordem ----------------
// As linhas de cada tipo de item, da mais usada na mesa para a menos, em grupos (o juiz da equipe do inventário). O que não
// está na lista e o que passa do limite vão para o "Mais"; o raro fica sempre lá.
const ORDEM = Object.freeze({
  naMao: ['recarregar atacar trocarMunicao', 'lugar mover', 'abrir'],
  arma: ['lugar pegar recarregar', 'mover girar', 'entregar abrir'],
  municao: ['carregar lugar pegar juntar dividir', 'mover', 'entregar abrir'],
  droga: ['usar acabou lugar pegar', 'dividir mover', 'entregar abrir'],
  equipamento: ['usar lugar equipar pegar', 'dividir mover', 'entregar abrir'],
  roupa: ['lugar pegar', 'dividir mover', 'entregar abrir'],
  upgrade: ['instalarEm lugar', 'mover girar', 'entregar abrir'],
  cyberware: ['lugar', 'mover girar', 'entregar instalar abrir'],
  conteiner: ['levar levarParte', 'dividir juntar girar mover', 'abrir'],
  outros: ['lugar equipar pegar', 'mover girar', 'entregar abrir']
});
const RARAS = ['bancada', 'descarregar', 'consertar', 'favoritar', 'segredo', 'apagar'];
// As que saem da frente primeiro, quando não cabem todas.
const CEDEM = ['girar', 'juntar', 'trocarMunicao', 'dividir', 'entregar'];
export const LINHAS_A_VISTA = 7;

// O menu de um item: { grupos: [[ação]], mais: [ação] }. acoes: { [id]: ação } (a ausente ou null não aparece). No máximo
// LINHAS_A_VISTA linhas, contando a do "Mais"; só uma no "Mais" fica à vista, se couber. qual: a chave da ORDEM.
export function montarMenu(qual, acoes) {
  const tem = id => Boolean(acoes[id]);
  const ordem = ORDEM[qual] ?? ORDEM.outros;
  const grupos = [['desfazer'], ...ordem.map(grupo => grupo.split(' '))].map(grupo => grupo.filter(tem));
  const nasLinhas = new Set(grupos.flat());
  const raras = RARAS.filter(tem);
  const sobra = Object.keys(acoes).filter(id => tem(id) && !nasLinhas.has(id) && !RARAS.includes(id));
  const conta = () => grupos.flat().length;
  const temMais = () => raras.length + sobra.length > 1;
  // O que sobrou e ainda cabe entra antes do "Abrir".
  while (sobra.length && conta() + (raras.length || sobra.length > 1 ? 1 : 0) < LINHAS_A_VISTA) {
    const ultimo = grupos.findLast(grupo => grupo.length) ?? grupos[0];
    ultimo.splice(ultimo.at(-1) === 'abrir' ? ultimo.length - 1 : ultimo.length, 0, sobra.shift());
  }
  for (const id of CEDEM) {
    if (conta() + (temMais() ? 1 : 0) <= LINHAS_A_VISTA) break;
    const grupo = grupos.find(outro => outro.includes(id));
    if (grupo) { grupo.splice(grupo.indexOf(id), 1); sobra.push(id); }
  }
  const mais = [...sobra, ...raras];
  if (mais.length === 1 && conta() < LINHAS_A_VISTA) grupos.push(mais.splice(0));
  const com = id => ({ id, ...acoes[id] });
  return { grupos: grupos.filter(grupo => grupo.length).map(grupo => grupo.map(com)), mais: mais.map(com) };
}

// As linhas da frente: os grupos e, com o que mostrar, o "Mais".
const DESTACAM = ['lugar', 'equipar', 'pegar', 'usar', 'recarregar', 'carregar', 'levar', 'instalarEm', 'por', 'fechar'];
const gruposDaFrente = ({ grupos, mais = [] }) => (mais.length ? [...grupos, [{ id: 'mais', texto: 'Mais', icone: 'mais', filhos: mais }]] : grupos);
// A ação pelo caminho das gavetas abertas (o "Mais" não conta: de um desenho para o outro, a linha pode entrar ou sair dele).
export function acharAcao(modelo, caminho, id) {
  if (id === 'mais') return modelo.mais?.length ? { id: 'mais', texto: 'Mais', filhos: modelo.mais } : null;
  let lista = [...modelo.grupos.flat(), ...(modelo.mais ?? [])];
  for (const gaveta of caminho) if (gaveta !== 'mais') lista = lista.find(acao => acao.id === gaveta)?.filhos ?? [];
  return lista.find(acao => acao.id === id) ?? null;
}

// A próxima linha pelo teclado: as setas dão a volta, Home e End vão às pontas, e a letra vai à próxima que começa com ela
// (sem acento). Devolve o índice, ou null para a tecla que não anda.
const semAcento = texto => String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function andarNoMenu(textos, atual, tecla) {
  const n = textos.length;
  if (!n) return null;
  if (tecla === 'ArrowDown') return (atual + 1) % n;
  if (tecla === 'ArrowUp') return (atual - 1 + n) % n;
  if (tecla === 'Home') return 0;
  if (tecla === 'End') return n - 1;
  if (tecla.length !== 1 || tecla === ' ') return null;
  for (let i = 1; i <= n; i++) if (semAcento(textos[(atual + i) % n]).startsWith(semAcento(tecla))) return (atual + i) % n;
  return null;
}

// Onde o menu fica: no ponteiro, e deslizado para dentro quando não cabe, com uma folga da borda.
export function posicaoDoMenu(ponto, menu, tela, folga = 8) {
  const limitar = (valor, tamanho, total) => Math.max(folga, Math.min(valor, total - tamanho - folga));
  return { x: limitar(ponto.x, menu.l, tela.l), y: limitar(ponto.y, menu.a, tela.a) };
}

// ---------------- A marcação ----------------
// Os ícones, desenhados para o menu (a wiki não tem o Font Awesome da mesa): traço na cor do texto.
const ICONES = Object.freeze({
  mao: '<path d="M4 12h12M11 7l5 5-5 5M20 4v16"/>', guardar: '<path d="M12 3v11M7 9l5 5 5-5M4 15v5h16v-5"/>',
  atacar: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', recarregar: '<path d="M19 12a7 7 0 1 1-2-5l2 2M19 4v5h-5"/>',
  municao: '<path d="M6 20V9l2-4 2 4v11zM14 20V9l2-4 2 4v11zM6 16h4M14 16h4"/>', mover: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  girar: '<path d="M4 14h10v6H4zM8 9V4h6M17 10a6 6 0 0 0-6-6M14 8l3 3 3-3"/>', dividir: '<path d="M3 6h7v12H3zM14 6h7v12h-7z"/>', juntar: '<path d="M5 5h10v10H5zM9 19h10V9"/>',
  entregar: '<path d="M3 8h14M13 4l4 4-4 4M21 16H7M11 12l-4 4 4 4"/>', abrir: '<path d="M5 3h10l4 4v14H5zM9 11h6M9 15h6"/>', usar: '<path d="M13 2 5 14h6l-1 8 9-12h-6z"/>',
  apagar: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>', arrumar: '<path d="M4 4h7v7H4zM14 4h6v4h-6zM14 11h6v9h-6zM4 14h7v6H4z"/>',
  segredo: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM4 4l16 16"/>', favorito: '<path d="M12 3l2.7 6 6.3.6-4.8 4.3 1.4 6.4L12 17l-5.6 3.3 1.4-6.4L3 9.6 9.3 9z"/>',
  ferramenta: '<path d="M15 4a5 5 0 0 0-4 7l-8 8 2 2 8-8a5 5 0 0 0 7-4l-3 1-3-3z"/>', instalar: '<path d="M8 3v5M16 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3"/>',
  fechar: '<path d="M5 5l14 14M19 5L5 19"/>', criar: '<path d="M12 4v16M4 12h16"/>', kit: '<path d="M4 8h16v12H4zM9 8V4h6v4M4 13h16"/>', desfazer: '<path d="M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-4"/>',
  mais: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>', voltar: '<path d="M14 5l-7 7 7 7"/>'
});
const figura = nome => (ICONES[nome] ? `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONES[nome]}</svg>` : '<i></i>');
const linha = (acao, principal = false) => `<button type="button" role="menuitem" tabindex="-1" data-menu="${esc(acao.id)}" class="opcao${principal ? ' principal' : ''}${acao.perigo ? ' perigo' : ''}"${
  acao.motivo ? ' aria-disabled="true"' : ''}${acao.filhos ? ' aria-haspopup="menu"' : ''}>${figura(acao.icone)}<span>${esc(acao.texto)}</span>${acao.filhos ? '<kbd class="seta" aria-hidden="true">›</kbd>' : acao.atalho ? `<kbd>${esc(acao.atalho)}</kbd>` : ''}${
  acao.motivo ? `<span class="motivo">${esc(acao.motivo)}</span>` : ''}</button>`;
const bloco = (acoes, nome = '', destaca = false) => `<div class="grade-menu-grupo" role="group"${nome ? ` aria-label="${esc(nome)}"` : ''}>${acoes.map((acao, i) => linha(acao, destaca && i === 0 && !acao.motivo && DESTACAM.includes(acao.id))).join('')}</div>`;

// O HTML do menu: o topo ({ nome, tipo, lugar, dado, vazio }) e as linhas da frente ou as da gaveta aberta.
export function htmlDoMenu({ topo, modelo, caminho = [] }) {
  const gaveta = caminho.length ? acharAcao(modelo, caminho.slice(0, -1), caminho.at(-1)) : null;
  const sub = [topo.tipo ? `<i>${esc(topo.tipo)}</i>` : '', topo.lugar ? esc(topo.lugar) : ''].filter(Boolean).join(' · ');
  return `<div class="grade-menu-topo">${topo.img ? `<img src="${esc(topo.img)}" alt="">` : ''}<b>${esc(topo.nome)}</b>${sub ? `<span class="sub">${sub}</span>` : ''}${topo.dado ? `<span class="dado${topo.vazio ? ' sem-municao' : ''}">${esc(topo.dado)}</span>` : ''}<button type="button" role="menuitem" tabindex="-1" class="fechar-menu" aria-label="Fechar o menu">✕</button></div>${
    gaveta ? `${bloco([{ id: 'voltar', texto: gaveta.texto, icone: 'voltar' }])}${bloco(gaveta.filhos, gaveta.texto)}` : gruposDaFrente(modelo).map((grupo, i) => bloco(grupo, '', i === 0)).join('')}`;
}

// ---------------- Na tela ----------------
// Um menu aberto por vez, em todas as grades: { el, doc, contexto, modelo, caminho, ponto, toque, aberto }. O contexto vem da
// grade ({ raiz, chave, alvo, topo, refazer(), marcar(sim), focar(), vaiMover(), avisar(texto) }). O elemento fica dentro da
// raiz da grade, de onde herda as cores, e na camada de cima (popover): a janela da ficha não o corta. A grade que se
// redesenha (a mesa atualiza a qualquer hora) o recebe de volta pela chave (religarMenu), com as linhas nos mesmos lugares.
let MENU = null;
export const menuAberto = () => (MENU?.el.isConnected ? MENU.contexto.chave : '');
// Logo depois de abrir pelo dedo, o toque que abriu não escolhe a linha que apareceu embaixo dele.
const CARENCIA = 350;
const opcoesNaTela = () => [...MENU.el.querySelectorAll('.opcao')];

// O clique que fechou o menu não pode levar o item escolhido para o quadrado clicado, nem o segundo clique de um duplo
// pegar o item de baixo: a grade não ouve o ponteiro por um instante.
function engolirNaGrade(doc, ms) {
  const tipos = ['pointerdown', 'click', 'dblclick'];
  const barrar = evento => { if (evento.target.closest?.('.grade-inventario')) { evento.preventDefault(); evento.stopPropagation(); } };
  for (const tipo of tipos) doc.addEventListener(tipo, barrar, true);
  setTimeout(() => { for (const tipo of tipos) doc.removeEventListener(tipo, barrar, true); }, ms);
}

export function fecharMenu({ foco = false } = {}) {
  if (!MENU) return;
  const { el, gestos, contexto } = MENU;
  MENU = null;
  gestos.abort();
  el.remove();
  contexto.marcar(false);
  if (foco) contexto.focar();
}

function desenhar({ focoEm = '' } = {}) {
  const { el, contexto, modelo, caminho } = MENU;
  // As linhas são as de quando ele abriu; o que mudou só apaga, com o motivo: a linha não troca de lugar embaixo do dedo.
  const agora = contexto.refazer();
  const conferida = (acao, gavetas) => {
    if (acao.id === 'mais') return { ...acao, filhos: acao.filhos.map(filha => conferida(filha, gavetas)) };
    const atual = agora && acharAcao(agora, gavetas, acao.id);
    return { ...acao, motivo: !atual || atual.texto !== acao.texto ? 'Mudou: abra o menu de novo.' : atual.motivo ?? '', ...(acao.filhos ? { filhos: acao.filhos.map(filha => conferida(filha, [...gavetas, acao.id])) } : {}) };
  };
  el.innerHTML = htmlDoMenu({ topo: contexto.topo, caminho, modelo: { grupos: modelo.grupos.map(grupo => grupo.map(acao => conferida(acao, []))), mais: (modelo.mais ?? []).map(acao => conferida(acao, [])) } });
  const linhas = opcoesNaTela();
  (linhas.find(outra => outra.dataset.menu === focoEm) ?? linhas.find(outra => outra.dataset.menu !== 'voltar' && !outra.hasAttribute('aria-disabled')) ?? linhas[0])?.focus({ preventScroll: true });
}
function posicionar() {
  const { el, ponto, doc } = MENU;
  const janela = doc.defaultView;
  const { x, y } = posicaoDoMenu(ponto, { l: el.offsetWidth, a: el.offsetHeight }, { l: janela.innerWidth, a: janela.innerHeight });
  el.style.setProperty('--x', `${x}px`);
  el.style.setProperty('--y', `${y}px`);
}
const entrar = (id, focoEm) => { MENU.caminho = [...MENU.caminho, id]; desenhar({ focoEm }); posicionar(); };
const sair = () => { const de = MENU.caminho.at(-1); MENU.caminho = MENU.caminho.slice(0, -1); desenhar({ focoEm: de }); posicionar(); };

function escolher(id, evento) {
  if (id === 'voltar') return sair();
  const { contexto, modelo, caminho, doc } = MENU;
  const acao = acharAcao(modelo, caminho, id);
  if (!acao) return null;
  // Confere com o estado de agora: o que mudou desde a abertura não faz outra coisa no lugar.
  const agora = contexto.refazer();
  const atual = agora && acharAcao(agora, caminho, id);
  if (id !== 'mais' && (!atual || atual.texto !== acao.texto || atual.motivo)) return desenhar({ focoEm: id });
  if (acao.filhos) return entrar(id);
  fecharMenu({ foco: true });
  engolirNaGrade(doc, 250);
  if (atual.move) contexto.vaiMover();
  return atual.fazer(evento);
}

function aoTeclar(evento) {
  const tecla = evento.key;
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(tecla)) return;
  // Nenhuma tecla passa para a página: o Esc do Foundry fecha as fichas, e as setas andam com o token.
  evento.preventDefault();
  evento.stopPropagation();
  if (tecla === 'Tab') return fecharMenu({ foco: true });
  if (tecla === 'Escape') return MENU.caminho.length ? sair() : fecharMenu({ foco: true });
  const linhas = opcoesNaTela();
  const atual = linhas.indexOf(MENU.doc.activeElement);
  const daVez = linhas[atual];
  if (tecla === 'ArrowLeft') return MENU.caminho.length ? sair() : null;
  if (tecla === 'ArrowRight') return daVez?.hasAttribute('aria-haspopup') ? escolher(daVez.dataset.menu, evento) : null;
  if (tecla === 'Enter' || tecla === ' ') return daVez && !evento.repeat ? escolher(daVez.dataset.menu, evento) : null;
  const proxima = andarNoMenu(linhas.map(outra => outra.querySelector('span').textContent), atual, tecla);
  if (proxima !== null) { linhas[proxima].focus({ preventScroll: true }); linhas[proxima].scrollIntoView({ block: 'nearest' }); }
  return null;
}

export function abrirMenu(contexto, { ponto, toque = false } = {}) {
  fecharMenu();
  const modelo = contexto.refazer();
  if (!modelo || !(modelo.grupos.flat().length + (modelo.mais?.length ?? 0))) return false;
  const doc = contexto.raiz.ownerDocument;
  const el = doc.createElement('div');
  el.className = 'grade-menu abrindo';
  el.setAttribute('popover', 'manual');
  el.setAttribute('role', 'menu');
  el.setAttribute('aria-label', contexto.topo.nome);
  if (contexto.topo.chaveDoTipo) el.dataset.tipo = contexto.topo.chaveDoTipo;
  if (toque) el.dataset.toque = '';
  const gestos = new globalThis.AbortController();
  MENU = { el, doc, contexto, modelo, caminho: [], ponto, toque, gestos, aberto: Date.now() };
  contexto.raiz.append(el);
  el.showPopover?.();
  contexto.marcar(true);
  desenhar();
  posicionar();

  const noMenu = { signal: gestos.signal };
  // O que acontece no menu não chega à grade, que está por fora dele.
  for (const tipo of ['pointerdown', 'pointerup', 'dblclick', 'contextmenu']) el.addEventListener(tipo, evento => { evento.stopPropagation(); if (tipo === 'contextmenu') evento.preventDefault(); }, noMenu);
  el.addEventListener('click', evento => {
    evento.stopPropagation();
    if (evento.target.closest('.fechar-menu')) return fecharMenu({ foco: true });
    const opcao = evento.target.closest('.opcao');
    if (opcao && !(MENU.toque && Date.now() - MENU.aberto < CARENCIA)) escolher(opcao.dataset.menu, evento);
  }, noMenu);
  el.addEventListener('focusin', evento => { if (MENU?.el === el) MENU.focoEm = evento.target.dataset.menu; }, noMenu);
  // Uma linha acesa só: o mouse leva o foco.
  el.addEventListener('pointermove', evento => { if (evento.pointerType !== 'touch') evento.target.closest('.opcao')?.focus({ preventScroll: true }); }, noMenu);
  // Antes da página (a captura). O menu cuja grade saiu da tela (a ficha fechou, ou trocou de aba) só se desfaz.
  const naTela = () => el.isConnected && el.getClientRects().length > 0;
  const naPagina = { signal: gestos.signal, capture: true };
  doc.addEventListener('pointerdown', evento => {
    if (!naTela()) return fecharMenu();
    if (el.contains(evento.target)) return;
    const folha = doc.defaultView.matchMedia?.('(max-width: 640px)').matches;
    fecharMenu();
    // O botão direito noutro item abre o menu dele; o resto, na grade (ou por trás da folha do celular), só fecha.
    if (evento.button === 2 || !(folha || evento.target.closest?.('.grade-inventario'))) return;
    evento.preventDefault();
    evento.stopPropagation();
    const ate = new globalThis.AbortController();
    doc.addEventListener('click', clique => { clique.preventDefault(); clique.stopPropagation(); ate.abort(); }, { capture: true, signal: ate.signal });
    doc.addEventListener('pointerdown', () => ate.abort(), { capture: true, signal: ate.signal });
  }, naPagina);
  doc.addEventListener('keydown', evento => (naTela() ? aoTeclar(evento) : fecharMenu()), naPagina);
  doc.addEventListener('wheel', evento => { if (!el.contains(evento.target)) fecharMenu(); }, { ...naPagina, passive: true });
  doc.defaultView.addEventListener('resize', () => fecharMenu(), { signal: gestos.signal });
  return true;
}

// A grade desenhou de novo: o menu aberto nela volta para a raiz nova, na mesma gaveta e com o foco na mesma linha. contextoDe:
// do alvo para o contexto novo, ou um texto com o que aconteceu (o item saiu dali), e o menu fecha dizendo.
export function religarMenu(chave, contextoDe) {
  if (!MENU || MENU.contexto.chave !== chave) return;
  const { focoEm = '' } = MENU;
  const contexto = contextoDe(MENU.contexto.alvo);
  if (typeof contexto.refazer !== 'function' || contexto.raiz.ownerDocument !== MENU.doc) { fecharMenu(); contexto.avisar?.(contexto.porque ?? ''); return; }
  MENU.contexto = contexto;
  MENU.el.classList.remove('abrindo');
  contexto.raiz.append(MENU.el);
  MENU.el.showPopover?.();
  contexto.marcar(true);
  desenhar({ focoEm });
  posicionar();
}

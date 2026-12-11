// A tela do inventário em grade (o C109; o plano em inventario-plano/PLANO.md, seção 7): a mesma na ficha do Foundry e,
// depois, na página da wiki. Sem framework e sem o Foundry: quem usa dá os lugares, os itens e o que fazer com cada
// intenção (mover, dividir, arrumar, abrir), e a tela só desenha e pergunta. A regra (o que cabe) é a de regras-grade.mjs,
// que quem usa passa em "conferir", para a sombra dizer antes de soltar.
//
// Como se mexe: arrastar com o mouse ou o dedo (a sombra verde onde cabe, vermelha onde não; R gira no meio do arraste);
// tocar no item e tocar no destino (no celular, o arraste de dedo erra muito); pelo teclado, Enter pega o item, as setas
// andam, PageUp e PageDown trocam de lugar, R gira, Enter solta e Esc desiste. Dois cliques abrem o item.
import { dimensoes, encaixesDoItem, ENCAIXES, quantidadeDaPilha, tamanhoDoItem } from './regras-grade.mjs';

// ---------------- O modelo (puro) ----------------
const esc = texto => String(texto ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// O que a tela desenha: os encaixes (com quem os ocupa, o par de mãos inclusive), as listas e as grades, cada uma com os
// itens e o lugar deles. itens: [{ id, name, img, qtd, grade, ...os campos da regra }]. Os sem lugar ou sem tamanho ficam
// de fora (o veículo é um lugar; o que está dentro de outro vai com ele). O item que já traz o tamanho e os encaixes que
// ocupa (a linha da ficha da mesa na wiki, que não tem os dados do item; o C110) vale por eles.
const tamanhoDe = item => item.tamanho ?? tamanhoDoItem(item);
export function modeloDaGrade(lugares, itens, { body = 0 } = {}) {
  const comLugar = itens.filter(item => item.grade && tamanhoDe(item));
  const noLugar = id => comLugar.filter(item => item.grade.lugar === id);
  return lugares.map(lugar => {
    if (lugar.tipo === 'encaixe') {
      const dono = comLugar.find(item => ENCAIXES[item.grade.lugar] && (item.ocupa ?? encaixesDoItem(item, item.grade.lugar, body) ?? [item.grade.lugar]).includes(lugar.id));
      return { ...lugar, item: dono ?? null, deOutro: Boolean(dono && dono.grade.lugar !== lugar.id) };
    }
    if (lugar.tipo === 'lista') return { ...lugar, itens: noLugar(lugar.id) };
    return {
      ...lugar,
      itens: noLugar(lugar.id).map(item => ({ ...item, ...dimensoes(tamanhoDe(item), item.grade.girado) }))
    };
  });
}

// A grade da ficha que o Foundry mandou para a wiki (o "Na mesa", o C110): os lugares do personagem e os itens com o
// lugar, o tamanho e os encaixes que o Foundry contou. Sem os lugares (o Foundry 12, ou o 14 de antes do C110), null.
export function gradeDaMesa(mesa) {
  if (!Array.isArray(mesa?.lugares) || !mesa.lugares.length) return null;
  const itens = (Array.isArray(mesa.itens) ? mesa.itens : []).filter(linha => linha?.grade?.lugar && linha.tamanho)
    .map(linha => ({ id: String(linha.id ?? ''), name: String(linha.nome ?? ''), qtd: quantidadeDaPilha(linha.qtd), grade: linha.grade, tamanho: linha.tamanho, ...(Array.isArray(linha.ocupa) ? { ocupa: linha.ocupa } : {}) }));
  return { lugares: mesa.lugares, itens, organizar: itens.filter(item => item.grade.lugar === 'organizar').length, emCombate: Boolean(mesa.emCombate) };
}

const rotuloDoItem = item => `${item.name}${Number(item.qtd) > 1 ? ` (${item.qtd})` : ''}`;
// O visual Espectro (o C129): o tipo do item (o type do Foundry; a linha da mesa na wiki diz tipo) no data-tipo, para o
// CSS, e a sigla dele no canto do item (o item de um quadrado não mostra o nome). Sem o tipo, as três primeiras letras.
export const SIGLAS = Object.freeze({ arma: 'ARM', municao: 'MUN', armadura: 'SP', equipamento: 'EQP', cyberdeck: 'DECK', cyberware: 'CYB', roupa: 'RPA', droga: 'DRG', programa: 'PRG', veiculo: 'VEI', upgrade: 'UPG' });
const tipoDoItem = item => String(item.type ?? item.tipo ?? '');
export const siglaDoItem = item => SIGLAS[tipoDoItem(item)] ?? String(item.name ?? '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3).toUpperCase();
// titulo: a dica do navegador (a wiki; o Foundry tem a dele, pelo data-tooltip). pendentes: os ids dos itens com uma mudança
// esperando a mesa (a wiki, o C112).
const botaoDoItem = (item, { editavel, selecionado, titulo, pendentes }, estilo = '') => `<button type="button" class="grade-item${item.l >= 2 ? ' largo' : ''}${item.id === selecionado ? ' selecionado' : ''}${pendentes.has(item.id) ? ' pendente' : ''}" data-item-id="${esc(item.id)}"${estilo ? ` style="${estilo}"` : ''} aria-label="${esc(rotuloDoItem(item))}" aria-pressed="${item.id === selecionado}"${editavel ? '' : ' aria-disabled="true"'} data-tooltip="${esc(rotuloDoItem(item))}"${titulo ? ` title="${esc(rotuloDoItem(item))}"` : ''}${tipoDoItem(item) ? ` data-tipo="${esc(tipoDoItem(item))}"` : ''}>${item.img ? `<img src="${esc(item.img)}" alt="" draggable="false">` : ''}<span class="sigla" aria-hidden="true">${esc(siglaDoItem(item))}</span><span class="nome">${esc(item.name)}</span>${Number(item.qtd) > 1 ? `<span class="qtd">${esc(item.qtd)}</span>` : ''}</button>`;

// O painel do item escolhido (o C130, o "scan" do Espectro): o nome, o tipo, o pente da arma (o anel), a munição, o dano,
// o CDT, as mãos, o SP da armadura, o tamanho, o lugar e a quantidade, com Girar (na grade, o item que não é quadrado),
// Dividir (a pilha), Abrir e Soltar. É o caminho do toque para girar e dividir, que antes só existiam pelo R e pelo
// Shift + clique; Cancelar desiste da escolha (o "Segurando" da wiki). abrir: false sem quem abra (a wiki). item.detalhe: { dano, cdt, maos, pente: { atual, max }, municao, sp: { cabeca, corpo } }, o que quem usa
// souber (o Foundry pelo item; a wiki pela linha da mesa). lugar: o lugar do item ({ nome, tipo }).
export const NOMES_DO_TIPO = Object.freeze({ arma: 'Arma', municao: 'Munição', armadura: 'Armadura', equipamento: 'Equipamento', cyberdeck: 'Cyberdeck', cyberware: 'Cyberware', roupa: 'Roupa', droga: 'Droga', programa: 'Programa', veiculo: 'Veículo', upgrade: 'Upgrade' });
// Para onde o item vai sem arrastar (o C137, o "Mover para…"): cada lugar em que ele cabe, fora o dele, com o primeiro
// espaço livre (nas grades, de cima para baixo e da esquerda para a direita, como está e depois girado). conferir: a mesma
// do arraste (o motivo ou null). Devolve [{ id, nome, destino }], na ordem dos lugares.
export function destinosDoItem(item, lugares, conferir) {
  if (!item) return [];
  const t = tamanhoDe(item);
  const quadrado = !t || dimensoes(t, false).l === dimensoes(t, true).l;
  const giros = quadrado ? [Boolean(item.grade?.girado)] : [Boolean(item.grade?.girado), !item.grade?.girado];
  const destinos = [];
  for (const lugar of lugares) {
    if (lugar.id === item.grade?.lugar) continue;
    let destino = null;
    if (lugar.tipo !== 'grade') destino = conferir(item, { lugar: lugar.id, x: 0, y: 0, girado: false }) ? null : { lugar: lugar.id, x: 0, y: 0, girado: false };
    else {
      for (const girado of giros) {
        for (let y = 0; y < lugar.a && !destino; y++) for (let x = 0; x < lugar.l && !destino; x++) if (!conferir(item, { lugar: lugar.id, x, y, girado })) destino = { lugar: lugar.id, x, y, girado };
        if (destino) break;
      }
    }
    if (destino) destinos.push({ id: lugar.id, nome: lugar.nome ?? lugar.id, destino });
  }
  return destinos;
}

export function htmlDoPainel(item, { editavel = true, lugar = null, abrir = true, destinos = null } = {}) {
  if (!item) return '<p class="grade-painel-vazio">Escolha um item para ver os dados dele.</p>';
  const d = item.detalhe ?? {};
  const t = tamanhoDe(item);
  const tam = t ? dimensoes(t, item.grade?.girado) : null;
  const pente = d.pente && Number(d.pente.max) > 0 ? { atual: Math.max(0, Number(d.pente.atual) || 0), max: Number(d.pente.max) } : null;
  const dados = [
    ['Dano', d.dano], ['CDT', d.cdt], ['Mãos', d.maos],
    ['SP cabeça', d.sp?.cabeca || ''], ['SP corpo', d.sp?.corpo || ''],
    ['Tamanho', tam ? `${tam.l}×${tam.a}` : ''], ['Qtd', Number(item.qtd) > 1 ? item.qtd : ''], ['Lugar', lugar?.nome ?? '']
  ].filter(([, valor]) => valor !== undefined && valor !== null && valor !== '');
  const anel = pente ? `<div class="grade-painel-pente${pente.atual ? '' : ' vazio'}" style="--cheio: ${Math.round((100 * Math.min(pente.atual, pente.max)) / pente.max)}%" role="img" aria-label="Pente: ${pente.atual} de ${pente.max}"><b>${pente.atual}/${pente.max}</b></div>` : '';
  const giravel = editavel && lugar?.tipo === 'grade' && tam && tam.l !== tam.a;
  const botao = (acao, texto, mostrar = true) => (mostrar ? `<button type="button" data-painel="${acao}">${texto}</button>` : '');
  return `<div class="grade-painel-item" data-item-id="${esc(item.id)}"${tipoDoItem(item) ? ` data-tipo="${esc(tipoDoItem(item))}"` : ''}>
<div class="grade-painel-topo"><span class="sigla">${esc(siglaDoItem(item))}</span><span class="tipo">${esc(NOMES_DO_TIPO[tipoDoItem(item)] ?? '')}</span></div>
<h3 class="grade-painel-nome">${esc(item.name)}</h3>
${anel}${pente ? `<p class="grade-painel-municao">${d.municao ? esc(d.municao) : 'Sem munição no pente'}</p>` : ''}
<dl class="grade-painel-dados">${dados.map(([rotulo, valor]) => `<div><dt>${rotulo}</dt><dd>${esc(valor)}</dd></div>`).join('')}</dl>
${editavel && destinos ? htmlDoMover(destinos) : ''}<div class="grade-painel-acoes">${botao('girar', '↻ Girar', giravel)}${botao('dividir', '⇅ Dividir', editavel && Number(item.qtd) > 1)}${botao('abrir', 'Abrir', abrir)}${botao('soltar', '✕ Cancelar')}</div>
</div>`;
}

// O "Mover para…" do painel (o C137): a lista do aparelho (no celular, a roda de escolha), com os lugares em que o item cabe.
const htmlDoMover = destinos => (destinos.length
  ? `<label class="grade-painel-mover"><span>Mover para</span><select data-painel-mover><option value="">Escolha o lugar…</option>${destinos.map(d => `<option value="${esc(d.id)}">${esc(d.nome)}</option>`).join('')}</select></label>`
  : '<p class="grade-painel-mover vazio">Não cabe em outro lugar.</p>');

// A silhueta do corpo (o C131): os encaixes ficam em volta dela (o grade.css os põe nos lados; no celular, some e o
// corpo volta a ser a lista). Só enfeite: o leitor de tela e o ponteiro passam por ela.
const SILHUETA = '<svg class="grade-silhueta" viewBox="0 0 110 300" aria-hidden="true" focusable="false"><circle cx="55" cy="26" r="16"/><path d="M36 52h38l9 10 6 76-9 2-7-58-2 70 4 140H61l-5-110h-2l-5 110H35l4-140-2-70-7 58-9-2 6-76z"/><path class="eixo" d="M55 46v250"/></svg>';
// O estado do encaixe (o C131), pelo detalhe do item (o do painel): a arma com pente diz quanto tem, ou VAZIO; a armadura,
// o SP da parte do encaixe (a cabeça na cabeça, o corpo no tronco).
function estadoDoEncaixe(lugar) {
  const d = lugar.item?.detalhe;
  if (!d) return '';
  if (d.pente && Number(d.pente.max) > 0) {
    const atual = Math.max(0, Number(d.pente.atual) || 0);
    return atual ? `<span class="estado">${atual}/${Number(d.pente.max)}</span>` : '<span class="estado sem-municao">Vazio</span>';
  }
  const sp = { 'corpo:cabeca': d.sp?.cabeca, 'corpo:tronco': d.sp?.corpo }[lugar.id];
  return Number(sp) > 0 ? `<span class="estado">SP ${Number(sp)}</span>` : '';
}

// Os quadrados ocupados de uma grade do modelo (o item que passa da borda conta só o que está dentro); no encaixe, 1 com
// item (o par também) e 0 sem; na lista, os itens.
export function ocupacaoDoLugar(lugar) {
  if (lugar?.tipo === 'encaixe') return lugar.item ? 1 : 0;
  if (lugar?.tipo === 'lista') return lugar.itens.length;
  return (lugar?.itens ?? []).reduce((soma, item) => soma + Math.max(0, Math.min(item.l, lugar.l - item.grade.x)) * Math.max(0, Math.min(item.a, lugar.a - item.grade.y)), 0);
}

// O HTML da tela, a partir do modelo. Os nomes e as imagens são escapados (o nome vem do jogador).
export function htmlDaGrade(modelo, { editavel = true, selecionado = '', organizar = 0, titulo = false, pendentes = [] } = {}) {
  const opcoes = { editavel, selecionado, titulo, pendentes: new Set(pendentes) };
  const encaixes = modelo.filter(lugar => lugar.tipo === 'encaixe');
  const listas = modelo.filter(lugar => lugar.tipo === 'lista' && lugar.id !== 'organizar');
  const grades = modelo.filter(lugar => lugar.tipo === 'grade');
  const aOrganizar = modelo.find(lugar => lugar.id === 'organizar');
  const encaixe = lugar => `<div class="grade-encaixe${lugar.item ? ' ocupado' : ''}" data-lugar="${esc(lugar.id)}"><span class="rotulo">${esc(lugar.nome)}</span>${
    lugar.item ? (lugar.deOutro ? `<span class="par" data-item-id="${esc(lugar.item.id)}">${esc(lugar.item.name)}</span>` : botaoDoItem(lugar.item, opcoes)) : '<span class="vazio">—</span>'}${lugar.deOutro ? '' : estadoDoEncaixe(lugar)}</div>`;
  const lista = lugar => `<div class="grade-lista" data-lugar="${esc(lugar.id)}"><span class="rotulo">${esc(lugar.nome)}</span><div class="itens">${lugar.itens.map(item => botaoDoItem(item, opcoes)).join('') || '<span class="vazio">—</span>'}</div></div>`;
  const grade = lugar => `<div class="grade-bloco"><span class="rotulo">${esc(lugar.nome)} <small>${lugar.l}×${lugar.a}</small><span class="ocupacao">${ocupacaoDoLugar(lugar)}/${lugar.l * lugar.a}</span></span><div class="grade-lugar" data-lugar="${esc(lugar.id)}" style="--l: ${lugar.l}; --a: ${lugar.a}">${
    lugar.itens.map(item => botaoDoItem(item, opcoes, `grid-column: ${item.grade.x + 1} / span ${item.l}; grid-row: ${item.grade.y + 1} / span ${item.a}`)).join('')}</div></div>`;
  // Sem corpo (o contêiner: só o Conteúdo), a tela tem uma coluna só.
  const semCorpo = !encaixes.length && !listas.length;
  return `<div class="grade-inventario${editavel ? ' editavel' : ''}${semCorpo ? ' sem-corpo' : ''}">
${semCorpo ? '' : `<div class="grade-corpo">${encaixes.length ? SILHUETA : ''}${encaixes.map(encaixe).join('')}${listas.map(lista).join('')}</div>`}
<div class="grade-grades">${grades.map(grade).join('')}</div>
${aOrganizar ? `<div class="grade-organizar${organizar ? ' com-itens' : ''}">${lista(aOrganizar)}</div>` : ''}
<p class="grade-aviso" aria-live="polite"></p>
</div>`;
}

// O destino pelo ponto do ponteiro numa grade: o quadrado sob o ponteiro, menos o quadrado do item onde ele foi pego.
// caixa: o retângulo da grade na tela ({ left, top, width, height }); pega: { x, y }, o quadrado do item.
export function destinoDoPonto(lugar, caixa, ponto, pega = { x: 0, y: 0 }, girado = false) {
  const coluna = Math.floor(((ponto.x - caixa.left) / caixa.width) * lugar.l);
  const linha = Math.floor(((ponto.y - caixa.top) / caixa.height) * lugar.a);
  return { lugar: lugar.id, x: coluna - pega.x, y: linha - pega.y, girado };
}

// Onde o cursor do teclado está, para o leitor de tela (o C143): "Bolsos, coluna 2, linha 1", e ", girado"; no encaixe e
// na lista, só o nome do lugar.
export function descreverCursor(cursor, lugares) {
  const lugar = lugares.find(outro => outro.id === cursor?.lugar);
  if (!lugar) return '';
  const nome = lugar.nome ?? lugar.id;
  if (lugar.tipo !== 'grade') return nome;
  return `${nome}, coluna ${(Number(cursor.x) || 0) + 1}, linha ${(Number(cursor.y) || 0) + 1}${cursor.girado ? ', girado' : ''}`;
}

// O cursor do teclado: as setas andam dentro do lugar (sem passar da borda), PageUp e PageDown trocam de lugar (o
// primeiro quadrado do outro), R gira. Devolve o cursor novo, ou null para a tecla que não é do cursor.
export function moverCursor(cursor, tecla, lugares) {
  const indice = lugares.findIndex(lugar => lugar.id === cursor.lugar);
  const lugar = lugares[indice];
  if (!lugar) return null;
  const naGrade = lugar.tipo === 'grade';
  const passo = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[tecla];
  if (passo) {
    if (!naGrade) return { ...cursor };
    return { ...cursor, x: Math.max(0, Math.min(lugar.l - 1, cursor.x + passo[0])), y: Math.max(0, Math.min(lugar.a - 1, cursor.y + passo[1])) };
  }
  if (tecla === 'PageDown' || tecla === 'PageUp') {
    const proximo = lugares[(indice + (tecla === 'PageDown' ? 1 : -1) + lugares.length) % lugares.length];
    return { ...cursor, lugar: proximo.id, x: 0, y: 0 };
  }
  if (tecla === 'r' || tecla === 'R') return { ...cursor, girado: !cursor.girado };
  return null;
}

// ---------------- Na tela ----------------
// As grades abertas neste documento (o C109, parte 2): o arraste que começa numa pode terminar noutra (a ficha do
// personagem e a do saque abertas lado a lado), que diz se o item cabe e o recebe.
const GRADES = new Map();
export const gradesAbertas = () => GRADES.size;

// Desenha em raiz e liga os gestos. opcoes: { lugares, itens, body, editavel, selecionado, conferir(item, destino) =>
// motivo ou null, aoMover(item, destino), aoDividir(item), aoAbrir(item), aoSelecionar(id), receber(item, destino), titulo,
// pendentes, podeJuntar(item, alvo), aoJuntar(item, alvo), painel }. painel: o elemento do painel do item escolhido (o C130;
// htmlDoPainel), fora da grade; sem ele, nada de painel. receber: o item de outra grade solto nesta (sem ele, esta não
// recebe). podeJuntar e aoJuntar (a wiki, o C112): soltar o item em cima de outro (ou tocar num e depois no outro) com que
// ele junta pede para juntar as pilhas, no lugar de mover. Devolve o que desliga os gestos da janela (o
// window recebe o arraste) e tira a grade do registro.
export function ligarGrade(raiz, opcoes) {
  const { lugares, itens, body = 0, editavel = true, conferir = () => null, aoMover = () => {}, aoDividir = () => {}, aoSelecionar = () => {}, receber = null } = opcoes;
  // Sem aoAbrir (a wiki), o painel não oferece Abrir.
  const aoAbrir = opcoes.aoAbrir ?? (() => {});
  const { titulo = false, pendentes = [], podeJuntar = () => false, aoJuntar = () => {}, painel = null } = opcoes;
  let selecionado = opcoes.selecionado ?? '';
  // Os gestos no elemento saem com o desligar (o C112: a wiki redesenha no mesmo elemento, e um Enter era respondido pelas
  // grades velhas também).
  const gestos = new globalThis.AbortController();
  const naRaiz = { signal: gestos.signal };
  const modelo = modeloDaGrade(lugares, itens, { body });
  raiz.innerHTML = htmlDaGrade(modelo, { editavel, selecionado, titulo, pendentes, organizar: modelo.find(lugar => lugar.id === 'organizar')?.itens.length ?? 0 });
  const doc = raiz.ownerDocument;
  const janela = doc.defaultView;
  const itemDe = id => itens.find(item => item.id === id);
  const lugarDe = id => lugares.find(lugar => lugar.id === id);
  const propria = { raiz, lugares, conferir, receber };
  // O painel do escolhido (o C130): desenhado de novo a cada escolha.
  const desenharPainel = () => {
    if (!painel) return;
    const item = itemDe(selecionado);
    painel.innerHTML = htmlDoPainel(item, { editavel, lugar: item?.grade ? lugarDe(item.grade.lugar) : null, abrir: Boolean(opcoes.aoAbrir), destinos: editavel && item ? destinosDoItem(item, lugares, conferir) : null });
  };
  // Onde o escolhido cabe (o C132): nas grades, o quadrado de cada posição em que ele cabe como está (sem girar) fica aceso.
  // Só enfeite: o ponteiro passa (o toque no quadrado é o do lugar).
  const acenderOndeCabe = () => {
    for (const el of raiz.querySelectorAll('.grade-cabe')) el.remove();
    const item = editavel && itemDe(selecionado);
    if (!item) return;
    const girado = Boolean(item.grade?.girado);
    for (const lugar of lugares.filter(outro => outro.tipo === 'grade')) {
      const el = raiz.querySelector(`.grade-lugar[data-lugar="${globalThis.CSS?.escape ? globalThis.CSS.escape(lugar.id) : lugar.id}"]`);
      if (!el) continue;
      for (let y = 0; y < lugar.a; y++) for (let x = 0; x < lugar.l; x++) {
        const destino = { lugar: lugar.id, x, y, girado };
        if (item.grade && item.grade.lugar === lugar.id && item.grade.x === x && item.grade.y === y) continue;
        if (conferir(item, destino)) continue;
        const marca = doc.createElement('div');
        marca.className = 'grade-cabe';
        marca.style.gridColumn = `${x + 1} / span 1`;
        marca.style.gridRow = `${y + 1} / span 1`;
        el.prepend(marca);
      }
    }
  };
  // Escolher (ou soltar, com '') um item: a marca no botão, quem usa, o painel e onde ele cabe.
  const escolher = id => {
    selecionado = id;
    aoSelecionar(selecionado);
    for (const el of raiz.querySelectorAll('.grade-item')) { el.classList.toggle('selecionado', el.dataset.itemId === selecionado); el.setAttribute('aria-pressed', String(el.dataset.itemId === selecionado)); }
    desenharPainel();
    acenderOndeCabe();
  };
  desenharPainel();
  acenderOndeCabe();
  GRADES.set(raiz, propria);
  const elementoDoLugar = (id, emQual = raiz) => [...emQual.querySelectorAll('[data-lugar]')].find(el => el.dataset.lugar === id);
  // O aviso do destino, escrito (o C129): "Cabe" ou o motivo, antes de soltar; só muda quando o texto muda (o leitor de
  // tela lê cada mudança).
  const avisar = (emQual, texto, classe = '') => {
    const aviso = emQual.querySelector('.grade-aviso');
    if (!aviso || (aviso.textContent === texto && aviso.className === `grade-aviso${classe ? ` ${classe}` : ''}`)) return;
    aviso.textContent = texto;
    aviso.className = `grade-aviso${classe ? ` ${classe}` : ''}`;
  };
  const limparSombra = () => {
    for (const outra of GRADES.keys()) {
      for (const el of outra.querySelectorAll('.grade-sombra')) el.remove();
      for (const el of outra.querySelectorAll('.alvo-ok, .alvo-nao')) el.classList.remove('alvo-ok', 'alvo-nao');
      avisar(outra, '');
    }
  };
  // A sombra do destino, na grade dele (esta ou outra): na grade, o retângulo; no encaixe e na lista, o lugar aceso.
  const sombra = (item, destino, grade = propria, onde = '') => {
    limparSombra();
    const el = destino && elementoDoLugar(destino.lugar, grade.raiz);
    if (!el) return null;
    const motivo = grade.conferir(item, destino);
    if (el.classList.contains('grade-lugar')) {
      const { l, a } = dimensoes(tamanhoDoItem(item), destino.girado);
      const s = doc.createElement('div');
      s.className = `grade-sombra ${motivo ? 'nao' : 'ok'}`;
      s.style.gridColumn = `${Math.max(1, destino.x + 1)} / span ${l}`;
      s.style.gridRow = `${Math.max(1, destino.y + 1)} / span ${a}`;
      if (motivo) s.title = motivo;
      el.append(s);
    } else el.classList.add(motivo ? 'alvo-nao' : 'alvo-ok');
    avisar(grade.raiz, `${onde ? `${onde}: ` : ''}${motivo ? `Não cabe: ${motivo}` : 'Cabe'}`, motivo ? 'nao' : 'ok');
    return motivo;
  };
  // Soltar pede sempre: quem usa confere de novo e diz o motivo da recusa (a sombra vermelha só avisa antes).
  // A recusa de quem aplica (o C143): o motivo também no aviso da grade, perto do item, além do aviso do canto.
  const soltarEm = (item, destino) => {
    limparSombra();
    if (!destino) return;
    Promise.resolve(aoMover(item, destino)).then(feito => { if (feito && feito.ok === false && feito.motivo && raiz.isConnected) avisar(raiz, `Não foi: ${feito.motivo}`, 'nao'); }, () => {});
  };

  // O destino sob um ponto da tela, nesta grade ou noutra aberta: { grade, destino }.
  const destinoNoPonto = (ponto, pega, girado) => {
    const sob = doc.elementFromPoint(ponto.x, ponto.y)?.closest?.('[data-lugar]');
    const grade = sob && [...GRADES.values()].find(outra => outra.raiz.contains(sob));
    const lugar = grade?.lugares.find(outro => outro.id === sob.dataset.lugar);
    if (!lugar || (grade !== propria && !grade.receber)) return null;
    if (lugar.tipo !== 'grade') return { grade, destino: { lugar: lugar.id, x: 0, y: 0, girado: false } };
    return { grade, destino: destinoDoPonto(lugar, sob.getBoundingClientRect(), ponto, pega, girado) };
  };

  // O arraste: começa depois de 5 px (antes disso, é um toque); o item some do caminho do ponteiro.
  let arraste = null;
  const mover = evento => {
    if (!arraste) return;
    const ponto = { x: evento.clientX, y: evento.clientY };
    if (!arraste.ativo && Math.hypot(ponto.x - arraste.inicio.x, ponto.y - arraste.inicio.y) < 5) return;
    if (!arraste.ativo) { arraste.ativo = true; arraste.el.classList.add('arrastando'); }
    arraste.ponto = ponto;
    // Em cima de outro item desta grade com que ele junta: a pilha acende, e soltar junta.
    const sobre = doc.elementFromPoint(ponto.x, ponto.y)?.closest?.('.grade-item');
    const junta = sobre && raiz.contains(sobre) && sobre.dataset.itemId !== arraste.item.id ? itemDe(sobre.dataset.itemId) : null;
    arraste.junta = junta && podeJuntar(arraste.item, junta) ? junta : null;
    if (arraste.junta) { limparSombra(); sobre.classList.add('alvo-ok'); arraste.alvo = null; return; }
    arraste.alvo = destinoNoPonto(ponto, arraste.pega, arraste.girado);
    if (arraste.alvo) sombra(arraste.item, arraste.alvo.destino, arraste.alvo.grade); else limparSombra();
  };
  const terminar = evento => {
    if (!arraste) return;
    const { ativo, item, alvo, el, junta } = arraste;
    arraste = null;
    el.classList.remove('arrastando');
    if (!ativo) return tocar(item.id, evento);
    if (junta) { limparSombra(); return aoJuntar(item, junta); }
    if (alvo?.grade && alvo.grade !== propria) { limparSombra(); return alvo.grade.receber(item, alvo.destino); }
    soltarEm(item, alvo?.destino ?? null);
  };
  const teclaDoArraste = evento => {
    if (!arraste?.ativo) return;
    if (evento.key === 'Escape') { arraste.el.classList.remove('arrastando'); arraste = null; limparSombra(); return; }
    if (evento.key !== 'r' && evento.key !== 'R') return;
    evento.preventDefault();
    arraste.girado = !arraste.girado;
    arraste.pega = { x: 0, y: 0 };
    if (arraste.ponto) { arraste.alvo = destinoNoPonto(arraste.ponto, arraste.pega, arraste.girado); if (arraste.alvo) sombra(arraste.item, arraste.alvo.destino, arraste.alvo.grade); }
  };

  // O toque: o primeiro escolhe o item; o segundo, num lugar, o põe lá; no mesmo item, desiste.
  const tocar = (id, evento) => {
    if (!editavel) return;
    if (evento?.shiftKey && Number(itemDe(id)?.qtd) > 1) return aoDividir(itemDe(id));
    // O segundo toque numa pilha com que o escolhido junta: junta.
    const escolhido = selecionado && selecionado !== id ? itemDe(selecionado) : null;
    if (escolhido && podeJuntar(escolhido, itemDe(id))) {
      escolher('');
      return aoJuntar(escolhido, itemDe(id));
    }
    escolher(selecionado === id ? '' : id);
  };
  raiz.addEventListener('pointerdown', evento => {
    const el = evento.target.closest?.('.grade-item');
    if (!editavel || !el || evento.button > 0) return;
    const item = itemDe(el.dataset.itemId);
    if (!item) return;
    evento.preventDefault();
    const caixa = el.getBoundingClientRect();
    const t = item.grade?.lugar && lugarDe(item.grade.lugar)?.tipo === 'grade' ? dimensoes(tamanhoDoItem(item), item.grade.girado) : { l: 1, a: 1 };
    const pega = { x: Math.min(t.l - 1, Math.floor(((evento.clientX - caixa.left) / Math.max(1, caixa.width)) * t.l)), y: Math.min(t.a - 1, Math.floor(((evento.clientY - caixa.top) / Math.max(1, caixa.height)) * t.a)) };
    arraste = { item, el, inicio: { x: evento.clientX, y: evento.clientY }, pega: t.l > 1 || t.a > 1 ? pega : { x: 0, y: 0 }, girado: Boolean(item.grade?.girado), ativo: false, alvo: null };
  }, naRaiz);
  // O segundo toque num lugar vazio (a grade, o encaixe ou a lista) com um item escolhido.
  raiz.addEventListener('click', evento => {
    if (!editavel || !selecionado || evento.target.closest('.grade-item')) return;
    const sob = evento.target.closest('[data-lugar]');
    const item = itemDe(selecionado);
    if (!sob || !item) return;
    const lugar = lugarDe(sob.dataset.lugar);
    const destino = lugar?.tipo === 'grade' ? destinoDoPonto(lugar, sob.getBoundingClientRect(), { x: evento.clientX, y: evento.clientY }, { x: 0, y: 0 }, Boolean(item.grade?.girado)) : { lugar: lugar.id, x: 0, y: 0, girado: false };
    escolher('');
    soltarEm(item, destino);
  }, naRaiz);
  // Os botões do painel (o C130): Girar pede o mesmo lugar com o giro trocado (quem usa confere, como no arraste);
  // Dividir e Abrir são os de sempre; Soltar desiste da escolha.
  painel?.addEventListener('click', evento => {
    const acao = evento.target.closest?.('[data-painel]')?.dataset.painel;
    const item = itemDe(selecionado);
    if (!acao || !item) return;
    if (acao === 'soltar') return escolher('');
    if (acao === 'abrir') return aoAbrir(item);
    if (!editavel) return;
    if (acao === 'dividir') return aoDividir(item);
    if (acao === 'girar' && item.grade) {
      const destino = { lugar: item.grade.lugar, x: item.grade.x ?? 0, y: item.grade.y ?? 0, girado: !item.grade.girado };
      const motivo = conferir(item, destino);
      if (motivo) return avisar(raiz, `Não gira aqui: ${motivo}`, 'nao');
      soltarEm(item, destino);
    }
  }, naRaiz);
  // O "Mover para…" (o C137): o lugar escolhido leva o item ao primeiro espaço livre dele, pelo mesmo aoMover do arraste.
  painel?.addEventListener('change', evento => {
    const lista = evento.target.closest?.('[data-painel-mover]');
    const item = itemDe(selecionado);
    if (!lista || !item || !editavel || !lista.value) return;
    const escolhido = destinosDoItem(item, lugares, conferir).find(d => d.id === lista.value);
    escolher('');
    soltarEm(item, escolhido?.destino ?? null);
  }, naRaiz);
  raiz.addEventListener('dblclick', evento => {
    const el = evento.target.closest('.grade-item, .par');
    if (el) aoAbrir(itemDe(el.dataset.itemId));
  }, naRaiz);

  // O teclado: Enter pega; com o item pego, o cursor anda (moverCursor) e Enter solta.
  let cursor = null;
  raiz.addEventListener('keydown', evento => {
    const el = evento.target.closest?.('.grade-item');
    if (!editavel) return;
    if (cursor) {
      if (evento.key === 'Escape') { cursor = null; limparSombra(); evento.preventDefault(); return; }
      if (evento.key === 'Enter' || evento.key === ' ') { evento.preventDefault(); const { item, ...destino } = cursor; cursor = null; soltarEm(item, destino); return; }
      const novo = moverCursor(cursor, evento.key, lugares);
      if (!novo) return;
      evento.preventDefault();
      cursor = { ...novo, item: cursor.item };
      sombra(cursor.item, cursor, propria, descreverCursor(cursor, lugares));
      return;
    }
    if (!el || (evento.key !== 'Enter' && evento.key !== ' ')) return;
    evento.preventDefault();
    const item = itemDe(el.dataset.itemId);
    if (!item?.grade) return;
    cursor = { item, lugar: item.grade.lugar, x: item.grade.x ?? 0, y: item.grade.y ?? 0, girado: Boolean(item.grade.girado) };
    sombra(item, cursor, propria, `Pegou ${item.name}. ${descreverCursor(cursor, lugares)}`);
  }, naRaiz);

  janela.addEventListener('pointermove', mover);
  janela.addEventListener('pointerup', terminar);
  janela.addEventListener('keydown', teclaDoArraste);
  return () => {
    if (GRADES.get(raiz) === propria) GRADES.delete(raiz);
    gestos.abort();
    janela.removeEventListener('pointermove', mover);
    janela.removeEventListener('pointerup', terminar);
    janela.removeEventListener('keydown', teclaDoArraste);
  };
}

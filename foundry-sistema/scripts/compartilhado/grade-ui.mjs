// A tela do inventário em grade (o C109; o plano em inventario-plano/PLANO.md, seção 7): a mesma na ficha do Foundry e,
// depois, na página da wiki. Sem framework e sem o Foundry: quem usa dá os lugares, os itens e o que fazer com cada
// intenção (mover, dividir, arrumar, abrir), e a tela só desenha e pergunta. A regra (o que cabe) é a de regras-grade.mjs,
// que quem usa passa em "conferir", para a sombra dizer antes de soltar.
//
// Como se mexe: arrastar com o mouse ou o dedo (a sombra verde onde cabe, vermelha onde não; R gira no meio do arraste);
// tocar no item e tocar no destino (no celular, o arraste de dedo erra muito); pelo teclado, Enter pega o item, as setas
// andam, PageUp e PageDown trocam de lugar, R gira, Enter solta e Esc desiste. Dois cliques abrem o item.
import { dimensoes, encaixesDoItem, ENCAIXES, quantidadeDaPilha, tamanhoDoItem } from './regras-grade.mjs';
import { abrirMenu, montarMenu, religarMenu } from './menu-da-grade.mjs';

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
// O que a munição é, no item de um quadrado (o C144): o calibre da de pistola, de rifle e de escopeta (a figura é a mesma
// entre as pistolas) e a variante, do que está entre parênteses no nome: "Heavy Pistol (Armor-Piercing)" é HP e AP. A
// básica não diz a variante.
const CALIBRES = { medPistol: 'MP', heavyPistol: 'HP', vHeavyPistol: 'VHP', rifle: 'RIF', shotgunShell: 'SH', shotgunSlug: 'SL' };
const VARIANTES = { 'Armor-Piercing': 'AP', Incendiary: 'INC', Expansive: 'EXP', Rubber: 'RUB', Smart: 'SMT', Biotoxin: 'BIO', Poison: 'POI', Sleep: 'SLP', Flashbang: 'FLSH', Smoke: 'SMK', Teargas: 'TEAR', 'Small Game': 'GAME' };
export function siglasDaMunicao(item) {
  if (tipoDoItem(item) !== 'municao') return { calibre: '', variante: '' };
  const calibre = CALIBRES[item.system?.tipo ?? item.compat?.calibre] ?? '';
  const nome = String(item.name ?? '');
  if (nome.startsWith('Smart melhorada')) return { calibre, variante: 'SMT+' };
  const entre = /\(([^()]+)\)\s*$/.exec(nome)?.[1] ?? '';
  return { calibre, variante: !entre || entre === 'Basic' ? '' : VARIANTES[entre] ?? entre.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 4).toUpperCase() };
}
// O que vai por cima da figura do item (o C144): as siglas da munição e, na arma com pente, a barra do que resta e o
// "18/25". Só para os olhos: o leitor de tela tem o nome e a quantidade, e o painel diz o resto.
function marcasDoItem(item) {
  const { calibre, variante } = siglasDaMunicao(item);
  const pente = item.detalhe?.pente && Number(item.detalhe.pente.max) > 0 ? item.detalhe.pente : null;
  const atual = pente ? Math.max(0, Math.min(Number(pente.max), Number(pente.atual) || 0)) : 0;
  return `${calibre ? `<span class="calibre" aria-hidden="true">${calibre}</span>` : ''}${variante ? `<span class="variante" aria-hidden="true">${esc(variante)}</span>` : ''}${
    pente ? `<span class="carga${atual ? '' : ' vazia'}" style="--cheio: ${Math.round((100 * atual) / Number(pente.max))}%" aria-hidden="true"><b>${atual}/${Number(pente.max)}</b></span>` : ''}`;
}
// Como a figura deita (o C144): na grade, o item girado vira 90 graus (data-girado); no encaixe, a arma que fica em pé na
// grade (a faca, a espada) aparece deitada (data-deitar), porque o encaixe é mais largo que alto.
const emPe = item => { const t = tamanhoDe(item); return tipoDoItem(item) === 'arma' && Boolean(t) && t.a > t.l; };
// titulo: a dica do navegador (a wiki; o Foundry tem a dele, pelo data-tooltip). pendentes: os ids dos itens com uma mudança
// esperando a mesa (a wiki, o C112).
const botaoDoItem = (item, { editavel, selecionado, titulo, pendentes }, estilo = '', giro = '') => `<button type="button" class="grade-item${item.l >= 2 ? ' largo' : ''}${item.id === selecionado ? ' selecionado' : ''}${pendentes.has(item.id) ? ' pendente' : ''}" data-item-id="${esc(item.id)}"${estilo ? ` style="${estilo}"` : ''} aria-label="${esc(rotuloDoItem(item))}" aria-pressed="${item.id === selecionado}"${editavel ? '' : ' aria-disabled="true"'} data-tooltip="${esc(rotuloDoItem(item))}"${titulo ? ` title="${esc(rotuloDoItem(item))}"` : ''}${tipoDoItem(item) ? ` data-tipo="${esc(tipoDoItem(item))}"` : ''}${giro ? ` ${giro}` : ''}>${item.img ? `<img src="${esc(item.img)}" alt="" draggable="false">` : ''}<span class="sigla" aria-hidden="true">${esc(siglaDoItem(item))}</span><span class="nome">${esc(item.name)}</span>${Number(item.qtd) > 1 ? `<span class="qtd">${esc(item.qtd)}</span>` : ''}${marcasDoItem(item)}</button>`;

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
    // A mochila não vai para dentro dela mesma (o C158), nas costas ou fora delas.
    if (lugar.id === item.grade?.lugar || (lugar.id === 'mochila' && item.grade?.lugar === 'corpo:mochila') || lugar.id === `mochila:${item.id}`) continue;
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

// O que não está com o personagem: em casa, no carro e na mochila fora das costas (o C161).
const GUARDADO = /^(esconderijo$|veiculo:|mochila:)/;
// A ação principal do escolhido (o C147), pelo que ele é e onde está: a arma e o escudo fora da mão, "Empunhar"; a armadura,
// "Vestir"; a mochila, "Pôr nas costas"; o guardado, "Pegar"; o que está no corpo, "Guardar". O destino é o primeiro dos destinosDoItem que serve. Null
// sem nenhuma. Quem usa pode trocar por outra (o Usar e o Recarregar da ficha do Foundry).
export function acaoPrincipal(item, destinos = []) {
  const onde = item?.grade?.lugar ?? '';
  const para = (texto, ...ids) => { const d = ids.map(id => destinos.find(outro => outro.id === id)).find(Boolean); return d ? { texto, destino: d.destino } : null; };
  const guardado = GUARDADO.test(onde);
  const carregar = ['coldre', 'costas', 'bolsos', 'cinto', 'mochila'];
  if (onde.startsWith('corpo:')) return para('Guardar', ...carregar, 'esconderijo');
  return para('Empunhar', 'corpo:maoPrincipal', 'corpo:maoSecundaria') ?? para('Vestir', 'corpo:tronco', 'corpo:cabeca', 'corpo:roupa') ?? para('Pôr nas costas', 'corpo:mochila') ?? (guardado || onde === 'organizar' ? para('Pegar', ...carregar) : null);
}

// principal: { texto, motivo } da ação principal; com o motivo, o botão aparece apagado e diz por quê. menu: o ⋯ que abre o
// menu do item (o C158), o caminho de quem está no celular.
export function htmlDoPainel(item, { editavel = true, lugar = null, abrir = true, destinos = null, principal = null, menu = false } = {}) {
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
${item.img ? `<span class="grade-painel-figura"><img src="${esc(item.img)}" alt=""></span>\n` : ''}<div class="grade-painel-topo"><span class="sigla">${esc(siglaDoItem(item))}</span><span class="tipo">${esc(NOMES_DO_TIPO[tipoDoItem(item)] ?? '')}</span></div>
<h3 class="grade-painel-nome">${esc(item.name)}</h3>
${anel}${pente ? `<p class="grade-painel-municao">${d.municao ? esc(d.municao) : pente.atual ? 'Munição do pente fora da ficha' : 'Sem munição no pente'}</p>` : ''}
<dl class="grade-painel-dados">${dados.map(([rotulo, valor]) => `<div><dt>${rotulo}</dt><dd>${esc(valor)}</dd></div>`).join('')}</dl>
${editavel && destinos ? htmlDoMover(destinos) : ''}<div class="grade-painel-acoes">${editavel && principal ? `<button type="button" class="principal" data-painel-principal${principal.motivo ? ` aria-disabled="true" title="${esc(principal.motivo)}"` : ''}>${esc(principal.texto)}</button>` : ''}${botao('girar', '↻ Girar', giravel)}${botao('dividir', '⇅ Dividir', editavel && Number(item.qtd) > 1)}${botao('abrir', 'Abrir', abrir)}${menu ? `<button type="button" class="mais" data-painel="menu" aria-haspopup="menu" aria-label="Mais ações de ${esc(item.name)}" title="Mais ações (botão direito no item)">⋯</button>` : ''}${botao('soltar', '✕ Cancelar')}</div>
</div>`;
}

// O "Mover para…" do painel (o C137): a lista do aparelho (no celular, a roda de escolha), com os lugares em que o item cabe.
const htmlDoMover = destinos => (destinos.length
  ? `<label class="grade-painel-mover"><span>Mover para</span><select data-painel-mover><option value="">Escolha o lugar…</option>${destinos.map(d => `<option value="${esc(d.id)}">${esc(d.nome)}</option>`).join('')}</select></label>`
  : '<p class="grade-painel-mover vazio">Não cabe em outro lugar.</p>');

// A silhueta do corpo (o C131; a da Vitrine, o C146, com o desenho do corpo da aba Cyberware da wiki): no centro do palco,
// com os encaixes dos dois lados. A casca da cabeça e a do tronco acendem com a armadura vestida (o grade.css). Só
// enfeite: o leitor de tela e o ponteiro passam por ela.
const SILHUETA = '<svg class="grade-silhueta" viewBox="20 10 220 540" aria-hidden="true" focusable="false"><path d="M120 86C117 89 122 100 119 104C116 109 110 111 104 113C98 115 90 116 84 118C78 120 72 121 68 124C64 127 60 131 58 136C56 141 55 147 54 154C53 161 53 170 52 178C51 186 50 196 49 204C48 212 46 220 45 228C44 236 42 244 41 252C40 260 39 268 38 274C37 280 37 286 36 290C35 294 33 295 31 298C29 301 27 306 25 310C24 314 22 318 22 320C22 322 24 323 26 322C28 321 31 314 32 315C33 316 31 325 31 330C31 335 32 340 33 344C34 348 36 350 38 352C40 354 43 355 45 354C47 354 50 352 51 349C52 346 53 340 53 334C53 329 53 322 53 316C53 310 54 305 54 300C54 295 54 294 55 288C56 282 57 273 58 266C59 259 61 251 62 244C64 237 66 229 67 222C69 215 70 207 71 200C72 193 74 186 75 180C77 174 79 163 80 164C82 165 83 177 84 184C85 191 86 198 87 206C88 214 89 222 89 230C89 238 88 245 87 252C86 259 85 266 84 274C83 282 82 289 82 298C82 307 83 319 84 330C85 341 87 354 88 364C89 374 92 384 92 392C93 400 92 406 91 414C91 422 89 429 89 438C89 447 91 457 92 466C93 475 96 485 97 492C98 499 99 502 98 506C97 510 94 513 92 516C90 519 87 523 87 526C87 529 89 532 92 533C95 534 100 534 104 534C108 534 112 534 114 532C116 530 117 526 117 522C117 518 116 514 115 508C115 502 114 494 114 484C114 474 115 462 115 450C116 438 116 425 117 414C118 403 118 395 119 384C120 373 121 359 122 348C123 337 125 324 126 316C127 308 129 301 130 298C131 295 129 295 130 298C131 301 133 308 134 316C135 324 137 337 138 348C139 359 140 373 141 384C142 395 142 403 143 414C144 425 145 438 145 450C146 462 146 474 146 484C146 494 146 502 145 508C145 514 143 518 143 522C143 526 144 530 146 532C148 534 152 534 156 534C160 534 165 534 168 533C171 532 173 529 173 526C173 523 170 519 168 516C166 513 163 510 162 506C161 502 162 499 163 492C164 485 167 475 168 466C169 457 171 447 171 438C171 429 170 422 169 414C169 406 168 400 168 392C169 384 171 374 172 364C173 354 175 341 176 330C177 319 178 307 178 298C178 289 177 282 176 274C175 266 174 259 173 252C172 245 171 238 171 230C171 222 172 214 173 206C174 198 175 191 176 184C177 177 179 165 180 164C182 163 184 174 185 180C187 186 188 193 189 200C190 207 192 215 193 222C195 229 197 237 198 244C200 251 201 259 202 266C203 273 204 282 205 288C206 294 206 295 206 300C206 305 207 310 207 316C207 322 207 329 207 334C207 340 208 346 209 349C210 352 213 354 215 354C217 355 220 354 222 352C224 350 226 348 227 344C228 340 229 335 229 330C229 325 227 316 228 315C229 314 232 321 234 322C236 323 238 322 238 320C238 318 237 314 235 310C234 306 231 301 229 298C227 295 225 294 224 290C223 286 223 280 222 274C221 268 220 260 219 252C218 244 216 236 215 228C214 220 212 212 211 204C210 196 209 186 208 178C207 170 207 161 206 154C205 147 204 141 202 136C200 131 196 127 192 124C188 121 182 120 176 118C170 116 162 115 156 113C150 111 144 109 141 104C138 100 144 89 140 86C137 83 124 83 120 86Z"/><path d="M130 18C147 18 157 31 157 49C157 66 150 79 141 87C137 90 134 92 130 92C126 92 123 90 119 87C110 79 103 66 103 49C103 31 113 18 130 18Z"/><path class="eixo" d="M104 116Q90 117 76 126M156 116Q170 117 184 126M70 130Q60 142 62 164M190 130Q200 142 198 164M61 172Q64 190 68 206M199 172Q196 190 192 206M50 226Q48 250 46 274M210 226Q212 250 214 274M92 196Q100 206 103 224M168 196Q160 206 157 224M90 244Q100 256 108 272M170 244Q160 256 152 272M96 312Q100 350 102 386M164 312Q160 350 158 386M114 322Q111 352 109 384M146 322Q149 352 151 384M95 420Q99 442 99 470M165 420Q161 442 161 470M113 424Q111 450 110 476M147 424Q149 450 150 476"/><path class="casca cabeca" d="M130 18C147 18 157 31 157 49C157 66 150 79 141 87C137 90 134 92 130 92C126 92 123 90 119 87C110 79 103 66 103 49C103 31 113 18 130 18Z"/><path class="casca tronco" d="M120 86C117 89 122 100 119 104C116 109 110 111 104 113C98 115 90 116 84 118C78 120 70 120 68 124C66 128 72 135 74 142C76 149 78 157 80 164C82 171 83 177 84 184C85 191 86 198 87 206C88 214 89 222 89 230C89 238 88 245 87 252C86 259 77 266 84 274C91 282 115 298 130 298C145 298 169 282 176 274C183 266 174 259 173 252C172 245 171 238 171 230C171 222 172 214 173 206C174 198 175 191 176 184C177 177 178 171 180 164C182 157 184 149 186 142C188 135 194 128 192 124C190 120 182 120 176 118C170 116 162 115 156 113C150 111 144 109 141 104C138 100 144 89 140 86C137 83 124 83 120 86Z"/></svg>';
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
export function htmlDaGrade(modelo, { editavel = true, selecionado = '', organizar = 0, titulo = false, pendentes = [], fechar = false } = {}) {
  const opcoes = { editavel, selecionado, titulo, pendentes: new Set(pendentes) };
  const encaixes = modelo.filter(lugar => lugar.tipo === 'encaixe');
  const listas = modelo.filter(lugar => lugar.tipo === 'lista' && lugar.id !== 'organizar');
  const grades = modelo.filter(lugar => lugar.tipo === 'grade');
  const aOrganizar = modelo.find(lugar => lugar.id === 'organizar');
  // A mão com a arma de cyberware aberta (o C150): o nome dela e, com quem feche (a ficha do Foundry), o botão.
  const comAberta = lugar => `<span class="aberta"><b>${esc(lugar.aberta.nome)}</b>${fechar && editavel ? `<button type="button" data-fechar-arma="${esc(lugar.aberta.id)}" aria-label="Fechar ${esc(lugar.aberta.nome)}" title="Não gasta Ação">Fechar</button>` : ''}</span><span class="estado">Aberta</span>`;
  const encaixe = lugar => `<div class="grade-encaixe${lugar.item || lugar.aberta ? ' ocupado' : ''}${lugar.aberta && !lugar.item ? ' com-aberta' : ''}" data-lugar="${esc(lugar.id)}"><span class="rotulo">${esc(lugar.nome)}</span>${
    lugar.item ? (lugar.deOutro ? `<span class="par" data-item-id="${esc(lugar.item.id)}">${esc(lugar.item.name)}</span>` : botaoDoItem(lugar.item, opcoes, '', emPe(lugar.item) ? 'data-deitar' : '')) : lugar.aberta ? comAberta(lugar) : '<span class="vazio">—</span>'}${lugar.deOutro ? '' : estadoDoEncaixe(lugar)}</div>`;
  const lista = lugar => `<div class="grade-lista" data-lugar="${esc(lugar.id)}"><span class="rotulo">${esc(lugar.nome)}</span><div class="itens">${lugar.itens.map(item => botaoDoItem(item, opcoes)).join('') || '<span class="vazio">—</span>'}</div></div>`;
  const ocupado = lugar => Math.round((100 * ocupacaoDoLugar(lugar)) / (lugar.l * lugar.a));
  const grade = lugar => `<div class="grade-bloco" style="--ocupado: ${ocupado(lugar)}%"><span class="rotulo">${esc(lugar.nome)} <small>${lugar.l}×${lugar.a}</small><span class="ocupacao">${ocupacaoDoLugar(lugar)}/${lugar.l * lugar.a}</span></span><div class="grade-lugar" data-lugar="${esc(lugar.id)}" style="--l: ${lugar.l}; --a: ${lugar.a}">${
    lugar.itens.map(item => botaoDoItem(item, opcoes, `grid-column: ${item.grade.x + 1} / span ${item.l}; grid-row: ${item.grade.y + 1} / span ${item.a}`, item.grade.girado ? 'data-girado' : '')).join('')}</div></div>`;
  // O que está com o personagem (os bolsos, o cinto, a mochila) numa coluna e o que ficou guardado (o esconderijo e os
  // porta-malas, e as mochilas fora das costas) noutra (o C146). O contêiner tem uma só.
  const guardado = lugar => GUARDADO.test(lugar.id);
  const coluna = (nome, rotulo, dela) => (dela.length ? `<div class="grade-grades"${nome ? ` data-grupo="${nome}" role="group" aria-label="${rotulo}"` : ''}>${dela.map(grade).join('')}</div>` : '');
  // Sem corpo (o contêiner: só o Conteúdo), a tela tem uma coluna só.
  const semCorpo = !encaixes.length && !listas.length;
  // As colunas do guardado mais largo (a cobertura tem 12), para o quadrado ser o mesmo em todos os lugares.
  const larguraDoGuardado = Math.max(8, ...grades.filter(guardado).map(lugar => lugar.l));
  return `<div class="grade-inventario${editavel ? ' editavel' : ''}${semCorpo ? ' sem-corpo' : ''}"${semCorpo ? '' : ` style="--guardado: ${larguraDoGuardado}"`}>
${semCorpo ? '' : `<div class="grade-corpo">${encaixes.length ? SILHUETA : ''}${encaixes.map(encaixe).join('')}${listas.map(lista).join('')}</div>`}
${semCorpo ? coluna('', '', grades) : `${coluna('comigo', 'Com o personagem', grades.filter(lugar => !guardado(lugar)))}${coluna('guardado', 'Guardado', grades.filter(guardado))}`}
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
// O foco do teclado que a grade devolve depois do redesenho (o C147): o item solto pelo teclado. Vale uma vez, por 5 s.
let focoPendente = null;
// No toque, segurar por este tempo levanta o item; antes disso, o dedo rola a página.
export const PRAZO_DE_SEGURAR = 350;
export const gradesAbertas = () => GRADES.size;

// Desenha em raiz e liga os gestos. opcoes: { lugares, itens, body, editavel, selecionado, conferir(item, destino) =>
// motivo ou null, aoMover(item, destino), aoDividir(item), aoAbrir(item), aoSelecionar(id), receber(item, destino), titulo,
// pendentes, podeJuntar(item, alvo), aoJuntar(item, alvo), painel }. painel: o elemento do painel do item escolhido (o C130;
// htmlDoPainel), fora da grade; sem ele, nada de painel. receber: o item de outra grade solto nesta (sem ele, esta não
// recebe). podeJuntar e aoJuntar (a wiki, o C112): soltar o item em cima de outro (ou tocar num e depois no outro) com que
// ele junta pede para juntar as pilhas, no lugar de mover. principal(item, destinos) e aoPrincipal(item) (o C147): a ação
// principal de quem usa ({ texto, motivo }), no lugar da acaoPrincipal; null deixa a de sempre. aoFechar(id) (o C150): o
// botão Fechar da arma de cyberware aberta na mão. menu (o C158): { chave (o ator ou o personagem, a mesma a cada desenho),
// doItem(item, acoes) => as ações a mais, por id (null tira a da grade), doLugar(lugar, ponto) => [[ação]], ordem, aoAbrir };
// sem ele, o botão direito é o do navegador (menu-da-grade.mjs). Devolve o que desliga os gestos da janela (o
// window recebe o arraste) e tira a grade do registro.
export function ligarGrade(raiz, opcoes) {
  const { lugares, itens, body = 0, editavel = true, conferir = () => null, aoMover = () => {}, aoDividir = () => {}, aoSelecionar = () => {}, receber = null } = opcoes;
  // Sem aoAbrir (a wiki), o painel não oferece Abrir.
  const aoAbrir = opcoes.aoAbrir ?? (() => {});
  const { titulo = false, pendentes = [], podeJuntar = () => false, aoJuntar = () => {}, painel = null } = opcoes;
  const { menu = null } = opcoes;
  let selecionado = opcoes.selecionado ?? '';
  // Os gestos no elemento saem com o desligar (o C112: a wiki redesenha no mesmo elemento, e um Enter era respondido pelas
  // grades velhas também).
  const gestos = new globalThis.AbortController();
  const naRaiz = { signal: gestos.signal };
  const modelo = modeloDaGrade(lugares, itens, { body });
  // O foco que estava num item continua nele depois do redesenho.
  const focado = raiz.contains(raiz.ownerDocument.activeElement) ? raiz.ownerDocument.activeElement?.dataset?.itemId ?? '' : '';
  raiz.innerHTML = htmlDaGrade(modelo, { editavel, selecionado, titulo, pendentes, fechar: Boolean(opcoes.aoFechar), organizar: modelo.find(lugar => lugar.id === 'organizar')?.itens.length ?? 0 });
  for (const botao of raiz.querySelectorAll('[data-fechar-arma]')) botao.addEventListener('click', evento => { evento.stopPropagation(); opcoes.aoFechar(botao.dataset.fecharArma); }, naRaiz);
  const doc = raiz.ownerDocument;
  const janela = doc.defaultView;
  const itemDe = id => itens.find(item => item.id === id);
  const lugarDe = id => lugares.find(lugar => lugar.id === id);
  const propria = { raiz, lugares, conferir, receber };
  const botaoDe = id => [...raiz.querySelectorAll('.grade-item')].find(el => el.dataset.itemId === id);
  const focar = id => { const el = id ? botaoDe(id) : null; el?.focus({ preventScroll: true }); return Boolean(el); };
  const pendente = focoPendente && focoPendente.ate > Date.now() && itemDe(focoPendente.id) ? focoPendente.id : '';
  if (pendente) focoPendente = null;
  focar(pendente || focado);
  // O painel do escolhido (o C130): desenhado de novo a cada escolha.
  let principalDoPainel = null;
  const desenharPainel = () => {
    if (!painel) return;
    const item = itemDe(selecionado);
    const destinos = editavel && item ? destinosDoItem(item, lugares, conferir) : null;
    const deQuemUsa = destinos && opcoes.principal?.(item, destinos);
    principalDoPainel = destinos ? (deQuemUsa ? { ...deQuemUsa, propria: true } : acaoPrincipal(item, destinos)) : null;
    painel.innerHTML = htmlDoPainel(item, { editavel, lugar: item?.grade ? lugarDe(item.grade.lugar) : null, abrir: Boolean(opcoes.aoAbrir), destinos, principal: principalDoPainel, menu: Boolean(menu) });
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
  // O escolhido que ficou atrás da folha presa no pé: a tela rola o que falta para ele aparecer (o C146).
  const mostrarEscolhido = () => {
    const el = selecionado && painel && botaoDe(selecionado);
    if (!el) return;
    const falta = el.getBoundingClientRect().bottom + 8 - painel.getBoundingClientRect().top;
    if (falta <= 0 || janela.getComputedStyle(painel).position !== 'sticky') return;
    let rola = el.parentElement;
    while (rola && !(/auto|scroll/.test(janela.getComputedStyle(rola).overflowY) && rola.scrollHeight > rola.clientHeight + 1)) rola = rola.parentElement;
    (rola ?? doc.scrollingElement)?.scrollBy({ top: falta });
  };
  // Escolher (ou soltar, com '') um item: a marca no botão, quem usa, o painel e onde ele cabe.
  const escolher = id => {
    selecionado = id;
    aoSelecionar(selecionado);
    for (const el of raiz.querySelectorAll('.grade-item')) { el.classList.toggle('selecionado', el.dataset.itemId === selecionado); el.setAttribute('aria-pressed', String(el.dataset.itemId === selecionado)); }
    desenharPainel();
    acenderOndeCabe();
    mostrarEscolhido();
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
  let arrastouEm = 0;
  const desistir = () => {
    if (!arraste) return;
    janela.clearTimeout(arraste.prazo);
    arraste.el.classList.remove('arrastando');
    if (arraste.ativo) limparSombra();
    arraste = null;
  };
  const mover = evento => {
    if (!arraste) return;
    const ponto = { x: evento.clientX, y: evento.clientY };
    const andou = Math.hypot(ponto.x - arraste.inicio.x, ponto.y - arraste.inicio.y);
    // O dedo que anda antes de segurar está rolando a página: o item fica (o C147).
    if (arraste.toque && !arraste.ativo) { if (andou >= 10) desistir(); return; }
    // O dedo treme mais que o mouse: com o item levantado, andar 10 px é que começa o arraste.
    if (!arraste.ponto && andou < (arraste.toque ? 10 : 5)) return;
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
    const { ativo, item, alvo, el, junta, ponto } = arraste;
    janela.clearTimeout(arraste.prazo);
    arraste = null;
    el.classList.remove('arrastando');
    // O dedo que segurou e soltou sem andar: o menu do item (o C158). O toque: escolhe.
    if (ativo && !ponto && menu) {
      // Sem o clique que o navegador daria em seguida: ele tiraria o foco do menu.
      doc.addEventListener('touchend', fim => { if (fim.cancelable) fim.preventDefault(); }, { capture: true, once: true, passive: false, signal: globalThis.AbortSignal.timeout(200) });
      return abrirMenuDe({ tipo: 'item', id: item.id }, { x: evento.clientX, y: evento.clientY }, true);
    }
    if (!ativo || !ponto) return tocar(item.id, evento);
    // O clique que o navegador dá no fim do arraste não é um toque no lugar: com outro item escolhido, ele iria junto.
    arrastouEm = Date.now();
    if (junta) { limparSombra(); return aoJuntar(item, junta); }
    if (alvo?.grade && alvo.grade !== propria) { limparSombra(); return alvo.grade.receber(item, alvo.destino); }
    soltarEm(item, alvo?.destino ?? null);
  };
  const teclaDoArraste = evento => {
    if (!arraste?.ativo) return;
    if (evento.key === 'Escape') return desistir();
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
  let comDedo = false;
  raiz.addEventListener('pointerdown', evento => {
    comDedo = evento.pointerType === 'touch';
    const el = evento.target.closest?.('.grade-item');
    if (!editavel || !el || evento.button > 0) return;
    const item = itemDe(el.dataset.itemId);
    if (!item) return;
    const toque = evento.pointerType === 'touch';
    // No toque, o navegador ainda pode rolar a página.
    if (!toque) evento.preventDefault();
    desistir();
    const caixa = el.getBoundingClientRect();
    const t = item.grade?.lugar && lugarDe(item.grade.lugar)?.tipo === 'grade' ? dimensoes(tamanhoDoItem(item), item.grade.girado) : { l: 1, a: 1 };
    const pega = { x: Math.min(t.l - 1, Math.floor(((evento.clientX - caixa.left) / Math.max(1, caixa.width)) * t.l)), y: Math.min(t.a - 1, Math.floor(((evento.clientY - caixa.top) / Math.max(1, caixa.height)) * t.a)) };
    arraste = { item, el, inicio: { x: evento.clientX, y: evento.clientY }, pega: t.l > 1 || t.a > 1 ? pega : { x: 0, y: 0 }, girado: Boolean(item.grade?.girado), ativo: false, alvo: null, toque };
    if (toque) {
      const deste = arraste;
      arraste.prazo = janela.setTimeout(() => {
        if (arraste !== deste) return;
        arraste.ativo = true;
        el.classList.add('arrastando');
        janela.navigator?.vibrate?.(15);
      }, PRAZO_DE_SEGURAR);
    }
  }, naRaiz);
  // Com o item levantado pelo dedo, a página não rola nem abre o menu do navegador.
  raiz.addEventListener('touchmove', evento => { if (arraste?.ativo && evento.cancelable) evento.preventDefault(); }, { ...naRaiz, passive: false });
  // O botão direito (o C158): no meio de um arraste, desiste dele; senão, o menu do item ou do lugar. O dedo tem o segurar
  // e soltar; só na grade que não se mexe o segurar do navegador abre. Com o Shift, o menu do navegador.
  raiz.addEventListener('contextmenu', evento => {
    const dedo = evento.pointerType ? evento.pointerType === 'touch' : comDedo;
    if (arraste?.toque || (dedo && editavel)) return evento.preventDefault();
    const noMeio = arraste?.ativo;
    desistir();
    if (noMeio) return evento.preventDefault();
    if (!menu || evento.shiftKey) return;
    largarCursor();
    if (abrirMenuDe(alvoDoMenu(evento), { x: evento.clientX, y: evento.clientY }, dedo)) evento.preventDefault();
  }, naRaiz);
  // O segundo toque num lugar vazio (a grade, o encaixe ou a lista) com um item escolhido.
  raiz.addEventListener('click', evento => {
    // Na grade que não se mexe (o saque, para o jogador), o toque no item não arrasta nem escolhe: abre o menu dele.
    if (!editavel && menu && comDedo && evento.target.closest('.grade-item')) return abrirMenuDe(alvoDoMenu(evento), { x: evento.clientX, y: evento.clientY }, true);
    if (Date.now() - arrastouEm < 50) return;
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
    if (evento.target.closest?.('[data-painel-principal]')) {
      const doPainel = itemDe(selecionado);
      if (!doPainel || !editavel || !principalDoPainel) return;
      if (principalDoPainel.motivo) return avisar(raiz, `Não dá: ${principalDoPainel.motivo}`, 'nao');
      if (principalDoPainel.propria) return opcoes.aoPrincipal?.(doPainel);
      const { destino } = principalDoPainel;
      escolher('');
      return soltarEm(doPainel, destino);
    }
    const acao = evento.target.closest?.('[data-painel]')?.dataset.painel;
    const item = itemDe(selecionado);
    if (!acao || !item) return;
    if (acao === 'soltar') { escolher(''); return focar(item.id); }
    if (acao === 'abrir') return aoAbrir(item);
    if (acao === 'menu') { const c = evento.target.closest('button').getBoundingClientRect(); return abrirMenuDe({ tipo: 'item', id: item.id }, { x: c.left, y: c.top }, evento.pointerType === 'touch'); }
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
  // Pegar também escolhe, e o painel mostra o item (o C147): Tab vai para os botões dele, e Esc lá volta para o item.
  let cursor = null;
  const largarCursor = () => { if (!cursor) return; cursor = null; limparSombra(); escolher(''); };
  painel?.addEventListener('keydown', evento => {
    if (evento.key !== 'Escape' || !selecionado) return;
    evento.preventDefault();
    evento.stopPropagation();
    const id = selecionado;
    escolher('');
    focar(id);
  }, naRaiz);
  raiz.addEventListener('keydown', evento => {
    const el = evento.target.closest?.('.grade-item');
    if (el && menu && (evento.key === 'ContextMenu' || (evento.key === 'F10' && evento.shiftKey) || (!editavel && evento.key === 'Enter'))) {
      evento.preventDefault();
      evento.stopPropagation();
      largarCursor();
      const c = el.getBoundingClientRect();
      return abrirMenuDe({ tipo: 'item', id: el.dataset.itemId }, { x: c.left + Math.min(24, c.width / 2), y: c.bottom + 2 });
    }
    if (!editavel) return;
    if (cursor) {
      if (evento.key === 'Escape') { cursor = null; limparSombra(); escolher(''); evento.preventDefault(); evento.stopPropagation(); return; }
      if (evento.key === 'Tab') {
        cursor = null;
        limparSombra();
        const primeiro = !evento.shiftKey && painel?.querySelector('button, select');
        if (primeiro) { evento.preventDefault(); primeiro.focus(); }
        return;
      }
      if (evento.key === 'Enter' || evento.key === ' ') { evento.preventDefault(); const { item, ...destino } = cursor; cursor = null; focoPendente = { id: item.id, ate: Date.now() + 5000 }; escolher(''); soltarEm(item, destino); return; }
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
    escolher(item.id);
    cursor = { item, lugar: item.grade.lugar, x: item.grade.x ?? 0, y: item.grade.y ?? 0, girado: Boolean(item.grade.girado) };
    sombra(item, cursor, propria, `Pegou ${item.name}. ${descreverCursor(cursor, lugares)}`);
  }, naRaiz);

  // ---------------- O menu (o C158) ----------------
  // O alvo sob o ponteiro: o item (a segunda mão de uma arma é a dela) ou o lugar, com o quadrado.
  const alvoDoMenu = evento => {
    const item = evento.target.closest?.('.grade-item, .par');
    if (item) return { tipo: 'item', id: item.dataset.itemId };
    const el = evento.target.closest?.('[data-lugar]') ?? evento.target.closest?.('.grade-bloco')?.querySelector('[data-lugar]');
    const lugar = el && lugarDe(el.dataset.lugar);
    if (!lugar) return null;
    const { x, y } = lugar.tipo === 'grade' ? destinoDoPonto(lugar, el.getBoundingClientRect(), { x: evento.clientX, y: evento.clientY }) : { x: 0, y: 0 };
    return { tipo: 'lugar', lugar: lugar.id, x: Math.max(0, x), y: Math.max(0, y) };
  };
  const leva = (texto, icone, item, destino) => ({ texto, icone, move: true, fazer: () => soltarEm(item, destino) });
  // As ações que a própria grade faz com o item; quem a usa soma as dele (o doItem).
  const acoesDoItem = item => {
    const onde = item.grade?.lugar ?? '';
    const acoes = {};
    if (opcoes.aoAbrir) acoes.abrir = { texto: 'Abrir ficha', icone: 'abrir', atalho: '2 cliques', fazer: () => aoAbrir(item) };
    if (editavel) {
      const destinos = destinosDoItem(item, lugares, conferir);
      const em = (...ids) => ids.map(id => destinos.find(outro => outro.id === id)).find(Boolean);
      const daVez = acaoPrincipal(item, destinos);
      if (daVez) acoes.lugar = leva(daVez.texto, daVez.texto === 'Guardar' || daVez.texto === 'Pegar' ? 'guardar' : 'mao', item, daVez.destino);
      const equipa = !onde.startsWith('corpo:') && (!daVez || daVez.texto === 'Pegar') && em('corpo:deck', 'corpo:mochila', 'corpo:emUso');
      if (equipa) acoes.equipar = leva('Equipar', 'mao', item, equipa.destino);
      const longe = onde === 'organizar' || GUARDADO.test(onde);
      const carrega = longe && daVez?.texto !== 'Pegar' && em('coldre', 'costas', 'bolsos', 'cinto', 'mochila');
      if (carrega) acoes.pegar = leva('Pegar', 'guardar', item, carrega.destino);
      if (lugares.length > 1) {
        acoes.mover = { texto: 'Mover para', icone: 'mover', ...(destinos.length ? { filhos: destinos.map(d => ({ id: `mover:${d.id}`, ...leva(d.nome, '', item, d.destino) })) } : { motivo: porQueNaoSai(item) }) };
      }
      const t = tamanhoDe(item);
      if (item.grade && lugarDe(onde)?.tipo === 'grade' && t && dimensoes(t, false).l !== dimensoes(t, true).l) {
        const destino = { lugar: onde, x: item.grade.x ?? 0, y: item.grade.y ?? 0, girado: !item.grade.girado };
        const motivo = conferir(item, destino);
        acoes.girar = { ...leva('Girar', 'girar', item, destino), ...(motivo ? { motivo: `Não gira aqui: ${motivo}` } : {}) };
      }
      if (Number(item.qtd) > 1) acoes.dividir = { texto: 'Dividir…', icone: 'dividir', atalho: 'Shift + clique', fazer: () => aoDividir(item) };
      const pilha = itens.find(outro => outro.id !== item.id && outro.grade && podeJuntar(item, outro));
      if (pilha) acoes.juntar = { texto: `Juntar com a pilha (${lugarDe(pilha.grade.lugar)?.nome ?? 'outra'})`, icone: 'juntar', fazer: () => aoJuntar(item, pilha) };
    }
    return { ...acoes, ...menu.doItem?.(item, acoes) };
  };
  // Nenhum lugar o recebe: se todos dão o mesmo motivo (a trava do combate na wiki), ele; senão, o de sempre.
  const porQueNaoSai = item => {
    const motivos = new Set(lugares.filter(lugar => lugar.id !== item.grade?.lugar && lugar.id !== 'organizar').map(lugar => conferir(item, { lugar: lugar.id, x: 0, y: 0, girado: false })).filter(Boolean));
    return motivos.size === 1 ? [...motivos][0] : 'Não cabe em outro lugar.';
  };
  // Num lugar: pôr ali o escolhido; no encaixe vazio, o que está com o personagem e serve nele; e as de quem usa a grade.
  const menuDoLugar = alvo => {
    const lugar = lugarDe(alvo.lugar);
    const escolhido = editavel && itemDe(selecionado);
    const grupos = [];
    if (escolhido) {
      const destino = { lugar: lugar.id, x: alvo.x, y: alvo.y, girado: lugar.tipo === 'grade' && Boolean(escolhido.grade?.girado) };
      const motivo = conferir(escolhido, destino);
      grupos.push([{ id: 'por', texto: `Pôr ${escolhido.name} aqui`, icone: 'mao', move: true, ...(motivo ? { motivo } : {}), fazer: () => { escolher(''); soltarEm(escolhido, destino); } }]);
    }
    let sobra = [];
    if (editavel && lugar.tipo !== 'grade' && lugar.id !== 'organizar' && !lugar.aberta) {
      const comEle = item => item.grade && item.id !== selecionado && item.grade.lugar !== lugar.id && item.grade.lugar !== 'organizar' && !GUARDADO.test(item.grade.lugar);
      const servem = itens.filter(item => comEle(item) && !conferir(item, { lugar: lugar.id, x: 0, y: 0, girado: false }))
        .map(item => ({ id: `por:${item.id}`, ...leva(item.name, 'mao', item, { lugar: lugar.id, x: 0, y: 0, girado: false }), atalho: lugarDe(item.grade.lugar)?.nome ?? '' }));
      sobra = servem.splice(5);
      if (servem.length) grupos.push(servem);
      else if (!escolhido) grupos.push([{ id: 'nada', texto: 'Pôr aqui', icone: 'mao', motivo: 'Nada que está com você serve aqui agora.' }]);
    }
    return { grupos: [...grupos, ...(menu.doLugar?.(lugar, alvo) ?? [])].filter(grupo => grupo.length), mais: sobra };
  };
  const topoDoItem = item => {
    const d = item.detalhe ?? {};
    const pente = Number(d.pente?.max) > 0 ? d.pente : null;
    const sp = Math.max(Number(d.sp?.corpo) || 0, Number(d.sp?.cabeca) || 0);
    return { nome: item.name, img: item.img ?? '', chaveDoTipo: tipoDoItem(item), tipo: NOMES_DO_TIPO[tipoDoItem(item)] ?? '', lugar: lugarDe(item.grade?.lugar)?.nome ?? '', vazio: Boolean(pente) && !Number(pente.atual),
      dado: pente ? `${Number(pente.atual) || 0}/${Number(pente.max)}` : sp ? `SP ${sp}` : Number(item.qtd) > 1 ? `×${item.qtd}` : '' };
  };
  // O quadrado vazio de onde o menu veio.
  const marcarQuadrado = alvo => {
    raiz.querySelector('.grade-menu-origem')?.remove();
    if (!alvo) return;
    const marca = doc.createElement('div');
    marca.className = 'grade-menu-origem';
    marca.style.gridColumn = `${alvo.x + 1} / span 1`;
    marca.style.gridRow = `${alvo.y + 1} / span 1`;
    elementoDoLugar(alvo.lugar)?.append(marca);
  };
  const contextoDoMenu = alvo => {
    const item = alvo.tipo === 'item' ? itemDe(alvo.id) : null;
    const lugar = alvo.tipo === 'lugar' ? lugarDe(alvo.lugar) : null;
    if (!item && !lugar) return null;
    const el = item ? botaoDe(item.id) : lugar.tipo === 'grade' ? null : elementoDoLugar(lugar.id);
    return {
      raiz, chave: menu.chave, alvo: { ...alvo, onde: item?.grade?.lugar ?? '' },
      topo: item ? topoDoItem(item) : { nome: lugar.nome ?? lugar.id, lugar: lugar.aberta?.nome ?? '' },
      refazer: () => (item ? montarMenu(menu.ordem ?? (tipoDoItem(item) === 'arma' && /^corpo:mao/.test(item.grade?.lugar ?? '') ? 'naMao' : tipoDoItem(item)), acoesDoItem(item)) : menuDoLugar(alvo)),
      marcar: sim => { el?.classList.toggle('com-menu', sim); marcarQuadrado(sim && !el ? alvo : null); }, focar: () => focar(item?.id ?? ''), avisar: texto => avisar(raiz, texto, 'nao'),
      vaiMover: () => { if (item) focoPendente = { id: item.id, ate: Date.now() + 5000 }; }
    };
  };
  function abrirMenuDe(alvo, ponto, toque = false) {
    const contexto = menu && alvo && contextoDoMenu(alvo);
    if (!contexto) return false;
    menu.aoAbrir?.();
    return abrirMenu(contexto, { ponto, toque });
  }
  // O menu que estava aberto nesta grade antes deste desenho volta para ela; o item que saiu do lugar o fecha.
  if (menu) {
    religarMenu(menu.chave, alvo => {
      const contexto = contextoDoMenu(alvo);
      if (contexto && contexto.alvo.onde === alvo.onde) return contexto;
      return { raiz, avisar: texto => avisar(raiz, texto, 'nao'), porque: contexto ? `${itemDe(alvo.id)?.name ?? 'O item'} mudou de lugar: abra o menu de novo.` : 'Isso não está mais aqui.' };
    });
  }

  janela.addEventListener('pointermove', mover);
  janela.addEventListener('pointerup', terminar);
  janela.addEventListener('pointercancel', desistir);
  janela.addEventListener('keydown', teclaDoArraste);
  return () => {
    if (GRADES.get(raiz) === propria) GRADES.delete(raiz);
    gestos.abort();
    janela.removeEventListener('pointermove', mover);
    janela.removeEventListener('pointerup', terminar);
    janela.removeEventListener('pointercancel', desistir);
    janela.clearTimeout(arraste?.prazo);
    janela.removeEventListener('keydown', teclaDoArraste);
  };
}

// O NPC vendedor, a tela (o servidor: mesa-banca.js): o €$ no token de quem tem a banca aberta, a janela do negócio (o que
// ele vende, o que ele paga pelos seus itens e a diferença numa frase) e, para o mestre, montar a banca e responder às
// propostas. Usa as figuras e o catálogo do mesa-itens-tela.js (M.itens).
(() => {
  const M = window.Mesa;
  const { S, $, esc, gm, op, aviso, redesenhar, grade } = M;
  const { figura, eb } = M.itens;
  const janela = $('#banca-janela');
  let bancas = [];
  let aberta = null; // o token do vendedor
  let comprador = null; // o token de quem compra
  let ficha = null; // { saldo, vende }: a resposta do servidor
  let busca = '';
  let montando = false; // o mestre vê a banca (false) ou monta (true)
  // O que o mestre digitou e ainda não mandou: a janela se redesenha quando a mesa muda, e isto fica.
  const rascunho = { nome: '', cat: 'armas', ate: '100', propostas: new Map() };
  const leva = new Map();
  const da = new Map();
  let vistas = new Set();
  const CATEGORIAS = { armas: 'Armas', municao: 'Munição', armaduras: 'Armaduras', acessorios: 'Acessórios', equipamento: 'Equipamento', netrunning: 'Netrunning', cyberware: 'Cyberware', moda: 'Moda', drogas: 'Drogas', modificacoes: 'Modificações' };
  const JEITO = { mestre: 'Com o mestre (você aprova)', aberto: 'Balcão aberto (fecha sozinho)' };
  const COMPRA = { '': 'Não compra', fixer: 'Fixer: de tudo', ripperdoc: 'Ripperdoc: cyberware e drogas', armeiro: 'Armeiro: armas, munição e armadura' };
  const semAcento = texto => String(texto).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const bancaDe = id => bancas.find(banca => banca.token === id) || null;
  const fazer = (tipo, dados) => op(tipo, dados).catch(() => null);

  // ---------------- O que veio do servidor ----------------
  function receber(lista) {
    bancas = lista || [];
    const agora = new Set();
    for (const banca of bancas) for (const proposta of banca.propostas) {
      const marca = `${proposta.id}/${proposta.estado}`;
      agora.add(marca);
      if (vistas.has(marca)) continue;
      if (gm() && proposta.estado === 'espera') aviso(`${proposta.nome} propõe um negócio a ${banca.nome}.`);
      if (!gm() && proposta.estado !== 'espera') aviso(proposta.estado === 'contra' ? `${banca.nome} propôs outro preço.` : `${banca.nome} recusou o negócio.`);
    }
    vistas = agora;
    if (aberta && !bancaDe(aberta)) fechar();
    if (aberta) buscarFicha();
    desenhar();
    M.avisarModulos('itens.perto');
    M.renderCartao();
    redesenhar();
  }
  M.ao('estado', data => { vistas = new Set((data.bancas || []).flatMap(banca => banca.propostas.map(proposta => `${proposta.id}/${proposta.estado}`))); receber(data.bancas); });
  M.ao('bancas', data => receber(data.bancas));
  M.ao('cena', () => fechar());

  // ---------------- No mapa: o €$ no canto do token ----------------
  function lugarDe(token) {
    const g = grade().tamanho * (token.tamanho || 1);
    return { x: token.vx + g * 0.34, y: token.vy + g * 0.34, raio: Math.max(g * 0.17, 9 / S.vista.escala) };
  }
  const noMapa = () => bancas.filter(banca => banca.aberta).map(banca => S.tokens.get(banca.token)).filter(token => token && !(S.como && token.escondido));
  M.camada('tokens', ({ ctx }) => {
    for (const token of noMapa()) {
      const { x, y, raio } = lugarDe(token);
      const espera = gm() && bancaDe(token.id).propostas.some(proposta => proposta.estado === 'espera');
      ctx.beginPath();
      ctx.arc(x, y, raio, 0, Math.PI * 2);
      ctx.fillStyle = espera ? '#ff3158' : '#f8ef02';
      ctx.fill();
      ctx.fillStyle = '#0a0e10';
      ctx.font = `700 ${raio * 1.05}px Oxanium, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('€$', x, y + raio * 0.08);
    }
  });
  M.alvo(mundo => {
    const token = noMapa().find(item => { const l = lugarDe(item); return Math.hypot(mundo.x - l.x, mundo.y - l.y) <= l.raio; });
    return token ? { abrir: () => abrir(token.id) } : null;
  });
  const meus = () => [...S.tokens.values()].filter(token => token.tipo === 'pj' && !token.morto && (gm() || token.meu));
  M.extras.bancasPerto = () => bancas.filter(banca => (gm() ? banca.propostas.some(proposta => proposta.estado === 'espera') : banca.perto.length > 0))
    .map(banca => `<button type="button" data-banca="${esc(banca.token)}"><small>${gm() ? 'Proposta' : 'Banca'}</small> ${esc(banca.nome)}</button>`);
  M.extras.bancaDoToken = token => (gm() ? (token.tipo === 'npc' ? `<button class="botao vazado pequeno" type="button" data-banca="${esc(token.id)}">${bancaDe(token.id) ? 'Banca' : 'Abrir banca'}</button>` : '')
    : bancaDe(token.id) ? `<button class="botao pequeno principal" type="button" data-banca="${esc(token.id)}">Negociar</button>` : '');
  document.addEventListener('click', async event => {
    const botao = event.target.closest('[data-banca]');
    if (!botao) return;
    const id = botao.dataset.banca;
    if (gm() && !bancaDe(id)) { if (!await fazer('banca.editar', { token: id })) return; montando = true; }
    abrir(id);
  });

  // ---------------- A janela ----------------
  function abrir(id) {
    if (aberta !== id) { leva.clear(); da.clear(); busca = ''; ficha = null; }
    aberta = id;
    const banca = bancaDe(id);
    if (gm() && banca && !banca.estoque.length) montando = true;
    buscarFicha();
    desenhar(true);
  }
  function fechar() { aberta = null; ficha = null; montando = false; leva.clear(); da.clear(); desenhar(true); }
  function compradores(banca) {
    const tokens = meus().filter(token => gm() || banca.perto.includes(token.id));
    if (!tokens.some(token => token.id === comprador)) comprador = (tokens.find(token => token.id === S.selecionado) || tokens[0] || {}).id || null;
    return tokens;
  }
  let pedido = 0;
  async function buscarFicha() {
    const banca = bancaDe(aberta);
    if (!banca || !compradores(banca).length) { ficha = null; return; }
    const meu = ++pedido;
    const feito = await op('banca.ficha', { token: comprador, vendedor: aberta }, { quieto: true }).catch(() => null);
    if (meu !== pedido || !aberta) return;
    ficha = feito && feito.resultado;
    for (const id of da.keys()) if (!ficha || !ficha.vende.some(item => item.item === id)) da.delete(id);
    desenhar();
  }
  // O valor de vender uma parte da pilha, como no servidor: metade da tabela, para baixo.
  const valorDe = (item, qtd) => Math.floor(item.tabela * qtd * 0.5);
  function conta(banca) {
    let total = 0;
    for (const [id, qtd] of leva) { const item = banca.estoque.find(outro => outro.id === id); if (item) total += item.preco * qtd; else leva.delete(id); }
    for (const [id, qtd] of da) { const item = ficha && ficha.vende.find(outro => outro.item === id); if (item) total -= valorDe(item, qtd); }
    return total;
  }
  const fraseDe = (total, nome) => (total > 0 ? `Você paga ${eb(total)}` : total < 0 ? `${nome} te paga ${eb(-total)}` : 'Sai elas por elas');
  const linhaDo = (item, nota, controle) => {
    const src = figura(item);
    return `<li><span class="figura">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ''}</span><span class="info"><b>${esc(item.nome)}</b><small>${esc(nota)}</small></span>${controle}</li>`;
  };
  const TIPO_DA_CAT = { armas: 'weapon', municao: 'ammo', armaduras: 'armor', acessorios: 'itemUpgrade', modificacoes: 'itemUpgrade', cyberware: 'cyberware', moda: 'clothing', drogas: 'drug', netrunning: 'program', equipamento: 'gear' };
  const comTipo = item => ({ ...item, tipo: item.tipo || TIPO_DA_CAT[item.cat] || 'gear' });
  const quantos = (lado, id, qtd, max, nome) => `<input class="qtd" type="number" min="0" max="${max}" value="${qtd}" data-${lado}="${esc(id)}" aria-label="Quantos: ${esc(nome)}">`;
  const filtra = item => !busca || semAcento(item.nome).includes(semAcento(busca));
  function htmlDaLista(banca) {
    const linhas = banca.estoque.filter(filtra).map(item => linhaDo(comTipo(item), [item.preco ? eb(item.preco) : 'grátis', item.lote > 1 ? `por ${item.lote}` : '', item.qtd === null ? '' : `tem ${item.qtd}`, item.resumo].filter(Boolean).join(' · '),
      quantos('leva', item.id, leva.get(item.id) || 0, item.qtd ?? 99, item.nome)));
    return linhas.length ? `<ul class="inventario itens-lista">${linhas.join('')}</ul>` : `<p class="nota">${busca ? 'Nada com esse nome.' : 'A prateleira está vazia.'}</p>`;
  }
  const nomes = lado => lado.map(item => `${item.nome}${(item.unidades || item.qtd) > 1 ? ` ×${item.unidades || item.qtd}` : ''}`).join(', ');
  function htmlDaProposta(banca, proposta) {
    const texto = `${proposta.leva.length ? `Leva ${esc(nomes(proposta.leva))}. ` : ''}${proposta.da.length ? `Dá ${esc(nomes(proposta.da))}. ` : ''}`;
    const digitado = rascunho.propostas.get(proposta.id) || {};
    const quem = total => (total >= 0 ? `${gm() ? esc(proposta.nome) : 'você'} paga ${eb(total)}` : `${esc(banca.nome)} paga ${eb(-total)}`);
    const acoes = gm()
      ? (proposta.estado === 'espera' ? `<label class="campo">Fala do vendedor <input type="text" maxlength="200" data-proposta-fala value="${esc(digitado.fala || '')}"></label>
        <div class="campo-linha"><button class="botao pequeno principal" type="button" data-responder="fechar">Fechar</button>
        <label class="campo">Outro preço (eb) <input type="number" min="0" data-proposta-preco value="${esc(digitado.preco ?? Math.abs(proposta.total))}"></label><button class="botao vazado pequeno" type="button" data-responder="contra">Propor</button>
        <button class="botao vazado pequeno perigo" type="button" data-responder="recusar">Recusar</button></div>` : `<small class="nota">${proposta.estado === 'contra' ? `Você propôs: ${quem(proposta.contra)}. Esperando o jogador.` : 'Recusado.'}</small>`)
      : `${proposta.fala ? `<p class="banca-fala">“${esc(proposta.fala)}”</p>` : ''}<div class="nota-janela-acoes">${proposta.estado === 'contra' ? '<button class="botao pequeno principal" type="button" data-aceitar>Aceitar</button>' : ''}
        <button class="botao vazado pequeno" type="button" data-desistir>${proposta.estado === 'recusada' ? 'Entendi' : 'Desistir'}</button></div>`;
    const estado = proposta.estado === 'espera' ? (gm() ? 'Proposta' : 'Esperando o mestre') : proposta.estado === 'contra' ? 'Outro preço' : 'Recusado';
    const preco = proposta.estado === 'contra' && !gm() ? `<s>${eb(Math.abs(proposta.total))}</s> ${quem(proposta.contra)}` : quem(proposta.total);
    return `<div class="banca-proposta" data-proposta="${esc(proposta.id)}"><small>${estado}${gm() ? ` · ${esc(proposta.nome)}` : ''}</small><p>${texto}<b>${preco}.</b></p>${acoes}</div>`;
  }
  function htmlDoNegocio(banca) {
    const tokens = compradores(banca);
    if (!tokens.length) return `<p class="nota">${gm() ? 'Nenhum personagem nesta cena para comprar.' : 'Chegue a 4 m, sem parede no meio, para negociar.'}</p>`;
    const vende = (ficha && ficha.vende) || [];
    return `${tokens.length > 1 ? `<label class="campo">Quem negocia <select data-comprador>${tokens.map(token => `<option value="${esc(token.id)}"${token.id === comprador ? ' selected' : ''}>${esc(token.nome)}</option>`).join('')}</select></label>` : ''}
      ${banca.estoque.length > 8 ? `<label class="campo">Buscar <input type="search" data-busca value="${esc(busca)}"></label>` : ''}
      <div class="banca-lista" data-lista>${htmlDaLista(banca)}</div>
      ${vende.length ? `<details class="banca-vende"${da.size ? ' open' : ''}><summary>Vender os meus itens (${vende.length})</summary><ul class="inventario itens-lista">${vende.map(item => linhaDo(item, `${item.qtd > 1 ? `tem ${item.qtd} · tudo por ` : 'paga '}${eb(item.valor)}`, quantos('da', item.item, da.get(item.item) || 0, item.qtd, item.nome))).join('')}</ul></details>` : ''}
      <div class="banca-conta" data-conta></div>`;
  }
  // A diferença e o saldo depois, refeitos a cada número sem redesenhar a janela.
  function desenharConta() {
    const caixa = janela.querySelector('[data-conta]');
    const banca = bancaDe(aberta);
    if (!caixa || !banca) return;
    const total = conta(banca);
    const vazio = !leva.size && !da.size;
    const saldo = ficha ? ficha.saldo : 0;
    const falta = total - saldo;
    const direto = gm() || banca.jeito === 'aberto';
    caixa.innerHTML = `<p aria-live="polite">${vazio ? 'Escolha quantos levar.' : `<b>${esc(fraseDe(total, banca.nome))}</b>`}${ficha ? ` <small>${vazio ? `Saldo: ${eb(saldo)}` : falta > 0 ? `Faltam ${eb(falta)}` : `Fica com ${eb(saldo - total)}`}</small>` : ''}</p>
      <button class="botao pequeno principal" type="button" data-negociar${vazio || !ficha || falta > 0 ? ' disabled' : ''}>${direto ? 'Fechar negócio' : 'Propor ao mestre'}</button>`;
  }
  function htmlDeMontar(banca) {
    const opcoes = (lista, atual) => Object.entries(lista).map(([id, nome]) => `<option value="${id}"${id === atual ? ' selected' : ''}>${esc(nome)}</option>`).join('');
    return `<label class="marcar"><input data-editar="aberta" type="checkbox"${banca.aberta ? ' checked' : ''}> Banca aberta para os jogadores</label>
      <label class="campo">Fala <input data-editar="fala" type="text" maxlength="200" value="${esc(banca.fala)}" placeholder="O que ele diz a quem chega"></label>
      <div class="campo-linha"><label class="campo">Jeito <select data-editar="jeito">${opcoes(JEITO, banca.jeito)}</select></label>
        <label class="campo">Compra (paga metade) <select data-editar="compra">${opcoes(COMPRA, banca.compra)}</select></label>
        <label class="campo">Dinheiro dele (eb) <input data-editar="eb" type="number" min="0" value="${banca.eb}"></label></div>
      <div class="campo-linha itens-novo"><label class="campo">Item do catálogo <input type="text" data-por-nome list="itens-catalogo" autocomplete="off" value="${esc(rascunho.nome)}" placeholder="Nome do item"></label><button class="botao vazado pequeno" type="button" data-por>Pôr</button></div>
      <div class="campo-linha"><label class="campo">Ou uma categoria <select data-por-cat>${opcoes(CATEGORIAS, rascunho.cat)}</select></label><label class="campo">Até (eb) <input type="number" min="0" data-por-ate value="${esc(rascunho.ate)}"></label><button class="botao vazado pequeno" type="button" data-por-tudo>Pôr todos</button></div>
      <small class="nota">Sem número em “Tem”, o item não acaba.</small>
      ${banca.estoque.length ? `<ul class="inventario itens-lista">${banca.estoque.map(item => linhaDo(comTipo(item), item.lote > 1 ? `por ${item.lote}` : CATEGORIAS[item.cat] || '',
    `<label class="campo">Tem <input class="qtd" type="number" min="1" max="999" data-item-qtd="${esc(item.id)}" value="${item.qtd ?? ''}" placeholder="∞" aria-label="Quantos tem: ${esc(item.nome)}"></label><label class="campo">Preço <input class="qtd" type="number" min="0" data-item-preco="${esc(item.id)}" value="${item.preco}" aria-label="Preço: ${esc(item.nome)}"></label><button class="botao vazado pequeno" type="button" data-tirar="${esc(item.id)}" aria-label="Tirar ${esc(item.nome)}">×</button>`)).join('')}</ul>` : '<p class="nota">A prateleira está vazia: ponha os itens acima.</p>'}`;
  }
  let pendente = false;
  function desenhar(jaFoi = false) {
    const banca = aberta && bancaDe(aberta);
    if (!jaFoi && banca && janela.contains(document.activeElement) && document.activeElement.matches('input:not([type="checkbox"]), select')) { pendente = true; desenharConta(); return; }
    pendente = false;
    const rola = janela.scrollTop;
    const vendendo = janela.querySelector('.banca-vende[open]');
    janela.hidden = !banca;
    janela.innerHTML = !banca ? '' : `<div class="nota-janela-topo"><h2 id="banca-janela-titulo">${esc(banca.nome)}</h2>${gm() ? `<button class="botao vazado pequeno" type="button" data-montar>${montando ? 'Ver a banca' : 'Montar a banca'}</button>` : ''}<button class="nota-janela-fechar" type="button" data-banca-fechar aria-label="Fechar">×</button></div>
      ${banca.fala && !montando ? `<p class="banca-fala">“${esc(banca.fala)}”</p>` : ''}${banca.propostas.map(proposta => htmlDaProposta(banca, proposta)).join('')}
      ${gm() && montando ? htmlDeMontar(banca) : banca.estoque ? htmlDoNegocio(banca) : '<p class="nota">Chegue a 4 m, sem parede no meio, para negociar.</p>'}`;
    if (!banca) return;
    if (vendendo && janela.querySelector('.banca-vende')) janela.querySelector('.banca-vende').open = true;
    janela.scrollTop = rola;
    if (gm()) M.itens.carregarCatalogo();
    desenharConta();
  }
  janela.addEventListener('focusout', () => setTimeout(() => { if (pendente && !janela.contains(document.activeElement)) desenhar(); }, 0));
  janela.addEventListener('input', event => {
    const campo = event.target;
    if (campo.matches('[data-busca]')) { busca = campo.value; janela.querySelector('[data-lista]').innerHTML = htmlDaLista(bancaDe(aberta)); return; }
    if (campo.matches('[data-por-nome]')) rascunho.nome = campo.value;
    if (campo.matches('[data-por-cat]')) rascunho.cat = campo.value;
    if (campo.matches('[data-por-ate]')) rascunho.ate = campo.value;
    if (campo.matches('[data-proposta-fala], [data-proposta-preco]')) {
      const { proposta } = campo.closest('[data-proposta]').dataset;
      rascunho.propostas.set(proposta, { ...rascunho.propostas.get(proposta), [campo.matches('[data-proposta-fala]') ? 'fala' : 'preco']: campo.value });
    }
    const lado = campo.dataset.leva ? leva : campo.dataset.da ? da : null;
    if (!lado) return;
    const qtd = Math.min(Number(campo.max), Math.max(0, Math.floor(Number(campo.value) || 0)));
    const id = campo.dataset.leva || campo.dataset.da;
    if (qtd) lado.set(id, qtd); else lado.delete(id);
    desenharConta();
  });
  janela.addEventListener('change', event => {
    const campo = event.target;
    const banca = bancaDe(aberta);
    if (campo.matches('[data-comprador]')) { comprador = campo.value; da.clear(); campo.blur(); buscarFicha(); return; }
    if (campo.dataset.leva || campo.dataset.da) { campo.value = (campo.dataset.leva ? leva.get(campo.dataset.leva) : da.get(campo.dataset.da)) || 0; return; }
    if (campo.dataset.editar) fazer('banca.editar', { token: aberta, [campo.dataset.editar]: campo.type === 'checkbox' ? campo.checked : campo.type === 'number' ? Number(campo.value) : campo.value });
    const id = campo.dataset.itemQtd || campo.dataset.itemPreco;
    const item = id && banca.estoque.find(outro => outro.id === id);
    if (item) {
      const numero = campo.value === '' ? null : Number(campo.value);
      fazer('banca.editar', { token: aberta, item: { id, [campo.dataset.itemQtd ? 'qtd' : 'preco']: numero } });
    }
  });
  janela.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.matches('[data-por-nome]')) { event.preventDefault(); por(); }
    if (event.key === 'Escape') { event.stopPropagation(); fechar(); }
  });
  async function por() {
    const campo = janela.querySelector('[data-por-nome]');
    const item = M.itens.doCatalogo(campo.value);
    if (!item) return aviso(campo.value.trim() ? 'Escolha um item da lista: o catálogo não tem um com esse nome exato.' : 'Escreva o nome do item.', 'erro');
    campo.blur();
    if (!await fazer('banca.editar', { token: aberta, por: [{ catalogo: item.id, qtd: null, preco: null }] })) return undefined;
    rascunho.nome = '';
    desenhar(true);
    const outro = janela.querySelector('[data-por-nome]');
    if (outro) outro.focus();
    return undefined;
  }
  janela.addEventListener('click', async event => {
    const alvo = event.target.closest('button');
    const banca = bancaDe(aberta);
    if (!alvo || !banca) return;
    if (alvo.matches('[data-banca-fechar]')) return fechar();
    if (alvo.matches('[data-montar]')) { montando = !montando; return desenhar(true); }
    if (alvo.matches('[data-por]')) return por();
    if (alvo.matches('[data-por-tudo]')) {
      const cat = janela.querySelector('[data-por-cat]').value;
      const ate = Number(janela.querySelector('[data-por-ate]').value) || 0;
      const itens = M.itens.catalogo().filter(item => item.cat === cat && item.preco <= ate && !banca.estoque.some(outro => outro.catalogo === item.id));
      if (!itens.length) return aviso('Nada novo nessa categoria até esse preço.');
      return fazer('banca.editar', { token: aberta, por: itens.map(item => ({ catalogo: item.id, qtd: null, preco: null })) });
    }
    if (alvo.dataset.tirar) return fazer('banca.editar', { token: aberta, tirar: alvo.dataset.tirar });
    const proposta = alvo.closest('[data-proposta]') && alvo.closest('[data-proposta]').dataset.proposta;
    if (proposta) {
      const dados = { vendedor: aberta, proposta };
      if (alvo.matches('[data-aceitar]')) return fazer('banca.aceitar', dados);
      if (alvo.matches('[data-desistir]')) return fazer('banca.desistir', dados);
      const caixa = alvo.closest('[data-proposta]');
      const de = banca.propostas.find(item => item.id === proposta);
      const preco = Math.floor(Number(caixa.querySelector('[data-proposta-preco]').value) || 0);
      return fazer('banca.responder', { ...dados, resposta: alvo.dataset.responder, total: de.total < 0 ? -preco : preco, fala: caixa.querySelector('[data-proposta-fala]').value });
    }
    if (alvo.matches('[data-negociar]')) {
      alvo.disabled = true;
      const feito = await fazer('banca.negociar', { token: comprador, vendedor: aberta, total: conta(banca), leva: [...leva].map(([id, qtd]) => ({ id, qtd })), da: [...da].map(([item, qtd]) => ({ item, qtd })) });
      if (feito) { leva.clear(); da.clear(); aviso(feito.resultado.fechou ? 'Negócio fechado.' : 'Proposta enviada ao mestre.'); await buscarFicha(); }
      desenhar(true);
    }
    return undefined;
  });
  M.tecla('escape', (antes => () => { if (!janela.hidden) { fechar(); return true; } return antes ? antes() : false; })(M.teclas.get('escape')));
})();

// O diário da mesa: as entradas do mestre, em pastas, com páginas de texto e de imagem. O mestre mostra uma entrada ou uma
// página a todos ou a alguns: abre na tela deles e fica na aba Diário deles. O jogador só recebe o que foi mostrado a ele:
// a lista dele não tem as pastas, e a entrada de que só uma página foi mostrada chega com o nome da página.
// Entra em MODULOS (mesa-api.js) e fica gravado à parte (diario.json, mesa-guarda.js).
const crypto = require('crypto');

const MAX_ENTRADAS = 1000;
// A pasta dos arquivos que o Eye-Dee copia na NET (mesa-netrun.js), como a do sistema do Foundry 14.
const PASTA_DA_NET = 'Arquivos da NET';
const MAX_PAGINAS = 100;
const MAX_TEXTO = 100_000;
const IMAGEM = /^[a-f0-9]{40}\.(png|jpg|webp|svg)$/;

// ---------------- O texto ----------------
// O HTML que chega (do editor do mestre ou do importador) é desmontado e montado de novo: só saem as marcas desta lista,
// sem atributo nenhum, menos o link da internet ou da wiki e a imagem da própria mesa. O resto vira texto.
const PERMITIDAS = new Set(['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'img', 'div', 'section']);
const VAZIAS = new Set(['br', 'hr', 'img']);
const EM_BLOCO = new Set(['p', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'blockquote', 'pre', 'table', 'div', 'section']);
// Estas saem com o que têm dentro.
const COM_O_DE_DENTRO = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'svg', 'math', 'noscript', 'noembed', 'noframes', 'textarea', 'select', 'title', 'xmp', 'head']);
const MAX_FUNDO = 40;
const escapar = texto => texto.replace(/&(?!(?:[a-z][a-z0-9]{1,30}|#\d{1,7}|#x[0-9a-f]{1,6});)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const aspas = texto => escapar(texto).replace(/"/g, '&quot;');
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', colon: ':', tab: ' ', newline: ' ', sol: '/', lpar: '(', rpar: ')' };
const desescapar = texto => texto.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));?/gi, (tudo, dez, dezesseis, nome) => {
  if (nome) return Object.hasOwn(ENTIDADES, nome.toLowerCase()) ? ENTIDADES[nome.toLowerCase()] : tudo;
  const codigo = dez ? Number(dez) : Number.parseInt(dezesseis, 16);
  return codigo > 31 && codigo < 0x110000 ? String.fromCodePoint(codigo) : ' ';
});
// A marca que começa em i: { nome, fecha, atributos, fim }, ou null se ela não fecha (o "<" é texto).
function lerMarca(html, i) {
  const inicio = /^<(\/?)([a-z][a-z0-9:-]*)/i.exec(html.slice(i, i + 64));
  if (!inicio) return null;
  const atributos = {};
  let p = i + inicio[0].length;
  while (p < html.length) {
    const resto = /^[\s/]+/.exec(html.slice(p, p + 2000));
    if (resto) { p += resto[0].length; continue; }
    if (html[p] === '>') return { nome: inicio[2].toLowerCase(), fecha: Boolean(inicio[1]), atributos, fim: p + 1 };
    let q = p;
    while (q < html.length && !/[\s/>=]/.test(html[q])) q += 1;
    if (q === p) q += 1;
    const chave = html.slice(p, q).toLowerCase();
    const igual = /^\s*=\s*/.exec(html.slice(q, q + 200));
    let valor = '';
    if (igual) {
      q += igual[0].length;
      const aspa = html[q] === '"' || html[q] === '\'' ? html[q] : '';
      const ate = aspa ? html.indexOf(aspa, q + 1) : q + html.slice(q).search(/[\s>]|$/);
      if (ate < 0) return null;
      valor = html.slice(aspa ? q + 1 : q, ate);
      q = aspa ? ate + 1 : ate;
    }
    if (!Object.hasOwn(atributos, chave)) atributos[chave] = valor;
    p = q;
  }
  return null;
}
function enderecoSeguro(valor) {
  const endereco = desescapar(String(valor || '')).trim();
  if (/^https?:\/\/[^\s<>"'`\\]{1,600}$/i.test(endereco)) return endereco;
  return /^\/?#[\w\-/%.:=~]{1,200}$/.test(endereco) ? `/${endereco.replace(/^\//, '')}` : '';
}
function imagemDaMesa({ src = '', 'data-midia': midia = '' }) {
  if (IMAGEM.test(midia)) return midia;
  const achada = /^(?:\/api\/mesa\/midia\/)?([a-f0-9]{40}\.(?:png|jpg|webp|svg))(?:\?[^"<>]*)?$/.exec(desescapar(src).trim());
  return achada ? achada[1] : '';
}
function limparHtml(entrada) {
  let html = String(entrada ?? '').slice(0, MAX_TEXTO * 3).replace(/\0/g, '');
  // Só texto (o mestre escreveu sem marca nenhuma): a linha em branco separa os parágrafos.
  if (!/<[a-z!/?]/i.test(html)) return html.replace(/\r\n?/g, '\n').split(/\n{2,}/).map(trecho => trecho.trim()).filter(Boolean).map(trecho => `<p>${escapar(trecho).replace(/\n/g, '<br>')}</p>`).join('').slice(0, MAX_TEXTO);
  // As ligações do Foundry (@UUID[…]{Nome}) ficam só com o nome: o endereço lá de dentro não serve aqui.
  html = html.replace(/@[A-Za-z]{2,30}\[[^\]<>]{0,300}\](?:\{([^}<>]{0,300})\})?/g, (tudo, nome) => nome || '');
  let saida = '';
  const abertas = [];
  const fechar = () => { const { sai } = abertas.pop(); saida += `</${sai}>`; };
  const largar = nome => { const fim = new RegExp(`</${nome}\\s*>`, 'i').exec(html.slice(i)); i = fim ? i + fim.index + fim[0].length : html.length; };
  let i = 0;
  while (i < html.length && saida.length < MAX_TEXTO) {
    const proxima = html.indexOf('<', i);
    if (proxima !== i) { const ate = proxima < 0 ? html.length : proxima; saida += escapar(html.slice(i, ate)); i = ate; continue; }
    if (html.startsWith('<!--', i)) { const fim = html.indexOf('-->', i + 4); i = fim < 0 ? html.length : fim + 3; continue; }
    if (/^<[!?]/.test(html.slice(i, i + 2))) { const fim = html.indexOf('>', i); i = fim < 0 ? html.length : fim + 1; continue; }
    const marca = lerMarca(html, i);
    if (!marca) { saida += '&lt;'; i += 1; continue; }
    const { nome, fecha, atributos } = marca;
    i = marca.fim;
    if (COM_O_DE_DENTRO.has(nome)) { if (!fecha) largar(nome); continue; }
    if (!PERMITIDAS.has(nome)) continue;
    if (fecha) {
      // O bloco secreto só fecha com a marca dele: um </b> perdido lá dentro não põe o resto do segredo para fora.
      const parede = abertas.findLastIndex(item => item.segredo);
      const qual = abertas.findLastIndex(item => item.nome === nome);
      if (qual < 0 || qual < parede) continue;
      while (abertas.length > qual) fechar();
      continue;
    }
    if (EM_BLOCO.has(nome) && abertas.length && abertas[abertas.length - 1].nome === 'p') fechar();
    if (nome === 'img') { const midia = imagemDaMesa(atributos); if (midia) saida += `<img data-midia="${midia}" alt="${aspas(desescapar(atributos.alt || '').slice(0, 200))}">`; continue; }
    if (VAZIAS.has(nome)) { saida += `<${nome}>`; continue; }
    // A seção secreta do Foundry ("secret", que não foi revelada) continua secreta: o jogador não a recebe.
    const classes = String(atributos.class || '').split(/\s+/);
    const segredo = nome === 'section' && (classes.includes('segredo') || (classes.includes('secret') && !classes.includes('revealed')));
    if (abertas.length >= MAX_FUNDO && !segredo) continue;
    if (nome === 'section') { const sai = segredo ? 'section' : 'div'; abertas.push({ nome, sai, segredo }); saida += segredo ? '<section class="segredo">' : '<div>'; continue; }
    if (nome === 'a') {
      const endereco = enderecoSeguro(atributos.href);
      if (!endereco) continue;
      abertas.push({ nome, sai: 'a' });
      saida += `<a href="${aspas(endereco)}" target="_blank" rel="noopener noreferrer">`;
      continue;
    }
    abertas.push({ nome, sai: nome });
    saida += `<${nome}>`;
  }
  while (abertas.length) fechar();
  // Sobrou só texto: um parágrafo, como no texto sem marcas (limpar de novo não muda nada).
  const pronta = saida.trim();
  return pronta && !pronta.includes('<') ? `<p>${pronta}</p>` : pronta;
}
// O que o jogador lê: sem os blocos secretos. O texto já passou pelo limparHtml: "section" só existe como bloco secreto.
function semSegredos(html) {
  let fundo = 0;
  return html.split(/(<section class="segredo">|<\/section>)/).filter(parte => {
    if (parte === '<section class="segredo">') { fundo += 1; return false; }
    if (parte === '</section>') { fundo = Math.max(0, fundo - 1); return false; }
    return fundo === 0;
  }).join('');
}

module.exports = function createDiario(ctx) {
  const { fail, line, isGm, newId, tableOf, sendEvent, mediaArg, mediaUrl, readCharacters, connections } = ctx;
  const entradasDe = state => { if (!state.diario || !Array.isArray(state.diario.entradas)) state.diario = { entradas: [] }; return state.diario.entradas; };
  const lidas = state => (state.diario && Array.isArray(state.diario.entradas) ? state.diario.entradas : []);

  // ---------------- Quem lê ----------------
  // mostrar: 'mestre', 'todos' ou a lista das contas. A página sem um próprio segue o da entrada.
  const podeLer = (viewer, mostrar) => isGm(viewer) || mostrar === 'todos' || (Array.isArray(mostrar) && Boolean(viewer.conta) && mostrar.includes(viewer.conta));
  const paginasPara = (viewer, entrada) => entrada.paginas.filter(pagina => podeLer(viewer, pagina.mostrar ?? entrada.mostrar));
  const visivel = (viewer, entrada) => podeLer(viewer, entrada.mostrar) || paginasPara(viewer, entrada).length > 0;
  function nomePara(viewer, entrada) {
    if (podeLer(viewer, entrada.mostrar)) return entrada.nome;
    return (paginasPara(viewer, entrada)[0] || {}).nome || 'Página';
  }
  const marcaDe = valor => crypto.createHash('sha1').update(JSON.stringify(valor)).digest('base64').slice(0, 10);
  // A lista de cada um. versao: muda quando muda o que ele lê (a entrada aberta se atualiza), sem contar do que é só do mestre.
  function listaPara(viewer, state) {
    const gm = isGm(viewer);
    return lidas(state).filter(entrada => gm || visivel(viewer, entrada)).map(entrada => {
      const paginas = paginasPara(viewer, entrada);
      const versao = marcaDe([nomePara(viewer, entrada), paginas.map(pagina => [pagina.nome, pagina.midia, gm ? pagina.texto : semSegredos(pagina.texto)])]);
      return {
        id: entrada.id, nome: nomePara(viewer, entrada), versao,
        paginas: paginas.map(({ id, nome, tipo, mostrar }) => ({ id, nome, tipo, ...(gm && mostrar !== undefined ? { mostrar } : {}) })),
        ...(gm ? { pasta: entrada.pasta, mostrar: entrada.mostrar, ...(entrada.origem ? { importada: true } : {}) } : {})
      };
    });
  }
  // A quem o mestre pode mostrar: as contas com personagem na campanha e quem está na mesa agora.
  function leitoresDe(campaignId) {
    const leitores = new Map();
    for (const doc of readCharacters(campaignId)) if (doc.dono && !leitores.has(doc.dono)) leitores.set(doc.dono, { conta: doc.dono, nome: line(doc.apelido || doc.nome, 40) || 'Personagem' });
    for (const { viewer, campanha } of connections.values()) if (campanha === campaignId && viewer.conta) leitores.set(viewer.conta, { conta: viewer.conta, nome: leitores.has(viewer.conta) ? `${viewer.nome} (${leitores.get(viewer.conta).nome.replace(/^.* \((.*)\)$/, '$1')})` : viewer.nome });
    return [...leitores.values()];
  }
  const vistaPara = (viewer, state, campaignId) => ({ entradas: listaPara(viewer, state), ...(isGm(viewer) ? { leitores: leitoresDe(campaignId) } : {}) });

  // ---------------- O que chega ----------------
  const pastaLimpa = valor => String(valor || '').split('/').map(nome => line(nome, 60)).filter(Boolean).slice(0, 6).join(' / ');
  function mostrarArg(campaignId, valor) {
    if (valor === 'mestre' || valor === 'todos') return valor;
    if (!Array.isArray(valor)) throw fail(400, 'Mostre a todos, a alguns ou só ao mestre.');
    const conhecidas = new Set(leitoresDe(campaignId).map(item => item.conta));
    const contas = [...new Set(valor.map(String))].filter(conta => conhecidas.has(conta));
    if (valor.length && !contas.length) throw fail(404, 'Esse jogador não está nesta campanha.');
    return contas.length ? contas : 'mestre';
  }
  // tolerante: no importador, a imagem que não veio não derruba a entrada.
  function paginaLimpa(campaignId, entrada, atual, { tolerante = false } = {}) {
    const tipo = entrada.tipo === 'imagem' || entrada.tipo === 'texto' ? entrada.tipo : atual.tipo || 'texto';
    let midia = atual.midia || '';
    if (entrada.midia !== undefined) {
      try { midia = mediaArg(campaignId, entrada.midia); } catch (error) { if (!tolerante) throw error; midia = ''; }
      if (midia && !IMAGEM.test(midia)) { if (!tolerante) throw fail(400, 'A página leva uma imagem: PNG, JPEG, WebP ou SVG.'); midia = ''; }
    }
    return {
      id: atual.id || newId(), nome: line(entrada.nome ?? atual.nome, 120) || 'Página', tipo,
      texto: entrada.texto === undefined ? atual.texto || '' : limparHtml(entrada.texto), midia: tipo === 'imagem' ? midia : '',
      ...(atual.mostrar !== undefined ? { mostrar: atual.mostrar } : {}),
      ...(entrada.origem || atual.origem ? { origem: line(entrada.origem || atual.origem, 40) } : {})
    };
  }
  function acharEntrada(state, id, viewer = null) {
    const entrada = lidas(state).find(item => item.id === String(id || ''));
    if (!entrada || (viewer && !visivel(viewer, entrada))) throw fail(404, 'Essa entrada não está no diário.');
    return entrada;
  }

  const operations = {
    // O texto vai só quando alguém abre a entrada: a lista de todos fica leve.
    'diario.ler': { local: true, run({ state, viewer, body, campaignId }) {
      const gm = isGm(viewer);
      const entrada = acharEntrada(state, body.entrada, viewer);
      const imagens = texto => texto.replace(/<img data-midia="([a-f0-9]{40}\.[a-z]{3,4})"/g, (tudo, midia) => `<img src="${aspas(mediaUrl(viewer, campaignId, midia))}" data-midia="${midia}"`);
      return { resultado: {
        id: entrada.id, nome: nomePara(viewer, entrada), ...(gm ? { pasta: entrada.pasta, mostrar: entrada.mostrar } : {}),
        paginas: paginasPara(viewer, entrada).map(pagina => ({
          id: pagina.id, nome: pagina.nome, tipo: pagina.tipo, texto: imagens(gm ? pagina.texto : semSegredos(pagina.texto)), imagem: mediaUrl(viewer, campaignId, pagina.midia),
          ...(gm ? { midia: pagina.midia, ...(pagina.mostrar !== undefined ? { mostrar: pagina.mostrar } : {}) } : {})
        }))
      } };
    } },
    // Procurar no texto (o nome, a página já procura na lista): as entradas em que a pessoa lê o que pediu.
    'diario.buscar': { local: true, run({ state, viewer, body }) {
      const plano = texto => desescapar(String(texto || '').replace(/<[^>]*>/g, ' ')).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      const pedido = plano(line(body.texto, 80)).trim();
      if (!pedido) return { resultado: { entradas: [] } };
      return { resultado: { entradas: lidas(state).filter(entrada => paginasPara(viewer, entrada).some(pagina => plano(isGm(viewer) ? pagina.texto : semSegredos(pagina.texto)).includes(pedido))).map(entrada => entrada.id) } };
    } },
    // Colar no editor: o que veio de fora (um documento, um site) já entra limpo.
    'diario.limpar': { mestre: true, local: true, run: ({ body }) => ({ resultado: { texto: limparHtml(body.texto) } }) },
    // { entrada?, nome?, pasta?, paginas? }: sem entrada, uma nova. As páginas vêm todas, na ordem; a que tem id continua a
    // mesma (e mostrada a quem estava).
    'diario.salvar': { mestre: true, run({ state, body, campaignId }) {
      const entradas = entradasDe(state);
      let entrada = body.entrada ? acharEntrada(state, body.entrada) : null;
      if (!entrada && entradas.length >= MAX_ENTRADAS) throw fail(400, `Até ${MAX_ENTRADAS} entradas no diário.`);
      const atuais = new Map(((entrada && entrada.paginas) || []).map(pagina => [pagina.id, pagina]));
      const paginas = Array.isArray(body.paginas) ? body.paginas.slice(0, MAX_PAGINAS).map(pagina => paginaLimpa(campaignId, pagina || {}, atuais.get(String((pagina || {}).id || '')) || {})) : null;
      if (!entrada) { entrada = { id: newId(), nome: 'Entrada nova', pasta: '', paginas: [], mostrar: 'mestre' }; entradas.push(entrada); }
      if (body.nome !== undefined) entrada.nome = line(body.nome, 120) || entrada.nome;
      if (body.pasta !== undefined) entrada.pasta = pastaLimpa(body.pasta);
      if (paginas) entrada.paginas = paginas;
      return { diario: true, tokens: true, resultado: { entrada: entrada.id, paginas: entrada.paginas.map(pagina => pagina.id) } };
    } },
    'diario.apagar': { mestre: true, run({ state, body }) {
      const entrada = acharEntrada(state, body.entrada);
      state.diario.entradas = state.diario.entradas.filter(item => item !== entrada);
      return { diario: true, tokens: true };
    } },
    // Trocar o nome de uma pasta (as de dentro vão junto). Nome vazio: as entradas ficam fora de pasta.
    'diario.pasta': { mestre: true, run({ state, body }) {
      const de = pastaLimpa(body.pasta);
      const para = pastaLimpa(body.nome);
      let quantas = 0;
      for (const entrada of lidas(state)) {
        if (!de || (entrada.pasta !== de && !entrada.pasta.startsWith(`${de} / `))) continue;
        entrada.pasta = pastaLimpa(`${para} / ${entrada.pasta.slice(de.length)}`);
        quantas += 1;
      }
      if (!quantas) throw fail(404, 'Essa pasta não está no diário.');
      return { diario: true };
    } },
    // { entrada, pagina?, para: 'todos' | 'mestre' | [contas], abrir? }. Sem página, a entrada inteira (menos as páginas que
    // têm um "quem lê" só delas). abrir: aparece já na tela de quem passa a ler.
    'diario.mostrar': { mestre: true, run({ state, body, campaignId }) {
      const entrada = acharEntrada(state, body.entrada);
      const pagina = body.pagina ? entrada.paginas.find(item => item.id === String(body.pagina)) : null;
      if (body.pagina && !pagina) throw fail(404, 'Essa página não está na entrada.');
      if (pagina && body.para === null) delete pagina.mostrar;
      else (pagina || entrada).mostrar = mostrarArg(campaignId, body.para);
      return { diario: true, tokens: true, ...(body.abrir ? { diarioAbrir: { entrada: entrada.id, pagina: pagina ? pagina.id : '', para: (pagina || entrada).mostrar } } : {}) };
    } },
    // { entradas: [{ origem: { mundo, id }, nome, pasta, paginas: [{ nome, tipo, texto, midia, origem? }], mostrar }], substituir }.
    // A mesma origem não entra duas vezes: com substituir, troca o texto e fica com o "quem lê" de agora (o que o mestre
    // fechou aqui não abre de novo). Nada novo: 409, como nas cenas.
    'diario.importar': { mestre: true, run({ state, body, campaignId }) {
      const pedidas = (Array.isArray(body.entradas) ? body.entradas : []).filter(item => item && typeof item === 'object' && item.origem && item.origem.id);
      const conta = { criadas: 0, trocadas: 0, puladas: 0 };
      if (!pedidas.length) return { resultado: conta };
      const entradas = entradasDe(state);
      const nesta = new Set();
      for (const pedida of pedidas) {
        const origem = { mundo: line(pedida.origem.mundo, 80), id: line(pedida.origem.id, 60) };
        const chave = `${origem.mundo}/${origem.id}`;
        const atual = entradas.find(item => item.origem && item.origem.mundo === origem.mundo && item.origem.id === origem.id);
        if (nesta.has(chave) || (atual && !body.substituir) || (!atual && entradas.length >= MAX_ENTRADAS)) { conta.puladas += 1; continue; }
        nesta.add(chave);
        const sobram = [...((atual && atual.paginas) || [])];
        const paginas = (Array.isArray(pedida.paginas) ? pedida.paginas : []).filter(pagina => pagina && typeof pagina === 'object').slice(0, MAX_PAGINAS).map(pagina => {
          const i = sobram.findIndex(item => item.nome === (line(pagina.nome, 120) || 'Página') && item.tipo === (pagina.tipo === 'imagem' ? 'imagem' : 'texto'));
          return paginaLimpa(campaignId, { midia: '', texto: '', ...pagina }, i >= 0 ? sobram.splice(i, 1)[0] : {}, { tolerante: true });
        });
        const dados = { nome: line(pedida.nome, 120) || 'Sem nome', pasta: pastaLimpa(pedida.pasta), paginas, origem };
        if (atual) Object.assign(atual, dados); else entradas.push({ id: newId(), ...dados, mostrar: pedida.mostrar === 'todos' ? 'todos' : 'mestre' });
        conta[atual ? 'trocadas' : 'criadas'] += 1;
      }
      if (!conta.criadas && !conta.trocadas) throw fail(409, 'Essas entradas do diário já foram importadas deste mundo.');
      return { diario: true, tokens: true, resultado: conta };
    } }
  };

  // ---------------- A nota do mapa ----------------
  // A ligação de uma nota: { entrada, pagina } com os ids daqui, ou { mundo, entrada, pagina } com os do Foundry (o
  // importador de cenas). A que não se acha fica sem ligação, na importação; no editor, é erro.
  const daNota = {
    arg(campaignId, valor) {
      if (!valor) return null;
      const { state } = tableOf(campaignId);
      const { mundo, entrada: id, pagina: idDaPagina = '' } = typeof valor === 'object' ? valor : { entrada: valor };
      if (mundo !== undefined) {
        // O que a entrada aberta escondia veio em outra, com ".mestre" no fim.
        const candidatas = [id, `${id}.mestre`].map(procurada => lidas(state).find(item => item.origem && item.origem.mundo === String(mundo) && item.origem.id === procurada)).filter(Boolean);
        const comPagina = candidatas.map(entrada => ({ entrada, pagina: entrada.paginas.find(item => idDaPagina && item.origem === String(idDaPagina)) })).find(item => item.pagina);
        if (comPagina) return { entrada: comPagina.entrada.id, pagina: comPagina.pagina.id };
        return candidatas.length ? { entrada: candidatas[0].id, pagina: '' } : null;
      }
      const entrada = acharEntrada(state, id);
      const pagina = entrada.paginas.find(item => item.id === String(idDaPagina || ''));
      return { entrada: entrada.id, pagina: pagina ? pagina.id : '' };
    },
    para(viewer, campaignId, ligacao) {
      if (!ligacao) return {};
      const entrada = lidas(tableOf(campaignId).state).find(item => item.id === ligacao.entrada);
      if (!entrada || !visivel(viewer, entrada)) return {};
      const pagina = ligacao.pagina && entrada.paginas.find(item => item.id === ligacao.pagina);
      if (pagina && !paginasPara(viewer, entrada).includes(pagina)) return {};
      return { diario: { entrada: entrada.id, pagina: pagina ? pagina.id : '', nome: pagina ? pagina.nome : nomePara(viewer, entrada) } };
    }
  };

  // A NET (mesa-netrun.js): o arquivo que o Eye-Dee copiou vira uma entrada na pasta "Arquivos da NET", que as contas
  // lêem (sem nenhuma, só o mestre). A entrada de antes (entrada: o id) ganha os leitores novos. Devolve { entrada, para }.
  const daNet = {
    arquivo(state, campaignId, { entrada: id, nome, pagina, texto, contas }) {
      const entradas = entradasDe(state);
      const antes = id && entradas.find(item => item.id === id);
      if (antes) {
        if (Array.isArray(antes.mostrar)) antes.mostrar = [...new Set([...antes.mostrar, ...contas])];
        else if (antes.mostrar === 'mestre' && contas.length) antes.mostrar = [...contas];
        return { entrada: antes.id, para: antes.mostrar };
      }
      if (entradas.length >= MAX_ENTRADAS) return null;
      const entrada = { id: newId(), nome: line(nome, 120) || 'Arquivo', pasta: pastaLimpa(PASTA_DA_NET), paginas: [paginaLimpa(campaignId, { nome: pagina, tipo: 'texto', texto }, {})], mostrar: contas.length ? [...contas] : 'mestre' };
      entradas.push(entrada);
      return { entrada: entrada.id, para: entrada.mostrar };
    }
  };
  return {
    operations, daNota, daNet,
    estado(connection, state) {
      const diario = vistaPara(connection.viewer, state, connection.campanha);
      connection.diarioVisto = JSON.stringify(diario);
      return { diario };
    },
    depois(connection, state, effects) {
      if (!effects.diario) return;
      const diario = vistaPara(connection.viewer, state, connection.campanha);
      const texto = JSON.stringify(diario);
      if (connection.diarioVisto !== texto) { connection.diarioVisto = texto; sendEvent(connection, 'diario', diario); }
      const abrir = effects.diarioAbrir;
      if (!abrir || isGm(connection.viewer) || !podeLer(connection.viewer, abrir.para)) return;
      sendEvent(connection, 'diario.abrir', { entrada: abrir.entrada, pagina: abrir.pagina, ...(abrir.aviso ? { aviso: abrir.aviso } : {}) });
    }
  };
};
module.exports.limparHtml = limparHtml;
module.exports.semSegredos = semSegredos;

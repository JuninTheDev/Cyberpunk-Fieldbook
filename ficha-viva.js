// A ficha viva (a mesa nova, parte 2): numa campanha com a mesa na wiki (campaigns.mesaNaWiki), a wiki é a dona da ficha
// do personagem que joga. A ficha fica em doc.mesa, no formato da geração 14 que todas as telas já leem (os itens com a
// regra, a grade, o uso e a quantidade; os lugares; os números), marcada com dona: 'wiki'. Aqui está a regra: adotar (o
// que veio do Foundry 14, do Foundry 12 ou só da criação), entregar um pedido, mexer na grade, trocar e passar itens.
//
// Tudo é conta sobre o documento em memória: quem lê e grava o arquivo é o api-personagens.js, dentro da fila dele. As
// regras são as do sistema (foundry-sistema/scripts, os mesmos arquivos que o Foundry usa), carregadas com import(); o que
// a entrega, a instalação e a troca fazem segue o foundry-sistema/scripts/wiki.mjs e o regras-troca.mjs.
//
// Uma verdade só: com dona 'wiki', doc.jogo não existe (a adoção o junta em doc.mesa), quem lê os números é o
// personagem-jogo.js (ficha), e quem os grava, o gravar dele. Depois de cada gravação, o acertar daqui põe a grade, os
// encaixes, o SP e os STATs de acordo com o que mudou.
const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');
const { pathToFileURL } = require('url');
const characterGame = require('./personagem-jogo.js');

const ID = /^[\w.-]{1,40}$/;
const copia = valor => (valor === undefined ? undefined : structuredClone(valor));
const inteiro = (valor, padrao = 0) => { const n = Math.floor(Number(valor)); return Number.isFinite(n) ? n : padrao; };
const simples = texto => String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const slug = texto => simples(texto).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const semPrefixo = id => String(id ?? '').replace(/^foundry:/, '');

const TIPO = { weapon: 'arma', armor: 'armadura', ammo: 'municao', cyberware: 'cyberware', gear: 'equipamento', clothing: 'roupa', drug: 'droga', cyberdeck: 'cyberdeck', program: 'programa', itemUpgrade: 'upgrade', vehicle: 'veiculo' };
const TIPO_NA_WIKI = Object.fromEntries(Object.entries(TIPO).map(([wiki, sistema]) => [sistema, wiki]));
const USO = { equipped: 'equipado', carried: 'carregando', owned: 'guardado' };
const USO_NA_WIKI = { equipado: 'equipped', carregando: 'carried', guardado: 'owned' };
const COM_USO = new Set(['arma', 'armadura', 'equipamento', 'roupa', 'droga', 'cyberdeck']);

const viva = doc => Boolean(doc && doc.mesa && typeof doc.mesa === 'object' && doc.mesa.dona === 'wiki');

// grade, ator, criacao, troca, regras e mods: os módulos do sistema; pericias: a lista do gerado.mjs; catalogo: os itens do
// dados/catalogo.json; novoId: o gerador dos ids das linhas (o teste passa um contador).
function criarFichaViva({ grade: G, ator: A, criacao: C, troca: T, regras: R, mods: M, pericias, catalogo, novoId = () => randomBytes(8).toString('hex') }) {
  const flagsDe = base => (base && base.flags && base.flags['cpr-fieldbook']) || {};
  const periciaEn = id => (pericias.find(p => p.id === id) || {}).en || id;
  const porNome = new Map();
  for (const [id, base] of Object.entries(catalogo)) {
    for (const nome of [base.name, flagsDe(base).nomeOriginal]) {
      const chave = `${base.type}|${simples(nome)}`;
      if (nome && !porNome.has(chave)) porNome.set(chave, id);
    }
  }
  const noCatalogo = (tipo, nome) => porNome.get(`${tipo}|${simples(nome)}`) || '';

  // ---------------- A linha ----------------
  // A linha como a regra da grade a lê. Com a regra gravada (a do Foundry ou a nossa), vale ela; sem ela (o que está
  // instalado ou montado), a do catálogo ou o que a linha diz.
  function naRegra(linha) {
    const type = (linha.regra && linha.regra.type) || TIPO[linha.tipo] || '';
    const base = catalogo[linha.catalogo] && catalogo[linha.catalogo].type === type ? catalogo[linha.catalogo] : null;
    let system = {};
    if (linha.regra && linha.regra.system) system = { ...linha.regra.system };
    else if (base) system = { ...base.system };
    else if (type === 'arma') system = { tipo: '', maos: Number(linha.maos) || 1, aDistancia: Boolean(linha.distancia) };
    else if (type === 'armadura') system = { sp: { cabeca: { max: Number(linha.cabeca) || 0 }, corpo: { max: Number(linha.corpo) || 0 } } };
    else if (type === 'cyberware') system = { tipo: (linha.cyber || {}).tipo || '', fundacional: Boolean(linha.base) };
    const uso = USO[linha.uso];
    if (type === 'arma' || type === 'armadura') system.equipada = uso === 'equipado';
    else if (COM_USO.has(type) && uso) system.uso = uso;
    if (type === 'cyberware') system.instalado = Boolean(linha.instalado);
    system.quantidade = G.quantidadeDaPilha(linha.qtd);
    system.instaladoEm = String(linha.instaladoEm || '');
    if (type === 'arma') Object.assign(system, { pente: { value: Number(linha.pente && linha.pente.atual) || 0, max: Number(linha.pente && linha.pente.max) || 0 }, carregada: String(linha.carregada || '') });
    const mochila = linha.regra && linha.regra.mochila;
    return {
      id: String(linha.id), name: String(linha.nome ?? ''), type, catalogo: linha.catalogo || (linha.regra && linha.regra.catalogo) || '', system,
      montada: Boolean(linha.semLugar || linha.instaladoEm), upgrades: Number(linha.regra && linha.regra.upgrades) || 0, qtd: G.quantidadeDaPilha(linha.qtd),
      grade: linha.grade && linha.grade.lugar ? linha.grade : null, ...(mochila ? { mochila } : {})
    };
  }
  const linhasDe = mesa => (Array.isArray(mesa.itens) ? mesa.itens : []);
  const todasNaRegra = mesa => linhasDe(mesa).map(naRegra);
  const acharLinha = (mesa, id) => linhasDe(mesa).find(linha => String(linha.id) === semPrefixo(id)) || null;
  const bodyDe = mesa => Number(mesa.stats && mesa.stats.BODY) || 0;
  const marcar = (mesa, agora) => { mesa.quando = agora; mesa.recebido = agora; };

  // Uma linha nova a partir do catálogo do sistema, como o Foundry a mandaria (o itensParaAWiki do wiki.mjs). null sem o
  // id no catálogo. A grade quem dá é o acertar.
  function linhaDoCatalogo(id, { uid = '', qtd = 1, uso = 'carregando', nome = '', local = '', instalado = false, semHumanidade = false } = {}) {
    const base = catalogo[id];
    if (!base || !TIPO_NA_WIKI[base.type]) return null;
    const s = base.system || {};
    const flags = flagsDe(base);
    const linha = { id: novoId(), nome: String(nome || base.name), tipo: TIPO_NA_WIKI[base.type], qtd: 'quantidade' in s ? Math.max(0, inteiro(qtd, 1)) : 1, uso: COM_USO.has(base.type) ? USO_NA_WIKI[uso] || 'carried' : '', uid: String(uid), catalogo: id };
    if ('instaladoEm' in s) linha.instaladoEm = '';
    if (base.type === 'arma') {
      const pente = s.aDistancia ? { atual: 0, max: Number(s.pente && s.pente.max) || 0 } : null;
      Object.assign(linha, { dano: s.dano, cdt: s.cdt, pericia: periciaEn(s.pericia), distancia: Boolean(s.aDistancia), maos: s.maos, pente, municao: '', carregada: '' });
      if (pente && pente.max) linha.compat = { aceita: Array.isArray(s.municoes) ? [...s.municoes] : [], soSmart: Boolean(flags.arma2077 && flags.arma2077.soSmartMelhorada) };
      if (!G.ARMAS_NATURAIS.includes(s.tipo)) {
        linha.bancada = {
          acessorios: { usados: 0, total: Number(s.slots) || 0 }, modificacoes: { usados: 0, total: M.slotsDeModificacao({ aDistancia: s.aDistancia, slots: s.slots, qualidade: s.qualidade }) }, pecas: [], ataque: null,
          aDistancia: Boolean(s.aDistancia), tipo: s.tipo || '', qualidade: s.qualidade || 'standard', classe: (flags.arma2077 && flags.arma2077.classe) || null, autofogo: Number(s.autofogo) > 0
        };
      }
    }
    if (base.type === 'municao') linha.compat = { calibre: s.tipo || '', smart: Boolean(flags.arma2077 && flags.arma2077.smartMelhorada) };
    if (base.type === 'armadura') for (const lado of ['cabeca', 'corpo']) linha[lado] = Number(s.sp && s.sp[lado] && s.sp[lado].max) || 0;
    if (base.type === 'cyberware') {
      Object.assign(linha, { instalado: Boolean(instalado), base: Boolean(s.fundacional), cyber: { tipo: s.tipo || '', tamanho: s.tamanho ?? 1, slots: s.fundacional ? Number(s.slots) || 0 : 0 } });
      const lado = R.ladoValido(local, s.tipo);
      if (lado) linha[instalado ? 'local' : 'localPlanejado'] = lado;
      if (semHumanidade) linha.semHumanidade = true;
    }
    if (base.type === 'veiculo') {
      const sdp = Number(s.sdp && s.sdp.max) || 0;
      linha.veiculo = { sdp: { value: sdp, max: sdp }, familia: Boolean(s.familia), sp: Number(s.sp) || 0, ablacao: 0, janelas: copia(s.janelas || {}), ativo: false, dirigindo: false };
    }
    return linha;
  }
  // O item que o catálogo do sistema não conhece: fica na lista pelo nome, sem lugar na grade.
  const linhaSemCatalogo = (entrada, uso) => ({
    id: novoId(), nome: String(entrada.renomear || entrada.nome || entrada.id || 'Item'), tipo: entrada.cyber ? 'cyberware' : 'gear', qtd: Math.max(0, inteiro(entrada.qtd, 1)), uso: entrada.cyber ? '' : USO_NA_WIKI[uso] || 'carried', uid: String(entrada.uid || ''),
    ...(entrada.id ? { catalogo: String(entrada.id) } : {}), semLugar: true, ...(entrada.cyber ? { instalado: true, base: false } : {})
  });

  // ---------------- O que vai dentro do quê ----------------
  const recebe = linha => ['cyberdeck', 'weapon', 'vehicle'].includes(linha.tipo) || (linha.tipo === 'cyberware' && Boolean(linha.base));
  const entraEm = (pai, linha) => 'instaladoEm' in linha && linha.id !== pai.id && (pai.tipo === 'cyberware') === (linha.tipo === 'cyberware') && !linha.base && (linha.tipo !== 'weapon' || pai.tipo === 'vehicle');
  // Encaixa a linha no pai: o acessório muda a bancada da arma, e o carregador, o pente.
  function encaixar(pai, linha) {
    linha.instaladoEm = pai.id;
    if (pai.tipo !== 'weapon') return;
    const base = catalogo[linha.catalogo];
    const s = (base && base.system) || {};
    const tamanho = flagsDe(base).mod ? 0 : Number(s.tamanho) || 0;
    if (pai.bancada) {
      pai.bancada.pecas = [...(pai.bancada.pecas || []), { id: linha.id, nome: linha.nome, catalogo: linha.catalogo || '', tipo: 'acessorio', tamanho }];
      pai.bancada.acessorios = { ...pai.bancada.acessorios, usados: (Number(pai.bancada.acessorios && pai.bancada.acessorios.usados) || 0) + tamanho };
    }
    const carregador = Number(s.modificadores && s.modificadores.pente) || 0;
    if (carregador && pai.pente) pai.pente.max = carregador;
  }
  // Enche o pente com a caixa, e as balas saem dela (o recarregar do Foundry).
  function carregar(arma, caixa) {
    if (!arma.pente || !arma.pente.max || caixa.tipo !== 'ammo') return;
    const tem = G.quantidadeDaPilha(caixa.qtd);
    const entra = Math.max(0, Math.min(arma.pente.max - (Number(arma.pente.atual) || 0), tem));
    arma.pente.atual = (Number(arma.pente.atual) || 0) + entra;
    caixa.qtd = tem - entra;
    arma.carregada = caixa.id;
    arma.municao = caixa.nome;
  }
  // As linhas novas de uma lista como a da criação ou a do pedido: [{ uid, id, nome, qtd, uso, em, municao, local,
  // renomear, semHumanidade }]. Separa as cópias do que não empilha, encaixa, carrega as armas e divide a pilha acima do
  // teto (as extras no fim, como o Foundry). existentes: as linhas que já estão na ficha (o encaixe e a munição podem ser
  // delas, pelo id ou pelo uid). Devolve { novas, daEntrada: Map(entrada → as linhas dela) }.
  function montarLinhas(entradas, { existentes = [], instalado = () => false } = {}) {
    const novas = [];
    const daEntrada = new Map();
    for (const entrada of entradas) {
      const base = catalogo[entrada.id];
      const uso = USO_NA_WIKI[entrada.uso] ? entrada.uso : ['arma', 'armadura'].includes(base && base.type) && entrada.uso === undefined ? 'equipado' : 'carregando';
      let dela;
      if (!base || !TIPO_NA_WIKI[base.type]) dela = [linhaSemCatalogo(entrada, uso)];
      else {
        const pilha = G.EMPILHAVEIS.includes(base.type);
        const copias = pilha ? 1 : Math.max(1, Math.min(100, inteiro(entrada.qtd, 1)));
        dela = Array.from({ length: copias }, () => linhaDoCatalogo(entrada.id, { uid: entrada.uid, qtd: pilha ? entrada.qtd ?? 1 : 1, uso, nome: entrada.renomear, local: entrada.local, instalado: instalado(entrada), semHumanidade: entrada.semHumanidade }));
      }
      novas.push(...dela);
      daEntrada.set(entrada, dela);
    }
    // As novas primeiro: o uid do pedido é só delas.
    const achar = (ref, serve) => [...novas, ...existentes].find(linha => linha.uid && linha.uid === ref && serve(linha))
      || [...novas, ...existentes].find(linha => linha.id === semPrefixo(ref) && serve(linha)) || null;
    for (const entrada of entradas.filter(item => item.em && item.em !== '-')) {
      const pai = achar(String(entrada.em), recebe);
      if (pai) for (const linha of daEntrada.get(entrada)) if (entraEm(pai, linha)) encaixar(pai, linha);
    }
    for (const entrada of entradas.filter(item => item.municao && item.municao !== '-')) {
      const caixa = achar(String(entrada.municao), linha => linha.tipo === 'ammo');
      if (caixa) for (const linha of daEntrada.get(entrada)) if (linha.tipo === 'weapon') carregar(linha, caixa);
    }
    const extras = [];
    for (const linha of novas) {
      if (linha.semLugar || !G.EMPILHAVEIS.includes(TIPO[linha.tipo])) continue;
      const [primeira, ...resto] = G.pilhasDoItem(naRegra(linha), linha.qtd);
      if (!resto.length) continue;
      linha.qtd = primeira;
      for (const qtd of resto) extras.push({ ...copia(linha), id: novoId(), qtd });
    }
    novas.push(...extras);
    return { novas, daEntrada };
  }

  // ---------------- Os lugares ----------------
  const nasCostas = mesa => (G.mochilaNasCostas(todasNaRegra(mesa)) || {}).id || null;
  // Os lugares do personagem pelos itens dele e pela moradia. A ficha sem a moradia fica com o esconderijo que tinha, e o
  // porta-malas, com o tamanho que o Foundry mandou (o veículo pode não estar no catálogo).
  function lugaresDe(mesa, { previsto = false } = {}) {
    const casa = mesa.moradia && mesa.moradia.housing;
    const lugares = A.lugaresDoAtor({ type: 'personagem', system: { moradia: casa || {} } }, todasNaRegra(mesa), { previsto });
    const antes = id => (Array.isArray(mesa.lugares) ? mesa.lugares : []).find(lugar => lugar && lugar.id === id);
    for (const lugar of lugares) if (lugar.id.startsWith('veiculo:') && antes(lugar.id)) Object.assign(lugar, { l: antes(lugar.id).l, a: antes(lugar.id).a });
    if (!casa && antes('esconderijo') && !lugares.some(lugar => lugar.id === 'esconderijo')) lugares.splice(lugares.length - 1, 0, { ...antes('esconderijo') });
    return lugares;
  }
  const por = (linha, grade) => {
    linha.grade = { lugar: grade.lugar, x: Number(grade.x) || 0, y: Number(grade.y) || 0, girado: Boolean(grade.girado), ...(grade.lugar === 'organizar' ? { uso: grade.uso || USO[linha.uso] || 'carregando' } : {}), rev: (Number(linha.grade && linha.grade.rev) || 0) + 1 };
  };
  const usoDaGrade = linha => G.usoDoLugar(linha.grade.lugar, linha.grade.uso);

  // ---------------- Os números ----------------
  // Os efeitos que mudam os STATs: o cyberware instalado, o quadro linear vestido e as lesões, pelo catálogo do sistema.
  function efeitosDe(mesa) {
    const efeitos = { somaBody: 0, body: null, quadro: null, somaMove: 0 };
    const ler = base => {
      for (const efeito of (base && base.effects) || []) {
        if (efeito.disabled) continue;
        for (const mudanca of efeito.changes || (efeito.system && efeito.system.changes) || []) {
          const valor = Number(mudanca.value) || 0;
          if (mudanca.key === 'system.atributos.body.valor' && mudanca.type === 'override') efeitos.body = Math.max(efeitos.body || 0, valor);
          else if (mudanca.key === 'system.atributos.body.valor') efeitos.somaBody += valor;
          else if (mudanca.key === 'system.atributos.body.quadro') efeitos.quadro = Math.max(efeitos.quadro || 0, valor);
          else if (mudanca.key === 'system.atributos.move.valor') efeitos.somaMove += valor;
        }
      }
    };
    for (const linha of linhasDe(mesa)) if ((linha.tipo === 'cyberware' && linha.instalado) || (linha.tipo === 'gear' && linha.uso === 'equipped')) ler(catalogo[linha.catalogo]);
    for (const nome of mesa.lesoes || []) ler(catalogo[noCatalogo('lesao', nome)]);
    return efeitos;
  }
  const penalidadeDe = mesa => linhasDe(mesa).filter(linha => linha.tipo === 'armor' && linha.uso === 'equipped').map(naRegra)
    .filter(item => !item.system.escudo).reduce((maior, item) => Math.max(maior, Number(item.system.penalidade) || 0), 0);
  const hpMaximo = (body, will) => 10 + 5 * Math.ceil((body + will) / 2);
  const mortal = mesa => Boolean(mesa.hp && Number(mesa.hp.atual) < 1);
  // Os STATs de agora: a base com o cyberware, o quadro, a armadura pesada, as lesões, o ferimento mortal e a Humanidade
  // (o dados.mjs do sistema). Devolve { stats, hpMais }: quanto o BODY mudado soma ao HP máximo.
  function contaDosStats(mesa, stats) {
    const depois = { ...stats };
    const efeitos = efeitosDe(mesa);
    const base = Number(stats.BODY) || 0;
    const body = efeitos.body === null ? base + efeitos.somaBody : efeitos.body;
    if ('BODY' in stats) depois.BODY = efeitos.quadro === null ? body : efeitos.quadro;
    const pen = penalidadeDe(mesa);
    for (const chave of ['REF', 'DEX']) if (chave in stats) depois[chave] = Math.max(0, Number(stats[chave]) - pen);
    if (Number(stats.MOVE)) depois.MOVE = Math.max(1, Math.max(0, Number(stats.MOVE) - pen) + efeitos.somaMove - (mortal(mesa) ? 6 : 0));
    if ('EMP' in stats && mesa.humanidade) depois.EMP = Math.max(0, Math.min(Number(stats.EMP), Math.floor((Number(mesa.humanidade.atual) || 0) / 10)));
    const will = Number(stats.WILL) || 0;
    return { stats: depois, hpMais: hpMaximo(body, will) - hpMaximo(base, will) };
  }
  // A base dos números: os STATs sem os efeitos e o HP máximo sem o BODY mudado, tirados da ficha de agora. O que a conta
  // não explica (um ajuste à mão no Foundry) fica em resto, para nenhum número mudar ao adotar.
  function basearNumeros(mesa, resultado) {
    const agora = { ...(mesa.stats || {}) };
    const criados = (resultado && resultado.stats) || {};
    const efeitos = efeitosDe(mesa);
    const pen = penalidadeDe(mesa);
    const base = { ...agora };
    const inverso = {
      BODY: efeitos.body !== null || efeitos.quadro !== null ? Number(criados.BODY) || agora.BODY : agora.BODY - efeitos.somaBody,
      REF: agora.REF + pen, DEX: agora.DEX + pen, MOVE: agora.MOVE + pen - efeitos.somaMove + (mortal(mesa) ? 6 : 0),
      EMP: Math.max(Number(agora.EMP) || 0, Number(criados.EMP) || 0, Math.ceil((Number(mesa.humanidade && mesa.humanidade.max) || 0) / 10))
    };
    for (const [chave, valor] of Object.entries(inverso)) {
      if (!(chave in agora) || !Number.isFinite(valor)) continue;
      const criado = Number(criados[chave]);
      base[chave] = valor;
      // A da criação, quando ela também dá o número de agora (o MOVE que bateu no mínimo não diz quanto era).
      if (chave !== 'EMP' && Number.isFinite(criado) && contaDosStats(mesa, { ...base, [chave]: criado }).stats[chave] === agora[chave]) base[chave] = criado;
    }
    const conta = contaDosStats(mesa, base);
    const resto = {};
    for (const chave of Object.keys(agora)) if (conta.stats[chave] !== agora[chave]) resto[chave] = (Number(agora[chave]) || 0) - (Number(conta.stats[chave]) || 0);
    mesa.base = { stats: base, ...(Object.keys(resto).length ? { resto } : {}), hpMax: (Number(mesa.hp && mesa.hp.max) || 0) - conta.hpMais };
  }
  function acertarNumeros(mesa) {
    const armaduras = linhasDe(mesa).filter(linha => linha.tipo === 'armor');
    if (armaduras.some(linha => 'cabeca' in linha || 'corpo' in linha)) {
      mesa.sp = { cabeca: 0, corpo: 0 };
      for (const linha of armaduras.filter(item => item.uso === 'equipped')) for (const lado of ['cabeca', 'corpo']) mesa.sp[lado] = Math.max(mesa.sp[lado], Number(linha[lado]) || 0);
    }
    if (!mesa.base || !mesa.base.stats) return;
    const { stats, hpMais } = contaDosStats(mesa, mesa.base.stats);
    for (const [chave, mais] of Object.entries(mesa.base.resto || {})) stats[chave] = (Number(stats[chave]) || 0) + mais;
    mesa.stats = stats;
    if (mesa.hp && mesa.base.hpMax) {
      mesa.hp.max = mesa.base.hpMax + hpMais;
      mesa.hp.atual = Math.min(Number(mesa.hp.atual) || 0, mesa.hp.max);
    }
  }

  // ---------------- Acertar ----------------
  // Deixa a ficha de acordo com ela mesma, depois de qualquer mudança: o uso manda no lugar (quem foi equipado vai para o
  // corpo), o que está dentro da mochila vai com ela, quem perdeu o lugar vai para "Para organizar", e quem chegou ganha o
  // primeiro livre. Rodar de novo não muda nada. mesa.costas: a mochila que estava nas costas na última vez.
  function acertar(mesa) {
    if (!Array.isArray(mesa.itens)) mesa.itens = [];
    const costasAntes = mesa.costas === undefined ? nasCostas(mesa) : mesa.costas;
    const linhas = mesa.itens;
    const usados = new Set();
    for (const linha of linhas) {
      if (!linha.id || usados.has(String(linha.id))) linha.id = novoId();
      linha.id = String(linha.id);
      usados.add(linha.id);
    }
    const temTamanho = linha => Boolean(G.tamanhoDoItem(naRegra(linha)));
    const comUso = linha => COM_USO.has(TIPO[linha.tipo]);
    const estado = menos => linhas.filter(linha => linha.id !== menos && linha.grade && temTamanho(linha)).map(linha => ({ item: naRegra(linha), grade: linha.grade }));
    // 1. O uso mudou sem o lugar mudar (a mesa equipou, guardou): primeiro quem sai do corpo, depois quem entra.
    const mudaram = linhas.filter(linha => comUso(linha) && USO[linha.uso] && linha.grade && temTamanho(linha) && usoDaGrade(linha) !== USO[linha.uso])
      .sort((a, b) => (a.uso === 'equipped') - (b.uso === 'equipped'));
    for (const linha of mudaram) {
      const grade = G.gradeParaUso(naRegra(linha), USO[linha.uso], lugaresDe(mesa), estado(linha.id), { body: bodyDe(mesa) });
      if (grade) por(linha, grade);
    }
    // 2. A mochila mudou nas costas: o conteúdo vai junto.
    const levar = antes => {
      const itens = todasNaRegra(mesa);
      const junto = G.levarOConteudo(itens, antes, (G.mochilaNasCostas(itens) || {}).id || null);
      for (const linha of linhas) {
        if (!junto[linha.id]) continue;
        por(linha, junto[linha.id]);
        if (comUso(linha)) linha.uso = USO_NA_WIKI[usoDaGrade(linha)];
      }
    };
    levar(costasAntes);
    // 3. O lugar que sumiu ou encolheu (a mochila que saiu, o veículo que foi embora).
    const fora = G.reconciliar(todasNaRegra(mesa), lugaresDe(mesa), { body: bodyDe(mesa) });
    for (const linha of linhas) if (fora[linha.id]) por(linha, fora[linha.id]);
    // 4. Quem chegou: um de cada vez, na ordem da lista, no primeiro lugar livre do uso dele.
    for (const linha of linhas) {
      if ((linha.grade && linha.grade.lugar) || !temTamanho(linha)) continue;
      const antes = nasCostas(mesa);
      const item = naRegra(linha);
      por(linha, G.arrumar([{ ...item, uso: G.usoDoItem(item) }], lugaresDe(mesa, { previsto: true }), { body: bodyDe(mesa), fixos: estado(linha.id) })[linha.id]);
      if (nasCostas(mesa) !== antes) levar(antes);
    }
    // 5. Os campos que as telas leem: o tamanho, os encaixes, a regra, o uso pelo lugar e o que está dentro de cada um.
    acertarNumeros(mesa);
    for (const linha of linhas) {
      const cabe = temTamanho(linha);
      if (cabe && comUso(linha)) linha.uso = USO_NA_WIKI[usoDaGrade(linha)] || linha.uso;
      const item = naRegra(linha);
      for (const campo of ['grade', 'tamanho', 'ocupa', 'regra']) delete linha[campo];
      if (cabe) Object.assign(linha, A.gradeParaAWiki(item, bodyDe(mesa), { upgrades: item.upgrades }));
    }
    const porId = new Map(linhas.map(linha => [linha.id, linha]));
    for (const linha of linhas) {
      const ids = Array.isArray(linha.dentroIds) ? linha.dentroIds.map(String) : [];
      // O que a lista não mostra (a arma do cyberware) fica como o Foundry mandou.
      const ficam = ids.map((id, i) => ({ id, nome: porId.has(id) ? porId.get(id).nome : String((linha.dentro || [])[i] ?? '') })).filter(({ id }) => !porId.has(id) || porId.get(id).instaladoEm === linha.id);
      for (const filho of linhas) if (filho.instaladoEm === linha.id && !ficam.some(({ id }) => id === filho.id)) ficam.push({ id: filho.id, nome: filho.nome });
      delete linha.dentro;
      delete linha.dentroIds;
      if (ficam.length) Object.assign(linha, { dentro: ficam.map(({ nome }) => nome), dentroIds: ficam.map(({ id }) => id) });
      if (linha.tipo === 'weapon' && linha.carregada && !porId.has(String(linha.carregada))) linha.carregada = '';
    }
    acertarNumeros(mesa);
    mesa.lugares = lugaresDe(mesa);
    mesa.costas = nasCostas(mesa);
    return mesa;
  }

  // ---------------- Adotar ----------------
  const origemDe = doc => {
    const mesa = doc.mesa;
    if (mesa && Array.isArray(mesa.itens) && mesa.itens.length) return Number(mesa.geracao) === 14 && Array.isArray(mesa.lugares) && mesa.lugares.length ? 'foundry14' : 'foundry12';
    if (mesa && mesa.hp && Number(mesa.hp.max)) return 'foundry12';
    return doc.resultado ? 'criacao' : null;
  };

  // O programa e o hardware que a criação não disse onde ficam (a ficha de antes da montagem) vão no primeiro cyberdeck com
  // slot livre, como o criador monta. em: '' é solto, escolha de quem montou.
  function noDeckDaCriacao(entradas) {
    const decks = entradas.filter(entrada => (catalogo[entrada.id] || {}).type === 'cyberdeck').map(entrada => ({ uid: entrada.uid, livre: Number(catalogo[entrada.id].system.slots) || 0 }));
    if (!decks.length) return entradas;
    const tamanhoDe = entrada => Math.max(1, Number(catalogo[entrada.id].system.tamanho) || 1) * Math.max(1, inteiro(entrada.qtd, 1));
    const noDeck = entrada => {
      const base = catalogo[entrada.id];
      return Boolean(base) && (base.type === 'programa' || (base.type === 'upgrade' && base.system.alvo === 'cyberdeck'));
    };
    for (const entrada of entradas.filter(item => noDeck(item) && item.em)) {
      const deck = decks.find(item => item.uid === entrada.em);
      if (deck) deck.livre -= tamanhoDe(entrada);
    }
    return entradas.map(entrada => {
      if (entrada.em !== undefined || !noDeck(entrada)) return entrada;
      const deck = decks.find(item => item.livre >= tamanhoDe(entrada));
      if (!deck) return entrada;
      deck.livre -= tamanhoDe(entrada);
      return { ...entrada, em: deck.uid };
    });
  }

  // Só da criação: os itens do resultado no lugar em que a grade da criação os mostra, os veículos da família, o que a loja
  // entregou na mesa da wiki (doc.jogo.compras) e os números. idDoUid: o id novo de cada uid.
  function fichaDaCriacao(doc, jogo) {
    const r = doc.resultado;
    const stats = Object.fromEntries(Object.entries(r.stats || {}).map(([chave, valor]) => [chave.toUpperCase(), Number(valor) || 0]));
    const hp = Number(r.derivados && r.derivados.hp) || 0;
    const humanidade = r.humanidade || {};
    const daEmp = (stats.EMP || 0) * 10;
    const mesa = {
      geracao: 14, nomeAtor: String(doc.nome || ''), stats, hp: { atual: hp, max: hp },
      humanidade: { atual: Number(humanidade.atual ?? humanidade.max ?? daEmp) || 0, max: Number(humanidade.max ?? daEmp) || 0 },
      sorte: { atual: stats.LUCK || 0, max: stats.LUCK || 0 }, sp: { cabeca: 0, corpo: 0 },
      dinheiro: Number(r.dinheiro && r.dinheiro.saldo) || 0, ip: characterGame.valores({ ...doc, mesa: undefined, jogo: undefined }).ip, reputacao: null,
      role: copia((r.roles && r.roles[0]) || r.role || null), roles: copia(Array.isArray(r.roles) && r.roles.length ? r.roles : r.role ? [r.role] : []),
      pericias: (r.pericias || []).filter(pericia => Number(pericia.nivel) > 0).map(pericia => ({ nome: pericia.nome, nivel: Number(pericia.nivel), stat: pericia.stat, ...(pericia.base ? { base: pericia.base, tipo: pericia.tipo } : {}) })),
      lesoes: [], moradia: R.moradiaParaAWiki(R.moradiaDaWiki(r.moradia || {})), itens: [], lugares: [], emCombate: false
    };
    const { novas, daEntrada } = montarLinhas(noDeckDaCriacao((r.itens || []).filter(entrada => entrada && entrada.id)), { instalado: () => true });
    // Os veículos da família do Nomad, com os upgrades de cada um dentro.
    const idDoUid = new Map();
    const veiculos = [];
    const avulsa = (entrada, tipo) => ({ id: novoId(), nome: String(entrada.nome || ''), tipo, qtd: 1, uso: '', uid: String(entrada.uid || '') });
    for (const veiculo of r.veiculos || []) {
      const linha = linhaDoCatalogo(C.catalogoDoVeiculo(veiculo), { uid: veiculo.uid }) || avulsa(veiculo, 'vehicle');
      if (linha.veiculo) linha.veiculo.familia = Boolean(veiculo.familia);
      idDoUid.set(veiculo.uid, linha.id);
      veiculos.push(linha);
      for (const upgrade of veiculo.upgrades || []) {
        const dele = linhaDoCatalogo(`core_upgrades:${slug((upgrade.foundry && upgrade.foundry.nome) || upgrade.nome)}`, { uid: upgrade.uid }) || avulsa(upgrade, 'itemUpgrade');
        dele.instaladoEm = linha.id;
        const base = catalogo[dele.catalogo];
        const sdp = Number(base && base.system.modificadores && base.system.modificadores.sdp) || 0;
        if (sdp && linha.veiculo) { linha.veiculo.sdp.max += sdp; linha.veiculo.sdp.value += sdp; }
        veiculos.push(dele);
      }
    }
    for (const [entrada, dela] of daEntrada) idDoUid.set(entrada.uid, dela[0].id);
    mesa.itens = [...novas, ...veiculos];
    // O lugar de cada item na grade da criação (o que o jogador já arrumou): o id dela é o uid, com #n nas cópias.
    const naCriacao = new Map(C.gradeDaCriacao(r, catalogo, doc.inventarioCriacao || {}).dados.items.map(item => [item._id, item]));
    for (const [entrada, dela] of daEntrada) {
      dela.forEach((linha, n) => {
        const igual = naCriacao.get(n ? `${entrada.uid}#${n}` : entrada.uid);
        const grade = igual && flagsDe(igual).grade;
        if (!grade) return;
        const lugar = grade.lugar.replace(/^(veiculo|mochila):(.*)$/, (_, tipo, uid) => `${tipo}:${idDoUid.get(uid) || ''}`);
        linha.grade = { ...grade, lugar };
        if (COM_USO.has(TIPO[linha.tipo])) linha.uso = USO_NA_WIKI[G.usoDoLugar(lugar, grade.uso)] || linha.uso;
      });
    }
    // As compras de antes (a mesa da wiki sem a ficha viva): o cyberware instalado na mesa continua instalado.
    const compras = (jogo && Array.isArray(jogo.compras) ? jogo.compras : []).filter(linha => linha && linha.uid && linha.id).map(linha => ({ ...linha, uso: linha.uso || 'carregando' }));
    const chegaram = montarLinhas(compras, { existentes: mesa.itens, instalado: entrada => Boolean(entrada.instalado) });
    for (const [entrada, dela] of chegaram.daEntrada) {
      idDoUid.set(entrada.uid, dela[0].id);
      if (entrada.cyber && entrada.instalado) for (const linha of dela) linha.cirurgia = { lugar: entrada.lugar || '', perda: Number(entrada.perda) || 0, quando: entrada.instaladoEm || '' };
    }
    mesa.itens.push(...chegaram.novas);
    return { mesa, idDoUid };
  }

  // O Foundry 12 manda a lista sem ids, sem regra e sem lugares: o id é novo, o catálogo é achado pelo uid ou pelo nome, e
  // o que está dentro de outro, pelo nome na lista dele. O que o catálogo não conhece continua na lista, sem lugar.
  function fichaDoFoundry12(doc) {
    const mesa = copia(doc.mesa);
    mesa.itens = linhasDe(mesa).filter(linha => linha && typeof linha === 'object');
    const conhecidos = [...((doc.resultado || {}).itens || []), ...(doc.pedidos || []).flatMap(pedido => pedido.itens || [])];
    const doTipo = (id, type) => Boolean(catalogo[id] && catalogo[id].type === type);
    for (const linha of mesa.itens) {
      if (!ID.test(String(linha.id ?? ''))) linha.id = novoId();
      const type = TIPO[linha.tipo];
      if (type && !doTipo(linha.catalogo, type)) {
        const daWiki = linha.uid && conhecidos.find(entrada => entrada.uid === linha.uid);
        const id = daWiki && doTipo(daWiki.id, type) ? daWiki.id : noCatalogo(type, linha.nome);
        if (id) linha.catalogo = id;
      }
      const base = doTipo(linha.catalogo, type) ? catalogo[linha.catalogo] : null;
      if (!base && type !== 'cyberware' && type !== 'veiculo') linha.semLugar = true;
      if (type === 'cyberware') {
        linha.instalado = linha.instalado !== false;
        if (base) Object.assign(linha, { base: linha.base ?? Boolean(base.system.fundacional), cyber: linha.cyber || linhaDoCatalogo(linha.catalogo).cyber });
      }
      if (!base) continue;
      const nova = linhaDoCatalogo(linha.catalogo);
      for (const campo of ['instaladoEm', 'compat', 'bancada']) if (!(campo in linha) && campo in nova) linha[campo] = nova[campo];
    }
    for (const pai of mesa.itens) {
      for (const nome of pai.dentro || []) {
        const filho = mesa.itens.find(linha => linha !== pai && linha.nome === nome && !linha.instaladoEm && linha.tipo !== 'ammo' && !linha.base && (pai.tipo === 'cyberware') === (linha.tipo === 'cyberware'));
        if (filho) filho.instaladoEm = pai.id;
      }
    }
    for (const arma of mesa.itens.filter(linha => linha.tipo === 'weapon' && linha.municao && !linha.carregada)) {
      const caixa = mesa.itens.find(linha => linha.tipo === 'ammo' && linha.nome === arma.municao);
      arma.carregada = caixa ? caixa.id : '';
    }
    mesa.geracao = 14;
    delete mesa.lugares;
    // Todos de uma vez, do maior para o menor, como a migração do sistema.
    const itens = todasNaRegra(mesa).filter(item => G.tamanhoDoItem(item));
    const grades = G.arrumar(itens.map(item => ({ ...item, uso: G.usoDoItem(item) })), lugaresDe(mesa, { previsto: true }), { body: bodyDe(mesa) });
    for (const linha of mesa.itens) if (grades[linha.id]) por(linha, grades[linha.id]);
    return mesa;
  }

  // A ficha passa a ser da wiki. Muda o doc no lugar e devolve a origem ('foundry14', 'foundry12' ou 'criacao'); null
  // quando não há o que fazer (já é da wiki, ou o personagem ainda não tem ficha).
  function adotar(doc, { agora = new Date().toISOString() } = {}) {
    if (viva(doc)) return null;
    const origem = origemDe(doc);
    if (!origem) return null;
    const jogo = characterGame.jogoValido(doc);
    let mesa, ids = new Map();
    if (origem === 'criacao') {
      ({ mesa, idDoUid: ids } = fichaDaCriacao(doc, jogo));
      mesa.base = { stats: { ...mesa.stats }, hpMax: mesa.hp.max };
      acertarNumeros(mesa);
      mesa.hp.atual = mesa.hp.max;
    } else {
      if (origem === 'foundry12') mesa = fichaDoFoundry12(doc);
      else {
        mesa = copia(doc.mesa);
        for (const linha of mesa.itens) {
          // Sem a regra e sem estar dentro de nada: é a arma do corpo, que não ocupa lugar.
          if (linha.tipo === 'weapon' && !linha.regra && !linha.instaladoEm) linha.semLugar = true;
          // O Foundry manda a arma e a armadura do esconderijo como "carried"; o lugar é que diz.
          if (['weapon', 'armor'].includes(linha.tipo) && linha.grade && linha.uso !== 'equipped') linha.uso = USO_NA_WIKI[usoDaGrade(linha)] || linha.uso;
        }
      }
      basearNumeros(mesa, doc.resultado);
    }
    Object.assign(mesa, { dona: 'wiki', adotada: { quando: agora, origem }, extrato: Array.isArray(mesa.extrato) ? mesa.extrato : [] });
    marcar(mesa, agora);
    doc.mesa = mesa;
    delete doc.jogo;
    acertar(mesa);
    // O que a mesa da wiki tinha mudado por cima (a regra de antes: o mais recente valia).
    if (jogo) {
      const trocarIds = mapa => Object.fromEntries(Object.entries(mapa || {}).map(([id, valor]) => [ids.has(id) ? `foundry:${ids.get(id)}` : id, { ...valor, ...(valor && ids.has(valor.municao) ? { municao: `foundry:${ids.get(valor.municao)}` } : {}) }]));
      const { compras: _compras, quando: _quando, ...mudancas } = jogo;
      characterGame.gravar(doc, { ...mudancas, armas: trocarIds(jogo.armas), itens: trocarIds(jogo.itens), programas: trocarIds(jogo.programas) }, agora);
      acertar(mesa);
    }
    return origem;
  }
  // A campanha voltou para o Foundry: a ficha fica como está, e o próximo envio do Foundry vale de novo.
  function soltar(doc) {
    if (!viva(doc)) return false;
    delete doc.mesa.dona;
    for (const campo of ['desfazer', 'costas', 'base']) delete doc.mesa[campo];
    return true;
  }

  // ---------------- A compra na hora ----------------
  // Entrega um pedido aprovado (ou o presente do mestre): os itens entram carregando, encaixados e com a arma carregada,
  // e o dinheiro sai com a linha no extrato. Nada muda quando dá erro. Devolve { avisos, novas: [ids] } ou { erro }.
  function entregar(doc, pedido, agora = new Date().toISOString()) {
    const mesa = doc.mesa;
    const itens = Array.isArray(pedido && pedido.itens) ? pedido.itens : [];
    if (!itens.length) return { erro: 'O pedido está vazio.' };
    const presente = Boolean(pedido.presente);
    const total = presente ? 0 : Math.max(0, Math.round(Number(pedido.total) || 0));
    const dinheiro = characterGame.valores(doc).dinheiro;
    if (dinheiro === null && !presente) return { erro: 'A ficha não diz quanto dinheiro o personagem tem.' };
    if (total > (dinheiro || 0)) return { erro: `Dinheiro insuficiente: tem ${dinheiro}eb, e o pedido custa ${total}eb.` };
    const faltam = itens.filter(linha => !catalogo[linha.id] || !TIPO_NA_WIKI[catalogo[linha.id].type]);
    if (faltam.length) return { erro: `Ainda não existe neste sistema: ${faltam.map(linha => linha.nome || linha.id).join(', ')}. Nada foi entregue nem cobrado.` };
    const { novas } = montarLinhas(itens.map(linha => ({ ...linha, uso: 'carregando' })), { existentes: linhasDe(mesa) });
    mesa.itens = [...linhasDe(mesa), ...novas];
    if (dinheiro !== null) {
      mesa.dinheiro = dinheiro - total;
      const motivo = `${presente ? 'Recompensa do mestre' : 'Compra na loja'}: ${itens.map(item => `${item.nome}${item.qtd > 1 ? ` ×${item.qtd}` : ''}`).join(', ')}`.slice(0, 200);
      mesa.extrato = [...(mesa.extrato || []), { quando: agora, campo: 'dinheiro', antes: dinheiro, depois: dinheiro - total, motivo }].slice(-30);
    }
    marcar(mesa, agora);
    acertar(mesa);
    const avisos = novas.some(linha => linha.tipo === 'cyberware') ? ['Cyberware: o mestre instala pela mesa (a instalação cobra a Humanidade).'] : [];
    const soltos = novas.filter(linha => linha.grade && linha.grade.lugar === 'organizar');
    if (soltos.length) avisos.push(`Sem espaço na grade, ficou em "Para organizar": ${[...new Set(soltos.map(linha => linha.nome))].join(', ')}.`);
    return { avisos, novas: novas.map(linha => linha.id) };
  }

  // ---------------- A grade na hora ----------------
  // Mover, dividir e juntar, com a conferência do sistema (conferirOperacao). pedido: o limpo do api-inventario.js.
  // reservados: os itens que estão numa troca. Devolve { op } (já aplicada) ou { erro }.
  function operar(doc, pedido, { autor = '', agora = new Date().toISOString(), seq = 1, reservados = new Set() } = {}) {
    const mesa = doc.mesa;
    const preso = [pedido.item, pedido.alvo].find(id => id && reservados.has(id));
    if (preso) return { erro: `${(acharLinha(mesa, preso) || {}).nome || 'Este item'} está numa troca na wiki: ele fica como está até a troca acabar.` };
    const motivo = G.conferirOperacao(todasNaRegra(mesa), lugaresDe(mesa), pedido, { body: bodyDe(mesa), emCombate: mesa.emCombate === true });
    if (motivo) return { erro: motivo.replace('na ficha da mesa', 'na ficha') };
    const antes = copia(mesa.itens);
    const op = { id: novoId(), seq, autor: String(autor).slice(0, 80), quando: agora, ...pedido, estado: 'aplicada', decidido: agora };
    const linha = acharLinha(mesa, pedido.item);
    const levarPara = (alvo, para) => {
      const uso = USO[alvo.uso] || (alvo.grade && usoDaGrade(alvo)) || 'carregando';
      por(alvo, { ...para, uso });
      if (COM_USO.has(TIPO[alvo.tipo])) alvo.uso = USO_NA_WIKI[G.usoDoLugar(para.lugar, uso)];
    };
    if (pedido.tipo === 'mover') levarPara(linha, pedido.para);
    else if (pedido.tipo === 'dividir') {
      linha.qtd = G.quantidadeDaPilha(linha.qtd) - pedido.qtd;
      const nova = { ...copia(linha), id: novoId(), qtd: pedido.qtd };
      levarPara(nova, pedido.para);
      mesa.itens.push(nova);
      op.nova = nova.id;
    } else {
      const alvo = acharLinha(mesa, pedido.alvo);
      const juntou = G.juntarPilhas(G.quantidadeDaPilha(linha.qtd), G.quantidadeDaPilha(alvo.qtd), G.limiteDaPilha(naRegra(alvo)));
      alvo.qtd = juntou.destino;
      linha.qtd = juntou.origem;
      if (!linha.qtd) {
        mesa.itens = mesa.itens.filter(outra => outra !== linha);
        // A arma carregada com a caixa que se juntou passa a usar a outra.
        for (const arma of mesa.itens) if (arma.tipo === 'weapon' && String(arma.carregada || '') === linha.id) arma.carregada = alvo.id;
      }
    }
    marcar(mesa, agora);
    acertar(mesa);
    // O desfazer guarda só o que mudou: as linhas de antes, e como elas ficaram (para conferir que ninguém mexeu depois).
    const deAgora = new Map(mesa.itens.map(item => [item.id, JSON.stringify(item)]));
    const mudou = antes.map((item, indice) => ({ item, indice })).filter(({ item }) => JSON.stringify(item) !== deAgora.get(item.id));
    const deAntes = new Set(antes.map(item => item.id));
    mesa.desfazer = {
      op: op.id, autor: op.autor, quando: agora, antes: mudou,
      depois: Object.fromEntries(mudou.map(({ item }) => [item.id, deAgora.get(item.id) || 'null'])),
      criados: Object.fromEntries([...deAgora].filter(([id]) => !deAntes.has(id)))
    };
    return { op };
  }
  // O Desfazer do último movimento: volta as linhas de antes, se ninguém mexeu nelas e o lugar continua livre.
  function desfazer(doc, opId, { agora = new Date().toISOString() } = {}) {
    const guardado = doc.mesa.desfazer;
    if (!guardado || guardado.op !== opId) return { erro: 'Só o último movimento pode ser desfeito.' };
    if (doc.mesa.emCombate === true) return { erro: 'Em combate, o movimento não se desfaz: mova à mão.' };
    const mexeram = [...Object.entries(guardado.depois), ...Object.entries(guardado.criados)].some(([id, texto]) => JSON.stringify(acharLinha(doc.mesa, id)) !== texto);
    if (mexeram) return { erro: 'O item já mudou depois desse movimento: mova à mão.' };
    const mesa = copia(doc.mesa);
    delete mesa.desfazer;
    mesa.itens = mesa.itens.filter(linha => !(linha.id in guardado.criados) && !(linha.id in guardado.depois));
    for (const { item, indice } of guardado.antes) mesa.itens.splice(indice, 0, copia(item));
    acertar(mesa);
    const volta = guardado.antes.every(({ item }) => {
      const era = item.grade || {};
      const ficou = (acharLinha(mesa, item.id) || {}).grade || {};
      return ficou.lugar === era.lugar && ficou.x === era.x && ficou.y === era.y;
    });
    if (!volta) return { erro: 'O lugar de antes já está ocupado: mova à mão.' };
    marcar(mesa, agora);
    doc.mesa = mesa;
    return { op: { id: opId, estado: 'cancelada', decidido: agora } };
  }

  // ---------------- Os pacotes: o item que muda de mãos ----------------
  // Um pacote é um item com tudo o que vai com ele (o acessório na arma, o programa no deck, o que está na mochila):
  // { versao: 1, nome, tipo, catalogo, qtd, tamanho: { l, a, pilha }, linhas: [a raiz, ...o que está dentro] }. Serve para
  // o chão da cena, o contêiner e a troca: quem guarda o pacote guarda o item, que não existe em outro lugar.
  function empacotar(linhas) {
    const [raiz, ...dentro] = copia(linhas);
    const tamanho = G.tamanhoDoItem(naRegra(raiz)) || { l: 1, a: 1, pilha: 1 };
    delete raiz.grade;
    for (const linha of dentro) if (linha.grade) linha.grade = { ...linha.grade, lugar: G.lugarDentro(raiz.id) };
    return { versao: 1, nome: raiz.nome, tipo: raiz.tipo, catalogo: raiz.catalogo || '', qtd: G.quantidadeDaPilha(raiz.qtd), tamanho, linhas: [raiz, ...dentro] };
  }
  // As balas do pente voltam para a caixa de onde saíram (a regra da troca). Sem a caixa, ou com ela indo junto, ficam.
  function descarregar(mesa, arma, vaoJunto) {
    if (arma.tipo !== 'weapon' || !arma.pente || !arma.carregada || vaoJunto.has(String(arma.carregada))) return;
    const caixa = acharLinha(mesa, arma.carregada);
    if (!caixa) return;
    caixa.qtd = G.quantidadeDaPilha(caixa.qtd) + (Number(arma.pente.atual) || 0);
    arma.pente.atual = 0;
    arma.carregada = '';
    arma.municao = '';
  }
  const arvoreDe = (mesa, linha) => { const itens = todasNaRegra(mesa); return T.arvoreDoItem(itens.find(item => item.id === linha.id), itens).map(parte => acharLinha(mesa, parte.id)); };
  // Tira um item da ficha. qtd: só uma parte da pilha (sem ela, tudo). comBalas: a arma sai com as balas do pente (o padrão
  // é a regra da troca: elas voltam para a caixa de quem deu). Devolve { pacote } ou { erro }.
  function tirar(doc, id, { qtd, comBalas = false } = {}) {
    const mesa = doc.mesa;
    const linha = acharLinha(mesa, id);
    if (!linha) return { erro: 'Esse item não está mais na ficha.' };
    const itens = todasNaRegra(mesa);
    const item = itens.find(outro => outro.id === linha.id);
    const motivo = T.motivoDoItem(item, itens);
    if (motivo) return { erro: motivo };
    const empilha = G.EMPILHAVEIS.includes(item.type);
    const pilha = G.quantidadeDaPilha(linha.qtd);
    const quantas = qtd === undefined || qtd === null ? pilha : Number(qtd);
    if (empilha && quantas !== pilha && !(Number.isSafeInteger(quantas) && quantas >= 1 && quantas < pilha)) return { erro: pilha > 1 ? `${linha.nome}: escolha uma quantidade entre 1 e ${pilha}.` : `${linha.nome}: só tem ${pilha}.` };
    if (empilha && quantas < pilha) {
      linha.qtd = pilha - quantas;
      acertar(mesa);
      return { pacote: empacotar([{ ...copia(linha), id: novoId(), qtd: quantas }]) };
    }
    const arvore = arvoreDe(mesa, linha);
    const ids = new Set(arvore.map(parte => parte.id));
    if (!comBalas) for (const parte of arvore) descarregar(mesa, parte, ids);
    const pacote = empacotar(arvore);
    mesa.itens = linhasDe(mesa).filter(outra => !ids.has(outra.id));
    for (const arma of mesa.itens) if (arma.tipo === 'weapon' && ids.has(String(arma.carregada || ''))) arma.carregada = '';
    if (mesa.desfazer && [...ids].some(outro => outro in mesa.desfazer.depois || outro in mesa.desfazer.criados)) delete mesa.desfazer;
    acertar(mesa);
    return { pacote };
  }
  // Põe um pacote na ficha, com ids novos. para: { lugar, x, y, girado } (recusa quando não cabe ali); sem ele, o primeiro
  // lugar livre, e sem espaço, "Para organizar" (ou a recusa, com soSeCouber). Devolve { id, nome, lugar } ou { erro }.
  function porPacote(doc, pacote, { para = null, soSeCouber = false } = {}) {
    if (!pacote || !Array.isArray(pacote.linhas) || !pacote.linhas.length) return { erro: 'Esse pacote está vazio.' };
    const mesa = copia(doc.mesa);
    const costasAntes = nasCostas(mesa);
    const linhas = copia(pacote.linhas);
    const novos = new Map(linhas.map(linha => [String(linha.id), novoId()]));
    const [raiz, ...dentro] = linhas;
    for (const linha of linhas) {
      linha.id = novos.get(String(linha.id));
      if ('instaladoEm' in linha) linha.instaladoEm = linha === raiz ? '' : novos.get(String(linha.instaladoEm)) || '';
      if (linha.carregada) linha.carregada = novos.get(String(linha.carregada)) || '';
      if (Array.isArray(linha.dentroIds)) linha.dentroIds = linha.dentroIds.map(id => novos.get(String(id)) || id);
      for (const peca of (linha.bancada && linha.bancada.pecas) || []) peca.id = novos.get(String(peca.id)) || peca.id;
    }
    delete raiz.grade;
    const guardados = dentro.filter(linha => linha.grade);
    for (const linha of guardados) {
      linha.grade = { ...linha.grade, lugar: G.lugarDentro(raiz.id) };
      if (COM_USO.has(TIPO[linha.tipo])) linha.uso = 'owned';
    }
    const comUso = COM_USO.has(TIPO[raiz.tipo]);
    if (comUso) raiz.uso = 'carried';
    if (para && para.lugar) {
      const destino = { lugar: String(para.lugar), x: Number(para.x) || 0, y: Number(para.y) || 0, girado: Boolean(para.girado) };
      const estado = [...todasNaRegra(mesa), ...guardados.map(naRegra)].filter(item => item.grade && G.tamanhoDoItem(item)).map(item => ({ item, grade: item.grade }));
      const motivo = G.conferirLugar(lugaresDe(mesa), estado, naRegra(raiz), destino, { body: bodyDe(mesa) });
      if (motivo) return { erro: motivo };
      por(raiz, { ...destino, uso: 'carregando' });
      if (comUso) raiz.uso = USO_NA_WIKI[usoDaGrade(raiz)];
    } else if (guardados.length) {
      // A mochila com coisas não se dobra: vai para as costas livres ou para "Para organizar" (o C161).
      por(raiz, { lugar: costasAntes ? 'organizar' : 'corpo:mochila', uso: 'carregando' });
      raiz.uso = costasAntes ? 'carried' : 'equipped';
    }
    mesa.itens = [...linhasDe(mesa), ...linhas];
    acertar(mesa);
    const lugar = (raiz.grade && raiz.grade.lugar) || '';
    if (soSeCouber && lugar === 'organizar' && !para) return { erro: `Sem espaço para ${raiz.nome}: arrume o inventário antes.` };
    doc.mesa = mesa;
    return { id: raiz.id, nome: raiz.nome, lugar };
  }
  // Um pacote novo a partir do catálogo (o saque que o mestre põe na cena). O que não empilha é um por pacote.
  function pacoteDoCatalogo(id, { qtd = 1 } = {}) {
    const quantas = Number(qtd);
    const linha = linhaDoCatalogo(String(id), { qtd: quantas });
    if (!linha) return { erro: 'Esse item não existe no catálogo do sistema.' };
    const teto = G.limiteDaPilha(naRegra(linha));
    if (!Number.isSafeInteger(quantas) || quantas < 1 || quantas > teto) return { erro: teto > 1 ? `${linha.nome}: de 1 a ${teto} por pilha.` : `${linha.nome} não empilha: crie um de cada vez.` };
    return { pacote: empacotar([linha]) };
  }

  // ---------------- A troca na hora ----------------
  const atorDe = (doc, id) => ({ id, nome: doc.nome || 'O personagem', dinheiro: Math.max(0, Math.trunc(Number(doc.mesa.dinheiro) || 0)), itens: todasNaRegra(doc.mesa) });
  // Os bens das duas fichas somados (cada item pelo tipo e nome, e as balas no pente como munição), para conferir que nada
  // sumiu nem dobrou.
  function bensDe(docs) {
    const soma = {};
    const mais = (chave, qtd) => { if (qtd) soma[chave] = (soma[chave] || 0) + qtd; };
    for (const { mesa } of docs) {
      mais('eb', Number(mesa.dinheiro) || 0);
      for (const linha of linhasDe(mesa)) {
        mais(`${linha.tipo}:${linha.nome}`, G.EMPILHAVEIS.includes(TIPO[linha.tipo]) ? G.quantidadeDaPilha(linha.qtd) : 1);
        if (linha.tipo === 'weapon' && linha.municao && linha.pente) mais(`ammo:${linha.municao}`, Number(linha.pente.atual) || 0);
      }
    }
    return JSON.stringify(Object.entries(soma).sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  // Passa itens e dinheiro entre duas fichas, tudo ou nada. ofertas: { a: { itens: [{ id, quantidade, assinatura? }], eb },
  // b: {...} }; a dá para b, e b dá para a. Não muda os documentos dados: devolve { a, b, pacotes } (os novos) ou
  // { erro, motivos }.
  function trocar(docA, docB, ofertas, { agora = new Date().toISOString(), motivo = 'Troca na wiki', comBalas = false } = {}) {
    const docs = { a: copia(docA), b: copia(docB) };
    const limpa = oferta => ({ itens: ((oferta && oferta.itens) || []).map(item => ({ ...item, id: semPrefixo(item.id) })), eb: Number(oferta && oferta.eb) || 0 });
    const oferta = { a: limpa(ofertas.a), b: limpa(ofertas.b) };
    const antes = bensDe([docs.a, docs.b]);
    for (const lado of ['a', 'b']) {
      const motivos = T.conferirOferta(atorDe(docs[lado], lado), oferta[lado], { emCombate: docs[lado].mesa.emCombate === true });
      if (motivos.length) return { erro: motivos[0], motivos };
    }
    // As armas soltam as balas antes de qualquer item sair: a caixa pode estar na mesma troca.
    if (!comBalas) {
      for (const lado of ['a', 'b']) {
        for (const { id } of oferta[lado].itens) {
          const arvore = arvoreDe(docs[lado].mesa, acharLinha(docs[lado].mesa, id));
          for (const parte of arvore) descarregar(docs[lado].mesa, parte, new Set(arvore.map(outra => outra.id)));
        }
      }
    }
    const pacotes = { a: [], b: [] };
    for (const lado of ['a', 'b']) {
      for (const { id, quantidade } of oferta[lado].itens) {
        const saiu = tirar(docs[lado], id, { qtd: quantidade, comBalas: true });
        if (saiu.erro) return saiu;
        pacotes[lado].push(saiu.pacote);
      }
    }
    const chegaram = { a: [], b: [] };
    for (const [de, para] of [['a', 'b'], ['b', 'a']]) {
      for (const pacote of pacotes[de]) {
        const entrou = porPacote(docs[para], pacote);
        if (entrou.erro) return entrou;
        chegaram[para].push(entrou);
      }
    }
    const saldo = oferta.b.eb - oferta.a.eb;
    for (const [lado, outro, delta] of [['a', 'b', saldo], ['b', 'a', -saldo]]) {
      const mesa = docs[lado].mesa;
      if (delta) {
        const tinha = Number(mesa.dinheiro) || 0;
        if (tinha + delta < 0) return { erro: `${docs[lado].nome || 'O personagem'} não tem dinheiro bastante.` };
        mesa.dinheiro = tinha + delta;
        mesa.extrato = [...(mesa.extrato || []), { quando: agora, campo: 'dinheiro', antes: tinha, depois: tinha + delta, motivo: `${motivo} com ${docs[outro].nome || 'outro personagem'}`.slice(0, 200) }].slice(-30);
      }
      delete mesa.desfazer;
      marcar(mesa, agora);
    }
    if (bensDe([docs.a, docs.b]) !== antes) return { erro: 'A conta da troca não fechou, e nada mudou de mãos. Tentem de novo.' };
    return { ...docs, chegaram };
  }

  return { viva, origemDe, adotar, soltar, acertar, nasCostas, entregar, operar, desfazer, tirar, porPacote, pacoteDoCatalogo, trocar, lugaresDe, bodyDe, naRegra, acharLinha, linhaDoCatalogo, bensDe };
}

// Os módulos do sistema e o catálogo (770 KB), carregados uma vez, no primeiro personagem de uma campanha na wiki.
let carregada = null;
function carregar() {
  const raiz = path.join(__dirname, 'foundry-sistema');
  const modulo = nome => import(pathToFileURL(path.join(raiz, 'scripts', ...nome.split('/'))).href);
  return carregada || (carregada = Promise.all([
    modulo('compartilhado/regras-grade.mjs'), modulo('regras-grade-ator.mjs'), modulo('grade-da-criacao.mjs'), modulo('compartilhado/regras-troca.mjs'), modulo('regras.mjs'), modulo('regras-modificacoes.mjs'), modulo('gerado.mjs'),
    fs.promises.readFile(path.join(raiz, 'dados', 'catalogo.json'), 'utf8')
  ]).then(([grade, ator, criacao, troca, regras, mods, gerado, texto]) => criarFichaViva({ grade, ator, criacao, troca, regras, mods, pericias: gerado.PERICIAS, catalogo: JSON.parse(texto).itens }), erro => { carregada = null; throw erro; }));
}

module.exports = { criarFichaViva, carregar, viva };

// O combate na mesa da wiki: ataque com a arma da ficha, defesa às cegas, dano na ficha com a armadura, lesões
// críticas, Death Save e desfazer. As regras ficam em mesa-regras.js (as mesmas do Fluxo de Combate do Foundry); aqui
// fica o caminho: quem pode, o que rola, quem é perguntado e o que vai para a ficha.
//
// Como no Fluxo de Combate:
//   · quem ataca rola na hora (o servidor rola); o total fica com o mestre e com quem atacou até a defesa;
//   · o alvo decide sem ver o total: a pergunta vai só para quem controla o token (o jogador dono, ou o mestre para os
//     NPCs), com a DV e a esquiva média. Sem resposta em 60 segundos, aguenta;
//   · com tudo decidido, o servidor rola o dano e aplica na ficha. O mestre pode desfazer.
//
// As armas de 2077 (o perfil em arma.kit, de mesa-2077.js) entram no mesmo caminho, como o módulo do Foundry
// (foundry-2077/scripts/armas2077.mjs) e o Fluxo de Combate fazem: as travas antes do tiro, os ajustes do ataque, as
// balas, o dano, a segunda chance da munição Smart melhorada, os dois alvos da Kappa e o estado da arma depois do tiro
// (a carga Tech, o ferrolho).
//
// As munições especiais (a perfurante, a borracha, a expansiva, a incendiária, a Inteligente e as que não causam dano:
// biotoxina, venenosa, sonífera, flashbang, gás, EMP e fumaça) também: o tipo vem da munição carregada (arma.tipoMunicao,
// de mesa-2077.js) e a regra, de mesa-regras.js (MUNICOES). Os efeitos que duram ficam no token (token.efeitos, com a
// rodada em que acabam; token.fogo) e passam com as rodadas do combate (aoPassarAVez).
//
// Os perigos do ambiente (o mestre, pela operação perigo) também: o fogo, a eletrocução, o sem ar e a radiação ficam no
// token (token.fogo, token.eletrocucao, token.semAr, token.radiacao) até o botão do cartão; a queda, o veneno e a droga
// resolvem na hora. E o Correr (a operação correr), a luneta de precisão, o TeleOptics e o coice da Pozhar no ataque.
//
// A onda 3: a cobertura (token.cobertura, com o HP do trecho; a operação cobertura) segura o tiro até quebrar; a correção
// rápida e o tratamento das lesões (a operação lesao.tratar; a lesão corrigida fica em token.corrigidas até o "Voltou");
// e as Ações do turno (combat.acoes), que o cartão mostra (a mesa conta, não trava).
//
// A luta (M9b; mesa-luta.js) também passa por aqui: o −2 do agarrão em tudo, o arremesso, a arma das Artes Marciais e os
// golpes, o escudo humano (o tiro vai no agarrado, que não esquiva), quem está inconsciente, a arma no chão e o
// registro do turno (quem acertou o quê, para os requisitos dos movimentos).
'use strict';
const R = require('./mesa-regras');
const E = require('./mesa-efeitos');
const AR = require('./mesa-arte');
const AN = require('./mesa-andares');
const V = require('./mesa-visao');
const N = require('./mesa-net');

const PRAZO = 60_000;

module.exports = function createCombat(ctx) {
  const { die, pool, regras, ptOf, critTables, readCharacter, sheetOf, writeSheet, tokenFor, sceneById, tokenArg, canControl, isGm,
    addEntry, connections, sendEvent, broadcast, save, tableOf, fail, int } = ctx;
  const prazo = ctx.prazo || PRAZO;
  const timers = new Map();

  // ---------------- Números de quem rola ----------------
  const mesmaPericia = (a, b) => String(a || '').replace(/s$/i, '').toLowerCase() === String(b || '').replace(/s$/i, '').toLowerCase();
  // A base de uma rolagem: STAT + perícia (personagem) ou a base da ficha do livro (NPC). Sem a perícia, só o STAT.
  // pericias: as da ficha, com o nível (o NPC só tem a base: vale como nível), para achar as formas de Artes Marciais.
  function numerosDe(campaignId, token) {
    if (token.tipo === 'pj') {
      const doc = readCharacter(campaignId, token.personagem);
      const sheet = doc ? sheetOf(doc) : { stats: {}, pericias: [] };
      // A penalidade de 1 hora do Black ICE (o Liche, o Scorpion: token.penalidadesNet), no mínimo 1.
      const stats = N.comPenalidades(sheet.stats, token.penalidadesNet);
      return {
        stats, pericias: sheet.pericias.map(item => ({ nome: item.nome, pt: item.pt, nivel: item.nivel })),
        base(pericia, stat) {
          const achada = sheet.pericias.find(item => mesmaPericia(item.nome, pericia));
          return { valor: (stats[stat] || 0) + (achada ? achada.nivel : 0), rotulo: `${stat} + ${achada ? achada.pt : ptOf(pericia)}` };
        }
      };
    }
    const stats = N.comPenalidades(token.stats || {}, token.penalidadesNet);
    // A base do NPC já soma o STAT: a penalidade entra pela diferença.
    const menos = stat => (stats[stat] || 0) - ((token.stats || {})[stat] || 0);
    return {
      stats, pericias: (token.pericias || []).map(item => ({ nome: item.nome, pt: item.pt, nivel: item.base })),
      base(pericia, stat) {
        const achada = (token.pericias || []).find(item => mesmaPericia(item.nome, pericia));
        if (achada) return { valor: achada.base + menos(stat), rotulo: `${achada.pt} (base)` };
        const valor = token.tipo === 'npc' ? stats[stat] || 0 : Number(token.ref) || 0;
        return { valor, rotulo: token.tipo === 'npc' ? stat : 'Base' };
      }
    };
  }
  const ferimento = token => {
    if (!token.hp || !token.hp.max) return null;
    if (token.hp.atual < 1) return { rotulo: 'Mortalmente Ferido', valor: -4 };
    if (token.hp.atual < Math.ceil(token.hp.max / 2)) return { rotulo: 'Gravemente Ferido', valor: -2 };
    return null;
  };
  // As penalidades em todas as ações: o ferimento e o agarrão (quem agarra e quem é agarrado, −2).
  const penalidadesDe = token => [ferimento(token), token.agarrao ? { rotulo: token.agarrao.papel === 'agarrando' ? 'Agarrando' : 'Agarrado', valor: R.AGARRAO.penalidade } : null].filter(Boolean);
  // As formas de Artes Marciais da ficha ([{ forma, pericia, nivel }]) e a arma de cada uma (a mesa monta, como a Briga):
  // DEX + a forma, o dano pelo BODY (sem o mínimo do cyberbraço), metade do SP e os golpes da forma.
  const formasDe = numeros => (numeros.pericias || []).filter(item => R.ehArtesMarciais(item.nome) && Number(item.nivel) >= 1)
    .map(item => ({ forma: R.formaDaPericia(item.nome), pericia: item.nome, nivel: Number(item.nivel) }));
  function armasDeArtesMarciais(numeros) {
    const body = Number(numeros.stats.BODY) || 0;
    const vistas = new Map();
    for (const f of formasDe(numeros)) if (!vistas.has(f.forma) || f.nivel > vistas.get(f.forma).nivel) vistas.set(f.forma, f);
    return [...vistas.values()].map(f => ({
      id: `artes:${f.forma || 'geral'}`, nome: f.forma ? `Artes Marciais (${R.FORMAS[f.forma]})` : 'Artes Marciais', classe: 'artesMarciais', pericia: f.pericia, forma: f.forma,
      dano: R.danoDeBriga(body), cdt: 2, distancia: false, pente: null,
      golpes: Object.entries(R.MOVIMENTOS).filter(([, m]) => m.golpe && m.forma === f.forma).map(([id]) => id)
    }));
  }
  // Teste do RED: 10 natural soma mais 1d10; 1 natural tira 1d10 (uma vez só).
  function rolar(partes) {
    const dado = die(10);
    const extra = dado === 10 ? die(10) : dado === 1 ? -die(10) : 0;
    return { partes, dado, extra, critico: dado === 10 ? 'sucesso' : dado === 1 ? 'falha' : null, total: partes.reduce((soma, parte) => soma + parte.valor, 0) + dado + extra };
  }
  // Sorte gasta numa rolagem: só personagem, até o que tem. Sai da ficha.
  function gastarSorte(token, pedida, mudancas) {
    const quanto = int(pedida, 0, 20, 0);
    if (!quanto) return null;
    if (token.tipo !== 'pj' || !token.sorte) throw fail(400, 'Só personagem gasta Sorte.');
    if (quanto > token.sorte.atual) throw fail(400, `Sorte insuficiente (tem ${token.sorte.atual}).`);
    token.sorte = { ...token.sorte, atual: token.sorte.atual - quanto };
    mudancas.sorte = token.sorte.atual;
    return { rotulo: 'Sorte', valor: quanto };
  }
  const distancia = (scene, a, b) => {
    const g = scene.grade;
    if (g.tipo === 'nenhuma') return Math.round(Math.hypot(b.x - a.x, b.y - a.y) / g.tamanho * g.metros * 10) / 10;
    return Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / g.tamanho) * g.metros;
  };
  // Lesões: as da tabela da wiki; a que o alvo já tem não repete.
  const penalidadeDeLesoes = lesoes => lesoes.filter(nome => [...critTables().corpo, ...critTables().cabeca].some(linha => linha[1] === nome && /Death Save base \+1/i.test(linha[2]))).length;
  function rolarLesao(token, tabela) {
    const linhas = tabela === 'cabeca' ? critTables().cabeca : critTables().corpo;
    let dados = pool(2, 6);
    let linha = linhas.find(item => item[0] === dados[0] + dados[1]);
    for (let tentativa = 0; tentativa < 12 && linha && (token.lesoes || []).includes(linha[1]); tentativa += 1) {
      dados = pool(2, 6);
      linha = linhas.find(item => item[0] === dados[0] + dados[1]);
    }
    return linha ? { nome: linha[1], efeito: linha[2], dados } : { nome: 'Lesão crítica', efeito: 'Veja a tabela.', dados };
  }
  const armaDe = (token, id, numeros) => {
    if (id === 'briga') {
      const body = Number(numeros.stats.BODY) || 0;
      return { id: 'briga', nome: 'Desarmado (briga)', classe: 'briga', pericia: 'Brawling', dano: R.danoDeBriga(body), cdt: 2, distancia: false, pente: null };
    }
    if (id.startsWith('artes:')) return armasDeArtesMarciais(numeros).find(arma => arma.id === id) || null;
    return (token.armas || []).find(arma => arma.id === id) || null;
  };
  // O retrato de antes (o desfazer volta para ele): os números da ficha e os estados da luta (caído, inconsciente, o
  // agarrão), que ficam só no token.
  const copia = valor => (valor && typeof valor === 'object' ? JSON.parse(JSON.stringify(valor)) : valor ?? null);
  const retrato = token => ({ hp: token.hp ? { ...token.hp } : null, sp: copia(token.sp), lesoes: [...(token.lesoes || [])], deathSave: token.deathSave || 0, morto: Boolean(token.morto), suprimido: token.suprimido || null,
    caido: Boolean(token.caido), inconsciente: Boolean(token.inconsciente), agarrao: copia(token.agarrao), fogo: copia(token.fogo), efeitos: copia(token.efeitos),
    eletrocucao: copia(token.eletrocucao), semAr: copia(token.semAr), radiacao: copia(token.radiacao), cobertura: copia(token.cobertura), corrigidas: copia(token.corrigidas) });
  const mudancasDoRetrato = token => ({ hp: token.hp ? token.hp.atual : 0, sp: token.sp ? { cabeca: token.sp.cabeca.atual, corpo: token.sp.corpo.atual } : undefined, lesoes: token.lesoes || [], deathSave: token.deathSave || 0, morto: Boolean(token.morto) });
  // Volta um token ao retrato (o desfazer do ataque e da luta).
  function voltarAoRetrato(token, antes) {
    Object.assign(token, { hp: antes.hp, sp: antes.sp, lesoes: antes.lesoes, deathSave: antes.deathSave, morto: antes.morto, suprimido: antes.suprimido });
    for (const campo of ['caido', 'inconsciente']) { if (antes[campo]) token[campo] = true; else delete token[campo]; }
    if (antes.agarrao) token.agarrao = copia(antes.agarrao); else delete token.agarrao;
    // O fogo e os efeitos das munições (o retrato de antes deles não tem a chave: fica como está).
    for (const campo of ['fogo', 'efeitos', 'eletrocucao', 'semAr', 'radiacao', 'cobertura', 'corrigidas']) {
      if (!(campo in antes)) continue;
      if (antes[campo]) token[campo] = copia(antes[campo]); else delete token[campo];
    }
  }

  // ---------------- Os efeitos das munições ----------------
  // A munição especial da arma (mesa-regras.js MUNICOES), ou null (a básica).
  const municaoDaArma = arma => R.municaoDoTipo(arma && arma.tipoMunicao);
  // Acorda quem dorme pela sonífera ou pelo System Reset do Neuroport (o dano ou a Ação de outra pessoa): sai o efeito e o
  // inconsciente; continua caído.
  const DORMINDO = ['sono', 'reset'];
  function acordar(token) {
    const efeitos = token.efeitos || [];
    if (!efeitos.some(efeito => DORMINDO.includes(efeito.id))) return false;
    token.efeitos = efeitos.filter(efeito => !DORMINDO.includes(efeito.id));
    if (!token.efeitos.length) delete token.efeitos;
    delete token.inconsciente;
    return true;
  }
  // Tira um efeito que dura: as lesões que ele pôs (as que o token já tinha ficam) e, do sono, o inconsciente.
  function encerrarEfeito(token, id) {
    const efeito = (token.efeitos || []).find(item => item.id === id);
    if (!efeito) return false;
    if (DORMINDO.includes(id)) return acordar(token);
    token.efeitos = token.efeitos.filter(item => item !== efeito);
    if (!token.efeitos.length) delete token.efeitos;
    const tirar = new Set(efeito.lesoes || []);
    if (tirar.size) {
      const lesoes = [...(token.lesoes || [])];
      for (const nome of tirar) { const i = lesoes.indexOf(nome); if (i >= 0) lesoes.splice(i, 1); }
      token.lesoes = lesoes;
    }
    return true;
  }
  // Põe um efeito que dura (o mesmo de novo renova o prazo e junta as lesões que ele pôs). As lesões entram sem o +5 e só
  // as que o token ainda não tem (as de antes ficam quando o efeito acaba).
  function porEfeito(token, municao, rodada) {
    const novas = (municao.lesoes || []).filter(nome => !(token.lesoes || []).includes(nome));
    const velho = (token.efeitos || []).find(item => item.id === municao.efeito);
    const efeito = { id: municao.efeito, ate: R.fimDoEfeito(rodada), ...((velho && velho.lesoes) || novas.length ? { lesoes: [...((velho && velho.lesoes) || []), ...novas] } : {}) };
    token.efeitos = [...(token.efeitos || []).filter(item => item !== velho), efeito];
    if (novas.length) token.lesoes = [...(token.lesoes || []), ...novas];
    if (municao.efeito === 'sono') { token.inconsciente = true; token.caido = true; }
    return { id: efeito.id, ate: efeito.ate, ...(novas.length ? { lesoes: novas } : {}) };
  }
  // A munição que não causa dano, num alvo atingido: o teste de resistência (rolado na hora, com as penalidades dele) e,
  // falhando, o efeito. rodada: a do combate da cena (null fora dele).
  function efeitoSemDano(campaignId, token, municao, rodada) {
    const resultado = { municao: municao.nome };
    if (municao.soOlhosDeCarne && token.cromo && token.cromo.cyberolhos >= 2) return { ...resultado, imune: 'Os dois olhos são cyberolhos.' };
    const numeros = numerosDe(campaignId, token);
    const base = numeros.base(municao.resistir.pericia, municao.resistir.stat);
    const teste = rolar([{ rotulo: base.rotulo, valor: base.valor }, ...penalidadesDe(token)]);
    const passou = R.resistiu(teste.total, municao.resistir.dv);
    resultado.teste = { ...teste, dv: municao.resistir.dv, passou };
    if (passou) return resultado;
    if (municao.direto) {
      const spec = R.lerDados(municao.direto);
      const dados = pool(spec.quantos, spec.faces);
      const total = dados.reduce((soma, valor) => soma + valor, 0);
      const antes = token.hp ? token.hp.atual : null;
      if (token.hp) token.hp = { ...token.hp, atual: token.hp.atual - total };
      resultado.direto = { dados, total, hp: { antes, depois: token.hp ? token.hp.atual : null } };
      if (total > 0 && acordar(token)) resultado.acordou = true;
    }
    if (municao.efeito) resultado.efeito = porEfeito(token, municao, rodada);
    return resultado;
  }

  // ---------------- Os perigos do ambiente ----------------
  // O perigo não é ataque: o dano não causa lesão crítica (a armadura absorve e perde 1 SP, como sempre).
  const DO_AMBIENTE = { semLesao: true };
  const RESISTIR_DROGAS = { pericia: 'Resist Torture/Drugs', stat: 'WILL' };
  function danoDoAmbiente(token, quantos) {
    const dados = pool(quantos, 6);
    return aplicarDano(token, { dados, total: dados.reduce((soma, valor) => soma + valor, 0), local: 'corpo', municao: DO_AMBIENTE });
  }
  // O HP direto (o fogo, o sem ar, a radiação): devolve o texto "(antes → depois)" e acorda quem dorme.
  function direto(token, quanto) {
    if (!token.hp) return { antes: null, depois: null, acordou: false };
    const antes = token.hp.atual;
    token.hp = { ...token.hp, atual: antes - quanto };
    return { antes, depois: token.hp.atual, acordou: quanto > 0 && acordar(token) };
  }
  // Aplica um perigo num token. Devolve { dano, perigo: { titulo, texto, teste, hp } } para o cartão.
  function aplicarPerigo(campaignId, token, tipo, intensidade, { metros = 0, rodada = null } = {}) {
    const P = R.PERIGOS[tipo];
    const perigo = { tipo, titulo: P.nome, ...(intensidade ? { intensidade } : {}) };
    let dano = null;
    if (tipo === 'fogo') {
      token.fogo = { dano: R.fogoMaior(token.fogo, P.intensidades[intensidade]) };
      perigo.texto = `Pegou fogo: ${token.fogo.dano} direto no HP no fim de cada turno dele, até uma Ação para apagar (não acumula: vale o maior).`;
    } else if (tipo === 'afogamento') {
      const body = Number(numerosDe(campaignId, token).stats.BODY) || 0;
      if (intensidade === 'semAr') {
        token.semAr = { dano: body };
        perigo.texto = `Sem ar: ${body} (o BODY) direto no HP no começo de cada turno dele, até respirar.`;
      } else perigo.texto = `Segura o fôlego por ${body} minutos (o BODY). Quando acabar, marque "Sem ar".`;
    } else if (tipo === 'eletrocucao') {
      dano = danoDoAmbiente(token, 6);
      token.eletrocucao = true;
      perigo.texto = '6d6 (a armadura absorve), e de novo no fim de cada turno dele, até se afastar da fonte.';
    } else if (tipo === 'queda') {
      const m = Math.max(0, Math.min(999, Number(metros) || 0));
      const queda = R.dadosDaQueda(m, token.cromo ? token.cromo.cyberpernas || 0 : 0);
      perigo.metros = m;
      if (queda.anulada) perigo.texto = `Caiu ${m} m: as duas cyberpernas anulam a queda até ${R.PERIGOS.queda.cyberpernasAte} m.`;
      else if (!queda.dados) perigo.texto = `Caiu ${m} m: abaixo de 10 m, sem dano.`;
      else {
        dano = danoDoAmbiente(token, queda.dados);
        const numeros = numerosDe(campaignId, token);
        const base = numeros.base('Athletics', 'DEX');
        const teste = rolar([{ rotulo: base.rotulo, valor: base.valor }, ...penalidadesDe(token)]);
        perigo.teste = { ...teste, dv: R.PERIGOS.queda.dv, passou: R.resistiu(teste.total, R.PERIGOS.queda.dv), pericia: 'Atletismo' };
        perigo.texto = `Caiu ${m} m: ${queda.dados}d6 (a armadura absorve).`;
        const perna = !perigo.teste.passou && critTables().corpo.find(linha => /perna quebrada/i.test(linha[1]));
        if (perna && !(token.lesoes || []).includes(perna[1])) {
          token.lesoes = [...(token.lesoes || []), perna[1]];
          direto(token, 5);
          perigo.lesao = { nome: perna[1], efeito: perna[2] };
          perigo.texto += ` Falhou no Atletismo: ${perna[1]} (+5 direto no HP).`;
        }
      }
    } else if (tipo === 'veneno' || tipo === 'droga') {
      const I = P.intensidades[intensidade];
      const efeito = efeitoSemDano(campaignId, token, { nome: `${P.nome} (${intensidade})`, resistir: { ...RESISTIR_DROGAS, dv: I.dv }, ...(I.direto ? { direto: I.direto } : {}) }, rodada);
      perigo.teste = { ...efeito.teste, pericia: 'Resistir Tortura/Drogas' };
      if (efeito.direto) perigo.direto = { dados: efeito.direto.dados, total: efeito.direto.total };
      perigo.texto = efeito.teste.passou ? 'Resistiu.' : tipo === 'veneno' ? `Falhou: ${efeito.direto.total} direto no HP.` : 'Falhou: o efeito da droga é do mestre (o álcool embriaga; o tiopental deixa sugestionável).';
    } else if (tipo === 'radiacao') {
      const quanto = P.intensidades[intensidade];
      if (quanto) {
        token.radiacao = { dano: Math.max(Number(token.radiacao && token.radiacao.dano) || 0, quanto) };
        perigo.texto = `Radiação ${intensidade}: ${token.radiacao.dano} direto no HP no fim de cada turno dele, enquanto estiver na zona.`;
      } else perigo.texto = 'Radiação baixa: adoece com o tempo, a critério do mestre.';
    }
    return { dano, perigo };
  }

  // ---------------- O registro do turno ----------------
  // Cada ataque resolvido no combate da cena: quem atacou quem, com que classe de arma, se foi corpo a corpo, se pegou e
  // se o alvo desviou. Os requisitos "neste turno" das Artes Marciais leem daqui (mesa-regras.js requisitoDoMovimento).
  const MAX_FEITOS = 300;
  function registrarFeito(state, sceneId, feito) {
    const combat = state.combate;
    if (!combat || combat.cena !== sceneId) return;
    combat.feitos = [...(combat.feitos || []), { turno: combat.turnos || 0, ...feito }].slice(-MAX_FEITOS);
  }

  // ---------------- As Ações do turno ----------------
  // { nome, arma?, cdt? }: o que gastou a Ação na vez de agora (a arma de CDT 2 dispara duas vezes com uma Ação).
  function registrarAcao(state, sceneId, token, item) {
    const combat = state.combate;
    if (!combat || combat.cena !== sceneId) return;
    // Só as da vez de agora: a vez nova começa do zero.
    const turno = combat.turnos || 0;
    const doTurno = combat.acoes && combat.acoes.turno === turno ? combat.acoes.por : {};
    combat.acoes = { turno, por: { ...doTurno, [token.id]: [...(doTurno[token.id] || []), item] } };
  }
  // O turno de quem tem a vez: as Ações, quantas gastou e quanto andou (do MOVE × 2; correndo, × 4).
  function turnoDaVez(state, campaignId) {
    const combat = state.combate;
    const atual = combat && combat.ordem[combat.vez];
    const scene = atual && sceneById(state, combat.cena);
    const token = scene && scene.tokens.find(item => item.id === atual.token);
    if (!token) return null;
    const turno = combat.turnos || 0;
    const lista = combat.acoes && combat.acoes.turno === turno ? combat.acoes.por[token.id] || [] : [];
    const andou = (combat.andou || {})[token.id];
    const correu = (combat.correu || {})[token.id] === turno;
    const move = Number(numerosDe(campaignId, token).stats.MOVE) || 0;
    return { token: token.id, acoes: lista.map(feito => feito.nome), usadas: R.acoesUsadas(lista), metros: andou && andou.turno === turno ? andou.metros : 0, limite: correu ? R.metrosCorrendo(move) : R.metrosAndando(move), correu };
  }

  // ---------------- O dano na ficha ----------------
  // opcoes: { dados, total, local, metadeDoSp, autofogo, tabelaDaCabeca, pernaQuebrada, bonusDaLesao, municao }
  // bonusDaLesao: o dano bônus da lesão dos dois 6 (5; 10 com arma Power). As outras lesões causam 5.
  // municao: a munição especial (R.MUNICOES): a ablação, a lesão, a expansiva, a borracha que não mata e o fogo.
  function aplicarDano(token, opcoes) {
    const local = opcoes.local === 'cabeca' ? 'cabeca' : 'corpo';
    const municao = opcoes.municao || null;
    const sp = token.sp && token.sp[local] ? token.sp[local].atual : 0;
    const conta = R.contaDoDano({ dados: opcoes.dados, total: opcoes.total, sp, local, metadeDoSp: opcoes.metadeDoSp, autofogo: opcoes.autofogo, municao });
    const hpAntes = token.hp ? token.hp.atual : null;
    const jaMortal = Boolean(token.hp && token.hp.atual < 1);
    const lesoes = [];
    if (conta.lesao) lesoes.push(rolarLesao(token, opcoes.tabelaDaCabeca ? 'cabeca' : 'corpo'));
    // Mortalmente Ferido: todo dano de ataque traz mais uma lesão crítica (p. 186). O perigo do ambiente não é ataque, e a
    // borracha não causa lesão.
    if (jaMortal && !(municao && municao.semLesao)) lesoes.push(rolarLesao({ lesoes: [...(token.lesoes || []), ...lesoes.map(item => item.nome)] }, 'corpo'));
    if (opcoes.pernaQuebrada && conta.passou > 0) {
      const perna = critTables().corpo.find(linha => /perna quebrada/i.test(linha[1]));
      if (perna && !(token.lesoes || []).includes(perna[1])) lesoes.push({ nome: perna[1], efeito: perna[2], dados: [] });
    }
    // A expansiva: o Objeto estranho alojado traz outra lesão, diferente, na mesma tabela, sem o segundo +5.
    let semBonus = 0;
    if (municao && municao.expansiva && lesoes.some(item => /objeto estranho/i.test(item.nome))) {
      const outra = rolarLesao({ lesoes: [...(token.lesoes || []), ...lesoes.map(item => item.nome)] }, opcoes.tabelaDaCabeca ? 'cabeca' : 'corpo');
      if (outra && !/objeto estranho/i.test(outra.nome)) { lesoes.push({ ...outra, expansiva: true }); semBonus = 1; }
    }
    const bonusDosDados = conta.lesao ? opcoes.bonusDaLesao || 5 : 0;
    const perda = conta.hp + bonusDosDados + (lesoes.length - (conta.lesao ? 1 : 0) - semBonus) * 5;
    if (token.hp) token.hp = { ...token.hp, atual: municao && municao.naoMata ? R.hpDaBorracha(token.hp.atual, token.hp.atual - perda) : token.hp.atual - perda };
    if (token.sp && token.sp[local]) token.sp = { ...token.sp, [local]: { ...token.sp[local], atual: Math.max(0, token.sp[local].atual - conta.ablacao) } };
    token.lesoes = [...(token.lesoes || []), ...lesoes.map(item => item.nome)];
    // A incendiária: o dano que passou da armadura põe fogo (não acumula).
    const fogo = Boolean(municao && municao.fogo && conta.passou > 0);
    if (fogo && !token.fogo) token.fogo = { dano: R.FOGO_POR_TURNO };
    const acordou = perda > 0 && acordar(token);
    // dados: os que a tela rola (mesa-dados.js).
    return { ...conta, dados: opcoes.dados, local, sp: { antes: sp, depois: token.sp && token.sp[local] ? token.sp[local].atual : 0 }, hp: { antes: hpAntes, depois: token.hp ? token.hp.atual : null }, lesoes, perda,
      ...(fogo ? { fogo: true } : {}), ...(acordou ? { acordou: true } : {}), ...(municao && municao.naoMata ? { borracha: true } : {}) };
  }

  // ---------------- Ataque ----------------
  // A pergunta para quem defende: sem o total do ataque (só o mestre vê).
  function perguntaPara(viewer, registro, alvo) {
    return {
      ataque: registro.id, alvo: alvo.token, alvoNome: alvo.nome, atacante: registro.atacanteNome, arma: registro.arma.nome,
      modo: R.descreverAtaque(registro), metros: alvo.metros, dv: alvo.dv, opcoes: alvo.opcoes, esquivaMedia: alvo.esquivaMedia, prazo: registro.prazo,
      ...(isGm(viewer) ? { total: registro.ataque.total } : {})
    };
  }
  const controla = (viewer, campaignId, registro, alvo) => {
    if (isGm(viewer)) return true;
    const scene = sceneById(tableOf(campaignId).state, registro.cena);
    const token = scene && scene.tokens.find(item => item.id === alvo.token);
    return Boolean(token && token.dono && token.dono === viewer.conta);
  };
  function perguntasPara(viewer, campaignId) {
    const lista = [];
    for (const registro of tableOf(campaignId).pendentes.values()) {
      for (const alvo of registro.alvos) if (!alvo.escolha && controla(viewer, campaignId, registro, alvo)) lista.push(perguntaPara(viewer, registro, alvo));
    }
    return lista;
  }
  function avisarDefensores(campaignId, registro) {
    for (const connection of connections.values()) {
      if (connection.campanha !== campaignId) continue;
      for (const alvo of registro.alvos) if (!alvo.escolha && controla(connection.viewer, campaignId, registro, alvo)) sendEvent(connection, 'defesa', perguntaPara(connection.viewer, registro, alvo));
    }
  }
  const fecharPerguntas = (campaignId, registro) => {
    for (const connection of connections.values()) if (connection.campanha === campaignId) sendEvent(connection, 'defesa.fim', { ataque: registro.id });
  };

  // A defesa de um alvo: esquiva (DEX + Evasão + 1d10), Concentração (WILL + Concentração + 1d10) ou aguentar.
  function defender(campaignId, registro, alvo, escolha, { sorte = 0, mod = 0 } = {}) {
    const scene = sceneById(tableOf(campaignId).state, registro.cena);
    const token = scene && scene.tokens.find(item => item.id === alvo.token);
    alvo.escolha = escolha;
    if (token && (escolha === 'esquivar' || escolha === 'concentrar')) {
      const numeros = numerosDe(campaignId, token);
      const base = escolha === 'esquivar' ? numeros.base('Evasion', 'DEX') : numeros.base('Concentration', 'WILL');
      const partes = [{ rotulo: base.rotulo, valor: base.valor }, ...penalidadesDe(token)];
      if (mod) partes.push({ rotulo: 'Modificador', valor: int(mod, -30, 30, 0) });
      const mudancas = {};
      const gasto = gastarSorte(token, sorte, mudancas);
      if (gasto) { partes.push(gasto); alvo.sorte = mudancas; }
      alvo.defesa = rolar(partes);
    }
    alvo.acertou = R.acertou({ modo: registro.modo, escolha, ataque: totalDoAtaque(registro), defesa: alvo.defesa ? alvo.defesa.total : null, dv: alvo.dv });
    // Munição Smart melhorada: errou a DV (ou a esquiva) por 5 ou menos, a segunda chance contra este alvo.
    if (!alvo.acertou && registro.segundaChance && ['tiro', 'mirado', 'ricochete', 'autofogo'].includes(registro.modo)) {
      const contra = escolha === 'esquivar' && alvo.defesa ? alvo.defesa.total : alvo.dv;
      if (R.temSegundaChance({ ataque: registro.ataque.total, contra })) {
        alvo.segundaChance = rolarSegundaChance(registro);
        alvo.acertou = alvo.segundaChance.total > contra;
      }
    }
    // Munição Inteligente: o tiro único (e o mirado) que errou por 4 ou menos tenta de novo com 10 + 1d10.
    if (!alvo.acertou && registro.inteligente && !alvo.segundaChance) {
      const contra = escolha === 'esquivar' && alvo.defesa ? alvo.defesa.total : alvo.dv;
      if (R.podeRepetirComInteligente({ modo: registro.modo, ataque: registro.ataque.total, contra })) {
        alvo.segundaChance = rolarInteligente();
        alvo.acertou = alvo.segundaChance.total > contra;
      }
    }
  }
  const rolarInteligente = () => rolar([{ rotulo: 'Munição Inteligente', valor: R.INTELIGENTE.base }]);
  // O total que vale contra a defesa: o do ataque ou o da segunda chance (no cartucho, contra a DV 13).
  const totalDoAtaque = registro => (registro.segunda ? registro.segunda.total : registro.ataque.total);
  // 14 + 1d10, com as penalidades do primeiro tiro (Mission Kit p. 32).
  const rolarSegundaChance = registro => rolar([{ rotulo: 'Smart melhorada', valor: R.KIT.segundaChance.base },
    ...(registro.penalidades ? [{ rotulo: 'Penalidades do tiro', valor: registro.penalidades }] : [])]);

  // A DV de um alvo pela distância: a do tiro (a linha da arma) ou a do arremesso (a do lança-granadas, até 25 m).
  function dvDoAlvo(registro, metros) {
    if (registro.modo === 'arremesso') return metros > R.ALCANCE_ARREMESSO ? null : R.dvPelaDistancia(regras(), 'thrownWeapon', metros);
    return ['tiro', 'mirado', 'ricochete', 'autofogo'].includes(registro.modo) ? R.dvPelaDistancia(regras(), registro.arma.classe, metros, registro.modo === 'autofogo') : null;
  }
  // A pergunta de um alvo (a DV pela distância de quem atira, a esquiva, as opções). Só uma opção: rola já. Não esquivam
  // o inconsciente, o escudo humano (escudoDe: quem o segura) e quem se protege atrás do corpo (atrasDoCorpo: de quem).
  function novoAlvo(campaignId, scene, registro, atacante, token, { escudoDe = null, atrasDoCorpo = null } = {}) {
    const numerosDoAlvo = numerosDe(campaignId, token);
    const ref = Number(numerosDoAlvo.stats.REF) || 0;
    const preso = Boolean(token.inconsciente || escudoDe || atrasDoCorpo);
    const semPerna = (token.lesoes || []).some(nome => /perna desmembrada/i.test(nome));
    const esquiva = R.podeEsquivar({ modo: registro.modo, ref, semPerna, preso });
    // Por que não esquivou (o cartão do ataque mostra; antes, o jogador só via "aguentou" e não sabia por quê).
    const semEsquiva = esquiva || registro.modo === 'supressivo' ? null : semPerna ? 'perna desmembrada' : token.inconsciente ? 'inconsciente' : escudoDe ? 'escudo humano' : atrasDoCorpo ? 'atrás de um corpo' : R.ehModoCorpo(registro.modo) ? null : `REF ${ref}: tiro só se esquiva com REF 8+`;
    const metros = distancia(scene, atacante, token);
    const alvo = {
      token: token.id, nome: token.nome, tipo: token.tipo, dono: token.dono || null, metros, opcoes: R.opcoesDeDefesa({ modo: registro.modo, esquiva }),
      dv: dvDoAlvo(registro, metros),
      esquivaMedia: numerosDoAlvo.base('Evasion', 'DEX').valor + R.MEDIA_D10, escolha: null, defesa: null, ...(semEsquiva ? { semEsquiva } : {}),
      ...(escudoDe ? { escudoDe } : {}), ...(atrasDoCorpo ? { atrasDoCorpo } : {})
    };
    registro.alvos.push(alvo);
    if (alvo.opcoes.length === 1) defender(campaignId, registro, alvo, alvo.opcoes[0]);
    return alvo;
  }
  // O alvo que tem um escudo humano: o tiro vai no agarrado (vivo, ele recebe tudo e não esquiva; morto, é um escudo
  // com HP igual ao BODY dele, que segura o dano até quebrar). Devolve o token que recebe e como.
  function atrasDoEscudo(scene, alvo, registro) {
    const agarrao = alvo.agarrao;
    if (!agarrao || agarrao.papel !== 'agarrando' || !agarrao.escudo || !R.escudoBloqueia(registro)) return null;
    const escudo = scene.tokens.find(item => item.id === agarrao.outro);
    if (!escudo) return null;
    if (!escudo.morto) return { token: escudo, escudoDe: alvo.nome };
    return agarrao.escudoHp > 0 ? { objeto: escudo } : null;
  }
  // Sem resposta no prazo: quem não decidiu aguenta (ou rola sozinho, se for a única opção).
  function armarPrazo(campaignId, registro) {
    clearTimeout(timers.get(registro.id));
    registro.prazo = new Date(Date.now() + prazo).toISOString();
    timers.set(registro.id, setTimeout(() => {
      // Fora de um pedido, um erro daqui derrubaria a wiki.
      try { for (const alvo of registro.alvos) if (!alvo.escolha) defender(campaignId, registro, alvo, R.escolhaPadrao(alvo.opcoes)); } catch (error) { return console.error('Mesa: defesa', error); }
      concluir(campaignId, registro).catch(error => console.error('Mesa: ataque', error));
    }, Math.max(50, prazo)));
    timers.get(registro.id).unref();
  }

  // Arma Smart que trava dois alvos (a Tsunami Kappa): o primeiro não foi atingido, as balas vão para o segundo, que se
  // defende agora. true: o ataque espera essa defesa.
  function redirecionar(campaignId, registro) {
    if (!registro.segundoAlvo || registro.redirecionado || !registro.alvos[0] || registro.alvos[0].acertou) return false;
    registro.redirecionado = true;
    const scene = sceneById(tableOf(campaignId).state, registro.cena);
    const atacante = scene && scene.tokens.find(item => item.id === registro.atacante);
    const token = scene && scene.tokens.find(item => item.id === registro.segundoAlvo);
    if (!atacante || !token || token.morto) return false;
    const alvo = novoAlvo(campaignId, scene, registro, atacante, token);
    alvo.redirecionado = true;
    if (alvo.escolha) return false;
    armarPrazo(campaignId, registro);
    avisarDefensores(campaignId, registro);
    return true;
  }

  // A fumaça fica no mapa: uma área (como as da ferramenta A) no lugar da explosão, por 1 minuto (20 rodadas) no combate da
  // cena; fora dele, até o mestre apagar.
  function porFumaca(scene, registro, municao, rodada) {
    if (!municao || !municao.fumaca || registro.modo !== 'explosivo' || registro.errou || !scene) return null;
    const mira = registro.efeito && scene.tokens.find(item => item.id === registro.efeito.mira);
    if (!mira) return null;
    const lado = Math.round((R.AREA_EXPLOSIVO / scene.grade.metros) * scene.grade.tamanho);
    const nuvem = { id: ctx.newId(), tipo: 'retangulo', x: Math.round(mira.x - lado / 2), y: Math.round(mira.y - lado / 2), w: lado, h: lado, cor: '#9aa0a3', escondido: false, autor: null, nuvem: 'fumaca', ate: R.fimDoEfeito(rodada), ...(AN.varios(scene) ? { andar: AN.andarDe(scene, mira) } : {}) };
    scene.desenhos = [...(scene.desenhos || []), nuvem];
    return nuvem;
  }

  // Resolve o ataque: o dano em quem foi atingido, na ficha. false: ainda espera a defesa do segundo alvo.
  async function concluir(campaignId, registro) {
    if (redirecionar(campaignId, registro)) return false;
    const table = tableOf(campaignId);
    clearTimeout(timers.get(registro.id));
    timers.delete(registro.id);
    table.pendentes.delete(registro.id);
    fecharPerguntas(campaignId, registro);
    const state = table.state;
    const scene = sceneById(state, registro.cena);
    const desfazer = registro.desfazer;
    const escritas = [];
    let danoDaArea = null;
    const classe = registro.arma.classe;
    const municao = R.municaoDoTipo(registro.municao);
    const rodada = state.combate && state.combate.cena === registro.cena ? state.combate.rodada : null;
    for (const alvo of registro.alvos) {
      const token = scene && scene.tokens.find(item => item.id === alvo.token);
      if (!token) continue;
      if (alvo.sorte) escritas.push([token, alvo.sorte]);
      if (registro.modo !== 'supressivo' && !registro.errou) {
        registrarFeito(state, registro.cena, { atacante: registro.atacante, alvo: token.id, classe, corpo: R.ehModoCorpo(registro.modo), acertou: Boolean(alvo.acertou && !alvo.atrasDoCorpo), esquivou: alvo.escolha === 'esquivar' && !alvo.acertou });
      }
      if (registro.modo === 'supressivo') {
        if (alvo.acertou) {
          desfazer.push({ token: token.id, antes: retrato(token) });
          token.suprimido = { desde: state.combate ? state.combate.turnos || 0 : 0 };
        }
        continue;
      }
      if (!alvo.acertou) continue;
      // A munição que não causa dano: o teste e o efeito em quem foi pego (a fumaça só cobre a área: a nota do cartão).
      if (municao && municao.semDano) {
        if (municao.fumaca) continue;
        desfazer.push({ token: token.id, antes: retrato(token) });
        alvo.efeito = efeitoSemDano(campaignId, token, municao, rodada);
        escritas.push([token, mudancasDoRetrato(token)]);
        continue;
      }
      // Atrás do corpo de quem segurava (o escudo humano morto): o escudo segura o dano até o HP dele (o BODY do morto),
      // e o que sobra se perde. Quebrado, o agarrão acaba.
      if (alvo.atrasDoCorpo && token.agarrao) {
        desfazer.push({ token: token.id, antes: retrato(token) });
        const spec = R.lerDados(registro.arma.dano) || { quantos: 1, faces: 6, bonus: 0 };
        const dados = registro.modo === 'autofogo' ? pool(2, 6) : pool(spec.quantos, spec.faces);
        const total = dados.reduce((soma, valor) => soma + valor, 0) + (registro.modo === 'autofogo' ? 0 : spec.bonus);
        const antesDoEscudo = token.agarrao.escudoHp || 0;
        token.agarrao = { ...token.agarrao, escudoHp: Math.max(0, antesDoEscudo - total) };
        alvo.rolou = dados;
        alvo.escudo = { total, antes: antesDoEscudo, depois: token.agarrao.escudoHp, quebrou: token.agarrao.escudoHp <= 0 };
        if (alvo.escudo.quebrou) {
          const outro = scene.tokens.find(item => item.id === token.agarrao.outro);
          if (outro) { desfazer.push({ token: outro.id, antes: retrato(outro) }); delete outro.agarrao; }
          delete token.agarrao;
        }
        continue;
      }
      let dados;
      let total;
      const naArea = registro.modo === 'explosivo' || registro.modo === 'cartucho';
      if (registro.modo === 'autofogo') {
        dados = pool(2, 6);
        const contra = alvo.escolha === 'esquivar' ? alvo.defesa.total : alvo.dv;
        alvo.multiplicador = R.multiplicadorDeAutofogo(alvo.segundaChance ? alvo.segundaChance.total : registro.ataque.total, contra, classe, registro.autofogoMax);
        total = (dados[0] + dados[1]) * alvo.multiplicador;
      } else if (naArea && danoDaArea) {
        ({ dados, total } = danoDaArea);
      } else {
        const spec = R.lerDados(registro.arma.dano) || { quantos: 1, faces: 6, bonus: 0 };
        dados = pool(spec.quantos, spec.faces);
        total = dados.reduce((soma, valor) => soma + valor, 0) + spec.bonus;
        if (naArea) danoDaArea = { dados, total };
      }
      // A cobertura: o tiro acerta o trecho, que segura até o HP dele; quebrado, o que sobra se perde (o do explosivo
      // passa inteiro a quem estava atrás).
      let guardado = false;
      if (R.coberturaProtege({ cobertura: token.cobertura, modo: registro.modo, corpo: R.ehCorpoACorpo(classe), atravessa: registro.atravessa })) {
        desfazer.push({ token: token.id, antes: retrato(token) });
        guardado = true;
        alvo.rolou = dados;
        const conta = R.danoNaCobertura(token.cobertura.hp, total, registro.modo === 'explosivo');
        alvo.cobertura = { nome: token.cobertura.nome, total, antes: conta.antes, depois: conta.depois, destruida: conta.destruida, passa: conta.passa };
        if (conta.destruida) delete token.cobertura;
        else token.cobertura = { ...token.cobertura, hp: conta.depois };
        if (!conta.passa) continue;
      }
      if (!guardado) desfazer.push({ token: token.id, antes: retrato(token) });
      // A arma branca arremessada não ignora metade do SP (a de arremesso do Black Chrome, sim: registro.metadeDoSp).
      alvo.dano = aplicarDano(token, {
        dados, total, local: registro.local, autofogo: registro.modo === 'autofogo', bonusDaLesao: registro.bonusDaLesao, municao,
        metadeDoSp: (R.ehCorpoACorpo(classe) && classe !== 'briga' && registro.modo !== 'arremesso') || Boolean(registro.metadeDoSp), tabelaDaCabeca: registro.local === 'cabeca', pernaQuebrada: registro.local === 'perna'
      });
      // Os golpes das Artes Marciais: acertando, a lesão do golpe (+5 direto, como toda lesão; a que já tem não repete);
      // a Voadora derruba.
      if (registro.golpe) {
        const nome = registro.golpe.lesao && nomeDaLesao(registro.golpe.lesao);
        if (nome && !(token.lesoes || []).includes(nome)) {
          const linha = [...critTables().corpo, ...critTables().cabeca].find(item => item[1] === nome);
          token.lesoes = [...(token.lesoes || []), nome];
          if (token.hp) token.hp = { ...token.hp, atual: token.hp.atual - 5 };
          alvo.dano = { ...alvo.dano, perda: alvo.dano.perda + 5, hp: { ...alvo.dano.hp, depois: token.hp ? token.hp.atual : null }, lesoes: [...alvo.dano.lesoes, { nome, efeito: linha ? linha[2] : '', dados: [] }] };
        }
        if (registro.golpe.derruba) { token.caido = true; alvo.derrubado = token.dentro ? 'veiculo' : true; }
      }
      escritas.push([token, mudancasDoRetrato(token)]);
    }
    for (const [token, mudancas] of escritas) await writeSheet(campaignId, token, mudancas);
    // O registro: o cartão pendente vira o resultado, para todos.
    const nuvem = porFumaca(scene, registro, municao, rodada);
    if (nuvem) desfazer.push({ nuvem: nuvem.id, cena: scene.id });
    const entrada = state.registro.find(item => item.id === registro.entrada);
    if (entrada) Object.assign(entrada, { pendente: false, ataque: resumoDoAtaque(registro), desfazer });
    save(table);
    broadcast(campaignId, { tokens: true, combate: Boolean(state.combate), registroTroca: entrada, ...(nuvem ? { desenhos: scene.id } : {}), efeito: { fase: 'desfecho', registro, entrada } });
    return true;
  }
  function resumoDoAtaque(registro) {
    return {
      id: registro.id, atacante: registro.atacanteNome, arma: registro.arma.nome, modo: registro.modo, descricao: R.descreverAtaque(registro),
      rolagem: registro.ataque, errou: registro.errou || false, dv: registro.dv ?? null, metros: registro.metros ?? null,
      ...(registro.notas && registro.notas.length ? { notas: registro.notas } : {}), ...(registro.segunda ? { segunda: registro.segunda } : {}),
      ...(registro.municao && R.municaoDoTipo(registro.municao) ? { municao: R.municaoDoTipo(registro.municao).nome } : {}),
      alvos: registro.alvos.map(alvo => ({
        token: alvo.token, nome: alvo.nome, tipo: alvo.tipo, dono: alvo.dono, metros: alvo.metros, dv: alvo.dv, escolha: alvo.escolha, defesa: alvo.defesa || null, acertou: alvo.acertou,
        multiplicador: alvo.multiplicador || null, dano: alvo.dano || null, ...(alvo.segundaChance ? { segundaChance: alvo.segundaChance } : {}), ...(alvo.redirecionado ? { redirecionado: true } : {}),
        ...(alvo.escudoDe ? { escudoDe: alvo.escudoDe } : {}), ...(alvo.atrasDoCorpo ? { atrasDoCorpo: alvo.atrasDoCorpo, escudo: alvo.escudo || null } : {}), ...(alvo.derrubado ? { derrubado: alvo.derrubado } : {}),
        ...(alvo.semEsquiva ? { semEsquiva: alvo.semEsquiva } : {}), ...(alvo.efeito ? { efeito: alvo.efeito } : {}), ...(alvo.cobertura ? { cobertura: alvo.cobertura } : {}),
        // Os dados do dano que ficou na cobertura ou no escudo humano, para a tela rolar (mesa-dados.js).
        ...(alvo.rolou ? { rolou: alvo.rolou } : {})
      }))
    };
  }

  // ---------------- As armas de 2077 ----------------
  // O que impede o tiro (as mesmas mensagens do Foundry). cromo null: a ficha não diz o cromo, e a mesa não cobra.
  function travasDe2077(atacante, arma, kit) {
    if (!kit) return;
    if (kit.classe === 'smart' && arma.distancia && atacante.cromo && !atacante.cromo.conexaoSmart) throw fail(400, `${arma.nome} é uma arma Smart: só dispara conectada (o Personal Link do Neuroport, Interface Plugs ou Subdermal Grip).`);
    if (kit.ferrolho && arma.ferrolho) throw fail(400, `${arma.nome}: gaste uma Ação para manejar o ferrolho antes de atirar de novo.`);
    if (kit.minimoDeBalas && arma.pente && arma.pente.atual < kit.minimoDeBalas) throw fail(400, `${arma.nome} só dispara com ${kit.minimoDeBalas} no pente (tem ${arma.pente.atual}): é a trava de segurança.`);
    if (kit.soSmartMelhorada && arma.municao && !arma.smartMelhorada) throw fail(400, `${arma.nome} só aceita munição Smart melhorada.`);
  }
  // As notas do cartão: as regras da arma que valeram neste ataque. pente: o que tinha antes do tiro.
  function notasDe2077({ arma, kit, modo, pente, usaCarga, doisCanos, segundoAlvo, alvoPrincipal }) {
    const notas = [];
    if (!kit) return notas;
    if (modo === 'ricochete') notas.push('Ricochete: o alcance é a distância até o alvo, e precisa de um caminho livre do ponto do ricochete até ele.');
    if (kit.classe === 'smart' && arma.smartMelhorada) notas.push(`Munição Smart melhorada: ignora escuridão, fumaça e neblina. Errou por ${R.KIT.segundaChance.margem} ou menos: tenta de novo com ${R.KIT.segundaChance.base} + 1d10.`);
    if (segundoAlvo) notas.push(`Trava em dois alvos: se errar ${alvoPrincipal.nome}, as balas Smart vão para ${segundoAlvo.nome}.`);
    if (kit.balas > 1 && R.TIRO_UNICO.has(modo) && arma.pente) {
      notas.push(kit.danoComMenos && pente < kit.balas ? `Só ${pente} ${pente === 1 ? 'bala' : 'balas'} no pente: dispara o que tem e causa ${kit.danoComMenos}.` : `Gasta ${kit.balas} balas no tiro.`);
    }
    if (kit.danoMirado && modo === 'mirado') notas.push(`Tiro mirado: ${kit.danoMirado} de dano.`);
    if (doisCanos) notas.push(`Os dois canos de uma vez: ${R.KIT.doisCanos.dano}.`);
    if (usaCarga) {
      const cdt = kit.cdtNaCarga ? `continua CDT ${kit.cdtNaCarga}${kit.balasNaCarga ? ` e gasta até ${kit.balasNaCarga} balas por ataque` : ''}` : 'CDT 1';
      notas.push(`Carregada: ${cdt}; atravessa ${kit.cargaGrossa ? 'cobertura fina e grossa' : 'cobertura fina'} (a cobertura não perde HP) e ignora metade do SP do alvo.`);
    }
    if (kit.ferrolho) notas.push('Depois do tiro, gaste uma Ação para manejar o ferrolho antes de atirar de novo.');
    return notas;
  }
  // Quem não aguenta o coice (a Carnage sem BODY 10, a Burya sem o braço reforçado) sofre a lesão crítica, se ainda não
  // tem. Só a lesão: o dano bônus é das lesões dos dados de dano. O desfazer tira.
  const nomeDaLesao = livro => {
    const pt = R.LESOES_DO_KIT[livro] || livro;
    const linha = critTables().corpo.find(item => String(item[1]).toLowerCase() === pt.toLowerCase());
    return linha ? linha[1] : pt;
  };
  function lesoesDoAtirador(atacante, kit, stats, mudancas, notas) {
    if (!kit) return;
    const body = Number(stats.BODY) || 0;
    const pedidas = [];
    if (kit.exigeBody && kit.lesao && body < kit.exigeBody) pedidas.push([kit.lesao, `tem BODY ${body} (a arma pede ${kit.exigeBody})`]);
    if (kit.lesaoSemCromo && atacante.cromo && !atacante.cromo.bracoForte) pedidas.push([kit.lesaoSemCromo, 'não tem Grafted Muscle and Bone Lace nem cyberbraço']);
    for (const [livro, motivo] of pedidas) {
      const nome = nomeDaLesao(livro);
      if ((atacante.lesoes || []).includes(nome)) continue;
      atacante.lesoes = [...(atacante.lesoes || []), nome];
      mudancas.lesoes = atacante.lesoes;
      notas.push(`${atacante.nome} ${motivo}: sofre a lesão crítica ${nome}.`);
    }
  }
  // A nota do cartão do ataque: o que a munição faz (o texto da wiki, system-catalog.js).
  function notaDaMunicao(municao) {
    if (municao.fumaca) return 'Fumaça: cobre uma área de 10 × 10 m por 1 minuto. Agir dentro dela costuma ter −4.';
    if (municao.semDano) return `${municao.nome}: não causa dano; quem é pego faz ${municao.resistir.pericia === 'Cybertech' ? 'Cybertecnologia' : 'Resistir Tortura/Drogas'} DV${municao.resistir.dv}.`;
    if (municao.ablacao === 2) return 'Perfurante: o dano que passa da armadura tira 2 de SP.';
    if (municao.naoMata) return 'Borracha: sem lesão crítica nem ablação; não deixa ninguém abaixo de 1 HP.';
    if (municao.expansiva) return 'Expansiva: Objeto estranho alojado traz outra lesão, sem o segundo +5.';
    if (municao.fogo) return 'Incendiária: o dano que passa da armadura põe fogo (2 por turno, até uma Ação para apagar).';
    if (municao.inteligente) return `Inteligente: errou o tiro por ${R.INTELIGENTE.margem} ou menos, tenta de novo com ${R.INTELIGENTE.base} + 1d10.`;
    return municao.nome;
  }

  // ---------------- A luta ----------------
  // O que a luta impede: a arma que saiu da mão, a arma de duas mãos no agarrão (para os dois) e o ataque à distância de
  // quem está no Aperto de ferro.
  function travasDaLuta(atacante, arma, modo, numeros) {
    if (arma.largada) throw fail(400, arma.com ? `${arma.nome} está com ${arma.com}.` : `${arma.nome} está no chão: pegue antes (uma Ação).`);
    const agarrao = atacante.agarrao;
    if (!agarrao) return;
    if (R.maosDaArma(arma, numeros.stats.BODY) >= 2) throw fail(400, 'No agarrão, ninguém usa arma de duas mãos.');
    if (agarrao.papel === 'agarrado' && agarrao.apertoDeFerro && !R.ehModoCorpo(modo)) throw fail(400, `${atacante.nome} está no Aperto de ferro: nada de ataques à distância enquanto agarrado.`);
  }
  // O que o requisito "neste turno" lê do combate: o registro do turno, a vez de agora, quanto o token andou e o turno da
  // vez anterior dele (o "desde o seu último turno": na vez dele, a anterior; fora dela, a última).
  function contextoDoRequisito(combat, token, { alvo = null, quemAgarra = null } = {}) {
    const naVez = Boolean(combat.ordem[combat.vez] && combat.ordem[combat.vez].token === token.id);
    const desde = naVez ? (combat.vezAnterior || {})[token.id] : (combat.ultimaVez || {})[token.id];
    return { feitos: combat.feitos || [], turno: combat.turnos || 0, eu: token.id, alvo, quemAgarra, andou: (combat.andou || {})[token.id] || null, desde: Number.isFinite(desde) ? desde : null };
  }
  // O requisito de um movimento: no combate da cena, a mesa confere pelo registro do turno; fora dele, quem age confirma
  // (confirmado). O mestre confirma por cima do registro (um acerto resolvido à mão não está nele).
  function conferirRequisito(state, scene, token, id, { viewer, confirmado = false, alvo = null, quemAgarra = null } = {}) {
    const m = R.MOVIMENTOS[id];
    if (!m || !m.requisito) return;
    const combat = state.combate;
    if (!combat || combat.cena !== scene.id) {
      if (!confirmado) throw fail(409, `${m.nome} pede: ${m.texto} Fora do combate, confirme.`);
      return;
    }
    if (confirmado && viewer && isGm(viewer)) return;
    const resposta = R.requisitoDoMovimento(id, contextoDoRequisito(combat, token, { alvo, quemAgarra }));
    if (!resposta.ok) throw fail(409, `${m.nome}: ${resposta.falta}`);
  }
  // Os movimentos que o token pode usar agora, para o cartão: a DV ou o golpe, o bloqueio de WILL ou MOVE e o requisito
  // (pronto: true ou false no combate da cena, null fora dele; nos movimentos com alvo, os alvos que servem).
  function movimentosDoToken(state, scene, token, numeros) {
    const combat = state.combate && state.combate.cena === scene.id ? state.combate : null;
    const quemAgarra = token.agarrao && token.agarrao.papel === 'agarrado' ? token.agarrao.outro : null;
    return R.movimentosDisponiveis(formasDe(numeros), { will: numeros.stats.WILL, move: numeros.stats.MOVE }).map(m => {
      const item = { id: m.id, nome: m.nome, forma: m.formaDele, nomeDaForma: m.nomeDaForma, efeito: m.efeito, ...(m.dv ? { dv: m.dv } : {}), ...(m.golpe ? { golpe: true } : {}), ...(m.alvo ? { alvo: true } : {}),
        ...(m.agarrao ? { agarrao: m.agarrao } : {}), ...(m.caido ? { caido: true } : {}), ...(m.texto ? { requisito: m.texto } : {}), ...(m.bloqueio ? { bloqueio: m.bloqueio } : {}) };
      if (!m.requisito) return item;
      if (!combat) return { ...item, pronto: null };
      if (m.alvo) {
        const alvos = scene.tokens.filter(outro => outro !== token && AN.mesmo(scene, token, outro) && R.requisitoDoMovimento(m.id, contextoDoRequisito(combat, token, { alvo: outro.id })).ok).map(outro => outro.id);
        return { ...item, pronto: alvos.length > 0, alvos };
      }
      const resposta = R.requisitoDoMovimento(m.id, contextoDoRequisito(combat, token, { quemAgarra }));
      return { ...item, pronto: resposta.ok, ...(resposta.ok ? {} : { falta: resposta.falta }) };
    });
  }
  // Um golpe das Artes Marciais: a forma da arma tem o golpe, o WILL ou o MOVE mínimo e, na Voadora, os 4 m andados neste
  // turno. Devolve o que o acerto faz: a lesão (pelo local) e a queda.
  function golpeDe(state, scene, atacante, arma, modo, local, numeros, viewer, body) {
    const m = R.MOVIMENTOS[modo];
    const disponivel = R.movimentosDisponiveis(formasDe(numeros), { will: numeros.stats.WILL, move: numeros.stats.MOVE }).find(item => item.id === modo && item.formaDele === arma.forma);
    if (!disponivel) throw fail(400, `${m.nome} é um golpe do ${R.FORMAS[m.forma]}.`);
    if (disponivel.bloqueio) throw fail(400, `${m.nome}: ${disponivel.bloqueio}`);
    conferirRequisito(state, scene, atacante, modo, { viewer, confirmado: Boolean(body.confirmado) });
    return { id: modo, lesao: m.lesoes ? m.lesoes[local === 'cabeca' ? 'cabeca' : 'corpo'] : null, derruba: Boolean(m.derruba) };
  }

  // A arma de um token, para quem controla o token.
  function armaDoToken(state, viewer, body) {
    const { token } = tokenArg(state, viewer, body.token);
    if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
    const arma = (token.armas || []).find(item => item.id === String(body.arma || ''));
    if (!arma) throw fail(400, 'Arma não encontrada na ficha.');
    return { token, arma };
  }
  // O registro sobre um token (o dano à mão, o Death Save, o estabilizar) vai só a quem vê o token: o nome do escondido ou
  // do que está atrás da parede não vaza pelo chat. Quem pode estar olhando: as contas na mesa agora e as donas de token na
  // cena (quem abre a página depois lê o registro). Só as contas desta campanha: a de outra campanha entrava no "para".
  function soQuemVe(campaignId, scene, token) {
    if (!scene.visao && !(scene.nevoa && scene.nevoa.ativa) && !token.escondido) return {};
    const contas = new Set([...[...connections.values()].filter(outra => outra.campanha === campaignId).map(outra => outra.viewer.conta), ...scene.tokens.map(item => item.dono)].filter(Boolean));
    return { para: [...contas].filter(conta => tokenFor({ papel: 'jogador', conta }, scene, token, campaignId)) };
  }

  // O som da recarga, de quem recarrega (mesa-efeitos-servidor.js).
  const recargaDe = (scene, token, arma) => ({ id: ctx.newId(), tipo: 'recarga', cena: scene.id, origem: token.id, arma: arma.classe || 'heavyPistol' });
  // O efeito de um perigo que feriu ou pegou no token. O que não fez nada (resistiu, abaixo de 10 m, prendeu o fôlego) não
  // tem efeito.
  function marcarPerigo(cartao, scene, token, tipo, perda) {
    return E.marcar(cartao, { tipo: 'perigo', acao: tipo, cena: scene.id, alvos: [{ token: token.id, resultado: 'acertou', ...(perda > 0 ? { texto: [`−${perda} HP`, 'acerto'] } : {}) }] });
  }

  const operations = {
    // { atacante, arma (id ou 'briga'), modo, alvo, local (mirado), mod, sorte, alvo2 (a Kappa), doisCanos (a Palica) }
    ataque: { async run({ state, viewer, body, campaignId, table, color }) {
      const { scene, token: atacante } = tokenArg(state, viewer, body.atacante);
      if (!canControl(viewer, atacante)) throw fail(403, 'Esse token não é seu.');
      if (atacante.morto) throw fail(400, `${atacante.nome} está morto.`);
      if (atacante.inconsciente) throw fail(400, `${atacante.nome} está inconsciente.`);
      const numeros = numerosDe(campaignId, atacante);
      const arma = armaDe(atacante, String(body.arma || 'briga'), numeros);
      if (!arma) throw fail(400, 'Arma não encontrada na ficha.');
      const classe = R.classeDaArma(arma);
      const kit = arma.kit || null;
      const modos = R.modosDaArma({ ...arma, classe });
      const modo = modos.includes(body.modo) ? body.modo : modos[0];
      // O tiro mirado escolhe o lugar; o Golpe quebra-ossos e o Ponto de pressão, o corpo ou a cabeça (−8).
      const local = modo === 'mirado' ? (['cabeca', 'perna', 'item'].includes(body.local) ? body.local : 'cabeca')
        : (modo === 'quebraOssos' || modo === 'pontoDePressao') && body.local === 'cabeca' ? 'cabeca' : 'corpo';
      travasDaLuta(atacante, arma, modo, numeros);
      travasDe2077(atacante, arma, kit);
      // A munição especial carregada (a arma de distância; o NPC com granada diz pelo nome). A Inteligente só dispara com a
      // Luneta de Mira (cromo null: a ficha não diz, e a mesa não cobra).
      const especial = arma.distancia !== false || R.ehExplosivo(classe) ? municaoDaArma(arma) : null;
      if (especial && especial.inteligente && atacante.cromo && !atacante.cromo.lunetaDeMira) throw fail(400, `${arma.municao || 'A munição Inteligente'} só dispara com a Luneta de Mira (Targeting Scope).`);
      const golpe = R.GOLPES.has(modo) ? golpeDe(state, scene, atacante, arma, modo, local, numeros, viewer, body) : null;
      const visivel = token => isGm(viewer) || Boolean(tokenFor(viewer, scene, token, campaignId));
      let alvos;
      let alvoPrincipal = null;
      let segundoAlvo = null;
      if (modo === 'supressivo') {
        // Quem está em cobertura não rola (a wiki: "fora de cobertura", p. 174).
        alvos = scene.tokens.filter(token => token !== atacante && !token.morto && !token.cobertura && AN.mesmo(scene, atacante, token) && distancia(scene, atacante, token) <= R.RAIO_SUPRESSAO);
        if (!alvos.length) throw fail(400, 'Ninguém a até 25 m fora de cobertura.');
      } else {
        alvoPrincipal = scene.tokens.find(token => token.id === String(body.alvo || ''));
        if (!alvoPrincipal || alvoPrincipal === atacante || !visivel(alvoPrincipal)) throw fail(400, 'Escolha um alvo na cena.');
        if (!AN.mesmo(scene, atacante, alvoPrincipal)) throw fail(400, `${alvoPrincipal.nome} está em outro andar.`);
        alvos = [alvoPrincipal];
        if (kit && kit.doisAlvos && body.alvo2 && ['tiro', 'mirado', 'ricochete'].includes(modo)) {
          segundoAlvo = scene.tokens.find(token => token.id === String(body.alvo2));
          if (!segundoAlvo || segundoAlvo === atacante || segundoAlvo === alvoPrincipal || segundoAlvo.morto || !visivel(segundoAlvo) || !AN.mesmo(scene, atacante, segundoAlvo)) throw fail(400, 'Escolha um segundo alvo na cena.');
          if (distancia(scene, alvoPrincipal, segundoAlvo) > R.KIT.redirecionamento) throw fail(400, `O segundo alvo tem de estar a até ${R.KIT.redirecionamento} m do primeiro.`);
        }
      }
      const metros = alvoPrincipal ? distancia(scene, atacante, alvoPrincipal) : null;
      if (modo === 'voadora' && metros > Math.max(R.ALCANCE_DA_VOADORA, scene.grade.metros)) throw fail(400, `Longe demais para a Voadora (${metros} m; ela alcança até ${R.ALCANCE_DA_VOADORA} m).`);
      if (R.ehModoCorpo(modo) && modo !== 'voadora' && metros > Math.max(2, scene.grade.metros)) throw fail(400, `Longe demais para corpo a corpo (${metros} m; o alcance é 2 m).`);
      if (modo === 'arremesso' && metros > R.ALCANCE_ARREMESSO) throw fail(400, `Longe demais para arremessar (${metros} m; até ${R.ALCANCE_ARREMESSO} m).`);
      // O escudo humano: o tiro no alvo vai no agarrado que ele segura (ou no corpo dele, se morreu).
      const escudo = alvoPrincipal && !segundoAlvo ? atrasDoEscudo(scene, alvoPrincipal, { modo, local }) : null;
      // Espingarda com cartucho: todos à frente, até 6 m e à vista de quem atira (a parede tapa), na direção do alvo
      // escolhido.
      const daFrente = modo === 'cartucho' ? scene.tokens.filter(token => token !== atacante && !token.morto && AN.mesmo(scene, atacante, token) && distancia(scene, atacante, token) <= R.ALCANCE_CARTUCHO
        && R.naFrente(atacante, alvoPrincipal, token) && V.algumVe([{ x: atacante.x, y: atacante.y }], token, AN.doAndar(scene, AN.andarDe(scene, atacante)).paredes || [], (token.tamanho || 1) * scene.grade.tamanho * 0.4, { global: true })) : null;
      if (daFrente && !daFrente.length) throw fail(400, `Ninguém à frente até ${R.ALCANCE_CARTUCHO} m.`);

      // Munição: 1 por tiro, 10 no autofogo e no fogo supressivo, ou o que a arma de 2077 pede (balas por tiro, os dois
      // canos, a carga). Os NPCs do livro não contam bala.
      const carregada = Boolean(kit && kit.classe === 'tech' && R.cargaValida(arma.carga, state.combate));
      const usaCarga = carregada && modo !== 'supressivo';
      const pente = arma.pente ? arma.pente.atual : Infinity;
      const doisCanos = Boolean(kit && kit.doisCanos && body.doisCanos && R.TIRO_UNICO.has(modo) && pente >= R.KIT.doisCanos.balas);
      const balas = arma.pente ? R.balasDoAtaque({ modo, kit, pente, carregada: usaCarga, doisCanos }) : 0;
      if (arma.pente && arma.pente.atual < balas) {
        throw fail(400, ['autofogo', 'supressivo'].includes(modo) ? (balas === R.BALAS_AUTOFOGO ? 'Autofogo e fogo supressivo precisam de 10 balas no pente.' : `O autofogo de ${arma.nome} precisa de ${balas} balas no pente.`)
          : balas > 1 ? `${arma.nome} gasta ${balas} balas no tiro (tem ${arma.pente.atual}): recarregue.` : `${arma.nome} está sem balas: recarregue.`);
      }

      // Arremessar é DEX + Atletismo, qualquer que seja a arma.
      const pericia = ['autofogo', 'supressivo'].includes(modo) ? 'Autofire' : modo === 'arremesso' ? 'Athletics' : arma.pericia || (R.ehCorpoACorpo(classe) ? 'Melee Weapon' : 'Handgun');
      const base = numeros.base(pericia, R.ehCorpoACorpo(classe) || modo === 'arremesso' ? 'DEX' : 'REF');
      const antes = retrato(atacante);
      const partes = [{ rotulo: base.rotulo, valor: base.valor }];
      if (modo === 'mirado' || (golpe && local === 'cabeca')) partes.push({ rotulo: 'Mirado', valor: R.MIRADO });
      if (modo === 'ricochete') {
        const coprocessador = Boolean(atacante.cromo && atacante.cromo.coprocessador);
        partes.push({ rotulo: coprocessador ? 'Ricochete (Ballistic Coprocessor)' : 'Ricochete', valor: coprocessador ? R.KIT.ricocheteComCoprocessador : R.KIT.ricochete });
      }
      if (kit && kit.classe === 'smart' && arma.distancia) partes.push({ rotulo: 'Arma Smart', valor: R.KIT.smart });
      if (arma.excelente) partes.push({ rotulo: 'Qualidade excelente', valor: R.KIT.excelente });
      if (kit && kit.coronhaRetratil && arma.coronha) partes.push({ rotulo: 'Coronha recolhida', valor: R.KIT.coronha });
      // A luneta de precisão na arma e o TeleOptics: +1 a 51 m ou mais (um só).
      const luneta = arma.distancia !== false ? R.bonusDeLuneta({ modo, metros, luneta: Boolean(arma.luneta), teleoptics: Boolean(atacante.cromo && atacante.cromo.teleoptics) }) : null;
      if (luneta) partes.push(luneta);
      // O coice no autofogo (a Pozhar: −2).
      if (modo === 'autofogo' && kit && kit.autofogoMod) partes.push({ rotulo: 'Coice no autofogo', valor: kit.autofogoMod });
      partes.push(...penalidadesDe(atacante));
      const mod = int(body.mod, -30, 30, 0);
      if (mod) partes.push({ rotulo: 'Modificador', valor: mod });
      // As penalidades vão junto na segunda chance da munição Smart melhorada.
      const penalidades = partes.slice(1).filter(parte => parte.valor < 0).reduce((soma, parte) => soma + parte.valor, 0);
      const mudancas = {};
      const gasto = gastarSorte(atacante, body.sorte, mudancas);
      if (gasto) partes.push(gasto);
      const notas = notasDe2077({ arma, kit, modo, pente, usaCarga, doisCanos, segundoAlvo, alvoPrincipal });
      lesoesDoAtirador(atacante, kit, numeros.stats, mudancas, notas);
      if (golpe) notas.push(`${R.MOVIMENTOS[modo].nome}: ${R.MOVIMENTOS[modo].efeito}`);
      if (especial) notas.push(notaDaMunicao(especial));
      if (escudo && escudo.token) notas.push(`Escudo humano: ${alvoPrincipal.nome} se protege com ${escudo.token.nome}, que recebe o ataque e não esquiva.`);
      if (escudo && escudo.objeto) notas.push(`Escudo humano: ${alvoPrincipal.nome} se protege atrás do corpo de ${escudo.objeto.nome} (HP ${alvoPrincipal.agarrao.escudoHp}).`);

      // A arma depois do tiro: o pente, a carga Tech gasta (a Omaha fica carregada até o fim do turno), o ferrolho e a arma
      // arremessada, que sai da mão.
      const depois = {};
      const estado = { pente: arma.pente ? arma.pente.atual : null, carga: arma.carga || null, ferrolho: Boolean(arma.ferrolho), largada: Boolean(arma.largada) };
      if (arma.pente) { arma.pente = { ...arma.pente, atual: arma.pente.atual - balas }; depois.pente = arma.pente.atual; }
      if (usaCarga) {
        const combate = state.combate;
        if (!kit.cargaAteFimDoTurno) arma.carga = null;
        else if (!arma.carga.disparou) arma.carga = { ...arma.carga, disparou: { rodada: combate ? combate.rodada : null, vez: combate ? combate.vez : null, em: Date.now() } };
        depois.carga = arma.carga;
      }
      if (kit && kit.ferrolho) { arma.ferrolho = true; depois.ferrolho = true; }
      if (modo === 'arremesso') { arma.largada = true; depois.largada = true; }
      const municao = Object.keys(depois).length ? { token: atacante.id, arma: arma.id, antes: estado.pente, carga: estado.carga, ferrolho: estado.ferrolho, largada: estado.largada } : null;
      if (municao) mudancas.armas = { [arma.id]: depois };
      const registro = {
        id: ctx.newId(), cena: scene.id, atacante: atacante.id, atacanteNome: atacante.nome, modo, local,
        arma: { id: arma.id, nome: arma.nome, classe, dano: R.formulaDoDano({ modo, dano: arma.dano, kit, pente, doisCanos }) },
        ataque: rolar(partes), alvos: [], desfazer: [{ token: atacante.id, antes, municao }], prazo: new Date(Date.now() + prazo).toISOString(),
        notas, penalidades, metadeDoSp: usaCarga || (modo === 'arremesso' && R.deArremesso(arma, classe)), bonusDaLesao: kit && kit.classe === 'power' ? R.KIT.bonusPower : 5,
        segundaChance: Boolean(kit && kit.classe === 'smart' && arma.smartMelhorada && arma.distancia),
        autofogoMax: R.autofogoDe(arma, classe), segundoAlvo: segundoAlvo ? segundoAlvo.id : null, ...(golpe ? { golpe } : {}),
        ...(especial ? { municao: arma.tipoMunicao } : {}), ...(especial && especial.inteligente ? { inteligente: true, missil: classe === 'rocketLauncher' } : {}),
        ...(usaCarga ? { atravessa: kit.cargaGrossa ? 'grossa' : 'fina' } : {})
      };
      const giro = alvoPrincipal ? AR.giroEntre(atacante, alvoPrincipal) : null;
      if (giro !== null) atacante.giro = giro;
      registrarAcao(state, scene.id, atacante, { nome: 'Atacar', arma: arma.id, cdt: Number(arma.cdt) || 1 });
      if (modo === 'explosivo') {
        registro.metros = metros;
        registro.dv = R.dvPelaDistancia(regras(), classe, metros);
        // O míssil Inteligente que errou por 4 ou menos tenta de novo (10 + 1d10); a área sai da segunda.
        if (registro.inteligente && registro.dv !== null && R.podeRepetirComInteligente({ modo, ataque: registro.ataque.total, contra: registro.dv, missil: registro.missil })) registro.segunda = rolarInteligente();
        if (registro.dv === null || totalDoAtaque(registro) <= registro.dv) {
          registro.errou = true;
          alvos = [];
        } else {
          // A área: 10 × 10 m em volta do alvo.
          const metade = (R.AREA_EXPLOSIVO / 2) / scene.grade.metros * scene.grade.tamanho;
          alvos = scene.tokens.filter(token => !token.morto && AN.mesmo(scene, alvoPrincipal, token) && Math.abs(token.x - alvoPrincipal.x) <= metade + 0.5 && Math.abs(token.y - alvoPrincipal.y) <= metade + 0.5);
        }
      }
      if (modo === 'cartucho') {
        registro.metros = metros;
        registro.dv = R.DV_CARTUCHO;
        if (!(registro.ataque.total > R.DV_CARTUCHO) && registro.segundaChance && R.temSegundaChance({ ataque: registro.ataque.total, contra: R.DV_CARTUCHO })) registro.segunda = rolarSegundaChance(registro);
        if (totalDoAtaque(registro) > R.DV_CARTUCHO) alvos = daFrente;
        else { registro.errou = true; alvos = []; }
      }
      // Só uma escolha (corpo a corpo, REF abaixo de 8, fogo supressivo): rola já. O escudo humano recebe o tiro no lugar.
      if (escudo && escudo.token) novoAlvo(campaignId, scene, registro, atacante, escudo.token, { escudoDe: alvoPrincipal.nome });
      else if (escudo && escudo.objeto) novoAlvo(campaignId, scene, registro, atacante, alvoPrincipal, { atrasDoCorpo: escudo.objeto.nome });
      else for (const token of alvos) novoAlvo(campaignId, scene, registro, atacante, token);
      if (gasto || municao || mudancas.lesoes) await writeSheet(campaignId, atacante, mudancas);
      const entrada = addEntry(state, {
        tipo: 'ataque', autor: ctx.authorOf(viewer, color), quem: atacante.nome, pendente: true,
        ataque: { atacante: atacante.nome, arma: arma.nome, modo, descricao: R.descreverAtaque(registro), alvos: registro.alvos.map(alvo => ({ nome: alvo.nome })), rolagem: registro.ataque }
      });
      registro.entrada = entrada.id;
      table.pendentes.set(registro.id, registro);
      // O que o efeito no mapa precisa saber (mesa-efeitos.js): para onde foi, a classe de 2077, os dois canos e as balas.
      registro.efeito = { mira: alvoPrincipal ? alvoPrincipal.id : null, classe2077: kit ? kit.classe || null : null, doisCanos, balas };
      if (registro.alvos.every(alvo => alvo.escolha)) {
        broadcast(campaignId, { tokens: true, registro: entrada });
        const concluido = await concluir(campaignId, registro);
        return { resultado: { ataque: registro.id, concluido } };
      }
      armarPrazo(campaignId, registro);
      avisarDefensores(campaignId, registro);
      // O tiro soa já; o que ele fez, só com a defesa.
      registro.soou = true;
      return { tokens: true, registro: entrada, efeito: { fase: 'disparo', registro }, resultado: { ataque: registro.id, concluido: false } };
    } },

    // { ataque, alvo, escolha, sorte, mod }: quem controla o alvo (ou o mestre) decide.
    'ataque.defender': { async run({ viewer, body, campaignId, table }) {
      const registro = table.pendentes.get(String(body.ataque || ''));
      if (!registro) throw fail(404, 'Esse ataque já foi resolvido.');
      const alvo = registro.alvos.find(item => item.token === String(body.alvo || '') && !item.escolha);
      if (!alvo) throw fail(404, 'Esse alvo já se defendeu.');
      if (!controla(viewer, campaignId, registro, alvo)) throw fail(403, 'Esse token não é seu.');
      if (!alvo.opcoes.includes(body.escolha)) throw fail(400, 'Escolha uma das opções.');
      defender(campaignId, registro, alvo, body.escolha, { sorte: body.sorte, mod: body.mod });
      for (const connection of connections.values()) if (connection.campanha === campaignId) sendEvent(connection, 'defesa.fim', { ataque: registro.id, alvo: alvo.token });
      if (registro.alvos.every(item => item.escolha)) await concluir(campaignId, registro);
      return {};
    } },

    // O mestre volta como estava antes de um ataque, de um dano, de um Death Save ou de uma ação da luta (com a bala, a
    // carga, o ferrolho e a arma que saiu da mão).
    'ataque.desfazer': { mestre: true, async run({ state, body, campaignId }) {
      const entrada = state.registro.find(item => item.id === String(body.entrada || ''));
      if (!entrada || !Array.isArray(entrada.desfazer) || entrada.pendente) throw fail(404, 'Nada a desfazer aqui.');
      if (entrada.desfeito) throw fail(409, 'Já foi desfeito.');
      let desenhos = null;
      for (const { token: id, antes, municao, nuvem, cena } of entrada.desfazer) {
        if (nuvem) {
          const scene = sceneById(state, cena);
          if (scene) { scene.desenhos = (scene.desenhos || []).filter(item => item.id !== nuvem); desenhos = cena; }
          continue;
        }
        let token = null;
        for (const scene of state.cenas) token = token || scene.tokens.find(item => item.id === id);
        if (!token) continue;
        voltarAoRetrato(token, antes);
        const mudancas = mudancasDoRetrato(token);
        const arma = municao && (token.armas || []).find(item => item.id === municao.arma);
        if (arma) {
          const volta = {};
          if (arma.pente && municao.antes !== null && municao.antes !== undefined) { arma.pente = { ...arma.pente, atual: municao.antes }; volta.pente = municao.antes; }
          if ('carga' in municao) { arma.carga = municao.carga; volta.carga = municao.carga; }
          if ('ferrolho' in municao) { arma.ferrolho = municao.ferrolho; volta.ferrolho = municao.ferrolho; }
          if ('largada' in municao) {
            if (municao.largada) { arma.largada = true; if (municao.com) arma.com = municao.com; else delete arma.com; } else { delete arma.largada; delete arma.com; }
            Object.assign(volta, { largada: Boolean(municao.largada), com: municao.com || '' });
          }
          if (Object.keys(volta).length) mudancas.armas = { [arma.id]: volta };
        }
        await writeSheet(campaignId, token, mudancas);
      }
      entrada.desfeito = true;
      return { ...(desenhos ? { desenhos } : {}), tokens: true, combate: Boolean(state.combate), registroTroca: entrada };
    } },

    // Dano sem ataque (queda, fogo, um tiro resolvido à mão): { token, expressao ou valor, local, metade, semArmadura }.
    'dano.aplicar': { mestre: true, async run({ state, viewer, body, campaignId, color }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      let dados;
      let total;
      if (body.expressao) {
        const spec = R.lerDados(body.expressao);
        if (!spec || spec.quantos > 20) throw fail(400, 'Use o formato NdM, como 3d6.');
        dados = pool(spec.quantos, spec.faces);
        total = dados.reduce((soma, valor) => soma + valor, 0) + spec.bonus;
      } else {
        total = int(body.valor, 0, 999, 0);
        dados = [];
      }
      const antes = retrato(token);
      const salvo = token.sp;
      if (body.semArmadura) token.sp = null;
      const dano = aplicarDano(token, { dados, total, local: body.local, metadeDoSp: Boolean(body.metade) });
      if (body.semArmadura) token.sp = salvo;
      await writeSheet(campaignId, token, mudancasDoRetrato(token));
      const entrada = addEntry(state, { tipo: 'dano', autor: ctx.authorOf(viewer, color), quem: token.nome, alvoTipo: token.tipo, alvoDono: token.dono || null, dano, desfazer: [{ token: token.id, antes }], ...soQuemVe(campaignId, scene, token) });
      return { tokens: true, registro: entrada };
    } },

    // Death Save: 1d10 + penalidade menor que o BODY; 10 natural falha. Quem controla o token (ou o mestre) rola.
    deathsave: { async run({ state, viewer, body, campaignId, color }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
      if (token.morto) throw fail(400, `${token.nome} já morreu.`);
      if (!token.hp || token.hp.atual >= 1) throw fail(400, `${token.nome} não está Mortalmente Ferido.`);
      const body_ = Number(numerosDe(campaignId, token).stats.BODY) || 0;
      const base = penalidadeDeLesoes((token.lesoes || []).filter(nome => !(token.corrigidas || []).includes(nome)));
      const penalidade = base + (token.deathSave || 0);
      const dado = die(10);
      const vive = R.sobreviveu({ dado, penalidade, body: body_ });
      const antes = retrato(token);
      if (vive) token.deathSave = (token.deathSave || 0) + 1;
      else token.morto = true;
      if (state.combate && state.combate.deathSave === token.id) state.combate.deathSave = null;
      await writeSheet(campaignId, token, mudancasDoRetrato(token));
      const entrada = addEntry(state, { tipo: 'deathsave', autor: ctx.authorOf(viewer, color), quem: token.nome, deathSave: { dado, penalidade, body: body_, vive }, desfazer: [{ token: token.id, antes }], ...soQuemVe(campaignId, scene, token) });
      E.marcar(entrada, { tipo: 'corpo', acao: 'deathsave', cena: scene.id, alvos: [{ token: token.id, resultado: vive ? 'errou' : 'acertou', texto: vive ? ['Resiste', 'defesa'] : ['FLATLINE', 'acerto'] }] });
      return { tokens: true, combate: true, registro: entrada };
    } },
    // Estabilizado (o teste de Primeiros Socorros ou Medicina passou): volta a 1 HP e o Death Save zera.
    estabilizar: { mestre: true, async run({ state, viewer, body, campaignId }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (!token.hp) throw fail(400, 'Este token não tem HP.');
      token.hp = { ...token.hp, atual: Math.max(1, token.hp.atual) };
      token.deathSave = 0;
      await writeSheet(campaignId, token, mudancasDoRetrato(token));
      return { tokens: true, registro: Object.assign(ctx.systemEntry(state, `${token.nome} foi estabilizado (1 HP).`), soQuemVe(campaignId, scene, token)) };
    } },
    // A cobertura (quem controla o token, ou o mestre): { token, material (R.COBERTURAS), espessura: 'grossa' | 'fina' };
    // { token, sair: true } sai. O HP é o do trecho; um tiro que acerta a cobertura tira dele.
    cobertura: { async run({ state, viewer, body, campaignId }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
      if (body.sair) {
        if (!token.cobertura) throw fail(400, `${token.nome} não está em cobertura.`);
        delete token.cobertura;
        return { tokens: true, registro: Object.assign(ctx.systemEntry(state, `${token.nome} sai da cobertura.`), soQuemVe(campaignId, scene, token)) };
      }
      const material = String(body.material || '');
      const espessura = String(body.espessura || '');
      const hp = R.hpDaCobertura(material, espessura);
      if (hp === null) throw fail(400, 'Escolha o material e a espessura da cobertura.');
      if (!hp) throw fail(400, `${R.COBERTURAS[material].nome} ${espessura} não para uma bala: não é cobertura.`);
      token.cobertura = { material, espessura, nome: `${R.COBERTURAS[material].nome} (${espessura})`, hp, max: hp };
      return { tokens: true, registro: Object.assign(ctx.systemEntry(state, `${token.nome} se protege atrás de ${token.cobertura.nome}: ${hp} HP.`), soQuemVe(campaignId, scene, token)) };
    } },
    // Correção rápida ou tratamento de uma lesão: { token (o ferido), lesao (o nome), modo: 'correcao' | 'tratamento',
    // quem (o token de quem trata; sem ele, o próprio ferido), pericia (a da tabela; sem ela, a melhor) }. Quem trata rola
    // TECH + a perícia + 1d10 contra a DV da tabela; o empate falha. O tratamento não é em si mesmo.
    'lesao.tratar': { async run({ state, viewer, body, campaignId, color }) {
      const { scene, token: ferido } = tokenArg(state, viewer, body.token);
      const tratador = body.quem ? tokenArg(state, viewer, body.quem).token : ferido;
      if (!canControl(viewer, tratador)) throw fail(403, 'Trate pelo seu token.');
      const nome = String(body.lesao || '');
      if (!(ferido.lesoes || []).includes(nome)) throw fail(404, `${ferido.nome} não tem essa lesão.`);
      const linha = [...critTables().corpo, ...critTables().cabeca].find(item => item[1] === nome);
      if (!linha) throw fail(400, 'Essa lesão não está na tabela: trate à mão.');
      const modo = body.modo === 'tratamento' ? 'tratamento' : 'correcao';
      const como = R.tratamentoDaLesao(linha);
      const corrigida = (ferido.corrigidas || []).includes(nome);
      if (modo === 'correcao' && !como.correcao.length) throw fail(400, `${nome} não tem correção rápida: só o tratamento.`);
      if (modo === 'correcao' && corrigida) throw fail(400, `${nome} já está corrigida.`);
      if (modo === 'tratamento' && !como.tratamento.length) throw fail(400, `A correção rápida resolve ${nome} de vez.`);
      if (modo === 'tratamento' && tratador === ferido) throw fail(400, 'O tratamento não pode ser em si mesmo.');
      const numeros = numerosDe(campaignId, tratador);
      const opcoes = como[modo].map(opcao => ({ ...opcao, base: numeros.base(opcao.pericia, 'TECH') }));
      const opcao = opcoes.find(item => item.pericia === String(body.pericia || '')) || opcoes.reduce((melhor, item) => (item.base.valor - item.dv > melhor.base.valor - melhor.dv ? item : melhor));
      const teste = rolar([{ rotulo: opcao.base.rotulo, valor: opcao.base.valor }, ...penalidadesDe(tratador)]);
      const passou = R.resistiu(teste.total, opcao.dv);
      const antes = retrato(ferido);
      let resultado;
      if (!passou) resultado = 'Falhou: a lesão continua.';
      else if (modo === 'tratamento' || como.deVez) {
        ferido.lesoes = ferido.lesoes.filter(item => item !== nome);
        if (ferido.corrigidas) { ferido.corrigidas = ferido.corrigidas.filter(item => item !== nome); if (!ferido.corrigidas.length) delete ferido.corrigidas; }
        resultado = modo === 'tratamento' ? 'Tratada: a lesão sai.' : 'Corrigida de vez: a lesão sai.';
      } else {
        ferido.corrigidas = [...(ferido.corrigidas || []), nome];
        resultado = 'Corrigida: o efeito some até o "Voltou" (o fim do dia).';
      }
      if (modo === 'correcao') registrarAcao(state, scene.id, tratador, { nome: 'Correção rápida' });
      if (passou) await writeSheet(campaignId, ferido, mudancasDoRetrato(ferido));
      const entrada = addEntry(state, { tipo: 'tratamento', autor: ctx.authorOf(viewer, color), quem: ferido.nome, tratamento: { modo, lesao: nome, tratador: tratador.nome, pericia: opcao.nome, teste: { ...teste, dv: opcao.dv, passou }, resultado },
        desfazer: [{ token: ferido.id, antes }], ...soQuemVe(campaignId, scene, ferido) });
      return { tokens: true, combate: true, registro: entrada };
    } },
    // A correção rápida acabou (o fim do dia): o efeito da lesão volta. { token, lesao }.
    'lesao.voltou': { async run({ state, viewer, body, campaignId }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
      const nome = String(body.lesao || '');
      if (!(token.corrigidas || []).includes(nome)) throw fail(400, `${nome} não está corrigida.`);
      token.corrigidas = token.corrigidas.filter(item => item !== nome);
      if (!token.corrigidas.length) delete token.corrigidas;
      return { tokens: true, registro: Object.assign(ctx.systemEntry(state, `${token.nome}: o efeito de ${nome} voltou.`), soQuemVe(campaignId, scene, token)) };
    } },
    // Um perigo do ambiente num token (o mestre): { token, perigo (R.PERIGOS), intensidade, metros (a queda) }.
    perigo: { mestre: true, async run({ state, viewer, body, campaignId, color }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      const tipo = String(body.perigo || '');
      const P = Object.hasOwn(R.PERIGOS, tipo) ? R.PERIGOS[tipo] : null;
      if (!P) throw fail(400, 'Perigo desconhecido.');
      const intensidade = String(body.intensidade || '');
      if (tipo === 'afogamento' ? !['folego', 'semAr'].includes(intensidade) : P.intensidades && !(intensidade in P.intensidades)) throw fail(400, 'Escolha a intensidade.');
      if (tipo === 'queda' && !(Number(body.metros) > 0)) throw fail(400, 'Diga de quantos metros caiu.');
      const antes = retrato(token);
      const rodada = state.combate && state.combate.cena === scene.id ? state.combate.rodada : null;
      const { dano, perigo } = aplicarPerigo(campaignId, token, tipo, P.intensidades || tipo === 'afogamento' ? intensidade : '', { metros: body.metros, rodada });
      await writeSheet(campaignId, token, mudancasDoRetrato(token));
      perigo.hp = token.hp ? { antes: antes.hp ? antes.hp.atual : null, depois: token.hp.atual } : null;
      const entrada = addEntry(state, { tipo: 'dano', autor: ctx.authorOf(viewer, color), quem: token.nome, alvoTipo: token.tipo, alvoDono: token.dono || null, ...(dano ? { dano } : {}), perigo,
        desfazer: [{ token: token.id, antes }], ...soQuemVe(campaignId, scene, token) });
      const perda = perigo.hp && perigo.hp.antes !== null ? perigo.hp.antes - perigo.hp.depois : 0;
      const pegou = { fogo: true, eletrocucao: true, radiacao: Boolean(token.radiacao), afogamento: intensidade === 'semAr', queda: perda > 0 }[tipo] ?? Boolean(perigo.teste && !perigo.teste.passou);
      if (pegou) marcarPerigo(entrada, scene, token, tipo === 'afogamento' ? 'semAr' : tipo, perda);
      return { tokens: true, registro: entrada };
    } },
    // Correr (uma Ação): só na vez dele no combate, uma vez por turno; caído, agarrado ou dentro de um veículo não corre.
    correr: { async run({ state, viewer, body, campaignId }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
      const combat = state.combate;
      if (!combat || combat.cena !== scene.id) throw fail(400, 'Correr conta no combate: fora dele, ande o quanto a cena pedir.');
      const daVez = combat.ordem[combat.vez] && combat.ordem[combat.vez].token === token.id;
      if (!daVez) throw fail(400, `Não é a vez de ${token.nome}.`);
      if (token.caido) throw fail(400, `${token.nome} está caído: levante-se antes.`);
      if (token.inconsciente) throw fail(400, `${token.nome} está inconsciente.`);
      if (token.agarrao && token.agarrao.papel === 'agarrado') throw fail(400, `${token.nome} está agarrado e não anda.`);
      if (token.dentro) throw fail(400, `${token.nome} está num veículo.`);
      const turno = combat.turnos || 0;
      if ((combat.correu || {})[token.id] === turno) throw fail(400, `${token.nome} já correu neste turno.`);
      combat.correu = { ...(combat.correu || {}), [token.id]: turno };
      registrarAcao(state, scene.id, token, { nome: 'Correr' });
      const move = Number(numerosDe(campaignId, token).stats.MOVE) || 0;
      const andou = (combat.andou || {})[token.id];
      const metros = andou && andou.turno === turno ? andou.metros : 0;
      const texto = `${token.nome} corre (gasta a Ação): anda até ${R.metrosCorrendo(move)} m neste turno (MOVE ${move} × 4)${metros ? `; já andou ${metros} m` : ''}.`;
      return { combate: true, registro: Object.assign(ctx.systemEntry(state, texto), soQuemVe(campaignId, scene, token)) };
    } },
    // Encerrar um efeito: { token, efeito: 'fogo' | 'sono' | 'flashbang' | 'gas' | 'emp' }. Apagar o fogo é uma Ação de
    // quem queima (o dono ou o mestre); acordar quem dorme, a Ação de outra pessoa (o mestre, ou quem controla outro token
    // da cena); os outros, o mestre (o prazo passou fora do combate, o efeito foi tratado).
    'efeito.encerrar': { async run({ state, viewer, body, campaignId }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      const id = String(body.efeito || '');
      if (id === 'fogo') {
        if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
        if (!token.fogo) throw fail(400, `${token.nome} não está pegando fogo.`);
        delete token.fogo;
        registrarAcao(state, scene.id, token, { nome: 'Apagar o fogo' });
        return { tokens: true, combate: true, registro: Object.assign(ctx.systemEntry(state, `${token.nome} apaga o fogo (uma Ação).`), soQuemVe(campaignId, scene, token)) };
      }
      if (R.PERIGOS_QUE_FICAM[id]) {
        if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
        if (!token[id]) throw fail(400, `${token.nome} não está com ${R.PERIGOS_QUE_FICAM[id].nome}.`);
        delete token[id];
        return { tokens: true, registro: Object.assign(ctx.systemEntry(state, `${token.nome}: ${R.PERIGOS_QUE_FICAM[id].botao.toLowerCase()}.`), soQuemVe(campaignId, scene, token)) };
      }
      if (!R.EFEITOS[id]) throw fail(400, 'Efeito desconhecido.');
      if (!(token.efeitos || []).some(efeito => efeito.id === id)) throw fail(400, `${token.nome} não está com ${R.EFEITOS[id].nome}.`);
      if (!isGm(viewer)) {
        const outro = id === 'sono' && scene.tokens.some(item => item !== token && canControl(viewer, item));
        if (!outro) throw fail(403, id === 'sono' ? 'Acorda quem tem outro token na cena (uma Ação), ou o mestre.' : 'Só o mestre encerra esse efeito.');
      }
      encerrarEfeito(token, id);
      await writeSheet(campaignId, token, mudancasDoRetrato(token));
      const texto = id === 'sono' ? `${token.nome} acorda (continua caído).` : `${R.EFEITOS[id].nome}: o efeito em ${token.nome} acabou.`;
      return { tokens: true, registro: Object.assign(ctx.systemEntry(state, texto), soQuemVe(campaignId, scene, token)) };
    } },
    // O mestre marca ou tira: morto, suprimido, caído, inconsciente.
    'token.estado': { mestre: true, async run({ state, viewer, body, campaignId }) {
      const { token } = tokenArg(state, viewer, body.token);
      if (body.morto !== undefined) token.morto = Boolean(body.morto);
      if (body.suprimido === false) token.suprimido = null;
      for (const campo of ['caido', 'inconsciente']) {
        if (body[campo] === undefined) continue;
        if (body[campo]) token[campo] = true; else delete token[campo];
      }
      await writeSheet(campaignId, token, mudancasDoRetrato(token));
      return { tokens: true, combate: Boolean(state.combate) };
    } },
    // Recarregar. O personagem usa a munição da ficha: a caixa diminui, e ele escolhe qual (municao: o id da caixa; trocar
    // devolve o que estava no pente). O NPC e o token livre não contam bala.
    'arma.recarregar': { async run({ state, viewer, body, campaignId }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
      const arma = (token.armas || []).find(item => item.id === String(body.arma || ''));
      if (!arma || !arma.pente) throw fail(400, 'Essa arma não tem pente.');
      registrarAcao(state, scene.id, token, { nome: 'Recarregar' });
      if (token.tipo === 'pj' && ctx.recarregar) {
        const feito = await ctx.recarregar(campaignId, token.personagem, arma.id, String(body.municao || ''));
        return { tokens: true, fichas: true, resultado: feito, recarga: recargaDe(scene, token, arma) };
      }
      arma.pente = { ...arma.pente, atual: arma.pente.max };
      await writeSheet(campaignId, token, { armas: { [arma.id]: { pente: arma.pente.atual } } });
      return { tokens: true };
    } },
    // A arma Tech: carregar (gasta a Ação de Movimento; a Burya, não) ou descarregar. A carga dura até disparar ou 20
    // rodadas. O registro conta para todos só a do personagem (a do NPC escondido não vaza).
    'arma.carregar': { async run({ state, viewer, body, campaignId }) {
      const { token, arma } = armaDoToken(state, viewer, body);
      if (!arma.kit || arma.kit.classe !== 'tech') throw fail(400, `${arma.nome} não é uma arma Tech.`);
      const combate = state.combate;
      arma.carga = R.cargaValida(arma.carga, combate) ? null
        : { combate: combate ? combate.id || null : null, rodada: combate ? combate.rodada : null, vez: combate ? combate.vez : null, disparou: null };
      await writeSheet(campaignId, token, { armas: { [arma.id]: { carga: arma.carga } } });
      if (token.tipo !== 'pj') return { tokens: true };
      const texto = arma.carga
        ? `${token.nome} carrega ${arma.nome} (${arma.kit.cargaSemMovimento ? 'sem gastar a Ação de Movimento' : 'gasta a Ação de Movimento'}): o próximo ataque ignora metade do SP e atravessa cobertura ${arma.kit.cargaGrossa ? 'fina e grossa' : 'fina'}.`
        : `${token.nome} descarrega ${arma.nome}.`;
      return { tokens: true, registro: ctx.systemEntry(state, texto) };
    } },
    // O ferrolho manejado (gastou a Ação): a arma volta a atirar.
    'arma.ferrolho': { async run({ state, viewer, body, campaignId }) {
      const { token, arma } = armaDoToken(state, viewer, body);
      if (!arma.ferrolho) throw fail(400, `${arma.nome} já está pronta para atirar.`);
      arma.ferrolho = false;
      await writeSheet(campaignId, token, { armas: { [arma.id]: { ferrolho: false } } });
      return { tokens: true };
    } },
    // Pegar a arma que saiu da mão (a arremessada, a que caiu no desarme): uma Ação. A que ficou com outro, o mestre devolve.
    'arma.pegar': { async run({ state, viewer, body, campaignId }) {
      const { token, arma } = armaDoToken(state, viewer, body);
      if (!arma.largada) throw fail(400, `${arma.nome} já está na mão.`);
      if (arma.com && !isGm(viewer)) throw fail(403, `${arma.nome} está com ${arma.com}: o mestre devolve.`);
      delete arma.largada;
      delete arma.com;
      await writeSheet(campaignId, token, { armas: { [arma.id]: { largada: false, com: '' } } });
      return { tokens: true };
    } },
    // A coronha retrátil (a Dian): recolhida, dá para esconder a arma, e o ataque tem −1.
    'arma.coronha': { async run({ state, viewer, body, campaignId }) {
      const { token, arma } = armaDoToken(state, viewer, body);
      if (!arma.kit || !arma.kit.coronhaRetratil) throw fail(400, `${arma.nome} não tem coronha retrátil.`);
      arma.coronha = !arma.coronha;
      await writeSheet(campaignId, token, { armas: { [arma.id]: { coronha: arma.coronha } } });
      return { tokens: true };
    } }
  };

  // No começo da vez de alguém: o Suprimido de quem acabou a vez sai; o Mortalmente Ferido precisa do Death Save. E as
  // munições: quem acabou a vez pegando fogo perde 2 direto no HP; os efeitos que chegaram ao fim nesta rodada acabam.
  // Devolve o que vai para as fichas e para o registro: { escritas: [[token, mudanças]], textos: [[token, texto]] }.
  function aoPassarAVez(state, anterior) {
    const combat = state.combate;
    const feito = { escritas: [], textos: [] };
    if (!combat) return feito;
    const scene = sceneById(state, combat.cena);
    const achar = id => scene && scene.tokens.find(item => item.id === id);
    const saiu = anterior && achar(anterior);
    if (saiu && saiu.suprimido && (saiu.suprimido.desde || 0) < (combat.inicioDaVez || 0)) saiu.suprimido = null;
    if (saiu && saiu.fogo && !saiu.morto && saiu.hp) {
      const antes = saiu.hp.atual;
      saiu.hp = { ...saiu.hp, atual: antes - (saiu.fogo.dano || R.FOGO_POR_TURNO) };
      const acordou = acordar(saiu);
      feito.escritas.push([saiu, mudancasDoRetrato(saiu)]);
      feito.textos.push([saiu, `${saiu.nome} queima: ${antes - saiu.hp.atual} direto no HP. Apagar o fogo é uma Ação.${acordou ? ' Acordou.' : ''}`, { antes, depois: saiu.hp.atual }, 'fogo']);
    }
    if (saiu && saiu.radiacao && !saiu.morto && saiu.hp) {
      const hp = direto(saiu, saiu.radiacao.dano || 0);
      feito.escritas.push([saiu, mudancasDoRetrato(saiu)]);
      feito.textos.push([saiu, `Radiação: ${saiu.nome} perde ${hp.antes - hp.depois} direto no HP, enquanto estiver na zona.${hp.acordou ? ' Acordou.' : ''}`, hp, 'radiacao']);
    }
    if (saiu && saiu.eletrocucao && !saiu.morto && saiu.hp) {
      const dano = danoDoAmbiente(saiu, 6);
      feito.escritas.push([saiu, mudancasDoRetrato(saiu)]);
      feito.textos.push([saiu, `Eletrocução: ${saiu.nome} leva ${dano.total} − SP ${dano.spEfetivo} → −${dano.perda} HP, até se afastar da fonte.${dano.acordou ? ' Acordou.' : ''}`, dano.hp, 'eletrocucao']);
    }
    // O MOVE a menos dos quickhacks do Neuroport (token.penalidadesNet com a rodada em que acaba).
    for (const token of (scene && scene.tokens) || []) {
      const vencidas = (token.penalidadesNet || []).filter(item => R.efeitoAcabou(item, combat.rodada));
      if (!vencidas.length) continue;
      token.penalidadesNet = token.penalidadesNet.filter(item => !vencidas.includes(item));
      if (!token.penalidadesNet.length) delete token.penalidadesNet;
      feito.textos.push([token, `${token.nome}: ${vencidas.map(item => item.nome).join(' e ')} ${vencidas.length > 1 ? 'acabaram' : 'acabou'} (60 segundos).`]);
    }
    for (const token of (scene && scene.tokens) || []) {
      const acabaram = (token.efeitos || []).filter(efeito => R.efeitoAcabou(efeito, combat.rodada));
      if (!acabaram.length) continue;
      for (const efeito of acabaram) encerrarEfeito(token, efeito.id);
      feito.escritas.push([token, mudancasDoRetrato(token)]);
      feito.textos.push([token, `${token.nome}: ${acabaram.map(efeito => R.EFEITOS[efeito.id].nome).join(' e ')} ${acabaram.length > 1 ? 'acabaram' : 'acabou'} (1 minuto).`]);
    }
    // A fumaça que chegou ao fim.
    if (scene && (scene.desenhos || []).some(item => item.nuvem && R.efeitoAcabou(item, combat.rodada))) {
      scene.desenhos = scene.desenhos.filter(item => !(item.nuvem && R.efeitoAcabou(item, combat.rodada)));
      feito.desenhos = scene.id;
    }
    combat.turnos = (combat.turnos || 0) + 1;
    combat.inicioDaVez = combat.turnos;
    const atual = combat.ordem[combat.vez] && achar(combat.ordem[combat.vez].token);
    // Sem ar: o BODY direto no HP no começo da vez (antes do Death Save).
    if (atual && atual.semAr && !atual.morto && atual.hp) {
      const hp = direto(atual, atual.semAr.dano || 0);
      feito.escritas.push([atual, mudancasDoRetrato(atual)]);
      feito.textos.push([atual, `Sem ar: ${atual.nome} perde ${hp.antes - hp.depois} direto no HP, até respirar.`, hp, 'semAr']);
    }
    combat.deathSave = atual && atual.hp && atual.hp.atual < 1 && !atual.morto ? atual.id : null;
    // A vez de cada um (o "desde o seu último turno" da Contra-queda): o turno em que a de agora e a anterior começaram.
    if (atual) {
      combat.ultimaVez = combat.ultimaVez || {};
      combat.vezAnterior = combat.vezAnterior || {};
      if (Number.isFinite(combat.ultimaVez[atual.id])) combat.vezAnterior[atual.id] = combat.ultimaVez[atual.id];
      combat.ultimaVez[atual.id] = combat.turnos;
    }
    return feito;
  }
  // O token andou no combate da cena (a Voadora pede 4 m neste turno): soma na vez de agora.
  function registrarPasso(state, sceneId, token, metros) {
    const combat = state.combate;
    if (!combat || combat.cena !== sceneId || !metros) return;
    const antes = (combat.andou || {})[token.id];
    const turno = combat.turnos || 0;
    combat.andou = { ...(combat.andou || {}), [token.id]: { turno, metros: Math.round(((antes && antes.turno === turno ? antes.metros : 0) + metros) * 10) / 10 } };
  }
  // Na volta do servidor, ataque que ficou pela metade não continua: o cartão diz que foi cancelado.
  function cancelarPendentes(state) {
    for (const entrada of state.registro) if (entrada.pendente) Object.assign(entrada, { pendente: false, cancelado: true });
  }
  // O que a luta (mesa-luta.js) usa daqui: os números de quem rola, o teste, as penalidades, a Sorte, a distância, o
  // retrato para o desfazer, as lesões, as formas de Artes Marciais e o requisito dos movimentos.
  const ajuda = { numerosDe, rolar, penalidadesDe, gastarSorte, direto, distancia, retrato, mudancasDoRetrato, nomeDaLesao, formasDe, armasDeArtesMarciais, conferirRequisito, movimentosDoToken };
  // Depois de passar a vez: grava nas fichas o que o fogo e o fim dos efeitos mudaram e manda o registro de cada um (só a
  // quem vê o token).
  async function depoisDaVez(state, campaignId, feito) {
    if (!feito) return;
    const scene = state.combate && sceneById(state, state.combate.cena);
    if (feito.desenhos) broadcast(campaignId, { desenhos: feito.desenhos });
    for (const [token, mudancas] of feito.escritas) await writeSheet(campaignId, token, mudancas);
    // O HP vai à parte (hp: { antes, depois }): o servidor só o manda a quem vê o HP do token (o do NPC, só o mestre).
    for (const [token, texto, hp, perigo] of feito.textos) {
      const doHp = hp && hp.antes !== null && hp.antes !== undefined ? { hp: { antes: hp.antes, depois: hp.depois }, alvoTipo: token.tipo, alvoDono: token.dono || null } : {};
      const cartao = Object.assign(ctx.systemEntry(state, texto), doHp, scene ? soQuemVe(campaignId, scene, token) : {});
      if (perigo && scene) marcarPerigo(cartao, scene, token, perigo, hp.antes - hp.depois);
      broadcast(campaignId, { tokens: true, registro: cartao });
    }
  }

  return { operations, perguntasPara, aoPassarAVez, depoisDaVez, turnoDaVez, cancelarPendentes, registrarPasso, ajuda };
};

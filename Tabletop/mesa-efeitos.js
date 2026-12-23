// Os efeitos do combate no mapa (M28, onda 1): o tiro, a explosão e o golpe, com o som. A regra do que aparece e quando é
// a do sistema do Foundry 14 (foundry-sistema/scripts/regras-coreografia.mjs, e os sons em regras-sons.mjs e
// efeitos/sons/): a mesma fonte para os dois. Aqui fica a ponte, a mesma no servidor e no navegador:
//   · dadosPara: o que cada pessoa recebe de um ataque (o servidor: mesa-efeitos-servidor.js). O token que ela não vê não
//     sai do servidor, nem o lugar dele: sem ver quem atirou, chega só o impacto em quem ela vê;
//   · eventoDe: esses dados no evento que a coreografia entende (o navegador: mesa-efeitos-tela.js);
//   · colidir: a primeira parede no caminho de uma bala que errou.
// Nada aqui muda o combate: o ataque já está resolvido quando o efeito sai.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.mesaEfeitos = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  // As armas que não parecem com a classe delas, pelo nome (a ficha da mesa não guarda o cyberware de origem).
  const PELO_NOME = [
    [/mantis/i, 'mantis'], [/monowire|slice.?n.?dice/i, 'chicote'], [/gorilla|gorila|big knucks/i, 'gorilla'],
    [/wolver|ripper|scratcher/i, 'garra'], [/lan[çc]a-chamas|flamethrower/i, 'lanca-chamas'], [/molotov/i, 'molotov']
  ];
  const perfilPeloNome = nome => (PELO_NOME.find(([padrao]) => padrao.test(nome || '')) || [])[1] || null;
  // A classe da mesa no tipo de arma do Foundry (só as duas que a mesa monta têm outro nome).
  const TIPO = { briga: 'unarmed', artesMarciais: 'martialArts' };
  // O modo da mesa no modo da coreografia: o mirado é um tiro; os golpes das Artes Marciais, corpo a corpo.
  const MODO = { mirado: 'tiro', quebraOssos: 'corpo', pontoDePressao: 'corpo', voadora: 'corpo' };

  // O que aconteceu com um alvo, sem o HP (só quanto perdeu, que o cartão já diz a todos).
  function resultadoDe(registro, alvo) {
    if (registro.modo === 'supressivo') return alvo.acertou ? 'suprimido' : 'firme';
    if (alvo.acertou) return 'acertou';
    if (alvo.escolha === 'esquivar') return 'esquivou';
    return alvo.dv === null && !['corpo', 'explosivo', 'cartucho'].includes(MODO[registro.modo] || registro.modo) ? 'fora' : 'errou';
  }
  function danoDe(alvo) {
    const { dano, efeito } = alvo;
    if (dano) {
      const hp = dano.hp || {};
      return { perdeu: Math.max(0, dano.perda || 0), lesoes: (dano.lesoes || []).length, ablado: dano.ablacao || 0, ...(hp.antes >= 1 && hp.depois < 1 ? { mortal: true } : {}), ...(dano.fogo ? { fogo: true } : {}) };
    }
    if (alvo.cobertura) return { perdeu: 0, lesoes: 0, ablado: 0, cobertura: true };
    if (alvo.escudo) return { perdeu: 0, lesoes: 0, ablado: 0, escudo: true };
    if (efeito && efeito.direto) {
      const hp = efeito.direto.hp || {};
      return { perdeu: efeito.direto.total, lesoes: 0, ablado: 0, ...(hp.antes >= 1 && hp.depois < 1 ? { mortal: true } : {}) };
    }
    return null;
  }
  // registro: o ataque (mesa-combate.js); fase: 'disparo' (o tiro saiu e o alvo ainda decide) ou 'desfecho'; lugarDe(id):
  // { x, y, tamanho } do token que esta pessoa vê, ou null. null: nada para ela.
  function dadosPara(registro, { fase, lugarDe, areaEm = 10 }) {
    const { arma, efeito: extra = {} } = registro;
    const lugar = id => { const p = id && lugarDe(id); return p ? { token: id, x: Math.round(p.x), y: Math.round(p.y), tamanho: p.tamanho || 1 } : null; };
    const origem = lugar(registro.atacante);
    const mira = lugar(extra.mira);
    let alvos = [];
    if (fase === 'desfecho') {
      alvos = registro.alvos.map(alvo => {
        const onde = lugar(alvo.token);
        if (!onde) return null;
        const dano = danoDe(alvo);
        return {
          ...onde, resultado: resultadoDe(registro, alvo), ...(dano ? { dano } : {}), ...(alvo.multiplicador ? { multiplicador: alvo.multiplicador } : {}),
          ...(alvo.segundaChance || alvo.redirecionado ? { segunda: true } : {}), ...(alvo.derrubado ? { derrubado: true } : {}),
          ...(alvo.efeito ? { efeito: alvo.efeito.imune ? 'Imune' : alvo.efeito.teste && alvo.efeito.teste.passou ? 'Resistiu' : alvo.efeito.municao } : {}),
          ...(alvo.efeito && !alvo.efeito.imune ? { resistiu: Boolean(alvo.efeito.teste && alvo.efeito.teste.passou) } : {})
        };
      }).filter(Boolean);
    }
    // O disparo, a granada e o cartucho que erraram não têm alvo no registro: a mira diz para onde foi.
    if (!alvos.length && mira && (fase === 'disparo' || registro.errou)) alvos = [{ ...mira, resultado: 'errou', soMira: true }];
    if (!origem && (fase === 'disparo' || !alvos.length)) return null;
    return {
      id: registro.id, cena: registro.cena, fase, modo: MODO[registro.modo] || registro.modo,
      arma: { tipo: TIPO[arma.classe] || arma.classe, perfil: perfilPeloNome(arma.nome), classe2077: extra.classe2077 || null, municao: registro.municao || null, doisCanos: Boolean(extra.doisCanos) },
      balas: extra.balas || null, origem, alvos, ...(fase === 'desfecho' && registro.soou ? { soou: true } : {}),
      area: fase === 'desfecho' && registro.modo === 'explosivo' && !registro.errou && mira ? { x: mira.x, y: mira.y, lado: areaEm } : null
    };
  }

  // ---------------- Os outros efeitos (a onda 2) ----------------
  // O que não é ataque anda junto do cartão do chat: quem cria o cartão marca nele o efeito, e só quem recebe o cartão o vê
  // (o quickhack que o alvo não percebeu não o avisa). A marca fica só na memória: { tipo, acao, cena, origem, alvos: [{
  // token, resultado, derrubado, texto: [texto, estilo] }], arma }.
  const marcas = new WeakMap();
  const marcar = (cartao, efeito) => { if (cartao && efeito) marcas.set(cartao, efeito); return cartao; };
  const marcaDe = cartao => marcas.get(cartao) || null;
  // Os cartões da luta (mesa-luta.js): a ação e o resultado dizem o efeito. Soltar e levantar não têm.
  const NA_LUTA = {
    agarrar: { agarrou: { certo: true, texto: ['Agarrado!', 'acerto'] }, resistiu: { texto: ['Resistiu', 'defesa'] } },
    escapar: { escapou: { texto: ['Escapou!', 'defesa'], quem: true }, segurou: { texto: ['Seguro', 'erro'], quem: true } },
    estrangular: { estrangulou: { certo: true }, desmaiou: { certo: true, texto: ['Desmaiou', 'acerto'] } },
    derrubar: { derrubou: { certo: true, derrubado: true }, desmaiou: { certo: true, derrubado: true, texto: ['Desmaiou', 'acerto'] } },
    contraQueda: { passou: { certo: true, derrubado: true, texto: ['Derrubado!', 'acerto'] } },
    apertoDeFerro: { passou: { certo: true, texto: ['Aperto de ferro', 'acerto'] } },
    escapeDeAgarrao: { passou: { texto: ['Escapou!', 'defesa'], quem: true } }
  };
  function daLuta({ cena, acao, resultado, quem, alvo }) {
    const como = (NA_LUTA[acao] || {})[resultado];
    const em = como && (como.quem ? quem : alvo);
    if (!em) return null;
    return { tipo: 'agarrao', acao, cena, origem: como.quem ? null : quem.id, alvos: [{ token: em.id, resultado: como.certo ? 'acertou' : 'errou', ...(como.derrubado ? { derrubado: true } : {}), ...(como.texto ? { texto: como.texto } : {}) }] };
  }
  // O que esta pessoa recebe: os tokens que vê, com o lugar. null: nada para ela.
  function dadosDoOutro(efeito, { id, lugarDe }) {
    const lugar = token => { const p = token && lugarDe(token); return p ? { token, x: Math.round(p.x), y: Math.round(p.y), tamanho: p.tamanho || 1 } : null; };
    const origem = lugar(efeito.origem);
    const alvos = (efeito.alvos || []).map(alvo => { const onde = lugar(alvo.token); return onde ? { ...alvo, ...onde } : null; }).filter(Boolean);
    if (efeito.alvos && efeito.alvos.length ? !alvos.length : !origem) return null;
    return { id, cena: efeito.cena, tipo: efeito.tipo, acao: efeito.acao || null, fase: 'desfecho', origem, alvos, area: null, ...(efeito.arma ? { arma: efeito.arma } : {}) };
  }
  function eventoDoOutro(dados, C) {
    const perfil = dados.arma ? C.perfilDaArma({ tipo: TIPO[dados.arma] || dados.arma }) : null;
    return {
      v: C.VERSAO_DO_EVENTO, id: dados.id, tipo: dados.tipo, fase: 'desfecho', cena: 'mesa', origem: dados.origem ? { ...dados.origem, rotacao: 0 } : null,
      arma: { perfil: perfil ? perfil.chave : C.PERFIL_PADRAO, tipo: dados.arma || null, classe2077: null, municao: null, doisCanos: false }, modo: null, balas: null, area: null, queda: null,
      alvos: dados.alvos.map(alvo => ({ token: alvo.token, x: alvo.x, y: alvo.y, tamanho: alvo.tamanho, resultado: alvo.resultado, dano: null, estados: { derrubado: Boolean(alvo.derrubado) }, municao: null })),
      texto: dados.alvos.filter(alvo => alvo.texto).map(alvo => ({ token: alvo.token, texto: alvo.texto[0], estilo: alvo.texto[1] }))
    };
  }
  // O que a coreografia do sistema ainda não tem (os perigos do ambiente, o som do quickhack, do agarrão e da queda), nos
  // mesmos passos e com os mesmos sons dela. parte: quanto do volume.
  const DO_PERIGO = {
    fogo: [['chamas', 'chamas.token', 900], ['som', 'tiro.lanca-chamas', 400, 0.5]],
    eletrocucao: [['faisca', 'faisca.emp', 300], ['glitch', 'glitch.padrao', 450], ['som', 'explosao.emp', 400, 0.5]],
    queda: [['tomba', '', 400], ['tremor', '', 200], ['som', 'impacto.contundente', 300]],
    semAr: [['anel', 'anel.sem-ar', 700], ['som', 'corpo.batimento', 600]],
    veneno: [['anel', 'anel.veneno', 700]],
    droga: [['anel', 'anel.veneno', 700]],
    radiacao: [['anel', 'anel.radiacao', 700]]
  };
  function extrasDo(dados) {
    const passos = [];
    for (const alvo of dados.alvos) {
      const novo = (t, passo, chave, duracao, parte) => passos.push({ t, passo, duracao, token: alvo.token, para: { x: alvo.x, y: alvo.y }, ...(chave ? { chave } : {}), ...(parte ? { parte } : {}) });
      if (dados.tipo === 'perigo') for (const [passo, chave, duracao, parte] of DO_PERIGO[dados.acao] || []) novo(0, passo, chave, duracao, parte);
      if (dados.tipo === 'quickhack' && alvo.resultado === 'acertou') novo(0, 'som', 'glitch.padrao', 400);
      if (dados.tipo === 'net' && alvo.resultado === 'acertou') novo(0, 'som', 'glitch.padrao', 400, 0.7);
      if (dados.tipo === 'agarrao' && alvo.resultado === 'acertou') novo(alvo.derrubado ? 260 : 200, 'som', alvo.derrubado ? 'impacto.contundente' : 'golpe.soco', 200, alvo.derrubado ? 0 : 0.6);
    }
    return passos;
  }

  // O texto que sobe do alvo.
  function textoDo(alvo, C) {
    if (alvo.soMira) return null;
    if (alvo.dano && alvo.dano.cobertura) return { texto: 'Na cobertura', estilo: 'defesa' };
    if (alvo.dano) return C.textoNoToken({ resultado: alvo.resultado, dano: { hpAntes: alvo.dano.perdeu, hpDepois: 0, lesoes: Array(alvo.dano.lesoes).fill(''), escudo: Boolean(alvo.dano.escudo) } });
    if (alvo.efeito) return { texto: alvo.efeito, estilo: alvo.resistiu === false ? 'acerto' : 'defesa' };
    return C.textoNoToken({ resultado: alvo.resultado });
  }
  // C: a coreografia (regras-coreografia.mjs) e o textoNoToken (regras.mjs), que o navegador carregou.
  function eventoDe(dados, C) {
    const { arma } = dados;
    // O tipo da munição só importa na arma de arremesso que explode (a granada, e não a faca).
    const municao = arma.municao || dados.modo === 'explosivo' ? { tipo: dados.modo === 'explosivo' ? 'grenade' : '', efeito: arma.municao || '' } : null;
    const perfil = C.perfilDaArma({ tipo: arma.tipo, doItem: arma.perfil, municao, classe2077: arma.classe2077 });
    return {
      v: C.VERSAO_DO_EVENTO, id: dados.id, tipo: 'ataque', fase: dados.fase, cena: 'mesa',
      origem: dados.origem ? { ...dados.origem, rotacao: 0 } : null,
      arma: { perfil: perfil ? perfil.chave : C.PERFIL_PADRAO, tipo: arma.tipo, classe2077: arma.classe2077, municao, doisCanos: arma.doisCanos },
      modo: C.MODOS_DO_EFEITO.includes(dados.modo) ? dados.modo : 'tiro', arremesso: dados.modo === 'arremesso', balas: dados.balas, area: dados.area, queda: null,
      alvos: dados.alvos.map(alvo => {
        const d = alvo.dano;
        return {
          token: alvo.token, x: alvo.x, y: alvo.y, tamanho: alvo.tamanho, resultado: alvo.resultado, segunda: Boolean(alvo.segunda), multiplicador: alvo.multiplicador || null,
          dano: d ? { perdeu: d.perdeu, passou: d.perdeu > 0, critico: d.lesoes > 0, lesoes: d.lesoes, escudo: Boolean(d.escudo || d.cobertura), estase: false, ablado: d.ablado, veicular: false } : null,
          estados: { mortal: Boolean(d && d.mortal), derrubado: Boolean(alvo.derrubado), fogo: Boolean(d && d.fogo), suprimido: alvo.resultado === 'suprimido' },
          municao: arma.municao ? { efeito: arma.municao, resistiu: alvo.resistiu ?? null } : null
        };
      }),
      texto: dados.alvos.map(alvo => { const texto = textoDo(alvo, C); return texto ? { token: alvo.token, ...texto } : null; }).filter(Boolean)
    };
  }

  // O ponto da primeira parede entre de e ate ({ x, y }), ou null. paredes: as que seguram a bala, [{ c: [x1, y1, x2, y2] }].
  function colidir(paredes, de, ate) {
    const rx = ate.x - de.x;
    const ry = ate.y - de.y;
    let melhor = null;
    for (const { c } of paredes) {
      const sx = c[2] - c[0];
      const sy = c[3] - c[1];
      const divisor = rx * sy - ry * sx;
      if (!divisor) continue;
      const t = ((c[0] - de.x) * sy - (c[1] - de.y) * sx) / divisor;
      const u = ((c[0] - de.x) * ry - (c[1] - de.y) * rx) / divisor;
      if (t > 0 && t <= 1 && u >= 0 && u <= 1 && (melhor === null || t < melhor)) melhor = t;
    }
    return melhor === null ? null : { x: de.x + rx * melhor, y: de.y + ry * melhor };
  }

  return { dadosPara, eventoDe, colidir, perfilPeloNome, marcar, marcaDe, daLuta, dadosDoOutro, eventoDoOutro, extrasDo, DO_PERIGO };
});

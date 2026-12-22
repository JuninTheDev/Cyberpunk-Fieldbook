// Os gestos da mesa, no servidor: vários tokens de uma vez (mover, esconder, travar, apagar, copiar, pôr no combate), várias
// coisas de uma camada (o grupo do Construir: mover e apagar), as condições ligadas à mão, desfazer a última ação no mapa
// (guardado com a mesa), a pausa do jogo e a ordem, as fixadas, as pastas e a miniatura das cenas.
// Entra em MODULOS (mesa-api.js). Cada token passa pela mesma conferência da operação de um só (a parede, o dono, o
// agarrão): o jogador não ganha nada por mandar uma lista.
const crypto = require('crypto');
const MC = require('./mesa-condicoes');

// O nome de mais um token igual: "Guarda-costas", "Guarda-costas 2", "Guarda-costas 3"… Conta do maior número que está
// na cena: apagar um do meio não repete nome.
function nomeNumerado(tokens, nome) {
  const base = String(nome || '').trim().slice(0, 36).trim();
  let maior = 0;
  for (const token of tokens) {
    const outro = String(token.nome || '');
    if (outro === base) maior = Math.max(maior, 1);
    const numero = outro.startsWith(`${base} `) && /^\d{1,3}$/.exec(outro.slice(base.length + 1));
    if (numero) maior = Math.max(maior, Number(numero[0]));
  }
  return maior ? `${base} ${maior + 1}` : base;
}

const MAX_DE_UMA_VEZ = 200;
const MAX_DESFAZER = 30;
// O que o jogo em pausa segura (o ataque e a rolagem, não: é como no Foundry).
const PARADAS_NA_PAUSA = new Set(['token.mover', 'tokens.mover', 'veiculo.embarcar', 'veiculo.descer', 'porta']);
const PARADAS_NO_TRAVADO = new Set(['token.mover', 'veiculo.embarcar', 'veiculo.descer']);

// O desfazer: a lista da cena que cada família de operação muda. As outras operações não entram.
const LISTAS = { token: 'tokens', tokens: 'tokens', veiculo: 'tokens', parede: 'paredes', luz: 'luzes', tile: 'tiles', desenho: 'desenhos', nota: 'notas', regiao: 'regioes', som: 'sons' };
// A NET tem muitas operações: só as do ponto de acesso mudam o mapa.
const LISTAS_DA_OPERACAO = { 'net.ponto.criar': 'pontosNet', 'net.ponto.editar': 'pontosNet', 'net.ponto.apagar': 'pontosNet' };
const SEM_DESFAZER = new Set(['token.ficha', 'token.estado', 'nota.mostrar', 'tokens.combate']);
// A névoa não é uma lista: o desfazer guarda o que ela era (ou, na pincelada, quantos traços tinha).
const NEVOA = { 'nevoa.traco': 'pintar a névoa', 'nevoa.tudo': 'revelar tudo', 'nevoa.limpar': 'cobrir tudo', 'nevoa.ligar': 'ligar ou desligar a névoa' };
// As camadas do grupo do Construir (camada.mover e camada.apagar), e a operação de cada coisa delas.
const CAMADAS = { paredes: 'parede', luzes: 'luz', tiles: 'tile', notas: 'nota', regioes: 'regiao', desenhos: 'desenho', sons: 'som' };
// Do token, só o que é do mapa: o HP, a armadura e a munição não voltam por aqui (o cartão do ataque tem o desfazer dele).
const CAMPOS_DO_TOKEN = ['nome', 'x', 'y', 'dentro', 'veiculo', 'escondido', 'travado', 'virado', 'tamanho', 'cor', 'midia', 'notas', 'alcance', 'luz', 'condicoes'];
const NOME_DA_LISTA = { tokens: ['token', 'tokens'], paredes: ['parede', 'paredes'], luzes: ['luz', 'luzes'], tiles: ['tile', 'tiles'], desenhos: ['desenho', 'desenhos'], notas: ['nota', 'notas'], regioes: ['região', 'regiões'], sons: ['som', 'sons'], pontosNet: ['ponto de acesso', 'pontos de acesso'] };
const marcaDa = valor => crypto.createHash('sha1').update(JSON.stringify(valor ?? null)).digest('base64');

module.exports = function createGestos(ctx) {
  const { fail, int, line, isGm, canControl, tokenArg, sceneArg, naCena, sceneById, sceneIdOf, newId, sendEvent, operacoes, combate: ordemDoCombate } = ctx;
  const rodar = (tipo, contexto, body) => operacoes()[tipo].run({ ...contexto, body });

  // ---------------- A pausa e o token travado ----------------
  function conferirParado(viewer, state, id) {
    if (isGm(viewer)) return;
    if (state.pausa) throw fail(409, 'O jogo está em pausa.');
    for (const scene of state.cenas) {
      const token = scene.tokens.find(item => item.id === String(id || ''));
      // Só fala da trava do que a pessoa moveria: a do token dos outros (ou do escondido) não é assunto dela.
      const dela = token && (canControl(viewer, token) || (token.veiculo && token.veiculo.ocupantes.some(outro => scene.tokens.some(item => item.id === outro && canControl(viewer, item)))));
      if (dela && token.travado) throw fail(409, `${token.nome} está travado: só o mestre move.`);
    }
  }

  // ---------------- Vários de uma vez ----------------
  // Roda a operação de um token para cada item. Um recusado não segura os outros; nenhum aceito devolve o primeiro erro.
  async function paraCada(itens, fazer) {
    const recusados = [];
    const feitos = [];
    const efeitos = {};
    let primeiro = null;
    for (const item of itens) {
      try {
        Object.assign(efeitos, Object.fromEntries(Object.entries(await fazer(item) || {}).filter(([, valor]) => valor)));
        feitos.push(item);
      } catch (error) {
        if (!error.status) throw error;
        primeiro = primeiro || error;
        recusados.push({ token: String(item && item.token ? item.token : item), erro: error.message });
      }
    }
    if (!feitos.length) throw primeiro || fail(400, 'Nenhum token.');
    delete efeitos.resultado;
    return { ...efeitos, resultado: { feitos: feitos.length, ...(recusados.length ? { recusados } : {}) } };
  }
  const idsDe = body => [...new Set((Array.isArray(body.tokens) ? body.tokens : [body.token]).filter(Boolean).map(String))].slice(0, MAX_DE_UMA_VEZ);

  const operations = {
    // { tokens: [{ token, x, y }] }. Quem está num veículo que também vai, e o agarrado de quem vai, andam junto com eles.
    'tokens.mover': { run(contexto) {
      const { state, viewer, body } = contexto;
      const lista = (Array.isArray(body.tokens) ? body.tokens : []).filter(item => item && item.token).slice(0, MAX_DE_UMA_VEZ);
      const todos = new Set(lista.map(item => String(item.token)));
      const levado = ({ token }) => {
        for (const scene of state.cenas) {
          const achado = scene.tokens.find(item => item.id === String(token));
          if (achado) return (achado.dentro && todos.has(achado.dentro)) || (achado.agarrao && achado.agarrao.papel === 'agarrado' && todos.has(achado.agarrao.outro));
        }
        return false;
      };
      return paraCada(lista.filter(item => !levado(item)), item => {
        conferirParado(viewer, state, item.token);
        return rodar('token.mover', contexto, { token: String(item.token), x: item.x, y: item.y });
      });
    } },
    // { tokens, escondido?, travado?, virado?, tamanho? }. O jogador só vira o dele.
    'tokens.editar': { run({ state, viewer, body }) {
      if (!isGm(viewer) && ['escondido', 'travado', 'tamanho'].some(campo => body[campo] !== undefined)) throw fail(403, 'Só o mestre.');
      return paraCada(idsDe(body), id => {
        const { token } = tokenArg(state, viewer, id);
        if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
        for (const campo of ['escondido', 'travado', 'virado']) {
          if (body[campo] === undefined) continue;
          if (campo === 'escondido') token.escondido = Boolean(body.escondido);
          else if (body[campo]) token[campo] = true; else delete token[campo];
        }
        if (body.tamanho !== undefined) token.tamanho = int(body.tamanho, 1, 4, token.tamanho);
        return { tokens: true };
      });
    } },
    'tokens.apagar': { mestre: true, run(contexto) {
      return paraCada(idsDe(contexto.body), id => rodar('token.apagar', contexto, { token: id }));
    } },
    // Colar: { cena, tokens: [{ token, x, y }] }, a cópia do token como ele está (o HP, as armas, as condições), sem o que o
    // prendia a outro. Só NPC e token livre: o personagem é um só.
    'tokens.colar': { mestre: true, run({ state, viewer, body }) {
      const scene = sceneArg(state, body.cena);
      const novos = [];
      return paraCada((Array.isArray(body.tokens) ? body.tokens : []).slice(0, MAX_DE_UMA_VEZ), item => {
        const { token } = tokenArg(state, viewer, item && item.token);
        if (token.tipo === 'pj') throw fail(400, `${token.nome} é um personagem: não se copia.`);
        if (scene.tokens.length >= MAX_DE_UMA_VEZ) throw fail(400, `Até ${MAX_DE_UMA_VEZ} tokens por cena.`);
        const copia = JSON.parse(JSON.stringify(token));
        for (const campo of ['dentro', 'agarrao', 'netConexao', 'suprimido']) delete copia[campo];
        if (copia.veiculo) copia.veiculo.ocupantes = [];
        Object.assign(copia, { id: newId(), nome: line(nomeNumerado(scene.tokens, token.nome.replace(/ \d{1,3}$/, '')), 40), ...naCena(scene, Number(item.x) || 0, Number(item.y) || 0) });
        scene.tokens.push(copia);
        novos.push(copia.id);
        return { tokens: true, cenas: true };
      }).then(efeitos => ({ ...efeitos, resultado: { ...efeitos.resultado, tokens: novos } }));
    } },
    // Pôr no combate (começa um com eles, se não houver) ou tirar (dentro: false).
    'tokens.combate': { mestre: true, run(contexto) {
      const { state, body, viewer } = contexto;
      const ids = idsDe(body);
      if (body.dentro === false) return paraCada(ids, id => rodar('combate.remover', contexto, { token: id }));
      if (!ids.length) throw fail(400, 'Nenhum token.');
      if (!state.combate) return rodar('combate.iniciar', contexto, { cena: tokenArg(state, viewer, ids[0]).scene.id, tokens: ids });
      const fora = ids.filter(id => !state.combate.ordem.some(entry => entry.token === id));
      if (!fora.length) throw fail(409, 'Já estão no combate.');
      return paraCada(fora, id => rodar('combate.adicionar', contexto, { token: id }));
    } },
    // { token | tokens, condicao, ligada }. Morto, caído e inconsciente são da luta (o token.estado); Suprimido só se tira.
    'token.condicao': { mestre: true, run(contexto) {
      const { state, viewer, body } = contexto;
      const condicao = String(body.condicao || '');
      const item = MC.TODAS.get(condicao);
      const daLuta = item && (item.estado || condicao === 'suprimido');
      if (!daLuta && !MC.ehManual(condicao)) throw fail(400, 'Essa condição não se liga à mão.');
      return paraCada(idsDe(body), id => {
        if (daLuta) return rodar('token.estado', contexto, { token: id, [condicao]: Boolean(body.ligada) });
        const { token } = tokenArg(state, viewer, id);
        const antes = MC.limpar(token.condicoes);
        const ligada = body.ligada === undefined ? !antes.includes(condicao) : Boolean(body.ligada);
        const depois = MC.limpar(ligada ? [...antes, condicao] : antes.filter(outra => outra !== condicao));
        if (depois.length) token.condicoes = depois; else delete token.condicoes;
        return { tokens: true };
      });
    } },

    // ---------------- A pausa ----------------
    // Com o jogo em pausa, o jogador não move token nem abre porta (o mestre, sim). { pausado } diz o que fica; sem ele, troca.
    'jogo.pausa': { mestre: true, run({ state, body }) {
      const pausar = body.pausado === undefined ? !state.pausa : Boolean(body.pausado);
      if (pausar) state.pausa = { desde: new Date().toISOString() }; else delete state.pausa;
      return { pausa: true, resultado: { pausado: pausar } };
    } },

    // ---------------- As cenas na lista ----------------
    'cena.fixar': { mestre: true, run({ state, body }) {
      const scene = sceneArg(state, body.cena);
      if (body.fixada === undefined ? !scene.fixada : body.fixada) scene.fixada = true; else delete scene.fixada;
      return { cenas: true };
    } },
    // As pastas das cenas (como as do Foundry, de um nível só): { cena, pasta } põe a cena numa pasta (vazio: fora delas).
    'cena.pasta': { mestre: true, run({ state, body }) {
      const scene = sceneArg(state, body.cena);
      const pasta = line(body.pasta, 60);
      if (pasta) scene.pasta = pasta; else delete scene.pasta;
      return { cenas: true };
    } },
    // { de, para }: troca o nome da pasta em todas as cenas dela (vazio: as cenas saem da pasta, que some).
    'cenas.pasta': { mestre: true, run({ state, body }) {
      const de = line(body.de, 60);
      const cenas = state.cenas.filter(scene => de && scene.pasta === de);
      if (!cenas.length) throw fail(404, 'Pasta não encontrada.');
      const para = line(body.para, 60);
      for (const scene of cenas) if (para) scene.pasta = para; else delete scene.pasta;
      return { cenas: true, resultado: { cenas: cenas.length } };
    } },
    // { cenas: [ids na ordem nova] }: as que faltarem na lista ficam no fim, na ordem em que estavam.
    'cenas.ordem': { mestre: true, run({ state, body }) {
      const ordem = new Map((Array.isArray(body.cenas) ? body.cenas : []).map((id, indice) => [String(id), indice]));
      if (!state.cenas.some(scene => ordem.has(scene.id))) throw fail(400, 'Nenhuma cena.');
      const lugar = scene => (ordem.has(scene.id) ? ordem.get(scene.id) : ordem.size);
      state.cenas = state.cenas.map((scene, indice) => ({ scene, indice })).sort((a, b) => lugar(a.scene) - lugar(b.scene) || a.indice - b.indice).map(item => item.scene);
      return { cenas: true };
    } },
    // A miniatura é feita no navegador do mestre (o mapa inteiro pesa demais para uma lista) e vale até o mapa trocar.
    'cena.miniatura': { mestre: true, run({ state, body, campaignId }) {
      const scene = sceneArg(state, body.cena);
      scene.miniatura = { de: scene.imagem || '', midia: ctx.mediaArg(campaignId, body.midia) };
      return { cenas: true };
    } },

    // ---------------- Várias coisas de uma camada ----------------
    // { cena, lista, ids, dx, dy }: andam juntas, cada uma pela operação dela (que confere como sempre); a parede, pelas
    // pontas. Uma ação só no desfazer.
    'camada.mover': { mestre: true, run(contexto) {
      const { scene, lista, ids } = daCamada(contexto.state, contexto.body);
      const dx = Math.round(Number(contexto.body.dx) || 0);
      const dy = Math.round(Number(contexto.body.dy) || 0);
      if (!dx && !dy) throw fail(400, 'Nada para mover.');
      return paraCada(ids, id => moverNaCamada(contexto, scene, lista, id, dx, dy));
    } },
    // { cena, lista, ids }: saem juntas, cada uma pela operação dela (a região de destino desliga o teleporte que ia para ela).
    'camada.apagar': { mestre: true, run(contexto) {
      const { scene, lista, ids } = daCamada(contexto.state, contexto.body);
      return paraCada(ids, id => rodar(`${CAMADAS[lista]}.apagar`, contexto, { cena: scene.id, [CAMADAS[lista]]: id }));
    } },

    // ---------------- Desfazer ----------------
    'mapa.desfazer': { run: desfazer }
  };

  function daCamada(state, body) {
    const lista = Object.hasOwn(CAMADAS, String(body.lista)) ? String(body.lista) : null;
    if (!lista) throw fail(400, 'Escolha a camada: paredes, luzes, tiles, notas, regiões ou desenhos.');
    const scene = sceneArg(state, body.cena);
    const existem = new Set((scene[lista] || []).map(item => item.id));
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(String))].filter(id => existem.has(id)).slice(0, MAX_DE_UMA_VEZ);
    if (!ids.length) throw fail(400, 'Nada escolhido nesta cena.');
    return { scene, lista, ids };
  }
  function moverNaCamada(contexto, scene, lista, id, dx, dy) {
    const item = scene[lista].find(outro => outro.id === id);
    if (!item) throw fail(404, 'Não está mais na cena.');
    if (lista === 'paredes') {
      item.c = item.c.map((valor, i) => Math.max(-50000, Math.min(50000, Math.round(valor + (i % 2 ? dy : dx)))));
      return { paredes: scene.id };
    }
    if (lista === 'regioes') return rodar('regiao.editar', contexto, { regiao: id, mudancas: { dx, dy } });
    if (lista === 'sons') return rodar('som.editar', contexto, { som: id, mudancas: { x: item.x + dx, y: item.y + dy } });
    if (lista === 'desenhos') return rodar('desenho.editar', contexto, { desenho: id, mudancas: item.tipo === 'livre' ? { dx, dy } : { x: item.x + dx, y: item.y + dy } });
    return rodar(`${CAMADAS[lista]}.editar`, contexto, { [CAMADAS[lista]]: id, x: item.x + dx, y: item.y + dy });
  }

  // Uma pilha por pessoa em cada campanha, guardada com a mesa (o desfazer.json, mesa-guarda.js): reiniciar o servidor não
  // esquece.
  const pilhaDe = (state, viewer) => {
    const chave = isGm(viewer) ? 'mestre' : `conta:${viewer.conta}`;
    // O mesa-guarda só deixa entrar um objeto (o desfazer.json que não é põe de lado).
    if (!state.desfazer) state.desfazer = {};
    if (!Array.isArray(state.desfazer[chave])) state.desfazer[chave] = [];
    return state.desfazer[chave];
  };
  const empilhar = (pilha, acao) => { pilha.push(acao); if (pilha.length > MAX_DESFAZER) pilha.shift(); };
  function listaDa(body) {
    const tipo = String(body.tipo);
    if (tipo === 'camada.mover' || tipo === 'camada.apagar') return Object.hasOwn(CAMADAS, String(body.lista)) ? String(body.lista) : null;
    if (Object.hasOwn(LISTAS_DA_OPERACAO, tipo)) return LISTAS_DA_OPERACAO[tipo];
    const familia = tipo.split('.')[0];
    return Object.hasOwn(LISTAS, familia) ? LISTAS[familia] : null;
  }
  const doMapa = token => Object.fromEntries(CAMPOS_DO_TOKEN.filter(campo => token[campo] !== undefined).map(campo => [campo, token[campo]]));
  // A cena em que a operação mexe: a que veio no pedido ou a dona do primeiro item.
  function cenaDoPedido(state, body, lista) {
    if (body.cena) return sceneById(state, String(body.cena));
    const primeiro = value => { const item = Array.isArray(value) ? value[0] : value; return item && typeof item === 'object' ? item.token : item; };
    const id = String([body.token, body.tokens, body.parede, body.paredes, body.luz, body.tile, body.desenho, body.nota, body.regiao, body.ponto, body.som].map(primeiro).find(value => typeof value === 'string') || '');
    return id ? state.cenas.find(scene => (scene[lista] || []).some(item => item.id === id)) || null : null;
  }
  function fotoDa(scene, lista, inteiro) {
    const itens = new Map();
    for (const item of scene[lista] || []) itens.set(item.id, { texto: JSON.stringify(lista === 'tokens' ? doMapa(item) : item), ...(lista === 'tokens' && inteiro ? { todo: JSON.stringify(item) } : {}) });
    return itens;
  }
  // Antes de cada operação do mapa: confere a pausa e a trava, e fotografa a lista que ela vai mudar. A função que volta roda
  // depois (se a operação não foi recusada) e guarda a diferença.
  function antes({ state, viewer, body }) {
    if (!isGm(viewer)) {
      if (state.pausa && PARADAS_NA_PAUSA.has(body.tipo)) throw fail(409, 'O jogo está em pausa.');
      if (PARADAS_NO_TRAVADO.has(body.tipo)) conferirParado(viewer, state, body.token);
    }
    if (Object.hasOwn(NEVOA, String(body.tipo))) return olharNevoa(state, viewer, body);
    // A cena apagada leva junto o que se desfaria nela.
    if (body.tipo === 'cena.apagar') return () => { for (const pilha of Object.values(state.desfazer || {})) if (Array.isArray(pilha)) pilha.splice(0, pilha.length, ...pilha.filter(acao => acao.cena !== String(body.cena))); };
    const lista = listaDa(body);
    if (!lista || SEM_DESFAZER.has(body.tipo)) return null;
    const scene = cenaDoPedido(state, body, lista);
    if (!scene) return null;
    const apaga = /\.apagar$/.test(body.tipo);
    const foto = fotoDa(scene, lista, apaga);
    const andou = lista === 'tokens' && state.combate && state.combate.cena === scene.id ? { combate: state.combate.id, turnos: state.combate.turnos || 0, antes: { ...(state.combate.andou || {}) } } : null;
    const ordem = apaga && lista === 'tokens' && state.combate && state.combate.cena === scene.id ? state.combate.ordem.map(entry => ({ ...entry })) : [];
    return effects => {
      const agora = fotoDa(scene, lista, false);
      const criados = effects && effects.resultado && /\.(criar|colar)$/.test(body.tipo) ? new Set(Object.values(effects.resultado).flat().map(String)) : null;
      const acao = { cena: scene.id, lista, tipo: body.tipo, somem: [], voltam: [], mudam: [], andou, ordem: [] };
      for (const id of agora.keys()) if (!foto.has(id) && (!criados || criados.has(id))) acao.somem.push(id);
      if (!criados) {
        [...foto].forEach(([id, item], indice) => {
          if (!agora.has(id)) acao.voltam.push({ indice, item: JSON.parse(item.todo || item.texto) });
          else if (agora.get(id).texto !== item.texto) acao.mudam.push({ id, antes: JSON.parse(item.texto), depois: JSON.parse(agora.get(id).texto) });
        });
        const ids = [...foto.keys()];
        if (!acao.somem.length && !acao.voltam.length && ids.join() !== [...agora.keys()].join()) acao.sequencia = ids;
      }
      if (!acao.somem.length && !acao.voltam.length && !acao.mudam.length && !acao.sequencia) return;
      const voltam = new Set(acao.voltam.map(volta => volta.item.id));
      acao.ordem = ordem.filter(entry => voltam.has(entry.token));
      empilhar(pilhaDe(state, viewer), acao);
    };
  }
  function olharNevoa(state, viewer, body) {
    const scene = sceneById(state, String(body.cena || ''));
    if (!scene) return null;
    const antes = marcaDa(scene.nevoa);
    const pincelada = body.tipo === 'nevoa.traco';
    const tamanho = scene.nevoa && Array.isArray(scene.nevoa.tracos) ? scene.nevoa.tracos.length : 0;
    const copia = pincelada ? null : JSON.parse(JSON.stringify(scene.nevoa ?? null));
    return () => {
      const marca = marcaDa(scene.nevoa);
      if (marca === antes) return;
      const pilha = pilhaDe(state, viewer);
      // A pincelada vai em vários pedidos: os do mesmo gesto se desfazem juntos.
      const gesto = pincelada && body.gesto ? String(body.gesto).slice(0, 40) : null;
      const ultima = pilha[pilha.length - 1];
      if (gesto && ultima && ultima.lista === 'nevoa' && ultima.gesto === gesto && ultima.cena === scene.id && ultima.marca === antes) { ultima.marca = marca; return; }
      empilhar(pilha, { cena: scene.id, lista: 'nevoa', tipo: body.tipo, marca, ...(pincelada ? { tamanho } : { antes: copia }), ...(gesto ? { gesto } : {}) });
    };
  }
  function desfazerNevoa(scene, acao) {
    if (marcaDa(scene.nevoa) !== acao.marca) return 0;
    if (acao.tipo === 'nevoa.traco') scene.nevoa.tracos = scene.nevoa.tracos.slice(0, acao.tamanho);
    else if (acao.antes) scene.nevoa = acao.antes;
    else delete scene.nevoa;
    return 1;
  }
  const contar = (lista, n, nomes) => (n === 1 && nomes[0] ? nomes[0] : `${n} ${NOME_DA_LISTA[lista][n === 1 ? 0 : 1]}`);
  function textoDa(acao, scene) {
    if (acao.lista === 'nevoa') return NEVOA[acao.tipo] || 'mudar a névoa';
    const nomeDe = id => { const item = (scene[acao.lista] || []).find(outro => outro.id === id); return item && acao.lista === 'tokens' ? item.nome : ''; };
    if (acao.voltam.length) return `apagar ${contar(acao.lista, acao.voltam.length, [acao.lista === 'tokens' ? acao.voltam[0].item.nome : ''])}`;
    if (acao.somem.length) return `pôr ${contar(acao.lista, acao.somem.length, [nomeDe(acao.somem[0])])}`;
    const andaram = acao.mudam.filter(({ antes: de, depois: para }) => ['x', 'y', 'c', 'pontos', 'formas'].some(campo => JSON.stringify(de[campo]) !== JSON.stringify(para[campo])));
    return `${andaram.length ? 'mover' : 'mudar'} ${contar(acao.lista, acao.mudam.length || 1, [nomeDe((acao.mudam[0] || {}).id)])}`;
  }
  // Desfaz a última ação da pessoa na cena que ela vê. O que já mudou de novo depois (outra pessoa moveu o token) fica.
  async function desfazer(contexto) {
    const { state, viewer, connection } = contexto;
    const pilha = pilhaDe(state, viewer);
    const aberta = sceneIdOf(connection || { viewer, cena: null }, state);
    let i = pilha.length - 1;
    while (i >= 0 && pilha[i].cena !== aberta) i -= 1;
    const scene = sceneById(state, aberta);
    if (i < 0 || !scene) throw fail(409, 'Nada para desfazer nesta cena.');
    const [acao] = pilha.splice(i, 1);
    const texto = textoDa(acao, scene);
    const combatia = Boolean(state.combate);
    const feitos = acao.lista === 'tokens' ? await desfazerTokens(contexto, scene, acao) : acao.lista === 'nevoa' ? desfazerNevoa(scene, acao) : await desfazerLista(contexto, scene, acao);
    if (!feitos) throw fail(409, `Não deu para desfazer (${texto}): mudou de novo depois.`);
    const lista = acao.lista;
    return {
      // Só a lista que mudou vai para cada um: as luzes, as notas e os pontos de acesso saem junto com os tokens, para quem
      // os vê (o diffTokens manda a NET junto); a névoa, com a cena inteira.
      ...(lista === 'nevoa' ? { cena: scene.id } : lista === 'sons' ? { sons: scene.id, paredes: scene.id } : ['paredes', 'tiles', 'desenhos', 'regioes'].includes(lista) ? { [lista]: scene.id } : { tokens: true, ...(lista === 'tokens' ? { cenas: true, combate: combatia } : {}) }),
      resultado: { texto: `Desfeito: ${texto}.` }
    };
  }
  async function desfazerLista(contexto, scene, acao) {
    let itens = [...(scene[acao.lista] || [])];
    let feitos = 0;
    // O ponto de acesso sai pela operação dele: quem estava conectado cai fora.
    if (acao.lista === 'pontosNet') {
      for (const id of acao.somem) if (itens.some(item => item.id === id)) { await rodar('net.ponto.apagar', contexto, { ponto: id }); feitos += 1; }
      itens = [...(scene.pontosNet || [])];
    } else if (acao.somem.length) {
      const fora = new Set(acao.somem);
      const ficam = itens.filter(item => !fora.has(item.id));
      feitos += itens.length - ficam.length;
      itens = ficam;
    }
    for (const { indice, item } of acao.voltam) {
      if (itens.some(outro => outro.id === item.id)) continue;
      itens.splice(Math.min(indice, itens.length), 0, item);
      feitos += 1;
    }
    for (const { id, antes: de, depois: para } of acao.mudam) {
      const item = itens.find(outro => outro.id === id);
      if (!item || JSON.stringify(item) !== JSON.stringify(para)) continue;
      for (const campo of Object.keys(item)) delete item[campo];
      Object.assign(item, de);
      feitos += 1;
    }
    if (acao.sequencia && acao.sequencia.length === itens.length && itens.every(item => acao.sequencia.includes(item.id))) {
      itens.sort((a, b) => acao.sequencia.indexOf(a.id) - acao.sequencia.indexOf(b.id));
      feitos += 1;
    }
    scene[acao.lista] = itens;
    return feitos;
  }
  async function desfazerTokens(contexto, scene, acao) {
    const { state, viewer, campaignId } = contexto;
    const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    let feitos = 0;
    // O jogador volta andando, pela mesma conferência de sempre (a parede, a pausa, o agarrão); o resto dele é só o virado.
    if (!isGm(viewer)) {
      for (const { id, antes: de, depois: para } of acao.mudam) {
        const token = scene.tokens.find(item => item.id === id);
        if (!token || !canControl(viewer, token)) continue;
        if ((de.x !== para.x || de.y !== para.y) && token.x === para.x && token.y === para.y) {
          conferirParado(viewer, state, id);
          await rodar('token.mover', contexto, { token: id, x: de.x, y: de.y });
          feitos += 1;
        }
        if (!igual(de.virado, para.virado)) { if (de.virado) token.virado = true; else delete token.virado; feitos += 1; }
      }
      if (feitos) devolverMetros(state, scene, acao);
      return feitos;
    }
    for (const id of acao.somem) {
      if (!scene.tokens.some(item => item.id === id)) continue;
      await rodar('token.apagar', contexto, { token: id });
      feitos += 1;
    }
    for (const { indice, item } of acao.voltam) {
      if (scene.tokens.some(outro => outro.id === item.id || (item.personagem && outro.personagem === item.personagem)) || scene.tokens.length >= MAX_DE_UMA_VEZ) continue;
      // O personagem volta com a ficha de agora (o HP pode ter mudado enquanto ele estava fora).
      const doc = item.personagem ? ctx.readCharacter(campaignId, item.personagem) : null;
      scene.tokens.splice(Math.min(indice, scene.tokens.length), 0, { ...item, ...(doc ? ctx.combatFields(doc) : {}) });
      feitos += 1;
    }
    for (const { id, antes: de, depois: para } of acao.mudam) {
      const token = scene.tokens.find(item => item.id === id);
      if (!token) continue;
      let mudou = false;
      // O lugar e o veículo voltam juntos, ou não voltam.
      for (const campos of [['x', 'y', 'dentro', 'veiculo'], ...CAMPOS_DO_TOKEN.filter(campo => !['x', 'y', 'dentro', 'veiculo'].includes(campo)).map(campo => [campo])]) {
        if (campos.every(campo => igual(de[campo], para[campo])) || !campos.every(campo => igual(token[campo], para[campo]))) continue;
        for (const campo of campos) if (de[campo] === undefined) delete token[campo]; else token[campo] = de[campo];
        mudou = true;
      }
      if (mudou) feitos += 1;
    }
    // Um veículo e quem está dentro dele contam a mesma história.
    for (const token of scene.tokens) {
      if (token.veiculo) token.veiculo.ocupantes = token.veiculo.ocupantes.filter(id => scene.tokens.some(item => item.id === id && item.dentro === token.id));
      const carro = token.dentro && scene.tokens.find(item => item.id === token.dentro && item.veiculo);
      if (token.dentro && !(carro && carro.veiculo.ocupantes.includes(token.id))) delete token.dentro;
    }
    const combate = state.combate;
    const voltam = acao.ordem.filter(entry => combate && combate.cena === scene.id && scene.tokens.some(item => item.id === entry.token) && !combate.ordem.some(outra => outra.token === entry.token));
    if (voltam.length) ordemDoCombate.keepTurn(combate, () => { combate.ordem.push(...voltam); ordemDoCombate.sortInitiative(combate.ordem); });
    devolverMetros(state, scene, acao);
    return feitos;
  }
  // Os metros andados neste turno (a Voadora conta) voltam ao que eram antes do passo desfeito.
  function devolverMetros(state, scene, acao) {
    const combate = state.combate;
    if (!acao.andou || !combate || combate.id !== acao.andou.combate || (combate.turnos || 0) !== acao.andou.turnos || !combate.andou) return;
    for (const { id } of acao.mudam) {
      if (acao.andou.antes[id]) combate.andou[id] = acao.andou.antes[id]; else delete combate.andou[id];
    }
  }

  return {
    operations, antes,
    estado: (connection, state) => ({ pausa: Boolean(state.pausa) }),
    depois(connection, state, effects) { if (effects.pausa) sendEvent(connection, 'pausa', { pausado: Boolean(state.pausa) }); }
  };
};
module.exports.nomeNumerado = nomeNumerado;

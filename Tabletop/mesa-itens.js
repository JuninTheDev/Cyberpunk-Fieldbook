// Os itens na mesa: o que está no chão da cena e nos recipientes (o baú, a mala, o corpo), e o item que muda de mãos.
// Largar, pegar, dar a quem está perto e mostrar no chat, com a ficha viva (ficha-viva.js) como a dona de cada item: o
// item está na ficha ou no chão, nunca nos dois.
//
// Na cena: scene.itens = [{ id, x, y, nome, tipo: 'chao' | 'recipiente', escondido, trancado, eb, itens: [{ id, pacote, de }] }].
// pacote: o item com tudo o que vai com ele (o acessório na arma, o programa no deck); de: o personagem que largou.
// O monte de chão some quando fica vazio; o recipiente fica. O jogador só recebe o monte que o token dele vê, e o que há
// num recipiente, só destrancado e ao alcance.
const ALCANCE = 4; // metros: dois quadrados, como entrar no veículo.
const MAX_MONTES = 100;
const MAX_NO_MONTE = 60;
const MAX_EB = 9_999_999;
const MAX_COPIAS = 20;
const AN = require('./mesa-andares');
const criarBanca = require('./mesa-banca');

module.exports = function criarItens({ fail, int, line, newId, isGm, canControl, tokenArg, sceneArg, sceneById, sceneIdOf, naCena, tokenFor, fogShows, olhosDe, ambienteDe, fichas, catalog,
  readCharacter, writeCharacter, characterArg, refreshTokensOf, gravando, addEntry, authorOf, connections, sendEvent, gravarJa, ajuda, V, ajusteDoDinheiro }) {
  const itensDe = scene => (Array.isArray(scene.itens) ? scene.itens : []);
  const quantia = valor => int(valor, 0, MAX_EB, 0);
  const eb = valor => `${valor.toLocaleString('pt-BR')}eb`;
  const rotulo = (nome, qtd) => `${nome}${qtd > 1 ? ` ×${qtd}` : ''}`;
  const lista = partes => (partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : partes[0] || '');

  // ---------------- O que cada um vê ----------------
  const nomeDoItem = pacote => { const cat = catalog().item(pacote.catalogo) || catalog().porNome(pacote.nome); return line(cat && cat.nome && pacote.nome === cat.en ? cat.nome : pacote.nome, 80) || 'Item'; };
  const linhaDaFicha = (doc, id) => ((doc && doc.mesa && doc.mesa.itens) || []).find(item => item.id === String(id || '').replace(/^foundry:/, '')) || null;
  // Com andares (M27, onda 5), o monte e o token no mesmo andar, com as paredes de lá.
  const paredesDoAndar = (scene, item) => AN.doAndar(scene, AN.andarDe(scene, item)).paredes || [];
  const noAlcance = (scene, token, monte) => AN.mesmo(scene, token, monte) && ajuda.distancia(scene, token, monte) <= ALCANCE && !V.atravessa(paredesDoAndar(scene, token), token, monte);
  const tokensDe = (viewer, scene) => scene.tokens.filter(token => token.tipo === 'pj' && !token.morto && (isGm(viewer) || token.dono === viewer.conta));
  function verMonte(viewer, scene, monte) {
    const mestre = isGm(viewer);
    const perto = tokensDe(viewer, scene).filter(token => noAlcance(scene, token, monte)).map(token => token.id);
    const aberto = mestre || monte.tipo === 'chao' || (!monte.trancado && perto.length > 0);
    return {
      id: monte.id, x: monte.x, y: monte.y, nome: monte.nome, tipo: monte.tipo, perto, aberto, ...(AN.varios(scene) ? { andar: AN.andarDe(scene, monte) } : {}),
      ...(monte.trancado ? { trancado: true } : {}), ...(mestre && monte.escondido ? { escondido: true } : {}),
      ...(aberto ? {
        eb: monte.eb,
        itens: monte.itens.map(({ id, pacote }) => ({ id, nome: nomeDoItem(pacote), tipo: pacote.tipo, catalogo: pacote.catalogo, qtd: pacote.qtd, ...(pacote.linhas.length > 1 ? { dentro: pacote.linhas.length - 1 } : {}) }))
      } : {})
    };
  }
  // Os olhos e as luzes de quem olha, contados uma vez só para todos os montes.
  function olhar(viewer, cena) {
    const vistas = new Map();
    return monte => {
      if (isGm(viewer)) return true;
      const andar = AN.andarDe(cena, monte);
      const scene = AN.doAndar(cena, andar);
      if (monte.escondido || !fogShows(scene, monte.x, monte.y)) return false;
      if (!scene.visao) return true;
      if (!vistas.has(andar)) vistas.set(andar, { olhos: olhosDe(viewer, scene), ambiente: ambienteDe(viewer, scene) });
      const vista = vistas.get(andar);
      return V.pontoVisto(vista.olhos, monte, scene.paredes || [], vista.ambiente);
    };
  }
  const paraQuem = (viewer, scene) => (scene ? itensDe(scene).filter(olhar(viewer, scene)).map(monte => verMonte(viewer, scene, monte)) : []);
  // Só manda quando mudou para esta conexão (o token que anda muda o que se vê e o que se alcança).
  function enviar(connection, state) {
    const scene = sceneById(state, sceneIdOf(connection, state));
    const itens = paraQuem(connection.viewer, scene);
    const texto = JSON.stringify([scene && scene.id, itens]);
    if (connection.itensVistos === texto) return;
    connection.itensVistos = texto;
    sendEvent(connection, 'itens', { cena: scene ? scene.id : null, itens });
  }

  // ---------------- As contas das operações ----------------
  function monteArg(state, viewer, id, scene = null) {
    for (const outra of scene ? [scene] : state.cenas) {
      const monte = itensDe(outra).find(item => item.id === String(id || ''));
      if (monte && (isGm(viewer) || (outra.id === state.cenaAtiva && olhar(viewer, outra)(monte)))) return { scene: outra, monte };
    }
    throw fail(404, 'Isso não está mais aqui.');
  }
  // O personagem que age, pelo token dele na cena.
  function quemAge(state, viewer, id) {
    const { scene, token } = tokenArg(state, viewer, id);
    if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
    if (token.tipo !== 'pj') throw fail(400, 'Só um personagem com ficha guarda itens.');
    if (!isGm(viewer) && token.morto) throw fail(409, `${token.nome} está morto.`);
    return { scene, token };
  }
  function exigirAlcance(viewer, scene, token, ponto, nome) {
    if (isGm(viewer)) return;
    if (!AN.mesmo(scene, token, ponto)) throw fail(409, `${nome} está em outro andar.`);
    if (V.atravessa(paredesDoAndar(scene, token), token, ponto)) throw fail(409, `Uma parede separa ${token.nome} de ${nome}.`);
    const metros = ajuda.distancia(scene, token, ponto);
    if (metros > ALCANCE) throw fail(409, `Longe demais: ${nome} está a ${Math.round(metros)} m (alcance ${ALCANCE} m).`);
  }
  // As funções da ficha viva devolvem { status, data } quando recusam.
  function conferir(feito) {
    if (feito && feito.status) throw fail(feito.status, (feito.data && feito.data.erro) || 'A ficha não foi gravada.');
    return feito;
  }
  // Grava na ficha e leva o que mudou (as armas, o SP) para os tokens do personagem.
  async function naFicha(campaignId, personagem, fazer) {
    const feito = await gravando(personagem, async () => conferir(await fazer()));
    if (feito.doc) refreshTokensOf(campaignId, feito.doc);
    return feito;
  }
  const tirarDaFicha = (campaignId, personagem, item, opcoes) => naFicha(campaignId, personagem, () => fichas.itens.tirar(personagem, item, opcoes));
  const porNaFicha = (campaignId, personagem, pacote) => naFicha(campaignId, personagem, () => fichas.itens.por(personagem, pacote));
  const mexerNoDinheiro = (campaignId, personagem, delta, motivo) => writeCharacter(campaignId, personagem, doc => ajusteDoDinheiro(doc, delta, motivo));
  const prontas = () => { if (!fichas || !fichas.itens) throw fail(409, 'As fichas não estão ligadas a esta mesa.'); };

  function novoMonte(scene, dados) {
    if (itensDe(scene).length >= MAX_MONTES) throw fail(400, `Até ${MAX_MONTES} montes de itens por cena.`);
    const monte = { id: newId(), ...naCena(scene, dados.x, dados.y), nome: line(dados.nome, 60), tipo: dados.recipiente ? 'recipiente' : 'chao', escondido: Boolean(dados.escondido), trancado: Boolean(dados.trancado && dados.recipiente), eb: 0, itens: [] };
    scene.itens = [...itensDe(scene), monte];
    return monte;
  }
  // O monte do chão em que o token está (o mesmo quadrado, no andar dele), ou um novo ali (o carimbo do fim do pedido põe
  // o andar do token nele).
  function chaoDe(scene, ponto) {
    const meio = scene.grade.tamanho / 2;
    return itensDe(scene).find(monte => monte.tipo === 'chao' && !monte.escondido && AN.mesmo(scene, monte, ponto) && Math.abs(monte.x - ponto.x) <= meio && Math.abs(monte.y - ponto.y) <= meio) || novoMonte(scene, { x: ponto.x, y: ponto.y });
  }
  function limpar(scene) {
    scene.itens = itensDe(scene).filter(monte => monte.tipo === 'recipiente' || monte.itens.length || monte.eb);
  }
  // Os pacotes novos do catálogo: [{ id, qtd }]. Acima do teto da pilha, em várias; o que não empilha, um por unidade.
  async function doCatalogo(pedidos) {
    const prontos = [];
    for (const pedido of (Array.isArray(pedidos) ? pedidos : []).slice(0, MAX_NO_MONTE)) {
      const id = String((pedido && pedido.id) || '');
      const qtd = int(pedido && pedido.qtd, 1, 100_000, 1);
      const { pacote } = conferir(await fichas.itens.doCatalogo(id, { qtd: 1 }));
      const teto = Math.max(1, Number(pacote.tamanho && pacote.tamanho.pilha) || 1);
      if (qtd > teto * MAX_COPIAS) throw fail(400, `${nomeDoItem(pacote)}: até ${teto * MAX_COPIAS} de cada vez.`);
      for (let resta = qtd; resta > 0; resta -= teto) prontos.push(conferir(await fichas.itens.doCatalogo(id, { qtd: Math.min(teto, resta) })).pacote);
    }
    return prontos;
  }
  function guardar(monte, pacote, de = null) {
    monte.itens.push({ id: newId(), pacote, ...(de ? { de } : {}) });
  }
  const cabe = (monte, quantos) => { if (monte.itens.length + quantos > MAX_NO_MONTE) throw fail(400, `Até ${MAX_NO_MONTE} itens no mesmo lugar.`); };

  // Quem fica sabendo: todos, ou, com a visão ligada ou o token escondido, só quem vê o token, entre as contas desta
  // campanha (a conta de outra campanha que estava na mesa dela entrava no "para").
  function contar(state, scene, token, viewer, color, texto, campaignId) {
    const entrada = { tipo: 'sistema', autor: { ...authorOf(viewer, color), nome: 'Mesa', papel: 'sistema' }, texto };
    if (!scene.visao && !scene.nevoa?.ativa && !token.escondido) return addEntry(state, entrada);
    const contas = [...new Set([...connections.values()].filter(outra => outra.campanha === campaignId && outra.viewer.conta && tokenFor(outra.viewer, scene, token, outra.campanha)).map(outra => outra.viewer.conta))];
    return addEntry(state, { ...entrada, para: contas });
  }
  const nomeDoMonte = monte => monte.nome || (monte.tipo === 'recipiente' ? 'o recipiente' : 'o que está no chão');
  const efeitos = (scene, registro, resultado) => ({ itens: scene.id, tokens: true, fichas: true, ...(registro ? { registro } : {}), resultado });

  const operations = {
    // { token, item, qtd, eb, monte }: larga no chão, debaixo do token, ou guarda num recipiente ao alcance.
    'itens.largar': { async run({ state, viewer, body, campaignId, color }) {
      prontas();
      const { scene, token } = quemAge(state, viewer, body.token);
      const dinheiro = quantia(body.eb);
      if (!body.item && !dinheiro) throw fail(400, 'Escolha o que largar.');
      const conferirLugar = () => {
        const cena = sceneById(state, scene.id);
        if (!cena) throw fail(409, 'A cena não existe mais.');
        if (!body.monte) return { cena, destino: null };
        const { monte } = monteArg(state, viewer, body.monte, cena);
        if (monte.trancado && !isGm(viewer)) throw fail(409, 'Está trancado.');
        exigirAlcance(viewer, cena, token, monte, nomeDoMonte(monte));
        cabe(monte, 1);
        return { cena, destino: monte };
      };
      conferirLugar();
      const onde = { x: token.x, y: token.y, andar: token.andar };
      const partes = [];
      let pacote = null;
      if (body.item) {
        // A arma cai com as balas que tem no pente.
        pacote = (await tirarDaFicha(campaignId, token.personagem, String(body.item), { qtd: body.qtd === undefined || body.qtd === null ? undefined : Number(body.qtd), comBalas: true })).pacote;
        partes.push(rotulo(nomeDoItem(pacote), pacote.qtd));
      }
      let tirou = 0;
      try {
        if (dinheiro) { await mexerNoDinheiro(campaignId, token.personagem, -dinheiro, 'Largou na mesa'); tirou = dinheiro; partes.push(eb(dinheiro)); }
        // Enquanto a ficha gravava, a cena pode ter mudado.
        const { cena, destino } = conferirLugar();
        const monte = destino || chaoDe(cena, onde);
        if (pacote) { cabe(monte, 1); guardar(monte, pacote, token.personagem); }
        monte.eb = Math.min(MAX_EB, monte.eb + tirou);
        await gravarJa(campaignId);
        const texto = destino ? `${token.nome} guardou ${lista(partes)} em ${nomeDoMonte(monte)}.` : `${token.nome} largou ${lista(partes)} no chão.`;
        return efeitos(cena, contar(state, cena, token, viewer, color, texto, campaignId), { monte: monte.id });
      } catch (error) {
        if (pacote && !state.cenas.some(cena => itensDe(cena).some(monte => monte.itens.some(item => item.pacote === pacote)))) await porNaFicha(campaignId, token.personagem, pacote);
        if (tirou) await mexerNoDinheiro(campaignId, token.personagem, tirou, 'Voltou da mesa');
        throw error;
      }
    } },
    // { token, monte, item, qtd } pega um; { token, monte, tudo: true } pega tudo, com o dinheiro; { token, monte, eb: true },
    // só o dinheiro.
    'itens.pegar': { async run({ state, viewer, body, campaignId, color }) {
      prontas();
      const { scene, token } = quemAge(state, viewer, body.token);
      const { monte } = monteArg(state, viewer, body.monte, scene);
      if (monte.trancado && !isGm(viewer)) throw fail(409, 'Está trancado.');
      exigirAlcance(viewer, scene, token, monte, nomeDoMonte(monte));
      const querem = body.tudo ? [...monte.itens] : body.item ? monte.itens.filter(item => item.id === String(body.item)) : [];
      const dinheiro = body.tudo || body.eb ? monte.eb : 0;
      if (!querem.length && !dinheiro) throw fail(404, 'Isso não está mais aqui.');
      // Sai do monte já, antes de esperar a ficha: duas pessoas não pegam o mesmo item.
      const levar = querem.map(item => {
        const tem = item.pacote.qtd;
        const qtd = body.tudo || body.qtd === undefined || body.qtd === null ? tem : Number(body.qtd);
        if (!Number.isSafeInteger(qtd) || qtd < 1 || qtd > tem || (qtd < tem && item.pacote.linhas.length > 1)) throw fail(400, `Escolha uma quantidade de 1 a ${tem}.`);
        if (qtd === tem) return item;
        const parte = structuredClone(item);
        parte.pacote.qtd = qtd;
        parte.pacote.linhas[0].qtd = qtd;
        return { ...parte, sobra: item, parcial: qtd };
      });
      for (const item of levar) {
        if (item.sobra) { item.sobra.pacote.qtd -= item.parcial; item.sobra.pacote.linhas[0].qtd = item.sobra.pacote.qtd; } else monte.itens = monte.itens.filter(outro => outro !== item);
      }
      monte.eb -= dinheiro;
      const devolver = item => {
        if (item.sobra && monte.itens.includes(item.sobra)) { item.sobra.pacote.qtd += item.parcial; item.sobra.pacote.linhas[0].qtd = item.sobra.pacote.qtd; } else monte.itens.push({ id: item.id, pacote: item.pacote, ...(item.de ? { de: item.de } : {}) });
      };
      const partes = [];
      let erro = null;
      for (const item of levar) {
        if (erro) { devolver(item); continue; }
        try { await porNaFicha(campaignId, token.personagem, item.pacote); partes.push(rotulo(nomeDoItem(item.pacote), item.pacote.qtd)); } catch (error) { erro = error; devolver(item); }
      }
      if (dinheiro) {
        try { if (erro) throw erro; await mexerNoDinheiro(campaignId, token.personagem, dinheiro, `Pegou em ${nomeDoMonte(monte)}`); partes.push(eb(dinheiro)); } catch (error) { erro = error; monte.eb += dinheiro; }
      }
      // O monte que sumiu da cena enquanto a ficha gravava volta, se ainda tem o que guardar.
      const cena = sceneById(state, scene.id);
      if (cena) {
        if (!itensDe(cena).includes(monte) && (monte.itens.length || monte.eb)) cena.itens = [...itensDe(cena), monte];
        limpar(cena);
      }
      await gravarJa(campaignId);
      if (!partes.length) throw erro;
      return efeitos(scene, contar(state, scene, token, viewer, color, `${token.nome} pegou ${lista(partes)}.`, campaignId), { pegou: partes.length, ...(erro ? { erro: erro.message } : {}) });
    } },
    // { token, para, item, qtd, eb }: passa direto para outro personagem ao alcance.
    'itens.dar': { async run({ state, viewer, body, campaignId, color }) {
      prontas();
      const { scene, token } = quemAge(state, viewer, body.token);
      const alvo = scene.tokens.find(item => item.id === String(body.para || ''));
      if (!alvo || !tokenFor(viewer, scene, alvo, campaignId)) throw fail(404, 'Token não encontrado.');
      if (alvo.tipo !== 'pj') throw fail(400, `${alvo.nome} não tem ficha de personagem: largue no chão.`);
      if (alvo.personagem === token.personagem) throw fail(400, 'É o mesmo personagem.');
      exigirAlcance(viewer, scene, token, alvo, alvo.nome);
      const dinheiro = quantia(body.eb);
      if (!body.item && !dinheiro) throw fail(400, 'Escolha o que dar.');
      const nomes = [];
      if (body.item) {
        const linha = linhaDaFicha(readCharacter(campaignId, token.personagem), body.item);
        if (linha) nomes.push(rotulo(nomeDoItem(linha), body.qtd ? Number(body.qtd) : linha.qtd));
      }
      const itens = body.item ? [{ id: String(body.item), ...(body.qtd === undefined || body.qtd === null ? {} : { qtd: Number(body.qtd) }) }] : [];
      const feito = await gravando(token.personagem, () => gravando(alvo.personagem, async () => conferir(await fichas.itens.passar(token.personagem, alvo.personagem, { itens, eb: dinheiro, comBalas: true }))));
      for (const doc of [feito.de, feito.para]) if (doc) refreshTokensOf(campaignId, doc);
      const partes = [...nomes, ...(dinheiro ? [eb(dinheiro)] : [])];
      return efeitos(scene, contar(state, scene, token, viewer, color, `${token.nome} deu ${lista(partes)} para ${alvo.nome}.`, campaignId), { deu: partes.length });
    } },
    // { personagem, item }: o cartão do item no chat, para todos.
    'itens.mostrar': { run({ state, viewer, body, campaignId, color }) {
      const doc = characterArg(campaignId, viewer, body.personagem);
      const linha = linhaDaFicha(doc, body.item);
      if (!linha) throw fail(404, 'Esse item não está mais na ficha.');
      const cat = catalog().item(linha.catalogo) || catalog().porNome(linha.nome);
      const entry = addEntry(state, { tipo: 'item', autor: authorOf(viewer, color), quem: line(doc.apelido, 40) || line(doc.nome, 40), item: { nome: nomeDoItem(linha), tipo: linha.tipo, qtd: linha.qtd, catalogo: (cat && cat.id) || '', resumo: line(cat && cat.resumo, 200) } });
      return { registro: entry };
    } },

    // ---------------- Só o mestre ----------------
    // { cena, x, y, nome, recipiente, escondido, trancado, eb, itens: [{ id, qtd }] }: o saque que ele põe na cena, do catálogo.
    'itens.criar': { mestre: true, async run({ state, body, campaignId }) {
      prontas();
      sceneArg(state, body.cena);
      const pacotes = await doCatalogo(body.itens);
      const scene = sceneArg(state, body.cena);
      if (!body.recipiente && !pacotes.length && !quantia(body.eb)) throw fail(400, 'Ponha um item ou dinheiro, ou crie um recipiente.');
      const monte = novoMonte(scene, body);
      cabe(monte, pacotes.length);
      for (const pacote of pacotes) guardar(monte, pacote);
      monte.eb = quantia(body.eb);
      await gravarJa(campaignId);
      return { itens: scene.id, resultado: { monte: monte.id } };
    } },
    // { monte, x, y, nome, escondido, trancado, eb, itens }: muda só o que veio; itens são os que entram.
    'itens.editar': { mestre: true, async run({ state, viewer, body }) {
      monteArg(state, viewer, body.monte);
      const pacotes = body.itens ? await doCatalogo(body.itens) : [];
      const { scene, monte } = monteArg(state, viewer, body.monte);
      cabe(monte, pacotes.length);
      if (body.x !== undefined || body.y !== undefined) Object.assign(monte, naCena(scene, Number(body.x ?? monte.x) || 0, Number(body.y ?? monte.y) || 0));
      if (body.nome !== undefined) monte.nome = line(body.nome, 60);
      if (body.escondido !== undefined) monte.escondido = Boolean(body.escondido);
      if (body.trancado !== undefined) monte.trancado = Boolean(body.trancado) && monte.tipo === 'recipiente';
      if (body.eb !== undefined) monte.eb = quantia(body.eb);
      for (const pacote of pacotes) guardar(monte, pacote);
      limpar(scene);
      return { itens: scene.id };
    } },
    // { monte, item } tira um item de lá; { monte } tira tudo. O que era de um personagem só some com certeza: true.
    'itens.apagar': { mestre: true, run({ state, viewer, body }) {
      const { scene, monte } = monteArg(state, viewer, body.monte);
      const some = body.item ? monte.itens.filter(item => item.id === String(body.item)) : monte.itens;
      if (body.item && !some.length) throw fail(404, 'Isso não está mais aqui.');
      const deles = some.filter(item => item.de);
      if (deles.length && !body.certeza) throw fail(409, `${lista(deles.map(item => nomeDoItem(item.pacote)))}: ${deles.length > 1 ? 'eram' : 'era'} de um personagem. Apagar some com isso de vez.`);
      if (body.item) { monte.itens = monte.itens.filter(item => !some.includes(item)); limpar(scene); } else scene.itens = itensDe(scene).filter(outro => outro !== monte);
      return { itens: scene.id };
    } },
    // { token }: as armas do NPC que o catálogo conhece vão para o chão, debaixo dele.
    'itens.saquear': { mestre: true, async run({ state, viewer, body, campaignId }) {
      prontas();
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (token.tipo !== 'npc') throw fail(400, 'Só de um NPC: o personagem larga o que é dele.');
      if (token.saqueado) throw fail(409, `O que ${token.nome} tinha já foi posto no chão.`);
      const achados = (token.armas || []).map(arma => catalog().porNome(line(arma.nome, 80))).filter(Boolean);
      if (!achados.length) throw fail(400, `O catálogo não conhece nada do que ${token.nome} tem: ponha os itens à mão.`);
      token.saqueado = true;
      let pacotes;
      try { pacotes = await doCatalogo(achados.map(item => ({ id: item.id, qtd: 1 }))); } catch (error) { delete token.saqueado; throw error; }
      const monte = novoMonte(sceneArg(state, scene.id), { x: token.x, y: token.y, nome: line(token.nome, 60) });
      for (const pacote of pacotes) guardar(monte, pacote);
      await gravarJa(campaignId);
      return { itens: scene.id, resultado: { monte: monte.id, itens: pacotes.length } };
    } }
  };

  // O NPC vendedor (mesa-banca.js): as mesmas contas de alcance, ficha e aviso.
  const banca = criarBanca({ fail, int, line, newId, isGm, tokenArg, sceneById, sceneIdOf, tokenFor, catalog, readCharacter, sendEvent, gravarJa },
    { noAlcance, exigirAlcance, tokensDe, linhaDaFicha, quemAge, doCatalogo, tirarDaFicha, porNaFicha, mexerNoDinheiro, contar, rotulo, lista, eb, quantia, prontas });

  return {
    operations: { ...operations, ...banca.operations },
    estado(connection, state) {
      const scene = sceneById(state, sceneIdOf(connection, state));
      const itens = paraQuem(connection.viewer, scene);
      connection.itensVistos = JSON.stringify([scene && scene.id, itens]);
      return { itensNoChao: itens, ...banca.estado(connection, state) };
    },
    depois(connection, state, effects) {
      banca.depois(connection, state, effects);
      if (effects.itens || effects.tokens || effects.paredes || effects.nevoa || effects.cena || effects.ativa || effects.cenas) enviar(connection, state);
    },
    // A conexão que trocou de cena sozinha (o mestre olhando outra) também passa por aqui.
    enviar(connection, state) { enviar(connection, state); banca.enviar(connection, state); }
  };
};

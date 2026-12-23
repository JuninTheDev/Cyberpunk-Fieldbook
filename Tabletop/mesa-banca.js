// O NPC vendedor (M29, onda 2): a banca no token do NPC. O jogador com um personagem a 4 m, sem parede no meio, vê o que
// ele vende, monta o negócio (o que leva e o que dá da ficha) e propõe. As regras são as da banca do Foundry 14 (o C124 e
// as decisões 10 a 12 do usuário): a revenda paga metade, o dinheiro do vendedor acaba e o padrão é "com o mestre" (ele
// fecha, contrapropõe um preço ou recusa); no "balcão aberto", o negócio fecha sozinho pela tabela.
//
// token.banca = { aberta, fala, jeito: 'mestre' | 'aberto', compra: '' | 'fixer' | 'ripperdoc' | 'armeiro', eb,
//   estoque: [{ id, catalogo, qtd (null: não acaba), preco (null: o do catálogo) }], propostas: [...] }.
// A quantidade do estoque é a de compras: a munição de lote 10 sai de 10 em 10. total > 0: quem compra paga; < 0: o
// vendedor paga.
const MAX_ESTOQUE = 100;
const MAX_LINHAS = 20;
const REVENDA = 0.5;
const JEITOS = ['mestre', 'aberto'];
const COMPRA = {
  '': [], fixer: null, ripperdoc: ['cyberware', 'drogas'],
  armeiro: ['armas', 'municao', 'armaduras', 'acessorios', 'modificacoes']
};
const RAMO = { ripperdoc: 'cyberware e drogas', armeiro: 'armas, munição e armadura' };

module.exports = function criarBanca({ fail, int, line, newId, isGm, tokenArg, sceneById, sceneIdOf, tokenFor, catalog, readCharacter, sendEvent, gravarJa },
  { noAlcance, exigirAlcance, tokensDe, linhaDaFicha, quemAge, doCatalogo, tirarDaFicha, porNaFicha, mexerNoDinheiro, contar, rotulo, lista, eb, quantia, prontas }) {
  const aberta = token => Boolean(token.banca && token.banca.aberta && !token.morto && !token.inconsciente);
  const loteDe = cat => Math.max(1, Number(cat && cat.lote) || 1);
  const precoDe = item => { const cat = catalog().item(item.catalogo); return item.preco ?? ((cat && cat.preco) || 0); };
  const nomeDe = item => { const cat = catalog().item(item.catalogo); return (cat && cat.nome) || 'Item'; };

  // ---------------- O que cada um vê ----------------
  const verItem = item => {
    const cat = catalog().item(item.catalogo) || {};
    return { id: item.id, catalogo: item.catalogo, nome: nomeDe(item), cat: cat.cat || '', resumo: cat.resumo || '', qtd: item.qtd, preco: precoDe(item), lote: loteDe(cat) };
  };
  function verBanca(viewer, scene, token) {
    const mestre = isGm(viewer);
    const { banca } = token;
    const perto = tokensDe(viewer, scene).filter(outro => noAlcance(scene, outro, token)).map(outro => outro.id);
    const dentro = mestre || perto.length > 0;
    return {
      token: token.id, nome: token.nome, perto, aberta: aberta(token),
      ...(dentro ? { fala: banca.fala, jeito: banca.jeito, compra: banca.compra, estoque: banca.estoque.map(verItem) } : {}),
      propostas: banca.propostas.filter(proposta => mestre || proposta.conta === viewer.conta).map(({ conta, ...proposta }) => proposta),
      ...(mestre ? { eb: banca.eb } : {})
    };
  }
  function paraQuem(viewer, scene, campaignId) {
    if (!scene) return [];
    return scene.tokens.filter(token => token.banca && (isGm(viewer) || (aberta(token) && tokenFor(viewer, scene, token, campaignId)))).map(token => verBanca(viewer, scene, token));
  }
  function enviar(connection, state) {
    const scene = sceneById(state, sceneIdOf(connection, state));
    const bancas = paraQuem(connection.viewer, scene, connection.campanha);
    const texto = JSON.stringify(bancas);
    if (connection.bancasVistas === texto) return;
    connection.bancasVistas = texto;
    sendEvent(connection, 'bancas', { bancas });
  }

  // ---------------- As contas ----------------
  // O item da ficha que o vendedor compra: { valor(qtd) } ou { motivo }.
  function avaliar(banca, linha, itens) {
    const cat = catalog().item(linha.catalogo) || catalog().porNome(linha.nome);
    if (!banca.compra) return { motivo: 'O vendedor não compra nada.' };
    if (!cat || !cat.preco) return { motivo: `${linha.nome}: sem preço no catálogo; fale com o mestre.` };
    if (linha.instaladoEm || (linha.tipo === 'cyberware' && linha.instalado)) return { motivo: `${cat.nome}: está instalado; tire antes de vender.` };
    if (COMPRA[banca.compra] && !COMPRA[banca.compra].includes(cat.cat)) return { motivo: `O vendedor só compra ${RAMO[banca.compra]}.` };
    if (itens.some(outra => outra !== linha && (outra.instaladoEm === linha.id || String((outra.grade && outra.grade.lugar) || '') === `mochila:${linha.id}`))) return { motivo: `${cat.nome}: tire o que está dentro antes de vender.` };
    return { cat, valor: qtd => Math.floor((cat.preco / loteDe(cat)) * qtd * REVENDA) };
  }
  // Um lado do negócio: cada pedido uma vez, com a quantidade inteira.
  function linhas(pedidos, chave) {
    const lados = Array.isArray(pedidos) ? pedidos : [];
    if (lados.length > MAX_LINHAS) throw fail(400, `Até ${MAX_LINHAS} itens de cada lado.`);
    const vistos = new Set();
    return lados.map(pedido => {
      const id = String((pedido && pedido[chave]) || '');
      const qtd = Number(pedido && pedido.qtd);
      if (vistos.has(id)) throw fail(400, 'O mesmo item está duas vezes no negócio.');
      vistos.add(id);
      if (!Number.isSafeInteger(qtd) || qtd < 1) throw fail(400, 'Escolha uma quantidade inteira.');
      return { id, qtd };
    });
  }
  function conta(vendedor, doc, pedido) {
    const { banca } = vendedor;
    const leva = linhas(pedido.leva, 'id').map(({ id, qtd }) => {
      const item = banca.estoque.find(outro => outro.id === id);
      if (!item) throw fail(409, `${vendedor.nome} não tem mais esse item.`);
      if (qtd > (item.qtd ?? 99)) throw fail(409, `${nomeDe(item)}: ${vendedor.nome} só vende ${item.qtd ?? 99}.`);
      return { id, nome: nomeDe(item), qtd, unidades: qtd * loteDe(catalog().item(item.catalogo)), valor: precoDe(item) * qtd };
    });
    const itens = (doc && doc.mesa && doc.mesa.itens) || [];
    const da = linhas(pedido.da, 'item').map(({ id, qtd }) => {
      const linha = linhaDaFicha(doc, id);
      if (!linha) throw fail(409, 'Um item do negócio não está mais na ficha.');
      const { motivo, cat, valor } = avaliar(banca, linha, itens);
      if (motivo) throw fail(409, motivo);
      if (qtd > (Number(linha.qtd) || 1)) throw fail(400, `${cat.nome}: só tem ${Number(linha.qtd) || 1}.`);
      return { item: linha.id, nome: cat.nome || linha.nome, catalogo: cat.id, qtd, valor: valor(qtd) };
    });
    if (!leva.length && !da.length) throw fail(400, 'Ponha algo no negócio.');
    const soma = lado => lado.reduce((total, item) => total + item.valor, 0);
    return { leva, da, total: soma(leva) - soma(da) };
  }
  function podePagar(vendedor, doc, total) {
    const tem = Number(doc && doc.mesa && doc.mesa.dinheiro) || 0;
    if (total > tem) throw fail(409, `Faltam ${eb(total - tem)}.`);
    if (-total > vendedor.banca.eb) throw fail(409, `${vendedor.nome} só tem ${eb(vendedor.banca.eb)}.`);
  }
  // Fecha: o estoque e o dinheiro do vendedor saem já (dois não levam a última peça); depois a ficha, passo a passo, e o
  // que falhar desfaz os passos de trás para a frente.
  async function fechar({ state, viewer, campaignId, color, scene, vendedor, token, negocio, total }) {
    const { banca } = vendedor;
    podePagar(vendedor, readCharacter(campaignId, token.personagem), total);
    const saiu = negocio.leva.map(({ id, qtd }) => ({ item: banca.estoque.find(outro => outro.id === id), qtd }));
    for (const { item, qtd } of saiu) if (item.qtd !== null) item.qtd -= qtd;
    banca.eb += total;
    const desfazer = [];
    const ficha = token.personagem;
    try {
      const pacotes = await doCatalogo(negocio.leva.map((linha, i) => ({ id: saiu[i].item.catalogo, qtd: linha.unidades })));
      if (total) {
        await mexerNoDinheiro(campaignId, ficha, -total, `Negócio com ${vendedor.nome}`);
        desfazer.push(() => mexerNoDinheiro(campaignId, ficha, total, `Voltou: ${vendedor.nome}`));
      }
      for (const { item, qtd } of negocio.da) {
        const { pacote } = await tirarDaFicha(campaignId, ficha, item, { qtd });
        desfazer.push(() => porNaFicha(campaignId, ficha, pacote));
      }
      for (const pacote of pacotes) {
        const { item } = await porNaFicha(campaignId, ficha, pacote);
        if (item) desfazer.push(() => tirarDaFicha(campaignId, ficha, item.id, { qtd: pacote.qtd }));
      }
    } catch (error) {
      for (const volta of desfazer.reverse()) await volta().catch(falha => console.error('Mesa: desfazer o negócio', falha));
      for (const { item, qtd } of saiu) if (item.qtd !== null) item.qtd += qtd;
      banca.eb -= total;
      throw error;
    }
    // O que ele comprou vai para a prateleira, pelo preço da tabela.
    for (const { catalogo, qtd } of negocio.da) {
      const compras = Math.floor(qtd / loteDe(catalog().item(catalogo)));
      const igual = banca.estoque.find(item => item.catalogo === catalogo && item.preco === null);
      if (igual) { if (igual.qtd !== null) igual.qtd += compras; } else if (banca.estoque.length < MAX_ESTOQUE) banca.estoque.push({ id: newId(), catalogo, qtd: compras, preco: null });
    }
    banca.estoque = banca.estoque.filter(item => item.qtd !== 0);
    await gravarJa(campaignId);
    const nomes = lado => lista(lado.map(item => rotulo(item.nome, item.unidades || item.qtd)));
    const partes = [negocio.leva.length ? `comprou ${nomes(negocio.leva)}` : '', negocio.da.length ? `vendeu ${nomes(negocio.da)}` : ''].filter(Boolean).join(' e ');
    const dinheiro = total > 0 ? ` Pagou ${eb(total)}.` : total < 0 ? ` Recebeu ${eb(-total)}.` : '';
    return { bancas: true, tokens: true, fichas: true, registro: contar(state, scene, token, viewer, color, `${token.nome} ${partes} com ${vendedor.nome}.${dinheiro}`, campaignId), resultado: { fechou: true } };
  }

  function vendedorArg(state, viewer, id, campaignId) {
    const { scene, token } = tokenArg(state, viewer, id);
    if (!token.banca || (!isGm(viewer) && (!aberta(token) || !tokenFor(viewer, scene, token, campaignId)))) throw fail(404, 'Aqui não há banca aberta.');
    return { scene, vendedor: token };
  }
  const propostaArg = (viewer, vendedor, id) => {
    const proposta = vendedor.banca.propostas.find(item => item.id === String(id || ''));
    if (!proposta || (!isGm(viewer) && proposta.conta !== viewer.conta)) throw fail(404, 'Essa proposta não está mais aqui.');
    return proposta;
  };
  const tirarProposta = (vendedor, proposta) => { vendedor.banca.propostas = vendedor.banca.propostas.filter(item => item !== proposta); };
  // Fecha uma proposta que esperava: a conta de novo (o estoque e a ficha podem ter mudado), pelo preço combinado.
  async function fecharProposta({ state, viewer, campaignId, color, scene, vendedor, proposta, total }) {
    const token = scene.tokens.find(item => item.id === proposta.token);
    if (!token) throw fail(409, `${proposta.nome} não está mais na cena.`);
    const negocio = conta(vendedor, readCharacter(campaignId, token.personagem), proposta);
    tirarProposta(vendedor, proposta);
    try { return await fechar({ state, viewer, campaignId, color, scene, vendedor, token, negocio, total }); } catch (error) { vendedor.banca.propostas.push(proposta); throw error; }
  }

  const operations = {
    // { token, vendedor }: o que o vendedor paga por item da ficha, para montar a janela.
    'banca.ficha': { local: true, run({ state, viewer, body, campaignId }) {
      prontas();
      const { vendedor } = vendedorArg(state, viewer, body.vendedor, campaignId);
      const { scene, token } = quemAge(state, viewer, body.token);
      exigirAlcance(viewer, scene, token, vendedor, vendedor.nome);
      const doc = readCharacter(campaignId, token.personagem);
      const itens = (doc && doc.mesa && doc.mesa.itens) || [];
      const vende = itens.map(linha => ({ linha, ...avaliar(vendedor.banca, linha, itens) })).filter(item => !item.motivo)
        .map(({ linha, cat, valor }) => ({ item: `foundry:${linha.id}`, nome: cat.nome || linha.nome, catalogo: cat.id, tipo: linha.tipo, qtd: Number(linha.qtd) || 1, cada: valor(1), valor: valor(Number(linha.qtd) || 1), tabela: cat.preco / loteDe(cat) }));
      return { resultado: { saldo: Number(doc && doc.mesa && doc.mesa.dinheiro) || 0, vende } };
    } },
    // { token, vendedor, leva: [{ id, qtd }], da: [{ item, qtd }], total }: total é o que a janela mostrou.
    'banca.negociar': { async run({ state, viewer, body, campaignId, color }) {
      prontas();
      const { scene: cena, vendedor } = vendedorArg(state, viewer, body.vendedor, campaignId);
      const { scene, token } = quemAge(state, viewer, body.token);
      if (scene !== cena) throw fail(409, `${vendedor.nome} não está nesta cena.`);
      exigirAlcance(viewer, scene, token, vendedor, vendedor.nome);
      const doc = readCharacter(campaignId, token.personagem);
      const negocio = conta(vendedor, doc, body);
      if (negocio.total !== Number(body.total)) throw fail(409, 'O preço mudou enquanto você montava o negócio: confira de novo.');
      if (isGm(viewer) || vendedor.banca.jeito === 'aberto') return fechar({ state, viewer, campaignId, color, scene, vendedor, token, negocio, total: negocio.total });
      podePagar(vendedor, doc, negocio.total);
      // Uma proposta por personagem: a nova toma o lugar da que esperava.
      vendedor.banca.propostas = [...vendedor.banca.propostas.filter(item => item.personagem !== token.personagem),
        { id: newId(), conta: viewer.conta, token: token.id, personagem: token.personagem, nome: token.nome, ...negocio, estado: 'espera', fala: '' }];
      return { bancas: true, resultado: { fechou: false } };
    } },
    // { vendedor, proposta }: aceita a contraproposta do mestre.
    'banca.aceitar': { async run({ state, viewer, body, campaignId, color }) {
      const { scene, vendedor } = vendedorArg(state, viewer, body.vendedor, campaignId);
      const proposta = propostaArg(viewer, vendedor, body.proposta);
      if (proposta.estado !== 'contra') throw fail(409, 'O mestre ainda não respondeu.');
      return fecharProposta({ state, viewer, campaignId, color, scene, vendedor, proposta, total: proposta.contra });
    } },
    // { vendedor, proposta }: desiste, ou tira da frente a recusada.
    'banca.desistir': { run({ state, viewer, body, campaignId }) {
      const { vendedor } = vendedorArg(state, viewer, body.vendedor, campaignId);
      tirarProposta(vendedor, propostaArg(viewer, vendedor, body.proposta));
      return { bancas: true };
    } },

    // ---------------- Só o mestre ----------------
    // { vendedor, proposta, resposta: 'fechar' | 'contra' | 'recusar', total, fala }.
    'banca.responder': { mestre: true, async run({ state, viewer, body, campaignId, color }) {
      const { scene, vendedor } = vendedorArg(state, viewer, body.vendedor, campaignId);
      const proposta = propostaArg(viewer, vendedor, body.proposta);
      if (body.resposta === 'fechar') return fecharProposta({ state, viewer, campaignId, color, scene, vendedor, proposta, total: proposta.total });
      if (!['contra', 'recusar'].includes(body.resposta)) throw fail(400, 'Escolha fechar, outro preço ou recusar.');
      if (body.resposta === 'contra') {
        if (!Number.isSafeInteger(body.total) || Math.abs(body.total) > 9_999_999) throw fail(400, 'Escreva o preço em eurodólares.');
        proposta.contra = body.total;
      }
      proposta.estado = body.resposta === 'contra' ? 'contra' : 'recusada';
      proposta.fala = line(body.fala, 200);
      return { bancas: true };
    } },
    // { token, aberta, fala, jeito, compra, eb, por: [{ catalogo, qtd, preco }], item: { id, qtd, preco }, tirar }: muda só
    // o que veio. Em por e item, qtd null não acaba, e preco null é o do catálogo.
    'banca.editar': { mestre: true, run({ state, viewer, body }) {
      const { token } = tokenArg(state, viewer, body.token);
      if (token.tipo !== 'npc') throw fail(400, 'Só um NPC abre banca.');
      const banca = token.banca || { aberta: true, fala: '', jeito: 'mestre', compra: '', eb: 0, estoque: [], propostas: [] };
      const novos = (Array.isArray(body.por) ? body.por : []).map(novo => ({ ...novo, catalogo: String((novo && novo.catalogo) || '') }));
      if (novos.some(novo => !catalog().item(novo.catalogo))) throw fail(400, 'Esse item não está no catálogo.');
      if (new Set([...banca.estoque.map(item => item.catalogo), ...novos.map(novo => novo.catalogo)]).size > MAX_ESTOQUE) throw fail(400, `Até ${MAX_ESTOQUE} itens na banca.`);
      const numeros = item => ({ qtd: item.qtd === null || item.qtd === undefined ? null : int(item.qtd, 1, 999, 1), preco: item.preco === null || item.preco === undefined ? null : quantia(item.preco) });
      if (body.aberta !== undefined) banca.aberta = Boolean(body.aberta);
      if (body.fala !== undefined) banca.fala = line(body.fala, 200);
      if (JEITOS.includes(body.jeito)) banca.jeito = body.jeito;
      if (Object.hasOwn(COMPRA, body.compra ?? '-')) banca.compra = body.compra;
      if (body.eb !== undefined) banca.eb = quantia(body.eb);
      if (body.tirar) banca.estoque = banca.estoque.filter(item => item.id !== String(body.tirar));
      const mudado = body.item && banca.estoque.find(item => item.id === String(body.item.id));
      if (mudado) for (const campo of ['qtd', 'preco']) if (body.item[campo] !== undefined) mudado[campo] = numeros(body.item)[campo];
      for (const novo of novos) {
        const igual = banca.estoque.find(item => item.catalogo === novo.catalogo);
        if (igual) Object.assign(igual, numeros(novo)); else banca.estoque.push({ id: newId(), catalogo: novo.catalogo, ...numeros(novo) });
      }
      token.banca = banca;
      return { bancas: true };
    } }
  };

  return {
    operations,
    estado(connection, state) {
      const bancas = paraQuem(connection.viewer, sceneById(state, sceneIdOf(connection, state)), connection.campanha);
      connection.bancasVistas = JSON.stringify(bancas);
      return { bancas };
    },
    depois(connection, state, effects) {
      if (effects.bancas || effects.tokens || effects.paredes || effects.nevoa || effects.cena || effects.ativa || effects.cenas) enviar(connection, state);
    },
    enviar
  };
};

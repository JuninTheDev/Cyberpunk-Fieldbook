// As trocas pela wiki entre as sessões (o C126; o plano em foundry-sistema/trocas-plano/PLANO.md, 7, e o anexo
// equipe/arquitetura.md, 5). Carregada pelo api-personagens.js, que dá as rotas e quem é quem.
//
// O jogador propõe, do personagem dele, ao personagem de um colega da mesma campanha: o que dá (itens da ficha da mesa
// e eurodólares) e um recado ("quero a escopeta"). O outro põe o lado dele, ou não, e aceita. Qualquer mudança solta o
// aceite do outro: a versão, como no Foundry (foundry-sistema/scripts/compartilhado/regras-troca.mjs, o mesmo arquivo,
// carregado com import()). Aceita pelos dois na mesma versão, a troca fica pronta e espera a mesa: o Foundry do mestre
// ativo lê as prontas quando o mundo abre (/api/trocas/pendentes), faz pelo executor de sempre (tudo ou nada, pelo
// Balcão) e responde: feita ou recusada, com o motivo.
//
// Cada um só vê as ofertas, nunca o inventário do outro (a decisão 8). O item oferecido fica reservado: não entra noutra
// troca, e a fila do inventário não o mexe. Com a mesa da campanha aberta, a troca é no Foundry. A proposta sem resposta
// sai em 7 dias; as que terminaram ficam 30 dias. Guardadas em personagens/trocas/trocas.json: { trocas }.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const DIA = 24 * 60 * 60 * 1000;
const EXPIRA = 7 * DIA;
const GUARDA = 30 * DIA;
const MAXIMO_POR_PERSONAGEM = 10;
const MAXIMO_DE_ITENS = 20;
const regrasDaTroca = path.join(__dirname, 'foundry-sistema', 'scripts', 'compartilhado', 'regras-troca.mjs');
const texto = (valor, maximo) => String(valor ?? '').trim().slice(0, maximo);

const MESA_ABERTA = 'A mesa está aberta: troque pelo Foundry.';
const PRONTA_NA_MESA = 'A mesa está aberta: o Foundry está fazendo esta troca (o mestre a recusa no Balcão).';
const NAO_ACHEI = 'Troca não encontrada.';

module.exports.createTrades = function createTrades({ charactersDir, writeJsonAtomic, lockOn, newId }) {
  const dir = path.join(charactersDir, 'trocas');
  const file = path.join(dir, 'trocas.json');
  let rules = null;
  const loadRules = () => rules || (rules = import(pathToFileURL(regrasDaTroca).href));
  const readRaw = () => {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(data.trocas) ? data.trocas : [];
    } catch { return []; }
  };
  // A proposta sem resposta em 7 dias sai (cancelada, com o motivo); a que terminou há mais de 30 dias some.
  const tidy = (trocas, r, now) => trocas
    .map(troca => (troca.estado === 'aberta' && now - Date.parse(troca.atualizada) > EXPIRA ? { ...troca, estado: 'cancelada', motivo: 'Ninguém respondeu em 7 dias.', atualizada: new Date(now).toISOString() } : troca))
    .filter(troca => !r.FINAIS.includes(troca.estado) || now - Date.parse(troca.atualizada) <= GUARDA);
  async function read() {
    const r = await loadRules();
    return tidy(readRaw(), r, Date.now());
  }
  const save = trocas => { fs.mkdirSync(dir, { recursive: true }); return writeJsonAtomic(file, { trocas }); };
  const stamp = (troca, now) => ({ ...troca, atualizada: new Date(now).toISOString() });

  // A oferta como chega: os itens pelo id e a quantidade (o nome e o tipo vêm da ficha da mesa), e os eb.
  function cleanOffer(input, ator) {
    const lista = Array.isArray(input && input.itens) ? input.itens.slice(0, MAXIMO_DE_ITENS) : [];
    const itens = lista.map(oferecido => {
      const id = texto(oferecido && oferecido.id, 64);
      const item = ator.itens.find(outro => outro.id === id);
      return { id, quantidade: Number(oferecido && oferecido.quantidade), ...(item ? { nome: item.name } : {}) };
    });
    return { itens, eb: Number(input && input.eb !== undefined ? input.eb : 0) };
  }

  // A oferta de um lado contra a ficha da mesa de agora: a regra do Foundry (o item que não existe, a quantidade, o
  // cyberware instalado, o instalado em outro, o eb acima do saldo), os eb e os itens já prometidos noutras trocas.
  function checkOffer(r, trocas, doc, oferta, menos) {
    const ator = r.atorDaFichaDaMesa(doc.mesa, { id: doc.id, nome: doc.nome || '' });
    const motivos = r.conferirOferta(ator, oferta, { emCombate: doc.mesa.emCombate === true });
    const prometidos = r.ebPrometidos(trocas, doc.id, { menos });
    if (Number.isSafeInteger(oferta.eb) && oferta.eb <= ator.dinheiro && oferta.eb > ator.dinheiro - prometidos) {
      motivos.push(`${ator.nome || 'O personagem'} tem ${ator.dinheiro}eb, e ${prometidos}eb já estão prometidos noutra troca.`);
    }
    const reservados = r.itensReservados(trocas, doc.id, { menos });
    for (const item of oferta.itens) if (reservados.has(item.id)) motivos.push(`${item.nome || 'Um item'} já está noutra troca.`);
    return { ator, motivos };
  }

  // A troca como sai para quem vê: os dois lados (o nome, a oferta com o nome de cada item, se aceitou a versão de
  // agora), o recado, o estado, o motivo e o lado de quem vê (null para o mestre).
  function view(troca, meuLado = null) {
    const lado = l => ({
      personagem: troca.lados[l].ator, nome: troca.lados[l].nome,
      oferta: { itens: troca.lados[l].oferta.itens.map(item => ({ id: item.id, nome: item.nome || 'item', quantidade: item.quantidade })), eb: troca.lados[l].oferta.eb },
      aceitou: troca.lados[l].travou === troca.versao
    });
    return {
      id: troca.id, estado: troca.estado, versao: troca.versao, recado: troca.recado || '', motivo: troca.motivo || '', criada: troca.criada, atualizada: troca.atualizada,
      campanha: troca.campanha, meuLado, lados: { a: lado('a'), b: lado('b') }, ...(troca.recibo ? { recibo: troca.recibo } : {})
    };
  }

  // As trocas de uns personagens (os do jogador), ou da campanha (o mestre).
  async function list({ personagens = null, campanha = '' } = {}) {
    const r = await loadRules();
    return (await read()).filter(troca => (!campanha || troca.campanha === campanha) && (!personagens || r.LADOS.some(l => personagens.has(troca.lados[l].ator))))
      .sort((x, y) => String(y.atualizada).localeCompare(String(x.atualizada)));
  }

  // Uma proposta nova: de (o personagem de quem propõe), para (o do colega), a oferta e o recado. Fica aceita por quem
  // propôs. Devolve { status, data }.
  async function propose({ de, para, campanha, oferta: input, recado, criador, aberta }) {
    const r = await loadRules();
    if (aberta) return { status: 409, data: { erro: MESA_ABERTA } };
    return lockOn(file, async () => {
      const now = Date.now();
      const trocas = await read();
      const ativas = trocas.filter(troca => !r.FINAIS.includes(troca.estado));
      for (const doc of [de, para]) {
        if (ativas.filter(troca => r.ladoDoAtor(troca, doc.id)).length >= MAXIMO_POR_PERSONAGEM) return { status: 429, data: { erro: `${doc.nome || 'O personagem'} já tem ${MAXIMO_POR_PERSONAGEM} trocas abertas: termine alguma antes.` } };
      }
      if (ativas.some(troca => r.ladoDoAtor(troca, de.id) === 'a' && troca.lados.b.ator === para.id)) return { status: 409, data: { erro: `Você já tem uma proposta aberta para ${para.nome || 'este personagem'}: mude a que existe.` } };
      const ator = r.atorDaFichaDaMesa(de.mesa, { id: de.id, nome: de.nome || '' });
      const oferta = cleanOffer(input, ator);
      const recadoLimpo = texto(recado, 300);
      if (!oferta.itens.length && !oferta.eb && !recadoLimpo) return { status: 400, data: { erro: 'Ponha algo na proposta: um item, eurodólares ou o que você quer em troca.' } };
      const { motivos } = checkOffer(r, trocas, de, oferta, '');
      if (motivos.length) return { status: 409, data: { erro: motivos.join(' ') } };
      let troca = r.novaTroca({ id: newId(), a: { id: de.id, nome: de.nome || '' }, b: { id: para.id, nome: para.nome || '' }, criador: texto(criador, 80), agora: new Date(now).toISOString() });
      troca = { ...troca, origem: 'wiki', campanha, recado: recadoLimpo };
      troca.lados.a.oferta = oferta;
      troca = r.travar(troca, 'a', troca.versao).troca;
      troca = stamp(troca, now);
      await save([...trocas, troca]);
      return { status: 201, data: { troca: view(troca, 'a') } };
    });
  }

  // Mudar o seu lado (com a versão que a pessoa via: a velha, 409). O seu lado fica aceito; o do outro, solto.
  async function change({ id, lado, doc, oferta: input, versao, aberta }) {
    const r = await loadRules();
    if (aberta) return { status: 409, data: { erro: MESA_ABERTA } };
    return lockOn(file, async () => {
      const now = Date.now();
      const trocas = await read();
      const troca = trocas.find(t => t.id === id);
      if (!troca) return { status: 404, data: { erro: NAO_ACHEI } };
      if (troca.estado !== 'aberta') return { status: 409, data: { erro: troca.estado === 'pronta' ? 'Os dois já aceitaram: a troca espera a mesa.' : 'A troca já terminou.', troca: view(troca, lado) } };
      if (Number(versao) !== troca.versao) return { status: 409, data: { erro: 'A troca mudou enquanto você mexia: confira de novo.', troca: view(troca, lado) } };
      const ator = r.atorDaFichaDaMesa(doc.mesa, { id: doc.id, nome: doc.nome || '' });
      const oferta = cleanOffer(input, ator);
      const { motivos } = checkOffer(r, trocas, doc, oferta, troca.id);
      if (motivos.length) return { status: 409, data: { erro: motivos.join(' ') } };
      let nova = r.mudarOferta(troca, lado, oferta).troca;
      nova = r.travar(nova, lado, nova.versao).troca;
      nova = stamp({ ...nova, motivo: '' }, now);
      await save(trocas.map(t => (t.id === id ? nova : t)));
      return { status: 200, data: { troca: view(nova, lado) } };
    });
  }

  // Aceitar a versão de agora (a que a pessoa viu). Com os dois, a troca fica pronta: as duas ofertas são conferidas de
  // novo com as fichas da mesa de agora. executar (a campanha com a mesa na wiki): a troca acontece neste mesmo pedido, nos
  // dois personagens, tudo ou nada; se não der, ela continua aberta, e o motivo volta.
  async function accept({ id, lado, versao, docs, aberta, executar = null }) {
    const r = await loadRules();
    if (aberta) return { status: 409, data: { erro: MESA_ABERTA } };
    return lockOn(file, async () => {
      const now = Date.now();
      const trocas = await read();
      const troca = trocas.find(t => t.id === id);
      if (!troca) return { status: 404, data: { erro: NAO_ACHEI } };
      if (troca.estado !== 'aberta') return { status: 409, data: { erro: troca.estado === 'pronta' ? 'Os dois já aceitaram: a troca espera a mesa.' : 'A troca já terminou.', troca: view(troca, lado) } };
      const { troca: travada, motivo } = r.travar(troca, lado, Number(versao));
      if (motivo) return { status: 409, data: { erro: 'A troca mudou: confira de novo antes de aceitar.', troca: view(troca, lado) } };
      for (const l of r.LADOS) {
        const doc = docs[l];
        if (!doc || !doc.mesa) return { status: 409, data: { erro: `${troca.lados[l].nome || 'O outro personagem'} não está mais na mesa.` } };
        const { motivos } = checkOffer(r, trocas, doc, troca.lados[l].oferta, troca.id);
        if (motivos.length) return { status: 409, data: { erro: motivos.join(' ') } };
      }
      let nova = travada;
      if (r.osDoisTravaram(nova)) {
        if (r.LADOS.every(l => !nova.lados[l].oferta.itens.length && !nova.lados[l].oferta.eb)) return { status: 409, data: { erro: 'Nada muda de mão: ponha um item ou eurodólares antes de aceitar.' } };
        nova = { ...nova, estado: 'pronta' };
        for (const l of r.LADOS) nova.lados[l].fechou = nova.versao;
        if (executar) {
          const { erro } = await executar(nova);
          if (erro) return { status: 409, data: { erro, troca: view(troca, lado) } };
          nova = { ...nova, estado: 'concluida', motivo: '' };
        }
      }
      nova = stamp(nova, now);
      await save(trocas.map(t => (t.id === id ? nova : t)));
      return { status: 200, data: { troca: view(nova, lado) } };
    });
  }

  // A pronta que esperava o Foundry, quando a mesa da campanha passa para a wiki: acontece agora, ou cancela com o motivo.
  async function finish(id, executar) {
    return lockOn(file, async () => {
      const trocas = await read();
      const troca = trocas.find(t => t.id === id);
      if (!troca || troca.estado !== 'pronta') return;
      const { erro } = await executar(troca);
      const nova = stamp({ ...troca, estado: erro ? 'cancelada' : 'concluida', motivo: erro ? texto(erro, 300) : '' }, Date.now());
      await save(trocas.map(t => (t.id === id ? nova : t)));
    });
  }

  // Desistir (quem propôs), recusar (o outro) ou o mestre cancelar, com o motivo. A pronta também sai (antes de a mesa
  // fazer).
  async function cancel({ id, lado, quem, motivo, aberta = false }) {
    const r = await loadRules();
    return lockOn(file, async () => {
      const now = Date.now();
      const trocas = await read();
      const troca = trocas.find(t => t.id === id);
      if (!troca) return { status: 404, data: { erro: NAO_ACHEI } };
      // A pronta, com a mesa aberta, é do Foundry: ele a faz ou recusa (cancelar aqui deixaria a troca feita na mesa).
      if (troca.estado === 'pronta' && aberta) return { status: 409, data: { erro: PRONTA_NA_MESA, troca: view(troca, lado) } };
      const frase = texto(motivo, 200);
      const padrao = !lado ? 'O mestre cancelou a troca.' : lado === 'a' ? `${quem} retirou a proposta.` : `${quem} recusou a proposta.`;
      const { troca: cancelada, motivo: erro } = r.cancelar(troca, frase ? `${padrao} ${frase}` : padrao);
      if (erro) return { status: 409, data: { erro, troca: view(troca, lado) } };
      const nova = stamp(cancelada, now);
      await save(trocas.map(t => (t.id === id ? nova : t)));
      return { status: 200, data: { troca: view(nova, lado) } };
    });
  }

  // As prontas, para o Foundry do mestre (da campanha do mundo).
  async function pending(campanha = '') {
    return (await read()).filter(troca => troca.estado === 'pronta' && (!campanha || troca.campanha === campanha));
  }

  // A mesa fez (feita, com o recibo) ou recusou (com o motivo). Decidir de novo do mesmo jeito não muda nada (a resposta
  // que se perdeu).
  async function decide(id, estado, { motivo = '', recibo = '' } = {}) {
    return lockOn(file, async () => {
      const trocas = await read();
      const troca = trocas.find(t => t.id === id);
      if (!troca) return { status: 404, data: { erro: NAO_ACHEI } };
      const final = estado === 'feita' ? 'concluida' : 'cancelada';
      if (troca.estado !== 'pronta') return troca.estado === final ? { status: 200, data: { troca: view(troca) } } : { status: 409, data: { erro: `Esta troca está ${troca.estado}.`, troca: view(troca) } };
      const nova = stamp({ ...troca, estado: final, motivo: final === 'concluida' ? '' : `A mesa recusou: ${texto(motivo, 300) || 'a troca não fechou.'}`, ...(final === 'concluida' ? { recibo: texto(recibo, 12) } : {}) }, Date.now());
      await save(trocas.map(t => (t.id === id ? nova : t)));
      return { status: 200, data: { troca: view(nova) } };
    });
  }

  // Os itens reservados de um personagem (as trocas abertas e prontas): a fila do inventário os recusa.
  function reserved(personagem) {
    const reservados = new Set();
    for (const troca of readRaw()) {
      if (!['aberta', 'pronta'].includes(troca.estado) || troca.estado === 'aberta' && Date.now() - Date.parse(troca.atualizada) > EXPIRA) continue;
      for (const l of ['a', 'b']) if (troca.lados[l].ator === personagem) for (const item of troca.lados[l].oferta.itens) reservados.add(item.id);
    }
    return reservados;
  }

  const sideOf = (troca, personagens) => ['a', 'b'].find(l => personagens.has(troca.lados[l].ator)) || null;
  const find = async id => (await read()).find(troca => troca.id === id) || null;

  return { list, propose, change, accept, finish, cancel, pending, decide, reserved, view, sideOf, find, MESA_ABERTA, PRONTA_NA_MESA };
};

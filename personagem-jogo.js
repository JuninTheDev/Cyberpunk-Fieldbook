// O estado de jogo do personagem que a mesa da wiki guarda (doc.jogo): HP, SP (com a ablação), Sorte, Humanidade,
// dinheiro, Pontos de Melhoria, reputação, a munição no pente (e a carga, o ferrolho e a coronha das armas de 2077), o
// uso e a quantidade de cada item, as lesões críticas e o Death Save. Compartilhado pela wiki (a ficha), pela API (os
// números da lista de Personagens) e pela mesa da wiki (Tabletop/mesa-api.js).
//
// Até a mesa da wiki substituir o Foundry, ele também manda a ficha (doc.mesa, a cada mudança no ator): vale o mais
// recente dos dois, pela hora do servidor (doc.jogo.quando contra doc.mesa.recebido). Quando o Foundry é o mais
// recente, nada de doc.jogo vale; quando a mesa grava de novo, ela parte do que vale agora (não ressuscita o antigo).
// Os máximos são sempre os da ficha: a do Foundry, se ele já mandou; senão, a da criação (doc.resultado).
//
// Numa campanha com a mesa na wiki, a ficha é uma só: a ficha viva (doc.mesa com dona: 'wiki', o ficha-viva.js). Não há
// doc.jogo: a mesa grava direto nela, pelo gravar daqui, e todos leem dela.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.characterGame = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  const instante = valor => { const t = Date.parse(valor || ''); return Number.isFinite(t) ? t : 0; };
  const numero = valor => { const n = Number.parseInt(valor && typeof valor === 'object' ? valor.value : valor, 10); return Number.isFinite(n) ? n : 0; };
  // Um número gravado (null, vazio e ausente não contam: Number(null) seria 0).
  const definido = valor => valor !== null && valor !== undefined && valor !== '' && Number.isFinite(Number(valor));
  const fichaDoFoundry = doc => (doc && doc.mesa && (Array.isArray(doc.mesa.itens) || (doc.mesa.hp && Number(doc.mesa.hp.max))) ? doc.mesa : null);
  // A ficha é da wiki? (a ficha viva, o ficha-viva.js)
  const viva = doc => Boolean(doc && doc.mesa && typeof doc.mesa === 'object' && doc.mesa.dona === 'wiki');
  // doc.jogo vale? (a mesa da wiki mexeu depois da última ficha do Foundry; na ficha viva, ele não existe)
  const jogoValido = doc => {
    if (!doc || viva(doc) || !doc.jogo || typeof doc.jogo !== 'object') return null;
    const mesa = fichaDoFoundry(doc);
    return !mesa || instante(doc.jogo.quando) >= instante(mesa.recebido) ? doc.jogo : null;
  };

  function hp(doc) {
    if (!doc) return null;
    const mesa = doc.mesa && doc.mesa.hp && Number(doc.mesa.hp.max) ? doc.mesa : null;
    const criado = Number(doc.resultado && doc.resultado.derivados && doc.resultado.derivados.hp) || 0;
    const max = mesa ? Number(mesa.hp.max) : criado;
    if (!max) return null;
    let atual = mesa ? Number(mesa.hp.atual) || 0 : max;
    const jogo = jogoValido(doc);
    if (jogo && jogo.hp && Number.isFinite(Number(jogo.hp.atual))) atual = Number(jogo.hp.atual);
    return { atual: Math.min(atual, max), max };
  }

  // Os números que só o mestre muda: o dinheiro, os Pontos de Melhoria e a reputação. null: a ficha não diz. Sem o
  // Foundry, o IP é o que o mestre deu na wiki menos o que o avanço gastou.
  const ganhosDeIp = doc => ((doc.ip && doc.ip.ganhos) || []).reduce((soma, item) => soma + (Number(item.qtd) || 0), 0);
  const gastosDeIp = doc => (Array.isArray(doc.avanco) ? doc.avanco : []).reduce((soma, item) => soma + Math.max(0, Number(item.custo) || 0), 0);
  function valores(doc) {
    if (!doc) return { dinheiro: null, ip: null, reputacao: null };
    const mesa = doc.mesa && typeof doc.mesa === 'object' ? doc.mesa : null;
    const criado = doc.resultado || {};
    const jogo = jogoValido(doc) || {};
    const daFicha = {
      dinheiro: mesa && definido(mesa.dinheiro) ? Number(mesa.dinheiro) : criado.dinheiro && definido(criado.dinheiro.saldo) ? Number(criado.dinheiro.saldo) : null,
      ip: mesa && definido(mesa.ip) ? Number(mesa.ip) : ganhosDeIp(doc) - gastosDeIp(doc),
      reputacao: mesa && definido(mesa.reputacao) ? Number(mesa.reputacao) : null
    };
    return Object.fromEntries(Object.entries(daFicha).map(([campo, valor]) => [campo, definido(jogo[campo]) ? Number(jogo[campo]) : valor]));
  }

  // O uso de cada item, como no criador (doc.resultado.itens) e no Foundry (equipped, carried, owned). A mesa mostra e
  // muda o uso das armas, armaduras, equipamento, roupa e cyberdecks, e a quantidade de tudo (a munição gasta na
  // recarga). O cyberware, os acessórios e os programas ficam na ficha da wiki: estão instalados em alguma coisa.
  const USOS = ['equipado', 'carregando', 'guardado'];
  const USO_DO_FOUNDRY = { equipped: 'equipado', carried: 'carregando', owned: 'guardado' };
  const COM_USO = new Set(['arma', 'armadura', 'item', 'roupa', 'deck']);
  const TIPO_DO_FOUNDRY = { weapon: 'arma', armor: 'armadura', ammo: 'municao', gear: 'item', drug: 'item', clothing: 'roupa', cyberdeck: 'deck' };
  // Onde instalar cyberware (a wiki, Dano, ferimentos e cura): o shopping (mall), a clínica e o hospital, do mais
  // simples ao mais completo. A peça pede um mínimo (o catálogo diz), e cada lugar tem a DV da cirurgia e o preço. O
  // chipware (notApplicable) encaixa no soquete, sem cirurgia.
  const LUGARES = ['mall', 'clinic', 'hospital'];
  const LUGAR = { mall: { nome: 'shopping', onde: 'no shopping', dv: 13, custo: 100 }, clinic: { nome: 'clínica', onde: 'na clínica', dv: 15, custo: 500 }, hospital: { nome: 'hospital', onde: 'no hospital', dv: 17, custo: 1000 } };
  // As compras que a loja entregou na mesa da wiki (o personagem sem o Foundry): linhas como as da criação.
  const comprasDe = jogo => (Array.isArray(jogo && jogo.compras) ? jogo.compras.filter(linha => linha && linha.uid && linha.id) : []);
  // Na ordem do kindOf do criador.
  const tipoDoCatalogo = cat => (cat.arma ? 'arma' : cat.municao ? 'municao' : cat.armadura ? 'armadura' : cat.acessorio ? '' : cat.deck ? 'deck'
    : cat.programa || cat.hardware || cat.cyber ? '' : cat.roupa ? 'roupa' : 'item');
  const LOCAIS = ['cabeca', 'corpo'];
  // Na ficha viva, cada armadura tem o SP dela (o de agora na linha, o máximo na regra) e a munição só serve se está com o
  // personagem: nem no esconderijo, nem no porta-malas, nem por organizar (o C135).
  const spMaximo = entrada => Object.fromEntries(LOCAIS.map(local => [local, Math.max(numero(entrada[local]), numero((((entrada.regra || {}).system || {}).sp || {})[local] && entrada.regra.system.sp[local].max))]));
  const longe = lugar => ['esconderijo', 'organizar'].includes(lugar) || /^(veiculo|mochila):/.test(String(lugar || ''));
  const USO_NO_FOUNDRY = { equipado: 'equipped', carregando: 'carried', guardado: 'owned' };
  const semPrefixo = id => String(id || '').replace(/^foundry:/, '');
  // O cyberware que fica no corpo; o resto precisa de uma base do mesmo tipo instalada.
  const NO_CORPO = ['cyberwareInternal', 'cyberwareExternal', 'fashionware', 'borgware'];
  // O que a peça pede para instalar (o chipware, nada).
  const cirurgiaDe = cyber => (LUGARES.includes(cyber.instalacao) ? cyber.instalacao : ['notApplicable', 'none'].includes(cyber.instalacao) ? '' : 'mall');

  // O nome do item da ficha viva: o da wiki (a ficha guarda o do sistema, em inglês), ou o que o dono deu a ele.
  const nomeNaFichaViva = (entrada, cat) => (cat && cat.nome && entrada.nome === cat.en ? cat.nome : String(entrada.nome || ''));

  // A ficha de jogo inteira. catalogo: { item(id), porNome(nome) } da loja (loja-catalogo.js), para as armas, a munição
  // e as armaduras da criação e para a classe das armas que vieram do Foundry.
  function ficha(doc, catalogo = {}) {
    const mesa = fichaDoFoundry(doc);
    const daWiki = viva(doc);
    const criado = (doc && doc.resultado) || {};
    const jogo = jogoValido(doc) || {};
    const stats = {};
    for (const [chave, valor] of Object.entries((mesa && mesa.stats) || criado.stats || (doc && doc.stats) || {})) stats[chave.toUpperCase()] = numero(valor);
    const item = id => (catalogo.item ? catalogo.item(id) : null);
    const porNome = nome => (nome && catalogo.porNome ? catalogo.porNome(nome) : null);
    const nomeDe = (entrada, cat) => (daWiki ? nomeNaFichaViva(entrada, cat) : String(entrada.nome || ''));

    // O inventário. Os ids são os da mesa: o uid da criação ou foundry:<id do item>. aceita: as variedades de munição de
    // cada arma (o catálogo diz; sem ele, só a de mesmo nome da carregada).
    const itens = [];
    const aceita = new Map();
    if (mesa && Array.isArray(mesa.itens)) {
      for (const entrada of mesa.itens) {
        const tipo = entrada && TIPO_DO_FOUNDRY[entrada.tipo];
        if (!tipo) continue;
        const cat = (daWiki && item(entrada.catalogo)) || porNome(entrada.nome);
        const linha = { id: `foundry:${entrada.id}`, nome: nomeDe(entrada, cat), tipo, qtd: Math.max(0, numero(entrada.qtd ?? 1)), uso: tipo === 'municao' ? '' : USO_DO_FOUNDRY[entrada.uso] || 'carregando', catalogo: cat ? cat.id : '' };
        if (tipo === 'municao') linha.variedade = (cat && cat.municao && cat.municao.variedade) || '';
        // Do Foundry vem o SP de agora de cada armadura (o máximo não vem: fica o mesmo).
        if (tipo === 'armadura' && ('cabeca' in entrada || 'corpo' in entrada)) linha.sp = { cabeca: numero(entrada.cabeca), corpo: numero(entrada.corpo) };
        if (tipo === 'armadura' && daWiki) linha.spMax = spMaximo(entrada);
        if (daWiki && tipo === 'municao' && longe((entrada.grade || {}).lugar)) linha.longe = true;
        if (tipo === 'arma') {
          const carregada = daWiki ? mesa.itens.find(outra => outra && entrada.carregada && outra.id === entrada.carregada && outra.tipo === 'ammo')
            : (entrada.dentroIds || []).map(id => mesa.itens.find(outra => outra && outra.id === id && outra.tipo === 'ammo')).find(Boolean);
          linha.arma = { id: linha.id, nome: linha.nome, classe: (cat && cat.arma && cat.arma.tipo) || '', dano: String(entrada.dano || ''), cdt: Number(entrada.cdt) || 1,
            pericia: entrada.pericia || '', distancia: Boolean(entrada.distancia), pente: entrada.pente && Number(entrada.pente.max) ? { atual: Number(entrada.pente.atual) || 0, max: Number(entrada.pente.max) } : null,
            municao: daWiki && carregada ? nomeDe(carregada, item(carregada.catalogo)) : entrada.municao || '', municaoId: carregada ? `foundry:${carregada.id}` : '' };
          if (daWiki && Number(entrada.maos)) linha.arma.maos = Number(entrada.maos);
          if (cat && cat.arma && Array.isArray(cat.arma.municao)) aceita.set(linha.id, cat.arma.municao);
        }
        itens.push(linha);
      }
    } else {
      // O que veio da criação e o que a loja entregou na mesa da wiki (doc.jogo.compras, no mesmo formato).
      const compras = new Set(comprasDe(jogo).map(linha => linha.uid));
      const linhas = [...(Array.isArray(criado.itens) ? criado.itens : []), ...comprasDe(jogo)];
      for (const linha of linhas) {
        const cat = linha && item(linha.id);
        const tipo = cat ? tipoDoCatalogo(cat) : '';
        if (!tipo) continue;
        const entrada = { id: linha.uid || linha.id, nome: linha.renomear || linha.nome || cat.nome, tipo, qtd: Math.max(0, numero(linha.qtd ?? 1)), uso: tipo === 'municao' ? '' : USOS.includes(linha.uso) ? linha.uso : 'carregando', catalogo: cat.id, ...(compras.has(linha.uid) ? { compra: true } : {}) };
        if (tipo === 'municao') entrada.variedade = cat.municao.variedade || '';
        // O escudo é à parte (como no criador): não entra no SP.
        if (tipo === 'armadura') entrada.sp = cat.armadura.escudo ? { cabeca: 0, corpo: 0 } : { cabeca: numero(cat.armadura.cabeca), corpo: numero(cat.armadura.corpo) };
        if (tipo === 'arma') {
          const pente = Number(cat.arma.pente);
          entrada.arma = { id: entrada.id, nome: entrada.nome, classe: cat.arma.tipo || '', dano: String(cat.arma.dano || ''), cdt: Number(cat.arma.cdt) || 1,
            pericia: cat.arma.pericia || '', distancia: Boolean(cat.arma.distancia), ...(Number(cat.arma.maos) ? { maos: Number(cat.arma.maos) } : {}),
            // Na montagem, a arma já vem carregada com a munição escolhida.
            pente: cat.arma.distancia && pente ? { atual: linha.municao ? pente : 0, max: pente } : null,
            municao: linha.municao ? (linhas.find(outra => outra.uid === linha.municao) || {}).nome || '' : '', municaoId: linha.municao || '' };
          if (Array.isArray(cat.arma.municao)) aceita.set(entrada.id, cat.arma.municao);
        }
        itens.push(entrada);
      }
      // A munição que a montagem pôs no pente saiu da caixa (como o Foundry faz na importação).
      for (const { arma } of itens.filter(entrada => entrada.arma && entrada.arma.pente && entrada.arma.municaoId)) {
        const caixa = itens.find(entrada => entrada.id === arma.municaoId && entrada.tipo === 'municao');
        if (caixa) caixa.qtd = Math.max(0, caixa.qtd - arma.pente.max);
      }
    }
    // O que a mesa mudou em cada item: o uso e a quantidade.
    const salvos = jogo.itens && typeof jogo.itens === 'object' ? jogo.itens : {};
    for (const entrada of itens) {
      const salvo = salvos[entrada.id];
      if (!salvo || typeof salvo !== 'object') continue;
      if (COM_USO.has(entrada.tipo) && USOS.includes(salvo.uso)) entrada.uso = salvo.uso;
      if (definido(salvo.qtd)) entrada.qtd = Math.max(0, Math.round(Number(salvo.qtd)));
    }
    // O que a mesa guarda de cada arma: a munição no pente (e qual), a carga da arma Tech, o ferrolho por manejar, a
    // coronha recolhida e a arma que saiu da mão (arremessada ou tomada no desarme: largada, e com quem ficou). E a
    // munição que o personagem tem e serve nela (para recarregar).
    const salvas = daWiki ? Object.fromEntries(mesa.itens.filter(linha => linha && linha.jogo && typeof linha.jogo === 'object').map(linha => [`foundry:${linha.id}`, linha.jogo]))
      : (jogo.armas && typeof jogo.armas === 'object') ? jogo.armas : {};
    for (const { arma } of itens.filter(entrada => entrada.arma)) {
      const salva = salvas[arma.id];
      if (salva && typeof salva === 'object') {
        if (arma.pente && definido(salva.pente)) arma.pente.atual = Math.max(0, Math.min(arma.pente.max, Number(salva.pente)));
        if (typeof salva.municao === 'string') {
          const caixa = itens.find(entrada => entrada.id === salva.municao && entrada.tipo === 'municao');
          arma.municaoId = caixa ? caixa.id : '';
          arma.municao = caixa ? caixa.nome : '';
        }
        if (salva.carga && typeof salva.carga === 'object') arma.carga = salva.carga;
        if (salva.ferrolho) arma.ferrolho = true;
        if (salva.coronha) arma.coronha = true;
        if (salva.largada) {
          arma.largada = true;
          if (salva.com) arma.com = String(salva.com).slice(0, 40);
        }
      }
      if (arma.pente) {
        // A munição que o catálogo não conhece (renomeada no Foundry) serve na arma em que já está.
        const serve = aceita.get(arma.id);
        const carregada = entrada => entrada.id === arma.municaoId || (Boolean(arma.municao) && entrada.nome === arma.municao);
        arma.municoes = itens.filter(entrada => entrada.tipo === 'municao' && !entrada.longe && (serve && entrada.variedade ? serve.includes(entrada.variedade) : carregada(entrada)))
          .map(entrada => ({ id: entrada.id, nome: entrada.nome, qtd: entrada.qtd }));
      }
    }
    // O que vai no cyberdeck (a NET da mesa): os programas e o hardware, cada um no deck em que está. Da criação e da loja:
    // o deck escolhido na montagem (doc.montagem) ou no pedido (o encaixe), se ainda couber; senão, o primeiro deck com slot
    // livre, como o criador monta; "-" fica solto. Do Foundry: o que está dentro do deck. em: o id do deck ('' solto). O
    // que a mesa mudou em cada programa (doc.jogo.programas): ativo, a REZ perdida e destruído.
    const noDeck = [];
    if (mesa && Array.isArray(mesa.itens)) {
      for (const entrada of mesa.itens) {
        if (!entrada || !['program', 'itemUpgrade'].includes(entrada.tipo)) continue;
        const deck = mesa.itens.find(outra => outra && outra.tipo === 'cyberdeck' && (outra.dentroIds || []).includes(entrada.id));
        const cat = (daWiki && item(entrada.catalogo)) || porNome(entrada.nome);
        noDeck.push({ id: `foundry:${entrada.id}`, nome: nomeDe(entrada, cat), tipo: entrada.tipo === 'program' ? 'programa' : 'hardware', catalogo: cat ? cat.id : '', qtd: 1, em: deck ? `foundry:${deck.id}` : '' });
      }
    } else {
      const montagem = (doc && doc.montagem) || {};
      const decks = itens.filter(entrada => entrada.tipo === 'deck').map(entrada => ({ id: entrada.id, livre: numero(((item(entrada.catalogo) || {}).deck || {}).slots) }));
      const pedidos = [];
      for (const linha of [...(Array.isArray(criado.itens) ? criado.itens : []), ...comprasDe(jogo)]) {
        const cat = linha && item(linha.id);
        const dados = cat && (cat.programa || cat.hardware);
        if (!dados) continue;
        const id = linha.uid || linha.id;
        const qtd = Math.max(1, numero(linha.qtd ?? 1));
        pedidos.push({ id, nome: linha.renomear || linha.nome || cat.nome, tipo: cat.programa ? 'programa' : 'hardware', catalogo: cat.id, qtd, em: '',
          tamanho: Math.max(1, numero(dados.tamanho)) * qtd, escolha: String(linha.em || (montagem[id] || {}).em || '') });
      }
      const caber = (pedido, deck) => { if (!deck || deck.livre < pedido.tamanho) return false; deck.livre -= pedido.tamanho; pedido.em = deck.id; return true; };
      for (const pedido of pedidos) if (pedido.escolha && pedido.escolha !== '-') caber(pedido, decks.find(deck => deck.id === pedido.escolha));
      for (const pedido of pedidos) if (!pedido.em && pedido.escolha !== '-') decks.some(deck => caber(pedido, deck));
      for (const { escolha, tamanho, ...resto } of pedidos) noDeck.push(resto);
    }
    const programasDoJogo = daWiki ? salvas : jogo.programas && typeof jogo.programas === 'object' ? jogo.programas : {};
    for (const entrada of noDeck) {
      const salvo = programasDoJogo[entrada.id];
      if (entrada.tipo !== 'programa' || !salvo || typeof salvo !== 'object') continue;
      if (salvo.ativo) entrada.ativo = true;
      if (definido(salvo.rezPerdida)) entrada.rezPerdida = Math.max(0, Number(salvo.rezPerdida));
      if (salvo.destruido) entrada.destruido = true;
      if (salvo.salvo) entrada.salvo = true;
    }

    // Armas à mão (equipadas ou carregadas; guardada não vai para a mesa), com o uso (a equipada ocupa a mão).
    const armas = itens.filter(entrada => entrada.arma && entrada.uso !== 'guardado').map(entrada => (entrada.uso ? { ...entrada.arma, uso: entrada.uso } : entrada.arma));

    // Armadura: o SP de cada local é o da armadura vestida (a maior, se houver duas). Do Foundry antigo, sem o SP de
    // cada armadura, vale o SP que ele mandou.
    let base = { cabeca: 0, corpo: 0 };
    const vestidas = itens.filter(entrada => entrada.tipo === 'armadura' && entrada.uso === 'equipado' && entrada.sp);
    if (mesa && mesa.sp && !itens.some(entrada => entrada.tipo === 'armadura' && entrada.sp)) base = { cabeca: numero(mesa.sp.cabeca), corpo: numero(mesa.sp.corpo) };
    else for (const entrada of vestidas) { const max = entrada.spMax || entrada.sp; base = { cabeca: Math.max(base.cabeca, max.cabeca), corpo: Math.max(base.corpo, max.corpo) }; }
    // Na ficha viva, o SP de agora é o da maior armadura vestida em cada local.
    const spAgora = daWiki ? Object.fromEntries(LOCAIS.map(local => [local, vestidas.length ? Math.max(...vestidas.map(entrada => entrada.sp[local])) : base[local]]))
      : jogo.sp && typeof jogo.sp === 'object' ? jogo.sp : {};
    const sp = Object.fromEntries(LOCAIS.map(local => [local, { atual: definido(spAgora[local]) ? Math.max(0, Math.min(base[local], Number(spAgora[local]))) : base[local], max: base[local] }]));
    // A penalidade da armadura pesada (RED p. 97): a maior das vestidas, em REF, DEX e MOVE. Na ficha viva, os STATs já
    // vêm com ela, e aqui ela só aparece; a do Foundry também já vem com os STATs dele, sem dizer quanto foi.
    const penalidade = mesa && !daWiki ? 0 : Math.max(0, ...vestidas.map(entrada => numero(((item(entrada.catalogo) || {}).armadura || {}).penalidade)));
    if (penalidade && !daWiki) for (const chave of ['REF', 'DEX', 'MOVE']) if (chave in stats) stats[chave] = Math.max(0, stats[chave] - penalidade);

    const sorteMax = (mesa && mesa.sorte && numero(mesa.sorte.max)) || stats.LUCK || 0;
    const sorteBase = mesa && mesa.sorte ? numero(mesa.sorte.atual) : sorteMax;
    // A Humanidade (sem ela na ficha, EMP × 10) e o EMP de agora, a Humanidade ÷ 10 para baixo (como o CORE do Foundry).
    // A máxima cai com o cyberware instalado na mesa (jogo.humanidadeMax).
    const fonte = (mesa && mesa.humanidade) || criado.humanidade || (stats.EMP ? { atual: stats.EMP * 10, max: stats.EMP * 10 } : null);
    const humanidade = fonte ? { atual: definido(jogo.humanidade) ? Number(jogo.humanidade) : numero(fonte.atual), max: definido(jogo.humanidadeMax) ? Number(jogo.humanidadeMax) : numero(fonte.max) } : null;
    // O cyberware que a loja entregou na mesa da wiki: para instalar ou instalado (onde, e a perda de Humanidade).
    const cyber = daWiki ? cyberDaFichaViva(mesa, catalogo) : mesa ? [] : comprasDe(jogo).map(linha => ({ linha, cat: item(linha.id) })).filter(({ cat }) => cat && cat.cyber).map(({ linha, cat }) => ({
      id: linha.uid, nome: linha.nome || cat.nome, tipo: cat.cyber.tipo || '', local: linha.local || '', instalacao: cirurgiaDe(cat.cyber),
      hl: numero(cat.cyber.hl), rolagem: String(cat.cyber.rolagem || '0'), borg: cat.cyber.tipo === 'borgware', instalado: Boolean(linha.instalado), lugar: linha.lugar || '', perda: numero(linha.perda)
    }));
    if (humanidade && (!mesa || definido(jogo.humanidade))) stats.EMP = Math.max(0, Math.floor(humanidade.atual / 10));
    return {
      stats, hp: hp(doc), sp, armas, penalidade, noDeck,
      sorte: { atual: definido(jogo.sorte) ? Math.max(0, Math.min(sorteMax, Number(jogo.sorte))) : sorteBase, max: sorteMax },
      humanidade, cyber, ...valores(doc),
      // O inventário como a mesa mostra: a arma leva o pente e a munição carregada.
      itens: itens.map(({ arma, ...resto }) => (arma ? { ...resto, pente: arma.pente, municao: arma.municao } : resto)),
      extrato: Array.isArray(jogo.extrato) ? jogo.extrato.slice(-30) : [],
      lesoes: Array.isArray(jogo.lesoes) ? jogo.lesoes.map(String) : ((mesa && Array.isArray(mesa.lesoes)) ? mesa.lesoes.map(String) : []),
      deathSave: Number(jogo.deathSave) || 0,
      morto: Boolean(jogo.morto),
      ...(daWiki ? { extrato: (mesa.extrato || []).slice(-30), deathSave: Number(mesa.deathSave) || 0, morto: Boolean(mesa.morto) } : {})
    };
  }
  // O cyberware da ficha viva que a mesa mostra: o que espera o mestre instalar e o que ele instalou pela mesa (onde, e a
  // perda de Humanidade). O que já veio instalado está na aba Cyberware da ficha.
  function cyberDaFichaViva(mesa, catalogo) {
    return mesa.itens.filter(linha => linha && linha.tipo === 'cyberware' && (!linha.instalado || linha.cirurgia)).map(linha => {
      const cat = (catalogo.item && catalogo.item(linha.catalogo)) || (catalogo.porNome && catalogo.porNome(linha.nome)) || {};
      const cyber = cat.cyber || {};
      const tipo = cyber.tipo || (linha.cyber || {}).tipo || '';
      return { id: `foundry:${linha.id}`, nome: nomeNaFichaViva(linha, cat), tipo, local: linha.local || linha.localPlanejado || '', instalacao: cirurgiaDe(cyber),
        hl: linha.semHumanidade ? 0 : numero(cyber.hl), rolagem: linha.semHumanidade ? '0' : String(cyber.rolagem || '0'), borg: tipo === 'borgware', instalado: Boolean(linha.instalado), lugar: (linha.cirurgia || {}).lugar || '', perda: numero((linha.cirurgia || {}).perda) };
    });
  }

  // O que a mesa grava em doc.jogo: parte do que vale agora e troca só os campos mudados. hp é o atual (número).
  function comJogo(doc, mudancas, quando = new Date().toISOString()) {
    const base = { ...(jogoValido(doc) || {}) };
    const novo = { ...base, ...mudancas, quando };
    if (mudancas.hp !== undefined && typeof mudancas.hp !== 'object') novo.hp = { atual: Math.round(Number(mudancas.hp) || 0) };
    // Cada arma, item e programa misturam com o que já tinham: gravar a carga não apaga o pente, nem o uso a quantidade.
    for (const campo of ['armas', 'itens', 'programas']) {
      if (!mudancas[campo]) continue;
      novo[campo] = { ...(base[campo] || {}) };
      for (const [id, valor] of Object.entries(mudancas[campo])) novo[campo][id] = { ...(novo[campo][id] || {}), ...valor };
    }
    return novo;
  }
  // Grava na ficha viva o que a mesa mudou: cada campo no lugar dele em doc.mesa (o SP na armadura vestida, o pente na
  // arma, o uso na linha do item). Muda o doc no lugar; a grade e os STATs, quem acerta depois é o ficha-viva.js (o
  // api-personagens.js chama em toda gravação). Sem a ficha viva, é o doc.jogo de sempre.
  function gravar(doc, mudancas, quando = new Date().toISOString()) {
    if (!viva(doc)) { doc.jogo = comJogo(doc, mudancas, quando); return doc; }
    const mesa = doc.mesa;
    const m = mudancas || {};
    const linhaDe = id => mesa.itens.find(linha => linha && String(linha.id) === semPrefixo(id));
    if (m.hp !== undefined) { const atual = Number(typeof m.hp === 'object' && m.hp ? m.hp.atual : m.hp); if (Number.isFinite(atual)) mesa.hp = { ...mesa.hp, atual: Math.min(Math.round(atual), numero(mesa.hp && mesa.hp.max)) }; }
    if (definido(m.sorte)) mesa.sorte = { ...mesa.sorte, atual: Math.max(0, Math.min(numero(mesa.sorte && mesa.sorte.max), Number(m.sorte))) };
    if (definido(m.humanidadeMax)) mesa.humanidade = { ...mesa.humanidade, max: Number(m.humanidadeMax) };
    if (definido(m.humanidade)) mesa.humanidade = { ...mesa.humanidade, atual: Number(m.humanidade) };
    for (const campo of ['dinheiro', 'ip', 'reputacao', 'deathSave']) if (definido(m[campo])) mesa[campo] = Number(m[campo]);
    if (m.morto !== undefined) mesa.morto = Boolean(m.morto);
    if (Array.isArray(m.lesoes)) mesa.lesoes = m.lesoes.map(String);
    if (Array.isArray(m.extrato)) mesa.extrato = m.extrato.slice(-30);
    for (const [id, valor] of Object.entries(m.armas || {})) {
      const linha = linhaDe(id);
      if (!linha || !valor || typeof valor !== 'object') continue;
      const { pente, municao, ...resto } = valor;
      if (definido(pente) && linha.pente) linha.pente = { ...linha.pente, atual: Math.max(0, Math.min(numero(linha.pente.max), Number(pente))) };
      if (typeof municao === 'string') { const caixa = municao && linhaDe(municao); Object.assign(linha, caixa ? { carregada: String(caixa.id), municao: String(caixa.nome || '') } : { carregada: '', municao: '' }); }
      if (Object.keys(resto).length) linha.jogo = { ...linha.jogo, ...resto };
    }
    for (const [id, valor] of Object.entries(m.programas || {})) { const linha = linhaDe(id); if (linha && valor && typeof valor === 'object') linha.jogo = { ...linha.jogo, ...valor }; }
    for (const [id, valor] of Object.entries(m.itens || {})) {
      const linha = linhaDe(id);
      if (!linha || !valor || typeof valor !== 'object') continue;
      if (USO_NO_FOUNDRY[valor.uso] && linha.tipo !== 'ammo') linha.uso = USO_NO_FOUNDRY[valor.uso];
      if (definido(valor.qtd)) linha.qtd = Math.max(0, Math.round(Number(valor.qtd)));
      for (const local of LOCAIS) if (valor.sp && definido(valor.sp[local])) linha[local] = Math.max(0, Math.min(spMaximo(linha)[local], Number(valor.sp[local])));
    }
    // O SP da mesa é o da armadura vestida: gastar tira das que passam dele; consertar volta na maior.
    for (const local of LOCAIS) {
      if (!m.sp || !definido(m.sp[local])) continue;
      const vestidas = mesa.itens.filter(linha => linha && linha.tipo === 'armor' && linha.uso === 'equipped' && spMaximo(linha)[local] > 0).sort((a, b) => spMaximo(b)[local] - spMaximo(a)[local]);
      const novo = Math.max(0, Number(m.sp[local]));
      for (const linha of vestidas) linha[local] = Math.min(numero(linha[local]), novo);
      if (vestidas[0]) vestidas[0][local] = Math.min(spMaximo(vestidas[0])[local], novo);
    }
    // O cyberware instalado pela mesa: sem a base escolhida, entra na primeira do tipo dele com slot livre.
    for (const [id, valor] of Object.entries(m.cyber || {})) {
      const linha = linhaDe(id);
      if (!linha || !valor || !valor.instalado) continue;
      Object.assign(linha, { instalado: true, cirurgia: { lugar: valor.lugar || '', perda: numero(valor.perda), quando: valor.quando || quando } });
      const tipo = (linha.cyber || {}).tipo;
      if (!linha.base && !linha.instaladoEm && tipo && !NO_CORPO.includes(tipo)) {
        const usados = base => mesa.itens.filter(outra => outra.instaladoEm === base.id).reduce((soma, outra) => soma + numero((outra.cyber || {}).tamanho ?? 1), 0);
        const base = mesa.itens.find(outra => outra.tipo === 'cyberware' && outra.base && outra.instalado && (outra.cyber || {}).tipo === tipo && usados(outra) + numero(linha.cyber.tamanho ?? 1) <= numero(outra.cyber.slots));
        if (base) linha.instaladoEm = base.id;
      }
      if (linha.localPlanejado) { linha.local = linha.localPlanejado; delete linha.localPlanejado; }
    }
    Object.assign(mesa, { quando, recebido: quando });
    return doc;
  }
  // O HP mudou na mesa (o atalho de antes).
  const comHp = (doc, atual, quando) => comJogo(doc, { hp: atual }, quando);

  // Trocar o uso de um item (equipar, carregar, guardar). Cada local do corpo veste uma armadura (vestir outra tira a
  // que estava), e só um cyberdeck fica ativo. A armadura que sai guarda o SP de agora (a ablação), e a que entra volta
  // com o dela: trocar de armadura não conserta nenhuma. Devolve { mudancas } para o comJogo, ou { erro }.
  function comUso(doc, catalogo, id, uso) {
    if (!USOS.includes(uso)) return { erro: 'Uso desconhecido: equipado, carregando ou guardado.' };
    const atual = ficha(doc, catalogo);
    const alvo = atual.itens.find(entrada => entrada.id === id);
    if (!alvo || !COM_USO.has(alvo.tipo)) return { erro: 'Esse item não está na ficha.' };
    const itens = { [id]: { uso } };
    const cobre = (entrada, local) => Boolean(entrada.sp && (entrada.spMax || entrada.sp)[local] > 0);
    if (uso === 'equipado') {
      for (const outra of atual.itens) {
        if (outra.id === id || outra.uso !== 'equipado') continue;
        if ((alvo.tipo === 'deck' && outra.tipo === 'deck') || (alvo.tipo === 'armadura' && outra.tipo === 'armadura' && LOCAIS.some(local => cobre(alvo, local) && cobre(outra, local)))) itens[outra.id] = { uso: 'carregando' };
      }
    }
    // Na ficha viva, cada armadura guarda o SP dela na própria linha: só o uso muda.
    if (alvo.tipo !== 'armadura' || viva(doc)) return { mudancas: { itens } };
    const jogo = jogoValido(doc) || {};
    const guardado = entrada => ((jogo.itens || {})[entrada.id] || {}).sp || {};
    const vestida = (lista, local) => lista.filter(entrada => entrada.tipo === 'armadura' && entrada.uso === 'equipado' && cobre(entrada, local)).sort((a, b) => b.sp[local] - a.sp[local])[0] || null;
    const depois = atual.itens.map(entrada => (itens[entrada.id] ? { ...entrada, ...itens[entrada.id] } : entrada));
    const sp = {};
    for (const local of LOCAIS) {
      const antes = vestida(atual.itens, local);
      const agora = vestida(depois, local);
      if ((antes && antes.id) === (agora && agora.id)) {
        if (jogo.sp && definido(jogo.sp[local])) sp[local] = Number(jogo.sp[local]);
        continue;
      }
      if (antes) itens[antes.id] = { ...(itens[antes.id] || {}), sp: { ...guardado(antes), ...((itens[antes.id] || {}).sp || {}), [local]: atual.sp[local].atual } };
      if (agora && definido(guardado(agora)[local])) sp[local] = Math.min(agora.sp[local], Number(guardado(agora)[local]));
    }
    return { mudancas: { itens, sp } };
  }

  // Recarregar uma arma com a munição que o personagem tem. municaoId: a caixa escolhida (sem ela, a que já está na
  // arma, ou a primeira que serve e tem bala). Trocar de munição devolve o que estava no pente para a caixa dele.
  function recarga(doc, catalogo, armaId, municaoId = '') {
    const atual = ficha(doc, catalogo);
    const arma = atual.armas.find(item => item.id === armaId);
    if (!arma || !arma.pente) return { erro: 'Essa arma não tem pente.' };
    const opcoes = arma.municoes || [];
    const escolhida = municaoId ? opcoes.find(item => item.id === municaoId)
      : opcoes.find(item => item.id === arma.municaoId && item.qtd > 0) || opcoes.find(item => item.qtd > 0);
    if (municaoId && !escolhida) return { erro: `Essa munição não serve em ${arma.nome}.` };
    if (!escolhida || escolhida.qtd <= 0) return { erro: `Sem munição para ${arma.nome} na ficha.` };
    const troca = Boolean(arma.municaoId) && arma.municaoId !== escolhida.id;
    const itens = {};
    let noPente = arma.pente.atual;
    if (troca) {
      const velha = atual.itens.find(item => item.id === arma.municaoId);
      if (velha && noPente) itens[velha.id] = { qtd: velha.qtd + noPente };
      noPente = 0;
    }
    const entra = Math.min(arma.pente.max - noPente, escolhida.qtd);
    if (entra <= 0 && !troca) return { erro: `${arma.nome} já está com o pente cheio.` };
    itens[escolhida.id] = { qtd: escolhida.qtd - entra };
    return { mudancas: { armas: { [arma.id]: { pente: noPente + entra, municao: escolhida.id } }, itens }, arma: arma.nome, municao: escolhida.nome, entrou: entra, sobra: escolhida.qtd - entra };
  }

  // O mestre muda o dinheiro, o IP, a reputação (0 a 10) ou a Humanidade (até a máxima) pela mesa: delta soma, valor
  // troca. Cada mudança vai para o extrato (as últimas 30). Devolve { mudancas, antes, depois } ou { erro }.
  const LIMITES = { dinheiro: [0, 99999999], ip: [0, 99999], reputacao: [0, 10], humanidade: [-99, 999] };
  function ajuste(doc, campo, { delta = 0, valor, motivo = '', quando = new Date().toISOString() } = {}) {
    if (!LIMITES[campo]) return { erro: 'Só dinheiro, ip, reputacao ou humanidade.' };
    const humanidade = campo === 'humanidade' ? ficha(doc).humanidade : null;
    if (campo === 'humanidade' && !humanidade) return { erro: 'Esta ficha não tem Humanidade nem EMP.' };
    const antes = (campo === 'humanidade' ? humanidade.atual : valores(doc)[campo]) || 0;
    const pedido = definido(valor) ? Math.round(Number(valor)) : antes + Math.round(Number(delta) || 0);
    if (campo === 'dinheiro' && pedido < 0) return { erro: `Só tem ${antes}eb.` };
    const [min, max] = campo === 'humanidade' ? [LIMITES.humanidade[0], humanidade.max] : LIMITES[campo];
    const depois = Math.max(min, Math.min(max, pedido));
    if (depois === antes) return { erro: 'Nada mudou.' };
    const linha = { quando, campo, antes, depois, ...(String(motivo).trim() ? { motivo: String(motivo).trim().slice(0, 200) } : {}) };
    const extrato = [...((viva(doc) ? doc.mesa : jogoValido(doc) || {}).extrato || []), linha].slice(-30);
    return { mudancas: { [campo]: depois, extrato }, antes, depois };
  }

  // A entrega de um pedido da loja aprovado na mesa da wiki (o personagem sem o Foundry; com ele, quem entrega é o
  // Foundry): os itens entram como compras, com o lugar e a munição que o jogador escolheu (a arma pedida com munição
  // vem carregada, e o pente sai da caixa), e o dinheiro sai, com a linha no extrato. pedido: o do api-personagens.js
  // (id, total e itens com uid, id, nome, qtd, em, municao, local, cyber). Devolve { mudancas, avisos } ou { erro }.
  function entrega(doc, pedido, quando = new Date().toISOString()) {
    const itens = Array.isArray(pedido && pedido.itens) ? pedido.itens : [];
    if (!itens.length) return { erro: 'O pedido está vazio.' };
    // O presente do mestre (o C72): entra sem cobrar, com a linha "Recompensa do mestre" no extrato.
    const presente = Boolean(pedido.presente);
    const total = presente ? 0 : Math.max(0, Math.round(Number(pedido.total) || 0));
    const naFicha = valores(doc).dinheiro;
    if (naFicha === null && !presente) return { erro: 'A ficha não diz quanto dinheiro o personagem tem.' };
    const dinheiro = naFicha === null ? 0 : naFicha;
    if (total > dinheiro) return { erro: `Dinheiro insuficiente: tem ${dinheiro}eb, e o pedido custa ${total}eb.` };
    const jogo = jogoValido(doc) || {};
    const novas = itens.map(linha => ({
      uid: String(linha.uid), id: String(linha.id), nome: String(linha.nome || ''), qtd: Math.max(1, Math.round(Number(linha.qtd) || 1)), uso: '',
      ...(linha.municao ? { municao: String(linha.municao) } : {}), ...(linha.em ? { em: String(linha.em) } : {}), ...(linha.local ? { local: String(linha.local) } : {}),
      ...(linha.cyber ? { cyber: true } : {}), pedido: String(pedido.id || '')
    }));
    const motivo = `${presente ? 'Recompensa do mestre' : 'Compra na loja'}: ${itens.map(item => `${item.nome}${item.qtd > 1 ? ` ×${item.qtd}` : ''}`).join(', ')}`.slice(0, 200);
    const linha = { quando, campo: 'dinheiro', antes: dinheiro, depois: dinheiro - total, motivo };
    const avisos = itens.some(item => item.cyber) ? ['Cyberware: o mestre instala pela mesa (a instalação cobra a Humanidade).'] : [];
    // O presente para a ficha que não diz o dinheiro: os itens entram, e o dinheiro e o extrato não mudam.
    if (naFicha === null) return { mudancas: { compras: [...comprasDe(jogo), ...novas] }, avisos };
    return { mudancas: { compras: [...comprasDe(jogo), ...novas], dinheiro: dinheiro - total, extrato: [...(jogo.extrato || []), linha].slice(-30) }, avisos };
  }

  // A instalação de um cyberware que a loja entregou (o mestre, pela mesa). lugar: mall, clinic ou hospital, no mínimo
  // o que a peça pede (o chipware não tem lugar); cobrar: o preço do lugar sai do dinheiro (sem cobrar: o Medtech do
  // grupo, ou já pago). perda:
  // rolar (a rolagem do catálogo), fixa (o número do catálogo) ou nenhuma, como no Foundry. A Humanidade máxima cai 2
  // (4 o borgware; nada a peça que não perde Humanidade), e a de agora não passa dela. A opção espera a base instalada.
  // rolar(quantos, faces): os dados (o servidor rola). Devolve { mudancas, nome, onde, custo, perda, dados, ... } ou { erro }.
  const PERDAS = ['rolar', 'fixa', 'nenhuma'];
  function instalacao(doc, catalogo, id, { lugar = '', cobrar = true, perda = 'rolar', rolar, quando = new Date().toISOString() } = {}) {
    const atual = ficha(doc, catalogo);
    const peca = atual.cyber.find(entrada => entrada.id === id);
    if (!peca) return { erro: 'Esse cyberware não está entre as compras da ficha.' };
    if (peca.instalado) return { erro: `${peca.nome} já está instalado.` };
    const cirurgia = Boolean(peca.instalacao);
    if (!cirurgia) lugar = '';
    else if (!LUGARES.includes(lugar)) return { erro: 'Escolha onde instalar: shopping, clínica ou hospital.' };
    const minimo = LUGAR[peca.instalacao];
    if (cirurgia && LUGARES.indexOf(lugar) < LUGARES.indexOf(peca.instalacao)) return { erro: `${peca.nome} só se instala ${minimo.onde}${peca.instalacao === 'hospital' ? '' : ' ou melhor'} (DV${minimo.dv}).` };
    if (!PERDAS.includes(perda)) return { erro: 'Perda de Humanidade: rolar, fixa ou nenhuma.' };
    if (!atual.humanidade) return { erro: 'Esta ficha não tem Humanidade nem EMP.' };
    const daWiki = viva(doc);
    const jogo = daWiki ? doc.mesa : jogoValido(doc) || {};
    const linhas = daWiki ? [] : comprasDe(jogo);
    const linha = daWiki ? { em: (pai => pai && `foundry:${pai}`)((doc.mesa.itens.find(entrada => `foundry:${entrada.id}` === id) || {}).instaladoEm) } : linhas.find(entrada => entrada.uid === id);
    const base = linha.em && atual.cyber.find(entrada => entrada.id === linha.em);
    if (base && !base.instalado) return { erro: `Instale antes ${base.nome}: ${peca.nome} vai dentro dela.` };
    const custo = cobrar && cirurgia ? LUGAR[lugar].custo : 0;
    const dinheiro = valores(doc).dinheiro;
    if (custo && dinheiro === null) return { erro: 'A ficha não diz quanto dinheiro o personagem tem.' };
    if (custo > dinheiro) return { erro: `Dinheiro insuficiente: tem ${dinheiro}eb, e a instalação ${LUGAR[lugar].onde} custa ${custo}eb.` };
    // A perda: os dados da rolagem do catálogo (1d6, 2d6, 4d6...), o número fixo ou nada.
    const formula = String(peca.rolagem).match(/^\s*(\d{1,2})\s*d\s*(\d{1,3})\s*$/i);
    let dados = [];
    let total = 0;
    if (perda === 'fixa') total = peca.hl;
    else if (perda === 'rolar' && formula) {
      const sorteio = rolar || ((quantos, faces) => Array.from({ length: quantos }, () => 1 + Math.floor(Math.random() * faces)));
      dados = sorteio(Number(formula[1]), Number(formula[2])).map(Number);
      total = dados.reduce((soma, valor) => soma + valor, 0);
    } else if (perda === 'rolar') total = numero(peca.rolagem);
    const antes = { ...atual.humanidade };
    const max = antes.max - (peca.borg ? 4 : peca.hl > 0 ? 2 : 0);
    // A de agora não passa da máxima: cheia e sem perda, acompanha a máxima (como no Foundry).
    const depois = { atual: Math.min(max, antes.atual - total), max };
    const onde = cirurgia ? LUGAR[lugar].onde : 'sem cirurgia';
    const extrato = [...(jogo.extrato || [])];
    if (custo) extrato.push({ quando, campo: 'dinheiro', antes: dinheiro, depois: dinheiro - custo, motivo: `Instalação de ${peca.nome} ${onde}`.slice(0, 200) });
    if (depois.atual !== antes.atual) extrato.push({ quando, campo: 'humanidade', antes: antes.atual, depois: depois.atual, motivo: `${peca.nome}: ${perda === 'fixa' ? 'perda fixa' : peca.rolagem}`.slice(0, 200) });
    const compras = linhas.map(entrada => (entrada.uid === id ? { ...entrada, instalado: true, lugar, perda: total, instaladoEm: quando } : entrada));
    return {
      mudancas: { ...(daWiki ? { cyber: { [id]: { instalado: true, lugar, perda: total, quando } } } : { compras }), humanidade: depois.atual, humanidadeMax: depois.max, ...(custo ? { dinheiro: dinheiro - custo } : {}), extrato: extrato.slice(-30) },
      nome: peca.nome, onde, dv: cirurgia ? LUGAR[lugar].dv : null, custo, modo: perda, formula: peca.rolagem, dados, perda: total, antes, depois,
      avisos: depois.atual <= 0 ? ['Humanidade 0 ou menos: ciberpsicose. O personagem passa para o mestre.'] : []
    };
  }

  return { hp, ficha, valores, viva, gravar, comJogo, comHp, comUso, recarga, ajuste, entrega, instalacao, jogoValido, USOS, LUGARES, LUGAR, PERDAS };
});

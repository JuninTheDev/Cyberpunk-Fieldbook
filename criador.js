// Criador de personagem, fichas e loja inicial (páginas Personagens, Ficha, Criador e Loja).
// Os personagens ficam no servidor (api-personagens.js). As regras vêm de system-criacao.js e
// os itens de loja-catalogo.js. A cada salvamento o criador grava também `resultado`: a ficha
// pronta (perícias com o nome do Foundry, itens com o compêndio, Lifepath em texto), que é o que
// o importador do Foundry lê.
(() => {
  const C = window.systemCreation;
  const R = window.characterRoles;
  const CW = window.characterCyberware;
  const shop = window.shopCatalog || { itens: [], categorias: [] };
  const rules = window.systemRules || {};
  if (!C) return;

  const catalog = new Map(shop.itens.map(item => [item.id, item]));
  const statKeys = C.stats;
  const roleById = id => C.roles.find(role => role.id === id);
  const rolesOf = doc => R.lista(doc);
  const rankOf = (doc, id = doc.role) => (rolesOf(doc).find(role => role.id === R.canonico(id)) || {}).rank || 0;
  const roleViews = doc => rolesOf(doc).map(role => R.contexto(doc, role));
  const roleView = (doc, id) => roleViews(doc).find(view => view.role === id);
  const roleState = (doc, id) => id === doc.role ? doc : doc.roleSecundaria && doc.roleSecundaria.id === id ? doc.roleSecundaria : null;
  const roleAnswers = (doc, id) => id === doc.role ? doc.lifepath.role || {} : (roleState(doc, id) || {}).lifepath || {};
  function setRoleAnswers(doc, id, answers) {
    if (id === doc.role) doc.lifepath.role = answers;
    else if (roleState(doc, id)) roleState(doc, id).lifepath = answers;
  }
  // A ficha viva (ficha-viva.js): com a mesa da campanha na wiki, a ficha da mesa (doc.mesa) é da wiki.
  const daWiki = doc => Boolean(doc.mesa && doc.mesa.dona === 'wiki');
  const temFichaDaMesa = doc => Boolean(doc.mesa && (doc.foundry || daWiki(doc)));
  const shownRoles = doc => Array.isArray(doc.roles) ? doc.roles : temFichaDaMesa(doc) ? R.listaMesa(doc) : rolesOf(doc);
  const rolesLabel = (doc, list = shownRoles(doc)) => list.map(role => `${R.nome(role.id) || role.nome || role.id} Rank ${role.rank}`).join(' / ') || 'sem Role';
  const quickhacksAt = rank => Object.values(window.systemNet?.data?.quickhacks || {}).flat().filter(hack => (hack.raw?.rank || 1) <= rank);
  const methodById = id => C.methods.find(method => method.id === id);
  const SPECIAL = Object.keys(C.specializedSkills);
  const strip = html => String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const eb = value => `${Math.round(value).toLocaleString('pt-BR')}eb`;

  // Perícias: nome no Foundry → { pt, stat, x2, basica }. As "de escolha" levam o tipo entre parênteses.
  const descOf = en => ((rules.data && rules.data.skillDescriptions) || {})[en] || '';
  const skillInfo = new Map((rules.data && rules.data.skills || []).filter(([, en]) => !SPECIAL.includes(en) && en !== 'Local Expert')
    .map(([pt, en, stat, grupo, x2, basica]) => [en, { pt, stat, grupo, x2, basica, desc: descOf(en) }]));
  skillInfo.set('Language (Streetslang)', { pt: 'Linguagem (Streetslang)', stat: 'INT', grupo: 'Educação', x2: false, basica: true, desc: 'A gíria das ruas de Night City, que todo mundo fala.' });
  skillInfo.set('Local Expert (Your Home)', { pt: 'Especialista Local (sua casa)', stat: 'INT', grupo: 'Educação', x2: false, basica: true, desc: descOf('Local Expert') });
  for (const [en, info] of Object.entries(C.specializedSkills)) skillInfo.set(en, { pt: `${info.nome} (escolha um tipo)`, stat: info.stat, grupo: '', x2: Boolean(info.x2), basica: false, especial: true, desc: descOf(en) });
  const isX2 = name => Boolean((skillInfo.get(name) || {}).x2);
  const skillPt = name => (skillInfo.get(name) || {}).pt || name;
  const typeLabel = (base, type) => {
    const info = C.specializedSkills[base];
    if (!info || !type) return '';
    return base === 'Language' ? (C.languages[type] || type) : (info.tipos[type] || type);
  };
  const specialName = (base, type) => `${C.specializedSkills[base].nome}: ${typeLabel(base, type) || '—'}`;

  // ---------------- Personagem em branco ----------------
  const blank = () => ({
    nome: '', apelido: '', role: '', especializacao: '', metodo: '', passo: 1,
    stats: {}, sorteio: {}, pericias: {}, tipos: {}, extras: [], lingua: '', casa: '', kitNet: 'red', quickhacks: [],
    lifepath: { amigos: [], inimigos: [], amores: [], role: {} }, escolhas: {}, itens: [], moradia: '', estiloVida: '', traumaTeam: '', estiloModa: '', habilidades: {}, oficina: [], montagem: {},
    aparencia: '', notas: ''
  });

  // ---------------- Regras ----------------
  const tableOf = doc => C.statTables[(roleById(doc.role) || {}).tabelas];

  // STATs finais conforme o método.
  function computeStats(doc) {
    const table = tableOf(doc);
    if (doc.metodo === 'ratoderua' && table && doc.sorteio.linha) return Object.fromEntries(statKeys.map((stat, index) => [stat, table[doc.sorteio.linha - 1][index]]));
    if (doc.metodo === 'edgerunner' && table) return Object.fromEntries(statKeys.map((stat, index) => [stat, doc.sorteio[stat] ? table[doc.sorteio[stat] - 1][index] : 0]));
    if (doc.metodo === 'pacote') return Object.fromEntries(statKeys.map(stat => [stat, Number(doc.stats[stat]) || 6]));
    return Object.fromEntries(statKeys.map(stat => [stat, 0]));
  }
  const statPoints = stats => statKeys.reduce((sum, stat) => sum + (Number(stats[stat]) || 0), 0);

  // Perícias da tela conforme o método: [nome no Foundry, nível, editável].
  function skillRows(doc) {
    const tables = (roleById(doc.role) || {}).tabelas;
    if (doc.metodo === 'ratoderua') return (C.streetratSkills[tables] || []).map(([name, level]) => [name, level, false]);
    if (doc.metodo === 'edgerunner') return (C.edgerunnerSkills[tables] || []).map(name => [name, Number(doc.pericias[name]) || 2, true]);
    if (doc.metodo === 'pacote') {
      return [...skillInfo.keys()].filter(name => !skillInfo.get(name).especial)
        .map(name => [name, Number(doc.pericias[name]) || (skillInfo.get(name).basica ? 2 : 0), true]);
    }
    return [];
  }
  const skillCost = (name, level) => level * (isX2(name) ? 2 : 1);
  function skillPointsUsed(doc) {
    if (doc.metodo === 'ratoderua') return null;
    const base = skillRows(doc).reduce((sum, [name, level]) => sum + skillCost(name, level), 0);
    const extras = doc.metodo === 'pacote' ? doc.extras.reduce((sum, extra) => sum + extra.nivel * (C.specializedSkills[extra.base] && C.specializedSkills[extra.base].x2 ? 2 : 1), 0) : 0;
    return base + extras;
  }
  const skillBudget = doc => doc.metodo === 'pacote' ? C.completePackage.pontosPericia : C.edgerunnerRules.pontosPericia;

  // As 20 perícias da Role (as do Edgerunner) e o "Distribuir sugerido": os níveis do Rato de Rua dela, que fecham os 86 pontos.
  const suggestedSkills = doc => new Set(C.edgerunnerSkills[(roleById(doc.role) || {}).tabelas] || []);
  function applySuggested(doc) {
    const list = C.streetratSkills[(roleById(doc.role) || {}).tabelas] || [];
    const oldExtras = doc.extras || [];
    doc.pericias = {};
    if (doc.metodo === 'pacote') doc.extras = [];
    for (const [name, level] of list) {
      if (doc.metodo === 'pacote' && C.specializedSkills[name]) doc.extras.push({ base: name, tipo: (oldExtras.find(extra => extra.base === name) || {}).tipo || doc.tipos[name] || '', nivel: level });
      else doc.pericias[name] = level;
    }
  }

  // Lista final de perícias com o nome do Foundry: as de escolha viram "Science (Chemistry)".
  function finalSkills(doc) {
    const list = [];
    for (const [name, level] of skillRows(doc)) {
      if (C.specializedSkills[name]) list.push({ nome: `${name} (${doc.tipos[name] || '?'})`, base: name, tipo: doc.tipos[name] || '', nivel: level, stat: C.specializedSkills[name].stat });
      else list.push({ nome: name, nivel: level, stat: (skillInfo.get(name) || {}).stat || '' });
    }
    if (doc.metodo === 'pacote') for (const extra of doc.extras) list.push({ nome: `${extra.base} (${extra.tipo || '?'})`, base: extra.base, tipo: extra.tipo, nivel: Number(extra.nivel) || 0, stat: C.specializedSkills[extra.base].stat });
    if (doc.lingua) list.push({ nome: `Language (${doc.lingua})`, base: 'Language', tipo: doc.lingua, nivel: 4, stat: 'INT', gratis: true });
    return list;
  }

  // ---------------- Itens ----------------
  // Pacote da Role (Rato de Rua e Edgerunner) com as escolhas feitas, mais o Neuroport de graça e o que foi comprado.
  // Kit do Netrunner: um pacote pode ter kit2077, um kit que troca o cyberdeck e os programas do RED (nenhum tem hoje:
  // o do suplemento de fã saiu com as regras dele).
  const isRedDeckEntry = entry => (entry.ou ? entry.ou.flat() : [entry]).every(([id]) => id === 'core_gear:cyberdeck' || id.startsWith('core_programs:'));
  const uses2077Kit = (doc, pack) => Boolean(pack && pack.kit2077 && doc.kitNet === '2077');
  const chosenQuickhacks = (doc, pack) => (doc.quickhacks || []).filter(id => pack.kit2077.quickhacks.some(([option]) => option === id)).slice(0, pack.kit2077.escolher);
  function packageEntries(doc) {
    if (!['ratoderua', 'edgerunner'].includes(doc.metodo)) return [];
    const pack = C.packages[(roleById(doc.role) || {}).tabelas];
    if (!pack) return [];
    const list = [];
    const kit2077 = uses2077Kit(doc, pack);
    for (const category of ['armas', 'equipamento', 'moda', 'cyberware']) {
      (pack[category] || []).forEach((entry, index) => {
        if (kit2077 && category === 'equipamento' && isRedDeckEntry(entry)) return;
        const key = `${category}:${index}`;
        const option = entry.ou ? Number(doc.escolhas[key]) || 0 : -1;
        const items = entry.ou ? entry.ou[option] || entry.ou[0] : [entry];
        items.forEach(([id, qty], k) => list.push({ uid: `pacote:${key}:${option}:${k}`, id, qtd: qty, origem: 'pacote' }));
      });
      if (kit2077 && category === 'equipamento') {
        list.push({ uid: 'pacote:kit2077:deck', id: pack.kit2077.deck, qtd: 1, origem: 'pacote' });
        for (const id of chosenQuickhacks(doc, pack)) list.push({ uid: `pacote:kit2077:${id}`, id, qtd: 1, origem: 'pacote' });
      }
    }
    return list;
  }
  // Bônus das duas Roles (o terno do Exec), descontando as peças que o pacote principal já traz.
  const roleFree = doc => {
    const inPackage = new Set(packageEntries(doc).map(item => item.id));
    const entries = rolesOf(doc).filter(role => role.rank >= 1).flatMap(role => C.roleFreeItems[role.id] || []);
    return [...new Map(entries.filter(item => !inPackage.has(item.id)).map(item => [item.id, item])).values()];
  };
  function inventory(doc) {
    const free = [
      ...C.free2077.map(item => ({ uid: `gratis:${item.id}`, id: item.id, qtd: item.qtd, origem: 'gratis2077', nome: item.nome || '' })),
      ...roleFree(doc).map(item => ({ uid: `role:${item.id}`, id: item.id, qtd: item.qtd, origem: 'role', nome: '' }))
    ];
    const freeIds = new Set([...free.map(item => item.id), ...C.neuroportIncludes]);
    // O que o pacote dá e já vem no Neuroport (Neural Link, Interface Plugs...) não entra duas vezes (nem cobra Humanidade de novo).
    const pack = packageEntries(doc).filter(item => !(freeIds.has(item.id) && (catalog.get(item.id) || {}).cat === 'cyberware'));
    const bought = (doc.itens || []).filter(item => catalog.has(item.id)).map(item => ({ ...item, origem: 'loja' }));
    return [...free, ...pack, ...bought].map(item => ({ ...item, item: catalog.get(item.id) })).filter(entry => entry.item);
  }
  const isFashion = item => item.cat === 'moda' || (item.cyber && item.cyber.tipo === 'fashionware');
  const lineCost = entry => entry.item.preco * (entry.item.lote > 1 ? entry.qtd / entry.item.lote : entry.qtd);

  // Dinheiro: Pacote Completo tem 2.550eb e mais 800eb só de moda (a sobra da moda some); os outros, 500eb.
  // A moradia e o estilo de vida melhores que o padrão (e o Trauma Team) cobram o primeiro mês daqui.
  function money(doc) {
    const bought = inventory(doc).filter(entry => entry.origem === 'loja');
    const fashion = bought.filter(entry => isFashion(entry.item)).reduce((sum, entry) => sum + lineCost(entry), 0);
    const other = bought.filter(entry => !isFashion(entry.item)).reduce((sum, entry) => sum + lineCost(entry), 0);
    const budget = doc.metodo === 'pacote' ? C.completePackage.dinheiro : C.edgerunnerRules.dinheiro;
    const fashionBudget = doc.metodo === 'pacote' ? C.completePackage.moda : 0;
    const fromFashion = Math.min(fashionBudget, fashion);
    const home = doc.role ? housing(doc).primeiroMes : 0;
    const spent = other + fashion - fromFashion + home;
    return { inicial: budget, moda: fashionBudget, gastoModa: fashion, usadoModa: fromFashion, moradia: home, gasto: spent, saldo: budget - spent };
  }

  // Humanidade: EMP × 10, menos a perda fixa de cada cyberware (o Neuroport de graça não perde). EMP = Humanidade ÷ 10, para baixo.
  function humanity(doc, stats) {
    const lost = inventory(doc).filter(entry => entry.item.cyber && entry.origem !== 'gratis2077').reduce((sum, entry) => sum + entry.item.cyber.hl * entry.qtd, 0);
    const max = (Number(stats.EMP) || 0) * 10;
    const current = Math.max(0, max - lost);
    return { max, perda: lost, atual: current, emp: Math.floor(current / 10) };
  }
  // Ciberpsicose (p. 230–232): com EMP 2 já começa. Sem EMP ainda (STATs por distribuir), nada a dizer.
  function cyberpsychosis(hum) {
    if (!hum.max) return '';
    if (hum.max - hum.perda < 0) return 'Humanidade negativa: ciberpsicose extrema. O personagem passa para o mestre até a Humanidade voltar a ser positiva.';
    if (hum.emp <= 0) return 'EMP 0: ciberpsicose. O personagem mostra com força pelo menos 5 traços de psicopatia.';
    if (hum.emp === 1) return 'EMP 1: ciberpsicose limítrofe. O personagem mostra com força pelo menos 3 traços de psicopatia.';
    if (hum.emp === 2) return 'EMP 2: transtorno dissociativo limítrofe. Mais cromo leva à ciberpsicose.';
    return '';
  }

  // Cyberware de opção precisa da base do mesmo tipo (cyberbraço, cyberolho, Neural Link...). A peça única não: vai
  // também num braço ou numa perna natural (personagem-cyberware.js).
  const NEEDS_BASE = ['neuralWare', 'cyberEye', 'cyberAudioSuite', 'cyberArm', 'cyberLeg', 'borgware'];
  const isSinglePiece = item => Boolean(item && item.cyber && !item.cyber.base && CW.pecaUnica(item.en, item.cyber.tipo));
  const inNaturalLimb = tipo => (tipo === 'cyberLeg' ? 'na perna natural' : 'no braço natural');
  function missingFoundations(doc) {
    const entries = inventory(doc).filter(entry => entry.item.cyber);
    const bases = new Set(entries.filter(entry => entry.item.cyber.base).map(entry => entry.item.cyber.tipo));
    return entries.filter(entry => !entry.item.cyber.base && NEEDS_BASE.includes(entry.item.cyber.tipo) && !bases.has(entry.item.cyber.tipo) && !isSinglePiece(entry.item));
  }

  // ---------------- Montagem (como na ficha do Foundry) ----------------
  // Cada item do inventário tem um uso (equipado, carregando, guardado) e, conforme o tipo, um lugar: a arma tem a
  // munição carregada; o acessório fica numa arma; programa e hardware, num cyberdeck; a opção de cyberware, numa
  // base (cyberbraço, cyberolho…). O que o jogador não mexeu sai montado sozinho, e doc.montagem guarda só o que ele
  // mudou: { [uid]: { uso, municao, em, local } }, com '-' para "nenhuma" (descarregada, solto). Local anatômico não
  // escolhe lado automaticamente: personagens antigos continuam com "Local não definido" até a pessoa escolher.
  // nada e ficam com o padrão. Uma escolha que deixou de valer (o item saiu, não cabe mais) volta ao padrão.
  const USOS = { equipado: 'Equipado', carregando: 'Carregando', guardado: 'Guardado' };
  const kindOf = item => item.arma ? 'arma' : item.municao ? 'municao' : item.armadura ? 'armadura' : item.acessorio ? 'acessorio' : item.deck ? 'deck'
    : item.programa || item.hardware ? 'deckItem' : item.cyber ? (item.cyber.base ? 'cyberBase' : 'cyberOpcao') : item.roupa ? 'roupa' : 'item';
  // Acessório: arma de distância, que não seja exótica, com slots; com classe no nome, só naquela classe;
  // os de cano (lança-granadas e espingarda embaixo do cano) só em arma de duas mãos.
  const UNDERBARREL = /Underbarrel/;
  const accessoryFits = (acc, weapon) => {
    const a = weapon.item.arma;
    if (!a.distancia || a.exotica || !a.slots) return false;
    if (acc.item.acessorio.classe && acc.item.acessorio.classe !== a.classe) return false;
    return !UNDERBARREL.test(acc.item.en || '') || a.maos >= 2;
  };
  const ammoFits = (ammo, weapon) => weapon.item.arma.municao.includes(ammo.item.municao.variedade);
  // Slots que o item ocupa: o tamanho de cada cópia vezes a quantidade (dois Swords são dois programas no deck).
  const sizeOf = entry => (entry.item.acessorio ? entry.item.acessorio.tamanho : entry.item.programa ? entry.item.programa.tamanho : entry.item.hardware ? entry.item.hardware.tamanho : entry.item.cyber ? entry.item.cyber.tamanho : 0) * Math.max(1, entry.qtd || 1);
  const capacityOf = entry => entry.item.arma ? entry.item.arma.slots : entry.item.deck ? entry.item.deck.slots : entry.item.cyber && entry.item.cyber.base ? entry.item.cyber.slots : 0;
  const parentFits = (child, parent) => {
    const kind = kindOf(child.item);
    if (kind === 'acessorio') return kindOf(parent.item) === 'arma' && accessoryFits(child, parent);
    if (kind === 'deckItem') return kindOf(parent.item) === 'deck';
    if (kind === 'cyberOpcao') return kindOf(parent.item) === 'cyberBase' && parent.item.cyber.tipo === child.item.cyber.tipo;
    return false;
  };
  // A armadura cobre a cabeça, o corpo ou as duas; o escudo é à parte.
  const armorLocations = item => [...(item.armadura.corpo ? ['corpo'] : []), ...(item.armadura.cabeca ? ['cabeca'] : [])];
  const localSeguro = (local, tipo) => { try { return CW.normalizar(local, tipo); } catch { return ''; } };
  const cyberLocalName = row => row.local ? CW.nome(row.local) : CW.locais(row.item?.cyber?.tipo || row.tipo).length ? 'Local não definido' : '';
  const rowName = row => `${row.nome || row.item?.nome || ''}${cyberLocalName(row) ? ` · ${cyberLocalName(row)}` : ''}`;
  const parentRef = item => item.uid || (item.id ? `foundry:${item.id}` : '');

  function assembly(doc, inv = inventory(doc)) {
    const overrides = doc.montagem || {};
    const rows = inv.map(entry => ({ ...entry, tipo: kindOf(entry.item), uso: '', municao: '', em: '', local: entry.item.cyber ? localSeguro(overrides[entry.uid]?.local, entry.item.cyber.tipo) : '' }));
    const byUid = new Map(rows.map(row => [row.uid, row]));
    const used = new Map();
    const free = parent => capacityOf(parent) - (used.get(parent.uid) || 0);
    const place = (child, parent) => { child.em = parent.uid; if (child.item.cyber) child.local = parent.local; used.set(parent.uid, (used.get(parent.uid) || 0) + sizeOf(child)); };
    const childKinds = ['acessorio', 'deckItem', 'cyberOpcao'];
    // 1. Lugares escolhidos pelo jogador (só os que ainda valem), depois os do padrão: o primeiro que couber.
    for (const row of rows.filter(item => childKinds.includes(item.tipo))) {
      const chosen = (overrides[row.uid] || {}).em;
      if (chosen === '-') { row.em = '-'; continue; }
      const parent = chosen && byUid.get(chosen);
      if (parent && parentFits(row, parent) && free(parent) >= sizeOf(row)) place(row, parent);
      else if (chosen && row.tipo === 'cyberOpcao') row.em = '-'; // Uma base escolhida nunca vira outra silenciosamente.
    }
    for (const row of rows.filter(item => childKinds.includes(item.tipo) && !item.em)) {
      // Cyberware interno, externo e fashionware vai no próprio corpo: no Foundry, as bases já vêm na ficha.
      if (row.tipo === 'cyberOpcao' && !NEEDS_BASE.includes(row.item.cyber.tipo)) continue;
      const compatible = rows.filter(item => parentFits(row, item));
      const candidates = row.tipo === 'cyberOpcao' && row.local ? compatible.filter(item => item.local === row.local) : compatible;
      const parent = row.tipo === 'cyberOpcao'
        ? candidates.length === 1 && free(candidates[0]) >= sizeOf(row) ? candidates[0] : null
        : candidates.find(item => free(item) >= sizeOf(row));
      if (parent) place(row, parent);
    }
    // A peça única com lado e sem base do mesmo tipo naquele lado fica no membro natural (no Foundry 12, o CORE faz a
    // base Meat Arm ou Meat Leg). Uma por membro: a segunda vira pendência.
    for (const row of rows.filter(item => item.tipo === 'cyberOpcao' && (!item.em || item.em === '-') && item.local && isSinglePiece(item.item))) {
      row.natural = !rows.some(other => other.tipo === 'cyberBase' && other.item.cyber.tipo === row.item.cyber.tipo && other.local === row.local);
    }
    // 2. Munição carregada em cada arma de distância: a escolhida, ou a compatível (de preferência a básica).
    for (const row of rows.filter(item => item.tipo === 'arma' && item.item.arma.distancia && item.item.arma.pente)) {
      const chosen = (overrides[row.uid] || {}).municao;
      const pick = chosen === '-' ? null : byUid.get(chosen);
      const compatible = rows.filter(item => item.tipo === 'municao' && ammoFits(item, row));
      row.municao = chosen === '-' ? '-' : (pick && pick.tipo === 'municao' && ammoFits(pick, row) ? pick : compatible.find(item => item.item.municao.tipo === 'basic') || compatible[0] || {}).uid || '';
    }
    // 3. Uso. Armaduras: uma por local (a escolhida ou, sem escolha, a de maior SP); escudo e o resto, carregando.
    for (const row of rows) {
      const chosen = (overrides[row.uid] || {}).uso;
      const fallback = { arma: 'equipado', roupa: 'equipado', item: 'carregando', armadura: 'carregando', deck: 'carregando' }[row.tipo] || '';
      row.uso = fallback && USOS[chosen] ? chosen : fallback;
    }
    // Para cada local: a armadura que o jogador vestiu; sem escolha nenhuma ali, a de maior SP; se ele tirou todas,
    // nenhuma. Uma armadura que cobre os dois locais (Bodyweight Suit) vestida no corpo vale também para a cabeça.
    const armors = rows.filter(row => row.tipo === 'armadura' && !row.item.armadura.escudo);
    const worn = new Set();
    for (const location of ['corpo', 'cabeca']) {
      const covering = armors.filter(row => armorLocations(row.item).includes(location));
      if (covering.some(row => worn.has(row))) continue;
      const chosen = covering.find(row => (overrides[row.uid] || {}).uso === 'equipado');
      const untouched = !covering.some(row => (overrides[row.uid] || {}).uso);
      const winner = chosen || (untouched ? [...covering].sort((a, b) => b.item.armadura[location] - a.item.armadura[location])[0] : null);
      if (winner) worn.add(winner);
    }
    for (const row of armors) row.uso = worn.has(row) ? 'equipado' : (overrides[row.uid] || {}).uso === 'guardado' ? 'guardado' : 'carregando';
    // O primeiro cyberdeck fica equipado (é o deck ativo no Foundry), a não ser que o jogador escolha outro.
    const decks = rows.filter(row => row.tipo === 'deck');
    if (decks.length && !decks.some(row => (overrides[row.uid] || {}).uso === 'equipado')) decks[0].uso = (overrides[decks[0].uid] || {}).uso || 'equipado';
    // Penalidade da armadura (RED p. 97): a maior das armaduras vestidas, em REF, DEX e MOVE.
    const penalty = Math.max(0, ...rows.filter(row => row.tipo === 'armadura' && row.uso === 'equipado').map(row => row.item.armadura.penalidade || 0));
    const sp = location => Math.max(0, ...armors.filter(row => row.uso === 'equipado' && armorLocations(row.item).includes(location)).map(row => row.item.armadura[location]));
    return { rows, byUid, used, free, penalidade: penalty, sp: { corpo: sp('corpo'), cabeca: sp('cabeca') } };
  }

  // ---------------- Lifepath ----------------
  const lifepathFields = [
    ['origem', 'Origem cultural', 'culturalOrigin'], ['personalidade', 'Personalidade', 'personality'], ['roupa', 'Estilo de roupa', 'clothingStyle'],
    ['cabelo', 'Penteado', 'hairStyle'], ['adorno', 'Adorno', 'affectations'], ['valor', 'O que mais valoriza', 'valueMost'],
    ['pessoas', 'O que sente pelas pessoas', 'aboutPeople'], ['pessoa', 'Pessoa mais valiosa', 'valuedPerson'], ['posse', 'Posse mais valiosa', 'valuedPossession'],
    ['familia', 'Família original', 'familyBackground'], ['infancia', 'Ambiente de infância', 'childhoodEnvironment'], ['crise', 'Crise familiar', 'familyCrisis'],
    ['meta', 'Meta de vida', 'lifeGoals']
  ];
  const lpTable = key => (window.rollTables || {})[`lp-${key}`] || { linhas: [] };
  const lpText = (key, value) => {
    const row = lpTable(key).linhas.find(([from, to]) => value >= from && value <= to);
    return row ? strip(row[2]) : '';
  };
  const enemyText = enemy => [lpText('inimigo-quem', enemy.quem), lpText('inimigo-causa', enemy.causa), lpText('inimigo-recursos', enemy.recursos) && `Pode usar: ${lpText('inimigo-recursos', enemy.recursos)}`, lpText('vinganca', enemy.vinganca) && `Se se encontrarem: ${lpText('vinganca', enemy.vinganca)}`].filter(Boolean).join(' ');
  // Lifepath da Role (p. 54–70): as respostas ficam em lifepath.role, { idDaTabela: resultado }. Uma tabela
  // condicional só vale quando a anterior que ela segue está valendo e deu o resultado certo.
  const roleLpTables = doc => C.roleLifepaths[(roleById(doc.role) || {}).tabelas] || [];
  function roleLpActive(doc) {
    const answers = (doc.lifepath && doc.lifepath.role) || {};
    const active = new Set();
    return roleLpTables(doc).filter(table => {
      if (table.se && !(active.has(table.se.id) && Number(answers[table.se.id]) === table.se.valor)) return false;
      active.add(table.id);
      return true;
    });
  }
  function rollRoleLp(doc, roll) {
    doc.lifepath.role = {};
    for (const table of roleLpTables(doc)) {
      if (roleLpActive(doc).includes(table)) doc.lifepath.role[table.id] = roll(table.dado || table.linhas.length);
    }
  }
  const roleLpMissing = doc => roleLpActive(doc).filter(table => !((doc.lifepath && doc.lifepath.role) || {})[table.id]);
  function roleLpText(doc) {
    const answers = (doc.lifepath && doc.lifepath.role) || {};
    return roleLpActive(doc).filter(table => table.linhas[answers[table.id] - 1])
      .map(table => { const answer = table.linhas[answers[table.id] - 1]; return `${table.titulo} ${answer}${/[.!?]$/.test(answer) ? '' : '.'}`; }).join('\n');
  }

  function lifepathTexts(doc) {
    const lp = doc.lifepath || {};
    const texts = {};
    for (const [key, , field] of lifepathFields) texts[field] = lp[key] ? lpText(key, lp[key]) : '';
    if (lp.origem && doc.lingua) texts.culturalOrigin += ` Língua: ${C.languages[doc.lingua] || doc.lingua}.`;
    texts.friends = (lp.amigos || []).map(value => lpText('amigo', value)).join(' | ');
    texts.enemies = (lp.inimigos || []).map(enemyText).join(' | ');
    texts.tragicLoveAffairs = (lp.amores || []).map(value => lpText('amor', value)).join(' | ');
    // Vai para o campo Role Lifepath do Foundry: as respostas das tabelas da Role e, depois, as notas do jogador.
    const paths = roleViews(doc).map(view => {
      const text = roleLpText(view);
      return text && (doc.roleSecundaria ? `${roleName(view.role)}:\n${text}` : text);
    });
    texts.roleLifepath = [...paths, lp.roleLifepath || ''].filter(Boolean).join('\n\n');
    return texts;
  }

  // ---------------- Moradia ----------------
  // Moradia, estilo de vida, Trauma Team e moda. O padrão da Role tem o primeiro mês de graça; o que for melhor
  // paga a diferença do primeiro mês (o que for pior não devolve). Opção que não serve para a Role volta ao padrão.
  // Personagens antigos guardavam moradia 'padrao' ou 'familia' (Nomad com o clã), ou a quitinete em megaprédio do
  // suplemento de fã, que saiu (vira o contêiner, que tinha o mesmo aluguel).
  const allowedFor = (option, doc) => !option.roles || option.roles.some(id => rankOf(doc, id) >= (id === 'exec' && option.id === 'conapt-corp' ? 2 : 1));
  const housingBase = doc => rankOf(doc, 'exec') >= 2 ? C.housing.padrao.exec : C.housing.padrao.geral;
  function housing(doc) {
    const H = C.housing;
    const base = housingBase(doc);
    const pick = (list, id, fallback) => list.find(item => item.id === id && allowedFor(item, doc)) || list.find(item => item.id === fallback);
    const home = pick(H.moradias, { padrao: '', familia: 'cla', megapredio: 'conteiner' }[doc.moradia] ?? doc.moradia, base.moradia);
    const life = pick(H.estilos, doc.estiloVida || (doc.moradia === 'familia' ? 'cla' : ''), base.estilo);
    const trauma = pick(H.traumaTeam, doc.traumaTeam, 'nenhum');
    const fashion = H.modas.find(item => item.id === (doc.estiloModa || '')) || H.modas[0];
    const baseHome = H.moradias.find(item => item.id === base.moradia);
    const baseLife = H.estilos.find(item => item.id === base.estilo);
    return {
      tipo: home.id, moradia: home.nome, aluguel: home.aluguel, estiloId: life.id, estilo: life.nome, custoEstilo: life.custo,
      traumaTeam: trauma.custo ? { id: trauma.id, nome: trauma.nome, custo: trauma.custo } : null,
      moda: fashion.id ? { id: fashion.id, nome: fashion.nome, desc: fashion.desc } : null,
      mensal: home.aluguel + life.custo + trauma.custo,
      primeiroMes: Math.max(0, home.aluguel - baseHome.aluguel) + Math.max(0, life.custo - baseLife.custo) + trauma.custo
    };
  }

  // ---------------- Sub-habilidades da Role ----------------
  // Habilidades de cada contexto de Role: a principal em doc.habilidades; a outra em roleSecundaria.habilidades.
  const abilitySpec = doc => R.especificacao(doc.role, rankOf(doc), C);
  const abilityPoints = doc => { const spec = abilitySpec(doc); return spec ? spec.itens.reduce((sum, item) => sum + (Number((doc.habilidades || {})[item.id]) || 0), 0) : 0; };
  // Os Ranks que vão para o item de Role do Foundry, com as derivadas (perícias Cirurgia e Tecnologia Médica do Medtech).
  const roleAbilityRanks = doc => (R.resultados(doc, C)[0] || {}).habilidades || [];

  // ---------------- Oficina da Família (Nomad) ----------------
  // doc.oficina: as escolhas na ordem, 'v:<veículo>' ou 'u:<número da escolha do veículo>:<upgrade>'.
  // Cada escolha só vale se fizer sentido com as de antes; a que deixou de valer vira pendência.
  const MP = () => C.nomadMotorpool;
  const vehicleById = id => MP().veiculos.find(vehicle => vehicle.id === id);
  const upgradeById = id => MP().upgrades.find(upgrade => upgrade.id === id);
  function upgradeFits(upgrade, vehicle, installed) {
    const classes = vehicle.classe;
    if (upgrade.so && !upgrade.so.some(cls => classes.includes(cls))) return false;
    if (upgrade.exceto && upgrade.exceto.some(cls => classes.includes(cls))) return false;
    if (upgrade.vezes && installed.filter(id => id === upgrade.id).length >= upgrade.vezes) return false;
    return !upgrade.requer || installed.includes(upgrade.requer);
  }
  function motorpool(doc) {
    const vehicles = [];
    const valid = (doc.oficina || []).slice(0, rankOf(doc, 'nomad')).map((value, index) => {
      const [kind, first, second] = String(value || '').split(':');
      if (kind === 'v' && vehicleById(first) && !vehicles.some(entry => entry.veiculo.id === first)) { vehicles.push({ escolha: index, veiculo: vehicleById(first), upgrades: [] }); return true; }
      const target = kind === 'u' && vehicles.find(entry => entry.escolha === Number(first));
      const upgrade = upgradeById(second);
      if (target && upgrade && upgradeFits(upgrade, target.veiculo, target.upgrades.map(entry => entry.upgrade.id))) { target.upgrades.push({ escolha: index, upgrade }); return true; }
      return false;
    });
    return { veiculos: vehicles, validas: valid, feitas: valid.filter(Boolean).length };
  }
  // O que dá para escolher na linha `index`, a partir das escolhas válidas de antes.
  function motorpoolChoices(doc, index) {
    const before = motorpool({ ...doc, oficina: (doc.oficina || []).slice(0, index) });
    const options = MP().veiculos.filter(vehicle => !before.veiculos.some(entry => entry.veiculo.id === vehicle.id)).map(vehicle => ({ value: `v:${vehicle.id}`, label: `Veículo: ${vehicle.nome}` }));
    for (const target of before.veiculos) {
      const installed = target.upgrades.map(entry => entry.upgrade.id);
      for (const upgrade of MP().upgrades) {
        if (upgradeFits(upgrade, target.veiculo, installed)) options.push({ value: `u:${target.escolha}:${upgrade.id}`, label: `Upgrade no ${target.veiculo.nome}: ${upgrade.nome}` });
      }
    }
    return options;
  }

  // ---------------- Pendências (avisos, não bloqueiam) ----------------
  function pending(doc) {
    const list = [];
    const stats = computeStats(doc);
    const add = (step, text) => list.push({ step, text });
    if (!doc.nome) add(1, 'Dê um nome ao personagem.');
    if (!doc.role) add(1, 'Escolha a Role.');
    if (!doc.metodo) add(1, 'Escolha o método de criação.');
    for (const view of roleViews(doc)) {
      const role = roleById(view.role);
      if (role && role.especializacoes && !view.especializacao) add(1, `Escolha a especialização de ${role.nome}.`);
      const spec = abilitySpec(view);
      if (spec && abilityPoints(view) !== spec.pontos) add(1, `${role.nome} — ${spec.titulo}: distribua ${spec.pontos} pontos (agora: ${abilityPoints(view)}).`);
      if (spec && spec.itens.some(item => Number((view.habilidades || {})[item.id]) > spec.max)) add(1, `${role.nome}: cada especialidade vai até ${spec.max}.`);
      if (view.role === 'nomad') {
        const left = rankOf(view) - motorpool(view).feitas;
        if (left > 0) add(1, `Oficina da Família: falta${left > 1 ? 'm' : ''} ${left} escolha${left > 1 ? 's' : ''} (veículos ou upgrades).`);
      }
    }
    if (doc.metodo === 'ratoderua' && !doc.sorteio.linha) add(2, 'Role ou escolha a linha da tabela de STATs.');
    if (doc.metodo === 'edgerunner' && statKeys.some(stat => !doc.sorteio[stat])) add(2, 'Role 1d10 para cada STAT.');
    if (doc.metodo === 'pacote') {
      const points = statPoints(stats);
      if (points !== C.completePackage.pontosStat) add(2, `Use exatamente ${C.completePackage.pontosStat} pontos de STAT (agora: ${points}).`);
      if (statKeys.some(stat => stats[stat] < C.completePackage.statMin || stats[stat] > C.completePackage.statMax)) add(2, `Cada STAT vai de ${C.completePackage.statMin} a ${C.completePackage.statMax}.`);
    }
    if (doc.metodo && doc.metodo !== 'ratoderua') {
      const used = skillPointsUsed(doc);
      const budget = skillBudget(doc);
      if (used !== budget) add(3, `Distribua exatamente ${budget} pontos de perícia (agora: ${used}).`);
      for (const [name, level] of skillRows(doc)) {
        if (level > 6) add(3, `${skillPt(name)} passa de 6.`);
        if ((doc.metodo === 'edgerunner' || (skillInfo.get(name) || {}).basica) && level < 2) add(3, `${skillPt(name)} precisa de pelo menos 2.`);
      }
      for (const extra of doc.extras || []) if (!extra.tipo) add(3, `Escolha o tipo de ${C.specializedSkills[extra.base].nome}.`);
    }
    for (const [name] of skillRows(doc)) if (C.specializedSkills[name] && !doc.tipos[name]) add(3, `Escolha o tipo de ${C.specializedSkills[name].nome}.`);
    if (doc.metodo && !doc.lingua) add(3, 'Escolha a língua da sua origem (4 níveis grátis).');
    if (doc.metodo && !doc.casa) add(3, 'Diga qual é o seu bairro (Especialista Local).');
    const lp = doc.lifepath || {};
    const missingLp = lifepathFields.filter(([key]) => !lp[key]).map(([, label]) => label);
    if (missingLp.length) add(4, `Lifepath sem: ${missingLp.join(', ')}.`);
    for (const view of roleViews(doc)) {
      const missingRole = roleLpMissing(view).length;
      if (missingRole) add(4, `Lifepath de ${roleName(view.role)}: falta${missingRole > 1 ? 'm' : ''} ${missingRole} pergunta${missingRole > 1 ? 's' : ''}.`);
    }
    const netPack = C.packages[(roleById(doc.role) || {}).tabelas];
    if (['ratoderua', 'edgerunner'].includes(doc.metodo) && uses2077Kit(doc, netPack)) {
      const left = netPack.kit2077.escolher - chosenQuickhacks(doc, netPack).length;
      if (left > 0) add(5, `Escolha mais ${left} quickhack${left > 1 ? 's' : ''} do kit do suplemento de fã.`);
    }
    const cash = money(doc);
    if (doc.metodo && cash.saldo < 0) add(5, `Gastou ${eb(-cash.saldo)} a mais do que tinha.`);
    for (const entry of missingFoundations(doc)) add(5, `${entry.item.nome} precisa de ${{ neuralWare: 'Neural Link', cyberEye: 'um cyberolho', cyberAudioSuite: 'Cyberaudio Suite', cyberArm: 'um cyberbraço', cyberLeg: 'uma cyberperna', borgware: 'uma base de borgware' }[entry.item.cyber.tipo]}.`);
    const chrome = assembly(doc).rows.filter(row => row.item.cyber);
    for (const row of chrome) {
      if (row.item.cyber.base && CW.locais(row.item.cyber.tipo).length && !row.local) add(5, `Escolha o local de ${row.item.nome}: esquerdo ou direito.`);
      if (row.tipo !== 'cyberOpcao' || !NEEDS_BASE.includes(row.item.cyber.tipo) || row.natural || (row.em && row.em !== '-')) continue;
      if (isSinglePiece(row.item) && !row.local) add(5, `${row.item.nome}: escolha a base específica na Montagem, ou um lado sem ${row.item.cyber.tipo === 'cyberLeg' ? 'cyberperna' : 'cyberbraço'} para ir ${inNaturalLimb(row.item.cyber.tipo)}.`);
      else add(5, `${row.item.nome}: escolha a base específica na Montagem.`);
    }
    // O membro natural aceita uma peça só (o CORE: "as the only installed piece").
    for (const local of new Set(chrome.filter(row => row.natural).map(row => row.local))) {
      const pieces = chrome.filter(row => row.natural && row.local === local);
      if (pieces.length > 1 || pieces[0].qtd > 1) add(5, `Só uma peça cabe ${inNaturalLimb(pieces[0].item.cyber.tipo)} (${CW.nome(local).toLowerCase()}): ${pieces.map(row => row.item.nome).join(', ')}.`);
    }
    try { CW.duplicados(chrome); } catch (error) { add(5, error.message); }
    const hum = humanity(doc, stats);
    const psychosis = doc.metodo ? cyberpsychosis(hum) : '';
    if (psychosis) add(5, psychosis);
    return list;
  }

  // ---------------- Resultado (o que o Foundry importa) ----------------
  function result(doc) {
    const stats = computeStats(doc);
    const derived = C.derived(stats);
    const hum = humanity(doc, stats);
    const roles = R.resultados(doc, C);
    const nomad = roleView(doc, 'nomad');
    const cash = money(doc);
    return {
      versaoRegras: 1,
      stats, derivados: derived, humanidade: hum,
      role: roles[0] || null, roles,
      pericias: finalSkills(doc), casa: doc.casa,
      // renomear: só quando o item tem outro nome em 2077 (o plug de interface vira Personal Link).
      // A montagem vai junto: uso (equipado, carregando, guardado), a munição da arma e onde cada item fica (uid do pai).
      // natural: a peça única no braço ou na perna natural do lado (sem base; no Foundry 12, a base Meat Arm ou Meat Leg).
      itens: assembly(doc).rows.map(row => ({ uid: row.uid, id: row.id, nome: row.item.nome, renomear: row.nome || '', qtd: row.qtd, origem: row.origem, foundry: row.item.foundry, cyber: Boolean(row.item.cyber), semHumanidade: row.origem === 'gratis2077',
        uso: row.uso, municao: row.municao === '-' ? '' : row.municao, em: row.em === '-' ? '' : row.em, ...(row.item.cyber ? { local: row.local } : {}), ...(row.natural ? { natural: true } : {}) })),
      // Veículos da família do Nomad, com os upgrades de cada um (instalados no Foundry).
      veiculos: nomad ? motorpool(nomad).veiculos.map(entry => ({
        uid: `familia:${entry.escolha}`, nome: entry.veiculo.nome, familia: true, foundry: { pack: 'cyberpunk-red-core.core_vehicles', nome: entry.veiculo.id },
        upgrades: entry.upgrades.map(item => ({ uid: `familia:${item.escolha}`, nome: item.upgrade.nome, foundry: { pack: 'cyberpunk-red-core.core_upgrades', nome: item.upgrade.id } }))
      })) : [],
      dinheiro: { saldo: Math.max(0, cash.saldo), inicial: cash.inicial },
      moradia: housing(doc),
      lifepath: lifepathTexts(doc),
      pendencias: pending(doc).map(item => item.text)
    };
  }

  // ---------------- Servidor ----------------
  async function api(path, { method = 'GET', body, signal } = {}) {
    try {
      const response = await fetch(path, { method, headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined, cache: 'no-store', signal });
      let data = {};
      try { data = await response.json(); } catch { /* resposta sem JSON */ }
      return { status: response.status, data };
    } catch {
      return { status: 0, data: { erro: 'Sem conexão com o servidor da wiki.' } };
    }
  }
  const identity = () => api('api/eu');
  // A campanha escolhida no menu da wiki (o mestre troca no seletor; o jogador, se joga em mais de uma).
  // A visão dos jogadores sem código (ou sem servidor) tem uma campanha de mentira (real: false): aí não filtra.
  const activeCampaign = () => {
    const campaign = window.wikiApp && window.wikiApp.activeCampaign ? window.wikiApp.activeCampaign() : null;
    return campaign && campaign.real !== false ? campaign : null;
  };
  const campaignQuery = (id = (activeCampaign() || {}).id) => (id ? `?campanha=${encodeURIComponent(id)}` : '');

  // ---------------- Visual comum ----------------
  let esc = text => String(text);
  const box = (title, body, extra = '') => `<div class="section cc-box"${extra}><h3>${title}</h3>${body}</div>`;
  const roleName = id => (roleById(id) || {}).nome || 'sem Role';
  const offline = '<div class="callout">Os personagens ficam no servidor da wiki. Abra a wiki pelo endereço do servidor (não pelo arquivo).</div>';

  // ---------------- Ajuda de cada passo ----------------
  const STAT_MEANING = { INT: 'Raciocínio, conhecimento e atenção.', REF: 'Reflexos: mira com armas de fogo e direção.', DEX: 'Coordenação: corpo a corpo, esquiva e atletismo.', TECH: 'Habilidade técnica e medicina.', COOL: 'Compostura e presença social.', WILL: 'Força de vontade e resistência.', LUCK: 'Pontos de sorte para gastar a cada sessão.', MOVE: 'Deslocamento: MOVE × 2 m por turno.', BODY: 'Constituição e força: HP e Death Save.', EMP: 'Empatia: define a Humanidade.' };
  const HELP = {
    1: ['RED p. 72–73 · anos 2070: Mission Kit p. 26', `<p><b>Role</b> é o que o personagem faz em Night City. Pela regra da mesa, você pode começar com duas Roles, com os Ranks combinados com o mestre. A principal define as tabelas e o pacote; a segunda traz sua habilidade, sem outro orçamento ou custo em IP. <b>Método</b> é o quanto você quer decidir:</p>
      <ul><li><b>Rato de Rua:</b> 1 dado para os STATs; perícias e equipamento vêm prontos. O mais rápido.</li><li><b>Edgerunner:</b> 1 dado para cada STAT, 86 pontos nas 20 perícias da Role e as opções do pacote da Role.</li><li><b>Pacote Completo:</b> você distribui 62 pontos de STAT e 86 de perícia, e compra o equipamento com 2.550eb.</li></ul>`],
    2: ['RED p. 72–80', `<p>STATs são os atributos. Num teste, você soma <b>STAT + perícia + 1d10</b>.</p><dl class="cc-help-stats">${Object.entries(STAT_MEANING).map(([stat, text]) => `<dt>${stat}</dt><dd>${text}</dd>`).join('')}</dl><p>HP, Gravemente Ferido, Death Save e Humanidade saem dos STATs: veja Valores derivados, logo abaixo.</p>`],
    3: ['RED p. 81–90', `<p>Num teste: <b>STAT + perícia + 1d10</b> contra uma dificuldade (DV). A coluna Base já soma a STAT.</p>
      <ul><li>As 13 <b>básicas</b> (em negrito) todo personagem tem, no nível 2 pelo menos.</li><li>Perícias <b>×2</b> custam 2 pontos por nível.</li><li>Na criação, o nível máximo é 6.</li><li>A <b>língua da origem</b> vem de graça, no nível 4.</li></ul>
      <p>Não sabe por onde começar? <b>Distribuir sugerido</b> põe os níveis do Rato de Rua da sua Role, e você ajusta a partir deles.</p>`],
    4: ['RED p. 45–53', '<p>O Lifepath conta de onde o personagem veio: origem, família, amigos, inimigos e amores. Role ou escolha cada item.</p><p>Os resultados são ganchos para o mestre usar em jogo. Nenhum deles obriga nada.</p>'],
    5: ['RED p. 98–117 · Neuroport de graça: Kit p. 26', `<ul><li><b>Rato de Rua e Edgerunner:</b> o pacote da Role, escolhendo nas linhas com opções, e mais 500eb.</li><li><b>Pacote Completo:</b> 2.550eb para a loja e mais 800eb só para moda. A loja de criação mostra só itens iniciais.</li>
      <li><b>Cyberware custa Humanidade:</b> a cada 10 pontos perdidos, a EMP cai 1. As opções precisam de uma base, como o cyberbraço para as armas de braço.</li></ul>`],
    6: ['RED p. 223 e 377–378 · Kit p. 21 e 28–29', `<p>Onde o personagem mora, como vive e se tem Trauma Team. No dia 1º de cada mês, o aluguel, o estilo de vida e o Trauma Team saem do dinheiro.</p>
      <ul><li>O <b>padrão</b> da sua Role tem o primeiro mês de graça.</li><li>Escolher algo <b>melhor</b> paga a diferença do primeiro mês com o dinheiro inicial. Escolher pior não devolve nada.</li><li>O <b>Trauma Team</b> paga o primeiro mês inteiro.</li><li>Quem não paga o estilo de vida tem uma semana; depois, Death Save no começo de cada dia sem pagar.</li></ul>`],
    7: ['', '<p>Cada pendência leva ao passo certo. Nada impede de salvar nem de enviar. Quando estiver pronto, <b>envie para o mestre</b>: o Foundry dele avisa, e ele importa.</p>']
  };

  // ---------------- Resumo fixo ----------------
  function summaryHtml(doc) {
    const stats = computeStats(doc);
    const derived = C.derived(stats);
    const hum = humanity(doc, stats);
    const cash = money(doc);
    const used = skillPointsUsed(doc);
    const issues = pending(doc).length;
    const points = statPoints(stats);
    const value = (text, bad) => `<dd${bad ? ' class="cc-bad"' : ''}>${text}</dd>`;
    const rows = doc.metodo ? [
      ['STATs', doc.metodo === 'pacote' ? value(`${points} de ${C.completePackage.pontosStat}`, points !== C.completePackage.pontosStat) : value(points ? `${points} pontos` : 'a rolar', !points)],
      ['Perícias', used === null ? value('prontas') : value(`${used} de ${skillBudget(doc)}`, used !== skillBudget(doc))],
      ['HP', value(points ? derived.hp : '—')],
      ['Humanidade', value(points ? `${hum.atual}/${hum.max}` : '—')],
      ['EMP', value(points ? hum.emp : '—', points && hum.emp !== stats.EMP)],
      ['Dinheiro', value(eb(cash.saldo), cash.saldo < 0)],
      ...(doc.metodo === 'pacote' ? [['Moda', value(`${eb(Math.max(0, cash.moda - cash.usadoModa))} sobrando`)]] : []),
      ...(doc.role ? [['Por mês', value(eb(housing(doc).mensal))]] : [])
    ] : [];
    const title = `${esc(doc.nome || 'Sem nome')}${doc.apelido ? ` "${esc(doc.apelido)}"` : ''}`;
    const short = doc.metodo ? `HP ${points ? derived.hp : '—'} · ${eb(cash.saldo)} · ${issues ? `${issues} pendência${issues > 1 ? 's' : ''}` : 'tudo certo'}` : 'escolha Role e método';
    return `<summary><b>${title}</b> <small>${short}</small></summary>
      <p class="cc-summary-role">${esc(rolesLabel(doc, rolesOf(doc)))}${doc.metodo ? ` · ${esc((methodById(doc.metodo) || {}).nome || '')}` : ''}</p>
      ${rows.length ? `<dl>${rows.map(([label, dd]) => `<dt>${label}</dt>${dd}`).join('')}</dl>` : ''}
      <p>${issues ? `<button type="button" class="cc-link" data-step="7">${issues} pendência${issues > 1 ? 's' : ''}</button>` : '<span class="cc-ok">Sem pendências</span>'}</p>`;
  }

  // ---------------- Levar para o Foundry ----------------
  // O servidor diz em que pé está (estadoFoundry): novo · enviado · enviado-mudou · importado · mudou · avisado.
  // "Enviar para o mestre" faz o Foundry dele avisar; quem importa é sempre o mestre.
  const when = iso => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  const FOUNDRY_BADGES = { enviado: 'esperando o mestre', 'enviado-mudou': 'enviado, mudou depois', importado: 'no Foundry', mudou: 'mudou depois de importar', avisado: 'esperando o mestre atualizar', 'outra-mesa': 'veio de outra campanha: falta trazer para o Foundry desta' };
  const WAITING = ['enviado', 'enviado-mudou', 'avisado', 'outra-mesa'];
  const foundryBadge = item => (FOUNDRY_BADGES[item.estadoFoundry] ? ` · <b class="${item.estadoFoundry === 'importado' ? 'cc-ok' : 'cc-wait'}">${FOUNDRY_BADGES[item.estadoFoundry]}</b>` : '');
  const GM_FOUNDRY_HELP = '<p class="note-status"><b>Mestre:</b> no Foundry, aba Atores → <b>Importar da wiki</b>. Para um ator que já veio da wiki, <b>Atualizar da wiki</b> no topo da ficha dele. Com o módulo atualizado (<code>atualizar-modulo.bat</code>), o Foundry avisa sozinho quando alguém envia.</p>';
  function foundryBox(doc, papel) {
    // Com a mesa da campanha na wiki, ninguém importa nada: o mestre põe em jogo.
    if (doc.mesaNaWiki) {
      const texto = daWiki(doc) ? '<p class="cc-ok">Em jogo na mesa da wiki. A ficha muda na hora: as compras, a grade, as trocas e o que acontece na mesa.</p>'
        : `<p>Quando a ficha estiver pronta, avise o mestre: o personagem entra em jogo quando ele põe o token numa cena. Daí em diante, STATs, perícias e equipamento mudam na mesa.</p>${papel === 'mestre' ? '<p><button class="action" type="button" data-cc-jogar>Pôr em jogo agora</button></p>' : ''}`;
      return box('Na mesa da wiki', `${texto}<p class="cc-msg" data-cc-send-msg role="status"></p>`, ' data-cc-foundry');
    }
    const state = doc.estadoFoundry || 'novo';
    const sent = doc.envio ? when(doc.envio.quando) : '';
    const since = doc.foundry ? new Date(doc.foundry.importado).toLocaleDateString('pt-BR') : '';
    const actor = doc.foundry && doc.foundry.nomeAtor ? ` (ator <b>${esc(doc.foundry.nomeAtor)}</b>)` : '';
    const button = label => `<p><button class="action" type="button" data-cc-send>${label}</button></p>`;
    const issues = pending(doc).length;
    const text = {
      novo: `<p>Ainda não foi enviado ao mestre. Quando estiver pronto, envie: o Foundry do mestre avisa, e ele importa com um clique. Dá para continuar mudando depois.</p>${issues ? `<p class="note-status">Ainda há ${issues} pendência${issues > 1 ? 's' : ''}. Dá para enviar assim mesmo, se o mestre combinou.</p>` : ''}${button('Enviar para o mestre')}`,
      enviado: `<p class="cc-wait">Enviado em ${sent}. Esperando o mestre importar no Foundry.</p>${button('Avisar o mestre de novo')}`,
      'enviado-mudou': `<p class="cc-wait">Enviado em ${sent}, mas mudou depois disso.</p><p class="note-status">O mestre importa o que estiver aqui na hora. Envie de novo para ele saber que mudou.</p>${button('Enviar de novo')}`,
      importado: `<p class="cc-ok">No Foundry desde ${since}${actor}.</p><p class="note-status">Se mudar algo aqui, este quadro mostra um botão para avisar o mestre, que atualiza a ficha no Foundry.</p>`,
      mudou: `<p class="cc-wait">No Foundry desde ${since}${actor}, mas mudou na wiki depois disso.</p>${button('Avisar o mestre de novo')}`,
      avisado: `<p class="cc-wait">Mudou depois da importação. O mestre foi avisado em ${sent} e ainda não atualizou.</p>${button('Avisar o mestre de novo')}`,
      'outra-mesa': `<p class="cc-wait">Este personagem veio de outra campanha. A ficha dele está no Foundry da mesa antiga${actor}; o mestre traz para o Foundry desta campanha.</p>`
    }[state] || '';
    // O mestre vê cada Foundry: o ator ligado no 12 e no 14 (e o aviso do 14 quando o ator foi apagado: importar de novo).
    const tables = papel === 'mestre' ? [[12, doc.foundry12], [14, doc.foundry14]].filter(([, link]) => link && link.importado) : [];
    const perTable = tables.length ? `<ul class="cc-foundries">${tables.map(([n, link]) => `<li>Foundry ${n}: ${link.removido ? `<span class="cc-wait">o ator <b>${esc(link.nomeAtor || link.ator)}</b> foi apagado em ${when(link.removido)}; importe de novo no Foundry ${n}.</span>` : `ator <b>${esc(link.nomeAtor || link.ator)}</b>, desde ${new Date(link.importado).toLocaleDateString('pt-BR')}.`}</li>`).join('')}</ul>` : '';
    const rolesNotice = rolesOf(doc).length > 1 ? '<div class="callout"><b>Este personagem tem duas Roles.</b> A importação das duas está disponível no Foundry 12. O Foundry 14 ainda aceita uma Role por personagem; use o Foundry 12 para esta ficha.</div>' : '';
    return box('Levar para o Foundry', `${rolesNotice}${text}${perTable}<p class="cc-msg" data-cc-send-msg role="status"></p>${papel === 'mestre' ? GM_FOUNDRY_HELP : ''}`, ' data-cc-foundry');
  }
  // O mestre põe em jogo (a campanha com a mesa na wiki): a página recarrega com a ficha da mesa.
  async function putInPlay(doc, scope, before) {
    const button = scope.querySelector('[data-cc-jogar]');
    if (button) button.disabled = true;
    if (before) await before();
    const answer = await api(`api/personagens/${doc.id}/jogar`, { method: 'POST', body: {} });
    if (answer.status === 200) return void window.location.reload();
    if (button) button.disabled = false;
    const msg = scope.querySelector('[data-cc-send-msg]');
    if (msg) { msg.textContent = answer.data.erro || 'Não consegui.'; msg.classList.add('cc-bad'); }
  }
  // Envia e redesenha o quadro. `before` salva o que estiver pendente (no criador).
  async function sendToGm(doc, papel, scope, before) {
    const holder = scope.querySelector('[data-cc-foundry]');
    const button = holder && holder.querySelector('[data-cc-send]');
    if (button) { button.disabled = true; button.textContent = 'Enviando…'; }
    if (before) await before();
    const answer = await api(`api/personagens/${doc.id}/enviar`, { method: 'POST', body: {} });
    if (answer.status !== 200) {
      const current = scope.querySelector('[data-cc-foundry]');
      const again = current && current.querySelector('[data-cc-send]');
      if (again) { again.disabled = false; again.textContent = 'Tentar de novo'; }
      const msg = current && current.querySelector('[data-cc-send-msg]');
      if (msg) msg.textContent = answer.data.erro || 'Não consegui enviar.';
      return;
    }
    doc.envio = answer.data.envio;
    doc.estadoFoundry = answer.data.estadoFoundry;
    const fresh = scope.querySelector('[data-cc-foundry]');
    if (fresh) fresh.outerHTML = foundryBox(doc, papel);
  }

  // ---------------- Retrato ----------------
  // A imagem enviada (servida pela API da wiki) vale no lugar do link colado.
  // Só o retrato enviado: o link de outro site não vale mais (a fase 3 da auditoria de 2026-11-16).
  const portraitUrl = doc => doc.retrato || '';
  const portraitImg = (url, cls, alt = '') => (url ? `<img class="${cls}" src="${esc(url)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer">` : '');
  const portraitData = canvas => {
    const webp = canvas.toDataURL('image/webp', 0.85);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85);
  };
  // Conserva uma cópia inteira, reduzida, para poder abrir o enquadramento de novo depois de salvar.
  function portraitOriginal(image) {
    const scale = Math.min(1, 1536 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return portraitData(canvas);
  }
  async function loadPortrait(source, signal) {
    const file = source instanceof Blob;
    const url = file ? URL.createObjectURL(source) : new URL(source, location.href).href;
    try {
      return await new Promise((resolve, reject) => {
        const image = new Image();
        const abort = () => { image.src = ''; done(new DOMException('Cancelado.', 'AbortError')); };
        const done = error => {
          image.onload = image.onerror = null;
          signal.removeEventListener('abort', abort);
          if (error) reject(error); else resolve(image);
        };
        image.onload = () => done();
        image.onerror = () => done(new Error(file ? 'Não consegui ler esta imagem. Envie um arquivo PNG, JPEG ou WebP.' : 'Não consegui abrir esta imagem para recortar. Use Enviar imagem para escolher o arquivo.'));
        if (!file && new URL(url).origin !== location.origin) image.crossOrigin = 'anonymous';
        image.referrerPolicy = 'no-referrer';
        if (signal.aborted) { abort(); return; }
        signal.addEventListener('abort', abort, { once: true });
        image.src = url;
      });
    } finally { if (file) URL.revokeObjectURL(url); }
  }
  // Só envia ao confirmar. A prévia desenha o mesmo quadrado de 512 px que a API vai receber.
  function cropPortrait(image, initial, signal, save, original = null) {
    return new Promise(resolve => {
      if (signal.aborted) { resolve(null); return; }
      const dialog = document.createElement('dialog');
      dialog.className = 'popup cc-crop';
      dialog.setAttribute('aria-labelledby', 'cc-crop-title');
      dialog.innerHTML = `<div class="popup-box cc-crop-box">
        <h3 class="popup-title" id="cc-crop-title">Ajustar retrato</h3>
        <p id="cc-crop-help">Arraste a imagem para posicionar o rosto e ajuste o zoom. Com o quadro selecionado, use as setas do teclado para mover.</p>
        <canvas class="cc-crop-preview" width="512" height="512" tabindex="0" role="img" aria-label="Prévia do recorte do retrato" aria-describedby="cc-crop-help"></canvas>
        <label class="cc-crop-zoom">Zoom <output data-crop-zoom-value>100%</output><input type="range" min="100" max="500" step="1" value="100" data-crop-zoom></label>
        <p class="cc-msg cc-crop-msg" data-crop-msg role="status" aria-live="polite"></p>
        <div class="popup-buttons"><button type="button" class="action popup-cancel" data-crop-reset>Recomeçar</button><button type="button" class="action popup-cancel" data-crop-cancel>Cancelar</button><button type="button" class="action" data-crop-save>Salvar recorte</button></div>
      </div>`;
      const canvas = dialog.querySelector('canvas'), g = canvas.getContext('2d');
      const slider = dialog.querySelector('[data-crop-zoom]'), output = dialog.querySelector('output'), msg = dialog.querySelector('[data-crop-msg]');
      const width = image.naturalWidth, height = image.naturalHeight, base = Math.min(width, height);
      let zoom = Math.max(1, Math.min(5, Number(initial?.zoom) || 1));
      let x = Number.isFinite(initial?.x) ? initial.x * width : width / 2;
      let y = Number.isFinite(initial?.y) ? initial.y * height : height / 2;
      let pointer = null, saving = false, settled = false;
      const drawCrop = () => {
        const side = base / zoom;
        x = Math.max(side / 2, Math.min(width - side / 2, x));
        y = Math.max(side / 2, Math.min(height - side / 2, y));
        g.clearRect(0, 0, 512, 512);
        g.drawImage(image, x - side / 2, y - side / 2, side, side, 0, 0, 512, 512);
        slider.value = String(Math.round(zoom * 100));
        output.value = `${Math.round(zoom * 100)}%`;
      };
      const finish = result => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', cancel);
        dialog.close(); dialog.remove(); resolve(result);
      };
      const cancel = () => finish(null);
      signal.addEventListener('abort', cancel, { once: true });
      dialog.addEventListener('close', cancel);
      dialog.addEventListener('cancel', event => { event.preventDefault(); if (!saving) cancel(); });
      dialog.addEventListener('click', event => {
        if (event.target === dialog && !saving) {
          const r = dialog.getBoundingClientRect();
          if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) cancel();
        }
      });
      dialog.querySelector('[data-crop-cancel]').addEventListener('click', cancel);
      dialog.querySelector('[data-crop-reset]').addEventListener('click', () => { x = width / 2; y = height / 2; zoom = 1; drawCrop(); });
      slider.addEventListener('input', () => { zoom = Number(slider.value) / 100; drawCrop(); });
      canvas.addEventListener('pointerdown', event => {
        if (saving || pointer || (event.pointerType === 'mouse' && event.button !== 0)) return;
        pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId); canvas.classList.add('cc-crop-dragging'); canvas.focus(); event.preventDefault();
      });
      canvas.addEventListener('pointermove', event => {
        if (!pointer || event.pointerId !== pointer.id || saving) return;
        const scale = base / zoom / canvas.getBoundingClientRect().width;
        x -= (event.clientX - pointer.x) * scale; y -= (event.clientY - pointer.y) * scale;
        pointer.x = event.clientX; pointer.y = event.clientY; drawCrop();
      });
      const release = () => { pointer = null; canvas.classList.remove('cc-crop-dragging'); };
      canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release); canvas.addEventListener('lostpointercapture', release);
      canvas.addEventListener('keydown', event => {
        const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!direction || saving) return;
        event.preventDefault(); const step = base / zoom / (event.shiftKey ? 100 : 20);
        x -= direction[0] * step; y -= direction[1] * step; drawCrop();
      });
      dialog.querySelector('[data-crop-save]').addEventListener('click', async () => {
        if (saving) return;
        saving = true; msg.textContent = 'Salvando recorte…';
        dialog.querySelectorAll('button, input').forEach(control => { control.disabled = true; });
        try {
          const answer = await save({ imagem: portraitData(canvas), original: original || portraitOriginal(image), recorte: { x: x / width, y: y / height, zoom } });
          if (!signal.aborted) finish(answer);
        } catch (error) {
          if (!settled) {
            msg.textContent = error.message; saving = false;
            dialog.querySelectorAll('button, input').forEach(control => { control.disabled = false; });
          }
        }
      });
      document.body.append(dialog); drawCrop(); dialog.showModal(); canvas.focus();
    });
  }

  // Cada abertura de página ganha uma ficha; resposta que chega atrasada de uma página antiga é ignorada.
  let renderToken = 0;

  // ================= Página: Personagens =================
  // As trocas da campanha em andamento, para o mestre (o C127), junto dos pedidos: quem troca o quê, quem já aceitou, e
  // Cancelar (com a frase, que os dois jogadores veem). A pronta espera o Foundry dele: o Balcão confere quando o mundo abrir.
  async function drawGmTrades(holder) {
    if (!holder) return;
    const answer = await api(`api/trocas${campaignQuery()}`);
    if (!holder.isConnected) return;
    const ativas = answer.status === 200 ? (answer.data.trocas || []).filter(troca => ['aberta', 'pronta'].includes(troca.estado)) : [];
    holder.ccTrocas = ativas;
    const prontas = ativas.filter(troca => troca.estado === 'pronta').length;
    const linha = troca => `<li class="cc-troca-gm" data-cc-troca="${esc(troca.id)}"><span><b>${esc(troca.lados.a.nome)} ⇄ ${esc(troca.lados.b.nome)}</b> <span class="cc-troca-estado">${TRADE_STATE[troca.estado]}</span><small class="note-status">${['a', 'b'].map(l => `${esc(troca.lados[l].nome)} dá: ${esc(offerParts(troca.lados[l].oferta).join(', ') || 'nada')}`).join(' · ')}${troca.recado ? ` · “${esc(troca.recado)}”` : ''}</small><small class="note-status">${esc(tradeSentence(troca))}</small></span><button class="action ghost cc-danger" type="button" data-cc-troca-gm-cancelar>Cancelar</button></li>`;
    holder.innerHTML = ativas.length ? box(`Trocas da campanha<span class="ref">${ativas.length} em andamento</span>`, `<ul class="cc-trocas-gm">${ativas.map(linha).join('')}</ul><p class="note-status">Os jogadores combinam a troca na ficha, entre as sessões.${prontas ? ` ${prontas === 1 ? 'A pronta espera' : `As ${prontas} prontas esperam`} o seu Foundry: o mundo da campanha faz a troca quando abrir, e o Balcão segura o que precisa de você.` : ''}</p>`, ' data-cc-trades-gm-box') : '';
  }
  // O painel Grupo, para o mestre (o C151; a conta e a marcação são as da mesa, compartilhado/grupo.mjs): os personagens
  // lado a lado, com a última ficha que a mesa mandou. O clique no nome abre a ficha. Quem ainda não foi para a mesa fica de
  // fora. Sem rede (ou sem ninguém na mesa), não aparece.
  let grupoCarregando = null;
  const loadGroupRules = () => grupoCarregando || (grupoCarregando = import(new URL('foundry-sistema/scripts/compartilhado/grupo.mjs', document.baseURI).href)
    .catch(() => { grupoCarregando = null; return null; }));
  async function drawGroup(holder, characters, helpers) {
    const naMesa = characters.filter(item => item.numeros && item.numeros.naMesa);
    if (!holder || !naMesa.length) return;
    loadGrade();
    const [regras, ...respostas] = await Promise.all([loadGroupRules(), ...naMesa.map(item => api(`api/personagens/${item.id}`))]);
    if (!regras || !holder.isConnected) return;
    const resumos = respostas.filter(resposta => resposta.status === 200)
      .map(({ data }) => { const doc = data.personagem || data; return regras.resumoDaWiki(doc, doc.mesa ? `A mesa mandou em ${when(doc.mesa.quando)}` : ''); }).filter(Boolean);
    if (!resumos.length) return;
    holder.innerHTML = box('Grupo', regras.htmlDoGrupo(resumos));
    holder.onclick = event => {
      const open = event.target.closest('[data-grupo-abrir]');
      if (open) helpers.openPage('ficha', { section: open.dataset.grupoAbrir });
    };
  }
  async function gmTradeClick(event, holder) {
    const button = event.target.closest('[data-cc-troca-gm-cancelar]');
    if (!holder || !button || !holder.contains(button)) return false;
    const troca = (holder.ccTrocas || []).find(item => item.id === button.closest('[data-cc-troca]').dataset.ccTroca);
    if (!troca) return true;
    const frase = await wikiPopup.prompt({ title: 'Cancelar a troca', html: `<p>${esc(troca.lados.a.nome)} ⇄ ${esc(troca.lados.b.nome)}. A troca termina, e o que estava na oferta fica livre. Os dois jogadores ficam sabendo, com a frase.</p>`, label: 'Uma frase (opcional)', maxlength: 200, ok: 'Cancelar a troca', cancel: 'Voltar', danger: true });
    if (frase === null) return true;
    const answer = await api(`api/trocas/${encodeURIComponent(troca.id)}/cancelar`, { method: 'POST', body: { motivo: frase } });
    if (answer.status !== 200) wikiPopup.toast(answer.data.erro || 'Não consegui cancelar.', { tone: 'bad' });
    else wikiPopup.toast('Troca cancelada.', { tone: 'ok' });
    await drawGmTrades(holder);
    return true;
  }

  async function setupList(content, helpers) {
    esc = helpers.escapeHtml;
    const token = ++renderToken;
    const root = content.querySelector('#cc-root');
    const campaign = activeCampaign();
    const [me, list] = await Promise.all([identity(), api(`api/personagens${campaignQuery()}`)]);
    if (token !== renderToken) return;
    if (!me.status) { root.innerHTML = offline; return; }
    const papel = me.data.papel;
    // As campanhas desta pessoa (o mestre: todas). Mover só aparece com mais de uma.
    const campaignsOfMe = me.data.campanhas || [];
    const characters = list.data.personagens || [];
    const mine = characters.filter(item => !item.publico);
    const others = characters.filter(item => item.publico);
    // O jogador escolhe com qual personagem está (o retrato no botão da conta, a Ficha e a Loja abrem nele).
    const inUse = papel === 'jogador' && window.playerAccount ? window.playerAccount.selected() : null;
    // O cartão, como no exemplo de Personagens: o retrato (ou as iniciais), o nome, a Role e o Rank, os selos, os números
    // (HP, IP e eurodólares: os da mesa, quando o Foundry já mandou a ficha, ou os da criação) e os botões. O personagem
    // em uso tem a borda em ciano e o selo "Em uso" no lugar do Usar.
    const initials = name => (String(name || '').match(/\p{L}+/gu) || ['?']).slice(0, 2).map(word => word[0]).join('').toUpperCase();
    const face = item => (item.retrato ? portraitImg(item.retrato, 'cc-thumb', item.nome) : `<span class="cc-initials" aria-hidden="true">${esc(initials(item.nome))}</span>`);
    const head = item => `<div class="cc-card-top">${face(item)}<div class="cc-card-text"><strong>${esc(item.nome || 'Sem nome')}</strong>${item.apelido ? ` <span class="cc-handle">"${esc(item.apelido)}"</span>` : ''}<span class="cc-card-role">${esc(rolesLabel(item))}</span>`;
    const count = value => (Number.isFinite(value) ? value.toLocaleString('pt-BR') : '—');
    const card = item => {
      const n = item.numeros || {};
      const hurt = n.hp && n.hp.atual < n.hp.max;
      return `<div class="cc-card${item.id === inUse ? ' cc-selected' : ''}" data-cc-card="${item.id}">${head(item)}
        <small class="cc-card-info">${[item.metodo ? esc((methodById(item.metodo) || {}).nome || '') : '', papel === 'mestre' && item.donoNome ? `de ${esc(item.donoNome)}` : ''].filter(Boolean).join(' · ')}${foundryBadge(item)}${item.pedidos && item.pedidos.pendentes ? ' · <b class="cc-wait">pedido esperando o mestre</b>' : ''}${item.temAnotacoes ? ' · anotações' : ''}</small></div></div>
        <div class="cc-card-numbers" title="${n.naMesa ? 'Os números da mesa (a ficha que o Foundry mandou)' : 'Os números da criação'}"><div><small>HP${n.naMesa ? ' na mesa' : ''}</small><b class="${hurt ? 'cc-bad' : ''}">${n.hp ? `${n.hp.atual}/${n.hp.max}` : '—'}</b></div><div><small>IP</small><b>${count(n.ip)}</b></div><div><small>Eddies</small><b>${count(n.eb)}</b></div></div>
        <div class="cc-card-actions">${papel === 'jogador' ? `<span class="cc-in-use">Em uso</span><button class="action ghost cc-use" type="button" data-cc-select="${item.id}">Usar</button>` : ''}<button class="action" type="button" data-cc-open="ficha" data-id="${item.id}">Ficha</button><button class="action ghost" type="button" data-cc-open="loja" data-id="${item.id}">Loja</button><button class="action ghost" type="button" data-cc-open="criador" data-id="${item.id}">Editar</button>${papel === 'mestre' && campaignsOfMe.length > 1 ? `<button class="action ghost" type="button" data-cc-move="${item.id}">Mover</button>` : ''}<button class="action cc-danger" type="button" data-cc-delete="${item.id}">Apagar</button></div></div>`;
    };
    const publicCard = item => `<div class="cc-card cc-card-public">${head(item)}<small class="cc-card-info">${item.donoNome ? `de ${esc(item.donoNome)}` : ''}</small></div></div></div>`;
    // O cartão tracejado do fim da grade cria um personagem novo (o criador abre com a loja inicial).
    const newCard = '<div class="cc-card cc-card-new"><b>Novo personagem</b><small>Criador // loja inicial</small><button class="action" type="button" data-cc-new>Criar</button></div>';

    let who = '';
    const campaignName = campaign ? esc(campaign.name) : '';
    if (papel === 'mestre') who = `<p>Você é o <b>mestre</b>: vê e edita todos os personagens.${campaign && campaignsOfMe.length > 1 ? ` Esta lista é de <b>${campaignName}</b>; troque de campanha no menu.` : ''}</p>`;
    else if (papel === 'jogador') who = campaignsOfMe.length ? '' : '<p>Você ainda não está em nenhuma campanha. Fale com o mestre.</p>';
    else who = `<p>Para criar ou editar o seu personagem, entre com o código que o mestre te passou. Este aparelho lembra dele.</p><form class="cc-login" data-cc-login><input id="cc-code" autocomplete="off" placeholder="NC-XXXX-XXXX" aria-label="Código do jogador"><button class="action" type="submit">Entrar</button></form><p class="cc-msg" id="cc-login-msg"></p>`;

    const canCreate = papel === 'mestre' || (papel === 'jogador' && campaignsOfMe.length > 0);
    const waiting = papel === 'mestre' ? mine.filter(item => WAITING.includes(item.estadoFoundry)) : [];
    const waitingBox = waiting.length ? box('Esperando você no Foundry', `<ul>${waiting.map(item => `<li><b>${esc(item.nome || 'Sem nome')}</b>${item.donoNome ? ` (de ${esc(item.donoNome)})` : ''}: ${item.estadoFoundry === 'outra-mesa' ? 'veio de outra campanha, trazer para o Foundry desta.' : `${item.estadoFoundry === 'avisado' ? 'mudou, atualizar' : 'importar'}. Enviado em ${when(item.envio && item.envio.quando)}.`}</li>`).join('')}</ul>${GM_FOUNDRY_HELP}`, ' data-cc-waiting') : '';
    // Pedidos da campanha esperando o mestre (aprova na Loja do personagem) ou o Foundry (entrega quando o mundo abrir).
    const withOrders = mine.filter(item => item.pedidos && (item.pedidos.pendentes || item.pedidos.aprovados));
    const ordersBox = papel === 'mestre' && withOrders.length ? box('Pedidos da campanha', `<ul>${withOrders.map(item => `<li><b>${esc(item.nome || 'Sem nome')}</b>${item.donoNome ? ` (de ${esc(item.donoNome)})` : ''}: ${[item.pedidos.pendentes ? `${item.pedidos.pendentes} esperando você` : '', item.pedidos.aprovados ? `${item.pedidos.aprovados} aprovado${item.pedidos.aprovados > 1 ? 's' : ''}, esperando o Foundry entregar` : ''].filter(Boolean).join(' · ')} <button class="action" type="button" data-cc-open="loja" data-id="${item.id}">Abrir</button></li>`).join('')}</ul><p class="note-status">Aprove ou recuse na Loja do personagem (ou na janela Personagens da wiki, no Foundry). O Foundry entrega o que foi aprovado assim que o mundo estiver aberto.</p>`, ' data-cc-orders-gm') : '';
    // Para o mestre preparar a sessão: as anotações que os jogadores escreveram nas fichas, as mais novas primeiro.
    const withNotes = papel === 'mestre' ? mine.filter(item => item.temAnotacoes).sort((x, y) => String(y.anotacoesEm || '').localeCompare(String(x.anotacoesEm || ''))) : [];
    const notesBoxGm = withNotes.length ? box('Anotações dos jogadores', `<ul class="cc-notes-list">${withNotes.map(item => `<li><b>${esc(item.nome || 'Sem nome')}</b><small class="note-status">${item.donoNome ? `de ${esc(item.donoNome)} · ` : ''}${when(item.anotacoesEm)}</small><span>${esc(item.anotacoesTrecho)}${item.anotacoesTrecho.length >= 220 ? '…' : ''}</span><button class="action" type="button" data-cc-open="ficha" data-id="${item.id}">Abrir a ficha</button></li>`).join('')}</ul>`, ' data-cc-notes-gm') : '';
    root.innerHTML = `${papel === 'mestre' ? '<div data-cc-grupo></div>' : ''}${waitingBox}${ordersBox}${papel === 'mestre' ? '<div data-cc-trades-gm></div>' : ''}${notesBoxGm}${who ? box(papel === 'jogador' ? 'Sem campanha' : 'Quem é você', who) : ''}
      ${canCreate ? box(papel === 'mestre' ? (campaign && campaignsOfMe.length > 1 ? `Personagens de ${campaignName}` : 'Todos os personagens') : 'Meus personagens', `${mine.length ? '' : '<p class="note-status">Nenhum personagem ainda.</p>'}<div class="cc-card-grid">${mine.map(card).join('')}${newCard}</div>`) : ''}
      ${others.length ? box('O grupo', `<div class="cc-card-grid">${others.map(publicCard).join('')}</div>`) : ''}
      ${papel === 'mestre' ? box(campaign && campaignsOfMe.length > 1 ? `Códigos dos jogadores de ${campaignName}` : 'Códigos dos jogadores', '<div id="cc-accounts">Carregando…</div>') : ''}`;
    if (papel === 'mestre') renderAccounts(root.querySelector('#cc-accounts'), campaign, campaignsOfMe);
    if (papel === 'mestre') drawGmTrades(root.querySelector('[data-cc-trades-gm]'));
    if (papel === 'mestre') drawGroup(root.querySelector('[data-cc-grupo]'), mine, helpers);

    root.onclick = async event => {
      const open = event.target.closest('[data-cc-open]');
      if (open) return helpers.openPage(open.dataset.ccOpen, { section: open.dataset.id });
      if (await gmTradeClick(event, root.querySelector('[data-cc-trades-gm]'))) return;
      const use = event.target.closest('[data-cc-select]');
      if (use && window.playerAccount) return window.playerAccount.select(use.dataset.ccSelect);
      if (event.target.closest('[data-cc-new]')) {
        const created = await api('api/personagens', { method: 'POST', body: { ...blank(), ...(campaign ? { campanha: campaign.id } : {}) } });
        if (created.status === 201) {
          if (papel === 'jogador' && window.playerAccount) { await window.playerAccount.refresh(); window.playerAccount.select(created.data.personagem.id); }
          return helpers.openPage('criador', { section: created.data.personagem.id });
        }
        return wikiPopup.toast(created.data.erro || 'Não consegui criar o personagem.', { tone: 'bad' });
      }
      // Crossover: o mestre leva o personagem para outra campanha (o dono passa a jogar nela também).
      const move = event.target.closest('[data-cc-move]');
      if (move) {
        const item = characters.find(entry => entry.id === move.dataset.ccMove) || {};
        const options = campaignsOfMe.filter(entry => entry.id !== item.campanha).map(entry => ({ value: entry.id, label: entry.nome }));
        const imported = item.foundry && item.foundry.importado;
        const target = await wikiPopup.choose({ title: 'Mover para outra campanha', label: 'Campanha', options, ok: 'Mover',
          html: `<p>Levar <b>${esc(item.nome || 'Sem nome')}</b> para outra campanha. Ele sai desta lista e passa a aparecer só para os jogadores da campanha nova.</p>${item.donoNome ? `<p class="note-status">${esc(item.donoNome)} passa a jogar na campanha nova também (sem sair desta).</p>` : ''}${imported ? '<p class="note-status">No Foundry, o ator continua no mundo desta campanha. No mundo da campanha nova, <b>Importar da wiki</b> traz a ficha como ela está (veja o aviso lá).</p>' : ''}` });
        if (!target) return;
        const answer = await api(`api/personagens/${item.id}/campanha`, { method: 'POST', body: { campanha: target } });
        if (answer.status !== 200) return wikiPopup.toast(answer.data.erro || 'Não consegui mover.', { tone: 'bad' });
        const destination = (options.find(option => option.value === target) || {}).label || target;
        wikiPopup.toast(`${item.nome || 'Personagem'} agora é de ${destination}.${answer.data.donoEntrou ? ` ${answer.data.donoEntrou} entrou nessa campanha.` : ''}`, { tone: 'ok', ms: 6000 });
        return helpers.openPage('personagens', undefined, 'replace');
      }
      const remove = event.target.closest('[data-cc-delete]');
      if (remove) {
        const item = characters.find(entry => entry.id === remove.dataset.ccDelete) || {};
        const sure = await wikiPopup.confirm({ title: 'Apagar personagem', html: `<p>Apagar <b>${esc(item.nome || 'Sem nome')}</b>? Sai da lista de personagens.</p><p class="note-status">O mestre ainda consegue recuperar o arquivo.</p>`, ok: 'Apagar', danger: true });
        if (!sure) return;
        const answer = await api(`api/personagens/${remove.dataset.ccDelete}`, { method: 'DELETE' });
        if (answer.status !== 200) return wikiPopup.toast(answer.data.erro || 'Não consegui apagar.', { tone: 'bad' });
        wikiPopup.toast(item.nome ? `Personagem ${item.nome} apagado.` : 'Personagem apagado.', { tone: 'ok' });
        if (window.playerAccount) await window.playerAccount.refresh();
        return helpers.openPage('personagens', undefined, 'replace');
      }
    };
    root.onsubmit = async event => {
      if (!event.target.closest('[data-cc-login]')) return;
      event.preventDefault();
      const code = root.querySelector('#cc-code').value.trim();
      const answer = await api('api/entrar', { method: 'POST', body: { codigo: code } });
      // Recarrega: o menu passa a ter as campanhas do jogador (e o que foi publicado nelas).
      if (answer.status === 200) return location.reload();
      root.querySelector('#cc-login-msg').textContent = answer.data.erro || 'Não deu certo.';
    };
  }

  // Quadro do mestre: criar, copiar e revogar códigos. Com mais de uma campanha, mostra os jogadores da campanha
  // escolhida no menu: o código novo já entra nela, e um jogador de outra campanha pode entrar nesta também.
  async function renderAccounts(target, campaign = null, campaignList = []) {
    const answer = await api('api/contas');
    const all = answer.data.contas || [];
    const several = Boolean(campaign) && campaignList.length > 1;
    const accounts = several ? all.filter(account => (account.campanhas || []).includes(campaign.id)) : all;
    const outside = several ? all.filter(account => !(account.campanhas || []).includes(campaign.id)) : [];
    const nameOf = id => (campaignList.find(entry => entry.id === id) || {}).nome || id;
    const elsewhere = account => (account.campanhas || []).filter(id => id !== (campaign && campaign.id));
    target.innerHTML = `${accounts.length ? `<div class="table-wrap dense"><table><thead><tr><th>Jogador</th><th>Código</th>${several ? '<th>Também joga em</th>' : ''}<th>Último acesso</th><th></th></tr></thead><tbody>${accounts.map(account => `<tr><td>${esc(account.nome)}</td><td><code>${esc(account.codigo)}</code></td>${several ? `<td>${esc(elsewhere(account).map(nameOf).join(', ') || '—')}</td>` : ''}<td>${account.ultimoAcesso ? `${when(account.ultimoAcesso)}<br><small class="note-status" title="${esc((account.aparelhos || []).join(', '))}">${(account.aparelhos || []).length} aparelho${(account.aparelhos || []).length === 1 ? '' : 's'}</small>` : '<small class="note-status">ainda não entrou</small>'}</td><td><button class="action" type="button" data-cc-copy="${esc(account.codigo)}">Copiar</button> ${(account.aparelhos || []).length ? `<button class="action" type="button" data-cc-disconnect="${account.id}">Desconectar</button> ` : ''}<button class="action" type="button" data-cc-newcode="${account.id}">Novo código</button> ${several && elsewhere(account).length ? `<button class="action cc-danger" type="button" data-cc-leave="${account.id}">Tirar desta campanha</button>` : `<button class="action cc-danger" type="button" data-cc-revoke="${account.id}">Revogar</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note-status">Nenhum código ainda.</p>'}
      <form class="cc-login" data-cc-account><input id="cc-account-name" placeholder="Nome do jogador" aria-label="Nome do jogador"><button class="action" type="submit">Criar código</button></form>
      ${outside.length ? `<form class="cc-login" data-cc-join><select id="cc-join" aria-label="Jogador de outra campanha">${outside.map(account => `<option value="${account.id}">${esc(account.nome)} (${esc(account.campanhas.map(nameOf).join(', '))})</option>`).join('')}</select><button class="action" type="submit">Adicionar jogador de outra campanha</button></form>` : ''}
      <p class="note-status">Passe o código ao jogador. Ele entra em Campanha → Personagens${several ? ' e vê só as campanhas em que joga; o mesmo código serve para todas' : ''}. Pelo túnel, o link muda a cada sessão; aí ele digita o código de novo.</p>`;
    const setCampaigns = async (account, list) => {
      const saved = await api(`api/contas/${account.id}`, { method: 'PUT', body: { campanhas: list } });
      if (saved.status !== 200) wikiPopup.toast(saved.data.erro || 'Não consegui mudar.', { tone: 'bad' });
      renderAccounts(target, campaign, campaignList);
    };
    target.onclick = async event => {
      // Desconectar: sai de todos os aparelhos (entra de novo com o mesmo código). Novo código: o antigo para de valer.
      const disconnect = event.target.closest('[data-cc-disconnect]');
      const renew = event.target.closest('[data-cc-newcode]');
      if (disconnect || renew) {
        const account = all.find(entry => entry.id === (disconnect || renew).dataset[disconnect ? 'ccDisconnect' : 'ccNewcode']) || {};
        const sure = await wikiPopup.confirm(disconnect
          ? { title: 'Desconectar', html: `<p><b>${esc(account.nome)}</b> sai da wiki em todos os aparelhos. Para voltar, entra de novo com o mesmo código.</p>`, ok: 'Desconectar' }
          : { title: 'Novo código', html: `<p><b>${esc(account.nome)}</b> ganha um código novo, e <code>${esc(account.codigo)}</code> para de valer (todos os aparelhos saem).</p><p class="note-status">Os personagens e as campanhas dele continuam. Passe o código novo a ele.</p>`, ok: 'Trocar o código', danger: true });
        if (!sure) return;
        const answer = await api(`api/contas/${account.id}/${disconnect ? 'desconectar' : 'novo-codigo'}`, { method: 'POST', body: {} });
        if (answer.status !== 200) { wikiPopup.toast(answer.data.erro || 'Não deu certo.', { tone: 'bad' }); return; }
        wikiPopup.toast(disconnect ? `${account.nome} saiu de todos os aparelhos.` : `Código novo de ${account.nome}: ${answer.data.conta.codigo}`, { tone: 'ok', ms: 8000 });
        renderAccounts(target, campaign, campaignList);
        return;
      }
      const leave = event.target.closest('[data-cc-leave]');
      if (leave) {
        const account = accounts.find(entry => entry.id === leave.dataset.ccLeave);
        const sure = await wikiPopup.confirm({ title: 'Tirar desta campanha', html: `<p><b>${esc(account.nome)}</b> deixa de ver ${esc(campaign.name)} (o código continua valendo em ${esc(elsewhere(account).map(nameOf).join(', '))}).</p><p class="note-status">Os personagens dele nesta campanha continuam salvos; ele só perde o acesso a eles.</p>`, ok: 'Tirar', danger: true });
        if (sure) await setCampaigns(account, elsewhere(account));
        return;
      }
      const copy = event.target.closest('[data-cc-copy]');
      if (copy) {
        const account = accounts.find(entry => entry.codigo === copy.dataset.ccCopy) || {};
        try { await navigator.clipboard.writeText(copy.dataset.ccCopy); copy.textContent = 'Copiado'; wikiPopup.toast(`Código de ${account.nome || 'jogador'} copiado.`, { tone: 'ok', ms: 2500 }); }
        catch { wikiPopup.copy({ title: `Código de ${account.nome || 'jogador'}`, message: 'Passe este código ao jogador. Ele entra em Campanha → Personagens.', value: copy.dataset.ccCopy }); }
        return;
      }
      const revoke = event.target.closest('[data-cc-revoke]');
      if (revoke) {
        const account = accounts.find(entry => entry.id === revoke.dataset.ccRevoke) || {};
        const sure = await wikiPopup.confirm({ title: 'Revogar código', html: `<p><b>${esc(account.nome || 'O jogador')}</b> perde o acesso à wiki com o código <code>${esc(account.codigo || '')}</code>.</p><p class="note-status">Os personagens continuam salvos; um código novo devolve o acesso.</p>`, ok: 'Revogar', danger: true });
        if (!sure) return;
        await api(`api/contas/${revoke.dataset.ccRevoke}`, { method: 'DELETE' });
        wikiPopup.toast(`Código de ${account.nome || 'jogador'} revogado.`, { tone: 'ok' });
        renderAccounts(target, campaign, campaignList);
      }
    };
    target.onsubmit = async event => {
      event.preventDefault();
      if (event.target.closest('[data-cc-join]')) {
        const account = outside.find(entry => entry.id === target.querySelector('#cc-join').value);
        if (account) await setCampaigns(account, [...account.campanhas, campaign.id]);
        return;
      }
      const name = target.querySelector('#cc-account-name').value.trim();
      if (!name) return;
      await api('api/contas', { method: 'POST', body: { nome: name, ...(campaign ? { campanhas: [campaign.id] } : {}) } });
      renderAccounts(target, campaign, campaignList);
    };
  }

  // ================= Página: Ficha =================
  // ================= Ficha =================
  // A ficha mostra o mesmo desenho com duas fontes: a criação (antes da importação) ou a mesa (depois, o Foundry manda
  // e o módulo devolve o estado do ator em doc.mesa). sheetModel junta as duas no mesmo formato.
  const SKILL_GROUPS = ['Consciência', 'Corpo', 'Controle', 'Educação', 'Luta', 'Performance', 'Armas à distância', 'Sociais', 'Técnicas'];
  const SPECIAL_GROUP = { Language: 'Educação', Science: 'Educação', 'Martial Arts': 'Luta', 'Play Instrument': 'Performance' };
  const SPECIAL_RE = /^(Language|Science|Martial Arts|Play Instrument) \((.*)\)$/;
  // Nome da perícia na ficha, a partir do nome do Foundry ("Science (Biology)" → "Ciência: biologia").
  function skillLabelOf(doc, name) {
    if (name === 'Local Expert (Your Home)') return doc.casa ? `Especialista Local (${doc.casa})` : skillPt(name);
    if (skillInfo.has(name) && !skillInfo.get(name).especial) return skillPt(name); // Linguagem (Streetslang) é perícia comum
    const special = String(name).match(SPECIAL_RE);
    return special ? specialName(special[1], special[2] === '?' ? '' : special[2]) : skillPt(name);
  }
  const groupOfSkill = name => {
    if (skillInfo.has(name) && skillInfo.get(name).grupo) return skillInfo.get(name).grupo;
    const special = String(name).match(SPECIAL_RE);
    return special ? SPECIAL_GROUP[special[1]] : 'Educação';
  };
  // Ataque: arma de distância com REF, corpo a corpo com DEX (+ o nível da perícia da arma).
  const attackStat = ranged => ranged ? 'REF' : 'DEX';

  // O HP de agora, nas duas fichas: o atual mais recente entre o Foundry e a mesa da wiki (personagem-jogo.js).
  function sheetModel(doc) {
    const model = sheetModelBase(doc);
    const game = window.characterGame;
    const hp = game ? game.hp(doc) : null;
    if (hp) Object.assign(model, { hp, gravemente: Math.ceil(hp.max / 2) });
    const jogo = game && (daWiki(doc) ? { quando: doc.mesa.recebido } : game.jogoValido(doc));
    if (jogo) withTableGame(doc, model, jogo);
    return model;
  }
  // O que a mesa da wiki mudou depois da última ficha do Foundry (doc.jogo): a Humanidade e o EMP, o SP, a Sorte, o
  // dinheiro, o IP, a reputação, as lesões, o pente de cada arma e o uso e a quantidade de cada item.
  function withTableGame(doc, model, jogo) {
    const game = window.characterGame.ficha(doc, { item: id => catalog.get(id) || null, porNome: catalogEntryOf });
    const byId = new Map(game.itens.map(item => [item.id, item]));
    // Os testes (STAT + nível) com os STATs de agora: o EMP pela Humanidade e a penalidade da armadura vestida.
    const created = model.fonte === 'criacao';
    const before = stat => (Number(model.stats[stat]) || 0) - (created && ['REF', 'DEX'].includes(stat) ? model.penalidade : 0);
    const delta = stat => (game.stats[stat] ?? before(stat)) - before(stat);
    for (const skill of model.pericias) skill.base += delta(skill.stat);
    for (const arma of model.armas) arma.base += delta(arma.stat);
    if (created) Object.assign(model, { penalidade: game.penalidade, empMostrada: game.stats.EMP ?? model.empMostrada });
    else model.stats = { ...model.stats, EMP: game.stats.EMP ?? model.stats.EMP };
    if (game.humanidade) model.humanidade = game.humanidade;
    Object.assign(model, {
      sp: { cabeca: game.sp.cabeca.atual, corpo: game.sp.corpo.atual }, spMax: { cabeca: game.sp.cabeca.max, corpo: game.sp.corpo.max },
      sorte: game.sorte, lesoes: game.lesoes, deathSaveMais: game.deathSave, morto: game.morto, jogo: { quando: jogo.quando, extrato: game.extrato }
    });
    for (const field of ['dinheiro', 'ip', 'reputacao']) if (game[field] !== null && game[field] !== undefined) model[field] = game[field];
    for (const arma of model.armas) {
      const item = byId.get(arma.id);
      if (!item) continue;
      arma.uso = item.uso;
      if (item.pente) Object.assign(arma, { pente: `${item.pente.atual}/${item.pente.max}`, municao: item.municao || '' });
    }
    for (const armadura of model.armaduras) { const item = byId.get(armadura.id); if (item) armadura.uso = item.uso; }
    for (const other of model.outros) {
      const item = byId.get(other.id);
      if (!item) continue;
      other.qtd = item.qtd;
      if (other.uso) other.uso = item.uso;
    }
    // O que a loja entregou na mesa da wiki (doc.jogo.compras): as armas com o ataque (STAT + o nível da perícia), as
    // armaduras e o resto no equipamento.
    const known = new Set([...model.armas, ...model.armaduras, ...model.outros].map(item => item.id));
    for (const item of game.itens.filter(entry => entry.compra && !known.has(entry.id))) {
      const cat = catalog.get(item.catalogo) || {};
      if (item.tipo === 'arma' && cat.arma) {
        const stat = attackStat(cat.arma.distancia);
        const nivel = (model.pericias.find(skill => skill.label === skillPt(cat.arma.pericia)) || {}).nivel || 0;
        model.armas.push({ id: item.id, nome: item.nome, qtd: item.qtd, pericia: skillPt(cat.arma.pericia), base: (game.stats[stat] || 0) + nivel, stat, dano: cat.arma.dano, cdt: cat.arma.cdt, maos: cat.arma.maos,
          pente: item.pente ? `${item.pente.atual}/${item.pente.max}` : '', municao: item.municao || '', dentro: [], uso: item.uso });
      } else if (item.tipo === 'armadura' && cat.armadura) {
        model.armaduras.push({ id: item.id, nome: item.nome, cabeca: cat.armadura.cabeca, corpo: cat.armadura.corpo, escudo: cat.armadura.escudo, uso: item.uso });
      } else if (['municao', 'item', 'roupa', 'deck'].includes(item.tipo)) {
        model.outros.push({ id: item.id, nome: item.nome, qtd: item.qtd, uso: item.tipo === 'municao' ? '' : item.uso, roupa: item.tipo === 'roupa' });
      }
    }
  }
  function sheetModelBase(doc) {
    if (temFichaDaMesa(doc)) return tableModel(doc);
    const stats = computeStats(doc);
    const derived = C.derived(stats);
    const hum = humanity(doc, stats);
    const mont = assembly(doc);
    const rows = mont.rows;
    const nameOf = row => row.nome || row.item.nome;
    const skills = finalSkills(doc).filter(skill => skill.nivel > 0);
    const levelOf = name => (skills.find(skill => skill.nome === name) || {}).nivel || 0;
    const penalty = stat => (['REF', 'DEX'].includes(stat) ? mont.penalidade : 0);
    const inside = row => rows.filter(item => item.em === row.uid).map(nameOf);
    const ammoName = uid => { const row = mont.byUid.get(uid); return row ? nameOf(row) : ''; };
    const loose = row => !row.em || row.em === '-';
    return {
      fonte: 'criacao', stats, empMostrada: hum.emp, penalidade: mont.penalidade,
      hp: { atual: derived.hp, max: derived.hp }, gravemente: derived.gravemente, deathSave: derived.deathSave,
      humanidade: { atual: hum.atual, max: hum.max }, sorte: { atual: stats.LUCK || 0, max: stats.LUCK || 0 }, sp: mont.sp,
      andar: derived.andar, correr: derived.correr, dinheiro: Math.max(0, money(doc).saldo), ip: null, reputacao: null, lesoes: [],
      armas: rows.filter(row => row.tipo === 'arma').map(row => {
        const a = row.item.arma;
        const stat = attackStat(a.distancia);
        const loaded = row.municao && row.municao !== '-';
        return { id: row.uid, nome: nameOf(row), qtd: row.qtd, pericia: skillPt(a.pericia), base: (stats[stat] || 0) - penalty(stat) + levelOf(a.pericia), stat, dano: a.dano, cdt: a.cdt, maos: a.maos,
          pente: a.distancia && a.pente ? `${loaded ? a.pente : 0}/${a.pente}` : '', municao: loaded ? ammoName(row.municao) : '', dentro: inside(row), uso: row.uso };
      }),
      armaduras: rows.filter(row => row.tipo === 'armadura').map(row => ({ id: row.uid, nome: nameOf(row), cabeca: row.item.armadura.cabeca, corpo: row.item.armadura.corpo, escudo: row.item.armadura.escudo, uso: row.uso })),
      pericias: skills.map(skill => ({ label: skill.base ? specialName(skill.base, skill.tipo) : skillLabelOf(doc, skill.nome), grupo: skill.base ? SPECIAL_GROUP[skill.base] : groupOfSkill(skill.nome), stat: skill.stat, nivel: skill.nivel, base: skill.nivel + (stats[skill.stat] || 0) - penalty(skill.stat), origem: skill.gratis })),
      decks: rows.filter(row => row.tipo === 'deck').map(row => ({ nome: nameOf(row), ativo: row.uso === 'equipado', dentro: inside(row) })),
      outros: rows.filter(row => ['item', 'municao', 'roupa'].includes(row.tipo) || (['acessorio', 'deckItem'].includes(row.tipo) && loose(row)))
        .map(row => ({ id: row.uid, nome: nameOf(row), qtd: row.qtd, uso: row.tipo === 'municao' ? '' : row.uso, roupa: row.tipo === 'roupa', origem: row.origem })),
      veiculos: roleView(doc, 'nomad') ? motorpool(roleView(doc, 'nomad')).veiculos.map(entry => ({ nome: entry.veiculo.nome, dentro: entry.upgrades.map(item => item.upgrade.nome) })) : []
    };
  }

  // A ficha da mesa: o que o Foundry mandou (nomes e números do Foundry).
  function tableModel(doc) {
    const m = doc.mesa;
    const stats = m.stats || {};
    const level = name => ((m.pericias || []).find(skill => skill.nome === name) || {}).nivel || 0;
    const items = m.itens || [];
    const deckNames = new Set(items.filter(item => item.tipo === 'cyberdeck').flatMap(item => item.dentro || []));
    const weaponInside = new Set(items.filter(item => item.tipo === 'weapon').flatMap(item => item.dentro || []));
    const vehicleInside = new Set(items.filter(item => item.tipo === 'vehicle').flatMap(item => item.dentro || []));
    const uso = item => ({ equipped: 'equipado', carried: 'carregando', owned: 'guardado' })[item.uso] || '';
    const body = Number(stats.BODY) || 0;
    const will = Number(stats.WILL) || 0;
    return {
      fonte: 'mesa', quando: m.quando || m.recebido, stats, empMostrada: stats.EMP, penalidade: 0,
      hp: m.hp || { atual: 0, max: 0 }, gravemente: Math.ceil((m.hp?.max || 0) / 2), deathSave: body,
      humanidade: m.humanidade || { atual: 0, max: 0 }, sorte: m.sorte || { atual: 0, max: 0 }, sp: m.sp || { cabeca: 0, corpo: 0 },
      andar: (Number(stats.MOVE) || 0) * 2, correr: (Number(stats.MOVE) || 0) * 4, dinheiro: m.dinheiro || 0, ip: m.ip ?? null, reputacao: m.reputacao ?? null, lesoes: m.lesoes || [], vontade: will,
      armas: items.filter(item => item.tipo === 'weapon').map(item => {
        const stat = attackStat(item.distancia);
        return { id: `foundry:${item.id}`, nome: item.nome, qtd: 1, pericia: skillPt(item.pericia), base: (Number(stats[stat]) || 0) + level(item.pericia), stat, dano: item.dano, cdt: item.cdt, maos: item.maos,
          pente: item.pente && item.pente.max ? `${item.pente.atual}/${item.pente.max}` : '', municao: item.municao || '', dentro: (item.dentro || []).filter(name => name !== item.municao), uso: uso(item) };
      }),
      armaduras: items.filter(item => item.tipo === 'armor').map(item => ({ id: `foundry:${item.id}`, nome: item.nome, cabeca: item.cabeca, corpo: item.corpo, escudo: 0, uso: uso(item) })),
      pericias: (m.pericias || []).map(skill => ({ label: skillLabelOf(doc, skill.nome), grupo: groupOfSkill(skill.nome), stat: skill.stat, nivel: skill.nivel, base: skill.nivel + (Number(stats[skill.stat]) || 0) })),
      decks: items.filter(item => item.tipo === 'cyberdeck').map(item => ({ nome: item.nome, ativo: item.uso === 'equipped', dentro: item.dentro || [] })),
      outros: items.filter(item => ['gear', 'ammo', 'clothing', 'drug'].includes(item.tipo) || (['program', 'itemUpgrade'].includes(item.tipo) && !deckNames.has(item.nome) && !weaponInside.has(item.nome) && !vehicleInside.has(item.nome)))
        .map(item => ({ id: `foundry:${item.id}`, nome: item.nome, qtd: item.qtd, uso: item.tipo === 'ammo' ? '' : uso(item), roupa: item.tipo === 'clothing' })),
      veiculos: items.filter(item => item.tipo === 'vehicle').map(item => ({ nome: item.nome, dentro: item.dentro || [] }))
    };
  }

  // ---------------- Cyberware: a aba da ficha ----------------
  // No jeito da tela de cyberware do Cyberpunk 2077 (o corpo no meio, os grupos dos dois lados, um quadrado por slot),
  // com os grupos e as regras do RED: cada base tem os slots dela (Neural Link 5, cyberolho 3, Cyberaudio Suite 3,
  // cyberbraço 4, cyberperna 3), e o corpo tem 7 para o cyberware interno, 7 para o externo e 7 para o fashionware.
  // O + de um slot livre abre a loja só com o que serve ali.
  const BODY_TYPES = ['cyberwareInternal', 'cyberwareExternal', 'fashionware'];
  const CYBER_GROUPS = [
    { id: 'neural', nome: 'Neuralware', tipo: 'neuralWare', lado: 'esq', ancora: 'cabeca', slots: 5, vazio: 'Sem Neural Link', base: 'Neural Link', partes: ['neural'] },
    { id: 'olhos', nome: 'Cyberolhos', tipo: 'cyberEye', lado: 'esq', ancora: 'olhos', slots: 3, par: true, vazio: 'Olho natural', base: 'Cyberolho', partes: ['olho-1', 'olho-2'] },
    { id: 'audio', nome: 'Cyberaudio', tipo: 'cyberAudioSuite', lado: 'esq', ancora: 'ouvido', slots: 3, vazio: 'Ouvido natural', base: 'Cyberaudio Suite', partes: ['ouvido'] },
    { id: 'borg', nome: 'Borgware', tipo: 'borgware', lado: 'esq', ancora: 'ombro', slots: 3, vazio: 'Nenhum', base: 'Borgware', partes: ['borg'] },
    { id: 'bracos', nome: 'Cyberbraços', tipo: 'cyberArm', lado: 'esq', ancora: 'braco', slots: 4, par: true, vazio: 'Braço natural', base: 'Cyberbraço', partes: ['braco-1', 'braco-2'] },
    { id: 'interno', nome: 'Cyberware interno', tipo: 'cyberwareInternal', lado: 'dir', ancora: 'peito', corpo: 7, partes: ['interno'] },
    { id: 'externo', nome: 'Cyberware externo', tipo: 'cyberwareExternal', lado: 'dir', ancora: 'pele', corpo: 7, partes: ['pele'] },
    { id: 'moda', nome: 'Fashionware', tipo: 'fashionware', lado: 'dir', ancora: 'moda', corpo: 7, partes: ['moda'] },
    { id: 'pernas', nome: 'Cyberpernas', tipo: 'cyberLeg', lado: 'dir', ancora: 'perna', slots: 3, par: true, vazio: 'Perna natural', base: 'Cyberperna', partes: ['perna-1', 'perna-2'] }
  ];

  // As peças de cyberware, com o lugar de cada uma. Na criação: a montagem (a opção na base que o jogador escolheu).
  // Na mesa: a ficha que o Foundry mandou (o que está instalado em cada base e o que ainda espera o mestre instalar).
  // O Foundry novo manda o tipo e os slots de cada peça; o antigo, só o nome, e aí valem os do catálogo da loja.
  // naturais: a peça única no braço ou na perna natural de um lado (na mesa: dentro da base Meat Arm ou Meat Leg do
  // CORE, ou instalada com o lado e sem base).
  function cyberParts(doc) {
    const out = { bases: [], corpo: [], soltos: [], esperando: [], outros: [], naturais: [] };
    if (temFichaDaMesa(doc)) {
      const items = (doc.mesa.itens || []).filter(item => item.tipo === 'cyberware');
      const piece = item => {
        const entry = catalogItemOf(item);
        const cyber = { ...((entry && entry.cyber) || {}), ...(item.cyber || {}) };
        return { id: item.id || '', uid: item.uid || '', local: localSeguro(item.local, cyber.tipo), localPlanejado: localSeguro(item.localPlanejado, cyber.tipo), nome: item.nome, tipo: cyber.tipo || '', tamanho: cyber.tamanho ?? 1, slots: cyber.slots || 0, info: entry, qtd: Number(item.qtd) || 1, gratis: String(item.uid || '').startsWith('gratis:'), itens: [] };
      };
      // IDs/UIDs preservam opções iguais em bases diferentes. Nomes antigos só servem quando não há ambiguidade.
      const options = items.filter(item => !item.base);
      const bases = items.filter(entry => entry.base);
      for (const item of bases) {
        const base = piece(item);
        const attached = options.filter(child => child.pai?.uid ? item.uid && child.pai.uid === item.uid
          : child.pai?.id ? item.id && child.pai.id === item.id
          : (child.uid && (item.dentroUids || []).includes(child.uid)) || (child.id && (item.dentroIds || []).includes(child.id)));
        for (const name of item.dentro || []) {
          const matches = options.filter(child => child.nome === name && !attached.includes(child) && !child.pai?.uid && !child.pai?.id
            && !bases.some(parent => (child.uid && (parent.dentroUids || []).includes(child.uid)) || (child.id && (parent.dentroIds || []).includes(child.id))));
          if (matches.length === 1 && bases.filter(parent => (parent.dentro || []).includes(name)).length === 1) attached.push(matches[0]);
        }
        base.itens = attached.map(child => ({ ...piece(child), local: base.local }));
        for (const child of attached) options.splice(options.indexOf(child), 1);
        if (item.instalado && CW.baseNatural(item.nome)) out.naturais.push(...base.itens.map(child => ({ ...child, tipo: child.tipo || CW.baseNatural(item.nome) })));
        else (item.instalado ? out.bases : out.esperando).push(base);
      }
      for (const item of options) {
        const option = piece(item);
        if (!item.instalado) out.esperando.push(option);
        else if (option.local && CW.pecaUnica(item.nome, option.tipo)) out.naturais.push(option);
        else (BODY_TYPES.includes(option.tipo) ? out.corpo : out.outros).push(option);
      }
      return out;
    }
    const rows = assembly(doc).rows;
    const piece = row => ({ uid: row.uid, local: row.local, nome: row.nome || row.item.nome, tipo: row.item.cyber.tipo, tamanho: row.item.cyber.tamanho, slots: row.item.cyber.slots, info: row.item, qtd: row.qtd || 1, gratis: row.origem === 'gratis2077', itens: [] });
    for (const row of rows.filter(item => item.tipo === 'cyberBase')) out.bases.push({ ...piece(row), itens: rows.filter(item => item.em === row.uid).map(piece) });
    for (const row of rows.filter(item => item.tipo === 'cyberOpcao')) {
      if (!NEEDS_BASE.includes(row.item.cyber.tipo)) out.corpo.push(piece(row));
      else if (row.natural) out.naturais.push(piece(row));
      else if (!row.em || row.em === '-') out.soltos.push({ ...piece(row), local: '', localPlanejado: row.local });
    }
    // O que a loja entregou na mesa da wiki (doc.jogo.compras): o que espera o mestre instalar e o que ele já instalou
    // (na base da criação, na base comprada ou no corpo), com onde foi e quanto de Humanidade custou.
    const game = window.characterGame;
    const bought = (((game && game.jogoValido(doc)) || {}).compras || []).map(line => ({ ...line, item: line && catalog.get(line.id) })).filter(line => line.uid && line.item && line.item.cyber)
      .map(line => ({ ...line, local: localSeguro(line.local, line.item.cyber.tipo) }));
    const boughtPiece = line => ({ ...piece(line), ...(line.instalado ? { instaladoNa: (game.LUGAR[line.lugar] || {}).onde || '', perdeu: Number(line.perda) || 0 } : {}) });
    for (const line of bought.filter(item => !item.instalado)) out.esperando.push({ ...boughtPiece(line), local: '', localPlanejado: line.local });
    const installed = bought.filter(item => item.instalado);
    for (const line of installed.filter(item => item.item.cyber.base)) out.bases.push({ ...boughtPiece(line), itens: [] });
    for (const line of installed.filter(item => !item.item.cyber.base)) {
      const base = line.em && out.bases.find(item => item.uid === line.em);
      if (base) base.itens.push({ ...boughtPiece(line), local: base.local });
      else if (!NEEDS_BASE.includes(line.item.cyber.tipo)) out.corpo.push(boughtPiece(line));
      else if (line.local && isSinglePiece(line.item)) out.naturais.push(boughtPiece(line));
      else out.outros.push(boughtPiece(line));
    }
    return out;
  }

  // A sigla no quadrado do slot (o nome inteiro fica embaixo e na ficha do implante).
  const SMALL_WORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'em', 'a', 'o', 'para', 'the', 'of']);
  function cyberAbbr(name) {
    const words = String(name).replace(/\([^)]*\)/g, ' ').split(/[^0-9A-Za-zÀ-ÿ]+/).filter(word => word && !SMALL_WORDS.has(word.toLowerCase()));
    if (!words.length) return '•';
    return (words.length === 1 ? words[0].slice(0, 3) : words.slice(0, 3).map(word => word[0]).join('')).toUpperCase();
  }
  // A ficha do implante, que abre embaixo do slot: os números do catálogo e a descrição.
  function cyberDetail(piece, where) {
    const item = piece.info;
    const c = (item && item.cyber) || {};
    const cells = [];
    if (piece.gratis) cells.push(['Humanidade', 'nenhuma (de graça)']);
    else if (c.hl !== undefined) cells.push(['Humanidade', `${c.hl}${c.rolagem && c.rolagem !== '0' ? ` (${c.rolagem})` : ''}`]);
    if (piece.perdeu !== undefined) cells.push(['Instalado', `${piece.instaladoNa ? `${piece.instaladoNa} · ` : ''}Humanidade −${piece.perdeu}`]);
    else if (c.instalacao) cells.push(['Instala', INSTALL_PT[c.instalacao] || c.instalacao]);
    cells.push(piece.slots ? ['Slots', piece.slots] : ['Ocupa', piece.tamanho ? `${piece.tamanho} slot${piece.tamanho > 1 ? 's' : ''}` : 'nenhum slot']);
    if (item && item.preco && !piece.gratis) cells.push(['Preço', eb(item.preco)]);
    return `<p class="cy-ficha-nome"><b>${esc(piece.nome)}</b>${item && item.nome !== piece.nome ? ` <small>${esc(item.nome)}</small>` : ''}</p>
      <p class="cy-ficha-onde">${esc(where)}${piece.localPlanejado && !piece.local ? ` · planejado: ${esc(CW.nome(piece.localPlanejado))}` : ''}</p>
      <div class="cy-nums">${cells.map(([label, value]) => `<div><small>${label}</small><b>${esc(String(value))}</b></div>`).join('')}</div>
      ${item && item.desc ? `<p class="cy-ficha-desc">${esc(item.desc)}</p>` : item ? '' : '<p class="cy-ficha-desc note-status">Fora do catálogo da wiki: veja a descrição na ficha do Foundry.</p>'}`;
  }

  // O corpo do holograma, desenhado aqui (a wiki é pública: nada de arte de terceiros). A metade esquerda da imagem (o
  // lado direito do personagem) em pontos ligados por curvas, espelhada para a direita; cada parte com cyberware acende
  // em ciano, e tocar numa parte leva ao grupo dela. As âncoras são onde chegam as linhas.
  const BODY_W = 260;
  const BODY_H = 560;
  const BODY_NECK = [[120, 86], [119, 104]];
  const BODY_SHOULDER = [[104, 113], [84, 118], [68, 124], [58, 136], [54, 154]];
  const BODY_ARM_OUT = [[52, 178], [49, 204], [45, 228], [41, 252], [38, 274], [36, 290]];
  const BODY_HAND = [[31, 298], [25, 310], [22, 320], [26, 322], [32, 315], [31, 330], [33, 344], [38, 352], [45, 354], [51, 349], [53, 334], [53, 316], [54, 300]];
  const BODY_ARM_IN = [[55, 288], [58, 266], [62, 244], [67, 222], [71, 200], [75, 180], [80, 164]];
  const BODY_SIDE = [[84, 184], [87, 206], [89, 230], [87, 252], [84, 274]];
  const BODY_LEG_OUT = [[82, 298], [84, 330], [88, 364], [92, 392], [91, 414], [89, 438], [92, 466], [97, 492], [98, 506]];
  const BODY_FOOT = [[92, 516], [87, 526], [92, 533], [104, 534], [114, 532], [117, 522], [115, 508]];
  const BODY_LEG_IN = [[114, 484], [115, 450], [117, 414], [119, 384], [122, 348], [126, 316], [130, 298]];
  const BODY_HEAD = 'M130 18C147 18 157 31 157 49C157 66 150 79 141 87C137 90 134 92 130 92C126 92 123 90 119 87C110 79 103 66 103 49C103 31 113 18 130 18Z';
  const BODY_CAP = 'M103.6 46C104 29 115 18 130 18C145 18 156 29 156.4 46C146 51 114 51 103.6 46Z';
  const BODY_EARS = 'M103 44C98 44 97 52 99 59C100 63 102 65 104 64M157 44C162 44 163 52 161 59C160 63 158 65 156 64';
  // Músculos, em curvas da metade esquerda (início, controle, fim): clavícula, deltoide, bíceps, antebraço, serrátil,
  // oblíquo, quadríceps e panturrilha. As articulações: ombro, cotovelo, pulso, quadril, joelho e tornozelo.
  const BODY_MUSCLES = [[104, 116, 90, 117, 76, 126], [70, 130, 60, 142, 62, 164], [61, 172, 64, 190, 68, 206], [50, 226, 48, 250, 46, 274], [92, 196, 100, 206, 103, 224],
    [90, 244, 100, 256, 108, 272], [96, 312, 100, 350, 102, 386], [114, 322, 111, 352, 109, 384], [95, 420, 99, 442, 99, 470], [113, 424, 111, 450, 110, 476]];
  const BODY_JOINTS = [[66, 132], [58, 214], [45, 292], [96, 292], [106, 400], [106, 500]];
  const BODY_FACE = 'M130 61V69Q130 71 132.5 70.5M124.5 78.5Q130 81 135.5 78.5';
  const BODY_ANCHORS = { cabeca: [116, 32], olhos: [120, 56], ouvido: [100, 54], ombro: [66, 128], braco: [44, 240], peito: [144, 172], pele: [168, 236], moda: [206, 244], perna: [166, 420] };
  const mirrorX = points => points.map(([x, y]) => [BODY_W - x, y]);
  // Uma curva suave pelos pontos (Catmull-Rom convertida em Bézier).
  function smoothPath(points, close = true) {
    const p = close ? [points[points.length - 1], ...points, points[0], points[1]] : [points[0], ...points, points[points.length - 1]];
    const r = value => Math.round(value * 10) / 10;
    let d = `M${r(p[1][0])} ${r(p[1][1])}`;
    for (let i = 1; i < p.length - 2; i++) {
      const [a, b, c, e] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
      d += `C${r(b[0] + (c[0] - a[0]) / 6)} ${r(b[1] + (c[1] - a[1]) / 6)} ${r(c[0] - (e[0] - b[0]) / 6)} ${r(c[1] - (e[1] - b[1]) / 6)} ${r(c[0])} ${r(c[1])}`;
    }
    return d + (close ? 'Z' : '');
  }
  const groupOfPart = id => (CYBER_GROUPS.find(group => group.partes.includes(id)) || {}).id || '';
  let bodyCount = 0;
  function bodySvg(lit, label) {
    const n = ++bodyCount;
    const half = [...BODY_NECK, ...BODY_SHOULDER, ...BODY_ARM_OUT, ...BODY_HAND, ...BODY_ARM_IN, ...BODY_SIDE, ...BODY_LEG_OUT, ...BODY_FOOT, ...BODY_LEG_IN];
    const outline = smoothPath([...half, ...mirrorX(half).reverse()]);
    const arm = [[68, 124], [58, 136], [54, 154], ...BODY_ARM_OUT, ...BODY_HAND, ...BODY_ARM_IN, [74, 142]];
    const leg = [[84, 274], ...BODY_LEG_OUT, ...BODY_FOOT, ...BODY_LEG_IN];
    const torsoHalf = [...BODY_NECK, [104, 113], [84, 118], [68, 124], [74, 142], [80, 164], ...BODY_SIDE];
    const torso = [...torsoHalf, [130, 298], ...mirrorX(torsoHalf).reverse()];
    // A parte acesa ganha as linhas do holograma em ciano e o contorno em ciano por cima do vermelho.
    // 'indef': a base sem lado, desenhada na vaga que ocupa, com o contorno tracejado.
    const part = (id, shapes, line = false) => `<g class="cy-parte${line ? ' cy-parte-linha' : ''}${lit[id] ? ' cy-on' : ''}${lit[id] === 'indef' ? ' cy-indef' : ''}" data-cy-parte="${id}" data-cy-ir="${groupOfPart(id)}" fill="${lit[id] && !line ? `url(#cy-scan-c-${n})` : 'none'}">${shapes}</g>`;
    return `<svg viewBox="0 0 ${BODY_W} ${BODY_H}" role="img" aria-label="${esc(label)}" focusable="false">
      <defs>
        <pattern id="cy-scan-${n}" width="6" height="3" patternUnits="userSpaceOnUse"><rect width="6" height="1" fill="currentColor"/></pattern>
        <pattern id="cy-scan-c-${n}" width="6" height="3" patternUnits="userSpaceOnUse"><rect width="6" height="1.2" fill="#00ffd2" fill-opacity=".6"/></pattern>
        <linearGradient id="cy-luz-${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff3158" stop-opacity="0"/><stop offset=".8" stop-color="#ff3158" stop-opacity=".35"/><stop offset="1" stop-color="#ff3158" stop-opacity="0"/></linearGradient>
        <clipPath id="cy-recorte-${n}"><path d="${outline}"/><path d="${BODY_HEAD}"/></clipPath>
        <filter id="cy-brilho-${n}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <ellipse class="cy-chao" cx="130" cy="540" rx="72" ry="8"/><ellipse class="cy-chao" cx="130" cy="540" rx="44" ry="4.5"/>
      <g class="cy-silhueta" fill="url(#cy-scan-${n})"><path d="${outline}"/><path d="${BODY_HEAD}"/></g>
      <g class="cy-contorno" filter="url(#cy-brilho-${n})"><path d="${outline}"/><path d="${BODY_HEAD}"/></g>
      ${part('pele', `<path d="${smoothPath(torso)}"/>`)}
      ${part('braco-1', `<path d="${smoothPath(arm)}"/>`)}${part('braco-2', `<path d="${smoothPath(mirrorX(arm))}"/>`)}
      ${part('perna-1', `<path d="${smoothPath(mirrorX(leg))}"/>`)}${part('perna-2', `<path d="${smoothPath(leg)}"/>`)}
      <g class="cy-regua"><path d="M5 18V534${Array.from({ length: 26 }, (_, i) => `M5 ${18 + i * 20}h${i % 5 ? 4 : 8}`).join('')}"/></g>
      <g class="cy-detalhe"><path d="M108 114Q119 119 130 117Q141 119 152 114M96 140Q110 158 130 154Q150 158 164 140M104 176Q130 186 156 176M106 192Q130 202 154 192M108 208Q130 218 152 208M130 118V270M116 226H144M116 242H144M118 258H142M90 276Q130 302 170 276"/>
        <path d="${BODY_MUSCLES.map(([x1, y1, cx, cy, x2, y2]) => `M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}M${BODY_W - x1} ${y1}Q${BODY_W - cx} ${cy} ${BODY_W - x2} ${y2}`).join('')}"/>
        <ellipse cx="106" cy="400" rx="7" ry="10"/><ellipse cx="154" cy="400" rx="7" ry="10"/><path class="cy-rosto" d="${BODY_FACE}"/></g>
      <g class="cy-juntas">${[...BODY_JOINTS, ...mirrorX(BODY_JOINTS)].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6"/><circle class="cy-junta-anel" cx="${x}" cy="${y}" r="4.2"/>`).join('')}</g>
      ${part('interno', '<ellipse cx="116" cy="172" rx="10" ry="20"/><ellipse cx="144" cy="172" rx="10" ry="20"/><ellipse cx="130" cy="222" rx="14" ry="10"/>')}
      ${part('borg', '<path d="M130 92V292"/><path d="M72 123Q88 113 104 113M188 123Q172 113 156 113"/>', true)}
      ${part('neural', `<path d="${BODY_CAP}"/>`)}
      ${part('olho-1', '<ellipse cx="120" cy="56" rx="4.5" ry="2.6"/>')}${part('olho-2', '<ellipse cx="140" cy="56" rx="4.5" ry="2.6"/>')}
      ${part('ouvido', `<path d="${BODY_EARS}"/>`, true)}
      ${part('moda', '<path d="M204 228l4 13M201 244l4 14M210 240l3 10"/>', true)}
      <g class="cy-scan-faixa" clip-path="url(#cy-recorte-${n})"><rect class="cy-varredura" x="0" y="-40" width="${BODY_W}" height="40" fill="url(#cy-luz-${n})"/></g>
      ${Object.entries(BODY_ANCHORS).map(([id, [x, y]]) => `<circle class="cy-ancora" data-cy-ancora="${id}" cx="${x}" cy="${y}" r="2.6"/>`).join('')}
    </svg>`;
  }

  // A tela inteira: a barra de cima (Humanidade, EMP, implantes, dinheiro), os grupos com os slots, o corpo e, embaixo,
  // o que está sem lugar. Cada peça tem um número; o slot e o nome abrem a mesma ficha (num <template>).
  function cyberScreen(doc, model) {
    const mesa = model.fonte === 'mesa';
    // Em jogo na mesa da wiki (sem o Foundry): a Humanidade e o cyberware são os da mesa.
    const wikiTable = !mesa && Boolean(model.jogo);
    const parts = cyberParts(doc);
    // Uma base de tipo que nenhum grupo tem (um item feito à mão no Foundry) vai, com o que tem dentro, para "Outro cyberware".
    const baseTypes = new Set(CYBER_GROUPS.filter(group => !group.corpo).map(group => group.tipo));
    for (const base of parts.bases.filter(item => !baseTypes.has(item.tipo))) parts.outros.push(base, ...base.itens);
    const fichas = [];
    const card = (piece, where) => { fichas.push(cyberDetail(piece, where)); return fichas.length - 1; };
    const lit = {};
    let installed = 0;
    const panel = '<div class="cy-ficha" data-cy-aberta="" hidden></div>';
    const nameInner = (piece, k) => `<button type="button" class="cy-nome" data-cy-item="${k}">${esc(piece.nome)}${piece.qtd > 1 ? ` ×${piece.qtd}` : ''}${piece.local || piece.localPlanejado ? ` <small class="cy-location">${esc(CW.nome(piece.local || piece.localPlanejado))}${!piece.local ? ' (planejado)' : ''}</small>` : ''}${piece.tamanho ? '' : ' <small>sem slot</small>'}</button>`;
    const nameButton = (piece, k) => `<li>${nameInner(piece, k)}</li>`;
    // O chip do implante: a sigla (o slot que ocupa; sem slot, só a marca) colada ao nome. Os dois abrem a mesma ficha.
    const chip = (piece, k, sigla, over) => `<li class="cy-chip${over ? ' cy-excesso' : ''}">${sigla}${nameInner(piece, k)}</li>`;
    const SHOP_TITLE = 'Abre a Loja da Campanha só com o que serve neste slot';
    // showSlots: a base mostra os slots dela só quando o grupo tem mais de uma (senão a conta do grupo já diz).
    const unitHtml = (group, unit, showSlots) => {
      if (unit.falta) {
        const base = group.base === 'Borgware' ? '' : '1';
        // O braço e a perna natural aceitam uma peça única (Wolvers, Talon Foot…): a peça, ou o + com a loja delas.
        const accepts = Boolean(unit.local) && Boolean(CW.BASES_NATURAIS[group.tipo]);
        const pieces = unit.itens || [];
        const where = `${group.nome} · ${CW.nome(unit.local)} · ${CW.membro(group.tipo)}`;
        const chips = pieces.map((piece, index) => {
          const k = card(piece, where);
          const over = Boolean(index || piece.qtd > 1);
          installed += piece.qtd;
          return chip(piece, k, `<button type="button" class="cy-cheio${over ? ' cy-excesso' : ''}" data-cy-item="${k}" title="${esc(piece.nome)}" aria-label="${esc(piece.nome)}, peça única ${inNaturalLimb(group.tipo)}">${esc(cyberAbbr(piece.nome))}</button>`, over);
        });
        const cells = [];
        if (accepts && !pieces.length) cells.push(`<button type="button" class="cy-slot cy-livre" title="${SHOP_TITLE}" data-cy-loja="${group.tipo}" data-cy-base="0" data-cy-natural="1" data-cy-local="${unit.local}" data-cy-nome="${esc(`Peça única · ${CW.nome(unit.local)}`)}" aria-label="Peça única ${inNaturalLimb(group.tipo)} (${esc(CW.nome(unit.local).toLowerCase())}): ver na loja">+</button>`);
        cells.push(`<button type="button" class="cy-slot cy-livre cy-base" title="Abre a Loja da Campanha com as bases de ${esc(group.base)}" data-cy-loja="${group.tipo}" data-cy-base="${base}" data-cy-local="${unit.local || ''}" data-cy-nome="${esc(unit.local ? `${group.base} · ${CW.nome(unit.local)}` : base ? `Base: ${group.base}` : group.nome)}" aria-label="Comprar ${esc(group.base)}${unit.local ? ` para ${esc(CW.nome(unit.local))}` : ''}">+ ${esc(group.base)}</button>`);
        return `<div class="cy-unit cy-natural" data-cy-holder data-cy-local="${unit.local || ''}"><div class="cy-unit-head">${unit.local ? `<span class="cy-location">${esc(CW.nome(unit.local))}</span>` : ''}<span>${esc(unit.nome)}</span>${accepts ? ' <small>peça única</small>' : ''}</div>
          ${chips.length ? `<ul class="cy-chips">${chips.join('')}</ul>` : ''}<div class="cy-slots">${cells.join('')}</div>${panel}</div>`;
      }
      const where = `${group.nome} · ${unit.corpo ? 'no corpo' : `${unit.local ? CW.nome(unit.local) : group.par ? 'Local não definido' : unit.nome} · ${unit.nome}`}`;
      const chips = [];
      const cells = [];
      let used = 0;
      for (const piece of unit.itens) {
        const k = card(piece, where);
        const size = (piece.tamanho || 0) * piece.qtd;
        const over = size > 0 && used + size > unit.slots;
        installed += piece.qtd;
        chips.push(chip(piece, k, piece.tamanho
          ? `<button type="button" class="cy-cheio${over ? ' cy-excesso' : ''}" style="--t:${piece.tamanho}" data-cy-item="${k}" title="${esc(piece.nome)}" aria-label="${esc(piece.nome)}, ${piece.tamanho} slot${piece.tamanho > 1 ? 's' : ''}">${esc(cyberAbbr(piece.nome))}</button>`
          : `<span class="cy-sigla" aria-hidden="true">${esc(cyberAbbr(piece.nome))}</span>`, over));
        used += size;
      }
      const label = unit.corpo ? group.nome : `Opções de ${group.nome}`;
      for (let free = Math.max(0, unit.slots - used); free > 0; free--) cells.push(`<button type="button" class="cy-slot cy-livre" title="${SHOP_TITLE}" data-cy-loja="${group.tipo}" data-cy-base="0" data-cy-local="${unit.local || ''}" data-cy-em="${esc(unit.base ? parentRef(unit.base) : '')}" data-cy-nome="${esc(unit.local ? `${label} · ${CW.nome(unit.local)}` : label)}" aria-label="Slot livre ${unit.local ? `no ${esc(CW.nome(unit.local).toLowerCase())}` : unit.corpo ? `de ${esc(group.nome)}` : `em ${esc(unit.nome)}`}: ver na loja o que cabe">+</button>`);
      let head = '';
      if (!unit.corpo) {
        installed += 1;
        head = `<div class="cy-unit-head">${group.par ? `<span class="cy-location">${esc(CW.nome(unit.local))}</span>` : ''}<button type="button" class="cy-unit-name" data-cy-item="${card(unit.base, `${where} · base com ${unit.slots} slots`)}">${esc(unit.nome)}</button>${showSlots ? ` <small>${used}/${unit.slots}</small>` : ''}</div>`;
      }
      unit.usados = used;
      return `<div class="cy-unit${group.par && !unit.local ? ' cy-unassigned' : ''}" data-cy-holder data-cy-local="${unit.local || ''}" data-cy-uid="${esc(unit.base ? parentRef(unit.base) : '')}">${head}
        ${chips.length ? `<ul class="cy-chips">${chips.join('')}</ul>` : ''}${cells.length ? `<div class="cy-slots${unit.corpo ? ' cy-slots-grade' : ''}">${cells.join('')}</div>` : ''}
        ${used > unit.slots ? `<p class="cc-warn cy-cheia">Mais do que cabe: ${used} de ${unit.slots} slots.</p>` : ''}${panel}</div>`;
    };
    const groupHtml = group => {
      let units = group.corpo
        ? [{ corpo: true, nome: group.nome, slots: group.corpo, itens: parts.corpo.filter(piece => piece.tipo === group.tipo) }]
        : parts.bases.filter(base => base.tipo === group.tipo).map(base => ({ base, local: base.local, nome: base.nome, slots: base.slots || group.slots, itens: base.itens }));
      const real = group.corpo ? (units[0].itens.length ? 1 : 0) : units.length;
      if (group.par) {
        const shapes = { 'braco-esquerdo': 'braco-2', 'braco-direito': 'braco-1', 'olho-esquerdo': 'olho-2', 'olho-direito': 'olho-1', 'perna-esquerda': 'perna-1', 'perna-direita': 'perna-2' };
        const loose = units.filter(unit => !unit.local);
        const naturals = parts.naturais.filter(piece => piece.tipo === group.tipo);
        units = [...CW.locais(group.tipo).flatMap(local => {
          const installed = units.filter(unit => unit.local === local.id);
          if (installed.length) { lit[shapes[local.id]] = true; return installed; }
          const pieces = naturals.filter(piece => piece.local === local.id);
          // A base sem lado ocupa a vaga de um membro natural (senão o corpo teria três braços) e acende tracejada.
          if (!pieces.length && loose.length) { lit[shapes[local.id]] = 'indef'; return [loose.shift()]; }
          return [{ falta: true, local: local.id, nome: group.vazio, itens: pieces }];
        }), ...loose];
      } else {
        group.partes.forEach(id => { lit[id] = real > 0; });
        if (!group.corpo && !units.length) units.push({ falta: true, nome: group.vazio });
      }
      // Olhos, braços e pernas: o lado esquerdo e o direito lado a lado.
      const html = `${group.par ? '<div class="cy-pair">' : ''}${units.map(unit => unitHtml(group, unit, !group.corpo && real > 1)).join('')}${group.par ? '</div>' : ''}`;
      const counted = units.filter(unit => !unit.falta);
      const count = counted.length ? `${counted.reduce((sum, unit) => sum + unit.usados, 0)}/${counted.reduce((sum, unit) => sum + unit.slots, 0)}` : '—';
      return `<section class="cy-group" data-cy-grupo="${group.id}" data-cy-alvo="${group.ancora}" data-cy-lado="${group.lado}" aria-label="${esc(group.nome)}">
        <h4 class="cy-group-head"><span>${esc(group.nome)}</span><small>${count}</small></h4>${html}</section>`;
    };
    const columns = side => CYBER_GROUPS.filter(group => group.lado === side).map(groupHtml).join('');
    const left = columns('esq');
    const right = columns('dir');
    const chromed = CYBER_GROUPS.filter(group => group.partes.some(id => lit[id])).map(group => group.nome);

    // O que está fora das bases: sem base (criação), esperando o mestre instalar ou sem grupo (mesa).
    const extraLine = (title, pieces, where, note = '', warn = false) => pieces.length
      ? `<div class="cy-holder" data-cy-holder><p class="cy-extra-titulo${warn ? ' cy-alerta' : ''}">${title}</p><ul class="cy-nomes">${pieces.map(piece => nameButton(piece, card(piece, where))).join('')}</ul>${note ? `<p class="note-status">${note}</p>` : ''}${panel}</div>` : '';
    const extras = [
      extraLine('Sem base, fora do corpo', parts.soltos, 'Sem base: fora do corpo', 'Compre a base do mesmo tipo (o + do grupo) ou tire a opção na Montagem, no passo 5 do criador.', true),
      extraLine('Esperando o mestre instalar', parts.esperando, 'Esperando o mestre instalar', `Chegou pela loja sem instalar: o mestre instala pela ${wikiTable ? 'mesa da wiki (a ficha, no painel Fichas)' : 'ficha do Foundry'}, que cobra e rola a Humanidade.`),
      extraLine('Outro cyberware na ficha', parts.outros, 'Cyberware fora dos grupos')
    ].join('');

    const fromTable = mesa || (wikiTable && model.humanidade);
    const hum = fromTable ? model.humanidade : humanity(doc, model.stats);
    const pct = hum.max ? Math.max(0, Math.min(100, Math.round(hum.atual / hum.max * 100))) : 0;
    const psychosis = cyberpsychosis(fromTable ? { max: hum.max, perda: hum.max - hum.atual, atual: hum.atual, emp: Math.floor(hum.atual / 10) } : hum);
    // A barra fica amarela com a Humanidade até 30 e vermelha, pulsando, até 10 (a ficha ainda sem EMP não conta).
    const humState = !hum.max ? '' : hum.atual <= 10 ? ' critico' : hum.atual <= 30 ? ' alerta' : '';
    const source = daWiki(doc) ? 'Na mesa da wiki: o que está instalado agora. O mestre instala pela mesa, que cobra e rola a Humanidade.' : mesa
      ? `Na mesa: o que o Foundry mandou${model.quando ? ` em ${when(model.quando)}` : ''}. O mestre instala e tira pela ficha do Foundry.`
      : wikiTable ? `Na mesa da wiki${model.jogo.quando ? ` (mudou em ${when(model.jogo.quando)})` : ''}: a criação e o que a loja entregou. O mestre instala pela mesa, que cobra e rola a Humanidade.`
      : 'Da criação: é assim que vai para o Foundry. A base de cada opção muda na Montagem, no passo 5 do criador.';
    return `<div class="section cc-box cy-screen" data-toc="Cyberware">
      <div class="cy-top"><h3>Cyberware</h3>
        <div class="cy-hum${humState}"><small>Humanidade</small><b>${hum.atual}<span>/${hum.max}</span></b><div class="cy-bar" aria-hidden="true"><span style="width:${pct}%"></span></div></div>
        <div class="cy-num"><small>EMP</small><b>${esc(String(model.empMostrada ?? '—'))}</b></div>
        <div class="cy-num"><small>Implantes</small><b>${installed}</b></div>
        <div class="cy-num cy-eb"><small>Dinheiro</small><b>${eb(model.dinheiro)}</b></div></div>
      ${psychosis ? `<p class="cc-warn cy-aviso">${esc(psychosis)}</p>` : ''}
      <p class="cy-fonte${mesa || wikiTable ? ' cy-sync' : ''} note-status">${source} Os lados são os do personagem.</p>
      <div class="cy-summary" aria-label="Resumo dos implantes"><span class="cy-summary-item"><b>${installed}</b> instalados</span><span class="cy-summary-item"><b>${parts.esperando.reduce((sum, item) => sum + item.qtd, 0)}</b> aguardando instalação</span><span class="cy-summary-item"><b>${parts.bases.filter(base => CW.locais(base.tipo).length && !base.local).length}</b> bases sem local definido</span></div>
      <div class="cy-legend"><span class="cy-legend-item"><i class="cy-legend-free" aria-hidden="true"></i>Slot livre</span><span class="cy-legend-item"><i class="cy-legend-filled" aria-hidden="true"></i>Ocupado</span><span class="cy-legend-item"><i class="cy-legend-unassigned" aria-hidden="true"></i>Local não definido</span></div>
      <div class="cy-stage">
        <svg class="cy-links" aria-hidden="true"></svg>
        <div class="cy-col cy-col-esq">${left}</div>
        <div class="cy-body"><p class="cy-hud cy-hud-topo" aria-hidden="true"><span>BIOSCAN</span><span>${installed} IMPLANTE${installed === 1 ? '' : 'S'}</span></p>
          ${bodySvg(lit, chromed.length ? `O corpo, com cyberware em: ${chromed.join(', ')}.` : 'O corpo, sem cyberware.')}
          <p class="cy-hud cy-hud-base" aria-hidden="true"><span>CROMO EM ${chromed.length}/${CYBER_GROUPS.length} SISTEMAS</span><span>HUM ${hum.atual}/${hum.max}</span></p></div>
        <div class="cy-col cy-col-dir">${right}</div>
      </div>
      ${extras ? `<div class="cy-extra">${extras}</div>` : ''}
      <p class="cy-dica note-status">Toque num implante para ver a ficha dele. O + abre a Loja da Campanha só com o que serve ali.</p>
      ${fichas.map((html, k) => `<template data-cy-ficha="${k}">${html}</template>`).join('')}
    </div>`;
  }

  // As linhas de cada grupo até a parte do corpo, medidas na tela: mudam com a largura, e a aba escondida não tem
  // tamanho. Um ResizeObserver redesenha quando a aba abre ou a largura muda.
  const cyberStages = new Set();
  const cyberObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(entries => entries.forEach(entry => drawCyberLinks(entry.target))) : null;
  // O corpo acompanha a rolagem (sticky, wiki.css): as linhas são redesenhadas uma vez por quadro enquanto a página rola.
  let cyberScrollFrame = 0;
  if (typeof window.addEventListener === 'function') window.addEventListener('scroll', () => {
    if (cyberScrollFrame || !cyberStages.size) return;
    cyberScrollFrame = requestAnimationFrame(() => { cyberScrollFrame = 0; cyberStages.forEach(stage => drawCyberLinks(stage)); });
  }, { passive: true, capture: true });
  function drawCyberLinks(stage) {
    const svg = stage.querySelector('.cy-links');
    const body = stage.querySelector('.cy-body');
    if (!svg || !body || !stage.isConnected) return;
    const box = stage.getBoundingClientRect();
    if (!box.width || getComputedStyle(svg).display === 'none') { svg.innerHTML = ''; return; }
    const bodyBox = body.getBoundingClientRect();
    const round = value => Math.round(value * 10) / 10;
    svg.setAttribute('viewBox', `0 0 ${round(box.width)} ${round(box.height)}`);
    svg.innerHTML = [...stage.querySelectorAll('[data-cy-grupo]')].map(group => {
      const anchor = stage.querySelector(`[data-cy-ancora="${group.dataset.cyAlvo}"]`);
      const head = group.querySelector('.cy-group-head');
      if (!anchor || !head) return '';
      const h = head.getBoundingClientRect();
      const a = anchor.getBoundingClientRect();
      const left = group.dataset.cyLado === 'esq';
      const y = h.bottom - box.top;
      const edge = (left ? bodyBox.left : bodyBox.right) - box.left;
      return `<path data-cy-linha="${group.dataset.cyGrupo}" d="M${round((left ? h.right : h.left) - box.left)} ${round(y)}H${round(edge)}L${round(a.left + a.width / 2 - box.left)} ${round(a.top + a.height / 2 - box.top)}"/>`;
    }).join('');
  }
  // Liga as telas novas (a ficha redesenha a cada 30 segundos na mesa): as linhas e o destaque do grupo sob o mouse.
  function wireCyber(root) {
    for (const stage of [...cyberStages]) if (!stage.isConnected) { if (cyberObserver) cyberObserver.unobserve(stage); cyberStages.delete(stage); }
    for (const stage of root.querySelectorAll('.cy-stage')) {
      if (cyberStages.has(stage)) continue;
      cyberStages.add(stage);
      // O grupo sob o mouse (ou o da parte do corpo sob o mouse) acende com a linha, a âncora e as partes dele.
      const focus = target => {
        const bodyPart = target && target.closest ? target.closest('[data-cy-ir]') : null;
        const group = bodyPart ? stage.querySelector(`[data-cy-grupo="${bodyPart.dataset.cyIr}"]`) : target && target.closest ? target.closest('[data-cy-grupo]') : null;
        const id = group ? group.dataset.cyGrupo : '';
        if ((stage.dataset.foco || '') === id) return;
        stage.dataset.foco = id;
        stage.querySelectorAll('.cy-foco').forEach(item => item.classList.remove('cy-foco'));
        if (!group) return;
        group.classList.add('cy-foco');
        for (const item of stage.querySelectorAll(`[data-cy-linha="${id}"], [data-cy-ancora="${group.dataset.cyAlvo}"], [data-cy-ir="${id}"]`)) item.classList.add('cy-foco');
      };
      stage.addEventListener('pointerover', event => focus(event.target));
      stage.addEventListener('focusin', event => focus(event.target));
      stage.addEventListener('pointerleave', () => focus(null));
      if (cyberObserver) cyberObserver.observe(stage); else drawCyberLinks(stage);
    }
  }
  // Toque num slot ou num nome: a ficha do implante abre embaixo (toque de novo fecha). O +: a loja do slot.
  function cyberClick(event, openShop) {
    const screen = event.target.closest('.cy-screen');
    if (!screen) return false;
    // Uma parte do corpo: rola até o grupo dela, que pisca para mostrar onde está.
    const bodyPart = event.target.closest('[data-cy-ir]');
    if (bodyPart) {
      const group = screen.querySelector(`[data-cy-grupo="${bodyPart.dataset.cyIr}"]`);
      if (!group) return true;
      group.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      group.classList.remove('cy-chamado');
      void group.offsetWidth;
      group.classList.add('cy-chamado');
      return true;
    }
    const item = event.target.closest('[data-cy-item]');
    if (item) {
      const place = item.closest('[data-cy-holder]');
      const panel = place && place.querySelector('.cy-ficha');
      const template = screen.querySelector(`template[data-cy-ficha="${item.dataset.cyItem}"]`);
      if (!panel || !template) return true;
      const closing = !panel.hidden && panel.dataset.cyAberta === item.dataset.cyItem;
      screen.querySelectorAll('.cy-ficha').forEach(other => { other.hidden = true; other.dataset.cyAberta = ''; });
      screen.querySelectorAll('.cy-sel').forEach(other => other.classList.remove('cy-sel'));
      if (closing) return true;
      panel.innerHTML = template.innerHTML;
      panel.dataset.cyAberta = item.dataset.cyItem;
      panel.hidden = false;
      place.querySelectorAll(`[data-cy-item="${item.dataset.cyItem}"]`).forEach(other => other.classList.add('cy-sel'));
      return true;
    }
    const shop = event.target.closest('[data-cy-loja]');
    if (!shop) return false;
    const base = shop.dataset.cyBase;
    openShop({ tipo: shop.dataset.cyLoja, base: base === '1' ? true : base === '0' ? false : undefined, nome: shop.dataset.cyNome || '', ...(shop.dataset.cyLocal ? { local: shop.dataset.cyLocal } : {}), ...(shop.dataset.cyEm ? { em: shop.dataset.cyEm } : {}), ...(shop.dataset.cyNatural ? { natural: true } : {}) });
    return true;
  }

  // ---------------- Arsenal: a bancada de cada arma ----------------
  // No jeito da aba Cyberware (o C70; o esboço "Bancada da arma" de 2026-11-24, aprovado pelo usuário): a arma em holograma
  // no meio, os acessórios em volta (no trilho, no pente, no cano), as modificações e o defeito embaixo, o teto do ataque e
  // a história da arma (o diário do C69). Uma peça ou um + mostra, ao lado, o que ela faz ou o que cabe no slot. O modelo
  // vem do personagem-bancada.js: pela ficha da mesa (o Foundry 14 manda a bancada pronta) ou pela criação (a montagem).
  const BENCH = window.characterBench;
  // A vitrine do Night Market e o teto da campanha (o C72): loja-vitrine.js.
  const SV = window.shopShowcase;
  const diaBr = dia => (/^\d{4}-\d{2}-\d{2}$/.test(String(dia || '')) ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : '');
  const benchState = { arma: null, sel: null };
  const SEM_ARSENAL = /^(martialArts|unarmed)$/;
  const benchMods = () => (window.systemModificacoes && window.systemModificacoes.data.mods) || [];
  // O teto da campanha no pedido (o C72, só avisa): a modificação de ataque e as armas da ficha onde ela passaria dele. Na
  // loja do personagem e nos "Pedidos da campanha" do mestre (o C100). Devolve os avisos, sem repetir.
  function tetoDoPedido(doc, pedido, rules = shopRules) {
    if (!SV || !BENCH || !doc) return [];
    const mods = benchMods();
    const armas = benchModels(doc).map(model => ({ nome: model.apelido || model.modelo, melhor: model.teto ? model.teto.melhor : 0 }));
    const avisos = (pedido.itens || []).map(linha => mods.find(mod => `mods-armas:${mod.id}` === linha.id)).filter(Boolean)
      .map(mod => SV.avisoNoPedido(BENCH.ehDeAtaque(mod), armas, rules)).filter(Boolean);
    return [...new Set(avisos)];
  }
  const temModDeAtaque = pedido => Boolean(BENCH) && (pedido.itens || []).some(linha => benchMods().some(mod => `mods-armas:${mod.id}` === linha.id && BENCH.ehDeAtaque(mod)));
  function benchModels(doc) {
    if (!BENCH) return [];
    if (temFichaDaMesa(doc)) {
      // O Foundry 14 manda a bancada de toda arma que tem uma (não a Briga nem as Artes Marciais); a ficha do 12 não manda.
      const v14 = Number(doc.mesa.geracao) === 14;
      const lines = (doc.mesa.itens || []).filter(item => item && item.tipo === 'weapon' && (!v14 || item.bancada));
      return lines.map(line => BENCH.daMesa({ ...line, catalogo: line.catalogo || (catalogEntryOf(line.nome) || {}).id || '' }, { mods: benchMods(), catalogo: id => catalog.get(id) || null }))
        .filter(model => !SEM_ARSENAL.test(model.tipo));
    }
    const rows = assembly(doc).rows;
    return rows.filter(row => row.tipo === 'arma' && !SEM_ARSENAL.test((row.item.arma || {}).tipo || '')).map(row => BENCH.daCriacao({ uid: row.uid, nome: row.nome || row.item.nome, item: row.item },
      rows.filter(item => item.em === row.uid && item.tipo === 'acessorio').map(acc => ({ uid: acc.uid, nome: acc.nome || acc.item.nome, item: acc.item }))));
  }

  // O holograma de cada silhueta (no quadro de 800 × 360 da bancada; a arma no grupo deslocado em 140, 50): o corpo, as
  // partes que acendem com a peça instalada e a linha de cada posição até a peça.
  const HOLO = {
    pistola: {
      corpo: '<path d="M70 62 H462 L470 70 V108 H70 Z"/><rect x="470" y="78" width="36" height="20"/><path d="M70 66 L54 58 L50 72 L70 80"/><path d="M100 108 H436 V126 H100 Z"/><path d="M120 126 H218 L200 244 H96 Z"/>',
      detalhe: '<rect x="438" y="54" width="10" height="8"/><rect x="84" y="54" width="12" height="8"/><rect x="240" y="72" width="70" height="18"/><path d="M104 70 V100 M112 70 V100 M120 70 V100 M128 70 V100 M136 70 V100"/><path d="M126 150 H206 M122 170 H203 M118 190 H200 M114 210 H197"/>',
      contorno: '<path d="M224 126 V160 Q224 176 240 176 H290 Q304 176 304 160 V126"/><path d="M262 128 Q272 146 258 162"/>',
      partes: { trilho: '<path d="M250 62 V52 H330 V62"/>', pente: '<path d="M96 244 H200 V266 H94 Z"/>', cano: '<rect x="506" y="80" width="10" height="16"/>' },
      linhas: { trilho: 'M430 64 V100', cano: 'M651 208 V140', pente: 'M372 306 H342' }
    },
    longa: {
      corpo: '<path d="M10 120 L110 100 V150 L30 170 Z"/><path d="M110 90 H340 V150 H110 Z"/><path d="M340 100 H440 V140 H340 Z"/><path d="M440 108 H505 V122 H440 Z"/><path d="M170 150 L200 150 L190 215 L160 215 Z"/>',
      detalhe: '<path d="M130 100 H320 M130 140 H320"/><path d="M350 110 H430 M350 130 H430"/><rect x="250" y="104" width="50" height="14"/>',
      contorno: '<path d="M200 150 V180 Q200 192 212 192 H236"/>',
      partes: { trilho: '<path d="M180 90 V80 H300 V90"/>', pente: '<path d="M240 150 H285 L290 225 H250 Z"/>', cano: '<rect x="505" y="104" width="14" height="22"/>' },
      linhas: { trilho: 'M430 64 V100 L380 130', cano: 'M660 208 V185 L652 165', pente: 'M372 306 H420 L410 275' }
    },
    branca: {
      corpo: '<path d="M120 120 L480 100 L510 115 L480 130 L120 135 Z"/><path d="M110 85 H125 V165 H110 Z"/><path d="M20 112 H110 V140 H20 Z"/><path d="M8 108 H20 V144 H8 Z"/>',
      detalhe: '<path d="M140 126 L470 112"/><path d="M30 118 V134 M45 118 V134 M60 118 V134 M75 118 V134 M90 118 V134"/>',
      contorno: '',
      partes: { trilho: '', pente: '', cano: '' },
      linhas: { trilho: 'M430 64 V100 L440 160', cano: 'M651 208 V170 L645 165', pente: 'M372 306 H210 L200 190' }
    }
  };
  const ar = (cls, html) => `<div class="${cls}">${html}</div>`;
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  function benchSelected(model) {
    const sel = benchState.sel;
    if (sel && sel.startsWith('livre:')) {
      const livre = sel.slice(6);
      if ([...model.lugares.map(l => l.livre), ...model.livresDeModificacao].includes(livre)) return { livre };
    }
    const peca = sel && sel.startsWith('peca:') ? model.pecas.find(item => item.id === sel.slice(5)) : null;
    if (peca) return { peca };
    const primeira = model.deModificacao[0] || (model.lugares.find(l => l.peca) || {}).peca || model.defeito;
    if (primeira) return { peca: primeira };
    const livre = model.lugares.find(l => l.livre) || null;
    return livre ? { livre: livre.livre } : model.livresDeModificacao.length ? { livre: model.livresDeModificacao[0] } : {};
  }
  const benchKey = escolha => (escolha.peca ? `peca:${escolha.peca.id}` : escolha.livre ? `livre:${escolha.livre}` : '');

  function benchChip(peca, foco, extra = '') {
    const defeito = peca.tipo === 'defeito';
    return `<button type="button" class="ar-chip${defeito ? ' ar-defeito' : ''}${foco ? ' ar-foco' : ''}" data-ar-sel="peca:${esc(peca.id)}" aria-pressed="${foco}"><span class="ar-sigla">${esc(peca.sigla)}</span><span class="ar-nome">${extra ? `<small>${esc(extra)}</small>` : ''}<span>${esc(peca.nome)}</span></span></button>`;
  }
  const benchFree = (key, foco, rotulo, nota) => `<button type="button" class="ar-livre-slot${foco ? ' ar-foco' : ''}" data-ar-sel="livre:${esc(key)}" aria-pressed="${foco}"><span class="ar-mais" aria-hidden="true">+</span><span class="ar-nome"><small>${esc(nota)}</small><span>${esc(rotulo)}</span></span></button>`;

  // A ficha ao lado: a peça escolhida, ou o que cabe no slot livre (com o botão da loja).
  function benchDetail(model, escolha) {
    const mesa = model.fonte === 'mesa';
    const mods = benchMods();
    const porId = new Map(mods.map(mod => [mod.id, mod]));
    const grupos = (window.systemModificacoes && window.systemModificacoes.grupos) || {};
    const nums = pares => `<div class="ar-nums">${pares.map(([rotulo, valor]) => `<div><small>${rotulo}</small><b>${esc(valor)}</b></div>`).join('')}</div>`;
    if (escolha.peca) {
      const peca = escolha.peca;
      const mod = peca.mod ? porId.get(peca.mod) : null;
      const onde = peca.tipo === 'acessorio' ? `Acessório · ${(model.lugares.find(l => l.peca === peca) || {}).nomeDaPosicao || 'na arma'}`
        : peca.tipo === 'defeito' ? 'Defeito · sorteado' : `Modificação · ${grupos[peca.grupo] || 'regra da casa'}`;
      const slot = peca.tipo === 'acessorio' ? plural(peca.tamanho, 'slot de acessório', 'slots de acessório') : peca.tipo === 'defeito' ? 'nenhum: dá +1' : plural(peca.tamanho, 'slot de modificação', 'slots de modificação');
      const tirar = peca.tipo === 'acessorio' ? (mesa ? 'pela ficha da arma no Foundry' : 'pela Montagem (Editar)') : peca.tipo === 'defeito' ? 'só o mestre' : 'só o mestre; ela se destrói';
      const cat = peca.catalogo ? catalog.get(peca.catalogo) : null;
      const texto = mod ? mod.texto : (cat && (strip(cat.desc) || cat.resumo)) || peca.texto || '';
      const regra = peca.tipo === 'acessorio' ? 'Acessório do livro: sai sem perder nada.' : peca.tipo === 'defeito' ? 'Um defeito por arma: é o preço do slot de modificação a mais.' : 'Permanente: não sai da arma nem passa para outra.';
      return `<p class="ar-ficha-nome">${esc(peca.nome)}</p><p class="ar-ficha-onde">${esc(onde)}</p>${nums([['Slot', slot], ['Para tirar', tirar]])}
        ${texto ? `<p class="ar-ficha-desc">${esc(texto)}</p>` : ''}<p class="ar-ficha-regra">${regra}</p>`;
    }
    if (escolha.livre) {
      const tipo = escolha.livre.startsWith('modificacao') ? 'modificacao' : 'acessorio';
      const { cabem, naoCabem } = BENCH.cabeNoSlot(model, tipo, { mods, loja: shop.itens });
      const linha = (item, ok) => `<li class="${ok ? 'ar-cabe' : 'ar-nao-cabe'}"><span><b>${esc(item.nome)}</b><small>${esc(item.nota)}</small></span><em>${ok ? 'cabe' : 'não cabe'}</em></li>`;
      const onde = tipo === 'modificacao' ? `Modificação · ${plural(model.modificacoes.total - model.modificacoes.usados, 'slot livre', 'slots livres')}` : `Acessório · ${(model.lugares.find(l => l.livre === escolha.livre) || {}).nomeDaPosicao || 'na arma'}`;
      const como = tipo === 'modificacao'
        ? (mesa ? 'Quem instala é o Tech (ou o mestre), na mesa. Comprada na loja, ela chega solta no Foundry.' : 'As modificações entram na mesa, pelo Tech: compre na loja, e ela chega solta no Foundry.')
        : (mesa ? 'Comprado na loja, o acessório chega solto no Foundry e entra na arma pela ficha dela.' : 'Compre na loja; a Montagem (Editar) põe o acessório na arma.');
      return `<p class="ar-ficha-nome">${tipo === 'modificacao' ? 'Slot livre de modificação' : 'Slot livre de acessório'}</p><p class="ar-ficha-onde">${esc(onde)}</p>
        <p class="ar-ficha-desc">${como}</p>
        ${cabem.length ? `<ul class="ar-lista">${cabem.map(item => linha(item, true)).join('')}</ul>` : '<p class="note-status">Nada da loja cabe neste slot.</p>'}
        ${naoCabem.length ? `<details class="ar-mais-lista"><summary>${plural(naoCabem.length, 'que não cabe', 'que não cabem')}</summary><ul class="ar-lista">${naoCabem.map(item => linha(item, false)).join('')}</ul></details>` : ''}
        <p><button type="button" class="action ghost" data-ar-loja="${tipo === 'modificacao' ? 'modificacoes' : 'acessorios'}">Abrir na loja</button></p>`;
    }
    return '<p class="note-status">Esta arma não tem slots de acessório nem de modificação.</p>';
  }

  function arsenalScreen(doc) {
    const models = benchModels(doc);
    if (!models.length) return '<div class="section cc-box" data-toc="Arsenal"><h3>Arsenal</h3><p class="note-status">Nenhuma arma.</p></div>';
    const model = models.find(item => item.id === benchState.arma) || models[0];
    benchState.arma = model.id;
    const escolha = benchSelected(model);
    const chave = benchKey(escolha);
    const foco = key => key === chave;
    const id = model.identidade || null;
    const titulo = model.apelido ? `${esc(model.apelido)} <span>· ${esc(model.modelo)}</span>` : esc(model.modelo);
    const barra = (usados, total, cls = '') => `<div class="ar-bar${cls}" aria-hidden="true"><span style="width:${total ? Math.round(Math.min(1, usados / total) * 100) : 0}%"></span></div>`;
    const caixa = (rotulo, valor, extra = '', cls = '') => `<div class="ar-num${cls}"><small>${rotulo}</small><b>${valor}</b>${extra}</div>`;
    const teto = model.teto;
    const top = `<div class="ar-top"><h3>${titulo}${model.quebra ? ` <small class="ar-quebra cc-bad" data-ar-quebra>${esc(model.quebra)}</small>` : ''}</h3>
      ${caixa('Arma', esc(`${model.dano} · CDT ${model.cdt}`), `<small class="ar-sub">${{ pistola: 'Pistola', longa: 'Arma longa', branca: 'Arma branca' }[model.silhueta]}</small>`)}
      ${caixa('Acessórios', `${model.acessorios.usados} <span>/ ${model.acessorios.total}</span>`, barra(model.acessorios.usados, model.acessorios.total))}
      ${caixa('Modificações', `${model.modificacoes.usados} <span>/ ${model.modificacoes.total}</span>`, barra(model.modificacoes.usados, model.modificacoes.total))}
      ${caixa('Defeito', `${model.defeito ? 1 : 0} <span>/ 1</span>`, `<small class="ar-sub">${model.defeito ? '+1 slot de modificação' : 'nenhum'}</small>`, model.defeito ? ' ar-num-defeito' : '')}
      ${teto ? caixa('Teto na rolagem', `+${teto.melhor} <span>/ +${teto.maximo}</span>`, barra(teto.melhor, teto.maximo, ' ar-bar-teto'), ' ar-num-teto') : caixa('Teto na rolagem', '—', `<small class="ar-sub">${model.fonte === 'mesa' ? 'sem a conta da mesa' : 'a conta vem da mesa'}</small>`, ' ar-num-teto')}</div>`;
    const fonte = model.fonte === 'mesa'
      ? model.semBancada ? '<p class="ar-fonte">A ficha do Foundry 12 não traz a bancada: ela aparece quando o Foundry 14 mandar a ficha.</p>'
        : `<p class="ar-fonte ar-sync">Da ficha do Foundry${id && id.dono ? ` · dono: ${esc(id.dono)}` : ''}${teto && (teto.fixos.length || teto.situacionais.length) ? ` · ${esc([...teto.fixos.map(p => `${p.rotulo} +${p.valor}`), ...teto.situacionais.map(p => `${p.rotulo} +${p.valor}`)].join(' · '))}` : ''}</p>`
      : '<p class="ar-fonte">Da criação: os acessórios da Montagem. As modificações entram na mesa, pelo Tech.</p>';
    const holo = HOLO[model.silhueta] || HOLO.longa;
    const ocupada = posicao => model.lugares.some(l => l.posicao === posicao && l.peca);
    const partes = Object.entries(holo.partes).filter(([, svg]) => svg).map(([posicao, svg]) => `<g class="ar-parte${ocupada(posicao) ? ' ar-on' : ''}${model.lugares.some(l => l.posicao === posicao && foco(l.peca ? `peca:${l.peca.id}` : `livre:${l.livre}`)) ? ' ar-foco' : ''}">${svg}</g>`).join('');
    const linhas = model.lugares.map(l => `<path class="ar-linha${foco(l.peca ? `peca:${l.peca.id}` : `livre:${l.livre}`) ? ' ar-foco' : ''}" d="${holo.linhas[l.posicao]}"/>`).join('');
    const chamadas = model.lugares.map(l => `<div class="ar-chamada ar-pos-${l.posicao}">${l.peca ? benchChip(l.peca, foco(`peca:${l.peca.id}`), l.nomeDaPosicao) : benchFree(l.livre, foco(`livre:${l.livre}`), 'Slot livre', l.nomeDaPosicao)}</div>`).join('');
    const stage = `<div class="ar-stage">
      <p class="ar-hud ar-hud-topo"><span>${esc(model.modelo)}</span><span>${model.acessorios.total ? `acessórios ${model.acessorios.usados}/${model.acessorios.total}` : 'sem slots de acessório'}</span></p>
      <svg class="ar-holo" viewBox="0 0 800 360" aria-hidden="true" focusable="false"><g transform="translate(140 50)"><g class="ar-silhueta">${holo.corpo}</g><g class="ar-detalhe">${holo.detalhe}</g><g class="ar-contorno">${holo.contorno}</g>${partes}<path class="ar-chao" d="M-110 252 H630"/></g>${linhas}</svg>
      ${chamadas}
      <p class="ar-hud ar-hud-base"><span>${esc(`${model.dano} · CDT ${model.cdt}`)}</span><span>${id && id.dono ? esc(id.dono) : model.fonte === 'mesa' ? 'na mesa' : 'na criação'}</span></p></div>`;
    const grupo = (titulo2, conta, corpo) => `<div class="ar-group"><div class="ar-group-head"><span>${titulo2}</span><small>${conta}</small></div>${corpo}</div>`;
    const modsHtml = model.deModificacao.map(peca => benchChip(peca, foco(`peca:${peca.id}`), (window.systemModificacoes && window.systemModificacoes.grupos[peca.grupo]) || '')).join('')
      + model.livresDeModificacao.map((key, i) => benchFree(key, foco(`livre:${key}`), 'Slot livre', model.defeito && i === model.livresDeModificacao.length - 1 ? 'veio do defeito' : 'modificação')).join('');
    const grupos = `<div class="ar-grupos">
      ${grupo('Modificações · permanentes, só o mestre tira', `${model.modificacoes.usados}/${model.modificacoes.total}`, modsHtml || '<p class="note-status">Sem slots de modificação.</p>')}
      ${grupo('Defeito · sorteado', `${model.defeito ? 1 : 0}/1`, model.defeito ? benchChip(model.defeito, foco(`peca:${model.defeito.id}`)) : '<p class="note-status">Nenhum. O defeito é sorteado pelo mestre e dá um slot de modificação a mais.</p>')}</div>`;
    const historia = id ? `<div class="ar-historia"><div class="ar-contas">${[['abates', id.abates], ['críticos', id.criticos], ['sessões', id.sessoes]].map(([rotulo, valor]) => `<div><b>${Number(valor) || 0}</b>${rotulo}</div>`).join('')}</div>
        ${id.frase ? `<p class="ar-frase">"${esc(id.frase)}"</p>` : ''}
        ${BENCH.diario(id, 5).length ? `<ul class="ar-diario">${BENCH.diario(id, 5).map(linha => `<li>${esc(linha)}</li>`).join('')}</ul>` : ''}</div>`
      : model.fonte === 'mesa' ? '' : '<p class="note-status ar-historia">O nome próprio e o diário da arma nascem na mesa (a aba História da ficha da arma, no Foundry).</p>';
    const escolhas = models.length > 1 ? `<div class="ar-armas" role="group" aria-label="Armas">${models.map(item => `<button type="button" class="map-filter${item.id === model.id ? ' active' : ''}" data-ar-arma="${esc(item.id)}" aria-pressed="${item.id === model.id}">${esc(item.apelido ? `${item.apelido} · ${item.modelo}` : item.modelo)}</button>`).join('')}</div>` : '';
    // O teto da campanha (o C72): só avisa.
    const tetoAvisos = SV ? SV.avisosDoTeto(model, shopRules).map(texto => `<p class="ar-fonte ar-teto-aviso cc-bad" data-ar-teto>${esc(texto)}</p>`).join('') : '';
    return `<div class="section cc-box ar-screen" data-toc="Arsenal">${escolhas}${top}${fonte}${tetoAvisos}
      <div class="ar-corpo"><div class="ar-bancada">${stage}${grupos}</div>
        <div class="ar-lado"><div class="ar-ficha">${benchDetail(model, escolha)}</div>${historia}</div></div>
      <p class="ar-dica">Clique numa peça ou num + para ver o que ela faz ou o que cabe no slot. Os acessórios são do livro e trocáveis; as modificações são a regra da casa (Catálogos, Modificações de armas).</p></div>`;
  }

  // Os cliques da bancada: a arma, a peça ou o slot, e a loja. Devolve true quando o clique era dela.
  function benchClick(event, root, doc, openShop) {
    const arma = event.target.closest('[data-ar-arma]');
    const sel = event.target.closest('[data-ar-sel]');
    const loja = event.target.closest('[data-ar-loja]');
    if (loja) { openShop(loja.dataset.arLoja); return true; }
    if (!arma && !sel) return false;
    if (arma) { benchState.arma = arma.dataset.arArma; benchState.sel = null; }
    if (sel) benchState.sel = sel.dataset.arSel;
    const part = root.querySelector('[data-cc-part="arsenal"]');
    if (part) part.innerHTML = arsenalScreen(doc);
    return true;
  }

  function sheetHtml(doc) {
    const model = sheetModel(doc);
    const mesa = model.fonte === 'mesa';
    const lp = lifepathTexts(doc);
    const lpRows = [...lifepathFields.map(([, label, field]) => [label, lp[field]]), ['Amigos', lp.friends], ['Inimigos', lp.enemies], ['Amores trágicos', lp.tragicLoveAffairs], ['Lifepath da Role', lp.roleLifepath]].filter(([, text]) => text);
    const vital = (label, value, extra = '', bad = false) => `<div class="cc-vital${bad ? ' cc-vital-bad' : ''}"><span>${label} </span><b>${value}</b>${extra}</div>`;
    const usoTag = uso => uso && uso !== 'equipado' && USOS[uso] ? ` <small class="cc-mount-note">${USOS[uso].toLowerCase()}</small>` : '';
    const names = list => list.map(name => esc(name)).join(', ');
    const statCell = stat => `<div class="cc-stat"><span>${stat}</span><b>${stat === 'EMP' && !mesa && model.empMostrada !== model.stats.EMP ? `${model.empMostrada}<small>/${model.stats.EMP}</small>` : model.stats[stat] || '—'}</b></div>`;
    const hurt = model.hp.atual < model.hp.max;
    const roleEntries = mesa ? R.listaMesa(doc) : R.resultados(doc, C).map(entry => ({ ...entry, habilidades: entry.habilidades.map(item => [item.nome, item.rank]) }));
    const source = model.jogo
      ? `<p class="cc-source cc-ok">Na mesa da wiki${mesa && !daWiki(doc) ? ', por cima da ficha do Foundry' : ''}: atualizada em ${when(model.jogo.quando)}. Os números agora mudam lá.</p>`
      : mesa
        ? `<p class="cc-source cc-ok">Na mesa: a ficha do Foundry${model.quando ? `, atualizada em ${when(model.quando)}` : ''}. Os números agora mudam lá.</p>`
        : `<p class="cc-source">Ficha da criação.${doc.foundry ? ' O Foundry ainda não mandou a ficha da mesa.' : ' Quando o personagem entrar na mesa da wiki, esta ficha mostra os números de lá.'}</p>`;

    // O SP com a ablação da mesa da wiki ("7/11"), e as últimas mudanças que o mestre fez lá (dinheiro, IP, Humanidade).
    const spText = location => (model.spMax && model.sp[location] < model.spMax[location] ? `${model.sp[location]}/${model.spMax[location]}` : model.sp[location]);
    const FIELD_NAMES = { dinheiro: 'Dinheiro', ip: 'Pontos de Melhoria', reputacao: 'Reputação', humanidade: 'Humanidade' };
    const logValue = (field, value) => (field === 'dinheiro' ? eb(value) : value);
    const tableLog = model.jogo && model.jogo.extrato.length
      ? `<details class="cc-table-log"><summary>Mudanças do mestre na mesa</summary><ul class="cc-items">${model.jogo.extrato.slice().reverse().map(entry => `<li><b>${esc(FIELD_NAMES[entry.campo] || entry.campo)}</b> ${esc(logValue(entry.campo, entry.antes))} → ${esc(logValue(entry.campo, entry.depois))}${entry.motivo ? ` · ${esc(entry.motivo)}` : ''} <small>${esc(when(entry.quando))}</small></li>`).join('')}</ul></details>` : '';
    // Vitais, na coluna do lado, como no exemplo da Ficha: a barra do HP (vermelha) e um valor por linha.
    const hpPct =model.hp.max ? Math.max(0, Math.min(100, Math.round(model.hp.atual / model.hp.max * 100))) : 0;
    const vitals = `<div class="section cc-box cc-vitals-box" data-toc="Vitais"><h3>Vitais</h3><div class="cc-hpbar" aria-hidden="true"><span style="width:${hpPct}%"></span></div><div class="cc-vitals">
        ${vital('HP', mesa || model.jogo || (doc.jogo && doc.jogo.hp) ? `${model.hp.atual}/${model.hp.max}` : model.hp.max, '', hurt)}
        ${vital('Humanidade', `${model.humanidade.atual}/${model.humanidade.max}`)}
        ${vital('SP cabeça', spText('cabeca'))}${vital('SP corpo', spText('corpo'))}
        ${vital('Sorte', mesa || model.jogo ? `${model.sorte.atual}/${model.sorte.max}` : model.sorte.max)}
        ${vital('Gravemente Ferido', model.gravemente)}${vital('Death Save', model.deathSave, model.deathSaveMais ? ` <small>· penalidade +${model.deathSaveMais}</small>` : '')}
        ${vital('Andar', `${model.andar} m`)}${vital('Correr', `${model.correr} m`)}
        ${vital('Dinheiro', eb(model.dinheiro))}${model.ip !== null ? vital('Pontos de Melhoria', model.ip) : ''}${model.reputacao !== null ? vital('Reputação', model.reputacao) : ''}</div>
        ${model.morto ? '<p class="cc-warn">Morto na mesa.</p>' : ''}
        ${model.lesoes.length ? `<p class="cc-warn">Lesões críticas: ${names(model.lesoes)}.</p>` : ''}${tableLog}</div>`;

    const worn = model.armaduras.filter(item => item.uso === 'equipado');
    const armorText = item => [item.cabeca ? `SP ${item.cabeca} na cabeça` : '', item.corpo ? `SP ${item.corpo} no corpo` : '', item.escudo ? `escudo ${item.escudo} HP` : ''].filter(Boolean).join(', ');
    const weaponNote = arma => [arma.pente ? (arma.municao ? `carregada com ${arma.municao}` : 'descarregada') : '', arma.dentro.length ? `com ${arma.dentro.join(', ')}` : ''].filter(Boolean).join(' · ');
    const weaponRow = arma => `<tr><td><b>${esc(arma.nome)}</b>${arma.qtd > 1 ? ` ×${arma.qtd}` : ''}${usoTag(arma.uso)}<br><small>${esc(weaponNote(arma))}</small></td>
        <td><b>${arma.base}</b> <small>${arma.stat} + ${esc(arma.pericia)}</small></td><td>${esc(arma.dano || '')}</td><td>${arma.cdt || ''}</td><td>${arma.pente || '—'}</td><td>${arma.maos || 1}</td></tr>`;
    const carried = model.armaduras.filter(item => item.uso !== 'equipado');
    const combat = `<div class="section cc-box" data-toc="Combate"><h3>Combate</h3>
      ${model.armas.length ? `<div class="table-wrap dense"><table class="cc-weapons"><thead><tr><th>Arma</th><th>Ataque</th><th>Dano</th><th>CDT</th><th>Pente</th><th>Mãos</th></tr></thead><tbody>${model.armas.map(weaponRow).join('')}</tbody></table></div>` : '<p class="note-status">Nenhuma arma.</p>'}
      <p><b>Armadura:</b> ${worn.length ? worn.map(item => `${esc(item.nome)} <small>(${armorText(item)})</small>`).join(' · ') : 'nenhuma vestida'}${carried.length ? ` <small>· carregando: ${names(carried.map(item => item.nome))}</small>` : ''}</p></div>`;

    const roleBox = roleEntries.map(entry => {
      const definition = roleById(entry.id) || {};
      const abilities = R.especificacao(entry.id, entry.rank, C);
      const view = roleView(doc, entry.id);
      const specialization = (definition.especializacoes || []).find(item => item.id === view?.especializacao);
      const ranks = (entry.habilidades || []).filter(([name]) => !/Skill$/.test(name)).map(([name, value]) => {
        const item = (abilities?.itens || []).find(option => option.id === name);
        return `<li><b>${esc(item?.nome || name)}</b> ${value}${item?.desc ? `<small> · ${esc(item.desc)}</small>` : ''}</li>`;
      });
      const hacks = entry.id === 'netrunner' ? quickhacksAt(entry.rank) : [];
      return `<div class="section cc-box" data-toc="Role: ${esc(R.nome(entry.id) || entry.nome)}"><h3>${esc(R.nome(entry.id) || entry.nome)} · ${esc(definition.habilidade || 'Habilidade da Role')} Rank ${entry.rank}</h3>
        ${specialization ? `<p>Especialização: ${esc(specialization.nome)}, soma o Rank em ${specialization.pericias.map(skillPt).join(', ')}.</p>` : ''}
        ${ranks.length ? `<ul class="cc-items">${ranks.join('')}</ul>` : ''}
        ${hacks.length ? `<h4>Quickhacks de Interface ${entry.rank}</h4><p>${names(hacks.map(hack => hack.name))}. Gratuitos pelo Rank de Interface.</p>` : ''}
        ${entry.id === 'nomad' && model.veiculos.length ? `<h4>Veículos da família</h4><ul class="cc-items">${model.veiculos.map(item => `<li><b>${esc(item.nome)}</b>${item.dentro.length ? `: ${names(item.dentro)}` : ''}</li>`).join('')}</ul><p class="note-status">Um de cada vez com você; o resto fica com a família.</p>` : ''}</div>`;
    }).join('');

    // Perícias, como no exemplo da Ficha: uma caixa por perícia, da maior base do teste para a menor, com a STAT e o nível.
    const bySkill = model.pericias.slice().sort((a, b) => b.base - a.base || a.label.localeCompare(b.label, 'pt'));
    const skillCell = skill => `<div class="cc-skill" title="${esc(skill.grupo || '')}"><span>${esc(skill.label)}<small>${skill.stat} + ${skill.nivel}${skill.origem ? ' · origem' : ''}</small></span><b>${skill.base}</b></div>`;
    const skills = `<div class="section cc-box" data-toc="Perícias"><h3>Perícias<span class="ref">${bySkill.length} com nível</span></h3><div class="cc-skill-grid">${bySkill.map(skillCell).join('') || '<p class="note-status">Nenhuma perícia com nível.</p>'}</div>
      <p class="note-status">A base do teste (STAT + nível). Some 1d10.</p></div>`;

    // O cyberware tem a aba dele; no Equipamento fica o cyberdeck, com os programas dentro.
    const tree = list => `<ul class="cc-tree">${list.map(item => `<li><b>${esc(item.nome)}</b>${item.ativo ? ' <small class="cc-ok">deck ativo</small>' : ''}${item.dentro.length ? `<ul>${item.dentro.map(name => `<li>${esc(name)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`;
    const decks = model.decks.length ? `<div class="section cc-box" data-toc="Cyberdeck"><h3>Cyberdeck</h3>${tree(model.decks)}</div>` : '';

    const clothes = model.outros.filter(item => item.roupa);
    const gear = model.outros.filter(item => !item.roupa);
    const itemLine = item => `<li><b>${esc(item.nome)}</b>${item.qtd > 1 ? ` ×${item.qtd}` : ''}${usoTag(item.uso)}${item.origem === 'gratis2077' ? ' <small class="cc-ok">grátis (Neuroport)</small>' : ''}${item.origem === 'role' ? ' <small class="cc-ok">bônus da Role</small>' : ''}</li>`;
    const equipment = `<div class="section cc-box" data-toc="Equipamento"><h3>Equipamento</h3>
      ${gear.length ? `<ul class="cc-items cc-columns">${gear.map(itemLine).join('')}</ul>` : '<p class="note-status">Nada além das armas.</p>'}
      ${clothes.length ? `<h4>Moda</h4><ul class="cc-items cc-columns">${clothes.map(itemLine).join('')}</ul>` : ''}</div>`;

    let homeBox;
    if (mesa && doc.mesa.moradia) {
      const m = doc.mesa.moradia;
      const line = (label, item) => `<dt>${label}</dt><dd>${esc(item.descricao || '—')}${item.custo ? ` · ${eb(item.custo)}/mês` : ''}</dd>`;
      const total = (m.housing?.custo || 0) + (m.lifeStyle?.custo || 0) + (m.traumaTeam?.custo || 0);
      homeBox = `<dl class="cc-lifepath">${line('Moradia', m.housing || {})}${line('Estilo de vida', m.lifeStyle || {})}${line('Trauma Team', m.traumaTeam || {})}<dt>Por mês</dt><dd><b>${eb(total)}</b>, no dia 1º</dd></dl>`;
    } else {
      const home = housing(doc);
      homeBox = `<dl class="cc-lifepath"><dt>Moradia</dt><dd>${esc(home.moradia)}${home.aluguel ? ` · ${eb(home.aluguel)}/mês` : ' · sem aluguel'}</dd>
          <dt>Estilo de vida</dt><dd>${esc(home.estilo)}${home.custoEstilo ? ` · ${eb(home.custoEstilo)}/mês` : ''}</dd>
          <dt>Trauma Team</dt><dd>${home.traumaTeam ? `${esc(home.traumaTeam.nome)} · ${eb(home.traumaTeam.custo)}/mês` : 'Sem cobertura'}</dd>
          ${home.moda ? `<dt>Moda</dt><dd>${esc(home.moda.nome)}: ${esc(home.moda.desc)}</dd>` : ''}
          <dt>Por mês</dt><dd><b>${eb(home.mensal)}</b>, no dia 1º${home.primeiroMes ? ` · o primeiro mês custou ${eb(home.primeiroMes)} do dinheiro inicial` : ' · o primeiro mês foi de graça'}</dd></dl>`;
    }

    // As partes da ficha, que o setupSheet monta em duas colunas, com abas: o lado (o retrato com os STATs, e os vitais)
    // e o que vai nas abas Resumo, Perícias, Equipamento, Arsenal e Cyberware. A ficha da mesa, quando muda, redesenha só
    // estas partes.
    const identity = `<div class="section cc-box cc-identity" data-toc="Identidade">${portraitImg(portraitUrl(doc), 'cc-portrait', doc.nome) || '<div class="cc-portrait-slot" aria-hidden="true">Retrato</div>'}
        <div class="cc-stats">${statKeys.map(statCell).join('')}</div>
        ${model.penalidade ? `<p class="cc-warn">Com a armadura vestida: −${model.penalidade} em REF, DEX e MOVE (já descontado no ataque e nas perícias).</p>` : ''}</div>`;
    const line = `${esc(rolesLabel(doc, roleEntries))} · ${esc((methodById(doc.metodo) || {}).nome || 'método não escolhido')}`;
    const about = `<div class="section cc-box cc-about" data-toc="Personagem"><p><b>${line}</b>${doc.foundry ? ` · <b class="cc-ok">No Foundry desde ${new Date(doc.foundry.importado).toLocaleDateString('pt-BR')}</b>` : ''}</p>
        ${doc.aparencia ? `<p>${esc(doc.aparencia)}</p>` : ''}${source}</div>`;
    return {
      lede: `${esc(rolesLabel(doc, roleEntries))}. A ficha, as compras e as anotações${mesa ? ', com os números da mesa' : ''}.`,
      lado: `${identity}${vitals}`,
      // A faixa fixa do celular (a fase 4 da reestruturação de UX): o HP, o SP, a Sorte e a Humanidade sempre à vista,
      // acima das abas; no PC, os vitais já ficam na coluna do lado e ela não aparece. Na aba Inventário (o C134), que não
      // tem a coluna do lado, ela aparece em qualquer largura, com o BODY e os eddies no lugar da Sorte e da Humanidade.
      faixa: `<div class="cc-strip-hp${hurt ? ' cc-bad' : ''}"><span>HP</span><b>${mesa || model.jogo || (doc.jogo && doc.jogo.hp) ? `${model.hp.atual}/${model.hp.max}` : model.hp.max}</b><i style="width:${hpPct}%"></i></div><div><span>SP</span><b>${spText('cabeca')} · ${spText('corpo')}</b></div><div class="cc-strip-fora"><span>Sorte</span><b>${mesa || model.jogo ? `${model.sorte.atual}/${model.sorte.max}` : model.sorte.max}</b></div><div class="cc-strip-fora"><span>Hum</span><b>${model.humanidade.atual}</b></div><div class="cc-strip-inv" data-cc-strip="body"><span>BODY</span><b>${Number(model.stats.BODY) || 0}</b></div><div class="cc-strip-inv" data-cc-strip="eb"><span>Eddies</span><b>${eb(model.dinheiro)}</b></div>`,
      resumo: `${about}${combat}${roleBox}
        <div class="section cc-box" data-toc="Moradia"><h3>Moradia e estilo de vida</h3>${homeBox}</div>
        <div class="section cc-box" data-toc="Lifepath"><h3>Lifepath</h3>${lpRows.length ? `<dl class="cc-lifepath">${lpRows.map(([label, text]) => `<dt>${label}</dt><dd>${esc(text)}</dd>`).join('')}</dl>` : '<p class="note-status">Ainda não preenchido.</p>'}</div>
        ${doc.notas ? `<div class="section cc-box" data-toc="Notas"><h3>Notas</h3><p>${esc(doc.notas)}</p></div>` : ''}`,
      pericias: skills,
      equipamento: `${decks}${equipment}`,
      cyberware: cyberScreen(doc, model),
      arsenal: arsenalScreen(doc),
      inventario: inventoryBox(doc)
    };
  }

  // A aba Compras: os pedidos da loja deste personagem, do mais novo para o mais velho, com a situação de cada um.
  function purchasesBox(doc) {
    const orders = (doc.pedidos || []).slice().reverse();
    const lineOf = pedido => `<li class="cc-order cc-order-${esc(pedido.status)}"><div class="shop-line"><span><b>${(pedido.itens || []).map(item => `${esc(item.nome)}${item.local ? ` · ${esc(CW.nome(item.local))}` : ''}${item.qtd > 1 ? ` ×${item.qtd}` : ''}`).join(', ')}</b><small>${when(pedido.criado)} · ${eb(pedido.total || 0)}${pedido.motivo ? ` · Motivo: ${esc(pedido.motivo)}` : ''}</small></span>${statusChip(pedido.status)}</div></li>`;
    return box(`Compras<span class="ref">${orders.length} pedido${orders.length === 1 ? '' : 's'}</span>`, `${orders.length ? `<ul class="cc-items cc-orders cc-purchases">${orders.map(lineOf).join('')}</ul>` : '<p class="note-status">Nenhum pedido na loja ainda.</p>'}<p><button class="action ghost" type="button" data-cc-shop>Abrir a loja</button></p>`, ' data-toc="Compras"');
  }

  // A ficha inteira, sem abas, com o nome em cima: a revisão do criador (passo 7) mostra assim.
  function sheetFull(doc) {
    const parts = sheetHtml(doc);
    return `<h3 class="cc-review-name">${esc(doc.nome || 'Sem nome')}${doc.apelido ? ` <span class="cc-handle">"${esc(doc.apelido)}"</span>` : ''}</h3>
      <div class="cc-sheet"><div class="cc-sheet-side">${parts.lado}</div><div class="cc-sheet-main">${parts.resumo}${parts.pericias}${parts.equipamento}${parts.cyberware}</div></div>`;
  }

  // A grade do inventário (o C110): a mesma tela do Foundry 14 (foundry-sistema/scripts/compartilhado/grade-ui.mjs, com a
  // regra de regras-grade.mjs) e o CSS dela, carregados na primeira ficha aberta. O dono e o mestre mexem nela (o C112).
  let gradeUi = null;
  let regrasGrade = null;
  let prontidao = null;
  let imagensDosItens = null;
  let gradeCarregando = null;
  function loadGrade() {
    if (!document.querySelector('link[data-cc-grade-css]')) {
      const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'foundry-sistema/styles/grade.css' });
      link.dataset.ccGradeCss = '';
      document.head.append(link);
    }
    if (!gradeCarregando) {
      const pasta = new URL('foundry-sistema/scripts/compartilhado/', document.baseURI).href;
      gradeCarregando = Promise.all([import(`${pasta}grade-ui.mjs`), import(`${pasta}regras-grade.mjs`), import(`${pasta}prontidao.mjs`), import(`${pasta}imagens-dos-itens.mjs`)])
        .then(([tela, regra, pronta, imagens]) => { gradeUi = tela; regrasGrade = regra; prontidao = pronta; imagensDosItens = imagens; return tela; }, () => { gradeCarregando = null; return null; });
    }
    return gradeCarregando;
  }
  // No celular, duas abas (o C146): o que está com o personagem (o corpo, os bolsos, o cinto, a mochila) e o que ficou
  // guardado (o esconderijo, os porta-malas e as mochilas fora das costas). A escolhida fica lembrada nesta página.
  const GRADE_GROUPS = [['comigo', 'Comigo'], ['guardado', 'Guardado']];
  const tabOfPlace = id => (id === 'esconderijo' || /^(veiculo|mochila):/.test(id) ? 'guardado' : 'comigo');
  const groupOfPlace = id => (id === 'bolsos' || id === 'cinto' ? 'bolsos' : String(id).startsWith('veiculo:') ? 'veiculos' : String(id).startsWith('mochila:') ? 'mochilas' : id);
  let gradeGroup = 'comigo';
  // Cada aba com a ocupação das grades dela (o C132).
  const groupTabs = (lugares, itens = [], body = 0) => {
    const existentes = new Set(['comigo', ...lugares.filter(lugar => lugar.tipo === 'grade').map(lugar => tabOfPlace(lugar.id))]);
    const modelo = gradeUi ? gradeUi.modeloDaGrade(lugares, itens, { body }) : [];
    const conta = key => {
      const dele = modelo.filter(lugar => lugar.tipo === 'grade' && tabOfPlace(lugar.id) === key);
      return dele.length ? `${dele.reduce((soma, lugar) => soma + gradeUi.ocupacaoDoLugar(lugar), 0)}/${dele.reduce((soma, lugar) => soma + (lugar.tipo === 'grade' ? lugar.l * lugar.a : 1), 0)}` : '';
    };
    return `<div class="cc-grade-abas" role="tablist" aria-label="Lugares do inventário">${GRADE_GROUPS.filter(([key]) => existentes.has(key)).map(([key, label]) => `<button type="button" class="map-filter${key === gradeGroup ? ' active' : ''}" role="tab" aria-selected="${key === gradeGroup}" data-cc-grade-grupo="${key}">${label}${conta(key) ? ` <small class="cc-grade-conta">${conta(key)}</small>` : ''}</button>`).join('')}</div>`;
  };
  // O tipo da linha da mesa (o da wiki) no do sistema (o C132): a sigla, o ícone neon e o painel do item.
  const GRADE_TIPOS = { weapon: 'arma', armor: 'armadura', ammo: 'municao', cyberware: 'cyberware', gear: 'equipamento', clothing: 'roupa', drug: 'droga', cyberdeck: 'cyberdeck', program: 'programa', itemUpgrade: 'upgrade', vehicle: 'veiculo' };
  // Os itens da grade com o que a linha da mesa diz deles, pelo id: o tipo, o ícone e o detalhe (o pente, a munição, o dano,
  // o SP), como o Foundry mostra. A regra da grade não lê nada disso (ela lê o tamanho, o lugar e o system).
  const withTableData = (itens, mesa) => {
    const linhas = new Map(((mesa && mesa.itens) || []).map(linha => [String(linha.id), linha]));
    return itens.map(item => {
      const linha = linhas.get(String(item.id));
      const tipo = GRADE_TIPOS[(linha && linha.tipo) || item.tipo] || item.type || item.tipo || '';
      if (!tipo) return item;
      const pente = linha && linha.pente && Number(linha.pente.max) > 0 ? { atual: Number(linha.pente.atual) || 0, max: Number(linha.pente.max) } : null;
      const detalhe = !linha ? {} : tipo === 'arma' ? { dano: linha.dano || '', cdt: linha.cdt ?? '', maos: linha.maos ?? '', pente, municao: linha.municao || '' }
        : tipo === 'armadura' ? { sp: { cabeca: Number(linha.cabeca) || 0, corpo: Number(linha.corpo) || 0 } } : {};
      // A figura da família do item (o C144), a mesma do Foundry; sem ela, o ícone do tipo.
      const compat = (linha && linha.compat) || null;
      const img = (imagensDosItens && imagensDosItens.imagemDoItem({ ...item, tipo, compat, catalogo: (linha && linha.catalogo) || item.catalogo }, 'foundry-sistema/icones/itens')) || item.img || `foundry-sistema/icones/neon/${tipo}.svg`;
      return { ...item, tipo, img, detalhe, compat };
    });
  };
  // O painel do item escolhido (o C130), que na wiki é o "Segurando", preso no pé da tela.
  const GRADE_PAINEL = '<div class="grade-painel cc-grade-painel" data-cc-grade-painel aria-label="Item escolhido"></div>';
  // O quadro de prontidão (o C134; a conta é a da ficha do Foundry, o C133): as armas à mão com o pente e a munição.
  const readiness = (itens, lugares) => (prontidao ? prontidao.htmlDaProntidao(prontidao.prontidaoDoInventario(itens, lugares)) : '');
  // Como mexer: a ajuda da grade que se mexe, fechada (a quem já sabe, ela só ocupava a tela).
  const GRADE_AJUDA = criacao => `<details class="cc-grade-ajuda" data-cc-grade-ajuda><summary>Como mexer</summary><p>${criacao
    ? 'Arraste, ou toque no item e depois no lugar; o teclado também. O botão direito (no celular, segurar e soltar) abre o menu do item. O lugar muda o uso (o corpo equipa, o esconderijo e o porta-malas guardam), e o mestre leva este arranjo ao importar.'
    : 'O botão direito num item ou num lugar abre o menu com o que se pode pedir (no celular, segure e solte, ou toque no ⋯; no teclado, Shift + F10). Arraste para mudar de lugar (ou toque no item e depois no lugar; no teclado, Enter pega, as setas andam e Enter solta); R gira; Shift + clique divide a pilha; soltar uma pilha na outra junta. Tocar no item acende onde ele cabe e mostra embaixo o que se faz com ele (girar, dividir, cancelar). Apagar, dar, usar e recarregar são na mesa.'}</p></details>`;
  // Cada grade da tela ganha o grupo dela (a tela se redesenha inteira a cada mudança).
  const markGroups = holder => { for (const bloco of holder.querySelectorAll('.grade-bloco')) bloco.dataset.grupo = groupOfPlace((bloco.querySelector('[data-lugar]') || {}).dataset?.lugar || ''); };
  // A aba Inventário: a grade como está na mesa do Foundry 14 (o que ele mandou por último). Para o dono e o mestre, o
  // drawInventory a troca, logo depois, pela grade que se mexe.
  function inventoryBox(doc) {
    const grade = gradeUi && doc.mesa ? gradeUi.gradeDaMesa(doc.mesa) : null;
    // Antes da importação (o C113, parte 2): a grade da criação, que o drawInventory pede ao servidor.
    if (!grade && !doc.mesa && doc.resultado) {
      return box('Inventário', `<p class="note-status" data-cc-grade-status>Carregando a grade…</p><p class="note-status cc-grade-selo" data-cc-grade-selo></p><div class="cc-grade-prontidao" data-cc-prontidao></div><div class="cc-grade-abas"></div><div class="cc-inventario" data-cc-grade data-grupo="${gradeGroup}"></div><div data-cc-grade-ajuda-lugar></div>${GRADE_PAINEL}<ul class="cc-grade-recusas" data-cc-grade-recusas></ul>`, ' data-toc="Inventário"');
    }
    if (!grade) {
      const why = doc.mesa && Array.isArray(doc.mesa.lugares) && doc.mesa.lugares.length
        ? 'Não consegui carregar a grade nesta página. Recarregue para tentar de novo.'
        : doc.mesa ? 'A grade aparece aqui quando o personagem estiver na mesa do Foundry 14 (depois de o mestre importar). Até lá, o equipamento fica na aba Equipamento.'
        : 'A grade aparece aqui quando a ficha estiver pronta: termine o criador.';
      return box('Inventário', `<p class="note-status">${why}</p>`, ' data-toc="Inventário"');
    }
    const status = `Como está na mesa${daWiki(doc) ? '' : ' do Foundry'}${doc.mesa.recebido ? `, atualizada em ${when(doc.mesa.recebido)}` : ''}.${grade.emCombate ? ' <b class="cc-bad">Em combate na mesa.</b>' : ''}${grade.organizar ? ` <b class="cc-bad">${grade.organizar} para organizar.</b>` : ''}`;
    return box('Inventário', `<p class="note-status" data-cc-grade-status>${status}</p><p class="note-status cc-grade-selo" data-cc-grade-selo></p><div class="cc-grade-prontidao" data-cc-prontidao>${readiness(withTableData(grade.itens, doc.mesa), grade.lugares)}</div>${groupTabs(grade.lugares, grade.itens)}<div class="cc-inventario" data-cc-grade data-grupo="${gradeGroup}">${gradeUi.htmlDaGrade(gradeUi.modeloDaGrade(grade.lugares, withTableData(grade.itens, doc.mesa)), { editavel: false, organizar: grade.organizar, titulo: true })}</div><div data-cc-grade-ajuda-lugar></div>${GRADE_PAINEL}<ul class="cc-grade-recusas" data-cc-grade-recusas></ul>`, ' data-toc="Inventário"');
  }

  // A grade que se mexe (o C112). O dono e o mestre (a ficha inteira só abre para eles) mexem no estado projetado: a ficha
  // da mesa com o que ainda espera a mesa por cima, que o servidor calcula. Cada mudança vai para a fila
  // (api/personagens/<id>/inventario/ops), conferida com a mesma regra do Foundry; o item com uma mudança esperando fica
  // "pendente", e a recusa da mesa aparece com o motivo (a nova, também num aviso). Sem a ficha da mesa do Foundry 14 (ou
  // sem rede), a grade fica só de leitura.
  const seenRefusals = new Map();
  // O item escolhido (o toque) fica escolhido quando a grade se redesenha (o aviso do servidor chega a qualquer hora).
  let gradeSelected = '';
  const samePlace = (a, b) => Boolean(a && b) && a.lugar === b.lugar && a.x === b.x && a.y === b.y && Boolean(a.girado) === Boolean(b.girado);
  async function drawInventory(root, doc, id) {
    const holder = root.querySelector('[data-cc-grade]');
    if (!holder || !gradeUi || !regrasGrade) return;
    const [answer, estado] = await Promise.all([api(`api/personagens/${id}/inventario/ops`), api('api/estado')]);
    if (!holder.isConnected || answer.status !== 200 || !answer.data.projetado) return;
    // naHora: a ficha é da wiki, e cada mudança vale no mesmo pedido (nada espera); desfazer: o último movimento.
    const { ops = [], projetado, criacao = false, naHora = false, desfazer: ultimoFeito = null } = answer.data;
    if (!criacao && !doc.mesa) return;
    // Antes da importação, os lugares e o BODY vêm com a grade da criação; na mesa, da ficha da mesa.
    const lugares = criacao || naHora ? answer.data.lugares : doc.mesa.lugares;
    const body = criacao ? Number(answer.data.body) || 0 : Number((doc.mesa.stats || {}).BODY) || 0;
    const pendentes = ops.filter(op => op.estado === 'pendente');
    const travas = criacao ? {} : { emCombate: doc.mesa.emCombate === true, mesaAberta: answer.data.mesaAberta === true };
    // Devolve { ok, motivo }: a grade mostra a recusa também no aviso dela, perto do item (o C143).
    const pedir = async corpo => {
      const resposta = await api(`api/personagens/${id}/inventario/ops`, { method: 'POST', body: corpo });
      const erro = resposta.status !== 201 && resposta.status !== 200 ? (resposta.data.erro || 'Não consegui pedir a mudança.') : '';
      if (erro) window.wikiPopup.toast(erro, { tone: 'bad' });
      await drawInventory(root, doc, id);
      return erro ? { ok: false, motivo: erro } : { ok: true, motivo: '' };
    };
    const conferirMover = (item, destino) => (samePlace(item.grade, destino) ? null : regrasGrade.conferirOperacao(projetado, lugares, { tipo: 'mover', item: item.id, para: destino }, { body, ...travas }));
    // O Desfazer (o C138): cancela um pedido que ainda espera a mesa; o servidor recusa se ela já o aplicou.
    const cancelar = async op => {
      const resposta = await api(`api/personagens/${id}/inventario/ops/${encodeURIComponent(op)}/cancelada`, { method: 'POST', body: {} });
      if (resposta.status !== 200) window.wikiPopup.toast(resposta.data.erro || 'Não consegui desfazer o pedido.', { tone: 'bad' });
      return drawInventory(root, doc, id);
    };
    if (holder.ccDesligar) holder.ccDesligar();
    const itens = withTableData(projetado.filter(item => item.grade), doc.mesa);
    const quadro = root.querySelector('[data-cc-prontidao]');
    if (quadro) quadro.innerHTML = readiness(itens, lugares);
    // O ⌖ do quadro (o C140): acende na grade a munição que serve.
    if (quadro && prontidao && prontidao.ligarProntidao) prontidao.ligarProntidao(quadro, holder);
    const ajuda = root.querySelector('[data-cc-grade-ajuda-lugar]');
    if (ajuda && !ajuda.firstElementChild) ajuda.innerHTML = GRADE_AJUDA(criacao);
    holder.ccDesligar = gradeUi.ligarGrade(holder, {
      lugares, itens, body, editavel: true, titulo: true, painel: root.querySelector('[data-cc-grade-painel]'),
      selecionado: projetado.some(item => item.id === gradeSelected) ? gradeSelected : '', aoSelecionar: escolhido => { gradeSelected = escolhido; },
      pendentes: pendentes.flatMap(op => [op.item, op.alvo, op.tipo === 'dividir' ? op.id : ''].filter(Boolean)),
      // A sombra do arraste com as travas do pedido (o C136): em combate e com a mesa aberta, o servidor recusaria.
      conferir: conferirMover,
      aoMover: (item, destino) => (samePlace(item.grade, destino) ? null : pedir({ tipo: 'mover', item: item.id, para: destino })),
      aoDividir: item => (criacao ? window.wikiPopup.toast('Antes da importação, a grade só muda de lugar: dividir e juntar são na mesa.', { tone: 'bad' }) : splitStack(item, projetado, lugares, body, pedir)),
      podeJuntar: (item, alvo) => regrasGrade.podeJuntar(item, alvo),
      aoJuntar: (item, alvo) => pedir({ tipo: 'juntar', item: item.id, alvo: alvo.id }),
      // O menu de contexto (o C158): o que a wiki pede à mesa, sem dividir nem juntar antes da importação; em combate, sacar e
      // guardar aparecem apagados, com o porquê.
      menu: {
        chave: `ficha:${id}`,
        doItem: (item, acoes) => {
          if (criacao) return { dividir: null, juntar: null };
          const mais = {};
          const ultimo = pendentes.at(-1);
          if (ultimo && [ultimo.item, ultimo.alvo, ultimo.id].includes(item.id)) mais.desfazer = { texto: 'Desfazer o pedido', icone: 'desfazer', fazer: () => cancelar(ultimo.id) };
          if (!acoes.lugar && travas.emCombate) {
            const livre = gradeUi.acaoPrincipal(item, gradeUi.destinosDoItem(item, lugares, (outro, destino) => regrasGrade.conferirOperacao(projetado, lugares, { tipo: 'mover', item: outro.id, para: destino }, { body })));
            if (livre) mais.lugar = { texto: livre.texto, icone: livre.texto === 'Guardar' || livre.texto === 'Pegar' ? 'guardar' : 'mao', motivo: conferirMover(item, livre.destino) || '', move: true, fazer: () => pedir({ tipo: 'mover', item: item.id, para: livre.destino }) };
          }
          return mais;
        }
      }
    });
    markGroups(holder);
    // As abas dos lugares acompanham os lugares (o veículo novo, a mochila).
    const tabs = root.querySelector('.cc-grade-abas');
    if (tabs) tabs.outerHTML = groupTabs(lugares, projetado.filter(item => item.grade), body);
    const grade = naHora ? { emCombate: travas.emCombate } : (doc.mesa && gradeUi.gradeDaMesa(doc.mesa)) || {};
    const status = root.querySelector('[data-cc-grade-status]');
    if (status && criacao) status.innerHTML = 'Antes da importação: arrume como o personagem chega na mesa.';
    else if (status) status.innerHTML = grade.emCombate ? '<b class="cc-bad">Em combate na mesa.</b>' : '';
    // O selo: a mesa aberta ou fechada (quando a wiki sabe) e o que espera a mesa.
    const mesa = estado.status === 200 ? estado.data.mesa : null;
    const selo = criacao ? '' : naHora ? (ultimoFeito ? `<button class="action cc-ghost" type="button" data-cc-grade-desfazer="${esc(ultimoFeito.id)}">↶ Desfazer o último movimento</button>` : '') : [mesa && mesa.aberta ? '<b class="cc-ok">Na mesa agora</b>: o mestre aplica em instantes.' : mesa ? '<b>A mesa está fechada</b>: o que você mexer entra quando o mundo abrir.' : '', pendentes.length ? `<b class="cc-wait" data-cc-grade-pendentes>Pendente (${pendentes.length})</b> <button class="action cc-ghost" type="button" data-cc-grade-desfazer="${esc(pendentes.at(-1).id)}">↶ Desfazer o último pedido</button>` : ''].filter(Boolean).join(' · ');
    const seloEl = root.querySelector('[data-cc-grade-selo]');
    if (seloEl) seloEl.innerHTML = selo;
    const desfazer = seloEl && seloEl.querySelector('[data-cc-grade-desfazer]');
    if (desfazer) desfazer.addEventListener('click', () => { desfazer.disabled = true; return cancelar(desfazer.dataset.ccGradeDesfazer); });
    // As recusas das últimas 24 h, da mais nova; a que chegou com a página aberta, também num aviso.
    const recusadas = ops.filter(op => op.estado === 'recusada').sort((x, y) => String(y.decidido).localeCompare(String(x.decidido)));
    const lista = root.querySelector('[data-cc-grade-recusas]');
    if (lista) lista.innerHTML = recusadas.slice(0, 5).map(op => `<li data-cc-grade-recusa="${esc(op.id)}">A mesa recusou${op.decidido ? ` (${when(op.decidido)})` : ''}: ${esc(op.motivo || '')}</li>`).join('');
    const vistas = seenRefusals.get(id);
    if (vistas) { for (const op of recusadas.filter(item => !vistas.has(item.id))) window.wikiPopup.toast(`A mesa recusou: ${op.motivo || ''}`, { tone: 'bad' }); }
    seenRefusals.set(id, new Set(recusadas.map(op => op.id)));
  }
  // Dividir: quantos na pilha nova; ela vai para o primeiro lugar livre do uso da pilha (como no Foundry), ou para "Para
  // organizar".
  async function splitStack(item, projetado, lugares, body, pedir) {
    const total = Number(item.qtd) || 1;
    const texto = await window.wikiPopup.prompt({ title: 'Dividir pilha', message: `Quantos ${item.name} na pilha nova? (de 1 a ${total - 1})`, value: String(Math.ceil(total / 2)), ok: 'Dividir' });
    if (texto === null || texto === undefined || String(texto).trim() === '') return null;
    const qtd = Number(String(texto).trim());
    const fixos = projetado.filter(outro => outro.grade && regrasGrade.tamanhoDoItem(outro)).map(outro => ({ item: outro, grade: outro.grade }));
    const lugar = regrasGrade.arrumar([{ ...item, id: '#nova', qtd, grade: null, uso: regrasGrade.usoDoItem(item) }], lugares, { body, fixos })['#nova'];
    const para = lugar ? { lugar: lugar.lugar, x: lugar.x || 0, y: lugar.y || 0, girado: Boolean(lugar.girado) } : { lugar: 'organizar', x: 0, y: 0, girado: false };
    return pedir({ tipo: 'dividir', item: item.id, qtd, para });
  }

  // As abas da coluna principal da ficha (a última escolhida fica lembrada neste aparelho).
  const SHEET_TABS = [['resumo', 'Resumo'], ['pericias', 'Perícias'], ['equipamento', 'Equipamento'], ['arsenal', 'Arsenal'], ['cyberware', 'Cyberware'], ['inventario', 'Inventário'], ['compras', 'Compras'], ['trocas', 'Trocas'], ['anotacoes', 'Anotações']];

  // O quadro de anotações da ficha: só o dono e o mestre leem (pistas, contatos, dívidas, o que o NPC prometeu).
  const notesBox = (doc, papel) => box('Anotações', `<p class="note-status">Pistas, contatos, dívidas, o que o NPC prometeu. ${papel === 'mestre' ? 'O jogador escreve aqui; você também pode.' : 'Só você e o mestre leem.'} Fica salvo sozinho, em qualquer aparelho.</p><textarea class="note-area cc-notes" data-cc-notes rows="8" placeholder="Ex.: Brakk quer 500eb até sexta. A senha do depósito é 4471.">${esc((doc.anotacoes || {}).texto || '')}</textarea><p class="note-status" data-cc-notes-status>${doc.anotacoes && doc.anotacoes.atualizado ? `Salvo em ${when(doc.anotacoes.atualizado)}${doc.anotacoes.por ? ` (${esc(doc.anotacoes.por)})` : ''}.` : ''}</p>`, ' data-cc-notes-box data-toc="Anotações"');

  // Histórico de versões (só o mestre): como o personagem estava antes de cada rodada de edição, e Restaurar.
  const HISTORY_FIELDS = { nome: 'nome', apelido: 'apelido', role: 'Role', rankRole: 'Rank da Role principal', roleSecundaria: 'segunda Role', especializacao: 'especialização', metodo: 'método', stats: 'STATs', sorteio: 'sorteio dos STATs', pericias: 'perícias', tipos: 'tipos de perícia', extras: 'perícias extras', lingua: 'língua', casa: 'bairro', itens: 'itens', quickhacks: 'quickhacks', kitNet: 'kit NET', escolhas: 'escolhas', habilidades: 'habilidade da Role', oficina: 'oficina', montagem: 'montagem', moradia: 'moradia', estiloVida: 'estilo de vida', traumaTeam: 'Trauma Team', estiloModa: 'moda', lifepath: 'Lifepath', avanco: 'avanço', aparencia: 'aparência', notas: 'notas', retratoLink: 'link do retrato' };
  const historyBox = () => box('Histórico de versões', '<p class="note-status">Antes de cada rodada de edição, a wiki guarda como o personagem estava (no máximo uma a cada 10 minutos; ficam as últimas 30). Restaurar volta o que o jogador preenche (STATs, perícias, itens, Lifepath...) daquela versão. Foundry, ficha da mesa, pedidos, Pontos de Melhoria, retrato e anotações ficam como estão agora, e a versão de agora também vai para o histórico.</p><div data-cc-history>Carregando…</div>', ' data-cc-history-box data-toc="Histórico de versões"');
  async function drawHistory(root, id) {
    const holder = root.querySelector('[data-cc-history]');
    if (!holder) return;
    const answer = await api(`api/personagens/${id}/versoes`);
    if (!holder.isConnected) return;
    const versions = answer.data.versoes || [];
    if (answer.status !== 200) { holder.innerHTML = `<p class="cc-msg">${esc(answer.data.erro || 'Não consegui ler o histórico.')}</p>`; return; }
    const changes = item => (item.diferencas.length ? `muda: ${item.diferencas.map(field => HISTORY_FIELDS[field] || field).join(', ')}` : 'igual à de agora');
    holder.innerHTML = versions.length
      ? `<ul class="cc-history">${versions.map(item => `<li><b>v${esc(item.versao)}</b> · ${esc(when(item.guardada))} · ${esc(item.nome || 'sem nome')}${item.role ? ` (${esc(roleName(item.role))})` : ''} · <span class="note-status">${esc(changes(item))}</span> ${item.diferencas.length ? `<button class="action" type="button" data-cc-restore="${esc(item.id)}" data-cc-restore-v="${esc(item.versao)}">Restaurar</button>` : ''}</li>`).join('')}</ul>`
      : '<p class="note-status">Nenhuma versão guardada ainda: a primeira entra no próximo salvamento.</p>';
  }

  // ================= As trocas pela wiki (o C127; o servidor é o api-trocas.js, o C126) =================
  // Entre as sessões, com a mesa fechada: o jogador propõe do personagem dele a um colega da campanha que está na mesa do
  // Foundry 14; cada um muda o próprio lado (mudar aceita o seu lado e solta o do outro); com os dois de acordo na mesma
  // versão, a troca fica pronta, e o Foundry do mestre a faz quando o mundo abrir (o Balcão confere). Ninguém vê o
  // inventário do outro, só a oferta (o plano, trocas-plano/equipe/ux-celular-acesso-textos.md). O estado tem forma e
  // texto, não só cor (◇ falta aceitar, ◆ aceitou): o amarelo é o seu lado; o ciano, o do outro. O que entra na oferta
  // segue a regra do sistema (compartilhado/regras-troca.mjs, a mesma do Foundry e do servidor).
  let regrasTroca = null;
  let trocaCarregando = null;
  const loadTradeRules = () => trocaCarregando || (trocaCarregando = import(new URL('foundry-sistema/scripts/compartilhado/regras-troca.mjs', document.baseURI).href)
    .then(regra => { regrasTroca = regra; return regra; }, () => { trocaCarregando = null; return null; }));
  const TRADE_ACTIVE = ['aberta', 'pronta', 'executando'];
  const TRADE_STATE = { aberta: '◇ Aberta', pronta: '◆ Pronta', executando: '◆ Na mesa', concluida: '▣ Feita', cancelada: '✕ Cancelada', falhou: '✕ Não fechou' };
  const otherSide = lado => (lado === 'a' ? 'b' : 'a');
  const offerParts = oferta => [...oferta.itens.map(item => `${item.nome}${item.quantidade > 1 ? ` ×${item.quantidade}` : ''}`), ...(oferta.eb ? [eb(oferta.eb)] : [])];
  const offerList = oferta => { const parts = offerParts(oferta); return parts.length ? `<ul class="cc-troca-oferta">${parts.map(part => `<li>${esc(part)}</li>`).join('')}</ul>` : '<p class="note-status cc-troca-vazia">Nada.</p>'; };
  // A frase do estado, do ponto de vista de quem vê (o mestre vê os dois nomes).
  function tradeSentence(troca) {
    const eu = troca.meuLado;
    if (troca.estado === 'aberta') {
      if (!eu) { const quem = ['a', 'b'].filter(l => troca.lados[l].aceitou).map(l => troca.lados[l].nome); return quem.length ? `${quem.join(' e ')} aceitou esta versão; falta o outro.` : 'Ninguém aceitou esta versão ainda.'; }
      const outro = troca.lados[otherSide(eu)];
      if (troca.lados[eu].aceitou) return `Você aceitou. Falta ${outro.nome} aceitar ou mudar a oferta.`;
      if (outro.aceitou) return `${outro.nome} aceitou esta versão. Aceite para fechar, ou mude a sua oferta.`;
      return 'Ninguém aceitou esta versão ainda.';
    }
    if (troca.estado === 'pronta') return 'Os dois aceitaram. A troca acontece quando o mestre abrir a mesa no Foundry 14 (ele confere no Balcão).';
    if (troca.estado === 'executando') return 'O Foundry está fazendo a troca.';
    if (troca.estado === 'concluida') return `Feita${troca.recibo ? ' na mesa' : ''}${troca.recibo ? ` (recibo ${troca.recibo})` : ''}: os itens e os eurodólares já estão nas fichas.`;
    return troca.motivo || 'A troca não fechou.';
  }
  // O cartão de uma troca: as duas ofertas ("Você dá" e "Você recebe"; para o mestre, "Fulano dá"), quem aceitou, a frase e
  // os botões. aberta: a mesa da campanha está aberta (a pronta é do Foundry; mudar e aceitar, também).
  function tradeCard(troca, aberta) {
    const eu = troca.meuLado;
    const ordem = eu ? [eu, otherSide(eu)] : ['a', 'b'];
    const titulo = eu ? `Troca com ${troca.lados[otherSide(eu)].nome}` : `${troca.lados.a.nome} ⇄ ${troca.lados.b.nome}`;
    const lado = (l, i) => {
      const parte = troca.lados[l];
      const rotulo = eu ? (i === 0 ? 'Você dá' : 'Você recebe') : `${parte.nome} dá`;
      const quem = eu && i === 0 ? 'Você' : parte.nome;
      const marca = troca.estado === 'aberta' ? `<small class="cc-troca-marca${parte.aceitou ? ' cc-troca-aceitou' : ''}">${parte.aceitou ? `◆ ${esc(quem)} aceitou` : `◇ ${esc(quem)} ainda não aceitou`}</small>` : '';
      return `<section class="cc-troca-lado ${eu ? (i === 0 ? 'cc-troca-meu' : 'cc-troca-outro') : `cc-troca-${l}`}" aria-label="${esc(rotulo)}"><h4>${esc(rotulo)}</h4>${offerList(parte.oferta)}${marca}</section>`;
    };
    const acoes = [];
    if (eu && troca.estado === 'aberta' && !aberta) {
      acoes.push('<button class="action ghost" type="button" data-cc-troca-acao="mudar">Mudar a minha oferta</button>');
      if (!troca.lados[eu].aceitou) acoes.push('<button class="action" type="button" data-cc-troca-acao="aceitar">Aceitar</button>');
    }
    if (troca.estado === 'aberta' || (troca.estado === 'pronta' && !aberta)) {
      acoes.push(`<button class="action ghost cc-danger" type="button" data-cc-troca-acao="cancelar">${!eu ? 'Cancelar' : troca.estado === 'pronta' ? 'Desistir' : eu === 'a' ? 'Retirar a proposta' : 'Recusar'}</button>`);
    }
    return `<li class="cc-troca cc-troca-${esc(troca.estado)}" data-cc-troca="${esc(troca.id)}">
      <div class="cc-troca-head"><b>${esc(titulo)}</b><span class="cc-troca-estado">${TRADE_STATE[troca.estado] || esc(troca.estado)}</span></div>
      ${troca.recado ? `<p class="cc-troca-recado">“${esc(troca.recado)}”</p>` : ''}
      <div class="cc-troca-lados">${ordem.map(lado).join('')}</div>
      <p class="note-status cc-troca-frase">${esc(tradeSentence(troca))} <small>${esc(when(troca.atualizada))}</small></p>
      ${acoes.length ? `<p class="cc-troca-acoes">${acoes.join('')}</p>` : ''}
    </li>`;
  }
  // O formulário da proposta (troca: null) ou da mudança do seu lado: os itens da ficha da mesa que entram na troca (a
  // pilha com − e +; o resto, com o motivo, recolhido), os eurodólares e, na proposta, com quem e o recado. reservados:
  // os itens do seu lado noutra troca em andamento.
  function tradeForm(doc, { troca = null, colegas = [], reservados = new Set() } = {}) {
    const r = regrasTroca;
    const ator = r.atorDaFichaDaMesa(doc.mesa, { id: doc.id, nome: doc.nome || '' });
    const eu = troca ? troca.meuLado : 'a';
    const atual = troca ? troca.lados[eu].oferta : { itens: [], eb: 0 };
    const escolhidos = new Map(atual.itens.map(item => [item.id, item.quantidade]));
    const linhas = ator.itens
      .map(item => ({ item, pilha: r.quantidadeDoItem(item), motivo: r.motivoDoItem(item, ator.itens) || (reservados.has(item.id) ? `${item.name}: já está noutra troca.` : '') }))
      .sort((x, y) => x.item.name.localeCompare(y.item.name, 'pt-BR'));
    const livres = linhas.filter(linha => !linha.motivo);
    const presos = linhas.filter(linha => linha.motivo);
    const linha = ({ item, pilha }) => `<li class="cc-troca-escolha"><label><input type="checkbox" name="item" value="${esc(item.id)}"${escolhidos.has(item.id) ? ' checked' : ''}> <span>${esc(item.name)}${pilha > 1 ? ` <small>(tem ${pilha})</small>` : ''}</span></label>${pilha > 1 ? `<span class="cc-troca-qtd"><button type="button" class="action ghost" data-cc-troca-mais="-1" aria-label="Um a menos">−</button><input type="number" inputmode="numeric" min="1" max="${pilha}" step="1" value="${escolhidos.get(item.id) || pilha}" data-cc-troca-qtd="${esc(item.id)}" aria-label="Quantos ${esc(item.name)}"><button type="button" class="action ghost" data-cc-troca-mais="1" aria-label="Um a mais">+</button></span>` : ''}</li>`;
    const com = troca ? troca.lados[otherSide(eu)].nome : '';
    return `<form class="cc-troca-form" data-cc-troca-form="${troca ? esc(troca.id) : ''}" data-versao="${troca ? troca.versao : ''}">
      <h4>${troca ? `Mudar a sua oferta na troca com ${esc(com)}` : 'Propor troca'}</h4>
      ${troca ? `<p class="note-status">${esc(com)} dá: ${esc(offerParts(troca.lados[otherSide(eu)].oferta).join(', ') || 'nada')}.</p>` : `<label class="cc-troca-campo">Com quem <select name="para" required>${colegas.map(colega => `<option value="${esc(colega.id)}">${esc(colega.nome)}</option>`).join('')}</select></label>`}
      <fieldset class="cc-troca-da"><legend>Você dá</legend>
        ${livres.length ? `<ul class="cc-troca-escolhas">${livres.map(linha).join('')}</ul>` : '<p class="note-status">Nada na ficha da mesa entra numa troca.</p>'}
        ${presos.length ? `<details class="cc-troca-presos"><summary>Não entram na troca (${presos.length})</summary><ul>${presos.map(preso => `<li>${esc(preso.motivo)}</li>`).join('')}</ul></details>` : ''}
        <label class="cc-troca-campo">Eurodólares <input type="number" inputmode="numeric" name="eb" min="0" max="${ator.dinheiro}" step="1" value="${atual.eb || 0}"> <small>de ${eb(ator.dinheiro)} na ficha da mesa</small></label>
      </fieldset>
      ${troca ? '' : '<label class="cc-troca-campo">Recado <textarea name="recado" rows="2" maxlength="300" placeholder="O que você quer em troca? Ex.: a escopeta com a munição."></textarea></label>'}
      <p class="note-status">${troca ? 'Mudar aceita o seu lado e solta o do outro: ele confere de novo.' : 'O outro jogador põe a oferta dele na resposta. Mandar a proposta já aceita o seu lado.'}</p>
      <p class="cc-msg cc-bad" role="alert" data-cc-troca-erro></p>
      <p class="cc-troca-acoes"><button class="action ghost" type="button" data-cc-troca-fechar>Cancelar</button><button class="action" type="submit">${troca ? 'Mudar e aceitar' : 'Mandar a proposta'}</button></p>
    </form>`;
  }
  const tradesBox = () => box('Trocas', '<div class="cc-trocas-holder" data-cc-trocas>Carregando…</div>', ' data-cc-trocas-box data-toc="Trocas"');
  // Desenha (e redesenha, no aviso do servidor) a aba: os avisos, o botão ou o formulário aberto (que fica como está: só
  // avisa se a troca mudou enquanto a pessoa editava), as trocas em andamento e as terminadas.
  async function drawTrades(root, doc, id, papel) {
    const holder = root.querySelector('[data-cc-trocas]');
    if (!holder) return;
    const jogador = papel === 'jogador';
    const [lista, colegas, estado] = await Promise.all([
      api(`api/trocas?personagem=${encodeURIComponent(id)}`),
      jogador ? api(`api/trocas/colegas?personagem=${encodeURIComponent(id)}`) : null,
      api('api/estado'),
      jogador ? loadTradeRules() : null
    ]);
    if (!holder.isConnected) return;
    if (!holder.querySelector('[data-cc-trocas-lista]')) holder.innerHTML = '<div data-cc-trocas-aviso></div><div data-cc-trocas-nova></div><p class="note-status cc-troca-msg" role="status" aria-live="polite" data-cc-trocas-msg></p><ul class="cc-trocas" data-cc-trocas-lista></ul><div data-cc-trocas-velhas></div>';
    const aviso = holder.querySelector('[data-cc-trocas-aviso]');
    if (lista.status !== 200) { aviso.innerHTML = `<p class="cc-msg cc-bad">${esc(lista.data.erro || 'Não consegui ler as trocas.')}</p>`; return; }
    const trocas = (lista.data.trocas || []).slice().sort((x, y) => String(y.atualizada).localeCompare(String(x.atualizada)));
    const aberta = !doc.mesaNaWiki && Boolean(estado.status === 200 && estado.data.mesa && estado.data.mesa.aberta);
    const naMesa = !jogador || Boolean(colegas && colegas.status === 200 && colegas.data.naMesa);
    const amigos = jogador && colegas && colegas.status === 200 ? colegas.data.colegas || [] : [];
    holder.ccTrocas = { trocas, colegas: amigos };
    const avisos = [];
    if (jogador && !regrasTroca) avisos.push('Não consegui carregar a regra da troca: recarregue a página.');
    if (aberta) avisos.push('A mesa está aberta: troque pelo Foundry 14 (o botão Trocar, na ficha do personagem). A troca pela wiki é entre as sessões.');
    else if (jogador && !naMesa && doc.mesaNaWiki) avisos.push(`A troca começa depois que o mestre puser ${doc.nome || 'este personagem'} em jogo.`);
    else if (jogador && !amigos.length && doc.mesaNaWiki) avisos.push('Nenhum colega da campanha está em jogo ainda.');
    else if (jogador && !naMesa) avisos.push(`A troca pela wiki começa depois que o mestre importar ${doc.nome || 'este personagem'} no Foundry 14.`);
    else if (jogador && !amigos.length) avisos.push('Nenhum colega da campanha está na mesa do Foundry 14 ainda.');
    aviso.innerHTML = avisos.map(texto => `<p class="callout cc-troca-aviso">${esc(texto)}</p>`).join('');
    const nova = holder.querySelector('[data-cc-trocas-nova]');
    const pode = jogador && Boolean(regrasTroca) && naMesa && !aberta && Boolean(doc.mesa);
    const form = nova.querySelector('[data-cc-troca-form]');
    if (form) {
      const editada = form.dataset.ccTrocaForm ? trocas.find(troca => troca.id === form.dataset.ccTrocaForm) : null;
      if (!pode || (form.dataset.ccTrocaForm && (!editada || editada.estado !== 'aberta'))) nova.innerHTML = '';
      else if (editada && String(editada.versao) !== form.dataset.versao && !form.querySelector('[data-cc-troca-mudou]')) {
        form.querySelector('h4').insertAdjacentHTML('afterend', '<p class="cc-msg cc-wait" data-cc-troca-mudou>A troca mudou enquanto você editava: confira a oferta do outro lado (embaixo) antes de mandar.</p>');
      }
    }
    if (!nova.querySelector('[data-cc-troca-form]')) nova.innerHTML = pode && amigos.length ? '<p><button class="action" type="button" data-cc-troca-acao="nova">Propor troca</button></p>' : '';
    const ativas = trocas.filter(troca => TRADE_ACTIVE.includes(troca.estado));
    const velhas = trocas.filter(troca => !TRADE_ACTIVE.includes(troca.estado));
    holder.querySelector('[data-cc-trocas-lista]').innerHTML = ativas.length ? ativas.map(troca => tradeCard(troca, aberta)).join('') : '<li class="note-status">Nenhuma troca em andamento.</li>';
    const old = holder.querySelector('[data-cc-trocas-velhas]');
    const wasOpen = Boolean(old.querySelector('details[open]'));
    old.innerHTML = velhas.length ? `<details class="cc-trocas-velhas"${wasOpen ? ' open' : ''}><summary>Terminadas (${velhas.length})</summary><ul class="cc-trocas">${velhas.map(troca => tradeCard(troca, aberta)).join('')}</ul></details>` : '';
  }
  const tradeSay = (holder, texto, ruim = false) => {
    const msg = holder.querySelector('[data-cc-trocas-msg]');
    if (!msg) return;
    msg.textContent = texto;
    msg.classList.toggle('cc-bad', ruim);
  };
  // Os cliques da aba (devolve true quando eram dela): propor, mudar, aceitar, retirar ou recusar (com a frase, opcional),
  // o − e o + da pilha e fechar o formulário.
  async function tradeClick(event, root, doc, id, papel) {
    const holder = root.querySelector('[data-cc-trocas]');
    const button = event.target.closest('[data-cc-troca-acao], [data-cc-troca-fechar], [data-cc-troca-mais]');
    if (!holder || !button || !holder.contains(button)) return false;
    const nova = holder.querySelector('[data-cc-trocas-nova]');
    const { trocas = [], colegas = [] } = holder.ccTrocas || {};
    if (button.dataset.ccTrocaMais) {
      const input = button.parentElement.querySelector('[data-cc-troca-qtd]');
      input.value = String(Math.min(Number(input.max), Math.max(1, (Math.trunc(Number(input.value)) || 1) + Number(button.dataset.ccTrocaMais))));
      const marcar = button.closest('li').querySelector('input[name="item"]');
      if (marcar) marcar.checked = true;
      return true;
    }
    if (button.hasAttribute('data-cc-troca-fechar')) {
      nova.innerHTML = '';
      await drawTrades(root, doc, id, papel);
      const propor = nova.querySelector('[data-cc-troca-acao="nova"]');
      if (propor) propor.focus();
      return true;
    }
    const acao = button.dataset.ccTrocaAcao;
    const reservados = menos => new Set(trocas.filter(troca => troca.id !== menos && troca.meuLado && ['aberta', 'pronta'].includes(troca.estado)).flatMap(troca => troca.lados[troca.meuLado].oferta.itens.map(item => item.id)));
    if (acao === 'nova') {
      if (!regrasTroca || !doc.mesa) return true;
      nova.innerHTML = tradeForm(doc, { colegas, reservados: reservados('') });
      nova.querySelector('select').focus();
      return true;
    }
    const card = button.closest('[data-cc-troca]');
    const troca = card && trocas.find(item => item.id === card.dataset.ccTroca);
    if (!troca) return true;
    if (acao === 'mudar') {
      if (!regrasTroca || !doc.mesa) return true;
      nova.innerHTML = tradeForm(doc, { troca, reservados: reservados(troca.id) });
      nova.scrollIntoView({ block: 'nearest' });
      nova.querySelector('h4').setAttribute('tabindex', '-1');
      nova.querySelector('h4').focus();
      return true;
    }
    let answer = null;
    if (acao === 'aceitar') answer = await api(`api/trocas/${encodeURIComponent(troca.id)}/aceitar`, { method: 'POST', body: { versao: troca.versao } });
    if (acao === 'cancelar') {
      const eu = troca.meuLado;
      const titulo = !eu ? 'Cancelar a troca' : troca.estado === 'pronta' ? 'Desistir da troca' : eu === 'a' ? 'Retirar a proposta' : 'Recusar a proposta';
      const quem = eu ? `${troca.lados[otherSide(eu)].nome} fica sabendo, com a frase.` : `${troca.lados.a.nome} e ${troca.lados.b.nome} ficam sabendo, com a frase.`;
      const frase = await window.wikiPopup.prompt({
        title: titulo, html: `<p>A troca termina, e o que estava na oferta fica livre. ${esc(quem)}</p>`, label: 'Uma frase (opcional)',
        placeholder: eu === 'b' ? 'Ex.: só pela escopeta com a munição.' : '', maxlength: 200, ok: titulo.split(' ')[0], cancel: 'Voltar', danger: true
      });
      if (frase === null) return true;
      answer = await api(`api/trocas/${encodeURIComponent(troca.id)}/cancelar`, { method: 'POST', body: { motivo: frase } });
    }
    if (!answer) return true;
    if (answer.status !== 200) tradeSay(holder, answer.data.erro || 'Não consegui.', true);
    else if (acao === 'aceitar') tradeSay(holder, answer.data.troca.estado === 'concluida' ? 'Troca feita: os itens já estão nas fichas.' : answer.data.troca.estado === 'pronta' ? 'Os dois aceitaram: a troca espera o mestre abrir a mesa.' : 'Você aceitou esta versão.');
    else tradeSay(holder, 'A troca terminou.');
    await drawTrades(root, doc, id, papel);
    return true;
  }
  // Mandar o formulário: a proposta (POST) ou a mudança do seu lado (PUT, com a versão que a pessoa via: a velha volta com
  // o erro, e o formulário passa para a versão nova, depois de mostrar a oferta do outro como está).
  async function tradeSubmit(event, root, doc, id, papel) {
    const form = event.target.closest('[data-cc-troca-form]');
    if (!form) return false;
    event.preventDefault();
    const holder = root.querySelector('[data-cc-trocas]');
    const itens = [...form.querySelectorAll('input[name="item"]:checked')].map(marcado => {
      const qtd = form.querySelector(`[data-cc-troca-qtd="${CSS.escape(marcado.value)}"]`);
      return { id: marcado.value, quantidade: qtd ? Number(qtd.value) : 1 };
    });
    const oferta = { itens, eb: Number(form.elements.eb.value) || 0 };
    const trocaId = form.dataset.ccTrocaForm;
    const enviar = form.querySelector('[type="submit"]');
    enviar.disabled = true;
    const answer = trocaId
      ? await api(`api/trocas/${encodeURIComponent(trocaId)}`, { method: 'PUT', body: { oferta, versao: Number(form.dataset.versao) } })
      : await api('api/trocas', { method: 'POST', body: { de: id, para: form.elements.para.value, oferta, recado: form.elements.recado.value } });
    enviar.disabled = false;
    if (answer.status !== 200 && answer.status !== 201) {
      form.querySelector('[data-cc-troca-erro]').textContent = answer.data.erro || 'Não consegui mandar.';
      if (answer.data.troca) { form.dataset.versao = String(answer.data.troca.versao); const mudou = form.querySelector('[data-cc-troca-mudou]'); if (mudou) mudou.remove(); }
      await drawTrades(root, doc, id, papel);
      // A troca terminou (ou ficou pronta) no meio: o formulário saiu, e o erro vai para a linha de estado da aba.
      if (!form.isConnected) tradeSay(holder, answer.data.erro || 'Não consegui mandar.', true);
      return true;
    }
    holder.querySelector('[data-cc-trocas-nova]').innerHTML = '';
    tradeSay(holder, trocaId ? 'Oferta mudada: o seu lado fica aceito, e o outro confere de novo.' : `Proposta mandada para ${answer.data.troca.lados.b.nome}.`);
    await drawTrades(root, doc, id, papel);
    return true;
  }

  async function setupSheet(content, helpers) {
    esc = helpers.escapeHtml;
    const token = ++renderToken;
    const root = content.querySelector('#cc-root');
    const id = (helpers.target && helpers.target.section) || (window.playerAccount && window.playerAccount.selected());
    if (!id) { root.innerHTML = '<p>Escolha um personagem em Personagens (ou no menu da conta, no canto de cima).</p>'; return; }
    const [answer, me] = await Promise.all([api(`api/personagens/${id}`), identity()]);
    if (token !== renderToken) return;
    if (!answer.status) { root.innerHTML = offline; return; }
    // Os campos que faltarem (um personagem criado pela API, sem passar pelo criador) vêm do personagem em branco.
    const doc = answer.data.personagem && { ...blank(), ...answer.data.personagem };
    const papel = me.data.papel;
    if (!doc) { root.innerHTML = `<div class="callout">${esc(answer.data.erro || 'Personagem não encontrado.')}</div>`; return; }
    if (doc.publico) { root.innerHTML = `<div class="callout cc-identity">${portraitImg(doc.retrato, 'cc-portrait', doc.nome)}Esta é a ficha de outro jogador: você só vê o nome (<b>${esc(doc.nome)}</b>), as Roles (${esc(rolesLabel(doc))}) e o retrato.</div>`; return; }
    // O teto da campanha avisa na bancada (o C72): as regras da loja da campanha do personagem.
    if (SV) await loadShopRules(doc.campanha);
    if (token !== renderToken) return;
    // Como no exemplo da Ficha: o título da página vira o nome (o apelido em ciano), a linha de cima diz a campanha, e a
    // ficha tem duas colunas: o retrato, os STATs e os vitais do lado; o resto em abas. A grade do inventário carrega antes.
    await loadGrade();
    if (token !== renderToken) return;
    const parts = sheetHtml(doc);
    const head = content.querySelector('.page-head h2');
    if (head) head.innerHTML = `${esc(doc.nome || 'Sem nome')}${doc.apelido ? ` <span class="cc-handle">"${esc(doc.apelido)}"</span>` : ''}`;
    const eyebrow = content.querySelector('.page-head .eyebrow');
    if (eyebrow && activeCampaign()) eyebrow.textContent = `${activeCampaign().name} / personagem`;
    const lede = content.querySelector('.lede');
    if (lede) lede.innerHTML = parts.lede;
    // ?aba= vem da mesa da wiki, que abre a ficha já no inventário, sem trocar a aba lembrada.
    const saved = new URLSearchParams(location.search).get('aba') || (helpers.storage ? helpers.storage.get('ficha-aba') : null);
    const current = SHEET_TABS.some(([key]) => key === saved) ? saved : 'resumo';
    const panel = (key, html) => `<div class="cc-sheet-panel" data-cc-panel="${key}" role="tabpanel"${key === current ? '' : ' hidden'}>${html}</div>`;
    root.innerHTML = `<p class="cc-toolbar"><button class="action ghost" type="button" data-cc-edit>Editar</button><button class="action ghost" type="button" data-cc-shop>Loja</button><button class="action ghost" type="button" data-cc-print>Imprimir ou salvar em PDF</button><button class="action ghost" type="button" data-cc-back>Personagens</button></p>
      <div class="cc-vitals-strip" data-cc-part="faixa" role="group" aria-label="Vitais">${parts.faixa}</div>
      <div class="cc-sheet" data-cc-sheet-body data-cc-aba="${current}">
        <div class="cc-sheet-side" data-cc-part="lado">${parts.lado}</div>
        <div class="cc-sheet-main">
          <div class="cc-sheet-tabs" role="tablist" aria-label="Partes da ficha">${SHEET_TABS.map(([key, label]) => `<button type="button" class="map-filter cc-sheet-tab${key === current ? ' active' : ''}" role="tab" aria-selected="${key === current}" data-cc-tab="${key}">${label}</button>`).join('')}</div>
          ${panel('resumo', `${foundryBox(doc, papel)}<div data-cc-part="resumo">${parts.resumo}</div>`)}
          ${panel('pericias', `<div data-cc-part="pericias">${parts.pericias}</div>`)}
          ${panel('equipamento', `<div data-cc-part="equipamento">${parts.equipamento}</div>`)}
          ${panel('arsenal', `<div data-cc-part="arsenal">${parts.arsenal}</div>`)}
          ${panel('cyberware', `<div data-cc-part="cyberware">${parts.cyberware}</div>`)}
          ${panel('inventario', `<div data-cc-part="inventario">${parts.inventario}</div>`)}
          ${panel('compras', purchasesBox(doc))}
          ${panel('trocas', tradesBox())}
          ${panel('anotacoes', `${notesBox(doc, papel)}${papel === 'mestre' ? historyBox() : ''}`)}
        </div>
      </div>`;
    wireCyber(root);
    drawInventory(root, doc, id);
    drawTrades(root, doc, id, papel);
    if (papel === 'mestre') drawHistory(root, id);
    // Anotações: salvam sozinhas (um instante depois de parar de digitar), sem mudar a versão do personagem.
    const notes = root.querySelector('[data-cc-notes]');
    if (notes) {
      let timer = null;
      const status = root.querySelector('[data-cc-notes-status]');
      notes.oninput = () => {
        status.textContent = 'Salvando…';
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const answer = await api(`api/personagens/${id}/anotacoes`, { method: 'PUT', body: { texto: notes.value } });
          status.textContent = answer.status === 200 ? `Salvo às ${new Date(answer.data.anotacoes.atualizado).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.` : (answer.data.erro || 'Não consegui salvar.');
          status.classList.toggle('cc-bad', answer.status !== 200);
        }, 900);
      };
    }
    // A ficha muda durante a sessão (a mesa da wiki grava doc.jogo; o Foundry, doc.mesa): confere a cada 30 segundos
    // enquanto a página estiver aberta, e na hora em que o servidor avisa que a ficha da mesa chegou (o C110: o inventário
    // mexido no Foundry aparece aqui em menos de 2 s).
    {
      const stamp = item => `${(item.mesa || {}).recebido || ''}|${(item.jogo || {}).quando || ''}`;
      let seen = stamp(doc);
      let events = null;
      const refresh = async () => {
        if (token !== renderToken || !document.body.contains(root)) { clearInterval(timer); if (events) events.close(); return false; }
        const fresh = await api(`api/personagens/${id}`);
        const next = fresh.status === 200 && fresh.data.personagem;
        if (!next || stamp(next) === seen) return false;
        seen = stamp(next);
        Object.assign(doc, next);
        // Só as partes que a mesa muda: as anotações (que alguém pode estar escrevendo) e a aba aberta ficam.
        const redrawn = sheetHtml(doc);
        // A grade que se mexe se redesenha no lugar (o drawInventory, logo abaixo), sem passar pela só de leitura: um arraste
        // naquele instante não se perde.
        const live = Boolean((root.querySelector('[data-cc-grade]') || {}).ccDesligar);
        for (const key of ['lado', 'faixa', 'resumo', 'pericias', 'equipamento', 'inventario', 'arsenal', 'cyberware']) { const part = root.querySelector(`[data-cc-part="${key}"]`); if (part && !(key === 'inventario' && live)) part.innerHTML = redrawn[key]; }
        wireCyber(root);
        const buying = root.querySelector('[data-cc-panel="compras"]');
        if (buying) buying.innerHTML = purchasesBox(doc);
        const top = content.querySelector('.lede');
        if (top) top.innerHTML = redrawn.lede;
        drawInventory(root, doc, id);
        return true;
      };
      const timer = setInterval(refresh, 30000);
      if (window.EventSource) {
        events = new EventSource(`api/personagens/${encodeURIComponent(id)}/eventos`);
        events.addEventListener('mesa', async () => { if (!(await refresh()) && token === renderToken) drawInventory(root, doc, id); });
        // A ligação que volta (o servidor reiniciou): o aviso que chegou enquanto ela estava fora se perdeu, e a ficha
        // confere de novo. Na primeira vez nada mudou, e ela fica como está.
        events.addEventListener('open', () => { refresh(); });
        // Uma troca deste personagem mudou (o C127): o outro lado mexeu, aceitou ou recusou, ou a mesa fez a troca.
        events.addEventListener('troca', () => { if (token === renderToken) drawTrades(root, doc, id, papel); });
      }
    }
    root.onclick = async event => {
      const group = event.target.closest('[data-cc-grade-grupo]');
      if (group) {
        gradeGroup = group.dataset.ccGradeGrupo;
        root.querySelectorAll('[data-cc-grade-grupo]').forEach(button => { const on = button === group; button.classList.toggle('active', on); button.setAttribute('aria-selected', String(on)); });
        const holder = root.querySelector('[data-cc-grade]');
        if (holder) holder.dataset.grupo = gradeGroup;
        return;
      }
      const tab = event.target.closest('[data-cc-tab]');
      if (tab) {
        root.querySelectorAll('[data-cc-tab]').forEach(button => { const on = button === tab; button.classList.toggle('active', on); button.setAttribute('aria-selected', String(on)); });
        root.querySelectorAll('[data-cc-panel]').forEach(item => { item.hidden = item.dataset.ccPanel !== tab.dataset.ccTab; });
        // A aba Cyberware ocupa a ficha inteira na tela larga (o lado com o retrato e os Vitais recolhe; wiki.css).
        const body = root.querySelector('[data-cc-sheet-body]');
        if (body) body.dataset.ccAba = tab.dataset.ccTab;
        if (helpers.storage) helpers.storage.set('ficha-aba', tab.dataset.ccTab);
        return;
      }
      if (await tradeClick(event, root, doc, id, papel)) return;
      if (cyberClick(event, slot => helpers.openPage('loja', { section: id, cyber: slot }))) return;
      if (benchClick(event, root, doc, cat => helpers.openPage('loja', { section: id, cat }))) return;
      if (event.target.closest('[data-cc-print]')) return window.print();
      if (event.target.closest('[data-cc-send]')) return sendToGm(doc, papel, root);
      if (event.target.closest('[data-cc-jogar]')) return putInPlay(doc, root);
      const restore = event.target.closest('[data-cc-restore]');
      if (restore) {
        const sure = await window.wikiPopup.confirm({ title: 'Restaurar versão', html: `<p>Voltar <b>${esc(doc.nome || 'este personagem')}</b> para a versão <b>v${esc(restore.dataset.ccRestoreV)}</b>?</p><p class="note-status">A versão de agora vai para o histórico (dá para voltar). Quem estiver com o criador aberto precisa recarregar.</p>`, ok: 'Restaurar' });
        if (!sure) return;
        const answer = await api(`api/personagens/${id}/versoes/${encodeURIComponent(restore.dataset.ccRestore)}/restaurar`, { method: 'POST', body: {} });
        if (answer.status !== 200) return window.wikiPopup.toast(answer.data.erro || 'Não consegui restaurar.', { tone: 'bad' });
        window.wikiPopup.toast(`Versão v${answer.data.restaurada} restaurada.`);
        return setupSheet(content, helpers);
      }
      if (event.target.closest('[data-cc-edit]')) helpers.openPage('criador', { section: id });
      if (event.target.closest('[data-cc-shop]')) helpers.openPage('loja', { section: id });
      if (event.target.closest('[data-cc-back]')) helpers.openPage('personagens');
    };
    root.onsubmit = event => { tradeSubmit(event, root, doc, id, papel); };
  }

  // ================= Loja (componente usado no criador e na página Loja) =================
  // Regras da loja inicial (o que fica de fora da criação). Vêm do servidor; o mestre muda na engrenagem da Loja.
  const SHOP_TAG_NAMES = { exotica: 'armas exóticas', excelente: 'qualidade excelente', borgware: 'borgware', 'municao-rara': 'munição inteligente, biotoxina, EMP e sonífera', raro: 'Linear Frame, Cryotank e Cryopump', blackchrome: 'itens do Black Chrome' };
  // Cada campanha tem as suas: as carregadas são as da campanha do personagem aberto (ou da escolhida no menu).
  let shopRules = { teto: 1000, esconder: Object.keys(SHOP_TAG_NAMES).filter(tag => tag !== 'blackchrome'), liberados: [], bloqueados: [] };
  let shopRulesCampaign = null;
  // O relógio do servidor (o C100): o prazo da vitrine conta pelo "agora" dele, que vem com as regras (a diferença para o
  // relógio deste aparelho).
  let shopClock = 0;
  const shopNow = () => new Date(Date.now() + shopClock);
  // Segurar pedidos durante a sessão (a fase 6 da reestruturação de UX): a sessão da Agenda em que a Loja segura os
  // pedidos dos jogadores agora ({ ate }, do servidor), ou null. O jogador vê o aviso antes de enviar.
  let shopHold = null;
  const holdUntil = () => (shopHold && Date.parse(shopHold.ate) > shopNow().getTime() ? new Date(shopHold.ate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');
  async function loadShopRules(campaignId = (activeCampaign() || {}).id) {
    const answer = await api(`api/loja/regras${campaignQuery(campaignId)}`);
    if (answer.status === 200 && answer.data.regras) { shopRules = answer.data.regras; shopRulesCampaign = answer.data.campanha || null; shopHold = answer.data.segurando || null; }
    const server = answer.status === 200 ? Date.parse(answer.data.agora || '') : NaN;
    if (Number.isFinite(server)) shopClock = server - Date.now();
    return shopRules;
  }
  const saveShopRules = rules => api(`api/loja/regras${campaignQuery(shopRulesCampaign)}`, { method: 'PUT', body: rules });
  // Por que um item fica fora da criação ('' = está à venda).
  function hiddenReason(item, rules = shopRules) {
    if (rules.bloqueados.includes(item.id)) return 'escondido pelo mestre';
    if (rules.liberados.includes(item.id)) return '';
    // A modificação Cara (o C100, decisão do usuário de 2026-11-26): só no Night Market, como na loja da campanha.
    if (SV && SV.ehModCara(item)) return 'só no Night Market';
    if (item.preco > rules.teto) return `acima de ${eb(rules.teto)}`;
    const tag = (item.tags || []).find(name => rules.esconder.includes(name));
    return tag ? SHOP_TAG_NAMES[tag] : '';
  }

  // Kit sugerido do Pacote Completo: o pacote de Rato de Rua da Role, com a primeira opção de cada escolha.
  function suggestedKit(doc) {
    const pack = C.packages[(roleById(doc.role) || {}).tabelas];
    if (!pack) return [];
    const freeIds = new Set([...C.free2077.map(item => item.id), ...C.neuroportIncludes]);
    const list = [];
    for (const category of ['armas', 'equipamento', 'moda', 'cyberware']) {
      for (const entry of pack[category] || []) {
        for (const [id, qty] of entry.ou ? entry.ou[0] : [entry]) {
          const item = catalog.get(id);
          if (!item || (category === 'cyberware' && freeIds.has(id)) || roleFree(doc).some(free => free.id === id)) continue;
          list.push({ id, qtd: qty, item });
        }
      }
    }
    return list;
  }
  const kitCost = entries => entries.reduce((sum, entry) => sum + entry.item.preco * (entry.item.lote > 1 ? entry.qtd / entry.item.lote : entry.qtd), 0);
  // O kit à venda: sem o que a loja de criação esconde, e com a moda só até caber nos 800eb de moda
  // (a roupa de negócios do Exec, por exemplo, passaria).
  function kitFor(doc) {
    let fashion = 0;
    return suggestedKit(doc).filter(entry => !hiddenReason(entry.item)).filter(entry => {
      if (!isFashion(entry.item)) return true;
      const cost = kitCost([entry]);
      if (fashion + cost > C.completePackage.moda) return false;
      fashion += cost;
      return true;
    });
  }
  // Armas, armaduras, cyberdecks e bases de cyberware entram uma por linha: cada uma tem a sua montagem
  // (o segundo cyberbraço recebe outras opções). Munição e o resto somam na mesma linha.
  const addItem = (doc, id, qty, placement = {}) => {
    const item = catalog.get(id);
    if (item && (item.cyber || ['arma', 'armadura', 'deck'].includes(kindOf(item)))) {
      for (let i = 0; i < qty; i++) {
        const uid = `loja:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        (doc.itens = doc.itens || []).push({ uid, id, qtd: 1 });
        if (item.cyber && (placement.local || placement.em)) {
          doc.montagem = doc.montagem || {};
          doc.montagem[uid] = { local: placement.local || '', ...(placement.em ? { em: placement.em } : {}) };
        }
      }
      return;
    }
    const existing = (doc.itens || []).find(entry => entry.id === id);
    if (existing) existing.qtd += qty;
    else (doc.itens = doc.itens || []).push({ uid: `loja:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, id, qtd: qty });
  };

  // cyber: o slot escolhido na aba Cyberware da ficha ({ tipo, base, nome }); a loja mostra só o que serve nele.
  // ordem, faixa, livro e cabe: ordenar e filtrar (a fase 3 da reestruturação de UX); saldo: o que o personagem pode
  // gastar agora (cada loja diz antes de desenhar; null sem personagem).
  const shopState = { cat: 'armas', sub: '', busca: '', verTudo: false, painel: '', mostrar: 60, cyber: null, ordem: '', faixa: '', livro: '', cabe: false, saldo: null };
  // Peças comuns às duas lojas, no visual do exemplo da Loja: os chips de categoria com a contagem, a busca, os chips de
  // grupo, a grade de cartões (nome, etiquetas, números, preço e o botão) e, ao lado, a gaveta com o dinheiro e o pedido.
  // Numa coluna estreita (o passo 5 do criador, o celular) a gaveta vai para cima e cada quadro dela abre e fecha pelo título.
  const fold = text => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const NARROW_SHOP = 960;
  const narrowShop = target => target.clientWidth > 0 && target.clientWidth < NARROW_SHOP;
  // A janela mudou de largura e a Loja cruzou o limite (um celular girado, a janela arrastada): desenha de novo, para a
  // gaveta ir para cima ou voltar para o lado. Um observador por alvo; o da Loja anterior sai.
  function watchNarrow(target, draw) {
    if (typeof ResizeObserver !== 'function') return;
    if (target.shopResize) target.shopResize.disconnect();
    let narrow = narrowShop(target);
    target.shopResize = new ResizeObserver(() => {
      if (!target.isConnected || !target.querySelector('.shop-layout')) return;
      const now = narrowShop(target);
      if (now !== narrow) { narrow = now; draw(); }
    });
    target.shopResize.observe(target);
  }
  const PAGE = 60;
  // Os grupos se juntam pelo nome base: "Pistolas" mostra também as do Black Chrome (o cartão traz a etiqueta do livro).
  const subKey = sub => String(sub || '').replace(/ \((Black Chrome|Black Chrome Plus)\)$/, '');
  function drawerBox(target, id, title, html, attrs = '') {
    const narrow = narrowShop(target);
    const open = !narrow || shopState.painel === id;
    return `<section class="shop-box"><button type="button" class="shop-box-head${narrow && open ? ' active' : ''}" data-shop-painel="${id}" aria-expanded="${open}">${title}</button>
      <div class="cc-shop-panel" data-painel="${id}"${attrs}${open ? '' : ' hidden'}>${html}</div></section>`;
  }
  // Na coluna estreita, o título do quadro abre e fecha (um aberto por vez); na larga, os quadros ficam sempre abertos.
  function togglePanel(target, id) {
    if (!narrowShop(target)) return;
    shopState.painel = shopState.painel === id ? '' : id;
    for (const panel of target.querySelectorAll('[data-painel]')) panel.hidden = panel.dataset.painel !== shopState.painel;
    for (const tab of target.querySelectorAll('[data-shop-painel]')) {
      const on = tab.dataset.shopPainel === shopState.painel;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-expanded', String(on));
    }
  }
  // Os itens que passam pelos filtros (categoria e grupo, ou a busca em todas as categorias), e a barra dos filtros.
  // Vindo de um slot da aba Cyberware, só o cyberware daquele tipo (a base ou as opções), até escolher outro filtro.
  // natural: o + do braço ou da perna natural mostra só as peças únicas daquele tipo.
  const fitsSlot = (item, slot) => Boolean(item.cyber) && item.cyber.tipo === slot.tipo && (slot.base === undefined || Boolean(item.cyber.base) === slot.base) && (!slot.natural || isSinglePiece(item));
  function cyberPlacement(item, intent = {}, parents = []) {
    if (!item?.cyber) return {};
    let local = localSeguro(intent.local, item.cyber.tipo);
    let em = intent.em || '';
    const child = { item, qtd: 1 };
    const compatible = parents.filter(parent => parentFits(child, parent));
    if (em && em !== '-') {
      const parent = compatible.find(row => row.uid === em);
      if (parent) local = parent.local || '';
      else em = '-';
    } else if (!em && !item.cyber.base && NEEDS_BASE.includes(item.cyber.tipo)) {
      const candidates = local ? compatible.filter(row => row.local === local) : compatible;
      if (candidates.length === 1 && (!CW.locais(item.cyber.tipo).length || candidates[0].local)) {
        em = candidates[0].uid; local = candidates[0].local || '';
      }
    }
    return { local, em };
  }
  function cyberPlacementFields(item, placement, parents, prefix, key) {
    if (!item.cyber) return '';
    const places = CW.locais(item.cyber.tipo);
    const child = { item, qtd: 1 };
    const bases = parents.filter(parent => parent.uid && parentFits(child, parent));
    const local = places.length ? `<label class="cc-mount-field cy-placement">Local <select class="cy-location-select" data-${prefix}-local="${esc(key)}"><option value="">Local não definido</option>${places.map(place => `<option value="${place.id}"${place.id === placement.local ? ' selected' : ''}${item.cyber.base && parents.some(parent => parent.item?.cyber?.base && parent.local === place.id) && place.id !== placement.local ? ' disabled' : ''}>${esc(place.nome)}</option>`).join('')}</select></label>` : '';
    // A peça única sem base vai no membro natural do lado escolhido.
    const loose = isSinglePiece(item) ? `${inNaturalLimb(item.cyber.tipo)[0].toUpperCase()}${inNaturalLimb(item.cyber.tipo).slice(1)} do lado escolhido` : 'Comprar solto, escolher a base depois';
    const base = !item.cyber.base && NEEDS_BASE.includes(item.cyber.tipo) ? `<label class="cc-mount-field cy-placement">Base específica <select class="cy-location-select" data-${prefix}-em="${esc(key)}"><option value="-"${!placement.em || placement.em === '-' ? ' selected' : ''}>${esc(loose)}</option>${bases.map(parent => `<option value="${esc(parent.uid)}"${parent.uid === placement.em ? ' selected' : ''}>${esc(rowName(parent))}${parent.uid.startsWith('@') ? ' (deste pedido)' : ''}</option>`).join('')}</select></label>` : '';
    return local || base ? `<div class="cc-mount-controls cy-placement">${local}${base}</div>` : '';
  }
  function cyberPurchaseProblem(item, placement, parents) {
    if (!item.cyber) return '';
    if (CW.locais(item.cyber.tipo).length && !placement.local) return `Escolha esquerdo ou direito para ${item.nome}.`;
    if (item.cyber.base && placement.local && parents.some(parent => parent.item?.cyber?.base && parent.local === placement.local)) return `Já há uma base no ${CW.nome(placement.local).toLowerCase()}. Escolha outro local.`;
    if (isSinglePiece(item) && placement.local && (!placement.em || placement.em === '-') && parents.some(parent => parent.natural && parent.local === placement.local)) {
      return `Já há uma peça ${inNaturalLimb(item.cyber.tipo)} (${CW.nome(placement.local).toLowerCase()}). Escolha o outro lado ou compre ${item.cyber.tipo === 'cyberLeg' ? 'uma cyberperna' : 'um cyberbraço'}.`;
    }
    return '';
  }
  function shopFilter(items) {
    const terms = fold(shopState.busca).split(/\s+/).filter(Boolean);
    const slot = !terms.length && shopState.cyber;
    const counts = {};
    for (const item of items) counts[item.cat] = (counts[item.cat] || 0) + 1;
    if (slot) shopState.cat = 'cyberware';
    if (!counts[shopState.cat] && !terms.length) shopState.cat = (shop.categorias.find(category => counts[category.id]) || { id: shopState.cat }).id;
    const subs = [...new Set(items.filter(item => item.cat === shopState.cat).map(item => subKey(item.sub)))];
    if (shopState.sub && !subs.includes(shopState.sub)) shopState.sub = '';
    const visible = slot ? items.filter(item => fitsSlot(item, slot))
      : items.filter(item => (terms.length || item.cat === shopState.cat) && (!shopState.sub || terms.length || subKey(item.sub) === shopState.sub)
        && terms.every(term => fold(`${item.nome} ${item.en} ${item.sub} ${item.livro || ''} ${item.resumo || ''}`).includes(term)));
    const chip = (attr, value, label, active, count = '') => `<button type="button" class="map-filter shop-chip${active ? ' active' : ''}" ${attr}="${esc(value)}">${label}${count !== '' ? `<b>${count}</b>` : ''}</button>`;
    const filters = `<div class="cc-shop-filters">
      <div class="map-filter-list shop-rail">${shop.categorias.filter(category => counts[category.id]).map(category => chip('data-shop-cat', category.id, category.nome, category.id === shopState.cat && !terms.length, counts[category.id])).join('')}</div>
      <div class="cc-shop-row"><input type="search" class="shop-search" data-shop-busca placeholder="Buscar em todas as categorias" value="${esc(shopState.busca)}" aria-label="Buscar item"></div>
      ${terms.length ? `<p class="shop-hint">Buscando em todas as categorias: ${visible.length} ${visible.length === 1 ? 'item' : 'itens'}${visible.length ? ` (${shop.categorias.map(category => [category.nome, visible.filter(item => item.cat === category.id).length]).filter(([, n]) => n).map(([nome, n]) => `${esc(nome)} ${n}`).join(' · ')})` : ''}.</p>`
        : slot ? `<div class="map-filter-list shop-rail shop-subs"><button type="button" class="map-filter shop-chip active shop-slot" data-shop-slot aria-label="Tirar o filtro do slot">Para o slot: ${esc(slot.nome || slot.tipo)}<b>${visible.length}</b> <span aria-hidden="true">✕</span></button></div>`
        : subs.length > 1 ? `<div class="map-filter-list shop-rail shop-subs">${chip('data-shop-sub', '', 'Todos', !shopState.sub)}${subs.map(sub => chip('data-shop-sub', sub, esc(sub), sub === shopState.sub)).join('')}</div>` : ''}</div>`;
    const refined = refine(visible);
    // O balcão da categoria (sem busca e sem o filtro do slot: a busca ignora os balcões).
    const counter = SV && !terms.length && !slot ? counterBand(shopState.cat) : '';
    return { visible: refined, shown: refined.slice(0, shopState.mostrar), filters: filters + counter + sortBar(visible) };
  }
  // O balcão de Night City da categoria (a fase 6c da reestruturação de UX): quem atende, a frase e o retrato (o ícone
  // neon do balcão), numa faixa de até 72 px. Um atalho visual: a categoria, a busca e os filtros continuam os mesmos.
  function counterBand(categoria) {
    const balcao = SV.balcaoNaCampanha(categoria, shopRules);
    return `<div class="shop-balcao" data-balcao="${balcao.id}"><img class="shop-balcao-rosto" src="foundry-sistema/icones/neon/${balcao.icone}.svg" alt="" width="48" height="48"><div class="shop-balcao-texto"><b class="shop-balcao-nome">${esc(balcao.titulo)}${balcao.quem ? ` <span>· ${esc(balcao.quem)}</span>` : ''}</b><p class="shop-balcao-frase">“${esc(balcao.frase)}”</p></div></div>`;
  }
  // Ordenar e filtrar (a fase 3 da reestruturação de UX). O livro do item: o do catálogo, o 2077 pelo pacote do
  // Foundry, ou o RED. O dano médio ordena as armas.
  const bookOf = item => item.livro || (item.foundry && /^cpr-2077\./.test(item.foundry.pack) ? '2077' : 'RED');
  const damageOf = item => { const m = String((item.arma && item.arma.dano) || '').match(/(\d+)d(\d+)/); return m ? Number(m[1]) * (Number(m[2]) + 1) / 2 : 0; };
  const ORDERS = { '': 'Relevância', preco: 'Preço: menor', 'preco-': 'Preço: maior', nome: 'Nome', dano: 'Dano', humanidade: 'Humanidade: menor' };
  function refine(items) {
    const list = items.filter(item => (!shopState.faixa || bandOf(item)[1] === shopState.faixa) && (!shopState.livro || bookOf(item) === shopState.livro)
      && (!shopState.cabe || shopState.saldo === null || (Number(item.preco) || 0) <= shopState.saldo));
    const by = { preco: (a, b) => a.preco - b.preco, 'preco-': (a, b) => b.preco - a.preco, nome: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'), dano: (a, b) => damageOf(b) - damageOf(a),
      humanidade: (a, b) => ((a.cyber && Number(a.cyber.hl)) || 0) - ((b.cyber && Number(b.cyber.hl)) || 0) }[shopState.ordem];
    return by ? list.slice().sort(by) : list;
  }
  function sortBar(items) {
    const option = (value, label, current) => `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`;
    const orders = Object.entries(ORDERS).filter(([id]) => (id !== 'dano' || items.some(item => item.arma)) && (id !== 'humanidade' || items.some(item => item.cyber)));
    if (!orders.some(([id]) => id === shopState.ordem)) shopState.ordem = '';
    const books = [...new Set(items.map(bookOf))].sort();
    return `<div class="shop-sortbar"><label>Ordenar <select data-shop-ordem>${orders.map(([id, label]) => option(id, label, shopState.ordem)).join('')}</select></label>
      <label>Faixa <select data-shop-faixa>${option('', 'Todas', shopState.faixa)}${PRICE_BANDS.map(([, name]) => option(name, name, shopState.faixa)).join('')}</select></label>
      ${books.length > 1 ? `<label>Livro <select data-shop-livro>${option('', 'Todos', shopState.livro)}${books.map(book => option(book, book, shopState.livro)).join('')}</select></label>` : ''}
      ${shopState.saldo !== null ? `<label><input type="checkbox" data-shop-cabe${shopState.cabe ? ' checked' : ''}> Só o que cabe no saldo (${eb(Math.max(0, shopState.saldo))})</label>` : ''}</div>`;
  }
  // Os campos da barra de ordenar e filtrar (true = já tratou).
  function shopCommonChange(event, draw) {
    const field = event.target;
    const key = field.matches('[data-shop-ordem]') ? 'ordem' : field.matches('[data-shop-faixa]') ? 'faixa' : field.matches('[data-shop-livro]') ? 'livro' : field.matches('[data-shop-cabe]') ? 'cabe' : '';
    if (!key) return false;
    shopState[key] = key === 'cabe' ? field.checked : field.value;
    shopState.mostrar = PAGE;
    draw();
    return true;
  }
  const moreButton = (visible, shown) => (visible.length > shown.length ? `<p class="shop-more"><button type="button" class="action cc-ghost" data-shop-mais>Mostrar mais (${shown.length} de ${visible.length})</button></p>` : '');

  // ---------------- O cartão do item ----------------
  const INSTALL_PT = { mall: 'Shopping', clinic: 'Clínica', hospital: 'Hospital', notApplicable: 'Sem cirurgia', none: '—' };
  const shopTag = (text, color) => `<span class="shop-tag" style="--k2:${color}">${esc(text)}</span>`;
  function itemTags(item) {
    const tags = (item.tags || []);
    const out = [];
    if (item.arma && item.arma.oculta) out.push(shopTag('oculta', 'var(--c)'));
    if (/\(excelente\)/i.test(item.nome) || tags.includes('excelente')) out.push(shopTag('excelente', 'var(--c)'));
    if (/\(ruim\)/i.test(item.nome)) out.push(shopTag('ruim', 'var(--mu)'));
    if ((item.arma && item.arma.exotica) || tags.includes('exotica')) out.push(shopTag('exótica', 'var(--r)'));
    if (tags.includes('borgware')) out.push(shopTag('borgware', 'var(--r)'));
    if (item.foundry && /^cpr-2077\./.test(item.foundry.pack)) out.push(shopTag('2077', 'var(--y)'));
    if (item.livro) out.push(shopTag(item.livro, 'var(--y)'));
    return out.join('');
  }
  // Os números do cartão (quatro, no máximo), conforme o tipo do item.
  function itemStats(item) {
    const cells = [];
    const cell = (label, value) => cells.push(`<div><small>${label}</small><b>${esc(String(value))}</b></div>`);
    if (item.arma) {
      const a = item.arma;
      cell('Dano', a.dano || '—'); cell('CDT', a.cdt || '—'); cell('Pente', a.distancia && a.pente ? a.pente : '—'); cell('Mãos', a.maos || 1);
    } else if (item.armadura) {
      const a = item.armadura;
      if (a.escudo) cell('Escudo', `${a.escudo} HP`);
      else { cell('SP corpo', a.corpo || '—'); cell('SP cabeça', a.cabeca || '—'); }
      cell('Penalidade', a.penalidade ? `−${a.penalidade}` : '—');
    } else if (item.cyber) {
      const c = item.cyber;
      cell('Humanidade', `${c.hl}${c.rolagem && c.rolagem !== '0' ? ` (${c.rolagem})` : ''}`);
      cell('Instala', INSTALL_PT[c.instalacao] || c.instalacao || '—');
      cell(c.base ? 'Slots' : 'Ocupa', c.base ? c.slots : c.tamanho);
    } else if (item.programa) {
      const p = item.programa;
      cell('ATK', p.atk || '—'); cell('DEF', p.def || '—'); cell('REZ', p.rez || '—'); cell('Ocupa', p.tamanho ?? 1);
    } else if (item.deck) cell('Slots', item.deck.slots);
    else if (item.acessorio) cell('Ocupa', `${item.acessorio.tamanho} slot${item.acessorio.tamanho > 1 ? 's' : ''}`);
    else if (item.hardware) cell('Ocupa', `${item.hardware.tamanho} slot${item.hardware.tamanho > 1 ? 's' : ''}`);
    if (item.lote > 1) cell('Lote', item.lote);
    return cells.length ? `<div class="shop-stats">${cells.slice(0, 4).join('')}</div>` : '';
  }
  const priceOf = (item, bad = false) => `<span class="cc-shop-preco shop-price${bad ? ' cc-bad' : ''}">${Math.round(item.preco).toLocaleString('pt-BR')}<small>eb${item.lote > 1 ? ` / ${item.lote}` : ''}</small></span>`;
  // Linha de baixo do nome: o grupo, o livro (se o grupo não diz) e, nas armas, a perícia; o resumo só quando não há números.
  const subLine = item => [item.sub, item.livro && !String(item.sub).includes(item.livro) ? item.livro : '', item.arma && item.arma.pericia ? skillPt(item.arma.pericia) : '',
    itemStats(item) ? '' : item.resumo].filter(Boolean).join(' · ');
  // O cartão (a fase 3 da reestruturação de UX): o ícone neon do tipo (a mesma arte da mesa no Foundry 14), a faixa de
  // preço do RED (a raridade) e, na Loja da campanha, o alcance (só avisa: o mestre decide).
  const SHOP_ICONS = { armas: 'arma', municao: 'municao', armaduras: 'armadura', acessorios: 'upgrade', modificacoes: 'upgrade', equipamento: 'equipamento', netrunning: 'cyberdeck', cyberware: 'cyberware', moda: 'roupa', drogas: 'droga' };
  const iconOf = item => (item.programa ? 'programa' : /ve[ií]culo/i.test(item.sub || '') ? 'veiculo' : SHOP_ICONS[item.cat] || 'equipamento');
  const shopIcon = item => `<img class="shop-icon" src="foundry-sistema/icones/neon/${iconOf(item)}.svg" alt="" width="40" height="40" loading="lazy">`;
  // As categorias de preço do RED (p. 385), pelo preço de cada compra.
  const PRICE_BANDS = [[10, 'Barato', 'var(--mu)'], [20, 'Cotidiano', 'var(--mu)'], [50, 'Oneroso', 'var(--c)'], [100, 'Premium', 'var(--c)'], [500, 'Caro', 'var(--st-pendente)'], [1000, 'Muito caro', 'var(--st-pendente)'], [5000, 'Luxuoso', 'var(--st-erro)'], [Infinity, 'Super luxuoso', 'var(--st-erro)']];
  const bandOf = item => PRICE_BANDS.find(([top]) => (Number(item.preco) || 0) <= top);
  const shopBand = item => { const [, name, color] = bandOf(item); return `<span class="shop-band" style="--k3:${color}" title="Categoria de preço do RED">${name}</span>`; };
  // O alcance (RED p. 385 e Kit p. 26): sem um Fixer ou um Night Market, só até Premium (100eb); acima, o fabricante
  // vende pelo dobro. O Fixer chega lá (a Role); a vitrine aberta do Night Market também.
  const reachOf = (item, doc) => {
    if ((Number(item.preco) || 0) <= 100) return '';
    if (doc && doc.role === 'fixer') return '<small class="shop-reach ok">Ao seu alcance (Fixer)</small>';
    if (SV && SV.vitrineAberta(shopRules, shopNow()).includes(item.id)) return '<small class="shop-reach ok">No Night Market aberto</small>';
    return `<small class="shop-reach" title="Sem um Fixer ou um Night Market, só se compra até Premium (100eb). Direto do fabricante, sai pelo dobro (Kit p. 26).">Precisa de Fixer ou Night Market (ou do fabricante: ${eb(item.preco * 2)})</small>`;
  };
  const shopCard = (item, { open, badges = '', notes = '', foot = '', extraClass = '', reach = '' }) => `<article class="cc-shop-item shop-card${item.desc ? ' cc-has-desc' : ''}${open ? ' cc-open' : ''}${extraClass}" data-shop-row="${item.id}">
    <header class="cc-shop-info">${shopIcon(item)}<b>${esc(item.nome)}</b>${shopBand(item)}${badges}</header>${reach}
    ${itemTags(item) ? `<div class="shop-tags">${itemTags(item)}</div>` : ''}
    <small class="cc-shop-sub">${esc(subLine(item))}</small>${notes}
    ${itemStats(item)}
    ${item.desc ? `<p class="cc-desc">${esc(item.desc)}</p>` : ''}
    <footer class="shop-foot">${foot}</footer></article>`;
  const badge = (text, kind) => `<small class="cc-badge cc-${kind}">${text}</small>`;
  // Redesenha guardando a rolagem da página (comprar um item lá embaixo não volta para o topo).
  function keepingScroll(target, paint, reset) {
    const y = window.scrollY;
    paint();
    if (!reset) window.scrollTo(0, y);
    if (shopState.alvo && target.querySelector('[data-shop-busca]')) showShopTarget(target);
    // No celular as categorias rolam de lado: a escolhida fica à vista.
    const chips = target.querySelector('.cc-shop-filters .map-filter-list');
    const active = chips && chips.querySelector('.active');
    if (active && chips.scrollWidth > chips.clientWidth) chips.scrollLeft += active.getBoundingClientRect().left - chips.getBoundingClientRect().left - 8;
  }
  // O item pedido por um cartão do catálogo: rola até ele e acende; fora da loja deste personagem, diz por quê. Uma vez só.
  function showShopTarget(target) {
    const item = catalog.get(shopState.alvo);
    shopState.alvo = null;
    const row = target.querySelector(`[data-shop-row="${item.id}"]`);
    if (row) {
      row.scrollIntoView({ block: 'center' });
      // O foco vai para o item (o leitor de tela lê o cartão; o Tab segue para o botão dele).
      row.tabIndex = -1;
      row.focus({ preventScroll: true });
      row.classList.add('shop-momento');
      row.addEventListener('animationend', () => row.classList.remove('shop-momento'), { once: true });
      return;
    }
    const reason = hiddenReason(item);
    target.insertAdjacentHTML('afterbegin', `<p class="callout" role="status" data-shop-alvo-fora>${esc(item.nome)} não aparece na loja deste personagem${reason ? ` (${esc(reason)})` : ''}.</p>`);
  }
  // Eventos comuns: categoria, grupo, busca, mostrar mais, abrir quadro da gaveta e abrir a descrição do cartão. true = já tratou.
  function shopCommonClick(event, target, draw, openRows) {
    const cat = event.target.closest('[data-shop-cat]');
    if (cat) { shopState.cat = cat.dataset.shopCat; shopState.sub = ''; shopState.busca = ''; shopState.cyber = null; shopState.mostrar = PAGE; draw(true); return true; }
    const sub = event.target.closest('[data-shop-sub]');
    if (sub) { shopState.sub = sub.dataset.shopSub; shopState.mostrar = PAGE; draw(); return true; }
    if (event.target.closest('[data-shop-slot]')) { shopState.cyber = null; shopState.mostrar = PAGE; draw(true); return true; }
    if (event.target.closest('[data-shop-mais]')) { shopState.mostrar += PAGE; draw(); return true; }
    const tab = event.target.closest('[data-shop-painel]');
    if (tab) { togglePanel(target, tab.dataset.shopPainel); return true; }
    const row = event.target.closest('[data-shop-row]');
    if (row && !event.target.closest('button, select, input, a, textarea')) {
      const id = row.dataset.shopRow;
      if (openRows.has(id)) openRows.delete(id); else openRows.add(id);
      row.classList.toggle('cc-open', openRows.has(id));
      return true;
    }
    return false;
  }
  function shopSearchInput(event, target, draw) {
    if (!event.target.matches('[data-shop-busca]')) return false;
    shopState.busca = event.target.value;
    shopState.cyber = null;
    shopState.mostrar = PAGE;
    const position = event.target.selectionStart;
    draw();
    const input = target.querySelector('[data-shop-busca]');
    input.focus();
    try { input.setSelectionRange(position, position); } catch { /* campo sem cursor */ }
    return true;
  }

  // ================= Loja inicial (antes do Foundry) =================
  // doc pode faltar (o mestre olhando a loja sem personagem): aí só navega e ajusta as regras.
  function renderShop(target, doc, { onChange = () => {}, readOnly = false, gm = false, onRules } = {}) {
    const canBuy = Boolean(doc) && !readOnly;
    const openRows = new Set();
    const placements = new Map();
    const placementFor = item => {
      const intent = placements.get(item.id) || (shopState.cyber && fitsSlot(item, shopState.cyber) ? shopState.cyber : {});
      const choice = cyberPlacement(item, intent, doc ? assembly(doc).rows : []);
      if (item.cyber) placements.set(item.id, choice);
      return choice;
    };
    const paint = () => {
      const cash = doc ? money(doc) : null;
      const showHidden = gm && shopState.verTudo;
      const available = shop.itens.filter(item => showHidden || !hiddenReason(item));
      const hiddenCount = shop.itens.length - shop.itens.filter(item => !hiddenReason(item)).length;
      shopState.saldo = cash ? cash.saldo : null;
      const { visible, shown, filters } = shopFilter(available);
      const owned = new Map();
      if (doc) for (const entry of inventory(doc)) owned.set(entry.id, (owned.get(entry.id) || 0) + entry.qtd);
      const bought = doc ? assembly(doc).rows.filter(entry => entry.origem === 'loja') : [];
      const kit = doc && doc.metodo === 'pacote' && canBuy ? kitFor(doc) : [];
      const kitMain = kit.filter(entry => !isFashion(entry.item));
      const kitFashion = kit.filter(entry => isFashion(entry.item));
      // O que sobra para este item: a moda gasta primeiro a verba de moda.
      const spare = item => (!cash ? Infinity : isFashion(item) ? cash.saldo + Math.max(0, cash.moda - cash.usadoModa) : cash.saldo);
      const foot = item => {
        const reason = hiddenReason(item);
        const buy = canBuy && !reason ? `<button class="action" type="button" data-shop-buy="${item.id}">Comprar</button>` : '';
        const rule = gm ? (reason
          ? `<button class="action cc-ghost" type="button" data-shop-allow="${item.id}">Liberar</button>`
          : `<button class="action cc-ghost cc-ghost-danger" type="button" data-shop-block="${item.id}" title="Tirar da loja de criação">Esconder</button>`) : '';
        return `${priceOf(item, item.preco > spare(item))}<span class="shop-buttons">${rule}${buy}</span>`;
      };
      const boughtList = bought.length
        ? `<ul class="cc-items cc-bought">${bought.map(entry => `<li><span><b>${esc(entry.item.nome)}</b> ×${entry.qtd}<small>${esc(entry.item.sub)}${entry.item.cyber && CW.locais(entry.item.cyber.tipo).length ? ` · ${esc(CW.nome(entry.local))}` : ''}</small></span><span class="shop-line-end"><b>${eb(lineCost(entry))}</b>${readOnly ? '' : `<button class="action cc-ghost cc-ghost-danger" type="button" data-shop-return="${entry.uid}">Devolver</button>`}</span></li>`).join('')}</ul>`
        : '<p class="note-status">Nada comprado ainda.</p>';
      const wallet = cash ? `<section class="shop-box shop-wallet-box"><div class="cc-wallet shop-wallet"><span class="wl-main"><small>Dinheiro: </small><b class="${cash.saldo < 0 ? 'cc-bad' : ''}">${eb(cash.saldo)}</b><small> de ${eb(cash.inicial)}</small></span>${cash.moda ? `<span class="wl-sub" title="Só moda e fashionware; a sobra some">Moda: <b>${eb(cash.usadoModa)}</b> de ${eb(cash.moda)}</span>` : ''}${cash.moradia ? `<span class="wl-sub">Moradia (1º mês): <b>${eb(cash.moradia)}</b></span>` : ''}</div></section>` : '';
      target.innerHTML = `<div class="shop-layout${doc ? '' : ' shop-solo'}${narrowShop(target) ? ' shop-narrow' : ''}">
        <div class="shop-main">
          ${readOnly && doc ? '<div class="callout">Este personagem já está no Foundry: a loja inicial fechou. As compras agora são pedidos na Loja da campanha: o mestre aprova, e o Foundry entrega na ficha.</div>' : ''}
          ${kit.length ? `<div class="cc-kit shop-kit"><span><b>Kit sugerido</b> (Rato de Rua de ${esc(roleName(doc.role))}): ${eb(kitCost(kitMain))}${kitFashion.length ? ` + ${eb(kitCost(kitFashion))} de moda` : ''}. Depois dá para devolver item por item.</span><button class="action" type="button" data-shop-kit>Comprar o kit</button></div>` : ''}
          ${filters}
          ${hiddenCount && !showHidden ? `<p class="note-status shop-note">${hiddenCount} itens avançados ficam fora da loja de criação (acima de ${eb(shopRules.teto)}, ${shopRules.esconder.map(tag => SHOP_TAG_NAMES[tag]).join(', ') || 'nenhuma etiqueta'}${SV ? ', as modificações Caras, só no Night Market' : ''}). O mestre libera o que quiser.</p>` : ''}
          <div class="cc-shop-list shop-grid">${shown.map(item => {
            const reason = hiddenReason(item);
            const has = owned.get(item.id);
            return shopCard(item, { open: openRows.has(item.id), extraClass: `${reason ? ' cc-hidden-item' : ''}${has ? ' shop-in' : ''}`, badges: has ? badge(`tem ${has}`, 'ok') : '', notes: (gm && reason ? `<small class="cc-bad shop-reason">fora da criação: ${esc(reason)}</small>` : '') + (canBuy && item.cyber ? cyberPlacementFields(item, placementFor(item), assembly(doc).rows, 'shop', item.id) : ''), foot: foot(item) });
          }).join('') || '<p class="shop-empty">Nada encontrado.</p>'}</div>
          ${moreButton(visible, shown)}
        </div>
        ${doc ? `<div class="shop-drawer cc-shop-bar">${wallet}<p class="cc-shop-msg" id="cc-shop-msg" role="status"></p>
          ${drawerBox(target, 'comprado', `Comprados <b class="cc-count">${bought.length}</b>`, boughtList, ' data-cc-bought')}</div>` : ''}
      </div>`;
    };
    const draw = (reset = false) => keepingScroll(target, paint, reset);
    watchNarrow(target, draw);
    const say = (text, bad = false) => { const el = target.querySelector('#cc-shop-msg'); if (el) { el.textContent = text; el.classList.toggle('cc-bad', bad); } };
    // O mestre libera ou esconde um item: grava as regras no servidor na hora.
    async function changeRules(change) {
      const rules = { ...shopRules, liberados: [...shopRules.liberados], bloqueados: [...shopRules.bloqueados] };
      change(rules);
      const answer = await saveShopRules(rules);
      if (answer.status === 200) shopRules = answer.data.regras;
      draw();
      if (onRules) onRules();
    }
    target.onclick = async event => {
      if (shopCommonClick(event, target, draw, openRows)) return;
      const allow = event.target.closest('[data-shop-allow]');
      if (allow) return changeRules(rules => { rules.bloqueados = rules.bloqueados.filter(id => id !== allow.dataset.shopAllow); if (hiddenReason(catalog.get(allow.dataset.shopAllow), rules)) rules.liberados.push(allow.dataset.shopAllow); });
      const block = event.target.closest('[data-shop-block]');
      if (block) return changeRules(rules => { rules.liberados = rules.liberados.filter(id => id !== block.dataset.shopBlock); rules.bloqueados.push(block.dataset.shopBlock); });
      if (!canBuy) return;
      if (event.target.closest('[data-shop-kit]')) {
        const kit = kitFor(doc);
        const cash = money(doc);
        const main = kitCost(kit.filter(entry => !isFashion(entry.item)));
        const fashion = kitCost(kit.filter(entry => isFashion(entry.item)));
        const sure = await wikiPopup.confirm({
          title: 'Comprar o kit sugerido',
          html: `<p>O pacote de Rato de Rua de <b>${esc(roleName(doc.role))}</b>, ${kit.length} itens. Depois dá para devolver item por item.</p>
            <ul class="popup-list">${kit.map(entry => `<li><span class="popup-item">${esc(entry.item.nome)}${entry.qtd > 1 ? ` ×${entry.qtd}` : ''}${isFashion(entry.item) ? ' <small>moda</small>' : ''}</span><span class="popup-price">${eb(kitCost([entry]))}</span></li>`).join('')}</ul>
            <p class="popup-total"><span>Kit: <b>${eb(main)}</b>${fashion ? ` + <b>${eb(fashion)}</b> de moda` : ''}</span><span>Você tem: <b class="${cash.saldo < main ? 'cc-bad' : ''}">${eb(cash.saldo)}</b></span></p>`,
          ok: `Comprar (${eb(main + fashion)})`
        });
        if (!sure) return;
        for (const entry of kit) addItem(doc, entry.id, entry.qtd);
        draw();
        const after = money(doc);
        say(after.saldo < 0 ? `Kit comprado, mas faltam ${eb(-after.saldo)}: devolva algo.` : `Kit comprado. Sobram ${eb(after.saldo)}.`, after.saldo < 0);
        return onChange();
      }
      const buy = event.target.closest('[data-shop-buy]');
      if (buy) {
        const item = catalog.get(buy.dataset.shopBuy);
        const placement = placementFor(item);
        const problem = cyberPurchaseProblem(item, placement, assembly(doc).rows);
        if (problem) return say(problem, true);
        addItem(doc, item.id, item.lote > 1 ? item.lote : 1, placement);
        draw();
        const cash = money(doc);
        const needs = missingFoundations(doc).find(entry => entry.id === item.id);
        const natural = isSinglePiece(item) && assembly(doc).rows.some(row => row.id === item.id && row.natural && row.local === placement.local);
        say(cash.saldo < 0 ? `Sem dinheiro: faltam ${eb(-cash.saldo)}. Devolva algo.` : needs ? `${item.nome} precisa da base certa (veja os avisos).`
          : natural ? `Comprado: ${item.nome}, ${inNaturalLimb(item.cyber.tipo)} (${CW.nome(placement.local).toLowerCase()}).` : `Comprado: ${item.nome}.`, cash.saldo < 0 || Boolean(needs));
        return onChange();
      }
      const giveBack = event.target.closest('[data-shop-return]');
      if (giveBack) {
        const entry = (doc.itens || []).find(item => item.uid === giveBack.dataset.shopReturn);
        if (entry) {
          const item = catalog.get(entry.id);
          entry.qtd -= item && item.lote > 1 ? item.lote : 1;
          if (entry.qtd <= 0) doc.itens = doc.itens.filter(other => other !== entry);
        }
        draw();
        return onChange();
      }
    };
    target.onchange = event => {
      if (shopCommonChange(event, draw)) return;
      const field = event.target;
      const id = field.dataset.shopLocal || field.dataset.shopEm;
      if (!id) return;
      const item = catalog.get(id);
      const placement = { ...placementFor(item) };
      if (field.matches('[data-shop-local]')) { placement.local = field.value; if (placement.em !== '-') placement.em = ''; }
      else if (field.matches('[data-shop-em]')) placement.em = field.value;
      else return;
      placements.set(id, cyberPlacement(item, placement, assembly(doc).rows));
      draw();
    };
    target.oninput = event => shopSearchInput(event, target, draw);
    draw(true);
    return { redraw: () => draw() };
  }

  // ================= Loja da campanha (depois do Foundry) =================
  // O jogador monta um pedido com qualquer item do catálogo; o mestre aprova ou recusa; o Foundry do mestre entrega
  // (cria os itens na ficha, desconta o dinheiro, carrega a arma e encaixa o acessório ou o programa onde o jogador
  // escolheu). Cyberware chega sem instalar: o mestre instala pela ficha do Foundry, que cobra e rola a Humanidade.
  // O dinheiro e os itens de onde escolher vêm da ficha da mesa (doc.mesa).
  const ORDER_STATUS = { pendente: 'esperando o mestre', contraproposta: 'o mestre mudou o preço: aceite ou recuse', aprovado: 'aprovado, esperando o Foundry entregar', entregue: 'entregue', recusado: 'recusado', cancelado: 'cancelado' };
  // As cores de estado são fixas (wiki.css, --st-*): não mudam com o tema.
  const ORDER_CHIP = { pendente: ['Pendente', 'var(--st-pendente)'], contraproposta: ['Contraproposta', 'var(--st-pendente)'], aprovado: ['Aprovado', 'var(--st-aprovado)'], entregue: ['Entregue', 'var(--st-entregue)'], recusado: ['Recusado', 'var(--st-erro)'], cancelado: ['Cancelado', 'var(--st-cancelado)'] };
  // A contraproposta do mestre (a fase 6 da reestruturação de UX): as linhas com o preço novo, o total e o motivo. O
  // jogador aceita ou recusa; o mestre vê o mesmo, esperando a resposta.
  const offerBox = (pedido, { buttons = false } = {}) => {
    const ajuste = pedido.ajuste || { precos: {}, total: pedido.total };
    const lines = pedido.itens.filter(line => line.uid in ajuste.precos);
    return `<div class="shop-offer" data-pedido-oferta="${esc(pedido.id)}"><p>Contraproposta: <s>${eb(pedido.total)}</s> → <b>${eb(ajuste.total)}</b></p>
      <ul>${lines.map(line => `<li>${esc(line.nome)}${line.qtd > 1 ? ` ×${line.qtd}` : ''}: <s>${eb(line.preco)}</s> → <b>${eb(ajuste.precos[line.uid])}</b>${line.lote > 1 ? ` por ${line.lote}` : ' cada'}</li>`).join('')}</ul>
      ${ajuste.motivo ? `<p>“${esc(ajuste.motivo)}”</p>` : ''}
      ${buttons ? `<div class="cc-mount-controls"><button type="button" class="action" data-pedido-aceitar="${esc(pedido.id)}">Aceitar · ${eb(ajuste.total)}</button><button type="button" class="action cc-ghost cc-ghost-danger" data-pedido-cancelar="${esc(pedido.id)}">Recusar</button></div>` : ''}</div>`;
  };
  const statusChip = status => { const [label, color] = ORDER_CHIP[status] || [status, 'var(--st-cancelado)']; return `<span class="shop-status" style="--k:${color}">${label}</span>`; };
  // O pedido em montagem, por personagem. Fica guardado neste aparelho: recarregar a página ou fechar a aba do celular
  // não perde o pedido. Só as linhas de itens que o catálogo ainda tem voltam.
  const carts = new Map();
  const CART_KEY = id => `fieldbook-pedido:${id}`;
  const savedCart = id => {
    try {
      const lines = JSON.parse(localStorage.getItem(CART_KEY(id)) || '[]');
      return Array.isArray(lines) ? lines.filter(line => line && catalog.get(line.id) && Number(line.qtd) > 0) : [];
    } catch { return []; }
  };
  const saveCart = (id, cart) => {
    try { if (cart.length) localStorage.setItem(CART_KEY(id), JSON.stringify(cart)); else localStorage.removeItem(CART_KEY(id)); } catch { /* sem espaço ou bloqueado: fica só na memória */ }
  };
  // O dinheiro já prometido: os pedidos esperando o mestre e os aprovados que ainda não chegaram na ficha (o presente
  // do mestre não cobra). Na mesa da wiki, aprovar já entrega: só os pendentes contam.
  const committedMoney = (doc, naWiki) => (doc.pedidos || [])
    .filter(pedido => !pedido.presente && (pedido.status === 'pendente' || (!naWiki && pedido.status === 'aprovado')))
    .reduce((sum, pedido) => sum + (Number(pedido.total) || 0), 0);
  let catalogByEn = null;
  const catalogEntryOf = name => {
    if (!catalogByEn) catalogByEn = new Map([...shop.itens].reverse().map(item => [item.en, item]));
    return catalogByEn.get(name) || null;
  };
  const catalogItemOf = item => catalog.get(item.idCatalogo) || catalogEntryOf(item.nomeCatalogo || item.nome);
  const cartCost = line => { const item = catalog.get(line.id); return item ? item.preco * (item.lote > 1 ? line.qtd / item.lote : line.qtd) : 0; };
  const ONE_PER_LINE = ['arma', 'armadura', 'deck', 'cyberBase', 'cyberOpcao'];

  function renderCampaignShop(target, doc, { gm = false } = {}) {
    const restored = !carts.has(doc.id) ? savedCart(doc.id) : null;
    // O aviso de que o pedido guardado voltou fica até o primeiro clique na loja.
    let restoredNote = restored && restored.length ? `Seu pedido em montagem voltou: ${restored.length} ${restored.length === 1 ? 'linha' : 'linhas'}.` : '';
    const cart = carts.get(doc.id) || restored || [];
    carts.set(doc.id, cart);
    const openRows = new Set();
    // Quem entrega: o Foundry (o personagem está nele) ou a wiki (só na mesa da wiki: o dinheiro e os itens são os da
    // ficha de jogo, doc.jogo).
    const naWiki = !doc.mesa && Boolean(doc.jogo);
    const quemEntrega = naWiki || daWiki(doc) ? 'a wiki' : 'o Foundry';
    let tableRows = [];
    const onSheet = new Map();
    // Itens da ficha (com uid da wiki) como "linhas" da montagem, para conferir onde cada coisa encaixa, e quantos de
    // cada item ela já tem. Na mesa da wiki: o que veio da criação e o que a loja já entregou.
    const recalcular = () => {
      const mesa = doc.mesa || null;
      onSheet.clear();
      if (naWiki) {
        const linhas = [...((doc.resultado && doc.resultado.itens) || []), ...((doc.jogo && doc.jogo.compras) || [])];
        tableRows = linhas.filter(line => line && line.uid && catalog.get(line.id)).map(line => ({ uid: line.uid, nome: line.renomear || line.nome || catalog.get(line.id).nome, item: catalog.get(line.id), local: line.local || '', qtd: Number(line.qtd) || 1,
          dentro: linhas.filter(other => other && other.em === line.uid).map(other => other.nome || (catalog.get(other.id) || {}).nome || '') }));
        for (const line of linhas) if (line && catalog.get(line.id)) onSheet.set(line.id, (onSheet.get(line.id) || 0) + (Number(line.qtd) || 1));
        return;
      }
      // A base do membro natural (Meat Arm, Meat Leg) já tem a peça única dela: não recebe pedido.
      tableRows = ((mesa && mesa.itens) || []).filter(item => parentRef(item) && !CW.baseNatural(item.nome)).map(item => ({ uid: parentRef(item), nome: item.nome, item: catalogItemOf(item) || (item.cyber ? { nome: item.nome, cyber: { ...item.cyber, base: item.base } } : null), local: item.local || '', qtd: 1, dentro: item.dentro || [] })).filter(row => row.item);
      // Pelo nome do Foundry.
      for (const entry of (mesa && mesa.itens) || []) {
        const item = catalogItemOf(entry);
        if (item) onSheet.set(item.id, (onSheet.get(item.id) || 0) + (Number(entry.qtd) || 1));
      }
    };
    recalcular();
    const freeIn = row => capacityOf(row) - row.dentro.reduce((sum, name) => sum + (catalogEntryOf(name) ? sizeOf({ item: catalogEntryOf(name), qtd: 1 }) : 0), 0);
    // O mestre que abre a loja com pedido esperando já cai na lista de pedidos; o jogador, com uma contraproposta.
    if (!shopState.painel && (doc.pedidos || []).some(pedido => pedido.status === (gm ? 'pendente' : 'contraproposta'))) shopState.painel = 'pedidos';
    const paint = () => {
      const total = cart.reduce((sum, line) => sum + cartCost(line), 0);
      const moneyNow = doc.mesa ? Number(doc.mesa.dinheiro) || 0 : naWiki && window.characterGame ? window.characterGame.valores(doc).dinheiro : null;
      shopState.saldo = moneyNow === null ? null : moneyNow - committedMoney(doc, naWiki || daWiki(doc)) - total;
      // O Night Market (o C72): a modificação Cara fora da vitrine aberta não aparece para o jogador; o mestre vê tudo.
      const { visible, shown, filters } = shopFilter(gm || !SV ? shop.itens : shop.itens.filter(item => !SV.foraDaVitrine(item, shopRules, shopNow())));
      const nightBadge = item => (!SV ? ''
        : SV.vitrineAberta(shopRules, shopNow()).includes(item.id) ? badge(`Night Market até ${diaBr(shopRules.nightMarket.ate)}`, 'ok')
          : gm && SV.ehModCara(item) && SV.foraDaVitrine(item, shopRules, shopNow()) ? badge('fora do Night Market', 'wait') : '');
      // A faixa do Night Market aberto (a fase 6): onde, com quem, até quando e o que ele vende.
      const marketOpen = SV ? SV.vitrineAberta(shopRules, shopNow()).map(id => catalog.get(id)).filter(Boolean) : [];
      const marketBand = marketOpen.length ? `<p class="shop-nm-faixa" data-nm-faixa><b>Night Market aberto até ${diaBr(shopRules.nightMarket.ate)}</b>${nightMarketWhere(shopRules.nightMarket) ? `: ${esc(nightMarketWhere(shopRules.nightMarket))}` : ''}. À venda: ${marketOpen.map(item => esc(item.nome)).join(', ')}.</p>` : '';
      const money = doc.mesa ? Number(doc.mesa.dinheiro) || 0 : naWiki && window.characterGame ? window.characterGame.valores(doc).dinheiro : null;
      // O livre desconta os pedidos já enviados (pendentes e aprovados a caminho): dois pedidos de 800 com 1.000eb não
      // passam os dois.
      const committed = committedMoney(doc, naWiki || daWiki(doc));
      const free = money === null ? null : money - committed;
      // O presente do mestre (o C118) não cobra: o saldo depois dele é o mesmo, e o botão diz que é presente.
      const gift = gm && Boolean(target.dataset.presente);
      const left = free === null ? null : free - (gift ? 0 : total);
      saveCart(doc.id, cart);
      const inCart = new Map();
      for (const line of cart) inCart.set(line.id, (inCart.get(line.id) || 0) + line.qtd);
      // Onde cada linha do pedido pode ir: um item da ficha ou outra linha do pedido ("@N").
      const lineRows = cart.map((line, index) => ({ uid: `@${index}`, nome: (catalog.get(line.id) || {}).nome, item: catalog.get(line.id), local: line.local || '', qtd: line.qtd, dentro: [] }));
      const placeSelect = (line, index) => {
        const child = { item: catalog.get(line.id), qtd: line.qtd };
        const kind = kindOf(child.item);
        if (child.item.cyber) {
          const parents = [...tableRows, ...lineRows.filter(row => row.uid !== `@${index}`)];
          Object.assign(line, cyberPlacement(child.item, line, parents));
          return cyberPlacementFields(child.item, line, parents, 'pedido', index);
        }
        if (!['acessorio', 'deckItem'].includes(kind)) return '';
        const parents = [...tableRows.filter(row => parentFits(child, row) && freeIn(row) >= sizeOf(child)), ...lineRows.filter(row => row.uid !== `@${index}` && parentFits(child, row))];
        return `<label class="cc-mount-field">${kind === 'acessorio' ? 'Encaixar em' : 'Instalar em'} <select data-pedido-em="${index}"><option value="">solto, no inventário</option>${parents.map(row => `<option value="${esc(row.uid)}"${row.uid === line.em ? ' selected' : ''}>${esc(row.nome)}${row.uid.startsWith('@') ? ' (deste pedido)' : ''}</option>`).join('')}</select></label>`;
      };
      const ammoSelect = (line, index) => {
        const weapon = { item: catalog.get(line.id), qtd: 1 };
        if (kindOf(weapon.item) !== 'arma' || !weapon.item.arma.distancia || !weapon.item.arma.pente) return '';
        const ammo = [...tableRows.filter(row => kindOf(row.item) === 'municao' && ammoFits(row, weapon)), ...lineRows.filter(row => kindOf(row.item) === 'municao' && ammoFits(row, weapon))];
        return `<label class="cc-mount-field">Munição <select data-pedido-municao="${index}"><option value="">descarregada</option>${ammo.map(row => `<option value="${esc(row.uid)}"${row.uid === line.municao ? ' selected' : ''}>${esc(row.nome)}${row.uid.startsWith('@') ? ' (deste pedido)' : ''}</option>`).join('')}</select></label>`;
      };
      // O cyberware do pedido: a Humanidade de agora e a provável depois (a perda média de cada peça), e o EMP que vem com
      // ela (a Humanidade ÷ 10, para baixo). Perto da ciberpsicose, em vermelho.
      const humanityLine = () => {
        const loss = cart.reduce((sum, line) => { const item = catalog.get(line.id); return sum + (item && item.cyber ? (Number(item.cyber.hl) || 0) * (item.lote > 1 ? 1 : line.qtd) : 0); }, 0);
        if (!loss) return '';
        const now = doc.mesa && doc.mesa.humanidade ? Number(doc.mesa.humanidade.atual) : null;
        if (now === null || Number.isNaN(now)) return `<div class="shop-total"><span>Humanidade</span><span class="shop-humanity" data-pedido-humanidade>perda provável ~${loss}</span></div>`;
        const after = now - loss;
        return `<div class="shop-total"><span>Humanidade</span><span class="shop-humanity${after <= 20 ? ' cc-bad' : ''}" data-pedido-humanidade>${now} → ~${after} · EMP ${Math.max(0, Math.floor(now / 10))} → ${Math.max(0, Math.floor(after / 10))}${after <= 20 ? ' · perto da ciberpsicose' : ''}</span></div>`;
      };
      // A armadura do pedido (provar antes de comprar): a SP de agora e a de vestir a nova, por lugar (no RED, uma armadura
      // por lugar: vestir troca, não soma), e a penalidade dela. A SP menor que a de agora sai em vermelho.
      const armorLine = () => {
        const best = { corpo: 0, cabeca: 0 };
        let penalty = 0;
        for (const line of cart) {
          const armor = (catalog.get(line.id) || {}).armadura;
          if (!armor || armor.escudo) continue;
          for (const place of ['corpo', 'cabeca']) best[place] = Math.max(best[place], Number(armor[place]) || 0);
          penalty = Math.max(penalty, Number(armor.penalidade) || 0);
        }
        if (!best.corpo && !best.cabeca) return '';
        const now = spNow();
        const part = (place, label) => {
          if (!best[place]) return '';
          if (!now) return `${label} SP ${best[place]}`;
          const before = Number(now[place]) || 0;
          return `<span class="${best[place] < before ? 'cc-bad' : ''}" data-pedido-sp-${place}>${label} ${before} → ${best[place]}</span>`;
        };
        return `<div class="shop-total"><span>SP vestindo</span><span class="shop-sp" data-pedido-sp>${[part('corpo', 'Corpo'), part('cabeca', 'Cabeça')].filter(Boolean).join(' · ')}${penalty ? ` · penalidade −${penalty} em REF, DEX e MOVE` : ''}</span></div>`;
      };
      const cartBox = cart.length ? `<ul class="cc-items cc-cart">${cart.map((line, index) => {
        const item = catalog.get(line.id) || {};
        return `<li><div class="shop-line"><span><b>${esc(item.nome || line.id)}</b> ×${line.qtd}<small>${esc(item.sub || '')}${item.lote > 1 ? ` · ${eb(item.preco)} por ${item.lote}` : ` · ${eb(item.preco || 0)} cada`}</small></span><b>${eb(cartCost(line))}</b></div>
          ${item.cyber ? `<small class="cc-wait">O mestre instala pela ficha: ${esc(INSTALL_PT[item.cyber.instalacao] || 'instalação')}, perda de ~${Number(item.cyber.hl) || 0} de Humanidade${item.cyber.rolagem && item.cyber.rolagem !== '0' ? ` (${esc(item.cyber.rolagem)})` : ''}.</small>` : ''}
          <div class="cc-mount-controls">${ammoSelect(line, index)}${placeSelect(line, index)}<span class="shop-stepper"><button type="button" data-pedido-menos="${index}" aria-label="Menos ${esc(item.nome || line.id)}">−</button><button type="button" data-pedido-mais="${index}" aria-label="Mais ${esc(item.nome || line.id)}">+</button></span><button type="button" class="action cc-ghost cc-ghost-danger" data-pedido-tirar="${index}">Tirar</button></div></li>`;
      }).join('')}</ul>
        <div class="shop-total"><span>Total</span><b>${eb(total)}</b></div>
        ${humanityLine()}
        ${armorLine()}
        <div class="shop-prova" data-pedido-prova></div>
        ${left !== null ? `<div class="shop-total shop-after"><span>${committed ? 'Livre após o pedido' : 'Saldo após o pedido'}</span><span class="${left < 0 ? 'cc-bad' : ''}">${eb(left)}</span></div>` : ''}
        <div class="cc-cart-send">${!gm && holdUntil() ? `<p class="cc-wait shop-segurado" role="status" data-pedido-segurando>Sessão em andamento até ${holdUntil()}: o pedido fica guardado, e o mestre vê depois da sessão.</p>` : ''}<label>Recado para o mestre (opcional)<textarea data-pedido-nota rows="3" maxlength="300">${esc(target.dataset.nota || '')}</textarea></label>${gm ? `<label class="cc-presente"><input type="checkbox" data-pedido-presente${target.dataset.presente ? ' checked' : ''}> Presente do mestre: entra sem cobrar (a recompensa)</label>` : ''}<button type="button" class="action shop-send" data-pedido-enviar>${gift ? `Dar de presente · sem cobrar ${eb(total)}` : `Enviar pedido · ${eb(total)}`}</button><button type="button" class="action cc-ghost cc-ghost-danger" data-pedido-limpar>Limpar o pedido</button></div>`
        : '<p class="note-status">Nada no pedido ainda: use Adicionar nos cartões.</p>';
      const orders = (doc.pedidos || []).slice().reverse();
      const waiting = orders.filter(pedido => pedido.status === 'pendente').length;
      const going = orders.filter(pedido => pedido.status === 'aprovado').length;
      const offers = orders.filter(pedido => pedido.status === 'contraproposta').length;
      // O teto da campanha no pedido (o C72, só avisa).
      const tetoNoPedido = pedido => {
        const avisos = tetoDoPedido(doc, pedido);
        return avisos.length ? `<small class="cc-bad" data-pedido-teto>${esc(avisos.join(' '))}</small>` : '';
      };
      const orderLine = pedido => `<li class="cc-order cc-order-${pedido.status}" data-pedido="${pedido.id}"><div class="shop-line"><span><b>${pedido.itens.map(item => `${esc(item.nome)}${item.local ? ` · ${esc(CW.nome(item.local))}` : ''}${item.qtd > 1 ? ` ×${item.qtd}` : ''}`).join(', ')}</b><small>${when(pedido.criado)}${pedido.automatico ? ' · aprovado sozinho (até Premium)' : ''}${pedido.segurado && pedido.status === 'pendente' ? ' · <span class="shop-segurado-selo" data-pedido-segurado>segurado na sessão</span>' : ''} · ${pedido.presente ? `presente do mestre (${eb(pedido.valor || 0)}, sem cobrar)` : eb(pedido.total)} · <span class="cc-order-status">${ORDER_STATUS[pedido.status] || pedido.status}</span></small></span>${statusChip(pedido.status)}</div>
        ${pedido.motivo || pedido.nota || pedido.erro || (pedido.avisos || []).length ? `<small>${pedido.nota ? `“${esc(pedido.nota)}”` : ''}${pedido.motivo ? ` Motivo: ${esc(pedido.motivo)}.` : ''}${(pedido.avisos || []).length ? ` ${esc(pedido.avisos.join(' '))}` : ''}${pedido.erro ? ` <span class="cc-bad">${esc(pedido.erro)}</span>` : ''}</small>` : ''}
        ${pedido.status === 'contraproposta' ? offerBox(pedido, { buttons: !gm }) : ''}
        ${gm && (pedido.status === 'pendente' || pedido.status === 'aprovado') ? tetoNoPedido(pedido) : ''}
        ${pedido.status === 'pendente' || (gm && pedido.status === 'aprovado') ? `<div class="cc-mount-controls">${pedido.status === 'pendente' ? `${gm ? `<button type="button" class="action" data-pedido-aprovar="${pedido.id}">Aprovar</button>` : ''}<button type="button" class="action cc-ghost cc-ghost-danger" data-pedido-${gm ? 'recusar' : 'cancelar'}="${pedido.id}">${gm ? 'Recusar' : 'Cancelar'}</button>` : ''}${gm && pedido.status === 'aprovado' ? `${pedido.erro ? `<button type="button" class="action" data-pedido-aprovar="${pedido.id}">Tentar de novo</button>` : ''}<button type="button" class="action cc-ghost cc-ghost-danger" data-pedido-recusar="${pedido.id}">Recusar</button>` : ''}</div>` : ''}</li>`;
      const alert = offers && !gm ? `<span class="cc-tab-alert">${offers} ${offers === 1 ? 'contraproposta' : 'contrapropostas'} do mestre</span>` : waiting ? `<span class="cc-tab-alert">${waiting} ${gm ? 'para aprovar' : 'com o mestre'}</span>` : going ? `<span class="cc-tab-alert cc-tab-alert-go">${going} a caminho</span>` : '';
      const foot = item => {
        const qty = inCart.get(item.id) || 0;
        const tooMuch = !gm && left !== null && !qty && item.preco > left;
        if (qty) return `${priceOf(item)}<span class="shop-stepper"><button type="button" data-pedido-card-menos="${item.id}" aria-label="Menos ${esc(item.nome || item.id)}">−</button><b>${qty}</b><button type="button" data-pedido-por="${item.id}" aria-label="Mais ${esc(item.nome || item.id)}">+</button></span>`;
        return `${priceOf(item, tooMuch)}${tooMuch ? '<button class="action" type="button" disabled>Sem saldo</button>' : `<button class="action" type="button" data-pedido-por="${item.id}">Adicionar</button>`}`;
      };
      target.innerHTML = `<div class="shop-layout${narrowShop(target) ? ' shop-narrow' : ''}">
        <div class="shop-main">
          ${marketBand}${filters}
          <div class="cc-shop-list shop-grid">${shown.map(item => shopCard(item, {
            open: openRows.has(item.id),
            extraClass: inCart.get(item.id) ? ' shop-in' : '',
            badges: (onSheet.get(item.id) ? badge(`na ficha ${onSheet.get(item.id)}`, 'ok') : '') + (inCart.get(item.id) ? badge(`no pedido ${inCart.get(item.id)}`, 'wait') : '') + nightBadge(item),
            reach: reachOf(item, doc),
            foot: foot(item)
          })).join('') || '<p class="shop-empty">Nada encontrado.</p>'}</div>
          ${moreButton(visible, shown)}
        </div>
        <div class="shop-drawer cc-shop-bar">
          <section class="shop-box shop-wallet-box"><div class="cc-wallet shop-wallet"><span class="wl-main"><small>Dinheiro na mesa: </small><b>${money === null ? '—' : eb(money)}</b></span>${money === null ? '<span class="wl-sub">Chega quando o mestre abrir o mundo no Foundry.</span>' : ''}${money !== null && committed ? `<span class="wl-sub" data-pedido-livre title="Os pedidos enviados que ainda não chegaram na ficha">Comprometido: <b>${eb(committed)}</b> · Livre: <b class="${free < 0 ? 'cc-bad' : ''}">${eb(free)}</b></span>` : ''}</div></section>
          <p class="cc-shop-msg" data-pedido-msg role="status">${restoredNote}</p>
          ${drawerBox(target, 'pedido', `Seu pedido <b class="cc-count">${cart.length}</b>${total ? ` · <span class="${free !== null && total > free ? 'cc-bad' : ''}">${eb(total)}</span>` : ''}`, `<p class="note-status shop-howto">Cada pedido passa pelo mestre. Aprovado, ${quemEntrega} entrega: os itens entram na ficha, o dinheiro sai, a arma vem carregada e o acessório ou o programa vai onde você escolher. Cyberware chega sem instalar.</p>${cartBox}`, ' data-cc-cart')}
          ${drawerBox(target, 'pedidos', `Pedidos <b class="cc-count">${orders.length}</b>${alert}`, orders.length ? `<ul class="cc-items cc-orders">${orders.map(orderLine).join('')}</ul>` : '<p class="note-status">Nenhum pedido enviado ainda.</p>', ' data-cc-orders')}
        </div>
      </div>`;
      drawTrial();
    };
    // A SP de agora: a da mesa do Foundry, ou a da mesa da wiki; sem nenhuma, null.
    const spNow = () => {
      if (doc.mesa && doc.mesa.sp) return doc.mesa.sp;
      if (!naWiki || !window.characterGame) return null;
      try {
        const game = window.characterGame.ficha(doc, { item: id => catalog.get(id) || null, porNome: catalogEntryOf });
        return { corpo: game.sp.corpo.atual, cabeca: game.sp.cabeca.atual };
      } catch { return null; }
    };
    // Provar antes de comprar (as ideias do relatório de UX): onde cada linha do pedido deve cair na grade, pela regra da
    // entrega do Foundry (o servidor faz a conta: api/personagens/<id>/inventario/prova). A resposta fica guardada para o
    // mesmo pedido, e o redesenho da loja a mostra na hora; sem a grade (fora da mesa do Foundry 14), nada aparece.
    const trial = { key: '', data: null, wait: null };
    async function drawTrial() {
      if (!target.querySelector('[data-pedido-prova]')) return;
      const lines = cart.map(line => ({ id: line.id, qtd: line.qtd, em: line.em || '' }));
      const key = JSON.stringify(lines);
      if (trial.key !== key) {
        Object.assign(trial, { key, data: null });
        trial.wait = Promise.all([api(`api/personagens/${doc.id}/inventario/prova`, { method: 'POST', body: { itens: lines } }), loadGrade()])
          .then(([answer]) => { if (trial.key === key) trial.data = answer.status === 200 ? answer.data.grade : null; });
      }
      await trial.wait;
      const box = target.querySelector('[data-pedido-prova]');
      if (box && trial.key === key) box.innerHTML = trialHtml(trial.data);
    }
    function trialHtml(grade) {
      if (!grade || !gradeUi || !grade.novos.length) return '';
      const nameOf = novo => (catalog.get((cart[novo.linha] || {}).id) || {}).nome || novo.name;
      const placeName = id => (grade.lugares.find(place => place.id === id) || {}).nome || id;
      const novos = grade.novos.map(novo => ({ ...novo, name: nameOf(novo) }));
      // Por linha do pedido: os lugares (a munição em duas pilhas pode cair em dois).
      const byLine = new Map();
      for (const novo of novos) { if (!byLine.has(novo.linha)) byLine.set(novo.linha, []); byLine.get(novo.linha).push(novo); }
      const list = [...byLine.values()].map(group => {
        const places = [...new Set(group.map(novo => (novo.grade ? novo.grade.lugar : 'organizar')))];
        const lost = places.includes('organizar');
        return `<li${lost ? ' class="cc-bad"' : ''} data-pedido-prova-linha="${group[0].linha}"><b>${esc(group[0].name)}</b>${group.length > 1 ? ` (${group.length} pilhas)` : ''} → ${places.map(place => (place === 'organizar' ? 'não cabe: vai para "Para organizar"' : esc(placeName(place)))).join(', ')}</li>`;
      }).join('');
      // As grades que recebem algo, com o que já está nelas e o novo marcado.
      const receiving = new Set(novos.filter(novo => novo.grade).map(novo => novo.grade.lugar));
      const model = gradeUi.modeloDaGrade(grade.lugares, [...grade.itens, ...novos], { body: grade.body }).filter(place => place.tipo === 'grade' && receiving.has(place.id));
      const holder = document.createElement('div');
      holder.innerHTML = model.length ? gradeUi.htmlDaGrade(model, { editavel: false, titulo: true }) : '';
      holder.querySelectorAll('.grade-item').forEach(button => {
        const fresh = button.dataset.itemId.startsWith('#');
        button.classList.toggle('shop-prova-novo', fresh);
        button.tabIndex = -1;
      });
      return `<p class="shop-label">Onde deve cair na mesa</p><ul class="shop-prova-lista">${list}</ul>${holder.innerHTML}`;
    }
    const draw = (reset = false) => keepingScroll(target, paint, reset);
    watchNarrow(target, draw);
    const message = (text, bad = false) => { const el = target.querySelector('[data-pedido-msg]'); if (el) { el.textContent = text; el.classList.toggle('cc-bad', bad); } };
    async function act(path, body = {}) {
      const answer = await api(`api/personagens/${doc.id}/pedidos/${path}`, { method: 'POST', body });
      if (answer.status !== 200) return message(answer.data.erro || 'Não consegui.', true);
      const fresh = await api(`api/personagens/${doc.id}`);
      // Na mesa da wiki, aprovar já entrega: o dinheiro e os itens mudam junto.
      if (fresh.status === 200) { doc.pedidos = fresh.data.personagem.pedidos; doc.jogo = fresh.data.personagem.jogo ?? doc.jogo; if (daWiki(fresh.data.personagem)) doc.mesa = fresh.data.personagem.mesa; recalcular(); }
      draw();
      // O que o próprio jogador fez (aceitar a contraproposta, cancelar) não volta como aviso na próxima visita.
      seen(doc, path.split('/')[0]);
    }
    target.onclick = async event => {
      restoredNote = '';
      if (shopCommonClick(event, target, draw, openRows)) return;
      const add = event.target.closest('[data-pedido-por]');
      if (add) {
        if (window.wikiSound) window.wikiSound.play('clique');
        const item = catalog.get(add.dataset.pedidoPor);
        const step = item.lote > 1 ? item.lote : 1;
        const existing = cart.find(line => line.id === item.id && !ONE_PER_LINE.includes(kindOf(item)));
        if (existing) existing.qtd += step;
        else {
          const placement = item.cyber ? cyberPlacement(item, shopState.cyber && fitsSlot(item, shopState.cyber) ? shopState.cyber : {}, tableRows) : {};
          cart.push({ id: item.id, qtd: step, em: '', municao: '', ...placement });
        }
        draw();
        return message(`No pedido: ${item.nome}.`);
      }
      // O − do cartão: tira uma unidade (ou um lote) da última linha deste item.
      const cardLess = event.target.closest('[data-pedido-card-menos]');
      if (cardLess) {
        const item = catalog.get(cardLess.dataset.pedidoCardMenos);
        const step = item.lote > 1 ? item.lote : 1;
        let at = -1;
        cart.forEach((line, index) => { if (line.id === item.id) at = index; });
        if (at >= 0) { cart[at].qtd -= step; if (cart[at].qtd <= 0) removeLine(at); }
        return draw();
      }
      const index = name => Number((event.target.closest(`[data-pedido-${name}]`) || {}).dataset?.[`pedido${name[0].toUpperCase()}${name.slice(1)}`]);
      if (event.target.closest('[data-pedido-mais]') || event.target.closest('[data-pedido-menos]')) {
        const plus = Boolean(event.target.closest('[data-pedido-mais]'));
        const line = cart[index(plus ? 'mais' : 'menos')];
        const item = catalog.get(line.id);
        if (item.cyber) {
          if (plus) cart.push({ ...line, qtd: 1, local: '', em: '' });
          else removeLine(index('menos'));
          return draw();
        }
        const step = item.lote > 1 ? item.lote : 1;
        line.qtd = Math.max(step, line.qtd + (plus ? step : -step));
        return draw();
      }
      if (event.target.closest('[data-pedido-tirar]')) { removeLine(index('tirar')); return draw(); }
      if (event.target.closest('[data-pedido-limpar]')) { cart.length = 0; draw(); return message('Pedido limpo.'); }
      const presente = event.target.closest('[data-pedido-presente]');
      if (presente) { target.dataset.presente = presente.checked ? '1' : ''; return draw(); }
      if (event.target.closest('[data-pedido-enviar]')) {
        const parents = [...tableRows, ...cart.map((line, index) => ({ uid: `@${index}`, item: catalog.get(line.id), local: line.local || '' }))];
        for (let index = 0; index < cart.length; index++) {
          const line = cart[index];
          const problem = cyberPurchaseProblem(catalog.get(line.id), line, parents.filter(parent => parent.uid !== `@${index}`));
          if (problem) return message(problem, true);
        }
        const nota = (target.querySelector('[data-pedido-nota]') || {}).value || '';
        const presenteDoMestre = gm && Boolean(target.dataset.presente);
        const answer = await api(`api/personagens/${doc.id}/pedidos`, { method: 'POST', body: { itens: cart.map(line => ({ ...line, em: line.em === '-' ? '' : line.em })), nota, ...(presenteDoMestre ? { presente: true } : {}) } });
        if (answer.status !== 201) return message(answer.data.erro || 'Não consegui enviar o pedido.', true);
        cart.length = 0;
        target.dataset.nota = '';
        target.dataset.presente = '';
        doc.pedidos = [...(doc.pedidos || []), answer.data.pedido];
        // O presente entregue na mesa da wiki (o C100): o dinheiro e os itens mudam junto, como no Aprovar.
        if (answer.data.pedido.status === 'entregue') {
          const fresh = await api(`api/personagens/${doc.id}`);
          if (fresh.status === 200) { doc.pedidos = fresh.data.personagem.pedidos; doc.jogo = fresh.data.personagem.jogo ?? doc.jogo; if (daWiki(fresh.data.personagem)) doc.mesa = fresh.data.personagem.mesa; recalcular(); }
        }
        shopState.painel = 'pedidos';
        draw();
        highlight(target.querySelector(`[data-pedido="${answer.data.pedido.id}"]`));
        seen(doc, answer.data.pedido.id);
        if (answer.data.pedido.presente) return message(answer.data.pedido.status === 'entregue' ? 'Presente entregue na ficha.' : `Presente aprovado: ${quemEntrega} entrega na ficha.`);
        if (answer.data.pedido.automatico) return message(`Pedido aprovado sozinho (até Premium): ${quemEntrega} entrega na ficha.`);
        if (answer.data.pedido.segurado) return message('Pedido guardado: a sessão está em andamento, e o mestre vê depois dela.');
        return message(`Pedido enviado. O mestre aprova, e ${quemEntrega} entrega na ficha.`);
      }
      const approve = event.target.closest('[data-pedido-aprovar]');
      if (approve) return act(`${approve.dataset.pedidoAprovar}/aprovar`);
      const refuse = event.target.closest('[data-pedido-recusar]');
      if (refuse) {
        const pedido = (doc.pedidos || []).find(entry => entry.id === refuse.dataset.pedidoRecusar) || { itens: [] };
        const motivo = await askRefusal(doc.nome, pedido);
        if (motivo !== null) return act(`${refuse.dataset.pedidoRecusar}/recusar`, { motivo });
        return;
      }
      const cancel = event.target.closest('[data-pedido-cancelar]');
      if (cancel) return act(`${cancel.dataset.pedidoCancelar}/cancelar`);
      const accept = event.target.closest('[data-pedido-aceitar]');
      if (accept) return act(`${accept.dataset.pedidoAceitar}/aceitar`);
    };
    // Tirar uma linha: as referências a linhas do pedido ("@N") andam junto.
    function removeLine(removed) {
      cart.splice(removed, 1);
      for (const line of cart) for (const field of ['em', 'municao']) {
        const ref = String(line[field] || '').match(/^@(\d+)$/);
        if (ref) line[field] = Number(ref[1]) === removed ? (field === 'em' && catalog.get(line.id)?.cyber ? '-' : '') : Number(ref[1]) > removed ? `@${Number(ref[1]) - 1}` : line[field];
      }
    }
    target.onchange = event => {
      if (shopCommonChange(event, draw)) return;
      if (event.target.matches('[data-pedido-local]')) {
        const index = Number(event.target.dataset.pedidoLocal);
        cart[index].local = event.target.value;
        if (cart[index].em !== '-') cart[index].em = '';
        return draw();
      }
      if (event.target.matches('[data-pedido-em]')) { cart[Number(event.target.dataset.pedidoEm)].em = event.target.value; return draw(); }
      if (event.target.matches('[data-pedido-municao]')) { cart[Number(event.target.dataset.pedidoMunicao)].municao = event.target.value; return draw(); }
    };
    target.oninput = event => {
      if (event.target.matches('[data-pedido-nota]')) { target.dataset.nota = event.target.value; return; }
      shopSearchInput(event, target, draw);
    };
    draw(true);
    // Abrir a loja: o que o mestre aprovou desde a última visita ganha o aviso e o momento de destaque.
    if (!gm) {
      const news = approvedSince(doc);
      if (news.length) {
        message(`${news.length === 1 ? 'Aprovado pelo mestre' : 'Aprovados pelo mestre'}: ${news.map(pedido => pedido.itens.map(item => item.nome).join(', ')).join('; ')}.`);
        for (const pedido of news) highlight(target.querySelector(`[data-pedido="${pedido.id}"]`));
      }
      seen(doc);
    }
    return { redraw: () => draw() };
  }
  // Os momentos de destaque (a fase 6c da reestruturação de UX): um brilho só, de 480 ms (nada que pisque), sem tirar o
  // foco nem segurar o clique; o texto vai no role=status de quem chama. Com "menos movimento" no sistema, nada se mexe.
  function highlight(element) {
    if (!element) return;
    element.classList.remove('shop-momento');
    void element.offsetWidth;
    element.classList.add('shop-momento');
    element.addEventListener('animationend', () => element.classList.remove('shop-momento'), { once: true });
    if (window.wikiSound) window.wikiSound.play('transferencia');
  }
  // O que o jogador já viu dos pedidos de cada personagem (no aparelho): o estado de cada um.
  const SEEN_KEY = id => `pedidos-vistos:${id}`;
  // Com o id, só aquele pedido (os outros ficam como estavam, para o aviso do que o mestre fez enquanto isso).
  function seen(doc, only = '') {
    try {
      const before = only ? JSON.parse(localStorage.getItem(SEEN_KEY(doc.id)) || '{}') || {} : {};
      const now = Object.fromEntries((doc.pedidos || []).filter(pedido => !only || pedido.id === only).map(pedido => [pedido.id, pedido.status]));
      localStorage.setItem(SEEN_KEY(doc.id), JSON.stringify({ ...before, ...now }));
    } catch { /* sem espaço: só não avisa */ }
  }
  // Os pedidos que esperavam o mestre na última visita e agora estão aprovados (ou já entregues). Na primeira, nenhum.
  function approvedSince(doc) {
    let before = null;
    try { before = JSON.parse(localStorage.getItem(SEEN_KEY(doc.id)) || 'null'); } catch { before = null; }
    if (!before || typeof before !== 'object') return [];
    return (doc.pedidos || []).filter(pedido => ['pendente', 'contraproposta'].includes(before[pedido.id]) && ['aprovado', 'entregue'].includes(pedido.status) && !pedido.presente);
  }
  const askRefusal = (nome, pedido) => wikiPopup.prompt({
    title: 'Recusar o pedido',
    html: `<p>${esc(nome || 'Personagem')}: ${pedido.itens.map(item => `${esc(item.nome)}${item.qtd > 1 ? ` ×${item.qtd}` : ''}`).join(', ')} (${eb(pedido.total || 0)}).</p>
      <div class="popup-motivos">${REFUSAL_REASONS.map(reason => `<button type="button" class="map-filter shop-chip" data-popup-motivo="${esc(reason)}">${esc(reason)}</button>`).join('')}</div>`,
    label: 'Motivo (opcional, o jogador vê)', placeholder: 'Ex.: não tem na loja da Afterlife', maxlength: 200, ok: 'Recusar', danger: true
  });
  // A contraproposta (a fase 6): o preço por unidade (ou por lote) de cada linha, os atalhos (a pechincha do Fixer e os
  // 2× do fabricante) e o motivo que o jogador vê. Devolve { precos, motivo } ou null.
  const ADJUST_SHORTCUTS = [['Pechincha −10%', 0.9], ['−20%', 0.8], ['Fabricante 2×', 2]];
  const adjustTotal = box => [...box.querySelectorAll('[data-ajuste-preco]')].reduce((sum, field) => sum + Math.max(0, Math.round(Number(field.value)) || 0) * Number(field.dataset.unidades), 0);
  const askAdjust = (nome, pedido) => wikiPopup.form({
    title: 'Ajustar o preço',
    html: `<p>${esc(nome || 'Personagem')}: o jogador recebe a contraproposta e aceita ou recusa. Aceita, entra como aprovada.</p>
      <div class="popup-motivos">${ADJUST_SHORTCUTS.map(([label, factor]) => `<button type="button" class="map-filter shop-chip" data-ajuste-fator="${factor}">${esc(label)}</button>`).join('')}</div>
      <div class="shop-ajuste">${pedido.itens.map(line => {
        const atual = pedido.status === 'contraproposta' && pedido.ajuste && line.uid in pedido.ajuste.precos ? pedido.ajuste.precos[line.uid] : line.preco;
        return `<label class="popup-field">${esc(line.nome)}${line.qtd > 1 ? ` ×${line.qtd}` : ''} <small>catálogo ${eb(line.preco)}${line.lote > 1 ? ` por ${line.lote}` : ' cada'}</small><input type="number" min="0" step="1" inputmode="numeric" data-ajuste-preco="${esc(line.uid)}" data-catalogo="${line.preco}" data-unidades="${line.lote > 1 ? line.qtd / line.lote : line.qtd}" value="${atual}"></label>`;
      }).join('')}</div>
      <p class="shop-total"><span>Total</span><span>${eb(pedido.total)} → <b data-ajuste-total>${eb(pedido.status === 'contraproposta' && pedido.ajuste ? pedido.ajuste.total : pedido.total)}</b></span></p>
      <label class="popup-field">Motivo (o jogador vê)<input type="text" maxlength="200" data-ajuste-motivo placeholder="Ex.: o Fixer conseguiu por menos" value="${esc((pedido.ajuste && pedido.ajuste.motivo) || '')}"></label>`,
    ok: 'Mandar contraproposta',
    read: dialog => ({
      precos: Object.fromEntries([...dialog.querySelectorAll('[data-ajuste-preco]')].map(field => [field.dataset.ajustePreco, Math.max(0, Math.round(Number(field.value)) || 0)])),
      motivo: dialog.querySelector('[data-ajuste-motivo]').value.trim()
    })
  });
  document.addEventListener('click', event => {
    const shortcut = event.target.closest('[data-ajuste-fator]');
    const box = shortcut && shortcut.closest('dialog');
    if (!box) return;
    for (const field of box.querySelectorAll('[data-ajuste-preco]')) field.value = Math.round(Number(field.dataset.catalogo) * Number(shortcut.dataset.ajusteFator));
    box.querySelector('[data-ajuste-total]').textContent = eb(adjustTotal(box));
  });
  document.addEventListener('input', event => {
    const box = event.target.matches('[data-ajuste-preco]') && event.target.closest('dialog');
    if (box) box.querySelector('[data-ajuste-total]').textContent = eb(adjustTotal(box));
  });
  // Os motivos rápidos da recusa: um toque preenche o campo (dá para mudar depois).
  const REFUSAL_REASONS = ['Não tem em estoque', 'Precisa de um Fixer ou do Night Market', 'Fale comigo na sessão', 'Caro demais para agora'];
  document.addEventListener('click', event => {
    const reason = event.target.closest('[data-popup-motivo]');
    if (!reason) return;
    const field = reason.closest('dialog')?.querySelector('.popup-field input, .popup-field textarea');
    if (field) { field.value = reason.dataset.popupMotivo; field.focus(); }
  });

  // ================= Loja do mestre (sem personagem escolhido) =================
  // O catálogo inteiro em linhas, com a situação de cada item na loja de criação (à venda ou escondido, e por quê) e os
  // botões Esconder e Liberar, que gravam as regras na hora.
  const VIEWS = { todos: 'Todos', venda: 'À venda na criação', fora: 'Fora da criação' };
  // O presente do mestre (o C118): dar um item do catálogo a um personagem da campanha que já está em jogo, pelo mesmo
  // pedido da loja (com o presente, ele nasce aprovado e sem cobrar; o Foundry do mundo da campanha, ou a mesa da wiki,
  // entrega na ficha). Um item por vez; vários itens de uma vez, pela loja do personagem (a caixa do presente no pedido).
  async function giveFromCatalog(item, list, onGift) {
    if (!item) return;
    const emJogo = list.filter(item => item.emJogo);
    if (!emJogo.length) return window.wikiPopup.alert({ title: 'Dar de presente', message: 'Nenhum personagem desta campanha está em jogo ainda. O presente vai pela loja da campanha, que abre quando o personagem entra no Foundry (ou na mesa da wiki).' });
    const lados = item.cyber ? CW.locais(item.cyber.tipo) : [];
    const step = item.lote > 1 ? item.lote : 1;
    // Arma, armadura, deck e cyberware: uma linha por unidade, como no carrinho.
    const perLine = ONE_PER_LINE.includes(kindOf(item)) || Boolean(item.cyber);
    const escolha = await window.wikiPopup.form({
      title: 'Dar de presente', ok: 'Dar',
      html: `<p><b>${esc(item.nome)}</b> · ${eb(item.preco)}${item.lote > 1 ? ` por ${item.lote}` : ''}</p>
        <label class="popup-field"><span>Para quem</span><select data-dar-pc>${emJogo.map(pc => `<option value="${esc(pc.id)}">${esc(pc.nome || 'Sem nome')}${pc.donoNome ? ` (de ${esc(pc.donoNome)})` : ''}</option>`).join('')}</select></label>
        ${lados.length ? `<label class="popup-field"><span>Local</span><select data-dar-local>${lados.map(lado => `<option value="${esc(lado.id)}">${esc(lado.nome)}</option>`).join('')}</select></label>`
          : `<label class="popup-field"><span>Quantidade${step > 1 ? ` (de ${step} em ${step})` : ''}</span><input type="number" data-dar-qtd min="${step}" max="${perLine ? 10 : 1000}" step="${step}" value="${step}"></label>`}
        <label class="popup-field"><span>Recado (opcional)</span><textarea data-dar-nota rows="2" maxlength="300"></textarea></label>
        <p class="note-status">Sem cobrar: o valor do catálogo fica anotado no pedido, e o extrato diz "Recompensa do mestre". O Foundry do mundo da campanha (ou a mesa da wiki) entrega na ficha${item.cyber ? '; o cyberware chega sem instalar' : ''}.</p>`,
      read: dialog => {
        const pc = dialog.querySelector('[data-dar-pc]').value;
        const nota = dialog.querySelector('[data-dar-nota]').value.trim();
        if (lados.length) return { pc, nota, itens: [{ id: item.id, qtd: 1, local: dialog.querySelector('[data-dar-local]').value }] };
        const qtd = Math.min(perLine ? 10 : 1000, Math.max(step, Math.round((Number(dialog.querySelector('[data-dar-qtd]').value) || step) / step) * step));
        return { pc, nota, itens: perLine ? Array.from({ length: qtd }, () => ({ id: item.id, qtd: 1 })) : [{ id: item.id, qtd }] };
      }
    });
    if (!escolha) return;
    const nome = (emJogo.find(pc => pc.id === escolha.pc) || {}).nome || 'o personagem';
    const answer = await api(`api/personagens/${escolha.pc}/pedidos`, { method: 'POST', body: { itens: escolha.itens, nota: escolha.nota, presente: true } });
    if (answer.status !== 201) return window.wikiPopup.toast(answer.data.erro || 'Não consegui dar o presente.', { tone: 'bad', ms: 6000 });
    window.wikiPopup.toast(answer.data.pedido.status === 'entregue' ? `Presente entregue na ficha de ${nome}.` : `Presente para ${nome}: o Foundry da campanha entrega na ficha.`, { tone: 'ok' });
    if (onGift) onGift();
  }

  function renderGmCatalog(target, { onRules, list = [], onGift } = {}) {
    let view = 'todos';
    const paint = () => {
      const pool = shop.itens.filter(item => view === 'todos' || (view === 'venda') === !hiddenReason(item));
      shopState.saldo = null;
      const { visible, shown, filters } = shopFilter(pool);
      const row = item => {
        const reason = hiddenReason(item);
        return `<div class="shop-row cc-shop-item${item.desc ? ' cc-has-desc' : ''}" data-shop-row="${item.id}">
          <span class="cc-shop-info"><b>${esc(item.nome)}</b>${itemTags(item) ? `<span class="shop-tags">${itemTags(item)}</span>` : ''}</span>
          <span class="cc-shop-sub shop-row-details">${esc([item.sub, item.resumo].filter(Boolean).join(' · '))}</span>
          ${priceOf(item)}
          <span class="shop-status" style="--k:${reason ? 'var(--r)' : 'var(--c)'}">${reason ? `Escondido // ${esc(reason)}` : 'Visível'}</span>
          <span class="shop-row-acoes"><button class="action" type="button" data-shop-dar="${item.id}" title="Dar de presente a um personagem (sem cobrar)">Dar</button>${reason ? `<button class="action cc-ghost" type="button" data-shop-allow="${item.id}">Liberar</button>` : `<button class="action cc-ghost cc-ghost-danger" type="button" data-shop-block="${item.id}">Esconder</button>`}</span>
          ${item.desc ? `<small class="cc-desc">${esc(item.desc)}</small>` : ''}</div>`;
      };
      target.innerHTML = `${filters}<div class="map-filter-list shop-rail shop-views">${Object.entries(VIEWS).map(([id, label]) => `<button type="button" class="map-filter shop-chip${id === view ? ' active' : ''}" data-shop-view="${id}">${label}</button>`).join('')}</div>
        <div class="shop-rows cc-shop-list"><div class="shop-row shop-row-head"><span>Item</span><span class="shop-row-details">Detalhes</span><span>Preço</span><span>Situação</span><span></span></div>${shown.map(row).join('') || '<p class="shop-empty">Nada encontrado.</p>'}</div>
        ${moreButton(visible, shown)}`;
    };
    const draw = (reset = false) => keepingScroll(target, paint, reset);
    const openRows = new Set();
    async function changeRules(change) {
      const rules = { ...shopRules, liberados: [...shopRules.liberados], bloqueados: [...shopRules.bloqueados] };
      change(rules);
      const answer = await saveShopRules(rules);
      if (answer.status === 200) shopRules = answer.data.regras;
      draw();
      if (onRules) onRules();
    }
    target.onclick = event => {
      const pick = event.target.closest('[data-shop-view]');
      if (pick) { view = pick.dataset.shopView; shopState.mostrar = PAGE; return draw(); }
      if (shopCommonClick(event, target, draw, openRows)) return;
      const give = event.target.closest('[data-shop-dar]');
      if (give) return giveFromCatalog(catalog.get(give.dataset.shopDar), list, onGift);
      const allow = event.target.closest('[data-shop-allow]');
      if (allow) return changeRules(rules => { rules.bloqueados = rules.bloqueados.filter(id => id !== allow.dataset.shopAllow); if (hiddenReason(catalog.get(allow.dataset.shopAllow), rules)) rules.liberados.push(allow.dataset.shopAllow); });
      const block = event.target.closest('[data-shop-block]');
      if (block) return changeRules(rules => { rules.liberados = rules.liberados.filter(id => id !== block.dataset.shopBlock); rules.bloqueados.push(block.dataset.shopBlock); });
    };
    target.onchange = event => shopCommonChange(event, draw);
    target.oninput = event => shopSearchInput(event, target, draw);
    draw(true);
    return { redraw: () => draw() };
  }

  // Os pedidos esperando o mestre em todos os personagens da campanha, com Aprovar e Recusar.
  // Cada pedido mostra o dinheiro do personagem antes e depois dele (os pedidos dele, na ordem em que chegaram), e quem
  // tem dois ou mais esperando ganha "Aprovar todos". Embaixo, as últimas 30 decisões (a fase 3 da reestruturação de UX).
  async function renderGmOrders(target, list) {
    const answers = await Promise.all(list.map(item => api(`api/personagens/${item.id}/pedidos`).then(answer => ({ item, pedidos: (answer.data && answer.data.pedidos) || [] }))));
    const RANK = { pendente: 0, contraproposta: 1, aprovado: 2 };
    const open = answers.flatMap(({ item, pedidos }) => pedidos.filter(pedido => pedido.status in RANK).map(pedido => ({ item, pedido })));
    open.sort((a, b) => (a.pedido.status === b.pedido.status ? String(a.pedido.criado).localeCompare(String(b.pedido.criado)) : RANK[a.pedido.status] - RANK[b.pedido.status]));
    // A ficha de quem tem pedido aberto: o dinheiro (o da mesa do Foundry ou o da mesa da wiki) e o aviso do teto (o C100).
    const docs = new Map(await Promise.all([...new Set(open.map(entry => entry.item.id))]
      .map(id => api(`api/personagens/${id}`).then(answer => [id, (answer.data && answer.data.personagem) || null]))));
    const moneyOf = doc => (!doc ? null : doc.mesa ? Number(doc.mesa.dinheiro) || 0 : doc.jogo && window.characterGame ? window.characterGame.valores(doc).dinheiro : null);
    const balance = new Map();
    for (const id of docs.keys()) {
      let running = moneyOf(docs.get(id));
      if (running === null) continue;
      for (const entry of open.filter(other => other.item.id === id).sort((a, b) => String(a.pedido.criado).localeCompare(String(b.pedido.criado)))) {
        const after = running - (entry.pedido.presente ? 0 : Number(entry.pedido.status === 'contraproposta' && entry.pedido.ajuste ? entry.pedido.ajuste.total : entry.pedido.total) || 0);
        balance.set(entry.pedido.id, [running, after]);
        running = after;
      }
    }
    const saldo = ({ pedido }) => { const pair = balance.get(pedido.id); return pair ? `<p class="shop-order-saldo" data-gm-saldo>Dinheiro <b>${eb(pair[0])}</b> → depois deste <b class="${pair[1] < 0 ? 'cc-bad' : ''}">${eb(pair[1])}</b>${pair[1] < 0 ? ' · não tem o bastante' : ''}</p>` : ''; };
    const teto = ({ item, pedido }) => { const avisos = temModDeAtaque(pedido) ? tetoDoPedido(docs.get(item.id), pedido) : []; return avisos.length ? `<p class="cc-bad" data-gm-teto>${esc(avisos.join(' '))}</p>` : ''; };
    const count = open.filter(entry => entry.pedido.status === 'pendente').length;
    const waitingBy = id => open.filter(entry => entry.item.id === id && entry.pedido.status === 'pendente').length;
    const allButton = new Set();
    // Quem fica no negativo se tudo for aprovado: o "Aprovar todos" pergunta antes.
    const lastAfter = id => { const pending = open.filter(entry => entry.item.id === id && entry.pedido.status === 'pendente' && balance.has(entry.pedido.id)); return pending.length ? balance.get(pending[pending.length - 1].pedido.id)[1] : null; };
    const card = ({ item, pedido }) => {
      const all = pedido.status === 'pendente' && waitingBy(item.id) > 1 && !allButton.has(item.id) ? (allButton.add(item.id), ` <button type="button" class="action cc-ghost" data-gm-aprovar-todos="${item.id}"${lastAfter(item.id) < 0 && lastAfter(item.id) !== null ? ` data-gm-falta="${eb(lastAfter(item.id))}"` : ''}>Aprovar os ${waitingBy(item.id)} de ${esc(item.nome || 'Sem nome')}</button>`) : '';
      return `<div class="shop-order" style="--k:${(ORDER_CHIP[pedido.status] || [])[1] || 'var(--st-pendente)'}"><header><span>${esc(item.nome || 'Sem nome')}${item.donoNome ? ` <small>de ${esc(item.donoNome)}</small>` : ''}</span>${statusChip(pedido.status)}</header>
      <div class="shop-order-items">${pedido.itens.map(entry => `${esc(entry.nome)}${entry.qtd > 1 ? ` ×${entry.qtd}` : ''}`).join(' · ')} // ${pedido.status === 'contraproposta' && pedido.ajuste ? `<s>${eb(pedido.total)}</s> → ${eb(pedido.ajuste.total)}` : pedido.presente ? `presente do mestre (${eb(pedido.valor || 0)}, sem cobrar)` : eb(pedido.total)}</div>
      ${saldo({ pedido })}${pedido.nota ? `<p>${esc(pedido.nota)}</p>` : ''}${pedido.erro ? `<p class="cc-bad">${esc(pedido.erro)}</p>` : ''}${teto({ item, pedido })}
      ${pedido.status === 'contraproposta' ? offerBox(pedido) : ''}
      <div class="shop-order-actions">${pedido.status === 'pendente' || pedido.erro ? `<button type="button" class="action" data-gm-aprovar="${item.id}:${pedido.id}">${pedido.status === 'pendente' ? 'Aprovar' : 'Tentar de novo'}</button>` : pedido.status === 'contraproposta' ? '<small class="note-status">Esperando o jogador responder.</small>' : '<small class="note-status">Esperando o Foundry entregar.</small>'}
        ${(pedido.status === 'pendente' || pedido.status === 'contraproposta') && !pedido.presente ? `<button type="button" class="action cc-ghost" data-gm-ajustar="${item.id}:${pedido.id}">${pedido.status === 'contraproposta' ? 'Ajustar de novo' : 'Ajustar o preço'}</button>` : ''}
        <button type="button" class="action cc-ghost cc-ghost-danger" data-gm-recusar="${item.id}:${pedido.id}">Recusar</button>
        <button type="button" class="action cc-ghost" data-gm-abrir="${item.id}">Abrir a loja</button>${all}</div></div>`;
    };
    const decided = answers.flatMap(({ item, pedidos }) => pedidos.filter(pedido => ['entregue', 'recusado', 'cancelado'].includes(pedido.status) || (pedido.status === 'aprovado' && pedido.decidido)).map(pedido => ({ item, pedido })))
      .sort((a, b) => String(b.pedido.decidido || b.pedido.entregue || b.pedido.criado).localeCompare(String(a.pedido.decidido || a.pedido.entregue || a.pedido.criado))).slice(0, 30);
    const history = decided.length ? `<details class="shop-history" data-gm-historico><summary>Últimas decisões (${decided.length})</summary><ul>${decided.map(({ item, pedido }) => `<li><span><b>${esc(item.nome || 'Sem nome')}</b>: ${pedido.itens.map(entry => esc(entry.nome)).join(', ')} · ${pedido.presente ? 'presente' : eb(pedido.total)}${pedido.motivo ? ` · ${esc(pedido.motivo)}` : ''}</span><span>${statusChip(pedido.status)} <small>${when(pedido.decidido || pedido.entregue || pedido.criado)}</small></span></li>`).join('')}</ul></details>` : '';
    target.innerHTML = `<h4 class="shop-panel-title">Pedidos da campanha<span>${count} ${count === 1 ? 'pendente' : 'pendentes'}</span></h4>
      ${open.length ? open.map(card).join('') : '<p class="note-status">Nenhum pedido esperando você.</p>'}<p class="cc-shop-msg" data-gm-msg role="status"></p>${history}`;
    target.closest('.shop-gm')?.querySelector('[data-gm-count]')?.replaceChildren(count ? String(count) : '');
    if (window.wikiApp && window.wikiApp.setBadges) window.wikiApp.setBadges({ loja: count });
    return open;
  }

  // ================= Salvamento =================
  // Salva sozinho depois de um tempo sem mudanças; se a conexão cair, guarda neste aparelho.
  function createSaver(doc, statusEl, storage, onSaved = () => {}) {
    let timer = null;
    let chain = Promise.resolve();
    let queued = false;
    let stopped = false;
    const draftKey = `rascunho-personagem-${doc.id}`;
    const show = (text, kind = '') => { if (statusEl) { statusEl.textContent = text; statusEl.className = `cc-save ${kind}`; } };
    // Um salvamento por vez; o que chega enquanto um está em curso vira um só, depois dele.
    function save() {
      if (queued) return chain;
      queued = true;
      chain = chain.then(() => { queued = false; return stopped ? null : saveOnce(); });
      return chain;
    }
    async function saveOnce() {
      show('Salvando…');
      const body = { ...doc, resultado: result(doc) };
      const answer = await api(`api/personagens/${doc.id}`, { method: 'PUT', body });
      if (answer.status === 200) {
        doc.versao = answer.data.personagem.versao;
        doc.atualizado = answer.data.personagem.atualizado;
        doc.estadoFoundry = answer.data.personagem.estadoFoundry;
        // O botão da conta mostra o nome e o retrato do personagem em uso.
        if (window.playerAccount) window.playerAccount.update(answer.data.personagem);
        storage.set(draftKey, '');
        onSaved();
        show(`Salvo às ${new Date(doc.atualizado).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`, 'ok');
      } else if (answer.status === 409) {
        show('Este personagem foi alterado em outro lugar. Recarregue a página para ver a versão nova.', 'bad');
        stopped = true;
        return;
      } else if (!answer.status) {
        storage.set(draftKey, JSON.stringify({ base: doc.versao, doc }));
        show('Sem conexão: as mudanças estão guardadas neste aparelho e vão ser salvas quando voltar.', 'bad');
      } else {
        show(answer.data.erro || 'Não consegui salvar.', 'bad');
      }
    }
    return {
      changed() { show('Mudanças não salvas…'); clearTimeout(timer); timer = setTimeout(save, 1200); },
      now() { clearTimeout(timer); return save(); },
      draft() { try { return JSON.parse(storage.get(draftKey) || 'null'); } catch { return null; } },
      dropDraft() { storage.set(draftKey, ''); }
    };
  }

  // ================= Página: Criador =================
  const steps = ['Identidade', 'STATs', 'Perícias', 'Lifepath', 'Equipamento', 'Moradia', 'Revisão'];

  async function setupCreator(content, helpers) {
    esc = helpers.escapeHtml;
    const token = ++renderToken;
    const root = content.querySelector('#cc-root');
    const id = helpers.target && helpers.target.section;
    // A loja do passo 5 não herda o filtro de slot da página Loja.
    shopState.cyber = null;
    if (!id) { root.innerHTML = '<p>Abra um personagem em Personagens, ou crie um novo.</p>'; return; }
    const [answer, me] = await Promise.all([api(`api/personagens/${id}`), identity()]);
    if (token !== renderToken) return;
    if (!answer.status) { root.innerHTML = offline; return; }
    const loaded = answer.data.personagem;
    if (!loaded || loaded.publico) { root.innerHTML = `<div class="callout">${esc(answer.data.erro || 'Você só pode editar os seus personagens. Entre com o seu código em Personagens.')}</div>`; return; }
    // A loja de criação segue as regras da campanha do personagem.
    await loadShopRules(loaded.campanha);
    if (token !== renderToken) return;
    const doc = { ...blank(), ...loaded, lifepath: { ...blank().lifepath, ...(loaded.lifepath || {}) } };
    if (C.roleAliases[doc.role]) doc.role = C.roleAliases[doc.role];
    let step = Math.min(Math.max(Number(doc.passo) || 1, 1), steps.length);
    let mountTab = 'armas'; // aba aberta no quadro Montagem (passo 5)
    let portraitJob = null, portraitSaving = false;
    // Guarda só o que o jogador mudou na montagem (o resto sai do padrão).
    const setMount = (uid, field, value) => { doc.montagem = doc.montagem || {}; doc.montagem[uid] = { ...(doc.montagem[uid] || {}), [field]: value }; };
    const papel = me.data.papel;
    // Em jogo (importado no Foundry ou já na mesa da wiki), a mesa manda: o que é regra fica só para ver. Continuam
    // abertos nome, apelido, retrato, aparência, notas e Lifepath (o servidor garante o mesmo; só o mestre muda o resto).
    const noFoundry = Boolean(doc.foundry && doc.foundry.importado);
    const locked = noFoundry || Boolean(doc.jogo) || daWiki(doc);
    const lockBox = html => (locked ? `<fieldset disabled class="cc-locked">${html}</fieldset>` : html);

    root.innerHTML = `<div class="cc-steps" role="tablist">${steps.map((name, index) => `<button type="button" class="map-filter" data-step="${index + 1}">${index + 1}. ${name}</button>`).join('')}</div>
      <p class="cc-save" id="cc-save" role="status"></p><div id="cc-recover"></div>
      ${locked ? `<div class="callout cc-locked-note"><b>Este personagem já está ${noFoundry && !daWiki(doc) ? 'no Foundry' : 'em jogo, na mesa da wiki'}.</b> STATs, perícias, Role, equipamento e moradia agora mudam ${noFoundry && !daWiki(doc) ? 'lá' : 'na mesa'}, pelo mestre; a ficha mostra a mesa, e as compras são pela loja da campanha. Aqui você ainda muda o nome, o retrato, a aparência, as notas e o Lifepath.</div>` : ''}
      <div class="cc-layout"><div class="cc-main"><div id="cc-help"></div><div id="cc-step"></div>
      <p class="cc-toolbar"><button class="action" type="button" data-nav="-1">Voltar</button><button class="action" type="button" data-nav="1">Próximo</button><button class="action" type="button" data-cc-sheet>Ver a ficha</button></p></div>
      <div class="cc-summary" role="complementary" aria-label="Resumo do personagem"><details id="cc-summary"></details></div></div>`;
    // Depois de cada salvamento o servidor diz se o personagem mudou desde o envio: o quadro da revisão acompanha.
    const refreshFoundry = () => { const holder = root.querySelector('#cc-step [data-cc-foundry]'); if (holder && !holder.querySelector('[data-cc-send]:disabled')) holder.outerHTML = foundryBox(doc, papel); };
    const saver = createSaver(doc, root.querySelector('#cc-save'), helpers.storage, refreshFoundry);
    const changed = () => { saver.changed(); markSteps(); drawSummary(); };
    // Resumo: aberto em tela larga, recolhido no celular; o jogador abre e fecha à vontade.
    const summaryEl = root.querySelector('#cc-summary');
    summaryEl.open = window.matchMedia('(min-width: 1000px)').matches;
    const drawSummary = () => { summaryEl.innerHTML = summaryHtml(doc); };
    // Ajuda: aberta até o jogador fechar (fica lembrado neste aparelho).
    const helpEl = root.querySelector('#cc-help');
    const drawHelp = () => {
      const [page, text] = HELP[step];
      helpEl.innerHTML = `<details class="cc-help"${helpers.storage.get('criador-ajuda') === 'fechada' ? '' : ' open'}><summary>Como funciona${page ? ` <small>${page}</small>` : ''}</summary>${text}</details>`;
      helpEl.firstElementChild.addEventListener('toggle', event => helpers.storage.set('criador-ajuda', event.target.open ? '' : 'fechada'));
    };

    // Rascunho que não chegou ao servidor (conexão caiu): oferece recuperar.
    const draft = saver.draft();
    if (draft && draft.base === doc.versao && draft.doc) {
      const recover = root.querySelector('#cc-recover');
      recover.innerHTML = '<div class="callout">Há mudanças deste personagem guardadas neste aparelho que não chegaram ao servidor. <button class="action" type="button" data-cc-recover>Recuperar</button> <button class="action" type="button" data-cc-discard>Descartar</button></div>';
      recover.onclick = event => {
        if (event.target.closest('[data-cc-recover]')) { Object.assign(doc, draft.doc, { versao: doc.versao }); recover.innerHTML = ''; draw(); changed(); }
        if (event.target.closest('[data-cc-discard]')) { saver.dropDraft(); recover.innerHTML = ''; }
      };
    }

    const stepEl = root.querySelector('#cc-step');
    function markSteps() {
      const issues = pending(doc);
      root.querySelectorAll('[data-step]').forEach(button => {
        const n = Number(button.dataset.step);
        button.classList.toggle('active', n === step);
        button.classList.toggle('cc-done', n < steps.length && !issues.some(issue => issue.step === n) && (n !== 1 || Boolean(doc.role)));
      });
    }
    function go(n) {
      step = Math.min(Math.max(n, 1), steps.length);
      doc.passo = step;
      draw();
      changed();
      root.scrollIntoView({ block: 'start' });
    }
    function draw() {
      const html = [drawIdentity, drawStats, drawSkills, drawLifepath, drawGear, drawHousing, drawReview][step - 1]();
      stepEl.innerHTML = [2, 3, 5].includes(step) ? lockBox(html) : html;
      wireCyber(stepEl);
      if (step === 5 && doc.metodo === 'pacote') renderShop(stepEl.querySelector('#cc-shop'), doc, { onChange: changed, readOnly: Boolean(doc.foundry) || daWiki(doc) });
      if (helpEl.dataset.step !== String(step)) { helpEl.dataset.step = String(step); drawHelp(); }
      if (helpers.linkGlossary) helpers.linkGlossary(stepEl);
      markSteps();
      drawSummary();
    }

    // ---------- 1. Identidade ----------
    function drawIdentity() {
      const role = roleById(doc.role);
      const rankOptions = rank => Array.from({ length: 10 }, (_, index) => `<option value="${index + 1}"${index + 1 === rank ? ' selected' : ''}>${index + 1}</option>`).join('');
      const secondary = rolesOf(doc)[1];
      return `${box('Quem é', `<div class="cc-form"><label>Nome<input data-campo="nome" value="${esc(doc.nome)}" maxlength="80"></label><label>Apelido (handle)<input data-campo="apelido" value="${esc(doc.apelido)}" maxlength="80"></label><label class="cc-wide">Aparência e jeito<textarea data-campo="aparencia" rows="2" maxlength="2000">${esc(doc.aparencia)}</textarea></label></div>`)}
        ${box('Retrato', `<div class="cc-portrait-edit">${portraitImg(portraitUrl(doc), 'cc-portrait', doc.nome) || '<div class="cc-portrait cc-portrait-empty">sem retrato</div>'}
          <div class="cc-portrait-tools"><p><label class="action cc-file">Enviar imagem<input type="file" accept="image/png,image/jpeg,image/webp" data-portrait-file></label>${portraitUrl(doc) ? ' <button type="button" class="action" data-portrait-adjust>Ajustar recorte</button> <button type="button" class="action cc-danger" data-portrait-remove>Tirar retrato</button>' : ''}</p>
          <p class="cc-msg" data-portrait-msg role="status"></p>
          <p class="note-status">Escolha o enquadramento antes de salvar. O retrato fica quadrado, com 512 px, e a imagem inteira fica guardada para ajustar depois. A imagem vai para a ficha e o token no Foundry. Só vale a imagem enviada: um link de outro site entregaria a quem o pôs o endereço de quem abre a ficha.</p></div></div>`)}
        ${lockBox(`${box('Role', `<div class="cc-choices">${C.roles.map(item => `<button type="button" class="cc-choice${item.id === doc.role ? ' active' : ''}" data-role="${item.id}"><b>${item.nome}</b><small>${esc(item.habilidade)}</small><span>${esc(item.resumo)}</span></button>`).join('')}</div>
          <p><label>Rank da Role principal <select data-role-rank="principal"${role ? '' : ' disabled'}>${rankOptions(rankOf(doc) || 4)}</select></label></p>
          ${role && role.especializacoes ? `<h4>Especialização de ${role.nome}</h4><div class="cc-choices">${role.especializacoes.map(item => `<button type="button" class="cc-choice${item.id === doc.especializacao ? ' active' : ''}" data-spec="${item.id}"><b>${item.nome}</b><span>Soma o Rank em ${item.pericias.map(skillPt).join(', ')}.</span></button>`).join('')}</div>` : ''}
          <p><label>Segunda Role (opcional) <select data-role-secondary${role ? '' : ' disabled'}><option value="">Sem segunda Role</option>${C.roles.filter(item => item.id !== doc.role).map(item => `<option value="${item.id}"${item.id === secondary?.id ? ' selected' : ''}>${esc(item.nome)}</option>`).join('')}</select></label>
            ${secondary ? `<label>Rank da segunda Role <select data-role-rank="secundaria">${rankOptions(secondary.rank)}</select></label>` : ''}</p>
          <p class="note-status">Combine os Ranks com o mestre. As duas Roles têm habilidades próprias; STATs, perícias, equipamento inicial e orçamento vêm uma vez, pela principal. Esta regra da mesa não gasta IP.</p>
          <p><button class="action" type="button" data-page="roles">Ler as Roles</button></p>`)}
        ${roleViews(doc).map(view => drawRoleAbilities(view) + drawMotorpool(view)).join('')}
        ${box('Método de criação', `<div class="cc-choices">${C.methods.map(item => `<button type="button" class="cc-choice${item.id === doc.metodo ? ' active' : ''}" data-method="${item.id}"><b>${item.nome}</b><span>${esc(item.resumo)}</span></button>`).join('')}</div>`)}`)}`;
    }
    // Sub-habilidades (Solo, Tech, Medtech): − e + em cada uma, até o máximo, com os pontos que faltam.
    function drawRoleAbilities(view) {
      const spec = abilitySpec(view);
      if (!spec) return '';
      const used = abilityPoints(view);
      const rows = spec.itens.map(item => {
        const value = Number((view.habilidades || {})[item.id]) || 0;
        return `<tr><td><b>${esc(item.nome)}</b><br><small class="cc-desc">${esc(item.desc)}</small></td><td><span class="cc-level"><button type="button" class="action" data-hab-minus="${esc(item.id)}"${value <= 0 ? ' disabled' : ''} aria-label="Menos ${esc(item.nome)}">−</button><b>${value}</b><button type="button" class="action" data-hab-plus="${esc(item.id)}"${value >= spec.max || used >= spec.pontos ? ' disabled' : ''} aria-label="Mais ${esc(item.nome)}">+</button></span></td></tr>`;
      }).join('');
      const derived = (spec.derivadas || []).length ? `<p class="note-status">No Foundry: ${roleAbilityRanks(view).filter(entry => spec.derivadas.some(item => item.id === entry.nome)).map(entry => `${entry.nome === 'Surgery Skill' ? 'perícia Cirurgia' : 'perícia Tecnologia Médica'} ${entry.rank}`).join(' · ')}.</p>` : '';
      const explanation = view.role === 'tech' ? `Distribua ${spec.pontos} pontos, até ${spec.max} em cada especialidade (duas por Rank).` : `Distribua ${spec.pontos} pontos para o Rank ${rankOf(view)}.`;
      return box(`${esc(roleName(view.role))} · ${esc(spec.titulo)} <small>${spec.pagina}</small>`, `<p class="cc-points${used !== spec.pontos ? ' cc-bad' : ''}">Pontos: ${used} de ${spec.pontos}${spec.max < spec.pontos ? ` · até ${spec.max} em cada` : ''}</p>
        <div class="table-wrap dense"><table class="cc-abilities"><tbody>${rows}</tbody></table></div><p class="note-status">${esc(explanation)}${view.role === 'solo' ? ` ${esc(spec.nota)}` : ''}</p>${derived}`, ` data-cc-abilities data-role-context="${view.role}"`);
    }
    // Oficina da Família do Nomad: uma escolha por Rank, em qualquer uma das duas Roles.
    function drawMotorpool(view) {
      if (view.role !== 'nomad') return '';
      const choices = rankOf(view);
      const pool = motorpool(view);
      const rows = Array.from({ length: choices }, (_, index) => {
        const current = (view.oficina || [])[index] || '';
        const options = motorpoolChoices(view, index);
        const stale = current && !options.some(option => option.value === current);
        return `<label class="cc-motorpool-row">Escolha ${index + 1}<select data-oficina="${index}"><option value="">— escolha —</option>${stale ? `<option value="${esc(current)}" selected>(não vale mais) ${esc(current)}</option>` : ''}${options.map(option => `<option value="${esc(option.value)}"${option.value === current ? ' selected' : ''}>${esc(option.label)}</option>`).join('')}</select></label>`;
      }).join('');
      const fleet = pool.veiculos.length ? `<h4>Veículos da família</h4><ul class="cc-items">${pool.veiculos.map(entry => `<li><b>${esc(entry.veiculo.nome)}</b>${entry.upgrades.length ? `: ${entry.upgrades.map(item => esc(item.upgrade.nome)).join(', ')}` : ''}</li>`).join('')}</ul>` : '';
      const upgradeHelp = `<details class="cc-help-inline"><summary>O que cada upgrade faz</summary><dl class="cc-lifepath">${MP().upgrades.map(item => `<dt>${esc(item.nome)}</dt><dd>${esc(item.desc)}</dd>`).join('')}</dl></details>`;
      return box(`Oficina da Família <small>${MP().pagina}</small>`, `<p>A cada Rank de Moto, o Nomad ganha um veículo de série da família ou um upgrade num veículo dela. No Rank ${choices}: <b>${choices} escolhas</b>.</p>
        <p class="note-status">O catálogo deste criador oferece o Groundcar Compacto, a Moto Estradeira, o Jetski, o Girocóptero e upgrades de Rank 1. Combine opções avançadas com o mestre para montar no Foundry.</p>
        <div class="cc-motorpool">${rows}</div>${fleet}<p class="note-status">Só um veículo da família fica com você de cada vez: troca com a família de um dia para o outro. Destruído, a família conserta em uma semana, por 500eb.</p>${upgradeHelp}`, ` data-cc-motorpool data-role-context="${view.role}"`);
    }

    // ---------- 2. STATs ----------
    function drawStats() {
      if (!doc.role || !doc.metodo) return box('STATs', '<p>Escolha a Role e o método no passo 1.</p>');
      const stats = computeStats(doc);
      const table = tableOf(doc);
      const derived = C.derived(stats);
      let body = '';
      if (doc.metodo === 'ratoderua') {
        const source = (roleById(doc.role) || {}).tabelas;
        body = `<p>Role 1d10 e pegue a linha inteira da tabela de ${esc(roleName(doc.role))}${source !== doc.role ? ` (a do ${esc(source.charAt(0).toUpperCase() + source.slice(1))} do RED)` : ''}, ou clique numa linha para escolher.</p>
          <p><button class="action" type="button" data-roll-row>Rolar 1d10</button></p>
          <div class="table-wrap dense"><table class="cc-pick"><thead><tr><th>1d10</th>${statKeys.map(stat => `<th>${stat}</th>`).join('')}</tr></thead><tbody>${table.map((row, index) => `<tr data-row="${index + 1}" class="${doc.sorteio.linha === index + 1 ? 'cc-picked' : ''}"><td><b>${index + 1}</b></td>${row.map(value => `<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      } else if (doc.metodo === 'edgerunner') {
        body = `<p>Role 1d10 para cada STAT e pegue o valor daquela linha na coluna dela.</p><p><button class="action" type="button" data-roll-each>Rolar todos</button></p>
          <div class="cc-stats">${statKeys.map(stat => `<div class="cc-stat"><span title="${STAT_MEANING[stat]}">${stat}</span><b>${stats[stat] || '—'}</b><small>${doc.sorteio[stat] ? `1d10: ${doc.sorteio[stat]}` : ''}</small><button class="action" type="button" data-roll-stat="${stat}">Rolar</button></div>`).join('')}</div>`;
      } else {
        const points = statPoints(stats);
        body = `<p>Distribua <b>${C.completePackage.pontosStat}</b> pontos; cada STAT de ${C.completePackage.statMin} a ${C.completePackage.statMax}. <b class="${points === C.completePackage.pontosStat ? 'cc-ok' : 'cc-bad'}">Usados: ${points}</b></p>
          <div class="cc-stats">${statKeys.map(stat => `<div class="cc-stat"><span title="${STAT_MEANING[stat]}">${stat}</span><b>${stats[stat]}</b><div class="cc-step-buttons"><button type="button" class="action" data-stat-minus="${stat}" aria-label="Diminuir ${stat}">−</button><button type="button" class="action" data-stat-plus="${stat}" aria-label="Aumentar ${stat}">+</button></div></div>`).join('')}</div>`;
      }
      return `${box('STATs', body)}${box('Valores derivados', `<p class="cc-derived"><span>HP <b>${derived.hp}</b></span><span>Gravemente Ferido <b>${derived.gravemente}</b></span><span>Death Save <b>${derived.deathSave}</b></span><span>Humanidade <b>${derived.humanidade}</b></span><span>Andar <b>${derived.andar} m</b></span><span>Correr <b>${derived.correr} m</b></span></p><p class="note-status">HP = 10 + 5 × (média de BODY e WILL, para cima). A Humanidade cai com o cyberware no passo 5.</p>`)}`;
    }

    // ---------- 3. Perícias ----------
    function typeSelect(base, current, attr) {
      const info = C.specializedSkills[base];
      const options = base === 'Language' ? Object.entries(C.languages) : Object.entries(info.tipos);
      return `<select ${attr} aria-label="Tipo de ${info.nome}"><option value="">Escolha…</option>${options.map(([en, pt]) => `<option value="${esc(en)}"${en === current ? ' selected' : ''}>${esc(pt)}</option>`).join('')}</select>`;
    }
    function drawSkills() {
      if (!doc.role || !doc.metodo) return box('Perícias', '<p>Escolha a Role e o método no passo 1.</p>');
      const stats = computeStats(doc);
      const rows = skillRows(doc);
      const used = skillPointsUsed(doc);
      const budget = skillBudget(doc);
      const origin = doc.lifepath.origem ? C.originLanguages[doc.lifepath.origem - 1] : null;
      const suggested = doc.metodo === 'pacote' ? suggestedSkills(doc) : new Set();
      // No Pacote Completo, as 20 perícias da Role vêm primeiro e destacadas.
      if (suggested.size) rows.sort((a, b) => Number(suggested.has(b[0])) - Number(suggested.has(a[0])));
      const suggestButton = `<button class="action" type="button" data-skill-suggest>Distribuir sugerido</button>`;
      const header = doc.metodo === 'ratoderua'
        ? '<p>No Rato de Rua as perícias vêm prontas. Só escolha os tipos e a língua.</p>'
        : `<p>${doc.metodo === 'edgerunner' ? 'Distribua os pontos entre as 20 perícias da Role, cada uma de 2 a 6.' : `Distribua os pontos em qualquer perícia, até 6; as básicas (em negrito) começam em 2. As ${suggested.size} sugeridas para ${esc(roleName(doc.role))} vêm primeiro.`} As marcadas ×2 custam o dobro. <b class="${used === budget ? 'cc-ok' : 'cc-bad'}">Pontos: ${used} de ${budget}</b></p><p>${suggestButton} <small class="note-status">Põe os níveis do Rato de Rua da Role (86 pontos certinhos).</small></p>`;
      const line = ([name, level, editable]) => {
        const info = skillInfo.get(name) || {};
        const special = C.specializedSkills[name];
        return `<tr${suggested.has(name) ? ' class="cc-suggested"' : ''}><td>${info.basica ? `<b>${esc(info.pt)}</b>` : esc(special ? special.nome : info.pt || name)}${info.x2 ? ' <small>×2</small>' : ''}${suggested.has(name) ? ' <small class="cc-tag">sugerida</small>' : ''}${special ? ` ${typeSelect(name, doc.tipos[name], `data-tipo="${esc(name)}"`)}` : ''}${name === 'Local Expert (Your Home)' ? ` <select data-casa aria-label="Seu bairro"><option value="">Bairro…</option>${C.homeDistricts.map(place => `<option${place === doc.casa ? ' selected' : ''}>${place}</option>`).join('')}</select>` : ''}${info.desc ? `<small class="cc-desc">${esc(info.desc)}</small>` : ''}</td>
          <td>${info.stat || ''}</td><td class="cc-level">${editable ? `<button type="button" class="action" data-skill-minus="${esc(name)}" aria-label="Diminuir ${esc(special ? special.nome : info.pt || name)}">−</button><b>${level}</b><button type="button" class="action" data-skill-plus="${esc(name)}" aria-label="Aumentar ${esc(special ? special.nome : info.pt || name)}">+</button>` : `<b>${level}</b>`}</td><td><b>${level + (stats[info.stat] || 0)}</b></td></tr>`;
      };
      const specialSuggested = doc.metodo === 'pacote' ? (C.streetratSkills[(roleById(doc.role) || {}).tabelas] || []).filter(([name]) => C.specializedSkills[name]) : [];
      const extras = doc.metodo === 'pacote' ? `<h4>Perícias de escolha extras</h4><p class="note-status">Outras línguas, artes marciais (×2), instrumentos ou ciências.${specialSuggested.length ? ` Sugerida para ${esc(roleName(doc.role))}: ${specialSuggested.map(([name, level]) => `${esc(C.specializedSkills[name].nome)} (${level})`).join(', ')}.` : ''}</p>
        ${doc.extras.map((extra, index) => `<div class="cc-extra">${esc(C.specializedSkills[extra.base].nome)} ${typeSelect(extra.base, extra.tipo, `data-extra-tipo="${index}"`)} <span class="cc-level"><button type="button" class="action" data-extra-minus="${index}" aria-label="Diminuir ${esc(C.specializedSkills[extra.base].nome)}">−</button><b>${extra.nivel}</b><button type="button" class="action" data-extra-plus="${index}" aria-label="Aumentar ${esc(C.specializedSkills[extra.base].nome)}">+</button></span> <button type="button" class="action cc-danger" data-extra-remove="${index}">Tirar</button></div>`).join('')}
        <p>${SPECIAL.map(base => `<button type="button" class="action" data-extra-add="${base}">+ ${C.specializedSkills[base].nome}</button>`).join(' ')}</p>` : '';
      return `${box('Língua da origem (4 níveis grátis)', `<p>${origin ? `Pela sua origem (Lifepath), as opções são: ${origin.map(en => C.languages[en]).join(', ')}. Pode escolher outra.` : 'Role a Origem cultural no Lifepath (passo 4) para ver as línguas da sua região, ou escolha agora.'}</p>${typeSelect('Language', doc.lingua, 'data-lingua')}`)}
        ${box('Perícias', `${header}<div class="table-wrap dense"><table><thead><tr><th>Perícia</th><th>STAT</th><th>Nível</th><th>Base</th></tr></thead><tbody>${rows.map(line).join('')}</tbody></table></div>${extras}`)}`;
    }

    // ---------- 4. Lifepath ----------
    function lpSelect(key, value, attr) {
      return `<select ${attr}><option value="">Escolha…</option>${lpTable(key).linhas.map(([from, to, html]) => `<option value="${from}"${Number(value) === from ? ' selected' : ''}>${from === to ? from : `${from}–${to}`}. ${esc(strip(html)).slice(0, 110)}</option>`).join('')}</select>`;
    }
    function drawLifepath() {
      const lp = doc.lifepath;
      const fields = lifepathFields.map(([key, label]) => `<div class="cc-lp"><label>${label}</label>${lpSelect(key, lp[key], `data-lp="${key}"`)}<button type="button" class="action" data-lp-roll="${key}">Rolar</button></div>`).join('');
      const list = (title, kind, items, render) => `<h4>${title}</h4>${items.length ? items.map((item, index) => `<div class="cc-lp-list">${render(item, index)}<button type="button" class="action cc-danger" data-lp-remove="${kind}:${index}">Tirar</button></div>`).join('') : '<p class="note-status">Nenhum.</p>'}<p><button type="button" class="action" data-lp-count="${kind}">Rolar quantos (1d10 − 7)</button> <button type="button" class="action" data-lp-add="${kind}">Adicionar um</button></p>`;
      return `${box('Lifepath', `<p>Role cada item ou escolha. <button type="button" class="action" data-lp-all>Rolar tudo</button></p><div class="cc-lp-grid">${fields}</div>`)}
        ${box('Relações', `${list('Amigos', 'amigos', lp.amigos, (value, index) => lpSelect('amigo', value, `data-lp-item="amigos:${index}"`))}
          ${list('Inimigos', 'inimigos', lp.inimigos, (enemy, index) => ['quem', 'causa', 'recursos', 'vinganca'].map(part => lpSelect(part === 'vinganca' ? 'vinganca' : `inimigo-${part}`, enemy[part], `data-lp-enemy="${index}:${part}"`)).join(''))}
          ${list('Amores trágicos', 'amores', lp.amores, (value, index) => lpSelect('amor', value, `data-lp-item="amores:${index}"`))}`)}
        ${roleViews(doc).length ? roleViews(doc).map(drawRoleLifepath).join('') : box('Lifepath da Role', '<p>Escolha a Role no passo 1 para ver as perguntas dela.</p>')}
        ${box('Notas do Lifepath', `<label>O que mais quiser contar da história do personagem. Vai junto para o Foundry, depois do Lifepath da Role.<textarea data-lp-text="roleLifepath" rows="3" maxlength="3000">${esc(lp.roleLifepath || '')}</textarea></label>`)}`;
    }
    async function uploadPortrait(source, initial = null, keepOriginal = false) {
      const msg = root.querySelector('[data-portrait-msg]');
      if (!source || portraitSaving) return;
      portraitJob?.abort();
      const job = new AbortController(); portraitJob = job;
      const alive = () => !job.signal.aborted && token === renderToken && root.isConnected;
      const cancelOnNavigation = () => job.abort();
      document.addEventListener('wiki:pagina', cancelOnNavigation, { once: true });
      if (msg) msg.textContent = 'Abrindo imagem…';
      try {
        // Ao reajustar, reutiliza os bytes da fonte para não acumular perdas de compressão.
        let original = null;
        if (keepOriginal) {
          const response = await fetch(source, { signal: job.signal, cache: 'no-store' });
          if (!response.ok) throw new Error('Não consegui abrir a imagem original. Tente novamente ou envie o arquivo.');
          source = await response.blob();
          original = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('Não consegui ler a imagem original.'));
            reader.readAsDataURL(source);
          });
        }
        const image = await loadPortrait(source, job.signal);
        if (!alive()) return;
        if (msg) msg.textContent = '';
        const saved = await cropPortrait(image, initial, job.signal, async body => {
          if (!alive()) throw new DOMException('Cancelado.', 'AbortError');
          portraitSaving = true;
          try {
            const answer = await api(`api/personagens/${doc.id}/retrato`, { method: 'POST', body, signal: job.signal });
            if (answer.status !== 200) throw new Error(answer.data.erro || 'Não consegui salvar o recorte.');
            return answer.data;
          } finally { if (portraitJob === job) portraitSaving = false; }
        }, original);
        if (!saved || !alive()) return;
        doc.retrato = saved.retrato; doc.retratoOriginal = saved.retratoOriginal; doc.retratoRecorte = saved.retratoRecorte;
        if (window.playerAccount) window.playerAccount.update({ id: doc.id, retrato: doc.retrato });
        draw(); root.querySelector('[data-portrait-adjust]')?.focus(); changed();
      } catch (error) {
        const current = root.querySelector('[data-portrait-msg]');
        if (alive() && current) current.textContent = error.message;
      } finally {
        document.removeEventListener('wiki:pagina', cancelOnNavigation);
        if (portraitJob === job) { portraitJob = null; portraitSaving = false; }
      }
    }
    async function removePortrait() {
      if (portraitSaving) return;
      portraitJob?.abort();
      const job = new AbortController(); portraitJob = job; portraitSaving = true;
      const alive = () => !job.signal.aborted && token === renderToken && root.isConnected;
      const cancelOnNavigation = () => job.abort();
      document.addEventListener('wiki:pagina', cancelOnNavigation, { once: true });
      const controls = root.querySelectorAll('[data-portrait-file], [data-portrait-adjust], [data-portrait-remove]');
      controls.forEach(control => { control.disabled = true; });
      const msg = root.querySelector('[data-portrait-msg]');
      if (msg) msg.textContent = 'Tirando retrato…';
      try {
        const answer = await api(`api/personagens/${doc.id}/retrato`, { method: 'DELETE', signal: job.signal });
        if (!alive()) return;
        if (answer.status !== 200) { if (msg) msg.textContent = answer.data.erro || 'Não consegui tirar.'; return; }
        doc.retrato = null; doc.retratoLink = ''; doc.retratoOriginal = false; doc.retratoRecorte = null;
        draw(); changed();
        if (window.playerAccount) window.playerAccount.update({ id: doc.id, retrato: '' });
      } finally {
        document.removeEventListener('wiki:pagina', cancelOnNavigation);
        controls.forEach(control => { control.disabled = false; });
        if (portraitJob === job) { portraitJob = null; portraitSaving = false; }
      }
    }
    function drawRoleLifepath(view) {
      const role = roleById(view.role);
      if (!role) return box('Lifepath da Role', '<p>Escolha a Role no passo 1 para ver as perguntas dela.</p>');
      const answers = view.lifepath.role || {};
      const source = role.tabelas !== role.id ? ` O ${esc(role.nome)} de 2077 usa as tabelas do ${role.tabelas === 'exec' ? 'Exec' : 'Rockerboy'} do RED.` : '';
      const field = table => table.dado
        ? `<select data-rlp="${table.id}" aria-label="${esc(table.titulo)}"><option value="">Escolha…</option>${table.linhas.map((line, index) => `<option value="${index + 1}"${Number(answers[table.id]) === index + 1 ? ' selected' : ''}>${index + 1}. ${esc(line)}</option>`).join('')}</select><button type="button" class="action" data-rlp-roll="${table.id}">Rolar 1d${table.dado}</button>`
        : `<div class="cc-rlp-pick">${table.linhas.map((line, index) => `<button type="button" class="map-filter${Number(answers[table.id]) === index + 1 ? ' active' : ''}" data-rlp-pick="${table.id}:${index + 1}">${esc(line)}</button>`).join('')}</div>`;
      return box(`Lifepath da Role: ${esc(role.nome)}`, `<p>Perguntas próprias da Role (RED p. 54–70). Role cada uma ou escolha; algumas só aparecem depois de outra.${source} <button type="button" class="action" data-rlp-all>Rolar tudo da Role</button></p>
        <div class="cc-lp-grid cc-rlp">${roleLpActive(view).map(table => `<div class="cc-lp"><label>${esc(table.titulo)}</label>${field(table)}</div>`).join('')}</div>`, ` data-role-context="${view.role}"`);
    }
    const rollLp = key => helpers.rollDice('1d10');
    const newEnemy = () => ({ quem: rollLp(), causa: rollLp(), recursos: rollLp(), vinganca: rollLp() });

    // ---------- 5. Equipamento ----------
    function drawGear() {
      if (!doc.role || !doc.metodo) return box('Equipamento', '<p>Escolha a Role e o método no passo 1.</p>');
      const stats = computeStats(doc);
      const hum = humanity(doc, stats);
      const free = `<p>Nos anos 2070 (Mission Kit), todo personagem começa com o <b>Neuroport</b>, de graça e sem perder Humanidade. Ele já traz o Neural Link (5 slots), o Personal Link (Interface Plugs), dois Shard Slots, o Biomonitor, o Virtu e o HUD, e é o que todo cyberware que não seja de grau médico exige.</p>`;
      const humanityLine = `<p class="cc-derived"><span>Humanidade <b>${hum.atual}/${hum.max}</b></span><span>Perda <b>${hum.perda}</b></span><span>EMP <b>${hum.emp}</b>${hum.emp !== stats.EMP ? ` <small>(era ${stats.EMP})</small>` : ''}</span></p><p class="note-status">Cada cyberware perde o valor fixo de Humanidade do livro. A EMP é a Humanidade ÷ 10, para baixo.</p>${cyberpsychosis(hum) ? `<p class="note-status cc-bad" data-cc-psicose>${esc(cyberpsychosis(hum))} <button class="cc-link" type="button" data-page="humanity">Ciberpsicose</button></p>` : ''}`;
      const warnings = missingFoundations(doc).map(entry => `<li>${esc(entry.item.nome)} precisa da base (${esc(entry.item.sub)}).</li>`).join('');
      if (doc.metodo === 'pacote') {
        return `${box('Neuroport e Humanidade', free + humanityLine + (warnings ? `<ul class="cc-warn">${warnings}</ul>` : ''))}${box('Loja inicial', '<div id="cc-shop"></div>')}${drawAssembly()}`;
      }
      const pack = C.packages[(roleById(doc.role) || {}).tabelas] || {};
      const label = ([id, qty]) => { const item = catalog.get(id) || {}; return `${esc(item.nome || id)}${qty > 1 ? ` ×${qty}` : ''}`; };
      const kit2077 = uses2077Kit(doc, pack);
      const categoryBox = (category, title) => `<h4>${title}</h4><ul class="cc-items">${(pack[category] || []).map((entry, index) => {
        if (kit2077 && category === 'equipamento' && isRedDeckEntry(entry)) return '';
        if (!entry.ou) return `<li>${label(entry)}${(C.free2077.some(free2077 => free2077.id === entry[0]) || C.neuroportIncludes.includes(entry[0])) && category === 'cyberware' ? ' <small class="cc-ok">já vem no Neuroport</small>' : ''}</li>`;
        const key = `${category}:${index}`;
        const chosen = Number(doc.escolhas[key]) || 0;
        return `<li>${entry.ou.map((option, k) => `<label class="cc-radio"><input type="radio" name="esc-${key}" data-escolha="${key}" value="${k}"${k === chosen ? ' checked' : ''}> ${option.map(label).join(' + ')}</label>`).join(' <small>ou</small> ')}</li>`;
      }).join('')}</ul>`;
      let kitBox = '';
      if (pack.kit2077) {
        const chosen = chosenQuickhacks(doc, pack);
        const deck = catalog.get(pack.kit2077.deck) || {};
        const hacks = kit2077 ? `<h4>Quickhacks: ${chosen.length} de ${pack.kit2077.escolher}</h4><div class="cc-hacks">${pack.kit2077.quickhacks.map(([id, text]) => {
          const on = chosen.includes(id);
          return `<label class="cc-radio"><input type="checkbox" data-quickhack="${id}"${on ? ' checked' : ''}${!on && chosen.length >= pack.kit2077.escolher ? ' disabled' : ''}> <b>${esc((catalog.get(id) || {}).nome || id)}</b> <small>${esc(text)}</small></label>`;
        }).join('')}</div>` : '';
        kitBox = box('Kit de Netrunner', `<p>Dá para trocar o cyberdeck e os programas do RED pelo deck do suplemento de fã, com quickhacks dele. Os do Mission Kit o netrunner já faz pelo Rank de Interface. O resto do pacote não muda.</p>
          <p><label class="cc-radio"><input type="radio" name="kitnet" data-kitnet="red"${kit2077 ? '' : ' checked'}> <b>Kit do RED:</b> Cyberdeck (7 slots) e os programas do pacote, logo abaixo</label>
          <label class="cc-radio"><input type="radio" name="kitnet" data-kitnet="2077"${kit2077 ? ' checked' : ''}> <b>Kit do suplemento de fã:</b> ${esc(deck.nome || 'Militech Hunter MK.1')} (7 slots) e ${pack.kit2077.escolher} quickhacks de 100eb</label></p>${hacks}`);
      }
      return `${kitBox}${box('Pacote da Role', `<p>No ${esc((methodById(doc.metodo) || {}).nome)} o equipamento vem pronto. Escolha onde houver opção.</p>${categoryBox('armas', 'Armas e armaduras')}${categoryBox('equipamento', 'Equipamento')}${kit2077 ? `<ul class="cc-items"><li>${esc((catalog.get(pack.kit2077.deck) || {}).nome || '')} <small class="cc-ok">kit de 2077</small></li>${chosenQuickhacks(doc, pack).map(id => `<li>${esc((catalog.get(id) || {}).nome || id)} <small class="cc-ok">kit de 2077</small></li>`).join('')}</ul>` : ''}${categoryBox('moda', 'Moda')}${categoryBox('cyberware', 'Cyberware')}`)}
        ${box('Neuroport e Humanidade', free + humanityLine + (warnings ? `<ul class="cc-warn">${warnings}</ul>` : ''))}
        ${box('Mais 500eb para gastar', '<p>Além do pacote, você ganha 500eb para comprar outros itens ou guardar. Use a loja.</p><p><button type="button" class="action" data-cc-shop>Abrir a loja</button></p>')}
        ${drawAssembly()}`;
    }

    // ---------- 5. Montagem ----------
    // Como o equipamento vai estar no Foundry: o que está equipado, a munição em cada arma, os acessórios,
    // o cyberware em cada base e os programas no cyberdeck. Sai pronto; o jogador só muda o que quiser.
    function drawAssembly() {
      if (!doc.role || !doc.metodo) return '';
      const mont = assembly(doc);
      const rows = mont.rows;
      const label = row => `${esc(rowName(row))}${row.qtd > 1 ? ` ×${row.qtd}` : ''}`;
      const localSelect = row => CW.locais(row.item.cyber?.tipo).length ? `<label class="cc-mount-field cy-placement">Local <select class="cy-location-select" data-mont-local="${row.uid}"><option value="">Local não definido</option>${CW.locais(row.item.cyber.tipo).map(place => `<option value="${place.id}"${row.local === place.id ? ' selected' : ''}${row.item.cyber.base && rows.some(other => other.uid !== row.uid && other.item.cyber?.base && other.local === place.id) && row.local !== place.id ? ' disabled' : ''}>${esc(place.nome)}</option>`).join('')}</select></label>` : '';
      const splitButton = row => row.item.cyber && row.qtd > 1 && row.origem === 'loja' ? `<button type="button" class="action" data-mont-separar="${row.uid}">Separar unidades para escolher os locais</button>` : '';
      const usoSelect = row => `<select data-mont-uso="${row.uid}" aria-label="Uso">${Object.entries(USOS).map(([id, name]) => `<option value="${id}"${row.uso === id ? ' selected' : ''}>${name}</option>`).join('')}</select>`;
      const slotsText = row => `<small class="cc-slots${mont.free(row) < 0 ? ' cc-bad' : ''}">${capacityOf(row) - mont.free(row)} de ${capacityOf(row)} slots</small>`;
      const children = parent => rows.filter(row => row.em === parent.uid);
      // Mover um item para outro pai que caiba (ou soltar).
      const moveSelect = (row, parents, looseLabel = 'tirar') => `<select data-mont-em="${row.uid}" aria-label="Onde fica"><option value="-"${row.em === '-' || !row.em ? ' selected' : ''}>${looseLabel}</option>${parents.filter(parent => parentFits(row, parent) && (parent.uid === row.em || mont.free(parent) >= sizeOf(row))).map(parent => `<option value="${parent.uid}"${parent.uid === row.em ? ' selected' : ''}>${label(parent)}</option>`).join('')}</select>`;
      const addSelect = (parent, candidates, text) => {
        const options = candidates.filter(row => row.em !== parent.uid && parentFits(row, parent) && mont.free(parent) >= sizeOf(row));
        return options.length ? `<select data-mont-em-para="${parent.uid}" aria-label="${text}"><option value="">${text}…</option>${options.map(row => `<option value="${row.uid}">${label(row)}${row.em && row.em !== '-' ? ' (tirar de onde está)' : ''}</option>`).join('')}</select>` : '';
      };
      const tabs = [['armas', 'Armas', 'arma'], ['armadura', 'Armadura e roupa', ['armadura', 'roupa']], ['cyberware', 'Cyberware', ['cyberBase', 'cyberOpcao']], ['net', 'Netrunning', ['deck', 'deckItem']], ['outros', 'Outros', ['item', 'municao']]];
      const count = kinds => rows.filter(row => [].concat(kinds).includes(row.tipo)).length;
      let body = '';
      if (mountTab === 'armas') {
        const weapons = rows.filter(row => row.tipo === 'arma');
        const accessories = rows.filter(row => row.tipo === 'acessorio');
        body = weapons.map(weapon => {
          const a = weapon.item.arma;
          const ammo = rows.filter(row => row.tipo === 'municao' && ammoFits(row, weapon));
          const loaded = a.distancia && a.pente ? `<label class="cc-mount-field">Munição <select data-mont-municao="${weapon.uid}"><option value="-"${!weapon.municao || weapon.municao === '-' ? ' selected' : ''}>descarregada</option>${ammo.map(row => `<option value="${row.uid}"${weapon.municao === row.uid ? ' selected' : ''}>${label(row)}</option>`).join('')}</select></label>${ammo.length ? '' : ' <small class="cc-wait">sem munição compatível no inventário</small>'}` : '';
          const attached = children(weapon).map(row => `<li>${label(row)} <button type="button" class="action cc-danger" data-mont-soltar="${row.uid}">Tirar</button></li>`).join('');
          const slots = a.slots && a.distancia && !a.exotica ? `<div class="cc-mount-children">${slotsText(weapon)}${attached ? `<ul class="cc-items">${attached}</ul>` : ''}${addSelect(weapon, accessories, 'Encaixar acessório')}</div>` : '';
          return `<div class="cc-mount-row"><div><b>${label(weapon)}</b><br><small>${esc([a.dano, `CDT ${a.cdt}`, a.pente ? `pente ${a.pente}` : '', `${a.maos} mão${a.maos > 1 ? 's' : ''}`].filter(Boolean).join(' · '))}</small></div><div class="cc-mount-controls">${usoSelect(weapon)}${loaded}</div>${slots}</div>`;
        }).join('') || '<p class="note-status">Nenhuma arma.</p>';
        const loose = accessories.filter(row => !row.em || row.em === '-');
        if (loose.length) body += `<p class="note-status">Acessórios soltos (vão para o inventário): ${loose.map(label).join(', ')}.</p>`;
      } else if (mountTab === 'armadura') {
        const armors = rows.filter(row => row.tipo === 'armadura' && !row.item.armadura.escudo);
        const location = (loc, title) => {
          const covering = armors.filter(row => armorLocations(row.item).includes(loc));
          const current = covering.find(row => row.uso === 'equipado');
          return covering.length ? `<div class="cc-mount-row"><div><b>${title}</b> <small>SP ${mont.sp[loc]}</small></div><div class="cc-options">${[...covering, null].map(row => `<label class="cc-radio"><input type="radio" name="mont-${loc}" data-mont-armadura="${loc}" value="${row ? row.uid : '-'}"${row === (current || null) ? ' checked' : ''}> ${row ? `${label(row)} <small>SP ${row.item.armadura[loc]}${row.item.armadura.penalidade ? ` · −${row.item.armadura.penalidade} REF/DEX/MOVE` : ''}</small>` : 'Nenhuma'}</label>`).join('')}</div></div>` : '';
        };
        const shields = rows.filter(row => row.tipo === 'armadura' && row.item.armadura.escudo).map(row => `<div class="cc-mount-row"><div><b>${label(row)}</b><br><small>Escudo, ${row.item.armadura.escudo} HP</small></div><div class="cc-mount-controls">${usoSelect(row)}</div></div>`).join('');
        const clothes = rows.filter(row => row.tipo === 'roupa');
        body = `${location('corpo', 'Corpo')}${location('cabeca', 'Cabeça')}${shields}
          ${mont.penalidade ? `<p class="cc-warn">Armadura pesada: −${mont.penalidade} em REF, DEX e MOVE enquanto vestida (RED p. 97).</p>` : ''}
          ${clothes.length ? `<h4>Roupas</h4><div class="cc-options">${clothes.map(row => `<label class="cc-radio"><input type="checkbox" data-mont-vestir="${row.uid}"${row.uso === 'equipado' ? ' checked' : ''}> Vestindo: ${label(row)}</label>`).join('')}</div>` : ''}` || '<p class="note-status">Nenhuma armadura nem roupa.</p>';
      } else if (mountTab === 'cyberware') {
        const bases = rows.filter(row => row.tipo === 'cyberBase' && NEEDS_BASE.includes(row.item.cyber.tipo));
        const options = rows.filter(row => row.tipo === 'cyberOpcao');
        body = `<p class="note-status">Escolha o lado de cada base e encaixe cada opção na base específica. Dados antigos sem lado ficam como Local não definido.</p>` + bases.map(base => `<div class="cc-mount-row"><div><b>${label(base)}</b>${splitButton(base)}</div><div class="cc-mount-controls">${localSelect(base)}</div><div class="cc-mount-children">${slotsText(base)}${children(base).length ? `<ul class="cc-items">${children(base).map(row => `<li>${label(row)} <small>${sizeOf(row)} slot${sizeOf(row) > 1 ? 's' : ''}</small> ${moveSelect(row, bases, 'tirar')}${splitButton(row)}</li>`).join('')}</ul>` : ''}${addSelect(base, options, 'Instalar opção')}</div></div>`).join('');
        // A peça única no membro natural: troca de lado ou vai para uma base pelos mesmos campos.
        const natural = options.filter(row => row.natural);
        if (natural.length) body += `<h4>No braço ou na perna natural</h4><p class="note-status">A peça única fica no membro natural do lado escolhido, uma por membro.</p>${natural.map(row => `<div class="cc-mount-row"><div><b>${label(row)}</b> <small>${inNaturalLimb(row.item.cyber.tipo)}</small>${splitButton(row)}</div><div class="cc-mount-controls">${localSelect(row)}${moveSelect(row, bases, inNaturalLimb(row.item.cyber.tipo))}</div></div>`).join('')}`;
        const withoutBase = options.filter(row => NEEDS_BASE.includes(row.item.cyber.tipo) && (!row.em || row.em === '-') && !row.natural);
        if (withoutBase.length) body += `<h4>Opções sem base escolhida</h4><p class="cc-warn">Escolha a base ou compre uma do mesmo tipo. Estas opções vão sem instalar.</p>${withoutBase.map(row => `<div class="cc-mount-row"><div><b>${label(row)}</b>${splitButton(row)}</div><div class="cc-mount-controls">${localSelect(row)}${moveSelect(row, bases, 'sem base')}</div></div>`).join('')}`;
        const body2 = options.filter(row => !NEEDS_BASE.includes(row.item.cyber.tipo));
        if (body2.length) body += `<p class="note-status">No corpo (interno, externo e fashionware, sem base): ${body2.map(label).join(', ')}.</p>`;
        if (!body) body = '<p class="note-status">Nenhum cyberware com opções.</p>';
      } else if (mountTab === 'net') {
        const decks = rows.filter(row => row.tipo === 'deck');
        const items = rows.filter(row => row.tipo === 'deckItem');
        body = decks.map(deck => `<div class="cc-mount-row"><div><b>${label(deck)}</b>${deck.uso === 'equipado' ? ' <small class="cc-ok">deck ativo</small>' : ''}</div><div class="cc-mount-controls">${usoSelect(deck)}</div><div class="cc-mount-children">${slotsText(deck)}${children(deck).length ? `<ul class="cc-items">${children(deck).map(row => `<li>${label(row)} <small>${sizeOf(row)} slot${sizeOf(row) > 1 ? 's' : ''}</small> ${decks.length > 1 ? moveSelect(row, decks) : `<button type="button" class="action cc-danger" data-mont-soltar="${row.uid}">Tirar</button>`}</li>`).join('')}</ul>` : ''}${addSelect(deck, items, 'Instalar programa ou hardware')}</div></div>`).join('');
        const loose = items.filter(row => !row.em || row.em === '-');
        if (loose.length) body += `<p class="note-status">Fora do deck (vão para o inventário): ${loose.map(label).join(', ')}.</p>`;
        if (!body) body = '<p class="note-status">Nenhum cyberdeck nem programa.</p>';
      } else {
        const gear = rows.filter(row => row.tipo === 'item');
        const ammo = rows.filter(row => row.tipo === 'municao');
        body = `${gear.map(row => `<div class="cc-mount-row"><div><b>${label(row)}</b></div><div class="cc-mount-controls">${usoSelect(row)}</div></div>`).join('')}${ammo.length ? `<p class="note-status">Munição: ${ammo.map(label).join(', ')}. O que estiver carregado sai do total no Foundry.</p>` : ''}` || '<p class="note-status">Nada aqui.</p>';
      }
      return box('Montagem', `<p>Como o equipamento chega no Foundry: o que está equipado, a munição de cada arma, os acessórios, o cyberware em cada base e os programas no cyberdeck. Já vem montado; mude o que quiser.</p>
        <div class="map-filter-list cc-mount-tabs">${tabs.map(([id, name, kinds]) => `<button type="button" class="map-filter${id === mountTab ? ' active' : ''}" data-mont-tab="${id}">${name} <small>${count(kinds)}</small></button>`).join('')}</div>
        <div class="cc-mount">${body}</div>`, ' data-cc-mount');
    }

    // ---------- 6. Moradia ----------
    function drawHousing() {
      if (!doc.role) return box('Moradia', '<p>Escolha a Role no passo 1.</p>');
      const H = C.housing;
      const home = housing(doc);
      const base = housingBase(doc);
      const baseHome = H.moradias.find(item => item.id === base.moradia);
      const baseLife = H.estilos.find(item => item.id === base.estilo);
      // Cada opção mostra o preço por mês e, se for melhor que o padrão, quanto sai do dinheiro inicial no primeiro mês.
      const tag = (item, cost, baseCost, isBase) => isBase ? ' <small class="cc-ok">padrão da Role: 1º mês grátis</small>' : cost > baseCost ? ` <small class="cc-wait">+${eb(cost - baseCost)} no 1º mês</small>` : '';
      const option = (name, attr, item, checked, price, note) => `<label class="cc-radio cc-option"><input type="radio" name="${name}" ${attr}="${item.id}"${checked ? ' checked' : ''}> <b>${esc(item.nome)}</b> <small>${price}</small>${note}${item.desc ? `<small class="cc-desc">${esc(item.desc)}</small>` : ''}</label>`;
      const homes = H.moradias.filter(item => allowedFor(item, doc)).map(item => option('moradia', 'data-moradia', item, item.id === home.tipo, item.aluguel ? `${eb(item.aluguel)}/mês` : 'sem aluguel', tag(item, item.aluguel, baseHome.aluguel, item.id === base.moradia))).join('');
      const lives = H.estilos.filter(item => allowedFor(item, doc)).map(item => option('estilo-vida', 'data-estilo-vida', item, item.id === home.estiloId, item.custo ? `${eb(item.custo)}/mês` : 'sem custo', tag(item, item.custo, baseLife.custo, item.id === base.estilo))).join('');
      const traumaId = (home.traumaTeam || {}).id || 'nenhum';
      const traumas = H.traumaTeam.map(item => option('trauma', 'data-trauma', item, item.id === traumaId, item.custo ? `${eb(item.custo)}/mês` : '', item.custo ? ` <small class="cc-wait">${eb(item.custo)} no 1º mês</small>` : '')).join('');
      const modaId = (home.moda || {}).id || '';
      const modas = `<select data-moda aria-label="Estilo de moda">${H.modas.map(item => `<option value="${item.id}"${item.id === modaId ? ' selected' : ''}>${esc(item.nome)}</option>`).join('')}</select>${home.moda ? `<p class="note-status">${esc(home.moda.desc)}</p>` : ''}`;
      const cash = money(doc);
      const total = `<p class="cc-derived cc-housing-total"><span>Por mês <b>${eb(home.mensal)}</b></span><span>1º mês <b>${home.primeiroMes ? eb(home.primeiroMes) : 'grátis'}</b></span>${doc.metodo ? `<span>Dinheiro depois disso <b class="${cash.saldo < 0 ? 'cc-bad' : ''}">${eb(cash.saldo)}</b></span>` : ''}</p>`;
      return `${lockBox(`${box('Quanto custa', `${total}<p class="note-status">No dia 1º de cada mês, o aluguel, o estilo de vida e o Trauma Team saem do dinheiro. Viver de Kibble ou em hotel cápsula também custa Humanidade todo mês.</p>`)}
        ${box('Moradia', `<div class="cc-options">${homes}</div>`)}
        ${box('Estilo de vida', `<div class="cc-options">${lives}</div>`)}
        ${box('Trauma Team', `<div class="cc-options">${traumas}</div><p class="note-status">Com Agent e Biomonitor, a Trauma Team é chamada sozinha quando o HP fica abaixo do BODY ou há desmembramento (RED p. 223).</p>`)}
        ${box('Estilo de moda', `<p>O visual do personagem nas modas dos anos 2070 (Lifepath do Mission Kit, p. 21). Ajuda a escolher as roupas na loja e a descrever o personagem.</p>${modas}`)}`)}
        ${box('Notas', `<label>Aparência da casa, contatos, o que quiser<textarea data-campo="notas" rows="3" maxlength="5000">${esc(doc.notas)}</textarea></label>`)}`;
    }

    // ---------- 7. Revisão ----------
    function drawReview() {
      const issues = pending(doc);
      return `${box('Pendências', issues.length ? `<ul class="cc-warn">${issues.map(issue => `<li><button type="button" class="cc-link" data-step="${issue.step}">${steps[issue.step - 1]}</button>: ${esc(issue.text)}</li>`).join('')}</ul><p class="note-status">Nada aqui impede de salvar nem de enviar: o mestre decide quando importar.</p>` : '<p class="cc-ok">Tudo certo. Envie para o mestre no quadro abaixo.</p>')}${foundryBox(doc, papel)}${sheetFull(doc)}`;
    }

    // ---------- Eventos ----------
    root.onclick = async event => {
      const target = event.target;
      const contextId = target.closest('[data-role-context]')?.dataset.roleContext || doc.role;
      if (cyberClick(event, async slot => { await saver.now(); helpers.openPage('loja', { section: doc.id, cyber: slot }); })) return;
      const stepButton = target.closest('[data-step]');
      if (stepButton) return go(Number(stepButton.dataset.step));
      const nav = target.closest('[data-nav]');
      if (nav) return go(step + Number(nav.dataset.nav));
      if (target.closest('[data-cc-send]')) return sendToGm(doc, papel, stepEl, () => saver.now());
      if (target.closest('[data-cc-jogar]')) return putInPlay(doc, stepEl, () => saver.now());
      if (target.closest('[data-cc-sheet]')) { await saver.now(); return helpers.openPage('ficha', { section: doc.id }); }
      if (target.closest('[data-cc-shop]')) { await saver.now(); return helpers.openPage('loja', { section: doc.id }); }
      const role = target.closest('[data-role]');
      if (role) { if (doc.role !== role.dataset.role) { doc.role = role.dataset.role; doc.especializacao = ''; doc.escolhas = {}; doc.tipos = {}; doc.pericias = {}; doc.lifepath.role = {}; doc.habilidades = {}; doc.oficina = []; if (doc.roleSecundaria?.id === doc.role) doc.roleSecundaria = null; } draw(); return changed(); }
      // Montagem: abas e "Tirar" (o item fica solto no inventário).
      const mountTabButton = target.closest('[data-mont-tab]');
      if (mountTabButton) { mountTab = mountTabButton.dataset.montTab; return draw(); }
      const loosen = target.closest('[data-mont-soltar]');
      if (loosen) { setMount(loosen.dataset.montSoltar, 'em', '-'); draw(); return changed(); }
      const split = target.closest('[data-mont-separar]');
      if (split) {
        const entry = doc.itens.find(item => item.uid === split.dataset.montSeparar);
        if (!entry || entry.qtd <= 1) return;
        const qty = entry.qtd; entry.qtd = 1;
        for (let i = 1; i < qty; i++) addItem(doc, entry.id, 1);
        draw(); return changed();
      }
      // Sub-habilidades da Role: até o máximo de cada uma e o total de pontos.
      const habPlus = target.closest('[data-hab-plus]');
      const habMinus = target.closest('[data-hab-minus]');
      if (habPlus || habMinus) {
        const view = roleView(doc, contextId);
        const state = roleState(doc, contextId);
        if (!view || !state) return;
        const abilitySpecNow = abilitySpec(view);
        const name = (habPlus || habMinus).dataset[habPlus ? 'habPlus' : 'habMinus'];
        const value = Number((state.habilidades = state.habilidades || {})[name]) || 0;
        if (habPlus && abilitySpecNow && value < abilitySpecNow.max && abilityPoints(view) < abilitySpecNow.pontos) state.habilidades[name] = value + 1;
        if (habMinus && value > 0) state.habilidades[name] = value - 1;
        draw(); return changed();
      }
      const spec = target.closest('[data-spec]');
      if (spec) { doc.especializacao = spec.dataset.spec; draw(); return changed(); }
      const method = target.closest('[data-method]');
      if (method) { if (doc.metodo !== method.dataset.method) { doc.metodo = method.dataset.method; doc.sorteio = {}; doc.pericias = {}; doc.extras = []; doc.escolhas = {}; } draw(); return changed(); }
      // STATs
      if (target.closest('[data-roll-row]')) { doc.sorteio = { linha: helpers.rollDice('1d10') }; draw(); return changed(); }
      const row = target.closest('[data-row]');
      if (row && doc.metodo === 'ratoderua') { doc.sorteio = { linha: Number(row.dataset.row) }; draw(); return changed(); }
      if (target.closest('[data-roll-each]')) { statKeys.forEach(stat => { doc.sorteio[stat] = helpers.rollDice('1d10'); }); draw(); return changed(); }
      const rollStat = target.closest('[data-roll-stat]');
      if (rollStat) { doc.sorteio[rollStat.dataset.rollStat] = helpers.rollDice('1d10'); draw(); return changed(); }
      const statPlus = target.closest('[data-stat-plus]') || target.closest('[data-stat-minus]');
      if (statPlus) {
        const stat = statPlus.dataset.statPlus || statPlus.dataset.statMinus;
        const current = Number(doc.stats[stat]) || 6;
        doc.stats[stat] = Math.min(C.completePackage.statMax, Math.max(C.completePackage.statMin, current + (statPlus.dataset.statPlus ? 1 : -1)));
        draw(); return changed();
      }
      // Perícias
      if (target.closest('[data-portrait-adjust]')) {
        const url = new URL(portraitUrl(doc), location.href);
        if (doc.retrato && doc.retratoOriginal) url.searchParams.set('original', '1');
        uploadPortrait(url.href, doc.retratoOriginal ? doc.retratoRecorte : null, Boolean(doc.retrato && doc.retratoOriginal)); return;
      }
      if (target.closest('[data-portrait-remove]')) {
        removePortrait(); return;
      }
      if (target.closest('[data-skill-suggest]')) {
        wikiPopup.confirm({ title: 'Distribuir o sugerido', html: `<p>Os níveis das perícias viram os sugeridos para <b>${esc(roleName(doc.role))}</b>.</p><p class="note-status">Os níveis que você pôs serão substituídos.</p>`, ok: 'Trocar pelos sugeridos' })
          .then(sure => { if (sure) { applySuggested(doc); draw(); changed(); } });
        return;
      }
      const skillButton = target.closest('[data-skill-plus]') || target.closest('[data-skill-minus]');
      if (skillButton) {
        const name = skillButton.dataset.skillPlus || skillButton.dataset.skillMinus;
        const info = skillInfo.get(name) || {};
        const min = doc.metodo === 'edgerunner' || info.basica ? 2 : 0;
        const current = Number(doc.pericias[name]) || (doc.metodo === 'edgerunner' || info.basica ? 2 : 0);
        doc.pericias[name] = Math.min(6, Math.max(min, current + (skillButton.dataset.skillPlus ? 1 : -1)));
        draw(); return changed();
      }
      const extraAdd = target.closest('[data-extra-add]');
      if (extraAdd) { doc.extras.push({ base: extraAdd.dataset.extraAdd, tipo: '', nivel: 1 }); draw(); return changed(); }
      const extraButton = target.closest('[data-extra-plus]') || target.closest('[data-extra-minus]');
      if (extraButton) {
        const extra = doc.extras[Number(extraButton.dataset.extraPlus ?? extraButton.dataset.extraMinus)];
        extra.nivel = Math.min(6, Math.max(1, extra.nivel + (extraButton.dataset.extraPlus !== undefined ? 1 : -1)));
        draw(); return changed();
      }
      const extraRemove = target.closest('[data-extra-remove]');
      if (extraRemove) { doc.extras.splice(Number(extraRemove.dataset.extraRemove), 1); draw(); return changed(); }
      // Lifepath
      const lpRoll = target.closest('[data-lp-roll]');
      if (lpRoll) { doc.lifepath[lpRoll.dataset.lpRoll] = rollLp(); draw(); return changed(); }
      if (target.closest('[data-lp-all]')) {
        lifepathFields.forEach(([key]) => { doc.lifepath[key] = rollLp(); });
        const count = () => Math.max(0, helpers.rollDice('1d10') - 7);
        doc.lifepath.amigos = Array.from({ length: count() }, rollLp);
        doc.lifepath.inimigos = Array.from({ length: count() }, newEnemy);
        doc.lifepath.amores = Array.from({ length: count() }, rollLp);
        for (const view of roleViews(doc)) {
          rollRoleLp(view, sides => helpers.rollDice(`1d${sides}`));
          setRoleAnswers(doc, view.role, view.lifepath.role);
        }
        draw(); return changed();
      }
      if (target.closest('[data-rlp-all]')) {
        const view = roleView(doc, contextId);
        if (!view) return;
        rollRoleLp(view, sides => helpers.rollDice(`1d${sides}`));
        setRoleAnswers(doc, contextId, view.lifepath.role);
        draw(); return changed();
      }
      const rlpRoll = target.closest('[data-rlp-roll]');
      if (rlpRoll) {
        const view = roleView(doc, contextId);
        const table = view && roleLpTables(view).find(item => item.id === rlpRoll.dataset.rlpRoll);
        if (table) setRoleAnswers(doc, contextId, { ...roleAnswers(doc, contextId), [table.id]: helpers.rollDice(`1d${table.dado}`) });
        draw(); return changed();
      }
      const rlpPick = target.closest('[data-rlp-pick]');
      if (rlpPick) { const [id, value] = rlpPick.dataset.rlpPick.split(':'); setRoleAnswers(doc, contextId, { ...roleAnswers(doc, contextId), [id]: Number(value) }); draw(); return changed(); }
      const lpCount = target.closest('[data-lp-count]');
      if (lpCount) {
        const kind = lpCount.dataset.lpCount;
        const count = Math.max(0, helpers.rollDice('1d10') - 7);
        doc.lifepath[kind] = Array.from({ length: count }, kind === 'inimigos' ? newEnemy : rollLp);
        draw(); return changed();
      }
      const lpAdd = target.closest('[data-lp-add]');
      if (lpAdd) { const kind = lpAdd.dataset.lpAdd; doc.lifepath[kind].push(kind === 'inimigos' ? newEnemy() : rollLp()); draw(); return changed(); }
      const lpRemove = target.closest('[data-lp-remove]');
      if (lpRemove) { const [kind, index] = lpRemove.dataset.lpRemove.split(':'); doc.lifepath[kind].splice(Number(index), 1); draw(); return changed(); }
      if (target.closest('[data-page]')) return; // links para outras páginas: o motor da wiki cuida
    };
    root.onchange = event => {
      const target = event.target;
      const contextId = target.closest('[data-role-context]')?.dataset.roleContext || doc.role;
      if (target.matches('[data-role-secondary]')) {
        doc.roleSecundaria = target.value && target.value !== doc.role ? { id: target.value, rank: 1, habilidades: {}, oficina: [], lifepath: {}, especializacao: '' } : null;
      }
      else if (target.matches('[data-role-rank]')) {
        const rank = Math.min(10, Math.max(1, Number(target.value) || 1));
        if (target.dataset.roleRank === 'principal') doc.rankRole = rank;
        else if (doc.roleSecundaria) doc.roleSecundaria.rank = rank;
      }
      else if (target.matches('[data-tipo]')) { doc.tipos[target.dataset.tipo] = target.value; }
      else if (target.matches('[data-lingua]')) { doc.lingua = target.value; }
      else if (target.matches('[data-casa]')) { doc.casa = target.value; }
      else if (target.matches('[data-extra-tipo]')) { doc.extras[Number(target.dataset.extraTipo)].tipo = target.value; }
      else if (target.matches('[data-lp]')) { doc.lifepath[target.dataset.lp] = Number(target.value) || ''; }
      else if (target.matches('[data-rlp]')) { setRoleAnswers(doc, contextId, { ...roleAnswers(doc, contextId), [target.dataset.rlp]: Number(target.value) || '' }); }
      else if (target.matches('[data-lp-item]')) { const [kind, index] = target.dataset.lpItem.split(':'); doc.lifepath[kind][Number(index)] = Number(target.value) || 1; }
      else if (target.matches('[data-lp-enemy]')) { const [index, part] = target.dataset.lpEnemy.split(':'); doc.lifepath.inimigos[Number(index)][part] = Number(target.value) || 1; }
      else if (target.matches('[data-escolha]')) { doc.escolhas[target.dataset.escolha] = Number(target.value); }
      else if (target.matches('[data-kitnet]')) { doc.kitNet = target.dataset.kitnet; }
      else if (target.matches('[data-mont-uso]')) { setMount(target.dataset.montUso, 'uso', target.value); }
      else if (target.matches('[data-mont-municao]')) { setMount(target.dataset.montMunicao, 'municao', target.value); }
      else if (target.matches('[data-mont-local]')) {
        const uid = target.dataset.montLocal;
        setMount(uid, 'local', target.value);
        for (const row of assembly(doc).rows.filter(item => item.em === uid && item.item.cyber)) setMount(row.uid, 'local', target.value);
      }
      else if (target.matches('[data-mont-em]')) {
        setMount(target.dataset.montEm, 'em', target.value);
        const parent = assembly(doc).byUid.get(target.value);
        if (parent?.item.cyber) setMount(target.dataset.montEm, 'local', parent.local || '');
      }
      else if (target.matches('[data-mont-em-para]')) {
        if (!target.value) return;
        setMount(target.value, 'em', target.dataset.montEmPara);
        const parent = assembly(doc).byUid.get(target.dataset.montEmPara);
        if (parent?.item.cyber) setMount(target.value, 'local', parent.local || '');
      }
      else if (target.matches('[data-mont-armadura]')) {
        const location = target.dataset.montArmadura;
        for (const row of assembly(doc).rows.filter(item => item.tipo === 'armadura' && !item.item.armadura.escudo && armorLocations(item.item).includes(location))) setMount(row.uid, 'uso', row.uid === target.value ? 'equipado' : 'carregando');
      }
      else if (target.matches('[data-mont-vestir]')) { setMount(target.dataset.montVestir, 'uso', target.checked ? 'equipado' : 'carregando'); }
      else if (target.matches('[data-oficina]')) {
        const state = roleState(doc, contextId);
        if (!state) return;
        const list = Array.from({ length: rankOf(doc, contextId) }, (_, index) => (state.oficina || [])[index] || '');
        list[Number(target.dataset.oficina)] = target.value; state.oficina = list;
      }

      else if (target.matches('[data-portrait-file]')) { const file = target.files && target.files[0]; target.value = ''; uploadPortrait(file); return; }
      else if (target.matches('[data-quickhack]')) {
        const id = target.dataset.quickhack;
        const list = (doc.quickhacks || []).filter(item => item !== id);
        doc.quickhacks = target.checked ? [...list, id] : list;
      }
      else if (target.matches('[data-moradia]')) { doc.moradia = target.dataset.moradia; }
      else if (target.matches('[data-estilo-vida]')) { doc.estiloVida = target.dataset.estiloVida; }
      else if (target.matches('[data-trauma]')) { doc.traumaTeam = target.dataset.trauma; }
      else if (target.matches('[data-moda]')) { doc.estiloModa = target.value; }
      else return;
      draw();
      changed();
    };
    // Texto: atualiza sem redesenhar (não perde o cursor).
    root.oninput = event => {
      const target = event.target;
      if (target.matches('[data-campo]')) { doc[target.dataset.campo] = target.value; changed(); }
      if (target.matches('[data-lp-text]')) { doc.lifepath[target.dataset.lpText] = target.value; changed(); }
    };
    draw();
  }

  // ================= Página: Loja =================
  const ruleCount = () => `${shopRules.liberados.length} liberados e ${shopRules.bloqueados.length} escondidos um a um (botões Liberar e Esconder no catálogo).`;

  async function setupShopPage(content, helpers) {
    esc = helpers.escapeHtml;
    const token = ++renderToken;
    shopState.busca = '';
    shopState.painel = '';
    shopState.mostrar = PAGE;
    // O + de um slot da aba Cyberware: abre no cyberware, só com o que serve ali.
    shopState.cyber = (helpers.target && helpers.target.section && helpers.target.cyber) || null;
    if (shopState.cyber) { shopState.cat = 'cyberware'; shopState.sub = ''; }
    // O "Abrir na loja" da bancada do Arsenal (o C70): abre na categoria (os acessórios ou as modificações).
    const pedida = helpers.target && helpers.target.section && helpers.target.cat;
    if (pedida && shop.categorias.some(categoria => categoria.id === pedida)) { shopState.cat = pedida; shopState.sub = ''; shopState.cyber = null; }
    // O "Pedir na loja" de um cartão do catálogo (wiki-app.js): abre buscando o item, e o primeiro desenho o mostra.
    const pedido = helpers.target && helpers.target.item && catalog.get(helpers.target.item);
    shopState.alvo = pedido ? pedido.id : null;
    if (pedido) { shopState.busca = pedido.nome; shopState.cyber = null; }
    const root = content.querySelector('#cc-root');
    const [me, list] = await Promise.all([identity(), api(`api/personagens${campaignQuery()}`), loadShopRules()]);
    if (token !== renderToken) return;
    if (!me.status) { root.innerHTML = offline; return; }
    const gm = me.data.papel === 'mestre';
    const mine = (list.data.personagens || []).filter(item => !item.publico);
    const inUse = window.playerAccount && window.playerAccount.selected();
    const wanted = helpers.target && helpers.target.section;
    // O mestre começa na visão dele (pedidos, regras e catálogo) e escolhe um personagem para ver a loja daquele.
    const chosen = wanted || (gm ? '' : mine.some(item => item.id === inUse) ? inUse : (mine[0] || {}).id);
    // O título e a linha de baixo mudam com o modo (loja inicial, loja da campanha, visão do mestre).
    const head = content.querySelector('.page-head');
    const setHead = (title, line) => {
      if (!head) return;
      head.querySelector('h2').innerHTML = title;
      head.querySelector('.eyebrow').textContent = line;
    };
    const picker = mine.length || gm ? `<label class="shop-picker"><span>${gm ? 'Ver a loja de' : 'Personagem'}</span><select data-shop-pc>${gm ? `<option value=""${chosen ? '' : ' selected'}>Visão do mestre</option>` : ''}${mine.map(item => `<option value="${item.id}"${item.id === chosen ? ' selected' : ''}>${esc(item.nome || 'Sem nome')}</option>`).join('')}</select></label><span class="cc-save" id="cc-save" role="status"></span>` : '';
    root.innerHTML = `${picker ? `<div class="cc-shop-top">${picker}</div>` : ''}<div id="cc-shop"></div>`;
    const select = root.querySelector('[data-shop-pc]');
    if (select) select.onchange = event => helpers.openPage('loja', event.target.value ? { section: event.target.value } : undefined, 'replace');
    const shopEl = root.querySelector('#cc-shop');
    if (gm && !chosen) {
      setHead('Loja <span class="h2-sub">// mestre</span>', 'Pedidos, regras e catálogo da campanha');
      return setupGmShop(shopEl, mine, helpers, token);
    }
    if (!mine.length) { shopEl.innerHTML = `<div class="callout">${me.data.papel === 'visitante' ? 'Entre com o seu código em Personagens para comprar.' : 'Crie um personagem primeiro, em Personagens.'}</div>`; return; }
    const answer = await api(`api/personagens/${chosen}`);
    if (token !== renderToken) return;
    const loaded = answer.data.personagem;
    if (!loaded || loaded.publico) { shopEl.innerHTML = '<div class="callout">Não consegui abrir este personagem.</div>'; return; }
    const doc = { ...blank(), ...loaded };
    if (C.roleAliases[doc.role]) doc.role = C.roleAliases[doc.role];
    // Em jogo (no Foundry ou na mesa da wiki): a loja da campanha (pedidos que o mestre aprova). Vem antes do método de
    // criação: o dinheiro aqui é o da mesa, e o personagem importado sem método (feito no Foundry) também faz pedidos.
    if ((doc.foundry && doc.foundry.importado) || doc.jogo || daWiki(doc)) {
      setHead('Loja', `Loja da campanha // pedidos para o mestre${doc.nome ? ` // ${doc.nome}` : ''}`);
      renderCampaignShop(shopEl, doc, { gm });
      return;
    }
    if (!doc.metodo) {
      if (gm) { setHead('Loja', 'Catálogo // sem método de criação'); renderShop(shopEl, null, { gm }); return; }
      shopEl.innerHTML = '<div class="callout">Escolha o método de criação no criador antes de comprar: ele define quanto dinheiro você tem.</div>';
      return;
    }
    setHead('Loja', `Loja inicial // criação do personagem${doc.nome ? ` // ${doc.nome}` : ''}`);
    const saver = createSaver(doc, root.querySelector('#cc-save'), helpers.storage);
    renderShop(shopEl, doc, { onChange: () => saver.changed(), readOnly: Boolean(doc.foundry) || daWiki(doc), gm });
  }

  // A visão do mestre: os pedidos da campanha, as regras da loja inicial (fora do redesenho do catálogo, para o que ele
  // digita não se perder) e o catálogo com os botões Esconder e Liberar.
  // O teto da campanha e a vitrine do Night Market (o C72), na caixa de regras do mestre: valem na loja da campanha.
  const nightMarketState = rules => {
    const aberta = SV.vitrineAberta(rules, shopNow());
    if (!aberta.length) return 'Fechado: as modificações Caras (500eb) ficam fora da loja da campanha.';
    const soCaras = aberta.every(id => SV.ehModCara(catalog.get(id)));
    const what = soCaras ? (aberta.length === 1 ? 'modificação Cara à venda' : 'modificações Caras à venda') : (aberta.length === 1 ? 'item à venda' : 'itens à venda');
    const where = nightMarketWhere(rules.nightMarket);
    return `Aberto até ${diaBr(rules.nightMarket.ate)}${where ? ` (${where})` : ''}: ${aberta.length} ${what}.`;
  };
  // Onde e com quem: "o estacionamento do H4, com Wakako" (o que o mestre disse; vazio quando não disse nada).
  const nightMarketWhere = vitrine => [vitrine.lugar, vitrine.fixer && `com ${vitrine.fixer}`].filter(Boolean).join(', ');
  // O Night Market do RED de verdade (a fase 6 da reestruturação de UX): o mestre monta a vitrine por categoria, com
  // qualquer item acima de Premium (até 100eb qualquer um compra), o lugar, o fixer e a data. As categorias do gerador da
  // página Economia (RED p. 337) viram as do catálogo.
  const NM_DO_GERADOR = { 'Comida e drogas': ['drogas'], 'Eletrônica pessoal': ['equipamento', 'netrunning'], 'Armas e blindagens': ['armas', 'armaduras', 'acessorios', 'municao'], Cyberware: ['cyberware'], 'Roupas e fashionware': ['moda'], 'Equipamento de sobrevivência': ['equipamento'] };
  const nmState = { cat: 'modificacoes', chosen: new Set() };
  const nmChoices = () => shop.itens.filter(item => item.cat === nmState.cat && SV.noNightMarket(item));
  function nmChipsHtml() {
    const here = nmChoices();
    const others = [...nmState.chosen].filter(id => !here.some(item => item.id === id)).map(id => catalog.get(id)).filter(Boolean);
    return `<div class="map-filter-list shop-toggles" data-nm-itens>${here.length ? here.map(item => `<button type="button" class="map-filter shop-chip" data-nm-item="${esc(item.id)}" aria-pressed="${nmState.chosen.has(item.id)}">${esc(item.nome)}</button>`).join('') : '<p class="note-status">Nesta categoria, tudo custa até 100eb: qualquer um compra, sem o Night Market.</p>'}</div>
      ${others.length ? `<span class="shop-label">Também na vitrine</span><div class="map-filter-list shop-toggles" data-nm-outros>${others.map(item => `<button type="button" class="map-filter shop-chip" data-nm-tirar="${esc(item.id)}" aria-label="Tirar ${esc(item.nome)} da vitrine">${esc(item.nome)} ×</button>`).join('')}</div>` : ''}
      <p class="note-status" data-nm-conta>${nmState.chosen.size} de ${SV.MAXIMO_NA_VITRINE} na vitrine.</p>`;
  }
  function nightMarketFields() {
    const teto = SV.tetoDaCampanha(shopRules);
    const vitrine = shopRules.nightMarket || { itens: [], ate: '' };
    nmState.chosen = new Set(vitrine.itens);
    return `<span class="shop-label">Na loja da campanha (só avisa)</span>
          <label class="shop-field">Teto da arma na rolagem<select data-rule-teto-arma>${[0, 1, 2, 3].map(n => `<option value="${n}"${teto.arma === n ? ' selected' : ''}>+${n}</option>`).join('')}</select></label>
          <label class="shop-field">Lendárias por arma<input type="number" min="0" max="3" step="1" data-rule-lendarias value="${teto.lendarias}"></label>
          <label class="cc-presente"><input type="checkbox" data-rule-auto${shopRules.autoAprovar ? ' checked' : ''}> Aprovar sozinho os pedidos até Premium (até 100eb a linha, sem cyberware). Você só vê o resto.</label>
          <label class="cc-presente"><input type="checkbox" data-rule-segurar${shopRules.segurarNaSessao ? ' checked' : ''}> Segurar os pedidos dos jogadores durante a sessão (no horário da Agenda): ficam esperando você, sem aprovar sozinho.</label>
          <span class="shop-label">Balcões de Night City: quem atende e o que diz</span>
          <div class="shop-balcoes-regras">${SV.BALCOES.map(balcao => `<fieldset class="shop-balcao-regra"><legend>${esc(balcao.titulo)}</legend><label class="shop-field">Quem atende<input type="text" maxlength="40" data-balcao-quem="${balcao.id}" value="${esc((shopRules.balcoes || {})[balcao.id]?.quem || '')}" placeholder="Ninguém em especial"></label><label class="shop-field">Frase<input type="text" maxlength="120" data-balcao-frase="${balcao.id}" value="${esc((shopRules.balcoes || {})[balcao.id]?.frase || '')}" placeholder="${esc(balcao.frase)}"></label></fieldset>`).join('')}</div>
          <label class="cc-presente"><input type="checkbox" data-rule-netwire${shopRules.avisarNetwire === false ? '' : ' checked'}> Avisar pelo NetWire quando um pedido é aprovado (o balcão do primeiro item diz onde está o pacote).</label>
          <span class="shop-label">Night Market: o que ele vende, onde e com quem</span>
          <p class="note-status" data-nm-gerador hidden></p>
          <div class="shop-nm-texto"><label class="shop-field">Lugar<input type="text" maxlength="80" data-nm-lugar value="${esc(vitrine.lugar || '')}" placeholder="Ex.: o estacionamento do Megabuilding H4"></label><label class="shop-field">Fixer<input type="text" maxlength="80" data-nm-fixer value="${esc(vitrine.fixer || '')}" placeholder="Ex.: Wakako Okada"></label></div>
          <label class="shop-field">Categoria<select data-nm-cat>${shop.categorias.map(categoria => `<option value="${esc(categoria.id)}"${categoria.id === nmState.cat ? ' selected' : ''}>${esc(categoria.nome)}</option>`).join('')}</select></label>
          <div data-nm-escolha>${nmChipsHtml()}</div>
          <div class="cc-toolbar"><label class="shop-field">Aberto até<input type="date" data-nm-ate value="${esc(vitrine.ate || '')}"></label><button type="button" class="action cc-ghost" data-nm-sortear>Sortear 2</button><button type="button" class="action cc-ghost" data-nm-fechar>Fechar</button></div>
          <p class="note-status" data-nm-estado>${esc(nightMarketState(shopRules))}</p>`;
  }

  async function setupGmShop(target, list, helpers, token) {
    // Em abas (a fase 3 da reestruturação de UX): Pedidos (n) · Catálogo · Regras e Night Market. Abre nos Pedidos quando
    // há algum esperando; senão, no Catálogo. Na tela larga (1800 px ou mais) os pedidos ficam sempre à vista, à direita.
    target.innerHTML = `<div class="shop-gm" data-tab="catalogo">
      <div class="shop-tabs" role="tablist" aria-label="Loja do mestre">
        <button type="button" role="tab" data-gm-tab="pedidos" aria-selected="false">Pedidos<b class="shop-tab-count" data-gm-count></b></button>
        <button type="button" role="tab" data-gm-tab="catalogo" aria-selected="true">Catálogo</button>
        <button type="button" role="tab" data-gm-tab="regras" aria-selected="false">Regras${SV ? ' e Night Market' : ''}</button>
      </div>
      <div class="shop-g2">
        <section class="shop-panel" data-gm-orders><h4 class="shop-panel-title">Pedidos da campanha</h4><p class="note-status">Carregando os pedidos…</p></section>
        <section class="shop-panel cc-rules-panel" data-cc-rules><h4 class="shop-panel-title">Regras da loja inicial<span>${esc((activeCampaign() || {}).name || 'campanha atual')}</span></h4>
          <p class="note-status">O que fica de fora quando os jogadores montam o personagem. A loja da campanha (depois do Foundry) mostra tudo: lá, cada pedido passa por você.</p>
          <label class="shop-field">Teto de preço por item (eb)<input type="number" min="0" step="50" data-rule-teto value="${shopRules.teto}"></label>
          <span class="shop-label">Escondido na criação</span>
          <div class="map-filter-list shop-toggles">${Object.entries(SHOP_TAG_NAMES).map(([tag, name]) => `<button type="button" class="map-filter shop-chip" data-rule-tag="${tag}" aria-pressed="${shopRules.esconder.includes(tag)}">${esc(name)}</button>`).join('')}</div>
          <div class="cc-toolbar"><button class="action" type="button" data-rule-save>Salvar regras</button><span class="cc-save" id="cc-rules-msg" role="status"></span></div>
          <p class="note-status" data-rule-count>${ruleCount()}</p>
          ${SV ? nightMarketFields() : ''}
        </section>
      </div>
      <section class="shop-panel shop-catalog-panel"><h4 class="shop-panel-title">Catálogo com controles do mestre<span>${shop.itens.length} itens</span></h4><div data-gm-catalog></div></section>
    </div>`;
    const rulesBox = target.querySelector('[data-cc-rules]');
    const ordersBox = target.querySelector('[data-gm-orders]');
    const onRules = () => { rulesBox.querySelector('[data-rule-count]').textContent = ruleCount(); };
    let open = [];
    const catalogView = renderGmCatalog(target.querySelector('[data-gm-catalog]'), { onRules, list, onGift: async () => { open = await refresh(); } });
    rulesBox.onclick = async event => {
      const tag = event.target.closest('[data-rule-tag]');
      if (tag) { tag.setAttribute('aria-pressed', String(tag.getAttribute('aria-pressed') !== 'true')); return; }
      // O Night Market (o C72): escolher, sortear dois (com uma semana, sem data) ou fechar; vale ao salvar.
      const nmItem = event.target.closest('[data-nm-item]') || event.target.closest('[data-nm-tirar]');
      if (nmItem) {
        const id = nmItem.dataset.nmItem || nmItem.dataset.nmTirar;
        if (nmState.chosen.has(id)) nmState.chosen.delete(id);
        else if (nmState.chosen.size < SV.MAXIMO_NA_VITRINE) nmState.chosen.add(id);
        rulesBox.querySelector('[data-nm-escolha]').innerHTML = nmChipsHtml();
        return;
      }
      const fechar = event.target.closest('[data-nm-fechar]');
      if (event.target.closest('[data-nm-sortear]') || fechar) {
        // Sortear: dois da categoria aberta (os outros escolhidos ficam); Fechar: a vitrine inteira vazia, sem data.
        const ids = nmChoices().map(item => item.id);
        const sorteadas = fechar ? [] : SV.sortear(ids, 2);
        if (fechar) nmState.chosen.clear();
        // As sorteadas na ordem da tela (a vitrine grava nessa ordem).
        else { for (const id of ids) nmState.chosen.delete(id); for (const id of ids.filter(id => sorteadas.includes(id))) nmState.chosen.add(id); }
        rulesBox.querySelector('[data-nm-escolha]').innerHTML = nmChipsHtml();
        const ate = rulesBox.querySelector('[data-nm-ate]');
        if (fechar) ate.value = '';
        else if (sorteadas.length && !ate.value) ate.value = SV.hoje(new Date(shopNow().getTime() + 7 * 86400000));
        return;
      }
      if (!event.target.closest('[data-rule-save]')) return;
      const rules = { ...shopRules, teto: Number(rulesBox.querySelector('[data-rule-teto]').value) || 0, esconder: [...rulesBox.querySelectorAll('[data-rule-tag][aria-pressed="true"]')].map(button => button.dataset.ruleTag) };
      if (SV && rulesBox.querySelector('[data-rule-teto-arma]')) {
        Object.assign(rules, {
          tetoDaArma: Number(rulesBox.querySelector('[data-rule-teto-arma]').value), lendariasPorArma: Number(rulesBox.querySelector('[data-rule-lendarias]').value),
          autoAprovar: Boolean(rulesBox.querySelector('[data-rule-auto]')?.checked),
          segurarNaSessao: Boolean(rulesBox.querySelector('[data-rule-segurar]')?.checked),
          avisarNetwire: Boolean(rulesBox.querySelector('[data-rule-netwire]')?.checked),
          balcoes: Object.fromEntries(SV.BALCOES.map(balcao => [balcao.id, { quem: rulesBox.querySelector(`[data-balcao-quem="${balcao.id}"]`).value, frase: rulesBox.querySelector(`[data-balcao-frase="${balcao.id}"]`).value }])),
          nightMarket: { itens: [...nmState.chosen], ate: rulesBox.querySelector('[data-nm-ate]').value, lugar: rulesBox.querySelector('[data-nm-lugar]').value, fixer: rulesBox.querySelector('[data-nm-fixer]').value }
        });
      }
      const answer = await saveShopRules(rules);
      const status = rulesBox.querySelector('#cc-rules-msg');
      if (answer.status !== 200) { status.textContent = answer.data.erro || 'Não consegui salvar.'; status.className = 'cc-save bad'; return; }
      shopRules = answer.data.regras;
      status.textContent = 'Regras salvas.';
      status.className = 'cc-save ok';
      const estado = rulesBox.querySelector('[data-nm-estado]');
      if (estado) estado.textContent = nightMarketState(shopRules);
      onRules();
      catalogView.redraw();
    };
    rulesBox.addEventListener('change', event => {
      if (!event.target.matches('[data-nm-cat]')) return;
      nmState.cat = event.target.value;
      rulesBox.querySelector('[data-nm-escolha]').innerHTML = nmChipsHtml();
    });
    // Aprovar, recusar ou abrir a loja do personagem; depois, os pedidos de novo.
    const refresh = async () => {
      const fresh = await api(`api/personagens${campaignQuery()}`);
      if (token !== renderToken) return [];
      return renderGmOrders(ordersBox, (fresh.data.personagens || []).filter(item => !item.publico));
    };
    const gm = target.querySelector('.shop-gm');
    const showTab = id => {
      gm.dataset.tab = id;
      for (const tab of gm.querySelectorAll('[data-gm-tab]')) tab.setAttribute('aria-selected', String(tab.dataset.gmTab === id));
    };
    gm.querySelector('.shop-tabs').onclick = event => { const tab = event.target.closest('[data-gm-tab]'); if (tab) showTab(tab.dataset.gmTab); };
    open = await renderGmOrders(ordersBox, list);
    if (open.some(entry => entry.pedido.status === 'pendente')) showTab('pedidos');
    // Veio do gerador da Economia ("Montar na Loja"): as Regras, na primeira categoria rolada, com as duas anotadas.
    const rolled = helpers.target && Array.isArray(helpers.target.nightMarket) ? helpers.target.nightMarket.filter(name => NM_DO_GERADOR[name]) : [];
    if (SV && rolled.length) {
      showTab('regras');
      // A primeira categoria rolada que tem o que vender ali (Comida e drogas custa até 100eb: qualquer um compra).
      const cats = rolled.flatMap(name => NM_DO_GERADOR[name]);
      nmState.cat = cats.find(id => shop.itens.some(item => item.cat === id && SV.noNightMarket(item))) || cats[0];
      rulesBox.querySelector('[data-nm-cat]').value = nmState.cat;
      rulesBox.querySelector('[data-nm-escolha]').innerHTML = nmChipsHtml();
      const note = rulesBox.querySelector('[data-nm-gerador]');
      note.hidden = false;
      note.textContent = `Do gerador: ${rolled.join(' e ')}. Escolha os itens em ${rolled.map(name => NM_DO_GERADOR[name].map(id => (shop.categorias.find(categoria => categoria.id === id) || {}).nome || id).join(', ')).join(' e em ')}, ponha o lugar, o fixer e a data e salve.`;
      rulesBox.querySelector('[data-nm-lugar]').focus();
    }
    ordersBox.onclick = async event => {
      const every = event.target.closest('[data-gm-aprovar-todos]');
      if (every) {
        const id = every.dataset.gmAprovarTodos;
        if (every.dataset.gmFalta && !(await wikiPopup.confirm({ title: 'Aprovar todos', html: `<p>Com todos aprovados, o dinheiro fica em <b class="cc-bad">${esc(every.dataset.gmFalta)}</b>.</p><p class="note-status">Aprove um por um para escolher quais entram.</p>`, ok: 'Aprovar mesmo assim', danger: true }))) return;
        for (const entry of open.filter(item => item.item.id === id && item.pedido.status === 'pendente')) {
          const answer = await api(`api/personagens/${id}/pedidos/${entry.pedido.id}/aprovar`, { method: 'POST', body: {} });
          if (answer.status !== 200) { const msg = ordersBox.querySelector('[data-gm-msg]'); if (msg) { msg.textContent = answer.data.erro || 'Não consegui aprovar todos.'; msg.classList.add('cc-bad'); } break; }
        }
        open = await refresh();
        return;
      }
      const adjust = event.target.closest('[data-gm-ajustar]');
      if (adjust) {
        const [cid, pid] = adjust.dataset.gmAjustar.split(':');
        const entry = open.find(item => item.item.id === cid && item.pedido.id === pid);
        if (!entry) return;
        const body = await askAdjust(entry.item.nome, entry.pedido);
        if (!body) return;
        const answer = await api(`api/personagens/${cid}/pedidos/${pid}/ajustar`, { method: 'POST', body });
        if (answer.status !== 200) { const msg = ordersBox.querySelector('[data-gm-msg]'); if (msg) { msg.textContent = answer.data.erro || 'Não consegui.'; msg.classList.add('cc-bad'); } return; }
        open = await refresh();
        return;
      }
      const pick = event.target.closest('[data-gm-aprovar], [data-gm-recusar], [data-gm-abrir]');
      if (!pick) return;
      if (pick.dataset.gmAbrir) return helpers.openPage('loja', { section: pick.dataset.gmAbrir });
      const [cid, pid] = (pick.dataset.gmAprovar || pick.dataset.gmRecusar).split(':');
      const entry = open.find(item => item.item.id === cid && item.pedido.id === pid);
      let body = {};
      if (pick.dataset.gmRecusar) {
        const motivo = await askRefusal(entry && entry.item.nome, (entry && entry.pedido) || { itens: [] });
        if (motivo === null) return;
        body = { motivo };
      }
      const answer = await api(`api/personagens/${cid}/pedidos/${pid}/${pick.dataset.gmAprovar ? 'aprovar' : 'recusar'}`, { method: 'POST', body });
      if (answer.status !== 200) { const msg = ordersBox.querySelector('[data-gm-msg]'); if (msg) { msg.textContent = answer.data.erro || 'Não consegui.'; msg.classList.add('cc-bad'); } return; }
      open = await refresh();
    };
  }

  document.addEventListener('wiki:rolagem', async event => {
    const button = event.target;
    if (!SV || !button.matches || !button.matches('[data-night-market]')) return;
    const output = event.detail && event.detail.output;
    const names = output ? [...output.querySelectorAll('p > b')].map(b => b.textContent.trim()).filter(name => NM_DO_GERADOR[name]) : [];
    if (!names.length) return;
    const rolled = output.innerHTML;
    const me = await identity();
    // Rolou de novo enquanto a resposta vinha: o botão é da rolagem nova, não desta.
    if (!me.status || me.data.papel !== 'mestre' || output.innerHTML !== rolled) return;
    const html = window.wikiApp ? window.wikiApp.escapeHtml : String;
    output.insertAdjacentHTML('beforeend', `<p class="cc-toolbar"><button type="button" class="action" data-nm-montar="${html(names.join('|'))}">Montar este Night Market na Loja</button></p>`);
  });
  document.addEventListener('click', event => {
    const montar = event.target.closest('[data-nm-montar]');
    if (montar && window.wikiApp) window.wikiApp.openPage('loja', { nightMarket: montar.dataset.nmMontar.split('|') });
  });

  // O personagem em uso mudou (no menu da conta): a lista de Personagens marca o novo.
  document.addEventListener('wiki:personagem', event => {
    const id = event.detail && event.detail.id;
    document.querySelectorAll('[data-cc-card]').forEach(card => card.classList.toggle('cc-selected', card.dataset.ccCard === id));
  });

  // ---------------- Páginas ----------------
  const holder = '<div id="cc-root">Carregando…</div>';
  window.characterCreator = {
    pages: {
      personagens: { eyebrow: 'Campanha / jogadores', title: 'Personagens', lede: 'Os personagens dos jogadores, salvos na wiki. Crie, edite e consulte; o mestre leva para o Foundry quando estiver pronto.', html: holder, setup: setupList },
      ficha: { eyebrow: 'Personagens / ficha', title: 'Ficha', lede: 'A ficha para consulta durante o jogo.', html: holder, setup: setupSheet, manterAlvo: true },
      criador: { eyebrow: 'Personagens / criador', title: 'Criador de personagem', lede: 'Passo a passo do Cyberpunk RED nos anos 2070 (Mission Kit). Tudo é salvo sozinho; os avisos mostram o que falta, mas não impedem de continuar.', html: holder, setup: setupCreator, manterAlvo: true },
      loja: { eyebrow: 'Personagens / loja', title: 'Loja', lede: 'Antes de entrar em jogo, monta o equipamento da criação. Depois, vira pedidos que o mestre aprova e a mesa (a da wiki ou o Foundry) entrega na ficha.', html: holder, setup: setupShopPage, manterAlvo: true }
    },
    // Para os testes e o importador: as mesmas contas que a tela usa.
    regras: { computeStats, skillPointsUsed, finalSkills, inventory, money, humanity, missingFoundations, pending, result, blank, applySuggested, rollRoleLp, roleLpText, housing, motorpool, abilitySpec, roleAbilityRanks, sheetHtml, rolesLabel, quickhacksAt, foundryBox, assembly, cyberParts, cyberClick, cyberPlacement, cyberPurchaseProblem, addItem, renderShop, renderCampaignShop }
  };
})();

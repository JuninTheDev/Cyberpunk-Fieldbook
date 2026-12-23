// A NET na mesa da wiki (M13), no servidor: as arquiteturas da campanha (o mestre cria, edita, gera pelas tabelas do
// CORE e importa do Foundry) e o netrunner de cada token (o rank de Interface, o cyberdeck, os programas e o hardware).
// As regras puras ficam em mesa-net.js (o navegador usa a mesma conta para o editor e para o mapa).
//
// As arquiteturas ficam no mesa.json da campanha (state.arquiteturas) e só o mestre recebe: os DVs, o Black ICE e o que
// cada arquivo e nó de controle guarda são segredo até o netrunner chegar lá.
//
// O netrun (a fase 2): o ponto de acesso é um marcador no mapa (scene.pontosNet) que aponta para uma arquitetura. O
// netrunner conecta pelo token (perto, sem parede no meio, com o deck e a Interface que o ponto pede) e anda pela
// arquitetura; o estado de cada ponto fica em scene.netrun[ponto] (mesa-net.js estadoNovo), e o token conectado ganha
// token.netConexao. O netrunner vê só o que achou (mesa-net.js vistaPublica); o mestre vê tudo. O que o arquivo e o nó
// revelam fica na janela da NET; o chat leva só a rolagem e o resultado.
//
// Os inimigos (a fase 3): ao chegar a um andar, o Black ICE disputa a velocidade; o mestre faz os inimigos atacarem pela
// janela (o Black ICE com o ATK, o demônio e o netrunner inimigo com o Zap). A velocidade e a defesa são do jogador, com a
// Sorte e um prazo, como a esquiva (corredor.reacoes; sem resposta, o servidor rola sem a Sorte). O netrunner usa o Zap e
// o Slide. O efeito de cada Black ICE vai para a ficha: o dano no cérebro (o Armor tira 4), o programa destruído ou
// desativado, o fogo, a penalidade de 1 hora (token.penalidadesNet), o Kraken, o Wisp, o Skunk e a desconexão insegura.
'use strict';
const N = require('./mesa-net');
const AN = require('./mesa-andares');
// As paredes do andar do token (M27, onda 5).
const paredesDoAndar = (scene, token) => AN.doAndar(scene, AN.andarDe(scene, token)).paredes || [];
const R = require('./mesa-regras');
const E = require('./mesa-efeitos');

const MAX_ARQUITETURAS = 100;
const MAX_PONTOS = 50;

module.exports = function createNet(ctx) {
  const { fail, int, line, block, newId, pool } = ctx;
  const prazo = ctx.prazo || 60_000;
  const timers = new Map();

  // ---------------- As arquiteturas ----------------
  const arquiteturasDe = state => (Array.isArray(state.arquiteturas) ? state.arquiteturas : (state.arquiteturas = []));
  // Uma arquitetura conferida: o nome, a descrição, a DV (0: a maior dos andares) e os andares (mesa-net.js limparLinha).
  // atual: a de antes (editar troca só o que veio).
  function limparArquitetura(input = {}, atual = {}) {
    const nome = line(input.nome ?? atual.nome, 60);
    if (!nome) throw fail(400, 'Dê um nome à arquitetura.');
    const andares = input.andares !== undefined ? N.limparAndares(input.andares) : atual.andares || [];
    if (!andares.length) throw fail(400, 'A arquitetura precisa de pelo menos um andar.');
    return { nome, descricao: block(input.descricao ?? atual.descricao ?? '', 1000).trim(), dv: int(input.dv ?? atual.dv, 0, 20, 0), andares };
  }
  const cleanOrigem = input => (input && typeof input === 'object' && input.id ? { sistema: 'foundry', mundo: line(input.mundo, 80), id: line(input.id, 60) } : null);
  // A rolagem das tabelas ("3d6", "1d10"), pelos dados do servidor.
  const rolar = formula => {
    const [quantos, faces] = String(formula).split('d').map(Number);
    return pool(quantos, faces).reduce((soma, valor) => soma + valor, 0);
  };
  // O que o mestre recebe: cada arquitetura inteira (para editar e escolher).
  const arquiteturasFor = state => arquiteturasDe(state).map(arq => ({ ...arq, andares: arq.andares.map(linha => ({ ...linha })) }));

  const operations = {
    // Criar ou editar: { id (editar), arquitetura: { nome, descricao, dv, andares }, origem (a importação do Foundry: 409 se
    // já veio), substituir (troca a que veio, mantendo o id) }.
    'arquitetura.salvar': { mestre: true, run({ state, body }) {
      const lista = arquiteturasDe(state);
      const input = body.arquitetura && typeof body.arquitetura === 'object' ? body.arquitetura : {};
      const origem = cleanOrigem(body.origem);
      const atual = body.id ? lista.find(arq => arq.id === String(body.id))
        : origem ? lista.find(arq => arq.origem && arq.origem.id === origem.id && arq.origem.mundo === origem.mundo) : null;
      if (body.id && !atual) throw fail(404, 'Arquitetura não encontrada.');
      if (atual && !body.id && !body.substituir) throw fail(409, `${atual.nome} já foi importada.`);
      if (atual) {
        Object.assign(atual, body.id ? limparArquitetura(input, atual) : limparArquitetura(input));
        return { arquiteturas: true, resultado: { id: atual.id } };
      }
      if (lista.length >= MAX_ARQUITETURAS) throw fail(400, `Até ${MAX_ARQUITETURAS} arquiteturas: apague uma antes.`);
      const nova = { id: `arq:${newId()}`, ...limparArquitetura(input), ...(origem ? { origem } : {}) };
      lista.push(nova);
      return { arquiteturas: true, resultado: { id: nova.id } };
    } },
    'arquitetura.apagar': { mestre: true, run({ state, body }) {
      const lista = arquiteturasDe(state);
      const arq = lista.find(item => item.id === String(body.id || ''));
      if (!arq) throw fail(404, 'Arquitetura não encontrada.');
      state.arquiteturas = lista.filter(item => item !== arq);
      return { arquiteturas: true };
    } },
    // Gerar pelas tabelas do CORE: { dificuldade (basica, padrao, incomum, avancada), nome }. O servidor rola.
    'arquitetura.gerar': { mestre: true, run({ state, body }) {
      const lista = arquiteturasDe(state);
      if (!Object.hasOwn(N.DIFICULDADES, body.dificuldade)) throw fail(400, 'Escolha a dificuldade: básica, padrão, incomum ou avançada.');
      if (lista.length >= MAX_ARQUITETURAS) throw fail(400, `Até ${MAX_ARQUITETURAS} arquiteturas: apague uma antes.`);
      const { andares, total, ramosAMais } = N.gerarAndares({ dificuldade: body.dificuldade, rolar });
      const nome = line(body.nome, 60) || `Arquitetura ${N.DIFICULDADES[body.dificuldade].toLowerCase()} (${total} andares)`;
      const nova = { id: `arq:${newId()}`, nome, descricao: `Gerada pelas tabelas: ${total} andares, ${ramosAMais + 1} ${ramosAMais ? 'ramos' : 'ramo'}.`, dv: 0, andares };
      lista.push(nova);
      return { arquiteturas: true, resultado: { id: nova.id, total, ramosAMais } };
    } }
  };

  // ---------------- O netrunner ----------------
  // O do personagem, pela ficha (personagem-jogo.js ficha): o rank de Interface (roles: a lista das Roles com o rank), o
  // cyberdeck equipado (os slots pelo catálogo), os programas e o hardware dentro dele. null: nem netrunner, nem deck.
  function netrunnerDaFicha(roles, ficha, catalogo) {
    const rank = Number((roles.find(role => role.id === 'netrunner') || {}).rank) || 0;
    const deck = ficha.itens.find(item => item.tipo === 'deck' && item.uso === 'equipado') || null;
    if (!rank && !deck) return null;
    const dentro = deck ? ficha.noDeck.filter(item => item.em === deck.id) : [];
    const programas = dentro.filter(item => item.tipo === 'programa').map(item => {
      const p = N.programaDe(item) || { chave: '', classe: '', atk: 0, def: 0, rez: 0 };
      return { id: item.id, nome: item.nome, chave: p.chave, classe: p.classe, atk: p.atk, def: p.def, rez: p.rez, rezAtual: Math.max(0, p.rez - (item.rezPerdida || 0)),
        ativo: Boolean(item.ativo), qtd: item.qtd || 1, ...(item.destruido ? { destruido: true } : {}), ...(item.salvo ? { salvo: true } : {}) };
    });
    const hardware = dentro.filter(item => item.tipo === 'hardware').map(({ id, nome, catalogo: cat }) => ({ id, nome, catalogo: cat }));
    const slots = deck ? Number(((catalogo.item(deck.catalogo) || {}).deck || {}).slots) || 0 : 0;
    return { rank, acoes: N.acoesPorRank(rank), deck: deck ? { id: deck.id, nome: deck.nome, slots } : null, programas, hardware, ...N.hardwareDe(hardware) };
  }
  // O do NPC: o rank pela perícia Interface da ficha (as do livro e as do mestre trazem o rank, não STAT + perícia).
  function netrunnerDoNpc(token) {
    const interface_ = (token.pericias || []).find(item => item.nome === 'Interface');
    const rank = interface_ ? Number(interface_.base) || 0 : 0;
    return rank ? { rank, acoes: N.acoesPorRank(rank), deck: null, programas: [], hardware: [] } : null;
  }

  const netrunnerDe = token => (token.tipo === 'pj' ? token.netrunner || null : token.tipo === 'npc' ? netrunnerDoNpc(token) : null);

  // ---------------- Os pontos de acesso ----------------
  const pontosDe = scene => (Array.isArray(scene.pontosNet) ? scene.pontosNet : (scene.pontosNet = []));
  const runsDe = scene => (scene.netrun && typeof scene.netrun === 'object' ? scene.netrun : (scene.netrun = {}));
  // A configuração conferida (atual: a de antes; editar troca só o que veio).
  function limparPonto(state, input = {}, atual = N.PONTO_PADRAO) {
    const valor = (campo, padrao) => (input[campo] === undefined ? (atual[campo] === undefined ? padrao : atual[campo]) : input[campo]);
    const arquitetura = String(valor('arquitetura', ''));
    if (arquitetura && !(state.arquiteturas || []).some(arq => arq.id === arquitetura)) throw fail(400, 'Arquitetura não encontrada.');
    return {
      nome: line(valor('nome', N.PONTO_PADRAO.nome), 40) || N.PONTO_PADRAO.nome, arquitetura,
      alcance: Math.round(Math.min(100, Math.max(0, Number(valor('alcance', 6)) || 0)) * 10) / 10, dv: int(valor('dv', 0), 0, 20, 0),
      exigeDeck: Boolean(valor('exigeDeck', true)), rankMinimo: int(valor('rankMinimo', 1), 0, 10, 1),
      oculto: Boolean(valor('oculto', false)), dvScanner: int(valor('dvScanner', 10), 2, 30, 10), reiniciar: Boolean(valor('reiniciar', true)),
      revelados: Array.isArray(atual.revelados) ? atual.revelados : []
    };
  }
  // O ponto pelo id, na cena aberta (o mestre, em qualquer cena).
  function pontoArg(state, viewer, id) {
    for (const scene of state.cenas) {
      const ponto = pontosDe(scene).find(item => item.id === String(id || ''));
      if (!ponto) continue;
      if (!ctx.isGm(viewer) && scene.id !== state.cenaAtiva) break;
      return { scene, ponto };
    }
    throw fail(404, 'Ponto de acesso não encontrado.');
  }
  // A arquitetura do ponto, lida (com a DV do ponto por cima), e a crua.
  function arquiteturaDoPonto(state, ponto) {
    const crua = (state.arquiteturas || []).find(arq => arq.id === ponto.arquitetura);
    if (!crua) throw fail(409, 'Este ponto de acesso ainda não tem arquitetura: o mestre escolhe nas opções do ponto.');
    return { crua, arq: N.lerArquitetura({ ...crua, dv: Number(ponto.dv) || crua.dv }) };
  }
  // O estado do netrun no ponto: o de antes, ou um novo (a arquitetura trocou ou foi editada: recomeça).
  function estadoDe(scene, ponto, crua) {
    const runs = runsDe(scene);
    const atual = runs[ponto.id];
    if (atual && atual.arquitetura === crua.id && atual.assinatura === N.assinaturaDe(crua)) return atual;
    // Quem estava conectado à arquitetura velha cai fora, e os tokens assumidos voltam ao dono.
    for (const corredor of (atual && atual.corredores) || []) { const token = scene.tokens.find(item => item.id === corredor.token); if (token) delete token.netConexao; }
    if (atual) N.devolverAssumidos(scene, atual);
    return (runs[ponto.id] = N.estadoNovo(crua));
  }
  const emCombate = (state, scene, token) => Boolean(state.combate && state.combate.cena === scene.id && state.combate.ordem.some(item => item.token === token.id));
  const nomeDaFicha = state => id => { const npc = (state.npcs || []).find(item => item.id === id); return npc ? npc.nome : ''; };
  // O netrunner conectado ao ponto: o token (de quem pede) e o corredor dele.
  function corredorArg(state, viewer, body) {
    const { scene, ponto } = pontoArg(state, viewer, body.ponto);
    const { token } = ctx.tokenArg(state, viewer, body.token);
    if (!ctx.canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
    const est = runsDe(scene)[ponto.id];
    const corredor = est && est.corredores.find(item => item.token === token.id);
    if (!corredor) throw fail(409, `${token.nome} não está conectado a este ponto de acesso.`);
    const { arq } = arquiteturaDoPonto(state, ponto);
    return { scene, ponto, token, est, corredor, arq };
  }
  // Tira o netrunner da NET (segura ou insegura). Sem ninguém conectado, as defesas reiniciam (os arquivos copiados ficam):
  // o Black ICE e os demônios voltam com a REZ cheia, as senhas e os nós trancam de novo.
  function retirar(scene, ponto, est, arq, corredor, { inseguro = false, motivo = '', exceto = null, sujos = null } = {}) {
    corredor.saindo = true;
    for (const reacao of corredor.reacoes || []) { clearTimeout(timers.get(reacao.id)); timers.delete(reacao.id); }
    corredor.reacoes = [];
    // A desconexão insegura: o Black ICE que ele encontrou neste andar, ainda ativo, age (menos o que o derrubou).
    if (inseguro && sujos) for (const ice of N.iceDaQueda(arq, est, corredor, exceto)) aplicarEfeito({ scene, ponto, est, arq, sujos }, corredor, ice);
    est.corredores = est.corredores.filter(item => item !== corredor);
    const token = scene.tokens.find(item => item.id === corredor.token);
    if (token) delete token.netConexao;
    if (N.devolverAssumidos(scene, est, item => item.corredor === corredor.token)) N.registrar(est, `Os tokens que ${corredor.nome} assumiu voltaram ao dono.`, 'info');
    N.registrar(est, inseguro ? `${corredor.nome} caiu da NET${motivo ? ` (${motivo})` : ''}: desconexão insegura.` : `${corredor.nome} desconectou.`, inseguro ? 'falha' : 'info');
    if (!est.corredores.length && ponto.reiniciar !== false) {
      est.ices = [];
      est.fora = [];
      est.feitos = est.feitos.filter(chave => { const achado = N.acharConteudo(arq, chave); return achado && achado.conteudo.tipo === 'arquivo'; });
      N.registrar(est, 'Ninguém na NET: a arquitetura reiniciou as defesas.', 'info');
    }
  }
  const esc = texto => String(texto ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // O arquivo que o Eye-Dee identificou vai para o diário (o NET Architect da mesa; a wiki: copiar para o deck não é Ação
  // NET): uma entrada na pasta "Arquivos da NET" que o dono do netrunner lê, e abre na tela dele. O mesmo arquivo de novo
  // (depois do Reiniciar) não faz outra entrada: ganha o leitor novo. Devolve o nome da entrada e os efeitos do diário.
  function copiarArquivo({ state, campaignId, arq, ponto, est, corredor, alvo }) {
    const no = arq.nos[corredor.no];
    const lugar = `${arq.nome} · andar ${no.andar}${no.ramo !== 'a' ? ` (ramo ${no.ramo.toUpperCase()})` : ''}`;
    const nome = `Arquivo: ${lugar}`;
    const antes = (est.arquivos || []).find(item => item.chave === alvo.chave);
    const quando = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    const texto = `<p>${esc(alvo.descricao || 'Arquivo sem descrição.')}</p><hr><p><i>Copiado por ${esc(corredor.nome)} em ${esc(lugar)} (DV ${alvo.dv ?? '—'}), pelo ponto de acesso ${esc(ponto.nome)}, em ${esc(quando)}.</i></p>`;
    const feito = ctx.arquivoNoDiario(state, campaignId, { entrada: antes ? antes.entrada : '', nome, pagina: alvo.nome || 'Arquivo', texto, contas: corredor.dono ? [corredor.dono] : [] });
    if (!feito) return { nome: '', efeitos: {} };
    est.arquivos = [...(est.arquivos || []).filter(item => item.chave !== alvo.chave), { chave: alvo.chave, entrada: feito.entrada, nome }];
    return { nome, efeitos: { diario: true, diarioAbrir: { entrada: feito.entrada, pagina: '', para: feito.para, aviso: 'Copiado para o deck' } } };
  }
  // O cartão da NET no chat (para todos): a rolagem e o resultado, sem o que o arquivo e o nó revelam.
  const entradaDaNet = (state, viewer, color, { acao, titulo, quem, alvo = null, rolagens = [], frase, notas = [], resultado = '' }) => ctx.addEntry(state, {
    tipo: 'net', autor: viewer ? ctx.authorOf(viewer, color) : { nome: 'NET', cor: '#00f0ff' }, quem, net: { acao, titulo, quem, alvo, rolagens, frase, notas, resultado }
  });

  // ---------------- Os inimigos (a fase 3) ----------------
  // Os dados do efeito ("3d6"), pela fórmula da tabela.
  const dadosDe = formula => (/^\d+d\d+$/.test(String(formula || '')) ? rolar(formula) : 0);
  // Sorteia um da lista (os dados do servidor).
  const sortear = lista => (lista.length ? lista[pool(1, lista.length)[0] - 1] : null);
  // A Interface do netrunner inimigo: a da ficha de NPC dele (a perícia Interface); o HP, o da ficha.
  const npcDoInimigo = (state, conteudo) => (state.npcs || []).find(npc => npc.id === conteudo.npc) || null;
  const interfaceDoInimigo = (state, conteudo) => { const npc = npcDoInimigo(state, conteudo); const p = npc && (npc.pericias || []).find(item => item.nome === 'Interface'); return p ? Number(p.base) || 0 : 0; };
  // As fichas que o efeito mudou: o token e os programas (o id → { ativo, rezPerdida, destruido, salvo }).
  const sujar = (sujos, token, programas = null) => { const antes = sujos.get(token) || {}; sujos.set(token, programas ? { ...antes, ...programas } : antes); };
  async function gravarSujos(campaignId, sujos) {
    for (const [token, programas] of sujos) {
      await ctx.writeSheet(campaignId, token, { ...ctx.ajuda.mudancasDoRetrato(token), ...(Object.keys(programas).length ? { programas } : {}) });
    }
  }
  // Muda um programa no token (a cópia da ficha) e guarda para a ficha.
  function mudarPrograma(sujos, token, programa, mudanca) {
    Object.assign(programa, mudanca);
    const gravar = { ...(mudanca.ativo !== undefined ? { ativo: mudanca.ativo } : {}), ...(mudanca.destruido ? { destruido: true } : {}), ...(mudanca.salvo !== undefined ? { salvo: mudanca.salvo } : {}),
      ...(mudanca.rezAtual !== undefined ? { rezPerdida: Math.max(0, programa.rez - mudanca.rezAtual) } : {}) };
    sujar(sujos, token, { [programa.id]: gravar });
  }
  // O dano no cérebro: direto no HP; o Shield ativo para o primeiro de um programa que não é Black ICE (dePrograma) e se
  // desativa; o Armor ativo tira 4. Devolve a nota.
  function danoNoCerebro(sujos, token, total, fonte, { dePrograma = false } = {}) {
    const conta = N.contaDoCerebro(netrunnerDe(token), total, { dePrograma });
    if (conta.shield) {
      mudarPrograma(sujos, token, conta.shield, { ativo: false });
      return `O Shield de ${token.nome} parou o dano (${fonte}) e se desativou.`;
    }
    const hp = ctx.ajuda.direto(token, conta.recebido);
    sujar(sujos, token);
    return `${token.nome} levou ${conta.recebido} no cérebro (${fonte}${conta.reduzido ? `; o Armor tirou ${conta.reduzido}` : ''})${hp.antes !== null ? `: HP ${hp.antes} → ${hp.depois}` : ''}.`;
  }
  // O programa que seria destruído (o Asp, o anti-programa que zera a REZ, o Poison Flatline): com a Backup Drive, salvo
  // nela. Devolve a nota.
  function destruirPrograma(sujos, token, netrunner, programa, quem) {
    const mudanca = N.destruir(netrunner);
    mudarPrograma(sujos, token, programa, mudanca);
    return mudanca.salvo ? `${programa.nome} foi salvo na Backup Drive (${quem} ia destruir).` : `${quem[0].toUpperCase()}${quem.slice(1)} destruiu ${programa.nome}.`;
  }
  // O efeito do Black ICE no netrunner (a tabela da wiki; mesa-net.js EFEITOS_DO_ICE): quando o ICE acerta o ataque, vence a
  // velocidade ou age na desconexão insegura. Muda o token e o estado; as fichas vão em sujos. Devolve as notas do cartão.
  function aplicarEfeito(run, corredor, ice) {
    const { scene, est, sujos } = run;
    const token = scene.tokens.find(item => item.id === corredor.token);
    if (!token) return [];
    const tabela = N.iceDe(ice.ice);
    const nome = tabela.nome;
    const efeito = N.efeitoDoIce(ice.ice);
    const netrunner = netrunnerDe(token) || { programas: [] };
    const programas = netrunner.programas || [];
    const notas = [];
    const nota = (texto, tipo = 'ice') => { notas.push(texto); N.registrar(est, texto, tipo); };
    N.registrar(est, `${nome}: ${tabela.efeito}`, 'ice');
    if (efeito.destroiPrograma) {
      const alvo = sortear(programas.filter(programa => !programa.destruido && !programa.salvo));
      if (!alvo) nota(`O ${nome} não achou programa no deck.`, 'info');
      else nota(destruirPrograma(sujos, token, netrunner, alvo, `o ${nome}`));
    }
    if (efeito.desativaDefensor) {
      const alvo = sortear(programas.filter(programa => N.programaLigado(programa) && programa.classe === 'defender'));
      if (alvo) { mudarPrograma(sujos, token, alvo, { ativo: false }); nota(`O ${nome} desativou ${alvo.nome}.`); }
    }
    if (efeito.programa) {
      const alvo = sortear(programas.filter(N.programaLigado));
      if (!alvo) nota(`O ${nome} não achou programa ativo no deck.`, 'info');
      else {
        const dano = dadosDe(tabela.dano) || dadosDe('1d6');
        const rezAtual = Math.max(0, alvo.rezAtual - dano);
        if (rezAtual > 0) { mudarPrograma(sujos, token, alvo, { rezAtual }); nota(`${alvo.nome} levou ${dano} de REZ (fica com ${rezAtual}).`); }
        else {
          const mudanca = N.destruir(netrunner);
          mudarPrograma(sujos, token, alvo, { rezAtual, ...mudanca });
          nota(mudanca.salvo ? `${alvo.nome} levou ${dano} de REZ e desativou; a Backup Drive o salvou.` : `${alvo.nome} levou ${dano} de REZ, desativou e foi destruído.`);
        }
      }
    }
    if (efeito.cerebro && tabela.dano) nota(danoNoCerebro(sujos, token, dadosDe(tabela.dano), `o ${nome}`));
    if (efeito.penalidade) {
      const valor = dadosDe('1d6');
      token.penalidadesNet = [...(token.penalidadesNet || []).filter(item => item.ice !== ice.ice), { ice: ice.ice, nome, valores: Object.fromEntries(efeito.penalidade.map(stat => [stat, -valor])) }];
      nota(`${token.nome}: −${valor} em ${efeito.penalidade.join(', ').replace(/, ([^,]*)$/, ' e $1')} por 1 hora (no mínimo 1).`);
    }
    if (efeito.skunk) { corredor.skunks = [...new Set([...(corredor.skunks || []), ice.chave])]; nota(`${corredor.nome} leva −2 no Slide enquanto este Skunk estiver ativo.`); }
    if (efeito.prende) { corredor.preso = N.PRISAO_DO_KRAKEN; nota(`O ${nome} prende ${corredor.nome}: até o fim do próximo turno, não avança nem desconecta com segurança.`); }
    if (efeito.menosAcoes) { corredor.menosAcoes = 1; nota(`${corredor.nome} terá 1 Ação NET a menos no próximo turno (no mínimo 2).`); }
    if (efeito.fogo) {
      if (netrunner.isolado) nota(`O fogo do ${nome} não pegou: o deck tem o Insulated Wiring.`, 'info');
      else { token.fogo = { dano: R.fogoMaior(token.fogo, N.FOGO_DO_HELLHOUND) }; nota(`${token.nome} pegou fogo: ${token.fogo.dano} no HP no fim de cada turno, até apagar.`); }
    }
    if (efeito.derruba && !corredor.saindo) {
      if (netrunner.krash) nota(`A KRASH Barrier segurou a conexão: o ${nome} não derrubou ${corredor.nome}.`, 'ok');
      else { retirar(scene, run.ponto, est, run.arq, corredor, { inseguro: true, motivo: `derrubado pelo ${nome}`, exceto: ice.chave, sujos }); notas.push(`${corredor.nome} caiu da NET (desconexão insegura).`); }
    }
    return notas;
  }

  // O programa de ataque do netrunner inimigo que acertou o jogador (mesa-net.js EFEITOS_DE_PROGRAMA). Devolve as notas.
  function aplicarPrograma(run, corredor, quem, chave) {
    const { scene, est, sujos } = run;
    const token = scene.tokens.find(item => item.id === corredor.token);
    if (!token) return [];
    const info = N.PROGRAMAS[chave];
    const efeito = N.efeitoDoPrograma(chave);
    const netrunner = netrunnerDe(token) || { programas: [] };
    const programas = netrunner.programas || [];
    const fonte = `o ${info.nome} de ${quem}`;
    const notas = [];
    const nota = (texto, tipo = 'falha') => { notas.push(texto); N.registrar(est, texto, tipo); };
    if (efeito.programa) {
      const alvo = sortear(programas.filter(programa => N.programaLigado(programa) && programa.rez > 0));
      if (!alvo) nota(`${info.nome} de ${quem} não achou programa ativo no deck.`, 'info');
      else {
        const dano = dadosDe(info.dano.programa);
        const rezAtual = Math.max(0, alvo.rezAtual - dano);
        mudarPrograma(sujos, token, alvo, rezAtual > 0 ? { rezAtual } : { rezAtual, ativo: false });
        nota(rezAtual > 0 ? `${alvo.nome} levou ${dano} de REZ (fica com ${rezAtual}).` : `${alvo.nome} levou ${dano} de REZ e desativou (REZ 0).`);
      }
    }
    if (efeito.cerebro) nota(danoNoCerebro(sujos, token, dadosDe(info.dano.cerebro), fonte, { dePrograma: true }));
    if (efeito.destroiPrograma) {
      const alvo = sortear(programas.filter(programa => !programa.destruido && !programa.salvo));
      if (!alvo) nota(`${info.nome} de ${quem} não achou programa no deck.`, 'info');
      else nota(destruirPrograma(sujos, token, netrunner, alvo, fonte));
    }
    if (efeito.penalidade) {
      const valor = dadosDe('1d6');
      token.penalidadesNet = [...(token.penalidadesNet || []).filter(item => item.ice !== chave), { ice: chave, nome: info.nome, valores: Object.fromEntries(efeito.penalidade.map(stat => [stat, -valor])) }];
      nota(`${token.nome}: −${valor} em INT, REF e DEX por 1 hora (no mínimo 1).`);
    }
    if (efeito.menosAcoes) { corredor.menosAcoes = 1; nota(`${corredor.nome} terá 1 Ação NET a menos no próximo turno (no mínimo 2).`); }
    if (efeito.cola) { const rodadas = dadosDe('1d6'); corredor.preso = N.prisaoDoSuperglue(rodadas); corredor.colado = true; nota(`O Superglue cola ${corredor.nome} por ${rodadas} rodada${rodadas > 1 ? 's' : ''}: não avança nem desconecta com segurança.`); }
    if (efeito.fogo) {
      if (netrunner.isolado) nota(`O fogo do ${info.nome} não pegou: o deck tem o Insulated Wiring.`, 'info');
      else { token.fogo = { dano: R.fogoMaior(token.fogo, N.FOGO_DO_HELLHOUND) }; nota(`${token.nome} pegou fogo: ${token.fogo.dano} no HP no fim de cada turno, até apagar.`); }
    }
    if (efeito.derruba && !corredor.saindo) {
      if (netrunner.krash) nota(`A KRASH Barrier segurou a conexão: o DeckKRASH de ${quem} não derrubou ${corredor.nome}.`, 'ok');
      else { retirar(scene, run.ponto, est, run.arq, corredor, { inseguro: true, motivo: `derrubado pelo DeckKRASH de ${quem}`, sujos }); notas.push(`${corredor.nome} caiu da NET (desconexão insegura).`); }
    }
    return notas;
  }

  // As reações do netrunner (a velocidade contra o Black ICE que chega, a defesa contra o ataque do inimigo): o jogador rola
  // com a Sorte, no prazo; o NPC e quem não responde, o servidor rola. Uma por vez, na ordem (corredor.reacoes).
  const rotuloDaReacao = (reacao, nome) => (reacao.tipo === 'velocidade' ? `Velocidade contra o ${nome}` : `Defesa contra o ${nome}`);
  function armarReacao(campaignId, sceneId, pontoId, corredor) {
    const reacao = (corredor.reacoes || [])[0];
    if (!reacao || reacao.prazo) return;
    reacao.prazo = new Date(Date.now() + prazo).toISOString();
    const timer = setTimeout(() => {
      timers.delete(reacao.id);
      // Fora de um pedido, um erro daqui derrubaria a wiki.
      try {
        const table = ctx.tableOf(campaignId);
        const scene = table.state.cenas.find(item => item.id === sceneId);
        const est = scene && runsDe(scene)[pontoId];
        const atual = est && est.corredores.find(item => item.token === corredor.token);
        if (!atual || !atual.reacoes || !atual.reacoes[0] || atual.reacoes[0].id !== reacao.id) return;
        const ponto = pontosDe(scene).find(item => item.id === pontoId);
        const sujos = new Map();
        const registro = resolverReacao({ state: table.state, scene, ponto, est, arq: arquiteturaDoPonto(table.state, ponto).arq, sujos, campaignId }, atual, { auto: 'tempo' });
        ctx.save(table);
        ctx.broadcast(campaignId, { net: scene.id, tokens: true, combate: Boolean(table.state.combate), ...(registro ? { registro } : {}) });
        gravarSujos(campaignId, sujos).catch(error => console.error('Mesa: a ficha na NET', error));
      } catch (error) { console.error('Mesa: a reação na NET', error); }
    }, Math.max(50, prazo));
    timer.unref();
    timers.set(reacao.id, timer);
  }
  // Põe a reação na fila; quem não é personagem de jogador (o NPC do mestre) rola na hora. Devolve o cartão, se rolou.
  function pedirReacao(run, corredor, reacao) {
    const token = run.scene.tokens.find(item => item.id === corredor.token);
    corredor.reacoes = [...(corredor.reacoes || []), { id: newId(), ...reacao }];
    if (!token || token.tipo !== 'pj' || !token.dono) return resolverReacao(run, corredor, { auto: 'npc' });
    armarReacao(run.campaignId, run.scene.id, run.ponto.id, corredor);
    return null;
  }
  // Rola a reação da vez: { sorte, mod } do jogador; auto ('tempo' ou 'npc') sem a Sorte. Aplica e devolve o cartão.
  function resolverReacao(run, corredor, { sorte = 0, mod = 0, auto = '', viewer = null, color = null } = {}) {
    const { state, scene, est, arq } = run;
    const reacao = corredor.reacoes.shift();
    clearTimeout(timers.get(reacao.id));
    timers.delete(reacao.id);
    const token = scene.tokens.find(item => item.id === corredor.token);
    const achado = N.acharConteudo(arq, reacao.inimigo);
    if (!token || !achado || !N.inimigoAtivo(est, achado.conteudo)) { armarSeguinte(run, corredor); return null; }
    const inimigo = achado.conteudo;
    const nome = N.nomeDoInimigo(inimigo, nomeDaFicha(state));
    const netrunner = netrunnerDe(token) || { rank: 0 };
    const mudancas = {};
    const extras = reacao.tipo === 'velocidade' ? N.bonusDosProgramas(netrunner, 'velocidade') : [];
    const meu = testeDeInterface(token, netrunner, { mod: auto ? 0 : mod, sorte: auto ? 0 : sorte, extras }, mudancas);
    if (mudancas.sorte !== undefined) sujar(run.sujos, token);
    const rolagens = [{ quem: corredor.nome, rotulo: rotuloDaReacao(reacao, nome), rolagem: meu }];
    const notas = auto === 'tempo' ? [`${corredor.nome} não rolou a tempo: o servidor rolou, sem a Sorte.`] : [];
    let frase;
    let resultado;
    if (reacao.tipo === 'velocidade') {
      const dele = ctx.ajuda.rolar([{ rotulo: 'SPD', valor: N.iceDe(inimigo.ice).spd }]);
      rolagens.push({ quem: nome, rotulo: 'SPD', rolagem: dele });
      const linha = N.resolverVelocidade(corredor, inimigo, { meu: meu.total, dele: dele.total });
      N.registrar(est, linha.texto, linha.tipo);
      frase = linha.texto;
      resultado = linha.iceVence ? 'falhou' : 'passou';
      if (linha.iceVence) notas.push(...aplicarEfeito(run, corredor, inimigo));
    } else {
      const programa = reacao.programa && N.PROGRAMAS[reacao.programa];
      rolagens.unshift({ quem: nome, rotulo: inimigo.tipo === 'ice' ? 'ATK' : programa ? programa.nome : 'Zap', rolagem: reacao.ataque });
      const linha = N.resolverAtaque(corredor, inimigo, { ataque: reacao.ataque.total, defesa: meu.total, programa: programa ? programa.nome : '' }, nomeDaFicha(state));
      N.registrar(est, linha.texto, linha.tipo);
      frase = linha.texto;
      resultado = linha.acertou ? 'falhou' : 'passou';
      if (linha.acertou && inimigo.tipo === 'ice') notas.push(...aplicarEfeito(run, corredor, inimigo));
      else if (linha.acertou && programa) notas.push(...aplicarPrograma(run, corredor, nome, reacao.programa));
      else if (linha.acertou) notas.push(danoNoCerebro(run.sujos, token, dadosDe('1d6'), `o Zap de ${nome}`));
    }
    armarSeguinte(run, corredor);
    const cartao = entradaDaNet(state, viewer, color, { acao: reacao.tipo, titulo: reacao.tipo === 'velocidade' ? 'Velocidade na NET' : 'Ataque na NET', quem: nome, alvo: corredor.nome, rolagens, frase, notas, resultado });
    // O golpe da NET treme no corpo do netrunner, na mesa.
    return resultado === 'falhou' ? E.marcar(cartao, { tipo: 'net', acao: reacao.tipo, cena: scene.id, alvos: [{ token: token.id, resultado: 'acertou' }] }) : cartao;
  }
  // A próxima reação da fila ganha o prazo (o NPC rola na hora).
  function armarSeguinte(run, corredor) {
    if (!run.est.corredores.includes(corredor) || !(corredor.reacoes || []).length) return;
    const token = run.scene.tokens.find(item => item.id === corredor.token);
    if (!token || token.tipo !== 'pj' || !token.dono) { resolverReacao(run, corredor, { auto: 'npc' }); return; }
    armarReacao(run.campaignId, run.scene.id, run.ponto.id, corredor);
  }
  // Enquanto espera a reação, o netrunner (o jogador) não faz outra coisa.
  function semReacao(viewer, corredor, state, arq) {
    const reacao = (corredor.reacoes || [])[0];
    if (!reacao || ctx.isGm(viewer)) return;
    const achado = N.acharConteudo(arq, reacao.inimigo);
    const rotulo = rotuloDaReacao(reacao, achado ? N.nomeDoInimigo(achado.conteudo, nomeDaFicha(state)) : 'inimigo');
    throw fail(409, `Responda antes: ${rotulo[0].toLowerCase()}${rotulo.slice(1)}.`);
  }
  // Ao chegar a um andar: o netrunner encontra os inimigos ativos (o demônio o detecta, o netrunner inimigo está lá, e o
  // Black ICE disputa a velocidade). Devolve os cartões rolados na hora.
  function encontrar(run, corredor) {
    const { state, est: estado, arq } = run;
    const ativos = N.inimigosAtivos(arq, estado, corredor.no);
    corredor.engajado = ativos.map(conteudo => conteudo.chave);
    const cartoes = [];
    for (const conteudo of ativos) {
      // O Giant derrubou: os outros não o encontram mais.
      if (!estado.corredores.includes(corredor)) break;
      const nome = N.nomeDoInimigo(conteudo, nomeDaFicha(state));
      if (conteudo.tipo === 'demonio') N.registrar(estado, `O demônio ${nome} detectou ${corredor.nome} (o demônio sempre vence a velocidade).`, 'falha');
      else if (conteudo.tipo === 'netrunner') N.registrar(estado, `${nome}, um netrunner inimigo, está neste andar.`, 'falha');
      else {
        N.registrar(estado, `${corredor.nome} encontrou o ${nome}: a velocidade decide quem age primeiro.`, 'falha');
        const cartao = pedirReacao(run, corredor, { tipo: 'velocidade', inimigo: conteudo.chave });
        if (cartao) cartoes.push(cartao);
      }
    }
    return cartoes;
  }
  // O teste de Interface: o rank + 1d10, com as penalidades (o ferimento, o agarrão), o modificador e a Sorte.
  function testeDeInterface(token, netrunner, { mod = 0, sorte = 0, extras = [] }, mudancas) {
    const { rolar, penalidadesDe, gastarSorte } = ctx.ajuda;
    const partes = [{ rotulo: 'Interface', valor: netrunner.rank }, ...extras, ...penalidadesDe(token)];
    const ajuste = int(mod, -30, 30, 0);
    if (ajuste) partes.push({ rotulo: 'Modificador', valor: ajuste });
    const gasto = gastarSorte(token, sorte, mudancas);
    if (gasto) partes.push(gasto);
    return rolar(partes);
  }

  operations['net.ponto.criar'] = { mestre: true, run({ state, body }) {
    const scene = ctx.sceneArg(state, body.cena);
    const pontos = pontosDe(scene);
    if (pontos.length >= MAX_PONTOS) throw fail(400, `Até ${MAX_PONTOS} pontos de acesso por cena.`);
    const ponto = { id: newId(), ...ctx.naCena(scene, Number(body.x) || 0, Number(body.y) || 0), ...limparPonto(state, body.ponto || {}) };
    pontos.push(ponto);
    return { net: scene.id, resultado: { ponto: ponto.id } };
  } };
  // Editar: { ponto, x, y, ...configuração }. Trocar a arquitetura recomeça o netrun (quem estava conectado cai fora).
  operations['net.ponto.editar'] = { mestre: true, run({ state, viewer, body }) {
    const { scene, ponto } = pontoArg(state, viewer, body.ponto);
    const novo = limparPonto(state, body, ponto);
    if (body.x !== undefined && body.y !== undefined) Object.assign(ponto, ctx.naCena(scene, Number(body.x) || 0, Number(body.y) || 0));
    Object.assign(ponto, novo);
    return { net: scene.id, tokens: true };
  } };
  operations['net.ponto.apagar'] = { mestre: true, run({ state, viewer, body }) {
    const { scene, ponto } = pontoArg(state, viewer, body.ponto);
    const est = runsDe(scene)[ponto.id];
    for (const corredor of (est && est.corredores) || []) { const token = scene.tokens.find(item => item.id === corredor.token); if (token) delete token.netConexao; }
    if (est) N.devolverAssumidos(scene, est);
    delete runsDe(scene)[ponto.id];
    scene.pontosNet = pontosDe(scene).filter(item => item !== ponto);
    return { net: scene.id, tokens: true };
  } };

  // Conectar: { ponto, token }. 1 Ação NET (em combate). O jogador: perto (o alcance do ponto, mais o Range Upgrade), sem
  // parede no meio, com o deck e a Interface que o ponto pede; o mestre conecta qualquer um.
  operations['net.conectar'] = { run({ state, viewer, body, color }) {
    const { scene, ponto } = pontoArg(state, viewer, body.ponto);
    const { token } = ctx.tokenArg(state, viewer, body.token);
    if (!ctx.canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
    if (!scene.tokens.includes(token)) throw fail(400, 'O token está em outra cena.');
    if (token.morto || token.inconsciente) throw fail(400, `${token.nome} não está em condição de conectar.`);
    if (!ctx.isGm(viewer) && ponto.oculto && !(ponto.revelados || []).includes(viewer.conta)) throw fail(404, 'Ponto de acesso não encontrado.');
    if (token.netConexao) {
      if (token.netConexao.ponto === ponto.id) return { resultado: { conectado: true } };
      throw fail(409, `${token.nome} já está conectado em outro ponto de acesso.`);
    }
    const { crua, arq } = arquiteturaDoPonto(state, ponto);
    const netrunner = netrunnerDe(token) || { rank: 0, deck: null };
    if (!ctx.isGm(viewer)) {
      if (!AN.mesmo(scene, token, ponto)) throw fail(400, 'O ponto de acesso está em outro andar.');
      const faltas = N.faltasPara(ponto, netrunner);
      if (faltas.length) throw fail(400, `Para conectar aqui falta: ${faltas.join(' e ')}.`);
      const longe = ctx.distanciaAoPonto(scene, token, ponto);
      const alcance = N.alcanceDoPonto(ponto, netrunner);
      if (longe > alcance) throw fail(400, `Longe demais do ponto de acesso: ${longe} m (alcance ${alcance} m).`);
      if (ctx.atravessa(paredesDoAndar(scene, token), token, ponto)) throw fail(400, 'Uma parede fica entre o token e o ponto de acesso.');
    }
    const est = estadoDe(scene, ponto, crua);
    const corredor = N.novoCorredor({ token: token.id, nome: token.nome, dono: token.dono || null, rank: netrunner.rank });
    const motivo = N.gastarAcoes(corredor, { emCombate: emCombate(state, scene, token), mestre: ctx.isGm(viewer) });
    if (motivo) throw fail(409, motivo);
    est.corredores.push(corredor);
    token.netConexao = { ponto: ponto.id, desde: Date.now() };
    N.registrar(est, `${token.nome} conectou em ${ponto.nome}.`, 'info');
    const registro = entradaDaNet(state, viewer, color, { acao: 'conectar', titulo: 'Conectou na NET', quem: token.nome, frase: `${token.nome} conectou em ${ponto.nome} (${arq.nome}).`, resultado: 'ok' });
    return { net: scene.id, tokens: true, registro, resultado: { conectado: true } };
  } };
  // Desconectar: { ponto, token, inseguro }. A segura gasta 1 Ação NET (em combate); com o Kraken, só a insegura.
  operations['net.desconectar'] = { async run({ state, viewer, body, color, campaignId }) {
    const { scene, ponto, token, est, corredor, arq } = corredorArg(state, viewer, body);
    const inseguro = Boolean(body.inseguro);
    if (!inseguro) semReacao(viewer, corredor, state, arq);
    if (!inseguro && !ctx.isGm(viewer)) {
      const preso = N.motivoParaNaoDesconectar(corredor);
      if (preso) throw fail(409, preso);
      const motivo = N.gastarAcoes(corredor, { emCombate: emCombate(state, scene, token) });
      if (motivo) throw fail(409, motivo);
    }
    const sujos = new Map();
    const antes = est.log.length;
    retirar(scene, ponto, est, arq, corredor, { inseguro, motivo: inseguro ? 'desconectou à força' : '', sujos });
    await gravarSujos(campaignId, sujos);
    const notas = inseguro ? est.log.slice(antes).filter(item => item.tipo === 'ice').map(item => item.texto) : [];
    const registro = entradaDaNet(state, viewer, color, { acao: 'desconectar', titulo: 'Desconectou da NET', quem: token.nome, frase: inseguro ? `${token.nome} desconectou de forma insegura.` : `${token.nome} desconectou da NET.`, notas, resultado: inseguro ? 'inseguro' : 'ok' });
    return { net: scene.id, tokens: true, registro };
  } };
  // Andar: { ponto, token, destino }. Andar pela arquitetura não é Ação NET.
  operations['net.mover'] = { async run({ state, viewer, body, campaignId }) {
    const { scene, ponto, est, corredor, arq } = corredorArg(state, viewer, body);
    semReacao(viewer, corredor, state, arq);
    const destino = String(body.destino || '');
    const motivo = N.motivoParaNaoAndar(arq, est, corredor, destino);
    if (motivo) throw fail(409, motivo);
    const descendo = N.filhosDe(arq, corredor.no).includes(destino);
    Object.assign(corredor, { no: destino, engajado: [], escapou: [] });
    if (destino !== N.ENTRADA && !est.vistos.includes(destino)) est.vistos = [...est.vistos, destino];
    const no = arq.nos[destino];
    N.registrar(est, destino === N.ENTRADA ? `${corredor.nome} voltou ao ponto de acesso.`
      : `${corredor.nome} ${descendo ? 'desceu' : 'subiu'} para o andar ${no.andar}${no.ramo !== 'a' ? ` (ramo ${no.ramo.toUpperCase()})` : ''}: ${N.resumoDoAndar(arq, destino, nomeDaFicha(state))}.`, 'info');
    const sujos = new Map();
    const cartoes = encontrar({ state, scene, ponto, est, arq, sujos, campaignId }, corredor);
    await gravarSujos(campaignId, sujos);
    return { net: scene.id, tokens: cartoes.length > 0, ...(cartoes.length ? { registro: cartoes[cartoes.length - 1] } : {}) };
  } };
  // As habilidades contra os andares: { ponto, token, habilidade, alvo (a chave do conteúdo), texto (o vírus), mod, sorte }.
  // 1 Ação NET (em combate). O Zap e o Slide são contra os inimigos (a fase 3).
  operations['net.habilidade'] = { async run({ state, viewer, body, campaignId, color }) {
    const { scene, ponto, token, est, corredor, arq } = corredorArg(state, viewer, body);
    const chave = String(body.habilidade || '');
    if (!Object.hasOwn(N.HABILIDADES, chave)) throw fail(400, 'Habilidade desconhecida.');
    semReacao(viewer, corredor, state, arq);
    const { alvo, erro } = N.alvoDaHabilidade(arq, est, corredor, chave, String(body.alvo || ''));
    if (erro) throw fail(409, erro);
    const texto = line(body.texto, 120);
    // O Virus: o mestre define a DV e as Ações NET (a wiki). O jogador pede e espera; o mestre manda a DV junto.
    if (chave === 'virus' && !(ctx.isGm(viewer) && body.dv !== undefined)) {
      if (!texto) throw fail(400, 'Escreva o que o vírus faz: o mestre define a DV e as Ações NET.');
      corredor.virus = { texto, mod: int(body.mod, -30, 30, 0), sorte: int(body.sorte, 0, 10, 0) };
      N.registrar(est, `${corredor.nome} quer deixar um vírus: “${texto}” (o mestre define a DV e as Ações NET).`, 'info');
      return { net: scene.id, resultado: { esperando: true } };
    }
    return rolarHabilidade({ state, viewer, color, campaignId, scene, ponto, token, est, corredor, arq, chave, alvo, texto, mod: body.mod, sorte: body.sorte,
      ...(chave === 'virus' ? { dvVirus: N.dvDoVirus(body.dv), acoesDoVirus: N.acoesDoVirus(body.acoes) } : {}) });
  } };
  // A habilidade rolada (pelo jogador; o Virus, quando o mestre responde): as Ações NET, a rolagem e o resultado.
  async function rolarHabilidade({ state, viewer, color, campaignId, scene, ponto, token, est, corredor, arq, chave, alvo, texto, mod, sorte, dvVirus, acoesDoVirus }) {
    const netrunner = netrunnerDe(token) || { rank: 0 };
    const combate = emCombate(state, scene, token);
    if (chave === 'slide') { const uma = N.motivoParaNaoSlide(corredor, combate); if (uma) throw fail(409, uma); }
    // O Virus do jogador: as Ações NET dele contam, mesmo com o mestre respondendo.
    const motivo = N.gastarAcoes(corredor, { emCombate: combate, mestre: ctx.isGm(viewer) && chave !== 'virus', quantas: acoesDoVirus || 1 });
    if (motivo) throw fail(409, motivo);
    const mudancas = {};
    const extras = chave === 'slide' && N.penalidadeDoSkunk(arq, est, corredor) ? [{ rotulo: 'Skunk', valor: N.penalidadeDoSkunk(arq, est, corredor) }] : N.bonusDosProgramas(netrunner, chave);
    const rolagem = testeDeInterface(token, netrunner, { mod, sorte, extras }, mudancas);
    if (Object.keys(mudancas).length) await ctx.writeSheet(campaignId, token, mudancas);
    if (chave === 'zap' || chave === 'slide') return contraInimigo({ state, viewer, color, scene, est, corredor, alvo, chave, rolagem });
    const r = N.resolverHabilidade(arq, est, corredor, { chave, alvo, total: rolagem.total, texto, ...(dvVirus ? { dvVirus } : {}) });
    // O arquivo copiado vai na mesma linha do registro, depois do que ele guarda.
    const copia = chave === 'eyedee' && r.tipo === 'ok' ? copiarArquivo({ state, campaignId, arq, ponto, est, corredor, alvo }) : { nome: '', efeitos: {} };
    N.registrar(est, [r.texto, r.segredo, copia.nome ? `Copiado para o deck (diário “${copia.nome}”).` : ''].filter(Boolean).join(' '), r.tipo);
    const info = N.HABILIDADES[chave];
    const registro = entradaDaNet(state, viewer, color, { acao: chave, titulo: info.nome, quem: corredor.nome, rolagens: [{ quem: corredor.nome, rotulo: info.nome, rolagem }], frase: r.texto, resultado: r.tipo === 'ok' ? 'passou' : 'falhou' });
    return { net: scene.id, tokens: Object.keys(mudancas).length > 0, registro, ...copia.efeitos, resultado: { total: rolagem.total, ok: r.tipo === 'ok' } };
  }
  // O mestre responde ao vírus pedido: { ponto, token, dv, acoes } rola (as Ações NET do jogador contam; sem elas, o pedido
  // fica), { recusar: true } tira o pedido.
  operations['net.virus'] = { mestre: true, async run({ state, viewer, body, campaignId, color }) {
    const { scene, ponto, token, est, corredor, arq } = corredorArg(state, viewer, body);
    const pedido = corredor.virus;
    if (!pedido) throw fail(409, `${corredor.nome} não pediu vírus.`);
    if (body.recusar) {
      delete corredor.virus;
      N.registrar(est, `O mestre não aceitou o vírus de ${corredor.nome} agora.`, 'falha');
      return { net: scene.id };
    }
    const { erro } = N.alvoDaHabilidade(arq, est, corredor, 'virus');
    if (erro) { delete corredor.virus; throw fail(409, erro); }
    const feito = await rolarHabilidade({ state, viewer, color, campaignId, scene, ponto, token, est, corredor, arq, chave: 'virus', alvo: null, texto: pedido.texto, mod: pedido.mod, sorte: pedido.sorte,
      dvVirus: N.dvDoVirus(body.dv), acoesDoVirus: N.acoesDoVirus(body.acoes) });
    delete corredor.virus;
    return feito;
  } };
  // O Zap e o Slide contra o inimigo do andar (a defesa dele, rolada pelo servidor no nome dele). O Zap tira 1d6 da REZ (no
  // netrunner inimigo, do HP da ficha dele: em 0, ele cai da NET).
  function contraInimigo({ state, viewer, color, scene, est, corredor, alvo, chave, rolagem }) {
    const nome = N.nomeDoInimigo(alvo, nomeDaFicha(state));
    const rolagens = [{ quem: corredor.nome, rotulo: N.HABILIDADES[chave].nome, rolagem }];
    let linha;
    if (chave === 'slide') {
      corredor.slides = (corredor.slides || 0) + 1;
      const per = ctx.ajuda.rolar([{ rotulo: 'PER', valor: N.iceDe(alvo.ice).per }]);
      rolagens.push({ quem: nome, rotulo: 'PER', rolagem: per });
      linha = N.resolverSlide(corredor, alvo, { total: rolagem.total, per: per.total });
    } else {
      const defesa = ctx.ajuda.rolar([{ rotulo: alvo.tipo === 'ice' ? 'DEF' : 'Interface', valor: N.defesaDoInimigo(alvo, interfaceDoInimigo(state, alvo)) }]);
      rolagens.push({ quem: nome, rotulo: 'Defesa', rolagem: defesa });
      const dano = rolagem.total > defesa.total ? dadosDe('1d6') : 0;
      linha = N.resolverZap(est, corredor, alvo, { total: rolagem.total, defesa: defesa.total, dano }, nomeDaFicha(state));
      if (linha.acertou && alvo.tipo === 'netrunner') cerebroDoInimigo(state, est, alvo, dano, linha, nome);
    }
    N.registrar(est, linha.texto, linha.tipo);
    const registro = entradaDaNet(state, viewer, color, { acao: chave, titulo: N.HABILIDADES[chave].nome, quem: corredor.nome, alvo: nome, rolagens, frase: linha.texto, resultado: linha.tipo === 'ok' ? 'passou' : 'falhou' });
    return { net: scene.id, tokens: true, registro, resultado: { total: rolagem.total, ok: linha.tipo === 'ok' } };
  }
  // O dano no cérebro do netrunner inimigo: soma em est.cerebro; no HP da ficha dele, cai da NET.
  function cerebroDoInimigo(state, est, alvo, dano, linha, nome) {
    const npc = npcDoInimigo(state, alvo);
    est.cerebro = { ...(est.cerebro || {}), [alvo.chave]: ((est.cerebro || {})[alvo.chave] || 0) + dano };
    if (npc && npc.hp > 0 && est.cerebro[alvo.chave] >= npc.hp) { est.fora = [...new Set([...(est.fora || []), alvo.chave])]; linha.texto += ` ${nome} caiu da NET.`; }
    else if (dano && (!npc || !(npc.hp > 0))) linha.texto = `${linha.texto.replace(/\.$/, '')} (sem ficha com HP: o mestre aplica o dano).`;
  }
  // O que o programa anti-pessoal do jogador faz no netrunner inimigo, além do dano: o mestre aplica (a ficha do NPC não tem
  // deck nem fogo). O DeckKRASH tira ele da NET.
  function notasNoInimigo(est, alvo, chave, nome) {
    const efeito = N.efeitoDoPrograma(chave);
    const notas = [];
    if (efeito.fogo) notas.push(`${nome} pegou fogo: ${N.FOGO_DO_HELLHOUND} no HP no fim de cada turno, até apagar (o mestre aplica; o Insulated Wiring evita).`);
    if (efeito.menosAcoes) notas.push(`${nome} terá 1 Ação NET a menos no próximo turno (no mínimo 2).`);
    if (efeito.penalidade) notas.push(`${nome}: −${dadosDe('1d6')} em INT, REF e DEX por 1 hora (no mínimo 1; o mestre aplica).`);
    if (efeito.destroiPrograma) notas.push(`Um programa do deck de ${nome}, ao acaso, foi destruído (o mestre escolhe; a Backup Drive salva).`);
    if (efeito.cola) { const rodadas = dadosDe('1d6'); notas.push(`${nome} fica colado por ${rodadas} rodada${rodadas > 1 ? 's' : ''}: não avança nem desconecta com segurança.`); }
    if (efeito.derruba) {
      est.fora = [...new Set([...(est.fora || []), alvo.chave])];
      notas.push(`${nome} caiu da NET (desconexão insegura): sofre os Black ICE ativos que encontrou (o mestre aplica; a KRASH Barrier evita).`);
    }
    for (const texto of notas) N.registrar(est, texto, 'ok');
    return notas;
  }
  // Atacar com um programa de ataque ativo: { ponto, token, programa (o id), alvo (a chave), mod, sorte }. 1 Ação NET (o
  // sistema do Foundry 14); Interface + ATK + 1d10 contra a defesa do inimigo; acertando, o dano do programa (o anti-programa
  // na REZ do Black ICE e do demônio; o anti-pessoal no cérebro do netrunner inimigo, com o efeito). Depois, ele desativa.
  operations['net.programa.atacar'] = { async run({ state, viewer, body, campaignId, color }) {
    const { scene, token, est, corredor, arq } = corredorArg(state, viewer, body);
    semReacao(viewer, corredor, state, arq);
    const netrunner = netrunnerDe(token) || { rank: 0, programas: [] };
    const programa = (netrunner.programas || []).find(item => item.id === String(body.programa || ''));
    const recusa = N.motivoParaNaoAtacar(programa);
    if (recusa) throw fail(409, recusa);
    const { alvo, erro } = N.alvoDoPrograma(arq, est, corredor, programa, String(body.alvo || ''));
    if (erro) throw fail(409, erro);
    const motivo = N.gastarAcoes(corredor, { emCombate: emCombate(state, scene, token), mestre: ctx.isGm(viewer) });
    if (motivo) throw fail(409, motivo);
    const mudancas = {};
    const rolagem = testeDeInterface(token, netrunner, { mod: body.mod, sorte: body.sorte, extras: [{ rotulo: programa.nome, valor: programa.atk }] }, mudancas);
    const nome = N.nomeDoInimigo(alvo, nomeDaFicha(state));
    const defesa = ctx.ajuda.rolar([{ rotulo: alvo.tipo === 'ice' ? 'DEF' : 'Interface', valor: N.defesaDoInimigo(alvo, interfaceDoInimigo(state, alvo)) }]);
    const dano = rolagem.total > defesa.total ? dadosDe(N.danoDoPrograma(programa, alvo)) : 0;
    const linha = N.resolverAtaqueDePrograma(est, corredor, programa, alvo, { total: rolagem.total, defesa: defesa.total, dano }, nomeDaFicha(state));
    if (linha.acertou && alvo.tipo === 'netrunner') cerebroDoInimigo(state, est, alvo, dano, linha, nome);
    N.registrar(est, linha.texto, linha.tipo);
    const notas = linha.acertou && alvo.tipo === 'netrunner' ? notasNoInimigo(est, alvo, programa.chave, nome) : [];
    const sujos = new Map();
    mudarPrograma(sujos, token, programa, { ativo: false });
    const desligou = `${programa.nome} desativou depois do ataque.`;
    N.registrar(est, desligou, 'info');
    notas.push(desligou);
    if (Object.keys(mudancas).length) await ctx.writeSheet(campaignId, token, mudancas);
    await gravarSujos(campaignId, sujos);
    const registro = entradaDaNet(state, viewer, color, { acao: 'programa', titulo: programa.nome, quem: corredor.nome, alvo: nome, rolagens: [{ quem: corredor.nome, rotulo: programa.nome, rolagem }, { quem: nome, rotulo: 'Defesa', rolagem: defesa }], frase: linha.texto, notas, resultado: linha.tipo === 'ok' ? 'passou' : 'falhou' });
    return { net: scene.id, tokens: true, registro, resultado: { total: rolagem.total, ok: linha.acertou } };
  } };
  // Reinstalar o que a Backup Drive salvou: { token }. Uma Ação Carnal (a wiki); quem controla o token, ou o mestre. Os
  // programas voltam desativados, no estado em que foram salvos.
  operations['net.backup'] = { async run({ state, viewer, body, campaignId }) {
    const { scene, token } = ctx.tokenArg(state, viewer, body.token);
    if (!ctx.canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
    const salvos = ((netrunnerDe(token) || {}).programas || []).filter(programa => programa.salvo);
    if (!salvos.length) throw fail(409, 'Nada salvo na Backup Drive.');
    const sujos = new Map();
    for (const programa of salvos) mudarPrograma(sujos, token, programa, { salvo: false });
    await gravarSujos(campaignId, sujos);
    const est = Object.values(runsDe(scene)).find(item => item.corredores.some(corredor => corredor.token === token.id));
    if (est) N.registrar(est, `${token.nome} reinstalou da Backup Drive (uma Ação Carnal): ${salvos.map(programa => programa.nome).join(', ')}.`, 'info');
    return { net: scene.id, tokens: true };
  } };
  // O mestre devolve a REZ de um programa do deck (o programa em REZ 0 não ativa): { token, programa }.
  operations['net.programa.rez'] = { mestre: true, async run({ state, viewer, body, campaignId }) {
    const { scene, token } = ctx.tokenArg(state, viewer, body.token);
    const programa = ((netrunnerDe(token) || {}).programas || []).find(item => item.id === String(body.programa || ''));
    if (!programa || !programa.rez || programa.destruido) throw fail(409, 'Esse programa não tem REZ para devolver.');
    const sujos = new Map();
    mudarPrograma(sujos, token, programa, { rezAtual: programa.rez });
    await gravarSujos(campaignId, sujos);
    return { net: scene.id, tokens: true };
  } };
  // Ativar ou desativar um programa do deck: { ponto, token, programa (o id), ativo }. 1 Ação NET (em combate), cada
  // programa uma vez por rodada; vai para a ficha (doc.jogo.programas). O booster ativo soma (o Speedy Gonzalvez na
  // velocidade, o Worm no Backdoor) e o Armor tira 4 do dano no cérebro.
  operations['net.programa'] = { async run({ state, viewer, body, campaignId }) {
    const { scene, est, corredor, token, arq } = corredorArg(state, viewer, body);
    semReacao(viewer, corredor, state, arq);
    const programas = (netrunnerDe(token) || {}).programas || [];
    const programa = programas.find(item => item.id === String(body.programa || ''));
    const ativo = Boolean(body.ativo);
    const combate = emCombate(state, scene, token);
    const motivo = N.motivoParaNaoMudarPrograma(corredor, programa, ativo, combate, programas) || N.gastarAcoes(corredor, { emCombate: combate, mestre: ctx.isGm(viewer) });
    if (motivo) throw fail(409, motivo);
    if (combate) corredor.programasNaRodada = [...(corredor.programasNaRodada || []), programa.id];
    if (ativo && N.UMA_VEZ_POR_NETRUN.includes(programa.chave)) corredor.usados = [...(corredor.usados || []), programa.id];
    const sujos = new Map();
    mudarPrograma(sujos, token, programa, { ativo });
    N.registrar(est, `${corredor.nome} ${ativo ? 'ativou' : 'desativou'} ${programa.nome}.`, 'info');
    await gravarSujos(campaignId, sujos);
    return { net: scene.id, tokens: true };
  } };
  // O mestre faz um inimigo atacar: { ponto, inimigo (a chave), token (o netrunner), programa }. O Black ICE ataca com o
  // ATK + 1d10; o demônio usa o Zap (Interface + 1d10); o netrunner inimigo, o Zap ou um programa de ataque (programa: a
  // chave; Interface + ATK + 1d10, o Flak ativo do alvo zera o ATK). O netrunner se defende (a reação).
  operations['net.inimigo.atacar'] = { mestre: true, async run({ state, viewer, body, campaignId }) {
    const { scene, ponto, est, corredor, arq } = corredorArg(state, viewer, body);
    const inimigo = N.inimigosQueAtacam(arq, est, corredor).find(conteudo => conteudo.chave === String(body.inimigo || ''));
    if (!inimigo) throw fail(409, 'Esse inimigo não alcança o netrunner (está em outro andar, caiu ou foi driblado com o Slide).');
    const nome = N.nomeDoInimigo(inimigo, nomeDaFicha(state));
    const chave = String(body.programa || '');
    if (chave && (inimigo.tipo !== 'netrunner' || !N.PROGRAMAS_DE_ATAQUE.includes(chave))) throw fail(400, 'Só o netrunner inimigo usa programa de ataque.');
    const alvoToken = scene.tokens.find(item => item.id === corredor.token);
    const flak = chave && N.atkContra(alvoToken && netrunnerDe(alvoToken), chave) === 0 && N.PROGRAMAS[chave].atk > 0;
    const partes = [{ rotulo: inimigo.tipo === 'ice' ? 'ATK' : 'Interface', valor: N.ataqueDoInimigo(inimigo, interfaceDoInimigo(state, inimigo)) }];
    if (chave) partes.push({ rotulo: flak ? `${N.PROGRAMAS[chave].nome} (o Flak zerou)` : N.PROGRAMAS[chave].nome, valor: flak ? 0 : N.PROGRAMAS[chave].atk });
    const ataque = ctx.ajuda.rolar(partes);
    N.registrar(est, `${inimigo.tipo === 'netrunner' ? nome : `O ${nome}`} ${inimigo.tipo === 'ice' ? 'ataca' : `usa ${chave ? `o ${N.PROGRAMAS[chave].nome}` : 'o Zap'} em`} ${corredor.nome}.`, 'falha');
    const sujos = new Map();
    const cartao = pedirReacao({ state, scene, ponto, est, arq, sujos, campaignId }, corredor, { tipo: 'defesa', inimigo: inimigo.chave, ataque, ...(chave ? { programa: chave } : {}) });
    await gravarSujos(campaignId, sujos);
    return { net: scene.id, tokens: Boolean(cartao), ...(cartao ? { registro: cartao } : {}), resultado: { esperando: !cartao } };
  } };
  // A reação do netrunner: { ponto, token, sorte, mod }. O jogador (ou o mestre, por ele) rola a velocidade ou a defesa.
  operations['net.reagir'] = { async run({ state, viewer, body, campaignId, color }) {
    const { scene, ponto, est, corredor, arq } = corredorArg(state, viewer, body);
    if (!(corredor.reacoes || []).length) throw fail(409, 'Nada a rolar agora.');
    const sujos = new Map();
    const registro = resolverReacao({ state, scene, ponto, est, arq, sujos, campaignId }, corredor, { sorte: body.sorte, mod: body.mod, viewer, color });
    await gravarSujos(campaignId, sujos);
    return { net: scene.id, tokens: true, combate: Boolean(state.combate), ...(registro ? { registro } : {}) };
  } };
  // O mestre ajusta um inimigo: { ponto, inimigo, rez } (o Black ICE e o demônio) ou { ponto, inimigo, fora } (o netrunner).
  operations['net.inimigo.ajustar'] = { mestre: true, run({ state, viewer, body }) {
    const { scene, ponto } = pontoArg(state, viewer, body.ponto);
    const { crua, arq } = arquiteturaDoPonto(state, ponto);
    const est = estadoDe(scene, ponto, crua);
    const achado = N.acharConteudo(arq, String(body.inimigo || ''));
    if (!achado || !N.ehInimigo(achado.conteudo)) throw fail(404, 'Inimigo não encontrado.');
    const inimigo = achado.conteudo;
    const nome = N.nomeDoInimigo(inimigo, nomeDaFicha(state));
    if (inimigo.tipo === 'netrunner') {
      est.fora = body.fora ? [...new Set([...(est.fora || []), inimigo.chave])] : (est.fora || []).filter(chave => chave !== inimigo.chave);
      N.registrar(est, body.fora ? `O mestre tirou ${nome} da NET.` : `${nome} voltou à NET.`, 'info');
    } else N.registrar(est, `O mestre pôs a REZ do ${nome} em ${N.mudarRez(est, inimigo, int(body.rez, 0, 99, 0))}.`, 'info');
    return { net: scene.id };
  } };
  // A penalidade de 1 hora acabou (o Liche, o Scorpion): { token, ice }. Quem controla o token, ou o mestre.
  operations['net.penalidade.tirar'] = { run({ state, viewer, body }) {
    const { scene, token } = ctx.tokenArg(state, viewer, body.token);
    if (!ctx.canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
    const antes = token.penalidadesNet || [];
    const fica = antes.filter(item => item.ice !== String(body.ice || ''));
    if (fica.length === antes.length) throw fail(404, 'Essa penalidade já passou.');
    if (fica.length) token.penalidadesNet = fica; else delete token.penalidadesNet;
    return { tokens: true, net: scene.id };
  } };
  // Comandar o nó de controle tomado no andar: { ponto, token, texto }. 1 Ação NET; o mestre narra.
  operations['net.comandar'] = { run({ state, viewer, body }) {
    const { scene, token, est, corredor, arq } = corredorArg(state, viewer, body);
    const no = N.conteudosDoNo(arq, corredor.no).find(conteudo => conteudo.tipo === 'controle' && est.feitos.includes(conteudo.chave));
    if (!no) throw fail(409, 'Não há nó de controle tomado neste andar.');
    const texto = line(body.texto, 200);
    if (!texto) throw fail(400, 'Escreva o comando.');
    const motivo = N.gastarAcoes(corredor, { emCombate: emCombate(state, scene, token), mestre: ctx.isGm(viewer) });
    if (motivo) throw fail(409, motivo);
    N.registrar(est, `${corredor.nome} comanda o nó de controle: “${texto}”.`, 'info');
    return { net: scene.id };
  } };
  // O mestre liga os nós de controle da arquitetura às portas, às luzes e aos tokens da cena: { ponto, ligacoes: [{ controle,
  // tipo, id }] } (a lista inteira).
  operations['net.ligacoes'] = { mestre: true, run({ state, viewer, body }) {
    const { scene, ponto } = pontoArg(state, viewer, body.ponto);
    const { arq } = arquiteturaDoPonto(state, ponto);
    ponto.ligacoes = N.limparLigacoes(body.ligacoes, arq, scene);
    return { net: scene.id, tokens: true, resultado: { ligacoes: ponto.ligacoes.length } };
  } };
  // Um comando numa coisa da cena ligada ao nó de controle tomado no andar: { ponto, token, controle, indice, acao }. 1 Ação
  // NET (a wiki); a porta abre, fecha e tranca, a luz liga e desliga, o token passa ao dono do netrunner e volta.
  operations['net.acionar'] = { run({ state, viewer, body }) {
    const { scene, ponto, token, est, corredor, arq } = corredorArg(state, viewer, body);
    semReacao(viewer, corredor, state, arq);
    const controle = N.conteudosDoNo(arq, corredor.no).find(conteudo => conteudo.tipo === 'controle' && conteudo.chave === String(body.controle || ''));
    if (!controle) throw fail(409, 'Este nó de controle não está no seu andar.');
    if (!est.feitos.includes(controle.chave)) throw fail(409, 'Tome o nó de controle (Control) antes de comandar.');
    const ligacao = N.ligacoesDo(ponto, controle.chave)[int(body.indice, 0, N.MAX_LIGACOES, -1)];
    if (!ligacao) throw fail(404, 'Este nó de controle não comanda isso.');
    const acoesAntes = corredor.acoes;
    const motivo = N.gastarAcoes(corredor, { emCombate: emCombate(state, scene, token), mestre: ctx.isGm(viewer) });
    if (motivo) throw fail(409, motivo);
    const feito = N.acionarLigacao(scene, ligacao, String(body.acao || ''), est, corredor);
    // O comando que não vale não gasta a Ação NET.
    if (feito.erro) { corredor.acoes = acoesAntes; throw fail(409, feito.erro); }
    N.registrar(est, `${corredor.nome} pelo nó de controle: ${feito.texto}.`, 'ok');
    return { net: scene.id, tokens: true, ...(ligacao.tipo === 'porta' ? { paredes: scene.id } : {}) };
  } };
  // O Scanner (o Mission Kit; o NET Architect da mesa): fora da NET, o netrunner procura os pontos de acesso da cena até o
  // resultado × 10 m; o oculto, só com o resultado acima da DV do Scanner dele, e aí o dono do token passa a vê-lo. O
  // cartão vai só ao mestre e ao dono. { token, mod, sorte }.
  operations['net.scanner'] = { async run({ state, viewer, body, campaignId, color }) {
    const { scene, token } = ctx.tokenArg(state, viewer, body.token);
    if (!ctx.canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
    if (token.netConexao) throw fail(409, 'O Scanner é usado fora da NET: desconecte antes.');
    if (token.morto || token.inconsciente) throw fail(400, `${token.nome} não está em condição de usar o Scanner.`);
    const netrunner = netrunnerDe(token);
    if (!netrunner || !netrunner.rank) throw fail(400, 'Sem Interface (o Rank de Netrunner): só o Netrunner usa o Scanner.');
    if (token.tipo === 'pj' && !netrunner.deck) throw fail(400, 'Sem cyberdeck equipado: não dá para usar o Scanner.');
    const mudancas = {};
    const rolagem = testeDeInterface(token, netrunner, { mod: body.mod, sorte: body.sorte }, mudancas);
    if (Object.keys(mudancas).length) await ctx.writeSheet(campaignId, token, mudancas);
    const total = rolagem.total;
    const achados = N.achadosDoScanner(pontosDe(scene).map(ponto => ({ ponto, nome: ponto.nome, longe: ctx.distanciaAoPonto(scene, token, ponto), oculto: Boolean(ponto.oculto), dvScanner: ponto.dvScanner })), total);
    if (token.dono) for (const { ponto } of achados.filter(achado => achado.oculto)) ponto.revelados = [...new Set([...(ponto.revelados || []), token.dono])];
    const lista = achados.map(achado => `${achado.nome} (${Math.round(achado.longe)} m${achado.oculto ? ', estava oculto' : ''})`);
    const frase = `Scanner (${total}, até ${total * N.RAIO_DO_SCANNER} m): ${lista.length ? `achou ${lista.join('; ')}` : 'nenhum ponto de acesso por perto'}.`;
    const registro = ctx.addEntry(state, {
      tipo: 'net', autor: ctx.authorOf(viewer, color), quem: token.nome, para: token.dono ? [token.dono] : [],
      net: { acao: 'scanner', titulo: 'Scanner', quem: token.nome, alvo: null, rolagens: [{ quem: token.nome, rotulo: 'Scanner', rolagem }], frase, notas: [], resultado: lista.length ? 'passou' : 'falhou' }
    });
    return { net: scene.id, tokens: true, registro, resultado: { total, achados: achados.map(achado => achado.nome) } };
  } };
  // O mestre revela o mapa todo ({ tudo }) ou um andar ({ no }), e reinicia o netrun (quem está conectado volta à entrada).
  operations['net.revelar'] = { mestre: true, run({ state, viewer, body }) {
    const { scene, ponto } = pontoArg(state, viewer, body.ponto);
    const { crua, arq } = arquiteturaDoPonto(state, ponto);
    const est = estadoDe(scene, ponto, crua);
    if (body.tudo) { est.mapa = true; N.registrar(est, 'O mestre revelou o mapa da arquitetura.', 'info'); }
    else if (arq.nos[body.no] && !est.vistos.includes(body.no)) { est.vistos = [...est.vistos, body.no]; N.registrar(est, `O mestre revelou o andar ${arq.nos[body.no].andar}.`, 'info'); }
    return { net: scene.id };
  } };
  operations['net.reiniciar'] = { mestre: true, run({ state, viewer, body }) {
    const { scene, ponto } = pontoArg(state, viewer, body.ponto);
    const { crua } = arquiteturaDoPonto(state, ponto);
    const antes = runsDe(scene)[ponto.id];
    if (antes) N.devolverAssumidos(scene, antes);
    const novo = N.estadoNovo(crua);
    novo.arquivos = (antes && antes.arquivos) || [];
    novo.corredores = ((antes && antes.corredores) || []).map(corredor => ({ ...corredor, no: N.ENTRADA, engajado: [], escapou: [], skunks: [], acoes: 0, preso: 0, menosAcoes: 0, slides: 0, programasNaRodada: [] }));
    N.registrar(novo, 'O mestre reiniciou a arquitetura.', 'info');
    runsDe(scene)[ponto.id] = novo;
    return { net: scene.id, tokens: true };
  } };

  // A importação do Foundry: os pontos de acesso da cena, com a arquitetura que veio do mesmo item do mundo (arqOrigem: o
  // id do item; sem ela, o ponto fica sem arquitetura, e o mestre escolhe nas opções do ponto).
  function importarPontos(state, scene, lista, mundo) {
    return (Array.isArray(lista) ? lista : []).slice(0, MAX_PONTOS).map(input => {
      const arq = input && input.arqOrigem && (state.arquiteturas || []).find(item => item.origem && item.origem.mundo === mundo && item.origem.id === String(input.arqOrigem));
      return { id: newId(), ...ctx.naCena(scene, Number(input && input.x) || 0, Number(input && input.y) || 0), ...limparPonto(state, { ...(input || {}), arquitetura: arq ? arq.id : '' }) };
    });
  }

  // ---------------- O Neuroport (M13 fase 5; a wiki, "Quickhacks no Neuroport"; o sistema do Foundry 14) ----------------
  // O netrunner entra no Neuroport de um alvo à vista, no alcance do deck (net.jackin, com o firewall de fábrica antes no
  // Rank 1 e 2), passa os Passwalls (net.breach) e faz os quickhacks (net.quickhack, um por alvo por rodada de combate);
  // net.jackout sai. A ligação fica na cena (scene.neuroport.ligacoes: [{ netrunner, alvo, nome, percebido, passados,
  // ultimo }]); as Ações NET fora da arquitetura, por token (scene.neuroport.acoes: { [token]: { combate, rodada, usadas } }).
  // O alvo resiste ao Jack In com WILL + 1d10, rolado pelo servidor; o alvo netrunner sempre sabe.
  // Quem tem Neuroport: o personagem pela ficha (o cromo: o Neuroport e os Self-ICE instalados; a ficha que não diz o
  // cromo, a mesa não cobra), o NPC e o token livre pelo que o mestre marca no token (token.neuroport: { selfIce }).
  const neuroportDaCena = scene => (scene.neuroport && typeof scene.neuroport === 'object' ? scene.neuroport : (scene.neuroport = { ligacoes: [], acoes: {} }));
  function neuroportDoAlvo(token) {
    if (token.tipo === 'pj') return !token.cromo ? { selfIce: 0 } : token.cromo.neuroport ? { selfIce: Number(token.cromo.selfIce) || 0 } : null;
    return token.neuroport ? { selfIce: int(token.neuroport.selfIce, 0, 3, 0) } : null;
  }
  // O Black ICE do deck do alvo (o Neuroport usa o do cyberdeck ligado a ele): os nomes, para os andares.
  const blackIceDoAlvo = token => ((netrunnerDe(token) || {}).programas || []).filter(programa => programa.classe === 'blackice' && !programa.destruido).map(programa => programa.nome);
  // A rodada do combate em que o token está ({ combate, rodada }), ou null fora dele.
  const agoraDe = (state, scene, token) => (emCombate(state, scene, token) ? { combate: state.combate.id, rodada: state.combate.rodada } : null);
  // As Ações NET fora da arquitetura por rodada: as do Rank, e uma a mais com uma conexão direta.
  const maxAcoesNet = (scene, token, netrunner) => N.acoesNetComDireta(netrunner.acoes || N.acoesPorRank(netrunner.rank), ((scene.neuroport && scene.neuroport.ligacoes) || []).some(item => item.netrunner === token.id && item.direta));
  // A Ação NET fora da arquitetura: em combate, as do Rank por rodada (o mestre passa do limite, como na arquitetura).
  function gastarAcaoNet(state, scene, token, netrunner, viewer) {
    const agora = agoraDe(state, scene, token);
    if (!agora) return;
    const dados = neuroportDaCena(scene);
    const registro = dados.acoes[token.id];
    const max = maxAcoesNet(scene, token, netrunner);
    if (!ctx.isGm(viewer) && N.semAcaoNet(registro, agora, max)) throw fail(409, `Sem Ações NET neste turno (${N.acoesNetNaRodada(registro, agora)} de ${max}).`);
    dados.acoes[token.id] = { ...agora, usadas: N.acoesNetNaRodada(registro, agora) + 1 };
  }
  // O netrunner que age: o token dele (de quem pede), a Interface e o deck, e o alvo na mesma cena.
  function netrunnerEAlvo(state, viewer, body) {
    const { scene, token } = ctx.tokenArg(state, viewer, body.token);
    if (!ctx.canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
    const alvo = scene.tokens.find(item => item.id === String(body.alvo || ''));
    if (!alvo) throw fail(404, 'O alvo não está nesta cena.');
    if (alvo === token) throw fail(400, 'O Jack In é no Neuroport de outra pessoa.');
    if (token.morto || token.inconsciente) throw fail(400, `${token.nome} não está em condição de hackear.`);
    const netrunner = netrunnerDe(token);
    if (!netrunner || !netrunner.rank) throw fail(400, `${token.nome} não tem Interface: só o Netrunner faz o Jack In.`);
    if (token.tipo === 'pj' && !netrunner.deck) throw fail(400, `${token.nome} não tem cyberdeck equipado.`);
    return { scene, token, alvo, netrunner };
  }
  // A ligação do netrunner no alvo (a que existe).
  function ligacaoArg(state, viewer, body) {
    const dados = netrunnerEAlvo(state, viewer, body);
    const ligacao = neuroportDaCena(dados.scene).ligacoes.find(item => item.netrunner === dados.token.id && item.alvo === dados.alvo.id);
    if (!ligacao) throw fail(409, `${dados.token.nome} não está no Neuroport de ${dados.alvo.nome}.`);
    return { ...dados, ligacao };
  }
  // O cartão do Neuroport: só o mestre, o dono do netrunner e, se o alvo percebeu, o dono dele.
  const cartaoDoNeuroport = (state, viewer, color, { token, alvo, percebido, acao, titulo, rolagens, frase, notas = [], resultado }) => E.marcar(ctx.addEntry(state, {
    tipo: 'net', autor: ctx.authorOf(viewer, color), quem: token.nome, para: [...new Set([token.dono, percebido ? alvo.dono : null].filter(Boolean))],
    net: { acao, titulo, quem: token.nome, alvo: alvo.nome, rolagens, frase, notas, resultado }
  }), efeitoDoNeuroport(state, alvo, acao, titulo, resultado));
  // O que aparece no alvo, para quem recebe o cartão: o quickhack que passou, e o Breach e o Jack In, mais discretos. De quem
  // veio, não diz.
  function efeitoDoNeuroport(state, alvo, acao, titulo, resultado) {
    const scene = state.cenas.find(item => item.tokens.includes(alvo));
    if (!scene || !['quickhack', 'breach', 'jackin'].includes(acao)) return null;
    // O Jack In percebido entrou do mesmo jeito.
    const entrou = resultado === 'passou' || acao === 'jackin';
    const texto = acao === 'quickhack' ? [entrou ? titulo : 'Falhou', entrou ? 'acerto' : 'erro'] : null;
    if (!entrou && !texto) return null;
    return { tipo: acao === 'quickhack' ? 'quickhack' : 'net', acao, cena: scene.id, alvos: [{ token: alvo.id, resultado: entrou ? 'acertou' : 'errou', ...(texto ? { texto } : {}) }] };
  }
  // O que o quickhack que deu certo faz (mesa-net.js QUICKHACKS, efeito): o dano direto no HP, o fogo, o MOVE a menos por
  // 20 rodadas (token.penalidadesNet, com a rodada em que acaba) e o System Reset (inconsciente e caído, até o dano; o
  // efeito 'reset' de mesa-regras.js). Os outros, o mestre aplica pelo cartão. Devolve a nota.
  function efeitoDoQuickhack(state, scene, alvo, quickhack, sujos) {
    const efeito = quickhack.efeito || {};
    const rodada = state.combate && state.combate.cena === scene.id ? state.combate.rodada : null;
    if (efeito.dano) {
      const total = dadosDe(efeito.dano);
      const hp = ctx.ajuda.direto(alvo, total);
      sujar(sujos, alvo);
      // O HP do NPC, só o mestre vê (o cartão vai ao dono do netrunner).
      return `${total} direto no HP de ${alvo.nome}, sem a armadura${alvo.tipo === 'pj' && hp.antes !== null ? ` (HP ${hp.antes} → ${hp.depois})` : ''}.`;
    }
    if (efeito.fogo) {
      alvo.fogo = { dano: R.fogoMaior(alvo.fogo, efeito.fogo) };
      sujar(sujos, alvo);
      return `${alvo.nome} pegou fogo: ${alvo.fogo.dano} direto no HP no fim de cada turno dele, até apagar (uma Ação).`;
    }
    if (efeito.move) {
      const quanto = /^\d+$/.test(efeito.move) ? Number(efeito.move) : dadosDe(efeito.move);
      const ice = `qh:${quickhack.chave}`;
      alvo.penalidadesNet = [...(alvo.penalidadesNet || []).filter(item => item.ice !== ice), { ice, nome: quickhack.nome, valores: { MOVE: -quanto }, ...(rodada ? { ate: rodada + N.RODADAS_DO_QUICKHACK } : {}) }];
      return `O MOVE de ${alvo.nome} cai ${quanto} por 60 segundos (20 rodadas).`;
    }
    if (efeito.reset) {
      alvo.efeitos = [...(alvo.efeitos || []).filter(item => item.id !== 'reset'), { id: 'reset', ate: R.fimDoEfeito(rodada) }];
      alvo.inconsciente = true;
      alvo.caido = true;
      sujar(sujos, alvo);
      return `${alvo.nome} cai inconsciente por 60 segundos (20 rodadas), ou até sofrer dano, e fica caído.`;
    }
    return `O mestre aplica: ${quickhack.texto}`;
  }

  // O Jack Out inseguro: o netrunner saiu do alcance, o alvo morreu ou um dos dois saiu da cena. A ligação cai, ele não
  // entra de novo nesse Neuroport por 60 minutos (scene.neuroport.bloqueios: { 'netrunner:alvo': até quando, em ms) e o
  // Black ICE do deck do alvo pode agir (o mestre rola). Devolve os cartões.
  function cairDoNeuroport(state, scene, ligacao, motivo) {
    const dados = neuroportDaCena(scene);
    dados.ligacoes = dados.ligacoes.filter(item => item !== ligacao);
    dados.bloqueios = { ...Object.fromEntries(Object.entries(dados.bloqueios || {}).filter(([, ate]) => ate > Date.now())), [`${ligacao.netrunner}:${ligacao.alvo}`]: Date.now() + N.JACK_OUT_INSEGURO };
    const token = scene.tokens.find(item => item.id === ligacao.netrunner);
    const alvo = scene.tokens.find(item => item.id === ligacao.alvo);
    const nome = token ? token.nome : 'O netrunner';
    const blackIce = alvo ? blackIceDoAlvo(alvo) : [];
    return ctx.addEntry(state, {
      tipo: 'net', autor: { nome: 'NET', cor: '#00f0ff' }, quem: nome, para: [...new Set([token && token.dono, ligacao.percebido && alvo ? alvo.dono : null].filter(Boolean))],
      net: { acao: 'jackout', titulo: 'Jack Out inseguro', quem: nome, alvo: ligacao.nome, rolagens: [], frase: `${nome} caiu do Neuroport de ${ligacao.nome} (${motivo}): Jack Out inseguro, sem voltar a ele por 60 minutos.`,
        notas: blackIce.length ? [`O Black ICE do deck de ${ligacao.nome} pode agir: ${blackIce.join(', ')} (o mestre rola).`] : [], resultado: 'falhou' }
    });
  }
  // Confere as ligações do Neuroport em que o token está: fora do alcance ou com o alvo morto, caem. Devolve os cartões.
  function conferirNeuroport(state, scene, token = null) {
    const cartoes = [];
    for (const ligacao of [...((scene.neuroport && scene.neuroport.ligacoes) || [])]) {
      if (token && ligacao.netrunner !== token.id && ligacao.alvo !== token.id) continue;
      const netrunner = scene.tokens.find(item => item.id === ligacao.netrunner);
      const alvo = scene.tokens.find(item => item.id === ligacao.alvo);
      if (!netrunner || !alvo) { cartoes.push(cairDoNeuroport(state, scene, ligacao, 'saiu da cena')); continue; }
      if (alvo.morto) { cartoes.push(cairDoNeuroport(state, scene, ligacao, `${alvo.nome} morreu`)); continue; }
      if (ctx.ajuda.distancia(scene, netrunner, alvo) > N.alcanceDaLigacao(ligacao, netrunnerDe(netrunner)) + 0.01) cartoes.push(cairDoNeuroport(state, scene, ligacao, ligacao.direta ? 'o cabo não chega a mais de 2 m' : 'saiu do alcance'));
    }
    return cartoes;
  }

  // Jack In: { token, alvo, mod, sorte }. O alvo à vista (sem parede no meio), no alcance do deck, com Neuroport; 1 Ação NET.
  operations['net.jackin'] = { async run({ state, viewer, body, campaignId, color }) {
    const { scene, token, alvo, netrunner } = netrunnerEAlvo(state, viewer, body);
    const neuroport = neuroportDoAlvo(alvo);
    if (!neuroport) throw fail(400, `${alvo.nome} não tem Neuroport: só dá para hackear quem tem.`);
    const dados = neuroportDaCena(scene);
    if (dados.ligacoes.some(item => item.netrunner === token.id && item.alvo === alvo.id)) throw fail(409, `${token.nome} já está no Neuroport de ${alvo.nome}.`);
    if (alvo.morto) throw fail(400, `${alvo.nome} está morto: o Neuroport não responde.`);
    const bloqueio = (dados.bloqueios || {})[`${token.id}:${alvo.id}`];
    if (bloqueio && bloqueio > Date.now()) throw fail(409, `Depois do Jack Out inseguro, ${token.nome} só volta ao Neuroport de ${alvo.nome} em ${Math.ceil((bloqueio - Date.now()) / 60000)} min.`);
    const longe = ctx.ajuda.distancia(scene, token, alvo);
    const alcance = N.alcanceDoJackIn(netrunner);
    if (longe > alcance + 0.01) throw fail(400, `${alvo.nome} está longe demais para o Jack In: ${longe} m (alcance ${alcance} m).`);
    if (!AN.mesmo(scene, token, alvo) || !ctx.enxerga(paredesDoAndar(scene, token), token, alvo)) throw fail(400, `${alvo.nome} não está à vista: o Jack In precisa ver o alvo.`);
    gastarAcaoNet(state, scene, token, netrunner, viewer);
    const mudancas = {};
    const rolagens = [];
    // O firewall de fábrica (Rank 1 e 2): falhando, não entra, e o alvo não sabe.
    if (N.pedeOFirewall(netrunner.rank)) {
      const passe = testeDeInterface(token, netrunner, { mod: body.mod }, mudancas);
      rolagens.push({ quem: token.nome, rotulo: 'Firewall de fábrica', rolagem: passe });
      if (!N.passouOFirewall(passe.total)) {
        const registro = cartaoDoNeuroport(state, viewer, color, { token, alvo, percebido: false, acao: 'firewall', titulo: 'Jack In', rolagens,
          frase: `${token.nome} não passou o firewall de fábrica do Neuroport de ${alvo.nome} (${passe.total} contra DV ${N.FIREWALL_DE_FABRICA.dv}), e ${alvo.nome} não percebe.`, resultado: 'falhou' });
        return { net: scene.id, registro, resultado: { firewall: passe.total, entrou: false } };
      }
    }
    const teste = testeDeInterface(token, netrunner, { mod: body.mod, sorte: body.sorte }, mudancas);
    if (Object.keys(mudancas).length) await ctx.writeSheet(campaignId, token, mudancas);
    rolagens.push({ quem: token.nome, rotulo: 'Jack In', rolagem: teste });
    const sabe = N.sabeDoJackIn((netrunnerDe(alvo) || {}).rank);
    let defesa = null;
    if (!sabe) {
      const will = ctx.ajuda.numerosDe(campaignId, alvo).stats.WILL || 0;
      const resistencia = ctx.ajuda.rolar([{ rotulo: 'WILL', valor: will }]);
      rolagens.push({ quem: alvo.nome, rotulo: 'Resistência', rolagem: resistencia });
      defesa = resistencia.total;
    }
    const percebido = sabe || N.percebeuOJackIn(teste.total, defesa);
    dados.ligacoes.push({ netrunner: token.id, alvo: alvo.id, nome: alvo.nome, percebido, passados: 0 });
    const conta = sabe ? `Jack In ${teste.total}` : `${teste.total} contra ${defesa}`;
    const frase = sabe ? `${token.nome} entrou no Neuroport de ${alvo.nome} (${conta}), mas ${alvo.nome} é netrunner e sempre sabe.`
      : percebido ? `${token.nome} entrou no Neuroport de ${alvo.nome} (${conta}), mas ${alvo.nome} percebeu.` : `${token.nome} entrou no Neuroport de ${alvo.nome} (${conta}) sem ser percebido.`;
    const { quantos, dv } = N.passwallsDoAlvo(neuroport.selfIce);
    const notas = [quantos ? `${quantos} Passwall${quantos > 1 ? 's' : ''} (DV ${dv}) antes dos quickhacks: o Breach.` : 'Sem Passwall: os quickhacks já valem.'];
    const registro = cartaoDoNeuroport(state, viewer, color, { token, alvo, percebido, acao: 'jackin', titulo: 'Jack In', rolagens, frase, notas, resultado: percebido ? 'falhou' : 'passou' });
    return { net: scene.id, tokens: Object.keys(mudancas).length > 0, registro, resultado: { total: teste.total, defesa, percebido } };
  } };
  // Jack Out: { token, alvo }, sai com segurança.
  operations['net.jackout'] = { run({ state, viewer, body, color }) {
    const { scene, token, alvo, ligacao } = ligacaoArg(state, viewer, body);
    const dados = neuroportDaCena(scene);
    dados.ligacoes = dados.ligacoes.filter(item => item !== ligacao);
    const registro = cartaoDoNeuroport(state, viewer, color, { token, alvo, percebido: ligacao.percebido, acao: 'jackout', titulo: 'Jack Out', rolagens: [], frase: `${token.nome} saiu do Neuroport de ${alvo.nome} (Jack Out).`, resultado: 'ok' });
    return { net: scene.id, registro };
  } };
  // Breach: { token, alvo, mod, sorte }, o próximo Passwall, contra a DV pelo número de Self-ICE; 1 Ação NET.
  operations['net.breach'] = { async run({ state, viewer, body, campaignId, color }) {
    const { scene, token, alvo, netrunner, ligacao } = ligacaoArg(state, viewer, body);
    const { quantos, dv } = N.passwallsDoAlvo((neuroportDoAlvo(alvo) || {}).selfIce);
    const antes = N.passwallsPassados(ligacao, quantos);
    if (antes >= quantos) throw fail(409, quantos ? `${token.nome} já passou os Passwalls de ${alvo.nome}.` : `${alvo.nome} não tem Passwall (nenhum Self-ICE).`);
    gastarAcaoNet(state, scene, token, netrunner, viewer);
    const mudancas = {};
    const teste = testeDeInterface(token, netrunner, { mod: body.mod, sorte: body.sorte, extras: N.bonusDosProgramas(netrunner, 'backdoor') }, mudancas);
    if (Object.keys(mudancas).length) await ctx.writeSheet(campaignId, token, mudancas);
    const passou = N.passouOPasswall(teste.total, dv);
    if (passou) ligacao.passados = antes + 1;
    const faltam = quantos - (passou ? antes + 1 : antes);
    const conta = `Breach ${teste.total} contra DV ${dv}`;
    const frase = passou ? `${token.nome} passou um Passwall de ${alvo.nome} (${conta}): ${faltam ? `falta${faltam > 1 ? 'm' : ''} ${faltam}` : 'o Neuroport está aberto aos quickhacks'}.`
      : `${token.nome} não passou o Passwall de ${alvo.nome} (${conta}).`;
    const registro = cartaoDoNeuroport(state, viewer, color, { token, alvo, percebido: false, acao: 'breach', titulo: 'Breach', rolagens: [{ quem: token.nome, rotulo: 'Breach', rolagem: teste }], frase, resultado: passou ? 'passou' : 'falhou' });
    return { net: scene.id, tokens: Object.keys(mudancas).length > 0, registro, resultado: { total: teste.total, passou, faltam } };
  } };
  // Quickhack: { token, alvo, quickhack (a chave), mod, sorte }. Com os Passwalls passados, um dos do Rank, contra a DV
  // dele; um por alvo por rodada de combate; o que deu certo alerta o alvo (menos o que não alerta). 1 Ação NET.
  operations['net.quickhack'] = { async run({ state, viewer, body, campaignId, color }) {
    const { scene, token, alvo, netrunner, ligacao } = ligacaoArg(state, viewer, body);
    const quickhack = N.quickhackDe(String(body.quickhack || ''));
    if (!quickhack) throw fail(400, 'Quickhack desconhecido.');
    if (!N.fazOQuickhack(netrunner.rank, quickhack)) throw fail(400, `O ${quickhack.nome} pede Interface Rank ${quickhack.rank} (${token.nome} tem ${netrunner.rank}).`);
    const { quantos } = N.passwallsDoAlvo((neuroportDoAlvo(alvo) || {}).selfIce);
    if (N.passwallsPassados(ligacao, quantos) < quantos) throw fail(409, `Passe antes os Passwalls de ${alvo.nome} (o Breach).`);
    const agora = agoraDe(state, scene, token);
    if (N.jaFezOQuickhack(ligacao.ultimo, agora)) throw fail(409, `Um quickhack por alvo por turno: ${token.nome} já tentou um em ${alvo.nome} nesta rodada.`);
    gastarAcaoNet(state, scene, token, netrunner, viewer);
    const mudancas = {};
    const teste = testeDeInterface(token, netrunner, { mod: body.mod, sorte: body.sorte }, mudancas);
    if (Object.keys(mudancas).length) await ctx.writeSheet(campaignId, token, mudancas);
    const passou = N.passouOQuickhack(teste.total, quickhack.dv);
    const alertou = passou && quickhack.alerta;
    if (agora) ligacao.ultimo = agora;
    if (alertou) ligacao.percebido = true;
    const sujos = new Map();
    const nota = passou ? efeitoDoQuickhack(state, scene, alvo, quickhack, sujos) : '';
    await gravarSujos(campaignId, sujos);
    // O alvo que morreu (o Synapse Burnout): as ligações nele caem.
    if (alvo.morto) for (const cartao of conferirNeuroport(state, scene, alvo)) ctx.broadcast(campaignId, { registro: cartao });
    const conta = `${teste.total} contra DV ${quickhack.dv}`;
    const frase = passou ? `${token.nome} fez o ${quickhack.nome} em ${alvo.nome} (${conta})${alertou ? `, e ${alvo.nome} percebeu` : ' sem alertar o alvo'}.`
      : `${token.nome} não conseguiu o ${quickhack.nome} em ${alvo.nome} (${conta}).`;
    const registro = cartaoDoNeuroport(state, viewer, color, { token, alvo, percebido: ligacao.percebido, acao: 'quickhack', titulo: quickhack.nome, rolagens: [{ quem: token.nome, rotulo: quickhack.nome, rolagem: teste }], frase, notas: nota ? [nota] : [], resultado: passou ? 'passou' : 'falhou' });
    return { net: scene.id, tokens: true, registro, resultado: { total: teste.total, passou, alertou } };
  } };

  // O firewall de fábrica (Interface 1 e 2), antes do Jack In e da conexão direta: falhando, não entra, e o alvo não sabe.
  // Devolve a rolagem, ou o cartão da falha.
  function firewallAntes(state, viewer, color, token, alvo, netrunner, mod, mudancas, rolagens) {
    if (!N.pedeOFirewall(netrunner.rank)) return null;
    const passe = testeDeInterface(token, netrunner, { mod }, mudancas);
    rolagens.push({ quem: token.nome, rotulo: 'Firewall de fábrica', rolagem: passe });
    if (N.passouOFirewall(passe.total)) return null;
    return cartaoDoNeuroport(state, viewer, color, { token, alvo, percebido: false, acao: 'firewall', titulo: 'Firewall de fábrica', rolagens,
      frase: `${token.nome} não passou o firewall de fábrica do Neuroport de ${alvo.nome} (${passe.total} contra DV ${N.FIREWALL_DE_FABRICA.dv}), e ${alvo.nome} não percebe.`, resultado: 'falhou' });
  }
  // Liga direto (o alvo inconsciente, agarrado ou que aceitou): os Passwalls passados; o alvo acordado sabe.
  function ligarDireto(state, viewer, color, scene, token, alvo, como) {
    const { quantos } = N.passwallsDoAlvo((neuroportDoAlvo(alvo) || {}).selfIce);
    const percebido = como !== 'inconsciente';
    neuroportDaCena(scene).ligacoes.push({ netrunner: token.id, alvo: alvo.id, nome: alvo.nome, percebido, passados: quantos, direta: true });
    const porque = { inconsciente: `${alvo.nome} está inconsciente e não percebe`, agarrado: `${alvo.nome} está agarrado e percebe`, aceitou: `${alvo.nome} aceitou` }[como];
    return cartaoDoNeuroport(state, viewer, color, { token, alvo, percebido, acao: 'direta', titulo: 'Conexão direta', rolagens: [],
      frase: `${token.nome} se ligou direto ao Neuroport de ${alvo.nome} pelo Personal Link (${porque}).`,
      notas: ['Conexão direta: uma Ação NET a mais por turno e os Passwalls passados; a mais de 2 m, ou com o cabo arrancado, cai à força.'], resultado: 'passou' });
  }
  // Conexão direta: { token, alvo, mod }. Pelo Personal Link, a até 2 m, sem rolar contra o alvo (o firewall de fábrica
  // vale); 1 Ação NET. Com o alvo inconsciente ou agarrado, liga; senão, pede ao dono do alvo (ao mestre, pelo NPC), que
  // aceita ou recusa (net.consentir). O personagem precisa do Neuroport (o Personal Link vem nele).
  operations['net.direta'] = { async run({ state, viewer, body, campaignId, color }) {
    const { scene, token, alvo, netrunner } = netrunnerEAlvo(state, viewer, body);
    if (token.tipo === 'pj' && token.cromo && !token.cromo.neuroport) throw fail(400, `${token.nome} não tem o Personal Link (vem no Neuroport).`);
    if (!neuroportDoAlvo(alvo)) throw fail(400, `${alvo.nome} não tem Neuroport: só dá para hackear quem tem.`);
    const dados = neuroportDaCena(scene);
    if (dados.ligacoes.some(item => item.netrunner === token.id && item.alvo === alvo.id)) throw fail(409, `${token.nome} já está no Neuroport de ${alvo.nome}.`);
    if ((dados.pedidos || []).some(item => item.netrunner === token.id && item.alvo === alvo.id)) throw fail(409, `${token.nome} já pediu a conexão direta a ${alvo.nome}: espere a resposta.`);
    if (alvo.morto) throw fail(400, `${alvo.nome} está morto: o Neuroport não responde.`);
    const bloqueio = (dados.bloqueios || {})[`${token.id}:${alvo.id}`];
    if (bloqueio && bloqueio > Date.now()) throw fail(409, `Depois do Jack Out inseguro, ${token.nome} só volta ao Neuroport de ${alvo.nome} em ${Math.ceil((bloqueio - Date.now()) / 60000)} min.`);
    const longe = ctx.ajuda.distancia(scene, token, alvo);
    if (longe > N.CONEXAO_DIRETA.alcance + 0.01) throw fail(400, `${alvo.nome} está longe demais para a conexão direta: ${longe} m (o cabo vai até ${N.CONEXAO_DIRETA.alcance} m).`);
    if (!AN.mesmo(scene, token, alvo)) throw fail(400, `${alvo.nome} está em outro andar: o cabo não passa.`);
    if (!ctx.enxerga(paredesDoAndar(scene, token), token, alvo)) throw fail(400, `Uma parede fica entre ${token.nome} e ${alvo.nome}: o cabo não passa.`);
    gastarAcaoNet(state, scene, token, netrunner, viewer);
    const mudancas = {};
    const rolagens = [];
    const falhou = firewallAntes(state, viewer, color, token, alvo, netrunner, body.mod, mudancas, rolagens);
    if (Object.keys(mudancas).length) await ctx.writeSheet(campaignId, token, mudancas);
    if (falhou) return { net: scene.id, registro: falhou, resultado: { entrou: false } };
    const como = N.comoADireta(alvo);
    if (como) return { net: scene.id, registro: ligarDireto(state, viewer, color, scene, token, alvo, como), resultado: { entrou: true, como } };
    // Acordado e solto: o dono do alvo (ou o mestre) responde.
    dados.pedidos = [...(dados.pedidos || []), { netrunner: token.id, alvo: alvo.id }];
    const registro = cartaoDoNeuroport(state, viewer, color, { token, alvo, percebido: true, acao: 'direta', titulo: 'Conexão direta', rolagens,
      frase: `${token.nome} quer se ligar direto ao Neuroport de ${alvo.nome} pelo Personal Link e espera a resposta.`, resultado: '' });
    return { net: scene.id, registro, resultado: { entrou: false, esperando: true } };
  } };
  // A resposta ao pedido da conexão direta: { token (o alvo), netrunner, aceitar }. O dono do alvo, ou o mestre.
  operations['net.consentir'] = { run({ state, viewer, body, color }) {
    const { scene, token: alvo } = ctx.tokenArg(state, viewer, body.token);
    if (!ctx.canControl(viewer, alvo)) throw fail(403, 'Esse token não é seu.');
    const dados = neuroportDaCena(scene);
    const pedido = (dados.pedidos || []).find(item => item.alvo === alvo.id && item.netrunner === String(body.netrunner || ''));
    if (!pedido) throw fail(404, 'Não há pedido de conexão direta para responder.');
    dados.pedidos = dados.pedidos.filter(item => item !== pedido);
    const token = scene.tokens.find(item => item.id === pedido.netrunner);
    if (!token) throw fail(404, 'O netrunner não está mais na cena.');
    if (!body.aceitar) {
      const registro = cartaoDoNeuroport(state, viewer, color, { token, alvo, percebido: true, acao: 'direta', titulo: 'Conexão direta', rolagens: [], frase: `${alvo.nome} não aceitou a conexão direta de ${token.nome}.`, resultado: 'falhou' });
      return { net: scene.id, registro, resultado: { aceitou: false } };
    }
    if (ctx.ajuda.distancia(scene, token, alvo) > N.CONEXAO_DIRETA.alcance + 0.01) throw fail(400, `${token.nome} se afastou: o cabo vai até ${N.CONEXAO_DIRETA.alcance} m.`);
    return { net: scene.id, registro: ligarDireto(state, viewer, color, scene, token, alvo, 'aceitou'), resultado: { aceitou: true } };
  } };
  // O netrunner que está no Neuroport do token (de quem pede): a ligação.
  function invasorArg(state, viewer, body) {
    const { scene, token: alvo } = ctx.tokenArg(state, viewer, body.token);
    if (!ctx.canControl(viewer, alvo)) throw fail(403, 'Esse token não é seu.');
    const ligacao = ((scene.neuroport && scene.neuroport.ligacoes) || []).find(item => item.alvo === alvo.id && item.netrunner === String(body.netrunner || ''));
    const token = ligacao && scene.tokens.find(item => item.id === ligacao.netrunner);
    if (!token) throw fail(404, `Esse netrunner não está no Neuroport de ${alvo.nome}.`);
    // Quem não percebeu não sabe que há alguém para tirar (o mestre sabe).
    if (!ligacao.percebido && !ctx.isGm(viewer)) throw fail(404, `Esse netrunner não está no Neuroport de ${alvo.nome}.`);
    if (alvo.morto || alvo.inconsciente) throw fail(400, `${alvo.nome} não está em condição de agir.`);
    return { scene, alvo, token, ligacao };
  }
  // Expulsar: { token (o alvo), netrunner, mod, sorte }. Uma Ação: WILL + Concentração + 1d10 contra a Interface + 1d10 do
  // netrunner, que o servidor rola; o empate é do netrunner. Expulso, cai (o Jack Out inseguro).
  operations['net.expulsar'] = { async run({ state, viewer, body, campaignId, color }) {
    const { scene, alvo, token, ligacao } = invasorArg(state, viewer, body);
    if (!ligacao.percebido) throw fail(409, `${alvo.nome} não percebeu ${token.nome}: só dá para expulsar quem se percebeu.`);
    const { rolar, penalidadesDe, gastarSorte, numerosDe } = ctx.ajuda;
    const mudancas = {};
    const base = numerosDe(campaignId, alvo).base('Concentration', 'WILL');
    const partes = [{ rotulo: base.rotulo, valor: base.valor }, ...penalidadesDe(alvo)];
    const ajuste = int(body.mod, -30, 30, 0);
    if (ajuste) partes.push({ rotulo: 'Modificador', valor: ajuste });
    const gasto = gastarSorte(alvo, body.sorte, mudancas);
    if (gasto) partes.push(gasto);
    const ataque = rolar(partes);
    if (Object.keys(mudancas).length) await ctx.writeSheet(campaignId, alvo, mudancas);
    const defesa = testeDeInterface(token, netrunnerDe(token) || { rank: 0 }, {}, {});
    const fora = N.expulsou(ataque.total, defesa.total);
    const conta = `${ataque.total} contra ${defesa.total}`;
    const rolagens = [{ quem: alvo.nome, rotulo: 'Expulsar', rolagem: ataque }, { quem: token.nome, rotulo: 'Interface', rolagem: defesa }];
    const frase = fora ? `${alvo.nome} expulsou ${token.nome} do Neuroport dele (${conta}).` : `${alvo.nome} não conseguiu expulsar ${token.nome} do Neuroport dele (${conta}).`;
    const registro = ctx.addEntry(state, {
      tipo: 'net', autor: ctx.authorOf(viewer, color), quem: alvo.nome, para: [...new Set([alvo.dono, token.dono].filter(Boolean))],
      net: { acao: 'expulsar', titulo: 'Expulsar do Neuroport', quem: alvo.nome, alvo: token.nome, rolagens, frase, notas: ['Expulsar custa uma Ação.'], resultado: fora ? 'passou' : 'falhou' }
    });
    if (fora) ctx.broadcast(campaignId, { registro: cairDoNeuroport(state, scene, ligacao, 'expulso') });
    return { net: scene.id, tokens: Object.keys(mudancas).length > 0, registro, resultado: { total: ataque.total, defesa: defesa.total, expulsou: fora } };
  } };
  // Arrancar o cabo: { token (o alvo), netrunner }. O netrunner ligado direto cai à força (o Jack Out inseguro).
  operations['net.cabo'] = { run({ state, viewer, body }) {
    const { scene, alvo, token, ligacao } = invasorArg(state, viewer, body);
    if (!ligacao.direta) throw fail(409, `${token.nome} não está ligado por cabo a ${alvo.nome}.`);
    const registro = cairDoNeuroport(state, scene, ligacao, `${alvo.nome} arrancou o cabo`);
    return { net: scene.id, registro };
  } };

  // ---------------- Os ganchos da mesa ----------------
  // O começo da vez de alguém no combate: o netrunner dela ganha as Ações NET de volta (mesa-net.js comecoDoTurno).
  function aoPassarAVez(state, campaignId = null) {
    const combat = state.combate;
    const scene = combat && state.cenas.find(item => item.id === combat.cena);
    const atual = combat && combat.ordem[combat.vez];
    if (!scene || !atual) return false;
    // O alvo do Neuroport que morreu no turno que acabou: as ligações nele caem.
    const caidas = conferirNeuroport(state, scene);
    if (caidas.length && campaignId) for (const cartao of caidas) ctx.broadcast(campaignId, { registro: cartao });
    let mudou = caidas.length > 0;
    for (const est of Object.values(runsDe(scene))) for (const corredor of est.corredores) if (corredor.token === atual.token) { N.comecoDoTurno(corredor); mudou = true; }
    return mudou;
  }
  // O token andou: fora do alcance do ponto, ou com uma parede no meio, cai da NET (desconexão insegura).
  function conferirAlcance(state, scene, token, campaignId = null) {
    // O Neuroport: o netrunner ou o alvo que andou para fora do alcance cai (Jack Out inseguro).
    for (const cartao of conferirNeuroport(state, scene, token)) if (campaignId) ctx.broadcast(campaignId, { registro: cartao });
    if (!token.netConexao) return false;
    const ponto = pontosDe(scene).find(item => item.id === token.netConexao.ponto);
    const est = ponto && runsDe(scene)[ponto.id];
    const corredor = est && est.corredores.find(item => item.token === token.id);
    if (!corredor) { delete token.netConexao; return true; }
    const longe = !AN.mesmo(scene, token, ponto) || ctx.distanciaAoPonto(scene, token, ponto) > N.alcanceDoPonto(ponto, netrunnerDe(token));
    if (!longe && !ctx.atravessa(paredesDoAndar(scene, token), token, ponto)) return false;
    const crua = (state.arquiteturas || []).find(arq => arq.id === ponto.arquitetura);
    const sujos = new Map();
    retirar(scene, ponto, est, N.lerArquitetura(crua || { andares: [] }), corredor, { inseguro: true, motivo: longe ? 'saiu do alcance' : 'uma parede no meio', sujos });
    if (campaignId) gravarSujos(campaignId, sujos).catch(error => console.error('Mesa: a ficha na NET', error));
    return true;
  }
  // O token saiu da cena: cai da NET, como na desconexão insegura (sem ninguém, as defesas reiniciam).
  function tirarToken(state, scene, tokenId, campaignId = null) {
    for (const ligacao of [...((scene.neuroport && scene.neuroport.ligacoes) || [])]) {
      if (ligacao.netrunner !== tokenId && ligacao.alvo !== tokenId) continue;
      const cartao = cairDoNeuroport(state, scene, ligacao, 'saiu da cena');
      if (campaignId) ctx.broadcast(campaignId, { registro: cartao });
    }
    for (const [id, est] of Object.entries(runsDe(scene))) {
      const corredor = est.corredores.find(item => item.token === tokenId);
      const ponto = pontosDe(scene).find(item => item.id === id);
      if (!corredor || !ponto) continue;
      const crua = (state.arquiteturas || []).find(arq => arq.id === ponto.arquitetura);
      const sujos = new Map();
      retirar(scene, ponto, est, N.lerArquitetura(crua || { andares: [] }), corredor, { inseguro: true, motivo: 'saiu da cena', sujos });
      if (campaignId) gravarSujos(campaignId, sujos).catch(error => console.error('Mesa: a ficha na NET', error));
    }
  }

  // ---------------- O que cada um vê ----------------
  // Os marcadores: o mestre, todos (com a configuração e quem está conectado); o jogador, os que vê (o oculto, só depois
  // do Scanner; a névoa e as paredes contam, como as notas) e o que tem um token dele conectado.
  function pontosFor(viewer, scene, state = null) {
    const gm = ctx.isGm(viewer);
    const runs = runsDe(scene);
    return pontosDe(scene).flatMap(ponto => {
      const est = runs[ponto.id];
      const corredores = est ? est.corredores : [];
      const meu = corredores.some(corredor => corredor.dono && corredor.dono === viewer.conta);
      if (!gm && !meu && ((ponto.oculto && !(ponto.revelados || []).includes(viewer.conta)) || !ctx.vePonto(viewer, scene, ponto))) return [];
      const base = { id: ponto.id, x: ponto.x, y: ponto.y, nome: ponto.nome, alcance: ponto.alcance, conectados: corredores.length, ...(meu ? { meu: true } : {}), ...(AN.varios(scene) ? { andar: AN.andarDe(scene, ponto) } : {}) };
      if (!gm) return [base];
      const crua = state && (state.arquiteturas || []).find(arq => arq.id === ponto.arquitetura);
      const controles = crua ? N.controlesDe(N.lerArquitetura(crua)) : [];
      return [{ ...base, ...ponto, conectados: corredores.map(corredor => corredor.nome), controles, ...(controles.length ? { objetos: N.objetosDaCena(scene) } : {}) }];
    });
  }
  // Os netruns: o mestre recebe cada ponto com estado (a arquitetura inteira, o que já foi feito, os netrunners); o jogador,
  // os pontos em que tem um token conectado (o mapa que eles acharam, os netrunners e o registro).
  function netFor(viewer, state, scene) {
    const gm = ctx.isGm(viewer);
    const nomes = nomeDaFicha(state);
    return Object.entries(runsDe(scene)).flatMap(([id, est]) => {
      const ponto = pontosDe(scene).find(item => item.id === id);
      const crua = ponto && (state.arquiteturas || []).find(arq => arq.id === ponto.arquitetura && arq.id === est.arquitetura);
      if (!crua) return [];
      const meus = est.corredores.filter(corredor => corredor.dono && corredor.dono === viewer.conta);
      if (!gm && !meus.length) return [];
      const arq = N.lerArquitetura({ ...crua, dv: Number(ponto.dv) || crua.dv });
      const corredores = est.corredores.map(corredor => {
        const token = scene.tokens.find(item => item.id === corredor.token);
        const reacao = (corredor.reacoes || [])[0];
        const daReacao = reacao && N.acharConteudo(arq, reacao.inimigo);
        const visivel = gm || meus.includes(corredor);
        const controles = visivel ? N.conteudosDoNo(arq, corredor.no).filter(conteudo => conteudo.tipo === 'controle' && est.feitos.includes(conteudo.chave)).map(conteudo => ({
          chave: conteudo.chave, nome: conteudo.nome || 'Nó de controle',
          ligacoes: N.ligacoesDo(ponto, conteudo.chave).map((ligacao, indice) => ({ indice, tipo: ligacao.tipo, nome: N.nomeDaLigacao(scene, ligacao), ...N.situacaoDaLigacao(scene, ligacao, est) }))
        })) : [];
        const extra = {
          ...(controles.length ? { controles } : {}),
          ...(visivel && corredor.virus ? { virus: corredor.virus.texto } : {}),
          ...(reacao ? { reacao: { tipo: reacao.tipo, inimigo: daReacao ? N.nomeDoInimigo(daReacao.conteudo, nomes) : 'inimigo', prazo: reacao.prazo || null, ...(reacao.ataque ? { ataque: reacao.ataque.total } : {}), ...(reacao.programa ? { programa: N.PROGRAMAS[reacao.programa].nome } : {}) } } : {}),
          ...(corredor.colado ? { colado: true } : {}),
          ...(N.penalidadeDoSkunk(arq, est, corredor) ? { skunk: N.penalidadeDoSkunk(arq, est, corredor) } : {}), slides: corredor.slides || 0, escapou: corredor.escapou || [],
          ...(gm ? { inimigos: N.inimigosQueAtacam(arq, est, corredor).map(conteudo => ({ chave: conteudo.chave, nome: N.nomeDoInimigo(conteudo, nomes) })) } : {})
        };
        return { ...extra, token: corredor.token, nome: corredor.nome, no: corredor.no, acoes: corredor.acoes, max: corredor.max, preso: corredor.preso, rastro: corredor.rastro, meu: gm || meus.includes(corredor), emCombate: Boolean(token && emCombate(state, scene, token)) };
      });
      const run = { ponto: id, nome: ponto.nome, arquitetura: arq.nome, dv: arq.dv, nos: N.vistaPublica(arq, est, nomes), corredores, log: est.log.slice(-30) };
      if (!gm) return [run];
      const completa = Object.values(arq.nos).map(no => ({ id: no.id, andar: no.andar, ramo: no.ramo, pai: no.pai, conteudos: no.conteudos.map(c => ({ ...c, nomeInimigo: N.ehInimigo(c) ? N.nomeDoInimigo(c, nomes) : '', rezAtual: N.rezDe(est, c), feito: est.feitos.includes(c.chave) || (N.ehInimigo(c) && !N.inimigoAtivo(est, c)) })) }));
      return [{ ...run, completa, vistos: est.vistos, mapa: est.mapa }];
    });
  }

  // O Neuroport de cada um: as ligações dos netrunners dele (o mestre vê todas), com os andares, os Passwalls e as Ações
  // NET da rodada; e os netrunners percebidos no Neuroport dos tokens dele.
  function neuroportFor(viewer, state, scene) {
    const gm = ctx.isGm(viewer);
    const dados = scene.neuroport || { ligacoes: [], acoes: {} };
    const doToken = id => scene.tokens.find(item => item.id === id);
    const meu = token => Boolean(token && (gm || (token.dono && token.dono === viewer.conta)));
    const ligacoes = [];
    const invasores = [];
    for (const ligacao of dados.ligacoes || []) {
      const token = doToken(ligacao.netrunner);
      const alvo = doToken(ligacao.alvo);
      if (!token || !alvo) continue;
      if (meu(token)) {
        const neuroport = neuroportDoAlvo(alvo) || { selfIce: 0 };
        const { quantos, dv } = N.passwallsDoAlvo(neuroport.selfIce);
        const agora = agoraDe(state, scene, token);
        ligacoes.push({ netrunner: token.id, alvo: alvo.id, nome: alvo.nome, percebido: Boolean(ligacao.percebido), passados: N.passwallsPassados(ligacao, quantos), quantos, dv, ...(ligacao.direta ? { direta: true } : {}),
          andares: N.andaresDoNeuroport({ blackIce: blackIceDoAlvo(alvo), selfIce: neuroport.selfIce }), jaFez: N.jaFezOQuickhack(ligacao.ultimo, agora) });
      }
      if ((gm || ligacao.percebido) && meu(alvo)) invasores.push({ netrunner: token.id, nome: token.nome, alvo: alvo.id, alvoNome: alvo.nome, ...(ligacao.direta ? { direta: true } : {}), ...(gm && !ligacao.percebido ? { escondido: true } : {}) });
    }
    // Os pedidos de conexão direta ao dono do alvo (o do NPC, ao mestre).
    const pedidos = (dados.pedidos || []).map(pedido => ({ pedido, token: doToken(pedido.netrunner), alvo: doToken(pedido.alvo) }))
      .filter(item => item.token && item.alvo && meu(item.alvo)).map(item => ({ netrunner: item.token.id, nome: item.token.nome, alvo: item.alvo.id, alvoNome: item.alvo.nome }));
    const acoes = {};
    for (const token of scene.tokens) {
      const netrunner = meu(token) && netrunnerDe(token);
      const agora = netrunner && netrunner.rank ? agoraDe(state, scene, token) : null;
      if (agora) acoes[token.id] = { usadas: N.acoesNetNaRodada(dados.acoes && dados.acoes[token.id], agora), max: maxAcoesNet(scene, token, netrunner) };
    }
    return { ligacoes, invasores, pedidos, acoes };
  }
  return { operations, arquiteturasFor, netrunnerDaFicha, netrunnerDoNpc, netrunnerDe, importarPontos, aoPassarAVez, conferirAlcance, tirarToken, pontosFor, netFor, neuroportFor };
};

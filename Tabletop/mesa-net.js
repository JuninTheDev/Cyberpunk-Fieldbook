// A NET na mesa da wiki (M13): a arquitetura (RED p. 209–211; o netarch do CORE, com os demônios e os netrunners inimigos
// do NET Architect do Foundry), os números do Black ICE e dos demônios (RED p. 204–212, os da wiki: o teste confere) e as
// tabelas de andares do CORE (internal/net-rolltables, as mesmas que o sistema do Foundry 14 tira dele). Sem rede nem
// arquivo: vai para o servidor, para o navegador (o editor e o mapa da arquitetura) e para os testes.
//
// A arquitetura é uma lista de linhas, uma por conteúdo, como a do sistema do Foundry 14: { andar (1 a 18), ramo (a a h),
// tipo, dv, ice, demonio, npc, nome, descricao }. O andar 1 do ramo A sai do ponto de acesso (a entrada); um ramo novo sai
// do andar de cima do ramo à esquerda, como o CORE desenha a cena da arquitetura.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MesaNet = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  const ENTRADA = 'entrada';
  const RAMOS = 'abcdefgh';
  const ANDAR_MAX = 18;
  const MAX_LINHAS = 120;
  // O que pode haver num andar, com o nome da wiki ("Montando uma arquitetura").
  const TIPOS_DE_ANDAR = { senha: 'Senha', arquivo: 'Arquivo', controle: 'Nó de controle', ice: 'Black ICE', demonio: 'Demônio', netrunner: 'Netrunner inimigo', vazio: 'Andar vazio' };
  // Os que têm DV, a do teste da habilidade: a senha (Breach), o arquivo (Eye-Dee) e o nó de controle (Control).
  const COM_DV = ['senha', 'arquivo', 'controle'];
  // A DV da arquitetura no RED: 6 (básica), 8 (padrão), 10 (incomum), 12 (avançada). Sem DV nos andares, básica.
  const DV_SEM_ANDARES = 6;
  const DIFICULDADES = { basica: 'Básica', padrao: 'Padrão', incomum: 'Incomum', avancada: 'Avançada' };

  // ---------------- O Black ICE e os demônios (a wiki, "Black ICE" e "Demônios") ----------------
  // dano: a rolagem do efeito (no cérebro, ou na REZ de um programa no anti-programa); vazio quando o efeito não tem dano.
  const BLACK_ICE = {
    asp: { nome: 'Asp', classe: 'Anti-pessoal', per: 4, spd: 6, atk: 2, def: 2, rez: 15, dano: '', efeito: 'Destrói um programa aleatório do deck.' },
    giant: { nome: 'Giant', classe: 'Anti-pessoal', per: 2, spd: 2, atk: 8, def: 4, rez: 25, dano: '3d6', efeito: '3d6 no cérebro e desconexão insegura (sofre os outros Black ICE ativos).' },
    hellhound: { nome: 'Hellhound', classe: 'Anti-pessoal', per: 6, spd: 6, atk: 6, def: 2, rez: 20, dano: '2d6', efeito: '2d6 no cérebro; deck e roupa pegam fogo (2 no HP por turno).' },
    kraken: { nome: 'Kraken', classe: 'Anti-pessoal', per: 6, spd: 2, atk: 8, def: 4, rez: 30, dano: '3d6', efeito: '3d6 no cérebro; até o fim do próximo turno, não avança nem desconecta com segurança.' },
    liche: { nome: 'Liche', classe: 'Anti-pessoal', per: 8, spd: 2, atk: 6, def: 2, rez: 25, dano: '', efeito: '−1d6 em INT, REF e DEX por 1 hora.' },
    raven: { nome: 'Raven', classe: 'Anti-pessoal', per: 6, spd: 4, atk: 4, def: 2, rez: 15, dano: '1d6', efeito: 'Desativa um programa defensor aleatório e causa 1d6 no cérebro.' },
    scorpion: { nome: 'Scorpion', classe: 'Anti-pessoal', per: 2, spd: 6, atk: 2, def: 2, rez: 15, dano: '', efeito: '−1d6 no MOVE por 1 hora.' },
    skunk: { nome: 'Skunk', classe: 'Anti-pessoal', per: 2, spd: 4, atk: 4, def: 2, rez: 10, dano: '', efeito: '−2 em Slide até ser desativado (acumula entre Skunks).' },
    wisp: { nome: 'Wisp', classe: 'Anti-pessoal', per: 4, spd: 4, atk: 4, def: 2, rez: 15, dano: '1d6', efeito: '1d6 no cérebro e −1 Ação NET no próximo turno (mínimo 2).' },
    dragon: { nome: 'Dragon', classe: 'Anti-programa', per: 6, spd: 4, atk: 6, def: 6, rez: 30, dano: '6d6', efeito: '6d6 na REZ de um programa; se desativar, destrói.' },
    killer: { nome: 'Killer', classe: 'Anti-programa', per: 4, spd: 8, atk: 6, def: 2, rez: 20, dano: '4d6', efeito: '4d6 na REZ de um programa; se desativar, destrói.' },
    sabertooth: { nome: 'Sabertooth', classe: 'Anti-programa', per: 8, spd: 6, atk: 6, def: 2, rez: 25, dano: '6d6', efeito: '6d6 na REZ de um programa; se desativar, destrói.' }
  };
  // O Black ICE sem modelo escolhido: o mestre ajusta a REZ na mesa.
  const ICE_GENERICO = { nome: 'Black ICE', classe: 'Anti-pessoal', per: 4, spd: 4, atk: 4, def: 2, rez: 15, dano: '1d6', efeito: '1d6 no cérebro (o Black ICE sem modelo: o mestre ajusta).' };
  const iceDe = id => (id && Object.hasOwn(BLACK_ICE, id) ? BLACK_ICE[id] : ICE_GENERICO);
  // Os demônios: o Black ICE inteligente. Sempre vencem a velocidade, a senha não os para, não têm PER, SPD nem DEF
  // (defendem com Interface + 1d10, então não há Slide) e só usam Zap e Control.
  const DEMONIOS = {
    imp: { nome: 'Imp', rez: 15, interface: 3, acoes: 2, combate: 14 },
    efreet: { nome: 'Efreet', rez: 25, interface: 4, acoes: 3, combate: 14 },
    balron: { nome: 'Balron', rez: 30, interface: 7, acoes: 4, combate: 14 }
  };
  const demonioDe = id => (id && Object.hasOwn(DEMONIOS, id) ? DEMONIOS[id] : DEMONIOS.imp);

  // ---------------- As tabelas de andares do CORE ----------------
  // Cada resultado: "Hellhound ×2, Liche" (um Black ICE por linha no mesmo andar), "Senha DV 8", "Arquivo DV 6" ou "Nó de
  // controle DV 10". O lobby (os 2 primeiros andares) é 1d6; as outras, 3d6.
  const POR_NOME = Object.fromEntries(Object.entries(BLACK_ICE).map(([id, ice]) => [ice.nome, id]));
  function conteudosDoRotulo(rotulo) {
    return rotulo.split(', ').flatMap(parte => {
      const dv = parte.match(/^(Senha|Arquivo|Nó de controle) DV (\d+)$/);
      if (dv) return [{ tipo: { Senha: 'senha', Arquivo: 'arquivo', 'Nó de controle': 'controle' }[dv[1]], dv: Number(dv[2]) }];
      const [nome, vezes] = parte.split(' ×');
      return Array.from({ length: Number(vezes) || 1 }, () => ({ tipo: 'ice', ice: POR_NOME[nome] }));
    });
  }
  const tabela = (formula, linhas) => ({
    formula,
    resultados: linhas.split(' | ').map(linha => { const [n, rotulo] = linha.split(/:(.*)/); return { min: Number(n), max: Number(n), rotulo, conteudos: conteudosDoRotulo(rotulo) }; })
  });
  const TABELAS = {
    lobby: tabela('1d6', '1:Arquivo DV 6 | 2:Senha DV 6 | 3:Senha DV 8 | 4:Skunk | 5:Wisp | 6:Killer'),
    basica: tabela('3d6', '3:Hellhound | 4:Sabertooth | 5:Raven ×2 | 6:Hellhound | 7:Wisp | 8:Raven | 9:Senha DV 6 | 10:Arquivo DV 6 | 11:Nó de controle DV 6 | 12:Senha DV 6 | 13:Skunk | 14:Asp | 15:Scorpion | 16:Killer, Skunk | 17:Wisp ×3 | 18:Liche'),
    padrao: tabela('3d6', '3:Hellhound ×2 | 4:Hellhound, Killer | 5:Skunk ×2 | 6:Sabertooth | 7:Scorpion | 8:Hellhound | 9:Senha DV 8 | 10:Arquivo DV 8 | 11:Nó de controle DV 8 | 12:Senha DV 8 | 13:Asp | 14:Killer | 15:Liche | 16:Asp | 17:Raven ×3 | 18:Liche, Raven'),
    incomum: tabela('3d6', '3:Kraken | 4:Hellhound, Scorpion | 5:Hellhound, Killer | 6:Raven ×2 | 7:Sabertooth | 8:Hellhound | 9:Senha DV 10 | 10:Arquivo DV 10 | 11:Nó de controle DV 10 | 12:Senha DV 10 | 13:Killer | 14:Liche | 15:Dragon | 16:Asp, Raven | 17:Dragon, Wisp | 18:Giant'),
    avancada: tabela('3d6', '3:Hellhound ×3 | 4:Asp ×2 | 5:Hellhound, Liche | 6:Wisp ×3 | 7:Hellhound, Sabertooth | 8:Kraken | 9:Senha DV 12 | 10:Arquivo DV 12 | 11:Nó de controle DV 12 | 12:Senha DV 12 | 13:Giant | 14:Dragon | 15:Killer, Scorpion | 16:Kraken | 17:Raven, Wisp, Hellhound | 18:Dragon ×2')
  };

  // ---------------- A arquitetura ----------------
  const int = (valor, min, max, padrao) => { const n = Math.round(Number(valor)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao; };
  const texto = (valor, max) => String(valor ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, max);
  // Uma linha conferida (o que vem do editor, da importação ou da geração). O DV: 4 a 20 na senha, no arquivo e no nó; o
  // Black ICE e o demônio pelo modelo da wiki; o netrunner inimigo pela ficha de NPC (npc: o id dela na mesa).
  function limparLinha(linha = {}) {
    const tipo = Object.hasOwn(TIPOS_DE_ANDAR, linha.tipo) ? linha.tipo : 'vazio';
    const ramo = String(linha.ramo || 'a').toLowerCase();
    return {
      andar: int(linha.andar, 1, ANDAR_MAX, 1), ramo: ramo.length === 1 && RAMOS.includes(ramo) ? ramo : 'a', tipo,
      dv: COM_DV.includes(tipo) ? int(linha.dv, 4, 20, DV_SEM_ANDARES) : 0,
      ice: tipo === 'ice' && Object.hasOwn(BLACK_ICE, linha.ice) ? linha.ice : '',
      demonio: tipo === 'demonio' ? (Object.hasOwn(DEMONIOS, linha.demonio) ? linha.demonio : 'imp') : '',
      npc: tipo === 'netrunner' ? texto(linha.npc, 60) : '',
      nome: texto(linha.nome, 60), descricao: texto(linha.descricao, 500)
    };
  }
  const limparAndares = andares => (Array.isArray(andares) ? andares : []).slice(0, MAX_LINHAS).map(limparLinha);

  // Os nós ({ id: "3b", andar, ramo, conteudos, pai }), os filhos de cada nó, o tamanho do mapa e a DV da arquitetura: a
  // dela (dv > 0) ou a maior dos andares. A chave de cada conteúdo ("3b.0") é a ordem dele no andar.
  function lerArquitetura({ nome = '', andares = [], dv = 0 } = {}) {
    const nos = {};
    const noEm = (andar, ramo) => {
      const id = `${andar}${ramo}`;
      return nos[id] || (nos[id] = { id, andar, ramo, conteudos: [] });
    };
    const ordenadas = limparAndares(andares).map((linha, indice) => ({ ...linha, indice }))
      .sort((a, b) => a.andar - b.andar || a.ramo.localeCompare(b.ramo) || a.indice - b.indice);
    for (const linha of ordenadas) {
      const no = noEm(linha.andar, linha.ramo);
      no.conteudos.push({ chave: `${no.id}.${no.conteudos.length}`, indice: linha.indice, tipo: linha.tipo, dv: linha.dv || null, ice: linha.ice || null, demonio: linha.demonio || null, npc: linha.npc || null, nome: linha.nome, descricao: linha.descricao });
    }
    const lista = Object.values(nos);
    for (const no of lista) no.pai = paiDe(no, nos, lista);
    const filhos = {};
    for (const no of lista) (filhos[no.pai] || (filhos[no.pai] = [])).push(no.id);
    for (const ids of Object.values(filhos)) ids.sort((a, b) => nos[a].ramo.localeCompare(nos[b].ramo) || nos[a].andar - nos[b].andar);
    const dvs = lista.flatMap(no => no.conteudos.map(conteudo => conteudo.dv)).filter(Boolean);
    return {
      nome, nos, filhos,
      dv: Number(dv) > 0 ? Number(dv) : dvs.length ? Math.max(...dvs) : DV_SEM_ANDARES,
      colunas: Math.max(1, ...lista.map(no => RAMOS.indexOf(no.ramo) + 1)),
      andares: Math.max(0, ...lista.map(no => no.andar))
    };
  }
  // O pai de um nó: o andar de cima no mesmo ramo; senão, o andar de cima do ramo à esquerda mais próximo; senão (um buraco
  // na numeração), o andar mais fundo acima dele, de preferência no mesmo ramo.
  function paiDe(no, nos, lista) {
    if (no.andar === 1) return ENTRADA;
    const acima = nos[`${no.andar - 1}${no.ramo}`];
    if (acima) return acima.id;
    for (let i = RAMOS.indexOf(no.ramo) - 1; i >= 0; i--) {
      const outro = nos[`${no.andar - 1}${RAMOS[i]}`];
      if (outro) return outro.id;
    }
    const candidatos = lista.filter(outro => outro.andar < no.andar && outro.ramo <= no.ramo)
      .sort((a, b) => (b.ramo === no.ramo) - (a.ramo === no.ramo) || b.andar - a.andar || b.ramo.localeCompare(a.ramo));
    return candidatos.length ? candidatos[0].id : ENTRADA;
  }
  const filhosDe = (arq, id) => arq.filhos[id] || [];
  const paiDoNo = (arq, id) => (id === ENTRADA ? null : (arq.nos[id] || {}).pai || null);
  const vizinhos = (arq, id) => [paiDoNo(arq, id), ...filhosDe(arq, id)].filter(Boolean);
  // O andar mais fundo de um ramo (onde o Virus pode ficar).
  const ehFundo = (arq, id) => id !== ENTRADA && Boolean(arq.nos[id]) && !filhosDe(arq, id).length;
  // Pathfinder (RED p. 199): revela tantos andares quanto o resultado, a partir de onde o netrunner está, descendo em
  // largura; um andar com uma DV maior que o resultado aparece, mas o que vem depois dele não.
  function revelarPathfinder(arq, origem, total) {
    const revelados = [];
    const fila = [...filhosDe(arq, origem)];
    while (fila.length && revelados.length < total) {
      const id = fila.shift();
      revelados.push(id);
      if (!arq.nos[id].conteudos.some(conteudo => conteudo.dv && conteudo.dv > total)) fila.push(...filhosDe(arq, id));
    }
    return revelados;
  }

  // A geração pelas tabelas (RED p. 210–211; o _netarchGenerateFromTables do CORE, como o sistema do Foundry 14): 3d6
  // andares; o 1d10 de novo enquanto der 7 ou mais, um ramo a mais a cada vez (até o H); os 2 primeiros andares pelo lobby
  // (1d6) e os outros pela tabela da dificuldade (3d6), sem repetir um resultado, menos os de arquivo e de nó de controle.
  // O ramo novo começa no andar 3 (o seguinte no 4...) quando o andar passa do total dividido pelos ramos que faltam mais
  // um, e nunca no último resultado. rolar(formula): o total ("3d6", "1d10").
  function gerarAndares({ dificuldade, rolar }) {
    if (!Object.hasOwn(DIFICULDADES, dificuldade)) throw new Error('Dificuldade desconhecida.');
    const total = rolar('3d6');
    let ramosAMais = 0;
    while (ramosAMais < RAMOS.length - 1 && rolar('1d10') >= 7) ramosAMais += 1;
    const sortear = (id, quantos) => {
      const t = TABELAS[id];
      const saidos = [];
      const vistos = new Set();
      for (let tentativa = 0; saidos.length < quantos && tentativa < 1000; tentativa++) {
        const rolagem = rolar(t.formula);
        const resultado = t.resultados.find(r => rolagem >= r.min && rolagem <= r.max);
        if (!resultado || vistos.has(rolagem)) continue;
        if (!resultado.conteudos.every(c => c.tipo === 'arquivo' || c.tipo === 'controle')) vistos.add(rolagem);
        saidos.push({ id, rolagem, resultado });
      }
      return saidos;
    };
    const resultados = [...sortear('lobby', 2), ...sortear(dificuldade, total - 2)];
    const andares = [];
    let andar = 1;
    let inicioDoRamo = 3;
    let ramo = 0;
    let faltam = ramosAMais;
    resultados.forEach(({ id, rolagem, resultado }, indice) => {
      if (faltam > 0 && andar > inicioDoRamo && andar > total / (faltam + 1) && indice !== total - 1) {
        andar = inicioDoRamo;
        inicioDoRamo += 1;
        ramo += 1;
        faltam -= 1;
      }
      const descricao = `${id === 'lobby' ? 'Lobby' : DIFICULDADES[id]}, ${rolagem}: ${resultado.rotulo}`;
      for (const conteudo of resultado.conteudos) andares.push(limparLinha({ andar, ramo: RAMOS[ramo], tipo: conteudo.tipo, dv: conteudo.dv, ice: conteudo.ice, descricao }));
      andar += 1;
    });
    return { andares, total, ramosAMais };
  }

  // ---------------- O editor (a grade de andares) ----------------
  // A linha nova: o andar seguinte ao mais fundo do ramo A (ou o 1), uma senha DV 6.
  function novaLinha(andares = []) {
    const doRamoA = andares.filter(linha => (linha.ramo || 'a') === 'a').map(linha => Number(linha.andar) || 0);
    return limparLinha({ andar: Math.min(ANDAR_MAX, (doRamoA.length ? Math.max(...doRamoA) : 0) + 1), ramo: 'a', tipo: 'senha', dv: DV_SEM_ANDARES });
  }
  // A posição na grade ("3b": o andar e o ramo), só dentro da arquitetura.
  function lerPosicao(posicao) {
    const t = String(posicao ?? '');
    const andar = Number(t.slice(0, -1));
    const ramo = t.slice(-1);
    return Number.isInteger(andar) && andar >= 1 && andar <= ANDAR_MAX && ramo && RAMOS.includes(ramo) ? { andar, ramo } : null;
  }
  const naPosicao = (linha, { andar, ramo }) => Number(linha.andar) === andar && (linha.ramo || 'a') === ramo;
  // Arrastar um andar: todas as linhas dele vão para a posição nova; em cima de outro andar, os dois trocam.
  function moverAndar(andares, de, para) {
    const origem = lerPosicao(de);
    const destino = lerPosicao(para);
    if (!origem || !destino || de === para || !andares.some(linha => naPosicao(linha, origem))) return andares;
    return andares.map(linha => (naPosicao(linha, origem) ? { ...linha, ...destino } : naPosicao(linha, destino) ? { ...linha, ...origem } : linha));
  }
  // O "+" de uma célula vazia: o andar novo ali, com uma senha DV 6.
  function criarAndar(andares, posicao) {
    const lugar = lerPosicao(posicao);
    if (!lugar || andares.some(linha => naPosicao(linha, lugar))) return andares;
    return [...andares, { ...novaLinha(andares), ...lugar }];
  }

  // ---------------- Os exemplos (os do NET Architect do Foundry) ----------------
  const linha = (andar, ramo, tipo, extra = {}) => limparLinha({ andar, ramo, tipo, ...extra });
  const EXEMPLOS = [
    { nome: 'Armazém da TLB (exemplo do livro)', descricao: 'O exemplo do livro-base (RED p. 218): quatro andares, 13.500eb.', andares: [
      linha(1, 'a', 'ice', { ice: 'hellhound' }), linha(1, 'a', 'ice', { ice: 'killer' }), linha(2, 'a', 'senha', { dv: 8 }), linha(3, 'a', 'ice', { ice: 'hellhound' }),
      linha(4, 'a', 'controle', { dv: 8, descricao: 'Torreta automática do armazém (e as câmeras do pátio).' })
    ] },
    { nome: 'Apartamento de um fixer', descricao: 'Arquitetura básica de uma casa: senha, a agenda do fixer e as câmeras.', andares: [
      linha(1, 'a', 'senha', { dv: 6 }), linha(2, 'a', 'arquivo', { dv: 6, descricao: 'Agenda de contatos: três clientes em Watson e um encontro marcado no Afterlife amanhã.' }),
      linha(3, 'a', 'controle', { dv: 6, descricao: 'Câmeras do corredor e a fechadura da porta.' })
    ] },
    { nome: 'Clínica de ripperdoc (ramificada)', descricao: 'Dois ramos: o administrativo (A) e o centro cirúrgico (B), que sai do andar 2.', andares: [
      linha(1, 'a', 'senha', { dv: 8 }), linha(2, 'a', 'ice', { ice: 'wisp' }), linha(3, 'a', 'arquivo', { dv: 8, descricao: 'Prontuários: quem instalou o quê nos últimos seis meses.' }),
      linha(4, 'a', 'ice', { ice: 'killer' }), linha(5, 'a', 'arquivo', { dv: 10, descricao: 'Lista de clientes com cyberware ilegal, com os pagamentos em dinheiro vivo.' }),
      linha(3, 'b', 'controle', { dv: 8, descricao: 'Portas do centro cirúrgico e o elevador de serviço.' }), linha(4, 'b', 'senha', { dv: 10 }),
      linha(5, 'b', 'controle', { dv: 10, descricao: 'Os dois drones de segurança da clínica.' })
    ] }
  ];

  // ---------------- O netrunner ----------------
  // As Ações NET por turno pelo rank de Interface (RED p. 197).
  const acoesPorRank = rank => (rank >= 10 ? 5 : rank >= 7 ? 4 : rank >= 4 ? 3 : 2);
  // Os programas do RED (a wiki, "Programas": o ATK, a DEF e a REZ dela; o dano do texto; o catálogo da loja só tem a
  // classe), pela chave do catálogo (core_programs:<chave>). bonus: a habilidade que o booster soma; dano: na REZ do Black
  // ICE (ice), na de um programa (programa) ou no cérebro; reduz: o que o Armor tira do dano no cérebro.
  const PROGRAMAS = {
    eraser: { nome: 'Eraser', classe: 'booster', atk: 0, def: 0, rez: 7, bonus: { cloak: 2 } },
    'see-ya': { nome: 'See Ya', classe: 'booster', atk: 0, def: 0, rez: 7, bonus: { pathfinder: 2 } },
    'speedy-gonzalvez': { nome: 'Speedy Gonzalvez', classe: 'booster', atk: 0, def: 0, rez: 7, bonus: { velocidade: 2 } },
    worm: { nome: 'Worm', classe: 'booster', atk: 0, def: 0, rez: 7, bonus: { backdoor: 2 } },
    armor: { nome: 'Armor', classe: 'defender', atk: 0, def: 0, rez: 7, reduz: 4 },
    flak: { nome: 'Flak', classe: 'defender', atk: 0, def: 0, rez: 7 },
    shield: { nome: 'Shield', classe: 'defender', atk: 0, def: 0, rez: 7 },
    banhammer: { nome: 'Banhammer', classe: 'antiprogramattacker', atk: 1, def: 0, rez: 0, dano: { programa: '3d6', ice: '2d6' } },
    sword: { nome: 'Sword', classe: 'antiprogramattacker', atk: 1, def: 0, rez: 0, dano: { programa: '2d6', ice: '3d6' } },
    deckkrash: { nome: 'DeckKRASH', classe: 'antipersonnelattacker', atk: 0, def: 0, rez: 0 },
    hellbolt: { nome: 'Hellbolt', classe: 'antipersonnelattacker', atk: 2, def: 0, rez: 0, dano: { cerebro: '2d6' }, fogo: true },
    nervescrub: { nome: 'Nervescrub', classe: 'antipersonnelattacker', atk: 0, def: 0, rez: 0 },
    'poison-flatline': { nome: 'Poison Flatline', classe: 'antipersonnelattacker', atk: 0, def: 0, rez: 0 },
    superglue: { nome: 'Superglue', classe: 'antipersonnelattacker', atk: 2, def: 0, rez: 0 },
    vrizzbolt: { nome: 'Vrizzbolt', classe: 'antipersonnelattacker', atk: 1, def: 0, rez: 0, dano: { cerebro: '1d6' }, menosAcoes: true }
  };
  const CLASSES_DE_PROGRAMA = { booster: 'Booster', defender: 'Defensor', antiprogramattacker: 'Ataque anti-programa', antipersonnelattacker: 'Ataque anti-pessoal' };
  const chaveDoNome = nome => String(nome || '').toLowerCase().replace(/\(.*\)/, '').trim().replace(/\s+/g, '-');
  // O programa pelo catálogo da loja ou pelo nome (o do Foundry); null: um programa que a mesa não conhece.
  function programaDe({ catalogo = '', nome = '' } = {}) {
    const chave = String(catalogo).startsWith('core_programs:') ? String(catalogo).slice('core_programs:'.length) : chaveDoNome(nome);
    return Object.hasOwn(PROGRAMAS, chave) ? { chave, ...PROGRAMAS[chave] } : null;
  }
  // O hardware do deck que a NET olha (o catálogo do CORE ou o nome): o Range Upgrade (+2 m no alcance), o Insulated
  // Wiring (o deck não pega fogo), a KRASH Barrier (imune ao que força a desconexão) e a Backup Drive (salva o programa que
  // seria destruído).
  const HARDWARE = { rangeUpgrade: ['core_upgrades:range-upgrade', 'Range Upgrade'], isolado: ['core_upgrades:insulated-wiring', 'Insulated Wiring'], krash: ['core_upgrades:krash-barrier', 'KRASH Barrier'], backup: ['core_upgrades:backup-drive', 'Backup Drive'] };
  const hardwareDe = lista => Object.fromEntries(Object.entries(HARDWARE).map(([chave, [catalogo, nome]]) => [chave, lista.some(item => item.catalogo === catalogo || item.nome === nome)]));

  // ---------------- O netrun (a wiki, "Netrunning", RED p. 197–201; o NET Architect e as regras da NET do Foundry 14) ----------------
  // As habilidades de Interface na arquitetura, com o alvo de cada uma: a arquitetura inteira, o andar mais fundo (o
  // Virus), o que há no andar (a senha, o arquivo, o nó de controle) ou o inimigo dele (o Zap em qualquer um; o Slide, só
  // no Black ICE). O Scanner é fora da NET.
  const HABILIDADES = {
    pathfinder: { nome: 'Pathfinder', alvo: 'arquitetura', texto: 'Revela os andares abaixo, tantos quanto o resultado; uma DV maior que o resultado segura o que vem depois.' },
    backdoor: { nome: 'Breach', alvo: 'senha', texto: 'Quebra a senha deste andar (contra a DV dela). É o Backdoor do RED.' },
    eyedee: { nome: 'Eye-Dee', alvo: 'arquivo', texto: 'Identifica e copia o arquivo deste andar (contra a DV dele).' },
    control: { nome: 'Control', alvo: 'controle', texto: 'Toma o nó de controle deste andar (contra a DV dele).' },
    cloak: { nome: 'Cloak', alvo: 'arquitetura', texto: 'Esconde os rastros: o resultado vira a DV para achá-los.' },
    virus: { nome: 'Virus', alvo: 'fundo', texto: 'Deixa um vírus no andar mais fundo (contra a DV da arquitetura).' },
    zap: { nome: 'Zap', alvo: 'inimigo', texto: 'Ataca o inimigo do andar: 1d6, se passar da defesa dele.' },
    slide: { nome: 'Slide', alvo: 'ice', texto: 'Escapa do Black ICE do andar (contra a PER dele).' }
  };
  // O ponto de acesso (o marcador no mapa): o alcance (RED: 6 m; o Range Upgrade, mais 2), a DV (0: a da arquitetura), os
  // requisitos (o deck equipado e a Interface mínima), oculto (até o Scanner achar) e se as defesas reiniciam sem ninguém.
  const PONTO_PADRAO = { nome: 'Ponto de acesso', arquitetura: '', alcance: 6, dv: 0, exigeDeck: true, rankMinimo: 1, oculto: false, dvScanner: 10, reiniciar: true };
  const RANGE_UPGRADE = 2;
  const alcanceDoPonto = (ponto, netrunner = null) => (Number(ponto.alcance) > 0 ? Number(ponto.alcance) : 2) + (netrunner && netrunner.rangeUpgrade ? RANGE_UPGRADE : 0);
  // O que falta ao netrunner para conectar aqui (o mestre conecta assim mesmo).
  function faltasPara(ponto, netrunner) {
    const faltas = [];
    if (ponto.exigeDeck !== false && !(netrunner && netrunner.deck)) faltas.push('um cyberdeck equipado');
    const minimo = Number(ponto.rankMinimo) || 0;
    const rank = netrunner ? netrunner.rank : 0;
    if (minimo > 0 && rank < minimo) faltas.push(`Interface ${minimo} (tem ${rank})`);
    return faltas;
  }

  // O estado do netrun num ponto: os andares vistos, os conteúdos feitos (a senha quebrada, o arquivo copiado, o nó
  // tomado), a REZ que sobrou de cada inimigo (ices), os netrunners inimigos que caíram (fora), o mapa todo revelado, os
  // corredores (os netrunners conectados) e o registro. assinatura: a arquitetura de quando começou (mudou, recomeça).
  const assinaturaDe = arquitetura => JSON.stringify([limparAndares(arquitetura.andares), Number(arquitetura.dv) || 0]);
  const estadoNovo = arquitetura => ({ arquitetura: arquitetura.id, assinatura: assinaturaDe(arquitetura), vistos: [], feitos: [], ices: [], fora: [], mapa: false, corredores: [], log: [] });
  // O corredor (o netrunner na NET): onde está, as Ações NET gastas no turno e o máximo, quem ele encontrou no andar
  // (engajado), de quem escapou com o Slide, os Skunks que o acertaram, o rastro do Cloak e as prisões do turno.
  const novoCorredor = ({ token, nome, dono = null, rank }) => ({ token, nome, dono, no: ENTRADA, acoes: 0, max: acoesPorRank(rank), engajado: [], escapou: [], skunks: [], rastro: null, programasNaRodada: [], preso: 0, menosAcoes: 0, slides: 0 });
  const LOG_MAX = 60;
  const registrar = (est, texto, tipo = 'info', quando = Date.now()) => { est.log = [...est.log, { t: quando, texto, tipo }].slice(-LOG_MAX); };

  // ---------------- Os inimigos no andar ----------------
  // O Black ICE e o demônio têm a REZ da tabela, menos o dano guardado (est.ices); em 0, caem. O netrunner inimigo cai da
  // NET quando o HP dele chega a 0 (est.fora).
  const INIMIGOS = ['ice', 'demonio', 'netrunner'];
  const ehInimigo = conteudo => INIMIGOS.includes(conteudo.tipo);
  const rezMaxDe = conteudo => (conteudo.tipo === 'ice' ? iceDe(conteudo.ice).rez : conteudo.tipo === 'demonio' ? demonioDe(conteudo.demonio).rez : null);
  function rezDe(est, conteudo) {
    if (conteudo.tipo === 'netrunner') return null;
    const salvo = est.ices.find(item => item.chave === conteudo.chave);
    return salvo ? salvo.rez : rezMaxDe(conteudo);
  }
  const inimigoAtivo = (est, conteudo) => (conteudo.tipo === 'netrunner' ? !(est.fora || []).includes(conteudo.chave) : rezDe(est, conteudo) > 0);
  const conteudosDoNo = (arq, id) => (id === ENTRADA || !arq.nos[id] ? [] : arq.nos[id].conteudos);
  const inimigosAtivos = (arq, est, id) => conteudosDoNo(arq, id).filter(conteudo => ehInimigo(conteudo) && inimigoAtivo(est, conteudo));
  // nomeDaFicha: o nome da ficha do netrunner inimigo (pelo id dela), quando a linha não tem nome.
  function nomeDoInimigo(conteudo, nomeDaFicha = () => '') {
    if (conteudo.tipo === 'ice') return iceDe(conteudo.ice).nome;
    if (conteudo.tipo === 'demonio') return conteudo.nome || demonioDe(conteudo.demonio).nome;
    return conteudo.nome || nomeDaFicha(conteudo.npc) || 'Netrunner inimigo';
  }
  // Quem segura a descida: o Black ICE ativo (menos o que o netrunner driblou com o Slide) e o demônio. O netrunner
  // inimigo não segura.
  const quemSegura = (arq, est, corredor) => inimigosAtivos(arq, est, corredor.no)
    .filter(conteudo => conteudo.tipo === 'demonio' || (conteudo.tipo === 'ice' && !(corredor.escapou || []).includes(conteudo.chave)));
  function mudarRez(est, conteudo, rez) {
    const valor = Math.max(0, Math.min(rezMaxDe(conteudo), rez));
    est.ices = [...est.ices.filter(item => item.chave !== conteudo.chave), { chave: conteudo.chave, rez: valor }];
    return valor;
  }
  function acharConteudo(arq, chave) {
    for (const no of Object.values(arq.nos)) {
      const conteudo = no.conteudos.find(item => item.chave === chave);
      if (conteudo) return { no, conteudo };
    }
    return null;
  }
  // O que o netrunner sabe do inimigo que vê: os números da tabela e a REZ que sobra.
  function inimigoPublico(est, conteudo, nomeDaFicha) {
    const nome = nomeDoInimigo(conteudo, nomeDaFicha);
    if (conteudo.tipo === 'ice') {
      const ice = iceDe(conteudo.ice);
      return { nome, classe: ice.classe, per: ice.per, spd: ice.spd, atk: ice.atk, def: ice.def, efeito: ice.efeito, rez: rezMaxDe(conteudo), rezAtual: rezDe(est, conteudo) };
    }
    if (conteudo.tipo === 'demonio') {
      const d = demonioDe(conteudo.demonio);
      return { nome, classe: 'Demônio', interface: d.interface, acoes: d.acoes, rez: d.rez, rezAtual: rezDe(est, conteudo) };
    }
    return { nome, classe: 'Netrunner inimigo', ativo: inimigoAtivo(est, conteudo) };
  }

  // ---------------- O mapa que o netrunner vê ----------------
  // Os andares vistos (com o conteúdo; com est.mapa, todos) e os vizinhos de quem está na NET, sem o conteúdo ("?"). O que
  // o arquivo guarda e o que o nó comanda (o nome e a descrição) só aparecem depois de feitos.
  function vistaPublica(arq, est, nomeDaFicha) {
    const vistos = new Set(est.vistos);
    if (est.mapa) for (const id of Object.keys(arq.nos)) vistos.add(id);
    const feitos = new Set(est.feitos);
    const desconhecidos = new Set();
    for (const corredor of est.corredores) for (const id of vizinhos(arq, corredor.no)) if (id !== ENTRADA && !vistos.has(id)) desconhecidos.add(id);
    return [...vistos, ...desconhecidos].filter(id => arq.nos[id]).map(id => {
      const no = arq.nos[id];
      if (!vistos.has(id)) return { id, andar: no.andar, ramo: no.ramo, pai: no.pai, visto: false };
      return {
        id, andar: no.andar, ramo: no.ramo, pai: no.pai, visto: true,
        conteudos: no.conteudos.map(conteudo => {
          const publico = { chave: conteudo.chave, tipo: conteudo.tipo, dv: conteudo.dv, feito: feitos.has(conteudo.chave) };
          if (ehInimigo(conteudo)) Object.assign(publico, { inimigo: inimigoPublico(est, conteudo, nomeDaFicha), feito: !inimigoAtivo(est, conteudo) });
          if (publico.feito && (conteudo.tipo === 'arquivo' || conteudo.tipo === 'controle')) Object.assign(publico, { nome: conteudo.nome, descricao: conteudo.descricao });
          return publico;
        })
      };
    });
  }

  // ---------------- Andar e as habilidades contra os andares ----------------
  // O que há num andar, para o registro: "Senha DV 8, Hellhound".
  const resumoDoAndar = (arq, id, nomeDaFicha) => conteudosDoNo(arq, id).map(c => (ehInimigo(c) ? nomeDoInimigo(c, nomeDaFicha) : `${TIPOS_DE_ANDAR[c.tipo]}${c.dv ? ` DV ${c.dv}` : ''}`)).join(', ') || 'vazio';
  // Por que o netrunner não vai daqui para o destino (null: vai). Andar não é Ação NET; subir é livre; descer, só até a
  // obstrução: a senha que ainda não foi quebrada e o Black ICE ou o demônio que seguram. O Kraken prende.
  function motivoParaNaoAndar(arq, est, corredor, destino) {
    if (!vizinhos(arq, corredor.no).includes(destino)) return 'Só dá para ir a um andar vizinho.';
    if (!filhosDe(arq, corredor.no).includes(destino)) return null;
    if (corredor.preso > 0) return corredor.colado ? 'O Superglue te cola: ainda não dá para avançar.' : 'O Kraken te prende: até o fim do seu próximo turno, não dá para avançar.';
    const senha = conteudosDoNo(arq, corredor.no).find(conteudo => conteudo.tipo === 'senha' && !est.feitos.includes(conteudo.chave));
    if (senha) return `A senha deste andar (DV ${senha.dv}) trava a descida: use Breach.`;
    const preso = quemSegura(arq, est, corredor)[0];
    if (!preso) return null;
    return preso.tipo === 'demonio' ? `O demônio ${nomeDoInimigo(preso)} te segura: derrube a REZ dele (o Slide não funciona contra demônios).` : `O ${nomeDoInimigo(preso)} deste andar te segura: derrube a REZ dele ou use o Slide.`;
  }
  const SEM_ALVO = {
    senha: 'Não há senha trancada neste andar.', arquivo: 'Não há arquivo por identificar neste andar.', controle: 'Não há nó de controle livre neste andar.',
    inimigo: 'Não há inimigo ativo neste andar.', ice: 'Não há Black ICE ativo neste andar (o Slide não funciona contra demônios nem netrunners).'
  };
  // O alvo da habilidade aqui (o pedido, se houver). Devolve { alvo } ou { erro }.
  function alvoDaHabilidade(arq, est, corredor, chave, pedido = '') {
    const info = HABILIDADES[chave];
    if (!info) return { erro: 'Habilidade desconhecida.' };
    if (info.alvo === 'arquitetura') return { alvo: null };
    if (info.alvo === 'fundo') return ehFundo(arq, corredor.no) ? { alvo: null } : { erro: 'O Virus só vai no andar mais fundo da arquitetura.' };
    const candidatos = info.alvo === 'inimigo' || info.alvo === 'ice'
      ? inimigosAtivos(arq, est, corredor.no).filter(conteudo => info.alvo === 'inimigo' || conteudo.tipo === 'ice')
      : conteudosDoNo(arq, corredor.no).filter(conteudo => conteudo.tipo === info.alvo && !est.feitos.includes(conteudo.chave));
    const alvo = candidatos.find(conteudo => conteudo.chave === pedido) || candidatos[0];
    return alvo ? { alvo } : { erro: SEM_ALVO[info.alvo] };
  }
  // As Ações NET: em combate, as do rank por turno; fora dele, não contam. O mestre passa do limite. Gasta e devolve null,
  // ou devolve o motivo de não poder.
  function gastarAcoes(corredor, { emCombate, mestre = false, quantas = 1 }) {
    if (!emCombate) return null;
    if (!mestre && corredor.acoes + quantas > corredor.max) return `Sem Ações NET neste turno (${corredor.acoes} de ${corredor.max}).`;
    corredor.acoes += quantas;
    return null;
  }
  // O resultado da habilidade contra os andares (Interface + 1d10 > DV): o que muda no estado e a linha do registro
  // ({ texto, tipo, segredo }). segredo: o que o arquivo e o nó revelam (vai para a janela da NET, não para o chat).
  // dvVirus: a DV que o mestre deu ao vírus (a wiki: "contra a DV do mestre"); sem ela, a da arquitetura.
  function resolverHabilidade(arq, est, corredor, { chave, alvo = null, total, texto = '', dvVirus = arq.dv }) {
    const nome = corredor.nome;
    if (chave === 'pathfinder') {
      const revelados = revelarPathfinder(arq, corredor.no, total).filter(id => !est.vistos.includes(id));
      est.vistos = [...est.vistos, ...revelados];
      return revelados.length ? { texto: `Pathfinder (${total}): ${nome} revelou ${revelados.length} ${revelados.length > 1 ? 'andares' : 'andar'}.`, tipo: 'ok' }
        : { texto: `Pathfinder (${total}): nada novo à vista.`, tipo: 'falha' };
    }
    if (chave === 'cloak') {
      corredor.rastro = total;
      return { texto: `Cloak (${total}): ${nome} escondeu os rastros (DV ${total} para achá-los).`, tipo: 'ok' };
    }
    if (chave === 'virus') {
      return total > dvVirus ? { texto: `Virus (${total} contra DV ${dvVirus}): ${nome} deixou um vírus${texto ? ` (“${texto}”)` : ''}; DV ${total} para tirá-lo.`, tipo: 'ok' }
        : { texto: `Virus (${total} contra DV ${dvVirus}): o vírus não pegou.`, tipo: 'falha' };
    }
    const dv = alvo.dv || 0;
    const contra = `${HABILIDADES[chave].nome} (${total} contra DV ${dv})`;
    if (total <= dv) return { texto: `${contra}: ${nome} não passou ${{ backdoor: 'a senha', eyedee: 'o arquivo', control: 'o nó de controle' }[chave]}.`, tipo: 'falha' };
    est.feitos = [...est.feitos, alvo.chave];
    const segredo = chave === 'backdoor' ? '' : [alvo.nome, alvo.descricao].filter(Boolean).join(': ');
    return { texto: `${contra}: ${nome} ${{ backdoor: 'quebrou a senha', eyedee: 'identificou o arquivo', control: 'tomou o nó de controle' }[chave]}.`, tipo: 'ok', segredo };
  }
  // O começo do turno do netrunner: as Ações NET voltam (com o Wisp, 1 a menos, mas no mínimo 2 livres), a prisão do
  // Kraken anda e o Slide e os programas do turno voltam. Devolve as Ações NET já gastas no começo.
  function comecoDoTurno(corredor) {
    const acoes = corredor.menosAcoes ? Math.min(corredor.menosAcoes, Math.max(0, corredor.max - 2)) : 0;
    Object.assign(corredor, { acoes, menosAcoes: 0, preso: Math.max(0, (corredor.preso || 0) - 1), slides: 0, programasNaRodada: [] });
    if (!corredor.preso) delete corredor.colado;
    return acoes;
  }
  // A desconexão segura com o Kraken (ou o Superglue): só a insegura.
  const motivoParaNaoDesconectar = corredor => (corredor.preso > 0 ? (corredor.colado ? 'O Superglue te cola: só a desconexão insegura.' : 'O Kraken te prende: até o fim do seu próximo turno, só a desconexão insegura.') : null);

  // ---------------- Os inimigos (a wiki, "Black ICE", RED p. 204–207, "Demônios", p. 212, e "Combate na NET", p. 201) ----------------
  // O que soma na rolagem: os boosters ativos do deck (o See Ya no Pathfinder, o Worm no Breach, o Eraser no Cloak, o Speedy
  // Gonzalvez na velocidade). O programa destruído ou com a REZ em 0 não soma.
  const programaLigado = programa => programa && programa.ativo && !programa.destruido && !programa.salvo && !(programa.rez > 0 && programa.rezAtual <= 0);
  function bonusDosProgramas(netrunner, chave) {
    return ((netrunner && netrunner.programas) || []).filter(programaLigado).flatMap(programa => {
      const info = PROGRAMAS[programa.chave];
      const valor = info && info.bonus && info.bonus[chave];
      return valor ? [{ rotulo: programa.nome, valor }] : [];
    });
  }
  // O Armor ativo tira 4 de todo dano no cérebro (a wiki; um de cada vez).
  const reducaoDoArmor = netrunner => Math.max(0, ...((netrunner && netrunner.programas) || []).filter(programaLigado).map(programa => (PROGRAMAS[programa.chave] || {}).reduz || 0));
  // Ativar ou desativar um programa do deck (a wiki, "Ações NET": 1 Ação NET; cada programa uma vez por rodada). O
  // destruído e o de REZ 0 não ativam; o salvo na Backup Drive, só depois de reinstalado. Os defensores e o Superglue: uma
  // cópia ativa por vez e cada cópia uma vez por netrun (a wiki, "Programas").
  function motivoParaNaoMudarPrograma(corredor, programa, ativo, emCombate, programas = []) {
    if (!programa) return 'Esse programa não está no deck equipado.';
    if (ativo && programa.salvo) return `${programa.nome} está na Backup Drive: reinstale antes.`;
    if (ativo && (programa.destruido || (programa.rez > 0 && programa.rezAtual <= 0))) return `${programa.nome} foi destruído ou está sem REZ.`;
    if (Boolean(programa.ativo) === Boolean(ativo)) return `${programa.nome} já está ${ativo ? 'ativo' : 'desativado'}.`;
    if (emCombate && (corredor.programasNaRodada || []).includes(programa.id)) return `${programa.nome} já mudou nesta rodada (cada programa uma vez por rodada).`;
    if (ativo && UMA_VEZ_POR_NETRUN.includes(programa.chave)) {
      if ((corredor.usados || []).includes(programa.id)) return `${programa.nome} já foi usado nesta netrun (cada cópia uma vez por netrun).`;
      if (programas.some(outro => outro.chave === programa.chave && programaLigado(outro))) return `Já tem um ${programa.nome} ativo (uma cópia por vez).`;
    }
    return null;
  }
  // A defesa do inimigo contra o Zap (+ 1d10): a DEF do Black ICE; a Interface do demônio e do netrunner inimigo.
  const defesaDoInimigo = (conteudo, interfaceDoNetrunner = 0) => (conteudo.tipo === 'ice' ? iceDe(conteudo.ice).def : conteudo.tipo === 'demonio' ? demonioDe(conteudo.demonio).interface : Number(interfaceDoNetrunner) || 0);
  // O ataque do inimigo (+ 1d10): o ATK do Black ICE; o Zap do demônio e do netrunner inimigo, com a Interface.
  const ataqueDoInimigo = (conteudo, interfaceDoNetrunner = 0) => (conteudo.tipo === 'ice' ? iceDe(conteudo.ice).atk : defesaDoInimigo(conteudo, interfaceDoNetrunner));

  // O golpe do netrunner (o Zap ou o programa de ataque, contra a defesa + 1d10 do inimigo; o empate é da defesa): o dano
  // sai da REZ do Black ICE ou do demônio (em 0, ele cai); no netrunner inimigo, o servidor põe o dano no cérebro dele.
  function resolverGolpe(est, corredor, alvo, { rotulo, total, defesa, dano = 0 }, nomeDaFicha = () => '') {
    const contra = `${rotulo} (${total} contra ${defesa})`;
    const nome = nomeDoInimigo(alvo, nomeDaFicha);
    if (total <= defesa) return { texto: `${contra}: ${corredor.nome} errou ${alvo.tipo === 'netrunner' ? nome : `o ${nome}`}.`, tipo: 'falha', acertou: false };
    if (alvo.tipo === 'netrunner') return { texto: `${contra}: ${corredor.nome} acertou ${nome}${dano ? `: ${dano} no cérebro` : ''}.`, tipo: 'ok', acertou: true };
    const rez = mudarRez(est, alvo, rezDe(est, alvo) - dano);
    return { texto: `${contra}: ${corredor.nome} acertou o ${nome}: ${dano} de REZ, ${rez ? `fica com ${rez}` : 'e ele caiu'}.`, tipo: 'ok', acertou: true };
  }
  const resolverZap = (est, corredor, alvo, { total, defesa, dano = 0 }, nomeDaFicha) => resolverGolpe(est, corredor, alvo, { rotulo: 'Zap', total, defesa, dano }, nomeDaFicha);
  // O Slide: uma vez por turno em combate; contra a PER + 1d10 do Black ICE (o empate é do ICE). Passando, aquele Black ICE
  // não segura mais o netrunner, que pode ir a um andar vizinho (a senha ainda trava).
  const motivoParaNaoSlide = (corredor, emCombate) => (emCombate && corredor.slides > 0 ? 'O Slide é uma vez por turno.' : null);
  function resolverSlide(corredor, alvo, { total, per }) {
    const nome = nomeDoInimigo(alvo);
    if (total <= per) return { texto: `Slide (${total} contra ${per}): o ${nome} não larga ${corredor.nome}.`, tipo: 'falha' };
    corredor.escapou = [...new Set([...(corredor.escapou || []), alvo.chave])];
    return { texto: `Slide (${total} contra ${per}): ${corredor.nome} escapou do ${nome} e pode seguir para um andar vizinho.`, tipo: 'ok' };
  }
  // O Skunk: −2 no Slide por Skunk ainda ativo que acertou o netrunner (acumula).
  function penalidadeDoSkunk(arq, est, corredor) {
    const ativos = (corredor.skunks || []).filter(chave => { const achado = acharConteudo(arq, chave); return achado && inimigoAtivo(est, achado.conteudo); }).length;
    return ativos ? -2 * ativos : 0;
  }
  // A velocidade no encontro com o Black ICE: a Interface + a velocidade + 1d10 do netrunner contra a SPD + 1d10 do ICE. A
  // wiki: "Se o ICE vencer, você sofre o efeito na hora"; o empate não é vitória do ICE.
  function resolverVelocidade(corredor, ice, { meu, dele }) {
    const nome = nomeDoInimigo(ice);
    return dele > meu
      ? { iceVence: true, texto: `Velocidade (${meu} contra ${dele}): o ${nome} foi mais rápido e age na hora.`, tipo: 'falha' }
      : { iceVence: false, texto: `Velocidade (${meu} contra ${dele}): ${corredor.nome} viu o ${nome} a tempo.`, tipo: 'ok' };
  }
  // O ataque do inimigo (o Black ICE com o ATK + 1d10; o demônio e o netrunner inimigo, com o Zap ou, o netrunner, com um
  // programa de ataque) contra a Interface + 1d10 do netrunner. O empate é da defesa.
  function resolverAtaque(corredor, inimigo, { ataque, defesa, programa = '' }, nomeDaFicha = () => '') {
    const nome = nomeDoInimigo(inimigo, nomeDaFicha);
    const quem = `${inimigo.tipo === 'netrunner' ? nome : `O ${nome}`} ${inimigo.tipo === 'ice' ? 'ataca' : `usa o ${programa || 'Zap'}`} (${ataque} contra ${defesa})`;
    return ataque > defesa ? { acertou: true, texto: `${quem} e acerta ${corredor.nome}.`, tipo: 'falha' } : { acertou: false, texto: `${quem}, e ${corredor.nome} se defende.`, tipo: 'ok' };
  }
  // Quem pode atacar o netrunner: os inimigos ativos no andar dele, menos o Black ICE driblado com o Slide.
  const inimigosQueAtacam = (arq, est, corredor) => inimigosAtivos(arq, est, corredor.no).filter(conteudo => conteudo.tipo !== 'ice' || !(corredor.escapou || []).includes(conteudo.chave));
  // Quem o inimigo pode atacar: os netrunners que ele alcança no andar dele.
  const alvosDoInimigo = (arq, est, chave) => est.corredores.filter(corredor => inimigosQueAtacam(arq, est, corredor).some(conteudo => conteudo.chave === chave));
  // O efeito de cada Black ICE (a tabela da wiki): o dano no cérebro, o programa destruído (o Asp), o defensor desativado (o
  // Raven, antes do dano), o dano na REZ de um programa ativo (os anti-programa; em 0, destruído), −1d6 por 1 hora (o Liche
  // em INT, REF e DEX; o Scorpion no MOVE), o −2 no Slide (o Skunk), a prisão (o Kraken), a Ação NET a menos (o Wisp), o
  // fogo (o Hellhound) e a desconexão insegura (o Giant). O Black ICE de fora da tabela: o dano no cérebro.
  const EFEITOS_DO_ICE = {
    asp: { destroiPrograma: true }, giant: { cerebro: true, derruba: true }, hellhound: { cerebro: true, fogo: true }, kraken: { cerebro: true, prende: true },
    liche: { penalidade: ['INT', 'REF', 'DEX'] }, raven: { desativaDefensor: true, cerebro: true }, scorpion: { penalidade: ['MOVE'] }, skunk: { skunk: true },
    wisp: { cerebro: true, menosAcoes: true }, dragon: { programa: true }, killer: { programa: true }, sabertooth: { programa: true }
  };
  const efeitoDoIce = id => (id && Object.hasOwn(EFEITOS_DO_ICE, id) ? EFEITOS_DO_ICE[id] : { cerebro: true });
  // A prisão do Kraken: "até o fim do próximo turno" (o começo do turno conta 1 e libera no seguinte).
  const PRISAO_DO_KRAKEN = 2;
  // O fogo do Hellhound: 2 no HP no fim de cada turno, até apagar (a wiki).
  const FOGO_DO_HELLHOUND = 2;
  // A desconexão insegura: o netrunner sofre o efeito de todo Black ICE que encontrou neste andar e ainda está ativo
  // (menos o que causou a queda, o Giant).
  const iceDaQueda = (arq, est, corredor, exceto = null) => (corredor.engajado || [])
    .map(chave => { const achado = acharConteudo(arq, chave); return achado && achado.conteudo; })
    .filter(conteudo => conteudo && conteudo.tipo === 'ice' && conteudo.chave !== exceto && inimigoAtivo(est, conteudo));
  // A penalidade de 1 hora (o Liche, o Scorpion): o atributo não cai abaixo de 1.
  const comPenalidades = (stats, penalidades = []) => {
    const novos = { ...stats };
    for (const p of penalidades) for (const [stat, valor] of Object.entries(p.valores || {})) if (novos[stat] !== undefined) { const antes = Number(novos[stat]) || 0; novos[stat] = Math.max(Math.min(1, antes), antes + Number(valor)); }
    return novos;
  };

  // ---------------- O deck (a fase 4; a wiki, "Programas" e "Combate na NET", RED p. 201–204, e o hardware) ----------------
  // Os de uma cópia ativa por vez e uma vez por netrun.
  const UMA_VEZ_POR_NETRUN = ['armor', 'flak', 'shield', 'superglue'];
  const ehDeAtaque = programa => Boolean(programa) && (programa.classe === 'antiprogramattacker' || programa.classe === 'antipersonnelattacker');
  // Atacar com o programa (o sistema do Foundry 14): ativo antes; o ataque é mais 1 Ação NET, e ele desativa depois.
  function motivoParaNaoAtacar(programa) {
    if (!programa) return 'Esse programa não está no deck equipado.';
    if (!ehDeAtaque(programa)) return `${programa.nome} não é um programa de ataque.`;
    if (!programaLigado(programa)) return `Ative ${programa.nome} antes de atacar com ele.`;
    return null;
  }
  // O alvo do programa de ataque no andar (a wiki: "Programa anti-pessoal só afeta netrunners; anti-programa só afeta
  // programas"): o anti-pessoal, o netrunner inimigo; o anti-programa, o Black ICE e o demônio.
  function alvoDoPrograma(arq, est, corredor, programa, pedido = '') {
    const antipessoal = programa.classe === 'antipersonnelattacker';
    const ativos = inimigosAtivos(arq, est, corredor.no);
    const candidatos = ativos.filter(conteudo => (conteudo.tipo === 'netrunner') === antipessoal);
    if (pedido && ativos.some(conteudo => conteudo.chave === pedido) && !candidatos.some(conteudo => conteudo.chave === pedido)) {
      return { erro: antipessoal ? `${programa.nome} é anti-pessoal: só afeta netrunners.` : `${programa.nome} é anti-programa: só afeta o Black ICE e os demônios.` };
    }
    const alvo = candidatos.find(conteudo => conteudo.chave === pedido) || candidatos[0];
    return alvo ? { alvo } : { erro: antipessoal ? 'Não há netrunner inimigo ativo neste andar.' : 'Não há Black ICE nem demônio ativo neste andar.' };
  }
  // A fórmula do dano do programa no alvo: o anti-programa na REZ do Black ICE e do demônio; o anti-pessoal no cérebro. ''
  // quando o efeito é outro (o DeckKRASH, o Nervescrub, o Poison Flatline, o Superglue).
  const danoDoPrograma = (programa, alvo) => { const dano = (PROGRAMAS[programa.chave] || {}).dano || {}; return (alvo.tipo === 'netrunner' ? dano.cerebro : dano.ice) || ''; };
  const resolverAtaqueDePrograma = (est, corredor, programa, alvo, { total, defesa, dano = 0 }, nomeDaFicha) => resolverGolpe(est, corredor, alvo, { rotulo: programa.nome, total, defesa, dano }, nomeDaFicha);
  // O que cada programa de ataque faz no netrunner acertado (a wiki): o dano no cérebro, o fogo (o Hellbolt), a Ação NET a
  // menos (o Vrizzbolt), a desconexão insegura (o DeckKRASH), −1d6 por 1 hora em INT, REF e DEX (o Nervescrub), um programa
  // destruído (o Poison Flatline), preso por 1d6 rodadas (o Superglue) e, os anti-programa, a REZ de um programa ativo.
  const EFEITOS_DE_PROGRAMA = {
    hellbolt: { cerebro: true, fogo: true }, vrizzbolt: { cerebro: true, menosAcoes: true }, deckkrash: { derruba: true }, nervescrub: { penalidade: ['INT', 'REF', 'DEX'] },
    'poison-flatline': { destroiPrograma: true }, superglue: { cola: true }, sword: { programa: true }, banhammer: { programa: true }
  };
  const efeitoDoPrograma = chave => (chave && Object.hasOwn(EFEITOS_DE_PROGRAMA, chave) ? EFEITOS_DE_PROGRAMA[chave] : {});
  // Os programas que o netrunner inimigo usa contra o jogador (o mestre escolhe): os de ataque.
  const PROGRAMAS_DE_ATAQUE = Object.keys(PROGRAMAS).filter(chave => ehDeAtaque(PROGRAMAS[chave]));
  // O ATK do programa contra o netrunner: o Flak ativo zera o de todo programa de ataque que não é Black ICE.
  const temLigado = (netrunner, chave) => ((netrunner && netrunner.programas) || []).find(programa => programa.chave === chave && programaLigado(programa)) || null;
  const atkContra = (netrunner, chave) => (temLigado(netrunner, 'flak') ? 0 : Number((PROGRAMAS[chave] || {}).atk) || 0);
  // O dano no cérebro (a wiki, os defensores): o Shield ativo para o primeiro dano de um programa que não é Black ICE (o Zap
  // não é programa) e se desativa; senão, o Armor ativo tira 4. Devolve { recebido, reduzido, shield }.
  function contaDoCerebro(netrunner, total, { dePrograma = false } = {}) {
    const bruto = Math.max(0, Math.trunc(Number(total) || 0));
    const shield = dePrograma && bruto > 0 ? temLigado(netrunner, 'shield') : null;
    if (shield) return { recebido: 0, reduzido: 0, shield };
    const reduzido = Math.min(bruto, reducaoDoArmor(netrunner));
    return { recebido: bruto - reduzido, reduzido, shield: null };
  }
  // O programa que seria destruído: com a Backup Drive no deck, ele é salvo nela (desativado, no estado em que estava).
  const destruir = netrunner => (netrunner && netrunner.backup ? { salvo: true, ativo: false } : { destruido: true, ativo: false });
  // Superglue: 1d6 rodadas preso (o começo do turno conta 1, como a prisão do Kraken).
  const prisaoDoSuperglue = d6 => (Number(d6) || 0) + 1;

  // ---------------- A cena (o NET Architect da mesa e o sistema do Foundry 14) ----------------
  // Os nós de controle ligados à cena: cada ponto de acesso diz, para cada nó de controle da arquitetura, que portas, luzes
  // e tokens (a torreta, a câmera, o drone) ele comanda: ponto.ligacoes = [{ controle: a chave do nó, tipo, id }]. Quem
  // toma o nó (o Control) usa os comandos pela janela da NET, 1 Ação NET por comando (a wiki, "Ações NET"). Assumir um
  // token passa o controle dele ao dono do netrunner até desconectar; os personagens dos jogadores ficam de fora. A mesa
  // não tem som posto na cena (a música e o ambiente são canais): o som do Foundry fica de fora.
  const TIPOS_DE_LIGACAO = { porta: 'Porta', luz: 'Luz', token: 'Token' };
  const ESTADOS_DA_PORTA = ['fechada', 'aberta', 'trancada'];
  const MAX_LIGACOES = 60;
  const DA_CENA = { porta: scene => (scene.paredes || []).filter(parede => parede.porta > 0), luz: scene => scene.luzes || [], token: scene => (scene.tokens || []).filter(token => token.tipo !== 'pj') };
  // O que a cena tem para ligar, com um nome legível (a porta e a luz não têm nome).
  function objetosDaCena(scene) {
    const portas = DA_CENA.porta(scene).map((parede, i) => ({ id: parede.id, nome: `Porta ${i + 1} (${Math.round((parede.c[0] + parede.c[2]) / 2)}, ${Math.round((parede.c[1] + parede.c[3]) / 2)})` }));
    const luzes = DA_CENA.luz(scene).map((luz, i) => ({ id: luz.id, nome: `Luz ${i + 1} (${Math.round(luz.x)}, ${Math.round(luz.y)})` }));
    const tokens = DA_CENA.token(scene).map(token => ({ id: token.id, nome: token.nome }));
    return { porta: portas, luz: luzes, token: tokens };
  }
  // Os nós de controle da arquitetura, na ordem dos andares.
  const controlesDe = arq => Object.values(arq.nos).sort((a, b) => a.andar - b.andar || a.ramo.localeCompare(b.ramo))
    .flatMap(no => no.conteudos.filter(conteudo => conteudo.tipo === 'controle').map(conteudo => ({ chave: conteudo.chave, andar: no.andar, ramo: no.ramo, dv: conteudo.dv, nome: conteudo.nome || '', descricao: conteudo.descricao || '' })));
  // As ligações conferidas: o nó de controle existe na arquitetura, o objeto na cena, e nada repete.
  function limparLigacoes(lista, arq, scene) {
    const controles = new Set(controlesDe(arq).map(conteudo => conteudo.chave));
    const objetos = objetosDaCena(scene);
    const vistas = new Set();
    return (Array.isArray(lista) ? lista : []).map(item => ({ controle: String((item && item.controle) || ''), tipo: String((item && item.tipo) || ''), id: String((item && item.id) || '') }))
      .filter(item => {
        const chave = `${item.controle}|${item.tipo}|${item.id}`;
        if (vistas.has(chave) || !controles.has(item.controle) || !Object.hasOwn(objetos, item.tipo) || !objetos[item.tipo].some(objeto => objeto.id === item.id)) return false;
        vistas.add(chave);
        return true;
      }).slice(0, MAX_LIGACOES);
  }
  // As ligações de um nó de controle, na ordem em que foram feitas (o índice é o mesmo na janela e no servidor).
  const ligacoesDo = (ponto, controle) => (Array.isArray(ponto && ponto.ligacoes) ? ponto.ligacoes : []).filter(item => item.controle === controle);
  const objetoDa = (scene, ligacao) => (Object.hasOwn(DA_CENA, ligacao.tipo) ? DA_CENA[ligacao.tipo](scene).find(item => item.id === ligacao.id) || null : null);
  function nomeDaLigacao(scene, ligacao) {
    const achado = (objetosDaCena(scene)[ligacao.tipo] || []).find(item => item.id === ligacao.id);
    return achado ? achado.nome : `${TIPOS_DE_LIGACAO[ligacao.tipo] || 'Objeto'} (saiu da cena)`;
  }
  // Como está agora, e os comandos possíveis ([comando, rótulo]).
  function situacaoDaLigacao(scene, ligacao, est) {
    const objeto = objetoDa(scene, ligacao);
    if (!objeto) return { texto: 'não está mais na cena', acoes: [] };
    if (ligacao.tipo === 'porta') {
      const estado = Number(objeto.estado) || 0;
      return { texto: ESTADOS_DA_PORTA[estado] || 'fechada', acoes: [['abrir', 'Abrir', 1], ['fechar', 'Fechar', 0], ['trancar', 'Trancar', 2]].filter(([, , valor]) => valor !== estado).map(([acao, rotulo]) => [acao, rotulo]) };
    }
    if (ligacao.tipo === 'luz') return { texto: objeto.escondido ? 'desligada' : 'ligada', acoes: objeto.escondido ? [['ligar', 'Ligar']] : [['desligar', 'Desligar']] };
    const assumido = ((est && est.assumidos) || []).some(item => item.token === objeto.id);
    return { texto: assumido ? 'sob controle do netrunner' : 'com o dono de sempre', acoes: assumido ? [['devolver', 'Devolver']] : [['assumir', 'Assumir']] };
  }
  // Os tokens assumidos voltam ao dono de antes (os de um netrunner que saiu, ou todos quando a arquitetura reinicia).
  // Devolve quantos voltaram.
  function devolverAssumidos(scene, est, filtro = () => true) {
    const ficam = [];
    let voltaram = 0;
    for (const item of est.assumidos || []) {
      if (!filtro(item)) { ficam.push(item); continue; }
      const token = (scene.tokens || []).find(objeto => objeto.id === item.token);
      if (token) { if (item.antes) token.dono = item.antes; else delete token.dono; }
      voltaram += 1;
    }
    est.assumidos = ficam;
    return voltaram;
  }
  // O comando: muda a porta, a luz ou o dono do token. Devolve { texto } para o registro, ou { erro }.
  function acionarLigacao(scene, ligacao, acao, est, corredor) {
    const objeto = objetoDa(scene, ligacao);
    if (!objeto) return { erro: 'Este objeto não está mais na cena.' };
    const nome = nomeDaLigacao(scene, ligacao);
    if (ligacao.tipo === 'porta') {
      const estado = { abrir: 1, fechar: 0, trancar: 2 }[acao];
      if (estado === undefined) return { erro: 'Comando de porta desconhecido.' };
      objeto.estado = estado;
      return { texto: `${nome}: ${ESTADOS_DA_PORTA[estado]}` };
    }
    if (ligacao.tipo === 'luz') {
      if (acao !== 'ligar' && acao !== 'desligar') return { erro: 'Comando de luz desconhecido.' };
      objeto.escondido = acao === 'desligar';
      return { texto: `${nome}: ${acao === 'ligar' ? 'ligada' : 'desligada'}` };
    }
    if (acao === 'assumir') {
      if ((est.assumidos || []).some(item => item.token === objeto.id)) return { erro: `${nome} já está sob controle.` };
      est.assumidos = [...(est.assumidos || []), { token: objeto.id, corredor: corredor.token, antes: objeto.dono || null }];
      if (corredor.dono) objeto.dono = corredor.dono;
      return { texto: `${nome}: sob controle de ${corredor.nome}` };
    }
    if (acao === 'devolver') {
      if (!devolverAssumidos(scene, est, item => item.token === objeto.id)) return { erro: `${nome} não está sob controle.` };
      return { texto: `${nome}: devolvido` };
    }
    return { erro: 'Comando de token desconhecido.' };
  }
  // O Scanner (o Mission Kit; o NET Architect da mesa): acha os pontos de acesso até o resultado × 10 m; o oculto, só com
  // o resultado acima da DV do Scanner dele. Do mais perto para o mais longe.
  const RAIO_DO_SCANNER = 10;
  const achadosDoScanner = (pontos, total) => pontos
    .filter(ponto => ponto.longe <= total * RAIO_DO_SCANNER && (!ponto.oculto || total > (Number(ponto.dvScanner) || 10)))
    .sort((a, b) => a.longe - b.longe);
  // O Virus que o jogador pede: a DV e as Ações NET, o mestre define (os exemplos da wiki, RED p. 200).
  const EXEMPLOS_DE_VIRUS = [
    ['Muda o ícone de um tipo de Black ICE', 6, 1], ['Desativa um Black ICE até o vírus ser removido', 10, 2], ['Faz um nó de controle falhar até o vírus ser removido', 10, 2],
    ['Apaga todo o Black ICE da arquitetura', 12, 10], ['Corta pela metade os andares da arquitetura, para sempre', 12, 10]
  ];
  const dvDoVirus = valor => Math.min(30, Math.max(2, Math.round(Number(valor) || 10)));
  const acoesDoVirus = valor => Math.min(10, Math.max(1, Math.round(Number(valor) || 1)));

  // ---------------- O Neuroport (a wiki, "Quickhacks no Neuroport", Kit p. 16–17 e 26–27; o sistema do Foundry 14) ----------------
  // O netrunner entra no Neuroport de um alvo à vista, no alcance do deck (o Jack In), passa os Passwalls (o Breach) e faz
  // os quickhacks. Fora da arquitetura, as Ações NET contam só em combate, as do Rank por rodada.
  // O Jack In: Interface + 1d10 contra WILL + 1d10 do alvo; falhando (o empate é do alvo), entra assim mesmo, mas o alvo
  // percebe. O alvo netrunner sempre sabe. O alcance do deck externo: 6 m, 8 m com o Range Upgrade.
  const JACK_IN = { alcance: 6, rangeUpgrade: 2 };
  const alcanceDoJackIn = (netrunner = {}) => JACK_IN.alcance + (netrunner && netrunner.rangeUpgrade ? JACK_IN.rangeUpgrade : 0);
  const percebeuOJackIn = (ataque, defesa) => !(Number(ataque) > Number(defesa));
  const sabeDoJackIn = rankDoAlvo => Number(rankDoAlvo) > 0;
  // O firewall de fábrica: com Interface Rank 1 ou 2, antes do Jack In, Interface contra DV6 (falhar não alerta o alvo).
  const FIREWALL_DE_FABRICA = { dv: 6, rankSemTeste: 3 };
  const pedeOFirewall = rank => Number(rank) < FIREWALL_DE_FABRICA.rankSemTeste;
  const passouOFirewall = total => Number(total) > FIREWALL_DE_FABRICA.dv;
  // Os Passwalls: um por Self-ICE (até 3), DV 6 com um, 8 com dois, 10 com três; o Breach passa um por vez.
  const DV_DO_PASSWALL = { 1: 6, 2: 8, 3: 10 };
  function passwallsDoAlvo(selfIce) {
    const quantos = Math.max(0, Math.min(3, Math.trunc(Number(selfIce)) || 0));
    return { quantos, dv: DV_DO_PASSWALL[quantos] || null };
  }
  const passouOPasswall = (total, dv) => Number(total) > Number(dv);
  const passwallsPassados = (ligacao, quantos) => Math.min(Number(ligacao && ligacao.passados) || 0, quantos);
  // O Neuroport como arquitetura (só para ver): o Black ICE do deck do alvo, os Passwalls e o nó do Holophone (DV10).
  const HOLOPHONE = { dv: 10 };
  function andaresDoNeuroport({ blackIce = [], selfIce = 0 } = {}) {
    const { quantos, dv } = passwallsDoAlvo(selfIce);
    return [...blackIce.map(nome => `Black ICE: ${nome} (do deck)`), ...Array.from({ length: quantos }, () => `Passwall (DV${dv})`), `Nó de controle: Holophone (DV${HOLOPHONE.dv})`];
  }
  // Os quickhacks (os 11 do Kit e os 5 do suplemento de fã que a mesa aprovou; system-net.js): a DV dá o Rank de Interface
  // que os faz (DV6 no Rank 1, DV8 no 2, DV10 no 3, DV12 no 4). O que deu certo alerta o alvo, menos os marcados. efeito:
  // o que a mesa aplica (o dano direto no HP, o fogo, o MOVE a menos, o System Reset); o resto vai ao cartão.
  const RANK_DO_NIVEL = { 6: 1, 8: 2, 10: 3, 12: 4 };
  const qh = (nome, dv, texto, extra = {}) => ({ chave: nome.toLowerCase().replace(/[^a-z0-9]+/g, '-'), nome, dv, rank: RANK_DO_NIVEL[dv], alerta: true, texto, ...extra });
  const QUICKHACKS = [
    qh('Impair Movement', 6, 'o MOVE do alvo cai 1 por 60 segundos (20 rodadas).', { efeito: { move: '1' } }),
    qh('Sonic Shock', 6, 'o alvo sofre a lesão Ouvido Danificado, sem o dano bônus, por 60 segundos (20 rodadas).'),
    qh('Overheat', 8, 'o alvo pega fogo: 4 direto no HP no fim de cada turno dele, até apagar (uma Ação).', { efeito: { fogo: 4 } }),
    qh('Short Circuit', 8, 'o mestre escolhe três implantes do alvo (não os membros, os olhos, o Cyberaudio nem o Neuroport), que param por 60 segundos.'),
    qh('Cyberware Malfunction', 10, 'um implante do alvo (não o Neuroport) para por 60 segundos; o cybermembro parado vale como Braço ou Perna Quebrada.'),
    qh('Lure', 10, 'no começo do próximo turno do alvo, ele faz uma Ação de Movimento que você controla (só se ele não sabe de você; não alerta).', { alerta: false }),
    qh('Slow', 10, 'o MOVE do alvo cai 1d6 por 60 segundos (20 rodadas).', { efeito: { move: '1d6' } }),
    qh('Synapse Burnout', 10, '3d6 direto no HP do alvo, sem a armadura.', { efeito: { dano: '3d6' } }),
    qh('Puppet', 12, 'você controla a Ação e a Ação de Movimento do alvo no próximo turno dele, com as STATs e perícias dele.'),
    qh('Shard Ejection', 12, 'arranca um chip (shard) do alvo para um quadrado vizinho (não com o Shard Slot tampado).'),
    qh('System Reset', 12, 'o alvo cai inconsciente por 60 segundos (20 rodadas), ou até sofrer dano, e fica caído.', { efeito: { reset: true } }),
    qh('Reboot Optics', 6, 'o alvo com cyberolhos sofre a lesão Olho Danificado por 3 rodadas.', { fa: true }),
    qh('Request Backup', 8, 'pede reforço aos aliados mais próximos do alvo, como se fosse ele (não alerta).', { fa: true, alerta: false }),
    qh('Weapon Glitch', 8, 'trava a arma Smart conectada ao alvo (ou o Ballistic Coprocessor) por 2 rodadas.', { fa: true }),
    qh('Contagion', 8, '1d6 direto no HP do alvo por rodada, por 2 rodadas; infecta mais um alvo com Neuroport a até 6 m.', { fa: true }),
    qh('Memory Wipe', 10, 'o alvo esquece os últimos três minutos e não grava memórias pelos dois seguintes (não alerta).', { fa: true, alerta: false })
  ];
  const quickhackDe = chave => QUICKHACKS.find(item => item.chave === chave) || null;
  const fazOQuickhack = (rank, quickhack) => Boolean(quickhack) && Number(rank) >= quickhack.rank;
  const quickhacksDoRank = rank => QUICKHACKS.filter(item => fazOQuickhack(rank, item));
  const passouOQuickhack = (total, dv) => Number(total) > Number(dv);
  // Um quickhack por alvo por turno (em combate; errado ou certo, o daquela rodada já foi). agora: { combate, rodada } ou null.
  const jaFezOQuickhack = (ultimo, agora) => Boolean(agora && ultimo && ultimo.combate === agora.combate && ultimo.rodada === agora.rodada);
  // As Ações NET fora da arquitetura (o Jack In, o Breach e o quickhack, 1 cada): em combate, as do Rank por rodada.
  // registro: { combate, rodada, usadas }.
  const acoesNetNaRodada = (registro, agora) => (agora && registro && registro.combate === agora.combate && registro.rodada === agora.rodada ? Number(registro.usadas) || 0 : 0);
  const semAcaoNet = (registro, agora, max) => Boolean(agora) && acoesNetNaRodada(registro, agora) >= Number(max);
  // 60 segundos são 20 rodadas.
  const RODADAS_DO_QUICKHACK = 20;
  // Depois do Jack Out inseguro, 60 minutos sem voltar ao mesmo Neuroport (em ms; a mesa não tem o tempo do mundo).
  const JACK_OUT_INSEGURO = 60 * 60 * 1000;
  // A expulsão: WILL + Concentração + 1d10 do alvo contra a Interface + 1d10 do netrunner; o empate é do netrunner.
  const expulsou = (total, defesa) => Number(total) > Number(defesa);
  // A conexão direta (o Personal Link): o cabo vai até 2 m; uma Ação NET a mais por turno e os Passwalls passados.
  const CONEXAO_DIRETA = { alcance: 2, acoesNet: 1 };
  const acoesNetComDireta = (acoesDoRank, direta) => Number(acoesDoRank) + (direta ? CONEXAO_DIRETA.acoesNet : 0);
  const alcanceDaLigacao = (ligacao, netrunner = {}) => (ligacao && ligacao.direta ? CONEXAO_DIRETA.alcance : alcanceDoJackIn(netrunner));
  // Sem rolar, a conexão direta pega o alvo inconsciente ou agarrado; acordado e solto, só se o dono aceitar.
  const comoADireta = alvo => (alvo.inconsciente ? 'inconsciente' : alvo.agarrao && alvo.agarrao.papel === 'agarrado' ? 'agarrado' : null);

  return {
    ENTRADA, RAMOS, ANDAR_MAX, MAX_LINHAS, TIPOS_DE_ANDAR, COM_DV, DV_SEM_ANDARES, DIFICULDADES, BLACK_ICE, ICE_GENERICO, iceDe, DEMONIOS, demonioDe, TABELAS,
    limparLinha, limparAndares, lerArquitetura, filhosDe, paiDoNo, vizinhos, ehFundo, revelarPathfinder, gerarAndares,
    novaLinha, lerPosicao, moverAndar, criarAndar, EXEMPLOS, acoesPorRank, PROGRAMAS, CLASSES_DE_PROGRAMA, programaDe, HARDWARE, hardwareDe,
    HABILIDADES, PONTO_PADRAO, RANGE_UPGRADE, alcanceDoPonto, faltasPara, assinaturaDe, estadoNovo, novoCorredor, registrar,
    ehInimigo, rezMaxDe, rezDe, inimigoAtivo, conteudosDoNo, inimigosAtivos, nomeDoInimigo, quemSegura, mudarRez, acharConteudo, inimigoPublico,
    iceDe, demonioDe, vistaPublica, resumoDoAndar, motivoParaNaoAndar, alvoDaHabilidade, gastarAcoes, resolverHabilidade, comecoDoTurno, motivoParaNaoDesconectar,
    programaLigado, motivoParaNaoMudarPrograma, bonusDosProgramas, reducaoDoArmor, defesaDoInimigo, ataqueDoInimigo, resolverZap, motivoParaNaoSlide, resolverSlide, penalidadeDoSkunk,
    resolverVelocidade, resolverAtaque, inimigosQueAtacam, alvosDoInimigo, EFEITOS_DO_ICE, efeitoDoIce, PRISAO_DO_KRAKEN, FOGO_DO_HELLHOUND, iceDaQueda, comPenalidades,
    UMA_VEZ_POR_NETRUN, ehDeAtaque, motivoParaNaoAtacar, alvoDoPrograma, danoDoPrograma, resolverGolpe, resolverAtaqueDePrograma, EFEITOS_DE_PROGRAMA, efeitoDoPrograma,
    PROGRAMAS_DE_ATAQUE, atkContra, contaDoCerebro, destruir, prisaoDoSuperglue,
    TIPOS_DE_LIGACAO, ESTADOS_DA_PORTA, MAX_LIGACOES, objetosDaCena, controlesDe, limparLigacoes, ligacoesDo, nomeDaLigacao, situacaoDaLigacao, devolverAssumidos, acionarLigacao,
    RAIO_DO_SCANNER, achadosDoScanner, EXEMPLOS_DE_VIRUS, dvDoVirus, acoesDoVirus,
    JACK_IN, alcanceDoJackIn, percebeuOJackIn, sabeDoJackIn, FIREWALL_DE_FABRICA, pedeOFirewall, passouOFirewall, DV_DO_PASSWALL, passwallsDoAlvo, passouOPasswall,
    passwallsPassados, HOLOPHONE, andaresDoNeuroport, RANK_DO_NIVEL, QUICKHACKS, quickhackDe, fazOQuickhack, quickhacksDoRank, passouOQuickhack, jaFezOQuickhack,
    acoesNetNaRodada, semAcaoNet, RODADAS_DO_QUICKHACK, JACK_OUT_INSEGURO, expulsou, CONEXAO_DIRETA, acoesNetComDireta, alcanceDaLigacao, comoADireta
  };
});

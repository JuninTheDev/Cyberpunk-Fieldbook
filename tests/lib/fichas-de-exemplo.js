// As fichas inventadas dos testes da ficha viva (a mesa nova, parte 2), no formato do que chega à wiki: a do Foundry 14 (as
// linhas com a regra, a grade e os lugares), a do Foundry 12 (a lista sem ids nem regra) e a do criador (o resultado).
const fs = require('fs');
const path = require('path');

// A loja como o servidor e a mesa a leem: { item(id), porNome(nome) }.
let daLoja = null;
function loja() {
  if (daLoja) return daLoja;
  const texto = fs.readFileSync(path.join(__dirname, '../../loja-catalogo.js'), 'utf8');
  const { itens } = JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1));
  const simples = nome => String(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  const porId = new Map(itens.map(item => [item.id, item]));
  const porNome = new Map();
  for (const item of itens) for (const nome of [item.nome, item.en]) if (nome && !porNome.has(simples(nome))) porNome.set(simples(nome), item);
  return (daLoja = { item: id => porId.get(id) || null, porNome: nome => porNome.get(simples(nome)) || null });
}

const grade = (lugar, x = 0, y = 0, rev = 1) => ({ lugar, x, y, girado: false, rev });
const regra = (type, catalogo, system = {}) => ({
  type, catalogo, montada: false, upgrades: 0,
  system: { tipo: '', maos: null, aDistancia: null, escudo: false, sp: { cabeca: { max: 0 }, corpo: { max: 0 } }, penalidade: 0, instalado: false, fundacional: false, alvo: '', equipada: false, ...system }
});

// Ana, do Foundry 14: a pistola na mão (6 de 8), a faca no cinto, o kevlar no tronco, a mochila nas costas com o agente
// dentro, a munição no bolso e o Neural Link instalado.
function doFoundry14() {
  return {
    id: 'ana', nome: 'Ana', role: 'solo', foundry14: { ator: 'ator-ana', versao: 1, importado: '2026-12-01T00:00:00.000Z' }, versao: 1,
    resultado: { stats: { INT: 5, REF: 7, DEX: 6, TECH: 4, COOL: 6, WILL: 6, LUCK: 6, MOVE: 6, BODY: 7, EMP: 5 }, derivados: { hp: 45 }, itens: [] },
    mesa: {
      ator: 'ator-ana', nomeAtor: 'Ana', quando: '2026-12-10T00:00:00.000Z', recebido: '2026-12-10T00:00:00.000Z', geracao: 14,
      stats: { INT: 5, REF: 7, DEX: 6, TECH: 4, COOL: 6, WILL: 6, LUCK: 6, MOVE: 6, BODY: 7, EMP: 4 },
      hp: { atual: 38, max: 45 }, humanidade: { atual: 46, max: 48 }, sorte: { atual: 6, max: 6 }, sp: { cabeca: 0, corpo: 7 }, dinheiro: 1000, ip: 20, reputacao: 1,
      role: { nome: 'solo', rank: 4, habilidades: [] }, roles: [{ id: 'solo', nome: 'solo', rank: 4, habilidades: [] }],
      pericias: [{ nome: 'Handgun', nivel: 6, stat: 'REF' }], lesoes: [],
      moradia: { housing: { custo: 1500, descricao: 'Quitinete' }, lifeStyle: { custo: 100, descricao: 'Kibble' }, traumaTeam: { custo: 0, descricao: '' } },
      itens: [
        {
          id: 'pistola', nome: 'Heavy Pistol', tipo: 'weapon', qtd: 1, uso: 'equipped', uid: 'i:pistola', catalogo: 'core_weapons:heavy-pistol', grade: grade('corpo:maoPrincipal'), tamanho: { l: 2, a: 2, pilha: 1 }, ocupa: ['corpo:maoPrincipal'],
          regra: regra('arma', 'core_weapons:heavy-pistol', { tipo: 'heavyPistol', maos: 1, aDistancia: true, equipada: true }), compat: { aceita: ['heavyPistol'], soSmart: false },
          dano: '3d6', cdt: 2, pericia: 'Handgun', distancia: true, maos: 1, pente: { atual: 6, max: 8 }, municao: 'Heavy Pistol (Basic)', carregada: 'caixa'
        },
        {
          id: 'faca', nome: 'Combat Knife', tipo: 'weapon', qtd: 1, uso: 'carried', uid: '', catalogo: 'core_weapons:combat-knife', grade: { ...grade('cinto'), girado: true }, tamanho: { l: 1, a: 2, pilha: 1 },
          regra: regra('arma', 'core_weapons:combat-knife', { tipo: 'lightMelee', maos: 1, aDistancia: false }), dano: '1d6', cdt: 2, pericia: 'Melee Weapon', distancia: false, maos: 1, pente: null, municao: '', carregada: ''
        },
        {
          id: 'caixa', nome: 'Heavy Pistol (Basic)', tipo: 'ammo', qtd: 20, uso: '', uid: 'i:municao', catalogo: 'core_ammo:heavy-pistol-basic', grade: grade('bolsos'), tamanho: { l: 1, a: 1, pilha: 30 },
          regra: regra('municao', 'core_ammo:heavy-pistol-basic', { tipo: 'heavyPistol' }), compat: { calibre: 'heavyPistol', smart: false }
        },
        {
          id: 'kevlar', nome: 'Kevlar', tipo: 'armor', qtd: 1, uso: 'equipped', uid: '', catalogo: 'core_armor:kevlar-body', grade: grade('corpo:tronco'), tamanho: { l: 3, a: 3, pilha: 1 }, ocupa: ['corpo:tronco'],
          regra: regra('armadura', 'core_armor:kevlar-body', { sp: { cabeca: { max: 0 }, corpo: { max: 7 } }, equipada: true }), cabeca: 0, corpo: 7
        },
        {
          id: 'mochila1', nome: 'Carryall', tipo: 'gear', qtd: 1, uso: 'equipped', uid: '', catalogo: 'core_gear:carryall', grade: grade('corpo:mochila'), tamanho: { l: 2, a: 2, pilha: 1 }, ocupa: ['corpo:mochila'],
          regra: regra('equipamento', 'core_gear:carryall', { uso: 'equipado' })
        },
        { id: 'agente', nome: 'Agent', tipo: 'gear', qtd: 1, uso: 'carried', uid: '', catalogo: 'core_gear:agent', grade: grade('mochila'), tamanho: { l: 1, a: 1, pilha: 1 }, regra: regra('equipamento', 'core_gear:agent', { uso: 'carregando' }) },
        { id: 'neural', nome: 'Neural Link', tipo: 'cyberware', qtd: 1, uso: '', uid: '', catalogo: 'core_cyberware:neural-link', instaladoEm: '', instalado: true, base: true, cyber: { tipo: 'neuralWare', tamanho: 0, slots: 5 } }
      ],
      lugares: [
        { id: 'corpo:maoPrincipal', nome: 'Mão principal', tipo: 'encaixe', uso: 'equipado' }, { id: 'corpo:maoSecundaria', nome: 'Mão secundária', tipo: 'encaixe', uso: 'equipado' },
        { id: 'corpo:cabeca', nome: 'Cabeça', tipo: 'encaixe', uso: 'equipado' }, { id: 'corpo:tronco', nome: 'Tronco', tipo: 'encaixe', uso: 'equipado' },
        { id: 'corpo:deck', nome: 'Cyberdeck', tipo: 'encaixe', uso: 'equipado' }, { id: 'corpo:mochila', nome: 'Mochila nas costas', tipo: 'encaixe', uso: 'equipado' },
        { id: 'coldre', nome: 'Coldre', tipo: 'encaixe', uso: 'carregando' }, { id: 'costas', nome: 'Costas', tipo: 'encaixe', uso: 'carregando' },
        { id: 'corpo:roupa', nome: 'Roupa', tipo: 'lista', uso: 'equipado' }, { id: 'corpo:emUso', nome: 'Em uso', tipo: 'lista', uso: 'equipado' },
        { id: 'bolsos', nome: 'Bolsos', tipo: 'grade', uso: 'carregando', l: 4, a: 2 }, { id: 'cinto', nome: 'Cinto', tipo: 'grade', uso: 'carregando', l: 6, a: 1 },
        { id: 'mochila', nome: 'Mochila', tipo: 'grade', uso: 'carregando', l: 4, a: 4 }, { id: 'esconderijo', nome: 'Esconderijo', tipo: 'grade', uso: 'guardado', l: 8, a: 6 },
        { id: 'organizar', nome: 'Para organizar', tipo: 'lista', uso: null }
      ],
      emCombate: false
    }
  };
}

// Beto, só da criação: a pistola carregada (50 balas na caixa), o deck com um programa, o Neural Link e o agente que ele
// pôs no canto dos bolsos.
function daCriacao() {
  const item = (uid, id, nome, extra = {}) => ({ uid, id, nome, renomear: '', qtd: 1, origem: 'pacote', cyber: false, semHumanidade: false, uso: 'carregando', municao: '', em: '', ...extra });
  return {
    id: 'beto', nome: 'Beto', role: 'netrunner', versao: 3, ip: { ganhos: [{ qtd: 30 }] },
    inventarioCriacao: { 'i:agente': { lugar: 'bolsos', x: 3, y: 1, girado: false } },
    resultado: {
      stats: { INT: 8, REF: 6, DEX: 6, TECH: 7, COOL: 6, WILL: 7, LUCK: 5, MOVE: 5, BODY: 6, EMP: 6 }, derivados: { hp: 45, gravemente: 23, deathSave: 6, humanidade: 60 },
      humanidade: { max: 58, perda: 14, atual: 44, emp: 4 }, role: { id: 'netrunner', nome: 'Netrunner', rank: 4, habilidades: [{ nome: 'Interface', rank: 4 }] }, roles: [{ id: 'netrunner', nome: 'Netrunner', rank: 4, habilidades: [{ nome: 'Interface', rank: 4 }] }],
      pericias: [{ nome: 'Handgun', nivel: 4, stat: 'REF' }, { nome: 'Language (Streetslang)', nivel: 4, stat: 'INT', base: 'Language', tipo: 'Streetslang' }],
      itens: [
        item('i:pistola', 'core_weapons:heavy-pistol', 'Pistola pesada', { uso: 'equipado', municao: 'i:municao' }),
        item('i:municao', 'core_ammo:heavy-pistol-basic', 'Munição básica', { qtd: 50, uso: '' }),
        item('i:kevlar', 'core_armor:kevlar-body', 'Kevlar', { uso: 'equipado' }),
        item('i:deck', 'core_gear:cyberdeck', 'Cyberdeck', { uso: 'equipado' }),
        item('i:sword', 'core_programs:sword', 'Sword', { em: 'i:deck', uso: '' }),
        item('i:neural', 'core_cyberware:neural-link', 'Neural Link', { cyber: true, uso: '', local: '' }),
        item('i:agente', 'core_gear:agent', 'Agente')
      ],
      veiculos: [], dinheiro: { saldo: 420, inicial: 2550 }, moradia: { tipo: 'conteiner', moradia: 'Contêiner de carga', aluguel: 1000, estilo: 'Kibble', custoEstilo: 100 }, pendencias: []
    }
  };
}

// Caio, do Foundry 12: a lista como o CORE antigo a mandava, sem ids, sem regra e sem lugares.
function doFoundry12() {
  return {
    id: 'caio', nome: 'Caio', role: 'tech', foundry: { ator: 'ator-caio', versao: 1, importado: '2026-10-01T00:00:00.000Z' }, versao: 2, resultado: { stats: { BODY: 6, WILL: 5, EMP: 5, REF: 6, DEX: 6, MOVE: 5, LUCK: 5 }, derivados: { hp: 40 }, itens: [] },
    mesa: {
      ator: 'ator-caio', nomeAtor: 'Caio', quando: '2026-10-01T00:00:00.000Z', recebido: '2026-10-01T00:00:00.000Z', stats: { INT: 6, REF: 6, DEX: 6, TECH: 8, COOL: 5, WILL: 5, LUCK: 5, MOVE: 5, BODY: 6, EMP: 5 },
      hp: { atual: 31, max: 40 }, humanidade: { atual: 50, max: 50 }, sorte: { atual: 5, max: 5 }, sp: { cabeca: 0, corpo: 7 }, dinheiro: 233, ip: 5, reputacao: 0, roles: [{ id: 'tech', nome: 'Tech', rank: 4, habilidades: [] }], pericias: [], lesoes: [],
      itens: [
        { nome: 'Heavy Pistol', tipo: 'weapon', qtd: 1, uso: 'equipped', dano: '3d6', cdt: 2, pericia: 'Handgun', distancia: true, maos: 1, pente: { atual: 5, max: 8 }, municao: 'Heavy Pistol (Basic)', dentro: ['Heavy Pistol (Basic)'] },
        { nome: 'Heavy Pistol (Basic)', tipo: 'ammo', qtd: 22, uso: '' },
        { nome: 'Kevlar® (Body)', tipo: 'armor', qtd: 1, uso: 'equipped', cabeca: 0, corpo: 7 },
        { nome: 'Neural Link', tipo: 'cyberware', qtd: 1, uso: '', instalado: true, base: true },
        { nome: 'Agent', tipo: 'gear', qtd: 1, uso: 'carried' },
        { nome: 'Amuleto da avó', tipo: 'gear', qtd: 1, uso: 'carried' }
      ]
    }
  };
}

module.exports = { doFoundry14, daCriacao, doFoundry12, loja };

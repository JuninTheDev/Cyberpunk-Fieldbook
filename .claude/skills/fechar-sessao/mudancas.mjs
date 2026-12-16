// O que mudou com o grupo desde a última sessão (o C156 do sistema do Foundry 14; a escolha 16B do usuário, 2026-12-15): um
// retrato dos personagens quando a sessão fecha, e a lista de quando ele pede a seguinte. Só lê a cópia dos dados que a
// skill trouxe do servidor, e grava o retrato na pasta dos rascunhos (fora do git).
//
//   node mudancas.mjs guardar  <pasta de dados> <campanha> <retrato.json>
//   node mudancas.mjs comparar <pasta de dados> <campanha> <retrato.json>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const eb = valor => `${Number(valor).toLocaleString('pt-BR')}eb`;
const comQtd = ({ nome, qtd }) => (qtd > 1 ? `${qtd}× ${nome}` : nome);
// Onde está, para a lista: em casa, no veículo ou com o personagem (as mãos, os bolsos, a mochila, para organizar). O que está
// dentro de uma mochila fora das costas está onde ela está.
const ondeEsta = (lugar, itens = []) => {
  const dona = /^mochila:(.+)$/.exec(String(lugar ?? ''));
  const onde = dona ? itens.find(item => item.id === dona[1])?.grade?.lugar : lugar;
  return onde === 'esconderijo' ? 'casa' : String(onde ?? '').startsWith('veiculo:') ? 'veiculo' : 'com ele';
};

// O retrato de um personagem, pelo documento da wiki: só o que a comparação usa. null: a mesa ainda não mandou a ficha.
export function retratoDoPersonagem(doc) {
  if (!doc?.mesa || !Array.isArray(doc.mesa.itens)) return null;
  const itens = {};
  for (const item of doc.mesa.itens) {
    const nome = item.nome || 'Sem nome', onde = ondeEsta(item.grade?.lugar, doc.mesa.itens);
    itens[nome] ??= {};
    itens[nome][onde] = (itens[nome][onde] ?? 0) + Math.max(0, Number(item.qtd ?? 1) || 0);
  }
  return { id: doc.id, nome: doc.nome || doc.mesa.nomeAtor || 'Sem nome', quando: doc.mesa.quando ?? null, dinheiro: Number(doc.mesa.dinheiro) || 0, itens };
}
export const retratoDoGrupo = (docs, quando) => ({ quando, personagens: docs.map(retratoDoPersonagem).filter(Boolean) });

const total = lugares => Object.values(lugares ?? {}).reduce((soma, qtd) => soma + qtd, 0);
// O que mudou: [{ nome, novo, dinheiro: { antes, agora }, ganhou, perdeu, guardou, pegou, pedidos, trocas }], um por
// personagem de agora. guardou e pegou: o que foi para casa ou para o veículo, e o que voltou, sem contar o que é novo.
export function mudancasDoGrupo(antes, docs, trocas = []) {
  const desde = String(antes?.quando ?? '');
  return docs.map(doc => {
    const agora = retratoDoPersonagem(doc);
    if (!agora) return null;
    const velho = antes?.personagens?.find(outro => outro.id === doc.id) ?? null;
    const ganhou = [], perdeu = [], guardou = [], pegou = [];
    for (const nome of new Set([...Object.keys(velho?.itens ?? {}), ...Object.keys(agora.itens)])) {
      const de = velho?.itens[nome] ?? {}, para = agora.itens[nome] ?? {};
      const diferenca = total(para) - total(de);
      if (diferenca > 0) ganhou.push({ nome, qtd: diferenca });
      if (diferenca < 0) perdeu.push({ nome, qtd: -diferenca });
      // O que passou de "com ele" para guardado: o que saiu da mão dele e apareceu num guardado (e o contrário).
      const guardado = lugares => (lugares.casa ?? 0) + (lugares.veiculo ?? 0);
      const saiu = (de['com ele'] ?? 0) - (para['com ele'] ?? 0), entrou = guardado(para) - guardado(de);
      if (saiu > 0 && entrou > 0) guardou.push({ nome, qtd: Math.min(saiu, entrou) });
      if (saiu < 0 && entrou < 0) pegou.push({ nome, qtd: Math.min(-saiu, -entrou) });
    }
    const pedidos = (doc.pedidos ?? []).filter(pedido => String(pedido.entregue || pedido.decidido || pedido.criado || '') > desde)
      .map(pedido => ({ status: pedido.status, total: Number(pedido.total) || 0, itens: (pedido.itens ?? []).map(item => ({ nome: item.nome, qtd: Number(item.qtd) || 1 })) }));
    const dele = trocas.filter(troca => troca.estado === 'concluida' && String(troca.atualizada ?? '') > desde).flatMap(troca => ['a', 'b'].filter(lado => troca.lados?.[lado]?.ator === doc.id)
      .map(lado => ({ com: troca.lados[lado === 'a' ? 'b' : 'a'].nome, deu: oQueDeu(troca.lados[lado]), recebeu: oQueDeu(troca.lados[lado === 'a' ? 'b' : 'a']) })));
    return { nome: agora.nome, novo: !velho, dinheiro: { antes: velho?.dinheiro ?? null, agora: agora.dinheiro }, ganhou: velho ? ganhou : [], perdeu, guardou, pegou, pedidos, trocas: dele };
  }).filter(Boolean);
}
const oQueDeu = lado => [...(lado?.oferta?.itens ?? []).map(item => comQtd({ nome: item.nome, qtd: Number(item.qtd) || 1 })), ...(Number(lado?.oferta?.eb) ? [eb(lado.oferta.eb)] : [])].join(', ') || 'nada';

const SITUACAO = { pendente: 'esperando o mestre', aprovado: 'aprovado, falta entregar', entregue: 'entregue', recusado: 'recusado', contraproposta: 'com contraproposta', cancelado: 'cancelado' };
// A lista em texto (Markdown), para o rascunho da sessão. Quem não mudou aparece numa linha só.
export function listaDasMudancas(mudancas, desde) {
  const linhas = [`# O que mudou desde ${desde ? new Date(desde).toLocaleDateString('pt-BR') : 'a última sessão'}`, ''], iguais = [];
  for (const m of mudancas) {
    const dela = [];
    const diferenca = m.dinheiro.antes === null ? 0 : m.dinheiro.agora - m.dinheiro.antes;
    if (m.novo) dela.push(`- Personagem novo, com ${eb(m.dinheiro.agora)}.`);
    if (diferenca) dela.push(`- **Eddies:** ${eb(m.dinheiro.antes)} → ${eb(m.dinheiro.agora)} (${diferenca > 0 ? '+' : ''}${eb(diferenca)})`);
    for (const pedido of m.pedidos) dela.push(`- **Loja:** ${pedido.itens.map(comQtd).join(', ')}, ${eb(pedido.total)} (${SITUACAO[pedido.status] ?? pedido.status})`);
    for (const troca of m.trocas) dela.push(`- **Troca com ${troca.com}:** deu ${troca.deu}; recebeu ${troca.recebeu}`);
    for (const [campo, rotulo] of [['ganhou', 'Tem a mais'], ['perdeu', 'Tem a menos'], ['guardou', 'Guardou'], ['pegou', 'Pegou de volta']]) if (m[campo].length) dela.push(`- **${rotulo}:** ${m[campo].map(comQtd).join(', ')}`);
    if (dela.length) linhas.push(`## ${m.nome}`, '', ...dela, ''); else iguais.push(m.nome);
  }
  if (iguais.length) linhas.push(`Sem mudança: ${iguais.join(', ')}.`, '');
  return linhas.join('\n');
}

const lerJson = arquivo => JSON.parse(fs.readFileSync(arquivo, 'utf8'));
export function personagensDaCampanha(dados, campanha) {
  const pasta = path.join(dados, 'personagens');
  return fs.readdirSync(pasta).filter(nome => nome.endsWith('.json')).map(nome => lerJson(path.join(pasta, nome))).filter(doc => doc?.id && doc.campanha === campanha);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [jeito, dados, campanha, arquivo] = process.argv.slice(2);
  if (!['guardar', 'comparar'].includes(jeito) || !arquivo) {
    console.error('Uso: node mudancas.mjs guardar|comparar <pasta de dados> <campanha> <retrato.json>');
    process.exit(2);
  }
  const docs = personagensDaCampanha(dados, campanha);
  if (jeito === 'guardar') {
    const retrato = retratoDoGrupo(docs, new Date().toISOString());
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, JSON.stringify(retrato, null, 1));
    console.log(`Retrato de ${retrato.personagens.length} personagens em ${arquivo}.`);
  } else {
    const antes = lerJson(arquivo), trocas = path.join(dados, 'personagens', 'trocas', 'trocas.json');
    console.log(listaDasMudancas(mudancasDoGrupo(antes, docs, fs.existsSync(trocas) ? lerJson(trocas).trocas : []), antes.quando));
  }
}

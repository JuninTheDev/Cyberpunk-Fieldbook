// A banca do NPC (o C124; o plano em foundry-sistema/trocas-plano/PLANO.md, seções 3.3 e 6, e as decisões 10 a 12 do
// usuário, 2026-12-04): as regras puras, sem o Foundry. A banca é o contêiner-loja com um vendedor: o estoque é o dele,
// o dinheiro também (acaba, como no CORE: a decisão 12). O jogador monta o negócio (o que leva da banca e o que dá da
// ficha dele); a conta é a do Comprar e a do Vender da ficha do contêiner (custoDaCompra e ofertaDaLoja), somadas, e a
// diferença vai de quem deve. O negócio vira uma troca (o lado a é quem compra, o b é a banca), pronta: a banca "com o
// mestre" (o padrão: a decisão 11) e o item de trama esperam na fila do Balcão; o "balcão aberto" fecha sozinho.
import { TIPOS_QUE_A_LOJA_COMPRA } from '../config.mjs';
import { custoDaCompra, ofertaDaLoja } from '../regras.mjs';
import { conteudoDaMochila } from '../compartilhado/regras-grade.mjs';
import { assinaturaDoItem, LADOS, motivoDoItem, novaTroca, quantidadeDoItem } from '../compartilhado/regras-troca.mjs';
import { ehDeTrama, DE_TRAMA, SO_COM_O_MESTRE } from './regras-balcao.mjs';

export const JEITOS = { mestre: 'Com o mestre', aberto: 'Balcão aberto' };
export const JEITO_PADRAO = 'mestre';
// O que a banca paga na revenda, por padrão (a decisão 10; o CORE paga 100%).
export const REVENDA = 50;
// Os modelos do "Abrir banca": que tipos ela compra, a 50%. "manter" não muda a compra que a loja já tem.
export const MODELOS = {
  fixer: { rotulo: 'Fixer: compra de tudo', tipos: TIPOS_QUE_A_LOJA_COMPRA },
  ripperdoc: { rotulo: 'Ripperdoc: cyberware e drogas', tipos: ['cyberware', 'droga'] },
  armeiro: { rotulo: 'Armeiro: armas, munição, armaduras e upgrades', tipos: ['arma', 'municao', 'armadura', 'upgrade'] },
  manter: { rotulo: 'Manter a compra como está', tipos: null }
};
export const compraDoModelo = chave => {
  const tipos = MODELOS[chave]?.tipos;
  return tipos ? Object.fromEntries(TIPOS_QUE_A_LOJA_COMPRA.map(tipo => [tipo, { compra: tipos.includes(tipo), porcentagem: REVENDA }])) : null;
};

export const BANCA_COM_O_MESTRE = 'A banca negocia com o mestre.';
export const PRECO_MUDOU = 'O preço mudou enquanto você montava o negócio: confira de novo.';
export const NADA = 'Ponha algo no negócio.';

const idDe = item => item?.id ?? item?._id ?? '';
const inteiro = valor => Number.isSafeInteger(valor);

// Por que a banca não compra este item ('' se compra). nomeDoTipo: o nome do tipo para a frase (o Foundry traduz).
export function motivoDaCompra(item, itens, loja, { nomeDoTipo = tipo => tipo } = {}) {
  const motivo = motivoDoItem(item, itens);
  if (motivo) return motivo;
  if (!loja.permissoes?.vender) return `${loja.nome} não compra dos jogadores.`;
  const regra = TIPOS_QUE_A_LOJA_COMPRA.includes(item.type) ? loja.compra?.[item.type] : null;
  if (!regra?.compra) return `${loja.nome} não compra ${nomeDoTipo(item.type)}.`;
  // A banca paga pela mochila, não pelo que está nela (o C161).
  if (conteudoDaMochila(item, itens).length) return `${item.name}: tem coisas dentro; esvazie antes de vender.`;
  return '';
}

// O preço de levar (a banca vende): o do Comprar da ficha do contêiner, na quantidade.
export const precoDeLevar = (item, quantidade) => custoDaCompra(item.type, item.system ?? {}, quantidade);
// O valor de dar (a banca compra): o do Vender, a porcentagem do tipo sobre o preço na quantidade, para baixo. O teto do
// dinheiro da banca vale para o negócio inteiro (a conta), não para cada item.
export const valorDeDar = (item, quantidade, porcentagem) => ofertaDaLoja(item.type, { ...(item.system ?? {}), quantidade }, porcentagem, Infinity);

// As linhas de um lado: o item pelo id, a quantidade inteira dentro da pilha, uma vez cada.
function linhas(pedidos, itens, { dono, valor, motivoDoLado }) {
  const motivos = [], vistos = new Set(), resultado = [];
  for (const pedido of pedidos ?? []) {
    const id = String(pedido?.id ?? ''), quantidade = Number(pedido?.quantidade);
    const item = itens.find(outro => idDe(outro) === id);
    if (!item) { motivos.push(`${pedido?.nome || 'Um item'} já não está com ${dono}.`); continue; }
    if (vistos.has(id)) { motivos.push(`${item.name} está duas vezes no negócio.`); continue; }
    vistos.add(id);
    const pilha = quantidadeDoItem(item);
    if (!inteiro(quantidade) || quantidade < 1 || quantidade > pilha) { motivos.push(`${item.name}: escolha uma quantidade entre 1 e ${pilha}.`); continue; }
    const motivo = motivoDoLado(item);
    if (motivo) { motivos.push(motivo); continue; }
    resultado.push({ id, nome: item.name, tipo: item.type, quantidade, valor: valor(item, quantidade), assinatura: assinaturaDoItem(item, itens) });
  }
  return { linhas: resultado, motivos };
}

// A conta do negócio: o que leva da banca ({ id, quantidade }) e o que dá da ficha. A banca: { id, nome, dinheiro,
// permissoes, compra, itens }; quem compra: { id, nome, dinheiro, itens }. total > 0: quem compra paga; total < 0: a
// banca paga. Os motivos dizem por que não fecha (vazio = fecha).
export function contaDoNegocio({ leva = [], da = [] } = {}, { loja, comprador, nomeDoTipo } = {}) {
  const levar = linhas(leva, loja.itens, { dono: loja.nome, valor: precoDeLevar, motivoDoLado: item => motivoDoItem(item, loja.itens) });
  const dar = linhas(da, comprador.itens, {
    dono: comprador.nome, valor: (item, quantidade) => valorDeDar(item, quantidade, loja.compra?.[item.type]?.porcentagem ?? 0),
    motivoDoLado: item => motivoDaCompra(item, comprador.itens, loja, { nomeDoTipo })
  });
  const levado = levar.linhas.reduce((soma, linha) => soma + linha.valor, 0);
  const dado = dar.linhas.reduce((soma, linha) => soma + linha.valor, 0);
  const total = levado - dado;
  const motivos = [...levar.motivos, ...dar.motivos];
  if (!levar.linhas.length && !dar.linhas.length && !motivos.length) motivos.push(NADA);
  const dinheiro = Math.trunc(Number(comprador.dinheiro) || 0), caixa = Math.trunc(Number(loja.dinheiro) || 0);
  if (total > dinheiro) motivos.push(`Faltam ${total - dinheiro}eb: ${comprador.nome} tem ${dinheiro}eb.`);
  if (-total > caixa) motivos.push(`${loja.nome} só tem ${caixa}eb.`);
  return { leva: levar.linhas, da: dar.linhas, levado, dado, total, motivos };
}

// A frase da diferença, sem sinal: quem paga quanto.
export function fraseDoTotal(total, { loja }) {
  if (total > 0) return `Você paga ${total}eb`;
  if (total < 0) return `${loja} te paga ${-total}eb`;
  return 'Sai elas por elas';
}

// O negócio como troca: o lado a é quem compra (dá os itens e, se deve, os eb), o b é a banca (dá o que foi levado e, se
// deve, os eb). Já vem pronta (quem fecha é o jogador, pela conta; o mestre aprova na fila, se for o caso).
export function negocioComoTroca(conta, { id, comprador, loja, criador = '', agora = 0, jeito = JEITO_PADRAO, vendedor = '' }) {
  const troca = novaTroca({ id, a: { id: comprador.id, nome: comprador.nome }, b: { id: loja.id, nome: loja.nome }, criador, agora });
  const oferta = (lista, eb) => ({ itens: lista.map(({ id: item, quantidade, nome, assinatura }) => ({ id: item, quantidade, nome, assinatura })), eb });
  troca.lados.a.oferta = oferta(conta.da, Math.max(0, conta.total));
  troca.lados.b.oferta = oferta(conta.leva, Math.max(0, -conta.total));
  for (const lado of LADOS) { troca.lados[lado].travou = 0; troca.lados[lado].fechou = 0; }
  troca.estado = 'pronta';
  troca.loja = { jeito: Object.hasOwn(JEITOS, jeito) ? jeito : JEITO_PADRAO, vendedor, total: conta.total };
  return troca;
}

// Por que o negócio vai para a fila do mestre ([] se fecha sozinho): a chave "Só com o mestre", a banca com o mestre e o
// item de trama (de qualquer lado), e a pechincha (o C125). O limite e o cyberware da troca entre jogadores não valem na banca: o preço é o da
// tabela.
export function motivosDaBanca(troca, atores, { modo = 'livres', sistema = '' } = {}) {
  if (modo === 'mestre') return [SO_COM_O_MESTRE];
  const motivos = [];
  if (troca.loja?.jeito !== 'aberto') motivos.push(BANCA_COM_O_MESTRE);
  const trama = LADOS.some(lado => troca.lados[lado].oferta.itens.some(o => ehDeTrama(atores[lado]?.itens?.find(item => idDe(item) === o.id), sistema)));
  if (trama) motivos.push(DE_TRAMA);
  if (troca.loja?.pechincha) motivos.push(motivoDaPechincha(troca.lados.a.nome, troca.loja.pechincha.total));
  return motivos;
}

// ---------------- A pechincha e a contraproposta (o C125) ----------------
// "Pechinchar é do Fixer": COOL + Negociação + Operator + 1d10, um teste enfrentado contra o vendedor (a wiki,
// system-rules.js; a rolagem é a da Role, regras.ROLAGENS_DE_ROLE). A pechincha sempre passa pelo mestre, que rola o
// vendedor (ou decide na cena) e escolhe o preço: o ganho por Rank da tabela do Operator não está na wiki nem no CORE (a
// decisão 9 fica com o usuário; a dúvida no MIGRATION_STATUS). Uma pechincha por negócio: a recusada ou a desistida não
// se tenta de novo na mesma banca até um negócio fechar. O mestre também contrapropõe sem pechincha (o preço que a cena
// combinou); quem negocia aceita ou desiste.
export const SO_DO_FIXER = 'Pechinchar é do Fixer.';
export const JA_PECHINCHOU = 'Você já pechinchou nesta banca: até um negócio fechar, o preço é o da tabela.';
export const ROLAGEM_USADA = 'Esta rolagem já foi usada numa pechincha.';
export const motivoDaPechincha = (nome, total) => `Pechincha: ${nome} rolou ${total}.`;

// O teste enfrentado: quem pechincha precisa superar o vendedor; o empate é do vendedor (a wiki, "Teste resistido").
export function resultadoDaPechincha(deQuem, doVendedor) {
  if (!Number.isFinite(deQuem) || !Number.isFinite(doVendedor)) return null;
  return deQuem > doVendedor ? 'venceu' : 'perdeu';
}

// O total com um desconto a favor de quem negocia, em pontos percentuais: quem paga, paga menos (para cima); a banca que
// paga, paga mais (para baixo). Sempre inteiro.
export function totalComDesconto(total, porcento) {
  const p = Number(porcento);
  if (!inteiro(total) || !inteiro(p) || p < 0 || p > 100) return total;
  if (total > 0) return Math.ceil(Math.round(total * (100 - p)) / 100);
  if (total < 0) return -Math.floor(Math.round(-total * (100 + p)) / 100);
  return 0;
}

// Já pechinchou nesta banca? Desde o último negócio fechado entre os dois, algum teve pechincha (o negócio sem
// pechincha no meio não apaga a que falhou).
export function pechinchaRepetida(trocas, ator, loja) {
  const negocios = trocas.filter(t => t.loja && t.lados.a.ator === ator && t.lados.b.ator === loja).sort((x, y) => (y.atualizada ?? 0) - (x.atualizada ?? 0));
  for (const negocio of negocios) {
    if (negocio.estado === 'concluida') return false;
    if (negocio.loja.pechincha) return true;
  }
  return false;
}

// A contraproposta aceita: os eurodólares saem de quem deve pelo total novo (os itens ficam).
export function contraComoTroca(troca, total) {
  const nova = structuredClone(troca);
  nova.lados.a.oferta.eb = Math.max(0, total);
  nova.lados.b.oferta.eb = Math.max(0, -total);
  nova.loja.tabela = troca.loja.total;
  nova.loja.total = total;
  delete nova.loja.contra;
  return nova;
}

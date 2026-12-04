// O Balcão do mestre (o C123; o plano em foundry-sistema/trocas-plano/PLANO.md, seção 3.4, e a decisão 3): as regras
// puras, sem o Foundry. A troca entre os jogadores é livre e vai para a fila do mestre só acima do limite (500eb num dos
// lados, os eurodólares mais o preço do que vai), com cyberware ou com um item de trama (o mestre o marca na ficha do
// item). A chave do Balcão muda isso: "Só com o mestre" manda todas para a fila; "Travadas" não deixa nenhuma começar
// nem fechar. O "Estornar" é a troca ao contrário: o que chegou a cada lado volta para quem deu.
import { custoDaCompra } from '../regras.mjs';
import { arvoreDoItem, LADOS, novaTroca, outroLado } from '../compartilhado/regras-troca.mjs';

export const MODOS = { livres: 'Livres', mestre: 'Só com o mestre', travadas: 'Travadas' };
export const MODO_PADRAO = 'livres';
export const LIMITE = 500;
export const REGISTRO_MAXIMO = 200;
export const TRAVADAS = 'As trocas estão fechadas agora: o mestre travou.';
export const SO_COM_O_MESTRE = 'O mestre aprova todas as trocas agora.';
export const DE_TRAMA = 'Leva um item de trama.';
export const CYBERWARE = 'Leva cyberware.';
export const passaDoLimite = limite => `Passa de ${limite}eb.`;

// O item marcado de trama (a flag do sistema, que só o mestre muda).
export const ehDeTrama = (item, sistema) => Boolean(item?.flags?.[sistema]?.trama);

// O que vai numa oferta: cada item oferecido com o que está instalado nele.
function partesDaOferta(oferta, itens) {
  return (oferta?.itens ?? []).flatMap(o => {
    const item = itens.find(i => i.id === o.id);
    return item ? [{ item, quantidade: Number(o.quantidade) || 1, arvore: arvoreDoItem(item, itens) }] : [];
  });
}

// O valor de uma oferta: os eurodólares e o preço do que vai (o item na quantidade oferecida e o que está instalado
// nele, pelo preço do contêiner: a munição pelo lote).
export function valorDaOferta(oferta, itens) {
  let valor = Math.max(0, Math.trunc(Number(oferta?.eb) || 0));
  for (const { item, quantidade, arvore } of partesDaOferta(oferta, itens)) {
    valor += custoDaCompra(item.type, item.system, quantidade);
    for (const parte of arvore.slice(1)) valor += custoDaCompra(parte.type, parte.system);
  }
  return valor;
}

// Por que a troca vai para a fila do mestre ([] se não vai). Os atores puros (os itens com as flags) de cada lado.
export function motivosDoBalcao(troca, atores, { modo = MODO_PADRAO, limite = LIMITE, sistema = '' } = {}) {
  if (modo === 'mestre') return [SO_COM_O_MESTRE];
  const partes = lado => partesDaOferta(troca.lados[lado].oferta, atores[lado]?.itens ?? []).flatMap(p => p.arvore);
  const motivos = [];
  if (LADOS.some(lado => valorDaOferta(troca.lados[lado].oferta, atores[lado]?.itens ?? []) > limite)) motivos.push(passaDoLimite(limite));
  if (LADOS.some(lado => partes(lado).some(item => item.type === 'cyberware'))) motivos.push(CYBERWARE);
  if (LADOS.some(lado => partes(lado).some(item => ehDeTrama(item, sistema)))) motivos.push(DE_TRAMA);
  return motivos;
}

// A linha do registro da troca feita: quem deu o quê, os eurodólares de cada lado e o que chegou (os itens criados em
// quem recebeu, na quantidade que chegou), para o estorno.
export function linhaDoRegistro(troca, { numero, quando, criados = [], descrever }) {
  const lado = l => ({ ator: troca.lados[l].ator, nome: troca.lados[l].nome, deu: descrever(troca.lados[l]), eb: Math.max(0, Number(troca.lados[l].oferta.eb) || 0) });
  return { id: troca.id, numero, quando, aprovada: Boolean(troca.balcao), a: lado('a'), b: lado('b'),
    criados: criados.map(({ ator, id, quantidade }) => ({ ator, id, quantidade })), estornada: 0 };
}

// Guarda as últimas linhas (a mais nova no fim).
export const podarRegistro = registro => registro.slice(-REGISTRO_MAXIMO);

// O estorno como troca: cada lado devolve o que chegou a ele (os itens criados) e os eurodólares que recebeu (os que o
// outro deu). Pronta, sem travas a conferir: quem a executa é o mestre.
export function estornoComoTroca(linha, { id, criador = '', agora = 0 }) {
  const troca = novaTroca({ id, a: { id: linha.a.ator, nome: linha.a.nome }, b: { id: linha.b.ator, nome: linha.b.nome }, criador, agora });
  for (const lado of LADOS) {
    troca.lados[lado].oferta = { itens: linha.criados.filter(c => c.ator === linha[lado].ator).map(({ id: item, quantidade }) => ({ id: item, quantidade })), eb: linha[outroLado(lado)].eb };
    troca.lados[lado].travou = 0;
    troca.lados[lado].fechou = 0;
  }
  troca.estado = 'pronta';
  return troca;
}

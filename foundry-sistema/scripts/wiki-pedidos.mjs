// Um pedido da wiki por vez neste navegador. A entrega de cada minuto (`entregarPedidos`) e a do mestre (a janela
// "Personagens da wiki" ou a macro) podiam pegar o mesmo pedido juntas: a segunda ou avisava que ele "já foi resolvido"
// (a wiki, `api-personagens.js`, recusa marcar de novo), ou, se as duas conferissem os itens da ficha antes de qualquer
// uma criá-los, entregava em dobro (os itens e o dinheiro). Quem chega com o pedido em curso espera a mesma entrega; a
// entrega de cada minuto, que leu a lista da wiki antes, pula o que este navegador já está entregando ou já entregou.
// Entregar de novo, à mão, um pedido já entregue continua chegando à wiki (e ela recusa, sem nada em dobro).
export function umaEntregaPorVez(entregar) {
  const emCurso = new Map();
  const entregues = new Set();
  const chave = (wikiId, pedido) => `${wikiId}:${pedido?.id}`;
  const porVez = (ator, wikiId, pedido) => {
    const id = chave(wikiId, pedido);
    if (emCurso.has(id)) return emCurso.get(id);
    const entrega = Promise.resolve().then(() => entregar(ator, wikiId, pedido))
      .then(resultado => { if (resultado?.ok) entregues.add(id); return resultado; })
      .finally(() => emCurso.delete(id));
    emCurso.set(id, entrega);
    return entrega;
  };
  porVez.ocupado = (wikiId, pedido) => emCurso.has(chave(wikiId, pedido)) || entregues.has(chave(wikiId, pedido));
  return porVez;
}

// A conta do pedido na entrega (o C72 e o C118). O presente do mestre (a wiki só o marca quando quem dá é o mestre) não
// cobra: o valor do catálogo fica anotado só na wiki, e o extrato diz "Recompensa do mestre". A compra cobra o total. A
// mesma conta confere o dinheiro na mesa, então um presente nunca para por falta de dinheiro.
export function cobrancaDoPedido(pedido) {
  const presente = pedido?.presente === true;
  const nomes = (pedido?.itens || []).map(linha => linha.nome).join(', ');
  return { presente, valor: presente ? 0 : Number(pedido?.total) || 0, motivo: `${presente ? 'Recompensa do mestre' : 'Compra na wiki'}: ${nomes}` };
}

// O aviso ao mestre depois da entrega: o presente diz que é presente.
export function avisoDaEntrega(nomeDoAtor, pedido, notas = []) {
  const extra = notas.length ? ` ${notas.join(' ')}` : '';
  return pedido?.presente === true ? `Wiki: presente do mestre para ${nomeDoAtor} entregue na ficha.${extra}` : `Wiki: pedido de ${nomeDoAtor} entregue na ficha.${extra}`;
}

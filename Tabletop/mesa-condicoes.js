// As condições de um token: as que a mesa já conhece (caído, inconsciente, agarrado, Suprimido, os ferimentos) e as que o
// mestre liga e desliga à mão (cego, em chamas, envenenado…). Para o servidor (mesa-gestos-servidor.js), a página e os
// testes. A condição só mostra: nenhuma muda uma conta. Os nomes são os da wiki e os do sistema da mesa no Foundry.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MesaCondicoes = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  // O desenho: linhas num quadro de 24 × 24, como os outros ícones da mesa (serve para o SVG e para o Path2D do mapa).
  // Ligadas à mão (o id fica guardado no token: não troque).
  const MANUAIS = [
    { id: 'cego', nome: 'Cego', cor: '#f1f0df', d: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM5 4l14 16' },
    { id: 'surdo', nome: 'Surdo', cor: '#f1f0df', d: 'M7 10a5 5 0 0 1 10 0c0 3.5-3.5 4-3.5 7.5A2.8 2.8 0 0 1 8.5 19M10 10.5a2 2 0 0 1 4 0M5 4l14 16' },
    { id: 'emChamas', nome: 'Em chamas', cor: '#ff8a3d', d: 'M13 3c.5 4 5.5 6 5.5 11.5a6.5 6.5 0 0 1-13 0C5.5 12 7 10.5 8 9c.3 2 1 3 2.2 3.5C10.8 9.5 10.5 6 13 3z' },
    { id: 'envenenado', nome: 'Envenenado', cor: '#57e389', d: 'M9 3h6M10 3v6l-4.5 8A2.7 2.7 0 0 0 8 21h8a2.7 2.7 0 0 0 2.5-4L14 9V3M7.5 15h9' },
    { id: 'sangrando', nome: 'Sangrando', cor: '#ff3158', d: 'M12 3c3.5 4.2 6 7.3 6 11a6 6 0 0 1-12 0c0-3.7 2.5-6.8 6-11zM9.5 14.5A2.5 2.5 0 0 0 12 17' },
    { id: 'invisivel', nome: 'Invisível', cor: '#9fe8ff', d: 'M6 20.5V10a6 6 0 0 1 12 0v10.5l-3-2-3 2-3-2zM10 10.5h.01M14 10.5h.01' },
    { id: 'drogado', nome: 'Drogado', cor: '#c58bff', d: 'M3.3 14.3l11-11a4.5 4.5 0 0 1 6.4 6.4l-11 11a4.5 4.5 0 0 1-6.4-6.4zM8.8 8.8l6.4 6.4' },
    { id: 'ciberpsicose', nome: 'Ciberpsicose', cor: '#ff5ec4', d: 'M6 21v-4.5A8 8 0 1 1 19.5 11l1.5 3h-2v3.5h-4V21M13.5 6l-4 4.5h4L10.5 15' },
    { id: 'dormindo', nome: 'Dormindo', cor: '#a9aeaa', d: 'M4 5h8l-8 9h8M14.5 12.5H20L14.5 19H20' },
    { id: 'preso', nome: 'Preso', cor: '#f1f0df', d: 'M7 20a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17 20a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11 16h2M7 12V7a5 5 0 0 1 10 0v5' },
    { id: 'semAr', nome: 'Sem ar', cor: '#4cc9ff', d: 'M9 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM17 9.5A3 3 0 1 0 17 3.5 3 3 0 0 0 17 9.5zM18.5 17.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z' },
    { id: 'eletrocutado', nome: 'Eletrocutado', cor: '#4cc9ff', d: 'M13.5 3L5 13.5h6L10 21l9-11h-6.5z' },
    { id: 'radiacao', nome: 'Radiação', cor: '#f8ef02', d: 'M12 13.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4zM10.1 8.7L7.5 4.2A9 9 0 0 1 16.5 4.2L13.9 8.7A3.8 3.8 0 0 0 10.1 8.7zM15.8 12L21 12A9 9 0 0 1 16.5 19.8L13.9 15.3A3.8 3.8 0 0 0 15.8 12zM10.1 15.3L7.5 19.8A9 9 0 0 1 3 12L8.2 12A3.8 3.8 0 0 0 10.1 15.3z' },
    { id: 'cobertura', nome: 'Em cobertura', cor: '#00ffd2', d: 'M12 3l8 3v6c0 4.5-3.4 7.6-8 9-4.6-1.4-8-4.5-8-9V6z' }
  ];
  // As que a mesa já conhece (a luta e o HP), da mais grave para a menos grave. estado: a operação token.estado liga e
  // desliga; as outras saem do HP, do agarrão ou do ataque.
  const DA_MESA = [
    { id: 'morto', nome: 'Morto', cor: '#ff3158', estado: true, d: 'M5 11a7 7 0 0 1 14 0v4.5l-3 1V20H8v-3.5l-3-1zM9.5 11.5h.01M14.5 11.5h.01M12 14.5v1.5' },
    { id: 'mortal', nome: 'Mortalmente Ferido', cor: '#ff3158', d: 'M3 12.5h4l2-7 4 14 3-9 1.5 2H21' },
    { id: 'grave', nome: 'Gravemente Ferido', cor: '#ff8a3d', d: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z' },
    { id: 'inconsciente', nome: 'Inconsciente', cor: '#a9aeaa', estado: true, d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM7.5 8.5l3 3M10.5 8.5l-3 3M13.5 8.5l3 3M16.5 8.5l-3 3M9 16.5h6' },
    { id: 'caido', nome: 'Caído', cor: '#f8ef02', estado: true, d: 'M5.5 16.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9.5 16h5l2.5-3.5 3.5 3.5M3 20.5h18M12 4v5M9.5 7l2.5 2.5L14.5 7' },
    { id: 'agarrado', nome: 'Agarrado', cor: '#ff3158', d: 'M9.5 7.5H7.5a4.5 4.5 0 0 0 0 9h2M14.5 7.5h2a4.5 4.5 0 0 1 0 9h-2M8.5 12h7' },
    { id: 'agarrando', nome: 'Agarrando', cor: '#f8ef02', d: 'M9.5 7.5H7.5a4.5 4.5 0 0 0 0 9h2M14.5 7.5h2a4.5 4.5 0 0 1 0 9h-2' },
    { id: 'suprimido', nome: 'Suprimido', cor: '#ff8a3d', d: 'M12 3v9M8 8.5l4 4 4-4M4 16.5h16M4 20.5h16' },
    // Os efeitos das munições (mesa-combate.js): o flashbang e o gás nos olhos, e o EMP. O fogo e o sono usam as de mão.
    { id: 'ofuscado', nome: 'Ofuscado', cor: '#f8ef02', d: 'M3 12s3.5-5.5 9-5.5 9 5.5 9 5.5-3.5 5.5-9 5.5S3 12 3 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 2.5v2M4.5 4.5l1.5 1.5M19.5 4.5L18 6' },
    { id: 'emp', nome: 'EMP', cor: '#4cc9ff', d: 'M13.5 3L5 13.5h6L10 21l9-11h-6.5zM3 3l3 3M21 21l-3-3' }
  ];
  const TODAS = new Map([...DA_MESA, ...MANUAIS].map(item => [item.id, item]));
  const ehManual = id => MANUAIS.some(item => item.id === id);

  // O que vem de fora (a página, uma mesa antiga): só as que existem, sem repetir, na ordem da lista.
  function limpar(lista) {
    const pedidas = new Set((Array.isArray(lista) ? lista : []).map(String));
    return MANUAIS.filter(item => pedidas.has(item.id)).map(item => item.id);
  }
  // As das munições: o fogo (token.fogo) e os efeitos que duram (token.efeitos: sono, flashbang, gás, EMP). E os perigos
  // do ambiente que ficam (token.eletrocucao, token.semAr, token.radiacao) e a cobertura (token.cobertura).
  const DO_EFEITO = { sono: 'dormindo', flashbang: 'ofuscado', gas: 'ofuscado', emp: 'emp' };
  const efeitosDe = token => [token.fogo && 'emChamas', token.eletrocucao && 'eletrocutado', token.semAr && 'semAr', token.radiacao && 'radiacao', token.cobertura && 'cobertura',
    ...(Array.isArray(token.efeitos) ? token.efeitos : []).map(efeito => DO_EFEITO[efeito && efeito.id])];
  // As condições do token como a pessoa o recebe, com o nome e o desenho: o mapa, o HUD, o cartão e o combate usam esta.
  function doToken(token) {
    if (!token) return [];
    const papel = token.agarrao && token.agarrao.papel;
    const ligadas = [
      token.morto ? 'morto' : token.estado === 'Mortalmente Ferido' ? 'mortal' : token.estado === 'Gravemente Ferido' ? 'grave' : '',
      token.inconsciente && 'inconsciente', token.caido && 'caido', papel === 'agarrado' && 'agarrado', papel === 'agarrando' && 'agarrando',
      token.suprimido && 'suprimido', ...efeitosDe(token), ...limpar(token.condicoes)
    ];
    return [...new Set(ligadas.filter(Boolean))].map(id => TODAS.get(id));
  }
  // O ícone em HTML. Sem cor, o da condição; com titulo, quem lê a tela ouve o nome.
  function svg(id, { titulo = false } = {}) {
    const item = TODAS.get(id);
    if (!item) return '';
    return `<svg class="cond-icone" viewBox="0 0 24 24" style="color:${item.cor}"${titulo ? ` role="img" aria-label="${item.nome}"` : ' aria-hidden="true"'}><path d="${item.d}"/></svg>`;
  }

  return { MANUAIS, DA_MESA, TODAS, ehManual, limpar, doToken, svg };
});

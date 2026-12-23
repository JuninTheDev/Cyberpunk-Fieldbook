// Os tokens dinâmicos (M28, onda 3), o que o servidor guarda e confere: a folha de quadros de um personagem ou de um NPC (uma
// imagem só, com os quadros do mesmo tamanho em 8 colunas), para onde o token está virado e se está armado. Qual quadro
// aparece é regra do sistema do Foundry 14 (foundry-sistema/scripts/regras-token-dinamico.mjs), no navegador.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.mesaArte = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const COLUNAS = 8;
  const DIRECOES = [0, 45, 90, 135, 180, 225, 270, 315];
  const CHAVES = [...['parado', 'caminhando', 'mirando'].flatMap(pose => DIRECOES.map(direcao => pose + '-' + direcao)), 'ferido-leve', 'ferido-grave', 'caido', 'incapacitado', 'morto'];
  const ESCALA = { min: 60, max: 250, padrao: 125 };
  // O token com folha anda mais devagar que os outros, para o passo aparecer (em quadrados por segundo e ms).
  const ANDAR = { velocidade: 3, max: 4500 };
  const inteiro = (valor, min, max, padrao) => { const n = Math.round(Number(valor)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao; };

  // A arte conferida: { ativo, folha (a mídia), l, a (o quadro, em px), quadros (as chaves, na ordem da folha), escala (%),
  // angulos: { inicio, sentido } (a calibração) }. null: sem folha ou sem quadro.
  function limpar(dados) {
    const de = dados && typeof dados === 'object' ? dados : {};
    const quadros = [...new Set((Array.isArray(de.quadros) ? de.quadros : []).map(String))].filter(chave => CHAVES.includes(chave));
    // Uma chave que não existe tiraria as outras do lugar na folha.
    if (!de.folha || !quadros.length || quadros.length !== de.quadros.length) return null;
    const angulos = de.angulos && typeof de.angulos === 'object' ? de.angulos : {};
    return {
      ativo: de.ativo !== false, folha: String(de.folha), l: inteiro(de.l, 8, 1024, 256), a: inteiro(de.a, 8, 1024, 256), quadros, escala: inteiro(de.escala, ESCALA.min, ESCALA.max, ESCALA.padrao),
      angulos: { inicio: DIRECOES.includes(Number(angulos.inicio)) ? Number(angulos.inicio) : 0, sentido: angulos.sentido === 'antihorario' ? 'antihorario' : 'horario' }
    };
  }
  // Onde o quadro está na folha. null: ela não o tem.
  function lugarDoQuadro(arte, chave) {
    const i = arte.quadros.indexOf(chave);
    return i < 0 ? null : { x: (i % COLUNAS) * arte.l, y: Math.floor(i / COLUNAS) * arte.a, l: arte.l, a: arte.a };
  }

  // O giro de quem vai de a para b, como o do Foundry: 0° virado para baixo (para quem olha), 90° para a esquerda, 180° para
  // cima, 270° para a direita. null: não saiu do lugar.
  function giroEntre(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (!dx && !dy) return null;
    return ((Math.round(Math.atan2(-dx, dy) * 180 / Math.PI) % 360) + 360) % 360;
  }
  // O do fim de um caminho: o último trecho em que ele andou.
  function giroDoCaminho(pontos) {
    for (let i = (pontos || []).length - 1; i > 0; i -= 1) { const giro = giroEntre(pontos[i - 1], pontos[i]); if (giro !== null) return giro; }
    return null;
  }
  const limparGiro = valor => (Number.isFinite(Number(valor)) ? ((Math.round(Number(valor)) % 360) + 360) % 360 : 0);

  // Armado: o personagem, com uma arma equipada na ficha e na mão (não a largada). O NPC não diz o que tem na mão: está
  // armado enquanto está no combate, com arma que não largou.
  function armado(token, noCombate) {
    const naMao = (token.armas || []).filter(arma => !arma.largada);
    return token.tipo === 'pj' ? naMao.some(arma => arma.uso === 'equipado') : Boolean(noCombate) && naMao.length > 0;
  }

  const FERIMENTOS = { 'Levemente Ferido': 'leve', 'Gravemente Ferido': 'grave', 'Mortalmente Ferido': 'mortal' };
  // O estado do token como as regras do sistema pedem.
  const estadoDo = token => ({ ferimento: FERIMENTOS[token.estado] || 'ileso', morto: Boolean(token.morto), inconsciente: Boolean(token.inconsciente), caido: Boolean(token.caido), armado: Boolean(token.armado) });

  return { COLUNAS, DIRECOES, CHAVES, ESCALA, ANDAR, limpar, lugarDoQuadro, giroEntre, giroDoCaminho, limparGiro, armado, estadoDo };
});

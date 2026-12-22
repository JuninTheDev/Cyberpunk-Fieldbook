// O explorado: o que um jogador já viu de uma cena, numa grade de células pequenas sobre o mapa (um byte por célula na
// memória; guardado e mandado como uma tira de comprimentos em base64, umas centenas de bytes). A mesma conta no servidor,
// que guarda o de cada conta (mesa-nevoa.js), e no navegador, que desenha a penumbra enquanto o token anda.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.mesaExplorado = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  // Até 320 células no lado maior do mapa, e nenhuma menor que 12 px.
  const MAX_CELULAS = 320;
  const MIN_CELULA = 12;
  function novo(largura, altura) {
    const celula = Math.max(MIN_CELULA, Math.ceil(Math.max(largura, altura) / MAX_CELULAS));
    const colunas = Math.max(1, Math.ceil(largura / celula));
    const linhas = Math.max(1, Math.ceil(altura / celula));
    return { celula, colunas, linhas, vistas: new Uint8Array(colunas * linhas) };
  }

  // As células com o centro dentro do polígono, linha por linha: por(indice) para cada uma.
  function percorrer(mapa, pontos, por) {
    if (pontos.length < 3) return;
    const { celula, colunas, linhas } = mapa;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const p of pontos) { if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    const primeira = Math.max(0, Math.ceil(y0 / celula - 0.5));
    const ultima = Math.min(linhas - 1, Math.floor(y1 / celula - 0.5));
    const cortes = [];
    for (let linha = primeira; linha <= ultima; linha += 1) {
      const y = (linha + 0.5) * celula;
      cortes.length = 0;
      for (let i = 0, j = pontos.length - 1; i < pontos.length; j = i, i += 1) {
        const a = pontos[j];
        const b = pontos[i];
        if ((a.y <= y) !== (b.y <= y)) cortes.push(a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x));
      }
      cortes.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cortes.length; k += 2) {
        const de = Math.max(0, Math.ceil(cortes[k] / celula - 0.5));
        const ate = Math.min(colunas - 1, Math.floor(cortes[k + 1] / celula - 0.5));
        for (let coluna = de; coluna <= ate; coluna += 1) por(linha * colunas + coluna, coluna, linha);
      }
    }
  }
  // As células que alguma luz alcança (o polígono dela, o raio e o cone). luzes: [{ x, y, raio, angulo, direcao }].
  // guardadas: um Map com as células de cada luz, para não refazer as que não mudaram (a luz e as paredes perto dela).
  function iluminadas(mapa, V, paredes, luzes, largura, altura, guardadas = new Map()) {
    const claras = new Uint8Array(mapa.vistas.length);
    for (const luz of luzes) {
      if (!(luz.raio > 0)) continue;
      const { perto, marca } = V.pertoDe(paredes, luz, luz.raio, V.LUZ);
      const chave = `${luz.x}|${luz.y}|${luz.raio}|${luz.angulo || 360}|${luz.direcao || 0}|${marca}`;
      let celulas = guardadas.get(chave);
      if (!celulas) {
        celulas = [];
        percorrer(mapa, V.poligono(perto, luz, largura, altura, undefined, { tipo: V.LUZ, raio: luz.raio }), (i, coluna, linha) => {
          const p = { x: (coluna + 0.5) * mapa.celula, y: (linha + 0.5) * mapa.celula };
          if ((p.x - luz.x) ** 2 + (p.y - luz.y) ** 2 <= luz.raio ** 2 && V.noCone(luz, p)) celulas.push(i);
        });
        if (guardadas.size > 400) guardadas.delete(guardadas.keys().next().value);
        guardadas.set(chave, celulas);
      }
      for (const i of celulas) claras[i] = 1;
    }
    return claras;
  }
  // Marca o que este olho vê agora: o polígono dele e, sem a luz global, só o alcance e o que está iluminado. Devolve
  // quantas células eram novas. claras: as células iluminadas (de iluminadas), ou null com a luz global. escuras: as
  // células nas trevas (de iluminadas, com as trevas no lugar das luzes), que só a visão no escuro marca, no alcance.
  function marcar(mapa, olho, poligono, claras = null, escuras = null) {
    let novas = 0;
    const alcance = olho.alcance ?? Infinity;
    percorrer(mapa, poligono, (i, coluna, linha) => {
      if (mapa.vistas[i]) return;
      const naTreva = Boolean(escuras && escuras[i]);
      if (naTreva && !olho.escuro) return;
      if (naTreva || (claras && !claras[i])) {
        const dx = (coluna + 0.5) * mapa.celula - olho.x;
        const dy = (linha + 0.5) * mapa.celula - olho.y;
        if (dx * dx + dy * dy > alcance * alcance) return;
      }
      mapa.vistas[i] = 1;
      novas += 1;
    });
    return novas;
  }
  const quantas = mapa => mapa.vistas.reduce((soma, v) => soma + v, 0);

  // ---------------- Guardar e mandar ----------------
  // As células em sequência viram os comprimentos das tiras, começando pela não vista (não vistas, vistas, não vistas…),
  // em números de 7 bits por byte.
  const paraBase64 = bytes => (typeof Buffer === 'function' ? Buffer.from(bytes).toString('base64') : btoa(String.fromCharCode.apply(null, bytes)));
  const deBase64 = texto => (typeof Buffer === 'function' ? Uint8Array.from(Buffer.from(texto, 'base64')) : Uint8Array.from(atob(texto), ch => ch.charCodeAt(0)));
  function empacotar(mapa) {
    const bytes = [];
    const por = n => { let resto = n; while (resto > 127) { bytes.push((resto & 127) | 128); resto = Math.floor(resto / 128); } bytes.push(resto); };
    let agora = 0;
    let tira = 0;
    for (const v of mapa.vistas) {
      if (v === agora) { tira += 1; continue; }
      por(tira);
      agora = v;
      tira = 1;
    }
    por(tira);
    return { celula: mapa.celula, colunas: mapa.colunas, linhas: mapa.linhas, dados: paraBase64(bytes) };
  }
  // Abre o que foi guardado, para o mapa deste tamanho. Outro tamanho, ou dados estragados: um mapa novo, sem nada visto.
  function abrir(guardado, largura, altura) {
    const mapa = novo(largura, altura);
    if (!guardado || guardado.celula !== mapa.celula || guardado.colunas !== mapa.colunas || guardado.linhas !== mapa.linhas) return mapa;
    try {
      const bytes = deBase64(String(guardado.dados || ''));
      let lugar = 0;
      let vista = 0;
      let n = 0;
      let peso = 1;
      for (const byte of bytes) {
        n += (byte & 127) * peso;
        if (byte & 128) { peso *= 128; continue; }
        if (lugar + n > mapa.vistas.length) return novo(largura, altura);
        if (vista) mapa.vistas.fill(1, lugar, lugar + n);
        lugar += n;
        vista = 1 - vista;
        n = 0;
        peso = 1;
      }
      return lugar === mapa.vistas.length ? mapa : novo(largura, altura);
    } catch { return novo(largura, altura); }
  }

  return { novo, percorrer, iluminadas, marcar, quantas, empacotar, abrir };
});

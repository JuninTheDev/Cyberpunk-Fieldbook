// Os tokens dinâmicos no navegador (M28, onda 3): o quadro que cada token mostra agora (pela direção, a arma, o ferimento e o
// passo) e a janela que monta a folha: o cortador da folha inteira, ou as imagens já cortadas com o nome padronizado. As
// regras são as do sistema do Foundry 14 (/mesa-efeitos/regras-token-dinamico.mjs e regras-cortador.mjs).
(() => {
  'use strict';
  const A = window.mesaArte;

  // O quadro do token. R: as regras do sistema; CAM: mesaCaminho; g: o quadrado, em px; giro: para onde ele olha (sem ele, o
  // do token; andando, o do trecho em que está). Devolve { x, y, l, a, chave, sobe (o balanço do passo, em px) } ou null.
  function quadroDo(token, { R, CAM, g, agora = 0, giro = null }) {
    const { arte } = token;
    if (!arte) return null;
    const conjunto = { imagens: Object.fromEntries(arte.quadros.map(chave => [chave, chave])), angulos: arte.angulos };
    const estado = A.estadoDo(token);
    let achou = null;
    let sobe = 0;
    if (token.anda && !token.dentro) {
      const { pontos, inicio, duracao, total } = token.anda;
      const andou = total * Math.min(1, Math.max(0, (agora - inicio) / duracao));
      const { trecho } = CAM.noCaminho(pontos, andou);
      const casas = andou / g;
      achou = R.imagemDoAndar(conjunto, estado, A.giroEntre(pontos[trecho], pontos[trecho + 1]) ?? token.giro ?? 0, casas);
      if (achou && !['caido', 'incapacitado', 'morto'].includes(R.poseDoToken(estado))) sobe = R.balancoDoPasso(casas, (token.tamanho || 1) * g);
    } else achou = R.imagemDoToken(conjunto, estado, giro ?? token.giro ?? 0);
    const lugar = achou && A.lugarDoQuadro(arte, achou.src);
    return lugar ? { ...lugar, chave: achou.src, sobe } : null;
  }

  // Põe os quadros numa folha nova: 8 colunas, todos do mesmo tamanho, a figura encolhida até caber em MAIOR px.
  // quadros: [{ chave, imagem, x, y, l, a }] (o pedaço de cada um).
  const MAIOR = 320;
  function empacotar(quadros, tela = () => document.createElement('canvas')) {
    const maior = campo => Math.max(...quadros.map(quadro => quadro[campo]));
    const encolhe = Math.min(1, MAIOR / Math.max(maior('l'), maior('a')));
    const l = Math.max(8, Math.round(maior('l') * encolhe));
    const a = Math.max(8, Math.round(maior('a') * encolhe));
    const folha = tela();
    folha.width = Math.min(A.COLUNAS, quadros.length) * l;
    folha.height = Math.ceil(quadros.length / A.COLUNAS) * a;
    const c = folha.getContext('2d');
    c.imageSmoothingQuality = 'high';
    quadros.forEach((quadro, i) => {
      const [dl, da] = [quadro.l * encolhe, quadro.a * encolhe];
      c.drawImage(quadro.imagem, quadro.x, quadro.y, quadro.l, quadro.a, (i % A.COLUNAS) * l + (l - dl) / 2, Math.floor(i / A.COLUNAS) * a + (a - da) / 2, dl, da);
    });
    return { folha, l, a, quadros: quadros.map(quadro => quadro.chave) };
  }

  // Corta a folha inteira pela disposição: as células que têm figura, todas com a mesma caixa. Lança o que dizer a quem corta.
  function cortar(imagem, disposicao, K, tela = () => document.createElement('canvas')) {
    const largura = imagem.naturalWidth || imagem.width;
    const altura = imagem.naturalHeight || imagem.height;
    const d = K.disposicaoValida(disposicao);
    const inteira = tela();
    inteira.width = largura;
    inteira.height = altura;
    const c = inteira.getContext('2d', { willReadFrequently: true });
    c.drawImage(imagem, 0, 0);
    const alfa = (x, y, l, a) => { const { data } = c.getImageData(x, y, l, a); const so = new Uint8Array(l * a); for (let i = 0; i < so.length; i += 1) so[i] = data[i * 4 + 3]; return so; };
    if (K.temFundo([[0, 0], [largura - 1, 0], [0, altura - 1], [largura - 1, altura - 1]].map(([x, y]) => alfa(x, y, 1, 1)[0]))) throw new Error('Esta folha tem fundo: o token mostraria um quadrado. Salve em PNG ou WebP com o fundo transparente.');
    const celulas = K.celulasDaGrade({ largura, altura, colunas: d.colunas, linhas: d.linhas.length, rotulo: d.rotulo });
    const achados = K.quadrosDaFolha(d, 'token').map(quadro => {
      const celula = celulas.find(item => item.linha === quadro.linha && item.coluna === quadro.coluna);
      return { chave: quadro.chave, celula, caixa: K.caixaOpaca(alfa(celula.x, celula.y, celula.largura, celula.altura), celula.largura, celula.altura) };
    }).filter((quadro, i, todos) => quadro.caixa && todos.findIndex(outro => outro.chave === quadro.chave) === i);
    if (!achados.length) throw new Error('Nenhuma figura nas linhas escolhidas: confira a grade.');
    const caixa = K.caixaComum(achados.map(quadro => quadro.caixa), { largura: Math.min(...achados.map(quadro => quadro.celula.largura)), altura: Math.min(...achados.map(quadro => quadro.celula.altura)) });
    return empacotar(achados.map(({ chave, celula }) => ({ chave, imagem, x: celula.x + caixa.x, y: celula.y + caixa.y, l: caixa.largura, a: caixa.altura })), tela);
  }

  window.mesaArteTela = { quadroDo, empacotar, cortar };
  const M = window.Mesa;
  if (!M) return;
  const { S, $, esc, op, aviso } = M;
  const CAM = window.mesaCaminho;

  // ---------------- As regras do sistema ----------------
  let R = null;
  let K = null;
  let carregando = null;
  function carregar() {
    if (!carregando) {
      carregando = Promise.all([import('/mesa-efeitos/regras-token-dinamico.mjs'), import('/mesa-efeitos/regras-cortador.mjs')])
        .then(([regras, cortador]) => { R = regras; K = cortador; M.redesenhar(); })
        .catch(error => { carregando = null; console.warn('Mesa: os tokens dinâmicos não carregaram', error); });
    }
    return carregando;
  }
  // A troca de pose dá um glitch curto; andar, parar e virar não.
  const GLITCH = 260;
  const poses = new Map();
  function falhaDe(token, chave, agora) {
    const pose = chave.replace(/-\d+$/, '').replace('caminhando', 'parado');
    const antes = poses.get(token.id);
    if (!antes || antes.pose !== pose) poses.set(token.id, { pose, em: antes ? agora : -Infinity });
    return Math.max(0, 1 - (agora - poses.get(token.id).em) / GLITCH);
  }
  // O que o desenho do token pede (mesa.js): { imagem, x, y, l, a, chave, sobe, escala }; null, a imagem de sempre.
  M.ganchos.arte = (token, agora) => {
    if (!token.arte) return null;
    if (!R) { carregar(); return null; }
    const imagem = M.imagem(token.arte.folha);
    if (!imagem) return null;
    // Arrastando: vira para onde vai.
    const arrasto = S.arrasto && S.arrasto.token === token.id ? S.arrasto : null;
    const de = arrasto && ((arrasto.paradas || []).at(-1) || arrasto.origem);
    const quadro = quadroDo(token, { R, CAM, g: M.grade().tamanho, agora, giro: arrasto && arrasto.pos ? A.giroEntre(de, arrasto.pos) : null });
    if (!quadro) return null;
    const falha = falhaDe(token, quadro.chave, agora);
    if (falha > 0) M.redesenhar();
    return { ...quadro, falha, imagem, chave: token.arte.folha + '|' + quadro.chave, escala: token.arte.escala / 100, deitado: token.morto && quadro.chave === 'morto' };
  };

  // Virar à mão: Shift e a roda do mouse, ou o botão do HUD, de 45 em 45 graus.
  const virar = (token, graus) => { token.giro = A.limparGiro((Math.round((token.giro || 0) / 45) * 45) + graus); M.redesenhar(); };
  let esperando = null;
  M.ganchos.girar = passo => {
    const token = S.selecionado && S.tokens.get(S.selecionado);
    if (!token || !token.arte || !(M.gm() || token.meu)) return false;
    virar(token, passo * 45);
    // Uma gravação só, quando a roda para.
    clearTimeout(esperando);
    esperando = setTimeout(() => op('token.virar', { token: token.id, giro: token.giro }).catch(() => {}), 200);
    return true;
  };

  // ---------------- A janela ----------------
  const janela = $('#arte-janela');
  const POSES = ['parado', 'caminhando', 'mirando'];
  let J = null;   // { alvo, nome, arte, url (a folha na tela), blob (a folha nova), corte: { imagem, disposicao }, erro, pose, giro }
  const doAlvo = alvo => { const i = alvo.indexOf(':'); return alvo.slice(0, i) === 'pj' ? { personagem: alvo.slice(i + 1) } : { npc: alvo.slice(i + 1) }; };
  const nomeDo = alvo => { const { personagem, npc } = doAlvo(alvo); const ficha = personagem ? [...S.meus, ...S.personagens].find(item => item.id === personagem) : S.npcs.find(item => item.id === npc); return ficha ? ficha.apelido || ficha.nome : 'personagem'; };
  const soltarUrl = () => { if (J && J.blob) URL.revokeObjectURL(J.url); };
  function fechar() { soltarUrl(); J = null; janela.hidden = true; janela.innerHTML = ''; }
  async function abrir(alvo) {
    try {
      await carregar();
      if (!R) { aviso('As regras dos tokens não carregaram: tente de novo.', 'erro'); return; }
      const { resultado } = await op('arte.ver', doAlvo(alvo));
      fechar();
      J = { alvo, nome: nomeDo(alvo), arte: resultado.arte, url: resultado.url || '', blob: null, corte: null, erro: '', pose: 'parado', giro: 0 };
      desenhar();
    } catch { /* o op já avisou */ }
  }
  const abrirImagem = arquivo => new Promise((resolve, reject) => {
    const imagem = new Image();
    imagem.onload = () => resolve(imagem);
    imagem.onerror = () => reject(new Error('Não deu para abrir ' + arquivo.name + '.'));
    imagem.src = URL.createObjectURL(arquivo);
  });
  // A folha pronta (cortada ou montada) vira a da janela; nada grava até Salvar.
  async function usar({ folha, l, a, quadros }) {
    const blob = await new Promise(resolve => folha.toBlob(resolve, 'image/webp', 0.92));
    if (!J || !blob) return;
    soltarUrl();
    const antes = J.arte || {};
    Object.assign(J, { blob, url: URL.createObjectURL(blob), corte: null, erro: '', arte: A.limpar({ ...antes, ativo: true, folha: 'nova', l, a, quadros }) });
    desenhar();
  }
  const opcoes = (lista, atual) => lista.map(([valor, nome]) => '<option value="' + esc(valor) + '"' + (String(valor) === String(atual) ? ' selected' : '') + '>' + esc(nome) + '</option>').join('');

  function htmlDoCorte() {
    const d = K.disposicaoValida(J.corte.disposicao);
    const tipos = [...POSES.map(pose => [pose, R.NOMES_DAS_POSES[pose] + ' (as 8 direções)']), ['poses', 'Poses sem direção'], ['ignorar', 'Não usar']];
    const poses = [['', '—'], ...R.POSES_SEM_DIRECAO.map(pose => [pose, R.NOMES_DAS_POSES[pose]])];
    return '<div class="ar-corte"><div class="ar-folha"><img src="' + esc(J.corte.imagem.src) + '" alt="A folha"><div class="ar-grade" style="--colunas:' + d.colunas + ';--linhas:' + d.linhas.length + ';--rotulo:' + d.rotulo + '%">' + '<i></i>'.repeat(d.colunas * d.linhas.length) + '</div></div>'
      + '<div class="ar-campos"><label class="campo">Colunas <input type="number" data-ar="colunas" min="1" max="16" value="' + d.colunas + '"></label>'
      + '<label class="campo">Linhas <input type="number" data-ar="linhas" min="1" max="16" value="' + d.linhas.length + '"></label>'
      + '<label class="campo">Rótulo embaixo (%) <input type="number" data-ar="rotulo" min="0" max="60" value="' + d.rotulo + '"></label></div>'
      + '<ol class="ar-linhas">' + d.linhas.map((linha, i) => '<li><label>Linha ' + (i + 1) + ' <select data-ar-linha="' + i + '">' + opcoes(tipos, linha.tipo) + '</select></label>'
        + (linha.tipo === 'poses' ? '<span class="ar-poses">' + linha.poses.map((pose, c) => '<select data-ar-pose="' + i + ':' + c + '" aria-label="Linha ' + (i + 1) + ', coluna ' + (c + 1) + '">' + opcoes(poses, pose) + '</select>').join('') + '</span>' : '') + '</li>').join('') + '</ol>'
      + '<div class="nota-janela-acoes"><button class="botao" type="button" data-ar-acao="cortar">Cortar</button><button class="botao vazado" type="button" data-ar-acao="descartar">Voltar</button></div></div>';
  }
  function htmlDosQuadros() {
    const { arte } = J;
    const quadro = (chave, nome) => { const lugar = A.lugarDoQuadro(arte, chave); return '<span class="ar-quadro' + (lugar ? '' : ' falta') + '" title="' + esc(nome + (lugar ? '' : ': sem imagem, usa a mais parecida')) + '">' + (lugar ? '<canvas data-ar-quadro="' + chave + '" width="96" height="96"></canvas>' : '') + '</span>'; };
    return POSES.map(pose => '<div class="ar-fila"><b>' + esc(R.NOMES_DAS_POSES[pose]) + '</b>' + A.DIRECOES.map(d => quadro(pose + '-' + d, R.NOMES_DAS_POSES[pose] + ', ' + d + '°')).join('') + '</div>').join('')
      + '<div class="ar-fila"><b>Poses</b>' + R.POSES_SEM_DIRECAO.map(pose => quadro(pose, R.NOMES_DAS_POSES[pose])).join('') + '</div>';
  }
  function desenhar() {
    const { arte } = J;
    const estados = [['parado', 'Parado'], ['mirando', 'Armado'], ['ferido-leve', 'Ferido leve'], ['ferido-grave', 'Ferido grave'], ['caido', 'Caído'], ['incapacitado', 'Incapacitado'], ['morto', 'Morto']];
    janela.innerHTML = '<form class="ar-form" novalidate><div class="nota-janela-topo"><h2 id="arte-janela-titulo">Token dinâmico de ' + esc(J.nome) + '</h2><button class="nota-janela-fechar" type="button" data-ar-acao="fechar" aria-label="Fechar">×</button></div>'
      + (J.erro ? '<p class="nota ar-erro" role="alert">' + esc(J.erro) + '</p>' : '')
      + (J.corte ? htmlDoCorte() : '<p class="nota">A imagem do token muda com a direção em que ele anda, a arma na mão e o ferimento. A arte é vista de cima em 3/4, com o fundo transparente.</p>'
        + '<div class="ar-origem"><label class="botao vazado pequeno">Cortar uma folha<input type="file" accept="image/png,image/webp" data-ar-arquivo="folha" hidden></label>'
        + '<label class="botao vazado pequeno">Imagens já cortadas<input type="file" accept="image/png,image/webp" multiple data-ar-arquivo="varias" hidden></label>'
        + '<small>As já cortadas, pelo nome: nome_parado_045.webp, nome_mirando_270.png, nome_ferido-leve.webp, nome_morto.png…</small></div>'
        + (arte ? '<div class="ar-meio"><div class="ar-previa"><canvas data-ar-previa width="220" height="220"></canvas>'
          + '<label class="campo">Ver <select data-ar="pose">' + opcoes(estados, J.pose) + '</select></label>'
          + '<div class="ar-giros"><button type="button" class="botao vazado pequeno" data-ar-acao="esquerda" aria-label="Virar para a esquerda">⟲</button><button type="button" class="botao vazado pequeno" data-ar-acao="direita" aria-label="Virar para a direita">⟳</button></div></div>'
          + '<div class="ar-lado"><div class="ar-quadros">' + htmlDosQuadros() + '</div><div class="ar-campos">'
          + '<label class="marcar"><input type="checkbox" data-ar="ativo"' + (arte.ativo ? ' checked' : '') + '> Ligado</label>'
          + '<label class="campo">Tamanho <span class="rc-faixa"><input type="range" data-ar="escala" min="' + A.ESCALA.min + '" max="' + A.ESCALA.max + '" step="5" value="' + arte.escala + '"><output>' + arte.escala + '%</output></span></label>'
          + '<label class="campo">Virado para baixo é o quadro <select data-ar="inicio">' + opcoes(A.DIRECOES.map(d => [d, d + '°']), arte.angulos.inicio) + '</select></label>'
          + '<label class="campo">90° da folha <select data-ar="sentido">' + opcoes([['horario', 'olha para a esquerda'], ['antihorario', 'olha para a direita']], arte.angulos.sentido) + '</select></label></div></div></div>' : '')
        + '<div class="nota-janela-acoes"><button class="botao" type="submit">Salvar</button><button class="botao vazado" type="button" data-ar-acao="fechar">Cancelar</button>' + (arte ? '<button class="botao vazado perigo" type="button" data-ar-acao="tirar">Tirar</button>' : '') + '</div>') + '</form>';
    janela.hidden = false;
    pintar();
  }
  let folhaNaTela = null;
  async function pintar() {
    if (!J || !J.arte || J.corte || !J.url) return;
    if (!folhaNaTela || folhaNaTela.dataset.url !== J.url) {
      const nova = new Image();
      nova.dataset.url = J.url;
      nova.src = J.url;
      try { await nova.decode(); } catch { return; }
      if (!J || J.url !== nova.dataset.url) return;
      folhaNaTela = nova;
    }
    const { arte } = J;
    const por = (tela, chave, escala = 1) => {
      const lugar = A.lugarDoQuadro(arte, chave);
      const c = tela.getContext('2d');
      c.clearRect(0, 0, tela.width, tela.height);
      if (!lugar) return;
      const cabe = tela.width * escala / Math.max(lugar.l, lugar.a);
      c.drawImage(folhaNaTela, lugar.x, lugar.y, lugar.l, lugar.a, (tela.width - lugar.l * cabe) / 2, (tela.height - lugar.a * cabe) / 2, lugar.l * cabe, lugar.a * cabe);
    };
    for (const tela of janela.querySelectorAll('[data-ar-quadro]')) por(tela, tela.dataset.arQuadro);
    const como = { parado: {}, mirando: { armado: true }, 'ferido-leve': { ferimento: 'leve' }, 'ferido-grave': { ferimento: 'grave' }, caido: { caido: true }, incapacitado: { inconsciente: true }, morto: { morto: true } }[J.pose];
    const achou = R.imagemDoToken({ imagens: Object.fromEntries(arte.quadros.map(chave => [chave, chave])), angulos: arte.angulos }, como, J.giro);
    const previa = janela.querySelector('[data-ar-previa]');
    if (previa && achou) { por(previa, achou.src, 0.9); previa.dataset.chave = achou.src; }
  }

  janela.addEventListener('change', async event => {
    const campo = event.target;
    if (!J) return;
    try {
      if (campo.dataset.arArquivo === 'folha' && campo.files[0]) {
        const imagem = await abrirImagem(campo.files[0]);
        if (!J) return;
        J.corte = { imagem, disposicao: K.disposicaoValida(K.DISPOSICAO_PADRAO) };
      } else if (campo.dataset.arArquivo === 'varias' && campo.files.length) {
        const quadros = [];
        for (const arquivo of [...campo.files].sort((a, b) => a.name.localeCompare(b.name))) {
          const chave = R.chaveDoArquivo(arquivo.name);
          if (!chave || quadros.some(quadro => quadro.chave === chave)) continue;
          const imagem = await abrirImagem(arquivo);
          quadros.push({ chave, imagem, x: 0, y: 0, l: imagem.naturalWidth, a: imagem.naturalHeight });
        }
        if (!quadros.length) throw new Error('Nenhum arquivo com o nome padronizado (nome_parado_045.webp, nome_morto.png…).');
        if (J) await usar(empacotar(quadros));
        return;
      } else if (J.corte) {
        const d = J.corte.disposicao;
        if (campo.dataset.ar === 'linhas') { const n = Math.min(16, Math.max(1, Math.trunc(Number(campo.value)) || 1)); d.linhas = Array.from({ length: n }, (_, i) => d.linhas[i] || { tipo: 'ignorar' }); }
        else if (campo.dataset.ar) d[campo.dataset.ar] = campo.value;
        else if (campo.dataset.arLinha) d.linhas[campo.dataset.arLinha] = { tipo: campo.value };
        else if (campo.dataset.arPose) { const [linha, coluna] = campo.dataset.arPose.split(':'); d.linhas[linha].poses[coluna] = campo.value; }
        J.corte.disposicao = K.disposicaoValida(d);
      } else if (campo.dataset.ar === 'pose') { J.pose = campo.value; pintar(); return; }
      else if (campo.dataset.ar === 'ativo') { J.arte.ativo = campo.checked; return; }
      else if (campo.dataset.ar === 'escala') { J.arte.escala = Number(campo.value); return; }
      else if (campo.dataset.ar === 'inicio') { J.arte.angulos.inicio = Number(campo.value); pintar(); return; }
      else if (campo.dataset.ar === 'sentido') { J.arte.angulos.sentido = campo.value; pintar(); return; }
      J.erro = '';
    } catch (error) { if (J) J.erro = error.message; }
    if (J) desenhar();
  });
  janela.addEventListener('input', event => { if (event.target.dataset.ar === 'escala') event.target.nextElementSibling.textContent = event.target.value + '%'; });
  janela.addEventListener('click', event => {
    const botao = event.target.closest('[data-ar-acao]');
    if (!botao || !J) return;
    const acao = botao.dataset.arAcao;
    if (acao === 'fechar') fechar();
    else if (acao === 'descartar') { J.corte = null; J.erro = ''; desenhar(); }
    else if (acao === 'esquerda' || acao === 'direita') { J.giro = A.limparGiro(J.giro + (acao === 'direita' ? 45 : -45)); pintar(); }
    else if (acao === 'tirar') { soltarUrl(); Object.assign(J, { arte: null, url: '', blob: null }); desenhar(); }
    else if (acao === 'cortar') {
      let feito = null;
      try { feito = cortar(J.corte.imagem, J.corte.disposicao, K); } catch (error) { J.erro = error.message; desenhar(); return; }
      usar(feito);
    }
  });
  janela.addEventListener('submit', async event => {
    event.preventDefault();
    if (!J || J.corte || J.salvando) return;
    const { alvo, nome, arte, blob } = J;
    J.salvando = true;
    try {
      const folha = blob && arte ? (await M.enviarMidia(new File([blob], 'token', { type: blob.type })).catch(error => { aviso(error.message, 'erro'); throw error; })).midia : arte && arte.folha;
      await op('arte.salvar', { ...doAlvo(alvo), arte: arte ? { ...arte, folha } : null });
      if (J && J.alvo === alvo) fechar();
      aviso(arte ? 'Token dinâmico de ' + nome + ' salvo.' : 'O token de ' + nome + ' voltou à imagem de sempre.');
    } catch {
      // O op e o envio já avisaram: a janela fica, para tentar de novo.
      if (J) J.salvando = false;
    }
  });
  janela.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); fechar(); } });
  document.addEventListener('click', event => { const botao = event.target.closest('[data-arte]'); if (botao) abrir(botao.dataset.arte); });
  M.arte = { abrir, estado: () => J };
})();

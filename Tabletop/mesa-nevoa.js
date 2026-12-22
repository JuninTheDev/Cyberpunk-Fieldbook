// A névoa do explorado no servidor: o que cada jogador (por conta) já viu em cada cena. O servidor calcula pela posição dos
// tokens dele (e pelo caminho que eles andaram), com as paredes, as portas e as luzes de agora; o navegador não manda nada
// e só recebe o da própria conta. O mestre manda todos esquecerem.
//
// Fica fora do mesa.json, num arquivo por cena: mesa/<campanha>/explorado/<cena>.json, com uma tira compacta por conta
// (mesa-explorado.js). A conta roda depois de responder a operação, um ponto do caminho de cada vez, e a gravação espera
// alguns segundos de sossego: arrastar um token não vira dez gravações.
const fs = require('fs');
const path = require('path');
const E = require('./mesa-explorado');
const AN = require('./mesa-andares');
const V = require('./mesa-visao');
const C = require('./mesa-caminho');

const CENA = /^[a-f0-9]{12}$/;
// Quanto esperar para gravar depois da última mudança, e o máximo sem gravar enquanto ela não para.
const SOSSEGO = 3000;
const TETO = 20_000;
const FOLGA = 30;
// Os pontos do caminho que contam: um por quadrado, até este tanto (menos quando a cena tem paredes demais).
const PONTOS = 24;
const PONTOS_NA_CENA_PESADA = 6;
const CENA_PESADA = 1500;

module.exports = function createExplorado({ dirDaMesa, escrever, olhoDe, ambienteDaConta, sceneById, tableOf }) {
  // Por campanha: as cenas abertas na memória e a fila do que falta calcular.
  const mesas = new Map();
  const mesaDe = campanha => mesas.get(campanha) || mesas.set(campanha, { cenas: new Map(), fila: [], timer: null }).get(campanha);
  const arquivoDa = (campanha, cena) => path.join(dirDaMesa(campanha), 'explorado', `${cena}.json`);
  // Com andares (M27, onda 5), cada andar tem o explorado dele: o do primeiro fica na conta (como antes); o dos outros, na
  // conta com o andar.
  const chaveDa = (scene, conta, andar) => (AN.varios(scene) && andar && andar !== scene.andares[0].id ? `${conta}#${andar}` : conta);

  // O registro de uma cena: { contas: Map(conta → o que está guardado ou o mapa aberto), vistos: Map(conta → chave) }.
  function cenaDe(campanha, scene) {
    const mesa = mesaDe(campanha);
    let registro = mesa.cenas.get(scene.id);
    if (registro && registro.largura === scene.largura && registro.altura === scene.altura) return registro;
    const mudouDeTamanho = Boolean(registro);
    if (registro) clearTimeout(registro.timer);
    registro = { id: scene.id, largura: scene.largura, altura: scene.altura, contas: new Map(), chaves: new Map(), luzes: new Map(), timer: null, desde: 0, sujo: mudouDeTamanho, gravando: Promise.resolve() };
    if (!mudouDeTamanho && CENA.test(scene.id)) {
      let lido = null;
      try { lido = JSON.parse(fs.readFileSync(arquivoDa(campanha, scene.id), 'utf8')); } catch { /* ninguém explorou ainda */ }
      // O mapa com outro tamanho é outro mapa: o que se viu do antigo não vale.
      if (lido && lido.largura === scene.largura && lido.altura === scene.altura && lido.contas && typeof lido.contas === 'object') {
        for (const [conta, guardado] of Object.entries(lido.contas)) registro.contas.set(conta, E.abrir(guardado, scene.largura, scene.altura));
      }
    }
    mesa.cenas.set(scene.id, registro);
    return registro;
  }
  function gravar(campanha, registro) {
    clearTimeout(registro.timer);
    registro.timer = null;
    if (!registro.sujo) return registro.gravando;
    registro.sujo = false;
    registro.desde = 0;
    const file = arquivoDa(campanha, registro.id);
    const contas = {};
    for (const [conta, mapa] of registro.contas) contas[conta] = E.empacotar(mapa);
    registro.gravando = registro.gravando.then(async () => {
      if (!Object.keys(contas).length) { fs.rmSync(file, { force: true }); return; }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      await escrever(file, JSON.stringify({ formato: 1, cena: registro.id, largura: registro.largura, altura: registro.altura, contas }));
    }).catch(error => console.error(`Mesa: não gravou ${file} (${error.message}).`));
    return registro.gravando;
  }
  function agendar(campanha, registro) {
    registro.sujo = true;
    const agora = Date.now();
    registro.desde = registro.desde || agora;
    clearTimeout(registro.timer);
    registro.timer = setTimeout(() => gravar(campanha, registro), Math.max(0, Math.min(SOSSEGO, registro.desde + TETO - agora)));
    registro.timer.unref?.();
  }

  // ---------------- A conta ----------------
  // Um ponto da fila: o que um olho de uma conta vê dali, com as paredes e as luzes de agora.
  function calcular(campanha, item) {
    const scene = sceneById(tableOf(campanha).state, item.cena);
    if (!scene || !scene.visao) return;
    const registro = cenaDe(campanha, scene);
    const naquele = AN.doAndar(scene, item.andar || '');
    const paredes = naquele.paredes || [];
    const chaveDaConta = chaveDa(scene, item.conta, item.andar);
    let mapa = registro.contas.get(chaveDaConta);
    if (!mapa) { mapa = E.novo(scene.largura, scene.altura); registro.contas.set(chaveDaConta, mapa); }
    const ambiente = ambienteDaConta(item.conta, naquele);
    let claras = null;
    if (!ambiente.global) {
      // As células iluminadas valem para todos os pontos do mesmo caminho (a luz do próprio token anda com ele).
      const chave = JSON.stringify([ambiente.luzes, item.paredes, item.andar || '']);
      if (registro.claras && registro.claras.chave === chave && registro.claras.de === scene.paredes) claras = registro.claras.celulas;
      else { claras = E.iluminadas(mapa, V, paredes, ambiente.luzes, scene.largura, scene.altura, registro.luzes); registro.claras = { chave, de: scene.paredes, celulas: claras }; }
    }
    // As células nas trevas: só a visão no escuro as marca.
    let escuras = null;
    if (ambiente.trevas && ambiente.trevas.length) {
      const chave = JSON.stringify([ambiente.trevas, item.paredes, item.andar || '']);
      if (registro.escuras && registro.escuras.chave === chave && registro.escuras.de === scene.paredes) escuras = registro.escuras.celulas;
      else { escuras = E.iluminadas(mapa, V, paredes, ambiente.trevas, scene.largura, scene.altura, registro.luzes); registro.escuras = { chave, de: scene.paredes, celulas: escuras }; }
    }
    if (E.marcar(mapa, item.olho, V.poligono(paredes, item.olho, scene.largura, scene.altura), claras, escuras)) agendar(campanha, registro);
  }
  function andarNaFila(campanha) {
    const mesa = mesaDe(campanha);
    mesa.timer = null;
    const item = mesa.fila.shift();
    if (item) calcular(campanha, item);
    if (mesa.fila.length && !mesa.timer) mesa.timer = setTimeout(() => andarNaFila(campanha), 1);
  }
  // Calcula agora tudo o que falta (antes de mandar a cena a alguém e antes de gravar ao desligar).
  function terminar(campanha) {
    const mesa = mesaDe(campanha);
    if (mesa.timer) { clearTimeout(mesa.timer); mesa.timer = null; }
    while (mesa.fila.length) calcular(campanha, mesa.fila.shift());
  }
  // As portas e as paredes em números: mudou uma, o que se vê mudou.
  const assinatura = paredes => paredes.reduce((h, parede) => (Math.imul(h, 31) + (parede.estado + 1) * 7 + parede.porta * 3 + (parede.visao || 0) + (parede.luz ?? 20) * 5 + parede.c[0] + parede.c[3]) | 0, paredes.length);
  // Depois de uma mudança na mesa: põe na fila o que cada conta passou a ver na cena aberta. movimentos: { token: [pontos] }
  // (o caminho que cada token andou).
  function conferir(campanha, movimentos = null) {
    const { state } = tableOf(campanha);
    const scene = sceneById(state, state.cenaAtiva);
    if (!scene || !scene.visao) return;
    const mesa = mesaDe(campanha);
    const registro = cenaDe(campanha, scene);
    const paredes = assinatura(scene.paredes || []);
    const maximo = (scene.paredes || []).length > CENA_PESADA ? PONTOS_NA_CENA_PESADA : PONTOS;
    const ambientes = new Map();
    for (const token of scene.tokens) {
      if (!token.dono) continue;
      const olho = olhoDe(scene, token);
      // O token vê o andar dele: a conta (calcular) usa as luzes e as paredes de lá; aqui, a chave só diz se algo mudou.
      const andar = AN.andarDe(scene, token);
      const ambiente = ambientes.get(token.dono) || ambientes.set(token.dono, ambienteDaConta(token.dono, scene)).get(token.dono);
      const caminho = movimentos && movimentos[token.id];
      const chave = JSON.stringify([olho, paredes, ambiente, andar]);
      const andou = Boolean(caminho) && caminho.length > 1;
      // Parado e com tudo igual em volta: nada de novo (quem andou e voltou ao mesmo lugar viu o caminho).
      if (!andou && registro.chaves.get(token.id) === chave) continue;
      registro.chaves.set(token.id, chave);
      // Quem foi pelo teleporte (o caminho acaba na borda da região) vê também onde chegou.
      const fim = andou && caminho[caminho.length - 1];
      const pontos = andou ? [...C.amostras(caminho, scene.grade.tamanho, maximo).slice(1), ...(fim.x !== olho.x || fim.y !== olho.y ? [olho] : [])] : [olho];
      for (const ponto of pontos) mesa.fila.push({ cena: scene.id, conta: token.dono, olho: { ...olho, x: ponto.x, y: ponto.y }, paredes, ...(andar ? { andar } : {}) });
    }
    // Um instante de folga: a conta não disputa com a próxima operação de quem está jogando.
    if (mesa.fila.length && !mesa.timer) mesa.timer = setTimeout(() => andarNaFila(campanha), FOLGA);
  }

  // ---------------- O que a mesa usa ----------------
  // O explorado de uma conta numa cena (num andar dela), pronto para mandar, ou null (nada visto).
  function para(campanha, scene, conta, andar = '') {
    if (!conta) return null;
    conferir(campanha);
    terminar(campanha);
    const mapa = cenaDe(campanha, scene).contas.get(chaveDa(scene, conta, andar));
    return mapa && E.quantas(mapa) ? E.empacotar(mapa) : null;
  }
  // Todos esquecem a cena (o que estiver à vista agora volta a contar na mudança seguinte).
  function esquecer(campanha, cenaId) {
    const mesa = mesaDe(campanha);
    mesa.fila = mesa.fila.filter(item => item.cena !== cenaId);
    const registro = mesa.cenas.get(cenaId);
    if (registro) {
      registro.contas.clear();
      registro.chaves.clear();
      registro.sujo = true;
      gravar(campanha, registro);
    } else if (CENA.test(cenaId)) fs.rmSync(arquivoDa(campanha, cenaId), { force: true });
  }
  function apagar(campanha, cenaId) {
    esquecer(campanha, cenaId);
    mesaDe(campanha).cenas.delete(cenaId);
  }
  // Grava já o que estiver esperando (ao desligar o servidor e nos testes).
  async function flush() {
    const todas = [];
    for (const [campanha, mesa] of mesas) {
      terminar(campanha);
      for (const registro of mesa.cenas.values()) todas.push(gravar(campanha, registro));
    }
    await Promise.all(todas);
  }
  return { conferir, para, esquecer, apagar, flush };
};

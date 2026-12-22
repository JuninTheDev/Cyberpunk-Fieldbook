// O som com lugar no navegador (M27, onda 4): cada arquivo que toca agora num <audio>, ligado ao Web Audio: o filtro que
// abafa (corta os agudos, como o muffled do Foundry) e o ganho. Quem ouve quanto é conta do mesa-som.js, que a página faz;
// aqui só se toca:
//   · aplicar(lista, nivel): a lista do que toca agora ({ chave, url, ganho, abafado, repetir }) e o nível do canal
//     Ambiente de quem ouve (0 a 1). O que entra começa do início; o que sai some devagar e para;
//   · o volume e o abafado mudam devagar (sem estalo) a cada conta;
//   · o som que não repete toca uma vez enquanto está ao alcance; sai e volta, toca de novo;
//   · o navegador só deixa tocar som depois de um clique na página: até lá, o contexto espera (liberar()).
(() => {
  'use strict';
  // O nível do controle (0 a 1) vira ganho como no tocador e no Foundry (o nível elevado a 1,5).
  const ganhoDo = nivel => Math.min(1, Math.max(0, Number(nivel) || 0)) ** 1.5;
  // O filtro: aberto (deixa tudo) e abafado (só os graves, como do outro lado de uma parede).
  const ABERTO = 20000;
  const ABAFADO = 700;
  // Quanto demora para chegar no volume novo e para sumir, em segundos.
  const DEVAGAR = 0.25;
  const SUMIR = 0.6;

  function criar() {
    const Contexto = window.AudioContext || window.webkitAudioContext;
    let contexto = null;
    const tocando = new Map();
    const abrir = () => {
      if (!contexto && Contexto) contexto = new Contexto();
      return contexto;
    };
    function comecar(c, item) {
      const audio = new Audio();
      audio.src = item.url;
      audio.preload = 'auto';
      const fonte = c.createMediaElementSource(audio);
      const filtro = c.createBiquadFilter();
      filtro.type = 'lowpass';
      filtro.frequency.value = item.abafado ? ABAFADO : ABERTO;
      const ganho = c.createGain();
      ganho.gain.value = 0;
      fonte.connect(filtro).connect(ganho).connect(c.destination);
      const vivo = { audio, fonte, filtro, ganho, acabou: false };
      audio.addEventListener('ended', () => { vivo.acabou = true; });
      return vivo;
    }
    function parar(c, vivo) {
      vivo.ganho.gain.setTargetAtTime(0, c.currentTime, SUMIR / 3);
      setTimeout(() => {
        vivo.audio.pause();
        vivo.audio.removeAttribute('src');
        vivo.audio.load();
        vivo.ganho.disconnect();
      }, SUMIR * 1000 + 100);
    }
    function aplicar(lista, nivel) {
      if (!lista.length && !tocando.size) return;
      const c = abrir();
      if (!c) return;
      const ficam = new Set();
      const doCanal = ganhoDo(nivel);
      for (const item of lista) {
        ficam.add(item.chave);
        let vivo = tocando.get(item.chave);
        if (!vivo) { vivo = comecar(c, item); tocando.set(item.chave, vivo); }
        vivo.audio.loop = item.repetir !== false;
        vivo.ganhoAlvo = Math.max(0, item.ganho) * doCanal;
        vivo.abafado = Boolean(item.abafado);
        vivo.ganho.gain.setTargetAtTime(vivo.ganhoAlvo, c.currentTime, DEVAGAR / 3);
        vivo.filtro.frequency.setTargetAtTime(item.abafado ? ABAFADO : ABERTO, c.currentTime, DEVAGAR / 3);
        if (vivo.audio.paused && !vivo.acabou) vivo.audio.play().catch(() => {});
      }
      for (const [chave, vivo] of tocando) {
        if (ficam.has(chave)) continue;
        tocando.delete(chave);
        parar(c, vivo);
      }
    }
    // O primeiro clique na página: o contexto (criado antes, sem som) passa a tocar.
    function liberar() { if (contexto && contexto.state === 'suspended') contexto.resume().catch(() => {}); }
    // Para os testes e a prova: o que toca agora e com quanto.
    const estado = () => [...tocando.entries()].map(([chave, vivo]) => ({ chave, ganho: vivo.ganho.gain.value, alvo: vivo.ganhoAlvo, abafado: vivo.abafado, tocando: !vivo.audio.paused, repetir: vivo.audio.loop }));
    return { aplicar, liberar, estado, get suspenso() { return Boolean(contexto) && contexto.state === 'suspended'; } };
  }
  window.MesaSons = { criar, ganhoDo, ABERTO, ABAFADO };
})();

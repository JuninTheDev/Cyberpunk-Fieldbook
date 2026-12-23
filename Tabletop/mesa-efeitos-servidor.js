// Os efeitos do combate, no servidor (M28, onda 1): quem recebe o quê (mesa-efeitos.js diz o conteúdo). Entra em MODULOS
// (mesa-api.js) e não guarda nada: quem conecta depois não vê o tiro que já passou.
//   · o disparo (o ataque espera a defesa): quem vê o token que atirou;
//   · o desfecho: quem vê o cartão do ataque, só com os tokens que vê.
const E = require('./mesa-efeitos');

module.exports = function createEfeitos({ R, sceneById, sceneIdOf, tokenFor, canSeeEntry, sendEvent }) {
  return {
    depois(connection, state, effects) {
      if (!effects.efeito) return;
      const { fase, registro, entrada } = effects.efeito;
      const scene = sceneById(state, registro.cena);
      if (!scene || sceneIdOf(connection, state) !== scene.id) return;
      const { viewer } = connection;
      if (fase === 'desfecho' && !(entrada && canSeeEntry(viewer, entrada))) return;
      const lugarDe = id => { const token = scene.tokens.find(item => item.id === id); return token ? tokenFor(viewer, scene, token, connection.campanha) : null; };
      const dados = E.dadosPara(registro, { fase, lugarDe, areaEm: R.AREA_EXPLOSIVO });
      if (dados) sendEvent(connection, 'efeito', dados);
    }
  };
};

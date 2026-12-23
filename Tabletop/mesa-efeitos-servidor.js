// Os efeitos do combate, no servidor (M28, onda 1): quem recebe o quê (mesa-efeitos.js diz o conteúdo). Entra em MODULOS
// (mesa-api.js) e não guarda nada: quem conecta depois não vê o tiro que já passou.
//   · o disparo (o ataque espera a defesa): quem vê o token que atirou;
//   · o desfecho: quem vê o cartão do ataque, só com os tokens que vê;
//   · os outros (o agarrão, o Death Save, o perigo, o quickhack, a NET): quem recebe o cartão em que foram marcados;
//   · a recarga (effects.recarga): quem vê o token.
const E = require('./mesa-efeitos');

module.exports = function createEfeitos({ R, sceneById, sceneIdOf, tokenFor, canSeeEntry, sendEvent }) {
  return {
    depois(connection, state, effects) {
      const outro = (efeito, id) => {
        const scene = sceneById(state, efeito.cena);
        if (!scene || sceneIdOf(connection, state) !== scene.id) return;
        const lugarDe = de => { const token = scene.tokens.find(item => item.id === de); return token ? tokenFor(connection.viewer, scene, token, connection.campanha) : null; };
        const dados = E.dadosDoOutro(efeito, { id, lugarDe });
        if (dados) sendEvent(connection, 'efeito', dados);
      };
      for (const cartao of [effects.registro, ...(effects.registros || [])]) {
        const marca = cartao && E.marcaDe(cartao);
        if (marca && canSeeEntry(connection.viewer, cartao)) outro(marca, cartao.id);
      }
      if (effects.recarga) outro(effects.recarga, effects.recarga.id);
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

// O som com lugar (M27, onda 4), como os sons ambiente do Foundry 14 (client/canvas/layers/sounds.mjs e
// sources/point-sound-source.mjs): um arquivo que toca num ponto do mapa, para quem está perto. A mesma conta no
// servidor (os testes) e no navegador (quem ouve quanto):
//   · quem ouve são os tokens de cada um (mesa.js diz quais); o mais perto de cada som vale;
//   · o volume cai com a distância até o raio, na curva suave do Foundry (o cosseno); sem a curva, é o mesmo até o raio;
//   · "limitado pelas paredes" (o padrão): a parede de som entre o token e o som cala o som; sem isso, o som passa
//     abafado (o filtro que corta os agudos, como o muffled do Foundry);
//   · a parede de som com os números do Foundry: 0 deixa passar, 10 limitada (passa por uma, não por duas), 20 segura. A
//     parede sem o número do som segura o som como segura o passo; a porta aberta deixa passar;
//   · o som escondido não toca, e o que tem a faixa de escuridão só toca com a escuridão da cena dentro dela;
//   · dois sons com o mesmo arquivo tocam uma vez só, no volume do que soa mais alto (como o Foundry, um por arquivo).
((root, factory) => {
  const api = factory(typeof module === 'object' && module.exports ? require('./mesa-visao') : root.mesaVisao);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.mesaSom = api;
})(typeof self !== 'undefined' ? self : this, VIS => {
  'use strict';
  const somDa = parede => (parede.som ?? parede.movimento ?? 20);
  const SOM = { bloqueia: parede => somDa(parede) > 0 && !VIS.aberta(parede), limitada: parede => somDa(parede) < 20 };

  // Quanto do volume chega a quem está a d pixels do som de raio r (em pixels).
  function quanto(d, r, suave = true) {
    if (!(r > 0) || d > r) return 0;
    if (!suave) return 1;
    return (Math.cos(Math.PI * (d / r)) + 1) / 2;
  }
  // O som toca agora: não está escondido, tem o arquivo e a escuridão da cena cai na faixa dele.
  const ligado = (som, escuridao = 0) => !som.escondido && Boolean(som.url || som.midia)
    && (!som.escuro || (escuridao >= som.escuro.min && escuridao <= som.escuro.max));

  // O nível do controle (0 a 1) vira ganho como no Foundry (o nível elevado a 1,5): o meio do controle soa como o meio.
  const ganhoDo = nivel => Math.min(1, Math.max(0, Number(nivel) || 0)) ** 1.5;
  // O que cada arquivo toca agora: { chave (o arquivo), som (o que soa mais alto), ganho (o do volume do som vezes a
  // distância), abafado }. sons: com x, y e raio em pixels; ouvintes: os pontos de quem ouve.
  function tocando({ sons = [], ouvintes = [], paredes = [], escuridao = 0 }) {
    const porArquivo = new Map();
    for (const som of sons) {
      if (!ligado(som, escuridao)) continue;
      const chave = som.url || som.midia;
      for (const ouvinte of ouvintes) {
        const parte = quanto(Math.hypot(ouvinte.x - som.x, ouvinte.y - som.y), som.raio, som.suave !== false);
        if (parte <= 0) continue;
        const passa = VIS.enxerga(paredes, ouvinte, som, SOM);
        if (!passa && som.paredes !== false) continue;
        const ganho = ganhoDo(som.volume ?? 0.5) * parte;
        const atual = porArquivo.get(chave);
        if (!atual || ganho > atual.ganho) porArquivo.set(chave, { chave, som, ganho, abafado: !passa });
      }
    }
    return porArquivo;
  }

  return { SOM, somDa, quanto, ligado, ganhoDo, tocando };
});

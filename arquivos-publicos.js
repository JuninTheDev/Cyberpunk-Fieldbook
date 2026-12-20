// O que um jogador (qualquer aparelho que não seja o do mestre) pode baixar, numa lista só: o server.js a lê (require)
// para liberar os arquivos, e o sw.js (a wiki instalada no celular) também (importScripts) para guardá-los. Eram duas
// listas iguais à mão, e um arquivo novo só numa delas quebrava a instalação no celular (o cache.addAll falha inteiro) ou
// deixava a wiki sem ele sem rede (a fase 3 da auditoria de 2026-11-16).
// Os arquivos de regras não têm notas de campanha; elas ficam no index.html. O que o mestre publica em cada campanha
// não é arquivo: vem pela API (/api/visao), só para quem joga nela. O wiki-nomes.js (os nomes que viram link) é só o
// código, sem dados: os nomes dos jogadores também vêm pela API.
(lista => {
  if (typeof module === 'object' && module.exports) module.exports = lista;
  else self.ARQUIVOS_PUBLICOS = lista;
})({
  // Guardados no aparelho quando a wiki é instalada (e de novo a cada publicação que muda um deles).
  guardados: [
    '/jogadores.html', '/mestre.html', '/tokens.css', '/wiki.css', '/netwire.css', '/netwire.js', '/wiki-app.js', '/wiki-nomes.js', '/nightcity-map.js',
    '/system-catalog.js', '/system-rules.js', '/system-net.js', '/system-2077.js', '/system-blackchrome.js', '/system-modificacoes.js', '/system-glossario.js',
    '/system-criacao.js', '/personagem-roles.js', '/personagem-cyberware.js', '/personagem-bancada.js', '/loja-vitrine.js', '/personagem-jogo.js', '/loja-catalogo.js', '/sob-demanda.js', '/popup.js', '/criador.js', '/conta.js', '/hub.js',
    '/cyberpunk-css-main/cyberpunk-css-main/cyberpunk.css',
    // A grade do inventário na ficha (o C110): a mesma tela e a mesma regra do sistema do Foundry 14.
    '/foundry-sistema/scripts/compartilhado/grade-ui.mjs', '/foundry-sistema/scripts/compartilhado/menu-da-grade.mjs', '/foundry-sistema/scripts/compartilhado/regras-grade.mjs', '/foundry-sistema/styles/grade.css',
    // O quadro de prontidão do inventário (o C134): a mesma conta da ficha do Foundry (o C133).
    '/foundry-sistema/scripts/compartilhado/prontidao.mjs',
    // A figura de cada família de item (o C144): qual é; os arquivos, o server.js libera pelo caminho.
    '/foundry-sistema/scripts/compartilhado/imagens-dos-itens.mjs', '/foundry-sistema/scripts/compartilhado/familias-do-catalogo.mjs',
    // Os ícones neon dos tipos de item na Loja (a fase 3 da reestruturação de UX): a mesma arte da mesa no Foundry 14.
    ...['arma', 'municao', 'armadura', 'upgrade', 'equipamento', 'cyberdeck', 'cyberware', 'roupa', 'droga', 'programa', 'veiculo'].map(nome => `/foundry-sistema/icones/neon/${nome}.svg`),
    // A troca pela wiki na ficha (o C127): o que entra numa oferta é a regra do sistema (ela importa a regras-grade).
    '/foundry-sistema/scripts/compartilhado/regras-troca.mjs',
    // O painel Grupo do mestre (o C151): só a conta e a marcação; os personagens, o servidor só manda a quem pode ver.
    '/foundry-sistema/scripts/compartilhado/grupo.mjs',
    // A wiki instalada no celular: o manifesto e os ícones.
    '/manifest.webmanifest', '/icones/icone-192.png', '/icones/icone-512.png'
  ],
  // Liberados, mas não guardados na instalação: o mapa-base (guardado quando é aberto), o próprio service worker, esta
  // lista e o ícone em SVG.
  servidos: ['/nightcity-map-base.webp', '/sw.js', '/arquivos-publicos.js', '/icones/icone.svg']
});

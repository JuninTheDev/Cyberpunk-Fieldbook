// O carregamento sob demanda (a fase 4 da reestruturação de UX, 2026-12-05). O criador de personagem, a ficha e a loja
// (o criador.js, o catálogo da loja e as regras de criação, cerca de 200 KB com gzip) vinham em toda página da wiki, até
// onde não há loja. Agora só carregam quando uma página deles abre:
// - as páginas Personagens, Ficha, Criador e Loja ficam no menu e na busca desde o começo (o texto delas está aqui); o
//   setup carrega os arquivos e chama o de verdade (window.characterCreator.pages);
// - a rolagem do Night Market (o "wiki:rolagem" das Tabelas rápidas) carrega o criador e repete o aviso, para ele pôr os
//   itens e o botão Montar;
// - quem precisa do criador fora dessas páginas (o "Novo personagem" do menu da conta) chama carregar('criador');
// - o "Pedir na loja" dos cartões do catálogo (wiki-app.js) chama catalogo(): só o catálogo da Loja, o mesmo arquivo do
//   pacote do criador (carrega uma vez só, venha por onde vier).
//
// Os arquivos de cada pacote estão na própria página, num <template id="sob-demanda-<pacote>">: ali as tags não rodam
// nem baixam, e o servidor põe a versão de cada arquivo no endereço (o cache longo de um ano).
(() => {
  const enderecos = nome => {
    const molde = document.getElementById(`sob-demanda-${nome}`);
    return molde ? [...molde.content.querySelectorAll('script[src]')].map(script => script.getAttribute('src')) : [];
  };
  // Cada arquivo carrega uma vez só (os arquivos registram ouvintes no documento). Uma falha (a rede caiu) deixa tentar
  // de novo aquele arquivo, sem repetir os que já entraram.
  const arquivos = {};
  const arquivo = src => {
    if (!arquivos[src]) {
      arquivos[src] = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = () => { delete arquivos[src]; script.remove(); reject(new Error(`Não consegui carregar ${src}.`)); };
        document.head.appendChild(script);
      });
    }
    return arquivos[src];
  };
  // Os arquivos de um pacote, na ordem: cada um usa o que o anterior deixou em window.
  const carregar = nome => enderecos(nome).reduce((antes, src) => antes.then(() => arquivo(src)), Promise.resolve());

  // As páginas do criador, com o texto do menu e da busca. O setup espera o pacote e só monta se a página ainda estiver
  // na tela (quem trocou de página no meio da carga não recebe a página antiga por cima).
  const holder = '<div id="cc-root">Carregando…</div>';
  const pagina = (id, texto) => ({
    ...texto,
    html: holder,
    setup: (content, helpers) => carregar('criador').then(() => {
      const real = window.characterCreator && window.characterCreator.pages[id];
      if (real && content.isConnected) real.setup(content, helpers);
    }, erro => {
      const root = content.querySelector('#cc-root');
      if (root) root.innerHTML = `<p class="cc-bad">${erro.message} Confira a conexão e abra a página de novo.</p>`;
    })
  });
  const pages = {
    personagens: pagina('personagens', { eyebrow: 'Campanha / jogadores', title: 'Personagens', lede: 'Os personagens dos jogadores, salvos na wiki. Crie, edite e consulte; o mestre leva para o Foundry quando estiver pronto.' }),
    ficha: pagina('ficha', { eyebrow: 'Personagens / ficha', title: 'Ficha', lede: 'A ficha para consulta durante o jogo.', manterAlvo: true }),
    criador: pagina('criador', { eyebrow: 'Personagens / criador', title: 'Criador de personagem', lede: 'Passo a passo do Cyberpunk RED nos anos 2070 (Mission Kit). Tudo é salvo sozinho; os avisos mostram o que falta, mas não impedem de continuar.', manterAlvo: true }),
    loja: pagina('loja', { eyebrow: 'Personagens / loja', title: 'Loja', lede: 'Antes de entrar em jogo, monta o equipamento da criação. Depois, vira pedidos que o mestre aprova e a mesa (a da wiki ou o Foundry) entrega na ficha.', manterAlvo: true })
  };

  // O Night Market rolado antes de o criador carregar: carrega e avisa de novo, uma vez por botão (o criador lê a
  // rolagem que estiver na tela quando o aviso chega).
  const esperando = new Set();
  document.addEventListener('wiki:rolagem', event => {
    const botao = event.target;
    if (window.characterCreator || !botao.matches || !botao.matches('[data-night-market]') || esperando.has(botao)) return;
    esperando.add(botao);
    const detail = event.detail;
    const avisar = () => { esperando.delete(botao); botao.dispatchEvent(new CustomEvent('wiki:rolagem', { bubbles: true, detail })); };
    carregar('criador').then(avisar, () => esperando.delete(botao));
  });

  const catalogo = () => {
    const src = enderecos('criador').find(item => /(^|\/)loja-catalogo\.js(\?|$)/.test(item));
    return src ? arquivo(src) : Promise.reject(new Error('Sem o catálogo da Loja nesta página.'));
  };

  window.fieldbookSobDemanda = { carregar, catalogo, pages };
})();

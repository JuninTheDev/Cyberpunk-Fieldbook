// Quem entra na mesa, no navegador (a parte 1 da mesa nova): antes de conectar, pergunta ao servidor as campanhas desta
// pessoa e se a mesa de cada uma é aqui ou no Foundry (/api/mesa/campanhas). O jogador de uma campanha com a mesa no
// Foundry vê um aviso claro, e a página entra sozinha quando o mestre vira a chave. O mestre entra sempre: prepara as
// cenas antes. Quem decide é o servidor (a mesma conferência vale em cada pedido); aqui só se explica.
(() => {
  'use strict';
  const { S, $, esc, ao, gm, store } = window.Mesa;
  const CONFERIR = 15_000;
  let espera = null;

  const janela = document.createElement('div');
  janela.id = 'entrada';
  janela.className = 'sobreposto';
  janela.hidden = true;
  janela.innerHTML = '<div class="caixa entrada" role="alertdialog" aria-labelledby="entrada-titulo" aria-describedby="entrada-texto"></div>';
  document.body.insertBefore(janela, $('#avisos'));

  // botoes: [{ texto, href } ou { texto, acao }], o primeiro em destaque.
  function mostrar({ titulo, textos, botoes, ligacao = 'fora da mesa' }) {
    const caixa = janela.firstElementChild;
    caixa.innerHTML = `<h2 id="entrada-titulo">${esc(titulo)}</h2><div id="entrada-texto">${textos.map(texto => `<p>${esc(texto)}</p>`).join('')}</div>
      <div class="entrada-botoes">${botoes.map((botao, i) => botao.href ? `<a class="botao${i ? ' vazado' : ''}" href="${esc(botao.href)}">${esc(botao.texto)}</a>` : `<button class="botao${i ? ' vazado' : ''}" type="button" data-i="${i}">${esc(botao.texto)}</button>`).join('')}</div>`;
    caixa.querySelectorAll('[data-i]').forEach(elemento => elemento.addEventListener('click', () => botoes[Number(elemento.dataset.i)].acao()));
    if (S.fonte) S.fonte.close();
    S.conexao = null;
    const jaAberta = !janela.hidden;
    janela.hidden = false;
    $('#ligacao').className = 'ligacao caiu';
    $('#ligacao').textContent = ligacao;
    if (!jaAberta) caixa.querySelector('.botao')?.focus();
  }
  const WIKI = { texto: 'Voltar para a wiki', href: '/' };
  const recarregar = { texto: 'Tentar de novo', acao: () => location.reload() };

  async function buscar() {
    const resposta = await fetch('/api/mesa/campanhas', { cache: 'no-store' });
    const data = await resposta.json().catch(() => ({}));
    if (!resposta.ok) throw Object.assign(new Error(data.erro || ''), { status: resposta.status });
    return data;
  }
  // Enquanto o aviso está na tela, confere de tempos em tempos: a chave virou, a página entra.
  function conferirDepois(id) {
    clearTimeout(espera);
    espera = setTimeout(async () => {
      try { if ((await buscar()).campanhas.some(item => item.id === id && item.ligada)) return location.reload(); } catch { /* tenta de novo depois */ }
      conferirDepois(id);
    }, CONFERIR);
  }

  // O mesa.js chama antes de conectar, com a campanha pedida (do endereço ou a última). Devolve se pode conectar.
  async function podeEntrar(pedida) {
    clearTimeout(espera);
    let data;
    try { data = await buscar(); } catch (error) {
      mostrar({ titulo: 'A mesa não respondeu', textos: [error.message || 'Sem conexão com a wiki. Confira a sua internet.'], botoes: [recarregar, WIKI], ligacao: 'fora do ar' });
      espera = setTimeout(() => location.reload(), CONFERIR);
      return false;
    }
    const { papel, campanhas } = data;
    if (!campanhas.length) {
      mostrar({ titulo: 'Sem campanha', textos: ['Você ainda não joga em nenhuma campanha. Peça ao mestre para pôr o seu código em uma.'], botoes: [WIKI] });
      return false;
    }
    const abertas = campanhas.filter(item => item.ligada);
    const escolhida = campanhas.find(item => item.id === pedida) || (papel === 'mestre' ? null : abertas[0]) || campanhas[0];
    S.campanha = escolhida.id;
    if (papel === 'mestre' || escolhida.ligada) { janela.hidden = true; return true; }
    mostrar({
      titulo: 'A mesa é no Foundry',
      textos: ['A mesa desta campanha ainda é no Foundry.', `${escolhida.nome}: entre pela barra da wiki. Se o mestre trouxer a mesa para cá, esta página entra sozinha.`],
      botoes: [WIKI, ...abertas.map(item => ({ texto: `Entrar em ${item.nome}`, href: `/mesa?campanha=${encodeURIComponent(item.id)}` }))]
    });
    conferirDepois(escolhida.id);
    return false;
  }

  // O servidor fechou esta aba: a mesma pessoa abriu a mesa em abas demais (a mais antiga sai).
  ao('trocada', () => {
    mostrar({ titulo: 'Esta aba saiu da mesa', textos: ['Você abriu a mesa em muitas abas ou aparelhos, e esta era a mais antiga.'], botoes: [{ texto: 'Voltar a usar esta aba', acao: () => location.reload() }, WIKI] });
  });
  // Saiu pelo hub das mesas da wiki (o "Sair da mesa", em qualquer aparelho), ou o mestre tirou esta pessoa: a página não
  // reconecta sozinha, e entra de novo só com o botão.
  ao('saida', data => {
    mostrar({
      titulo: data && data.porMestre ? 'O mestre tirou você da mesa' : 'Você saiu da mesa',
      textos: [data && data.porMestre ? 'Você pode entrar de novo quando quiser.' : 'Você saiu pelo hub das mesas da wiki.'],
      botoes: [{ texto: 'Entrar de novo', acao: () => location.reload() }, WIKI]
    });
  });

  // Saiu da página: a conexão fecha na hora (o navegador guarda a página para o "voltar" com ela aberta, e a pessoa
  // continuava contada na mesa). Voltou para a guardada: começa de novo.
  window.addEventListener('pagehide', () => { if (S.fonte) S.fonte.close(); });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

  // Para o mestre: a chave da campanha ainda está no Foundry, e os jogadores não entram aqui.
  const chave = document.createElement('a');
  chave.className = 'entrada-chave';
  chave.href = '/#campanhas';
  chave.textContent = 'só o mestre entra';
  chave.title = 'A mesa desta campanha ainda é no Foundry: os jogadores não entram aqui. Vire a chave no painel Campanhas da wiki.';
  chave.hidden = true;
  $('#ligacao').after(chave);
  const mostrarChave = ligada => { chave.hidden = !gm() || ligada !== false; };
  ao('estado', data => {
    janela.hidden = true;
    store.set('campanha', S.campanha);
    mostrarChave(data.campanha.ligada);
  });
  // A chave vira na outra aba (o painel Campanhas): ao voltar para esta, confere.
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !gm() || !S.conexao) return;
    try { const minha = (await buscar()).campanhas.find(item => item.id === S.campanha); if (minha) mostrarChave(minha.ligada); } catch { /* na próxima */ }
  });

  window.MesaEntrada = { podeEntrar };
})();

// O hub das campanhas e o das mesas, nas duas wikis (o index.html e o jogadores.html). Pedido do usuário em 2026-12-20:
// quem entra na wiki cai primeiro no hub, com todas as campanhas da pessoa, e de lá abre a tela da campanha.
//   hub   → as campanhas (o jogador, as dele; o mestre, todas, para editar, pôr jogadores e criar), os personagens do
//           jogador em todas as campanhas, com a campanha de cada um, e a conta (os aparelhos, sair de todos);
//   mesas → a mesa da campanha aberta: a chave (Foundry ou wiki), quem está nela, a cena aberta, o combate e a próxima
//           sessão; entrar e sair. O mestre vira a chave, abre outra cena, tira alguém e vê as mesas das outras campanhas.
// Fala com o /api/hub (as campanhas e a conta), o /api/personagens, o /api/estado (a mesa de cada campanha) e o
// /api/mesa/resumo e /api/mesa/sair (a mesa da wiki). Quem filtra é o servidor: o jogador só recebe as campanhas dele,
// pelo id público e pelo nome para os jogadores. Este arquivo é baixado por qualquer um: nada de nomes de campanha aqui.
(() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const app = () => window.wikiApp;
  const popup = () => window.wikiPopup;
  const COLOR_RE = /^#[0-9a-f]{6}$/i;
  const cor = value => (COLOR_RE.test(value || '') ? value : '#2be4ea');
  const MESA_ABA = 'mesa-da-wiki';
  const ATUALIZAR = 10_000;

  async function api(path, { method = 'GET', body } = {}) {
    try {
      const response = await fetch(path, { method, headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined, cache: 'no-store' });
      let data = {};
      try { data = await response.json(); } catch { /* resposta sem JSON */ }
      return { status: response.status, data };
    } catch {
      return { status: 0, data: { erro: 'Sem conexão com o servidor da wiki.' } };
    }
  }
  const toast = (text, tone = '') => popup() && popup().toast(text, { tone });

  // "há 3 dias", "agora há pouco": o último acesso.
  function quando(iso) {
    const time = Date.parse(iso || '');
    if (!time) return 'nunca';
    const minutes = Math.round((Date.now() - time) / 60000);
    if (minutes < 5) return 'agora há pouco';
    if (minutes < 60) return `há ${minutes} min`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `há ${plural(hours, 'hora', 'horas')}`;
    const days = Math.round(hours / 24);
    return days < 60 ? `há ${plural(days, 'dia', 'dias')}` : `em ${new Date(time).toLocaleDateString('pt-BR')}`;
  }
  const initials = name => (String(name || '').match(/\p{L}+/gu) || ['?']).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const sessao = item => {
    if (!item || !app().sessionTime) return '';
    const time = app().sessionTime(item);
    return `${esc(time.curto)} <small>${esc(time.relativo)}</small>${item.titulo ? ` · ${esc(item.titulo)}` : ''}`;
  };

  // ---------------- Abrir uma campanha ----------------
  // Troca a campanha ativa (se for outra) e abre a página pedida dela; sem página, a inicial da campanha.
  async function abrirCampanha(id, page, target) {
    const wiki = app();
    if (!wiki.campaigns().some(item => item.id === id)) return toast('Esta campanha ainda não está no menu: recarregue a página.', 'bad');
    if (wiki.activeCampaign().id !== id && !(await wiki.switchCampaign(id))) return;
    wiki.openPage(page || wiki.homePage(), target);
  }
  // Depois de criar, renomear ou trocar a cor: o menu de cada campanha sai do servidor ao abrir a wiki.
  const recarregarEm = page => { history.replaceState(null, '', `#${page}`); location.reload(); };

  // ---------------- A mesa de cada campanha (o /api/estado) ----------------
  // { tipo: 'wiki' | 'foundry', aberta, pessoas, texto, url }. A mesa da wiki: aberta com alguém nela. O Foundry: aberto no
  // mundo desta campanha (o servidor só conta a quem joga nela).
  function mesaDe(item, estado) {
    const naWiki = item.mesa === 'wiki';
    const daWiki = ((estado && estado.mesaDaWiki) || []).find(mesa => mesa.id === item.id) || null;
    if (naWiki || (daWiki && daWiki.ligada)) {
      const pessoas = daWiki ? daWiki.pessoas : 0;
      return { tipo: 'wiki', aberta: pessoas > 0, pessoas, texto: pessoas ? `Mesa da wiki · ${plural(pessoas, 'pessoa', 'pessoas')}` : 'Mesa da wiki · vazia', url: `/mesa?campanha=${encodeURIComponent(item.id)}` };
    }
    const foundry = estado && estado.mesa;
    const aberta = Boolean(foundry && foundry.aberta && foundry.campanha && foundry.campanha.id === item.id);
    return { tipo: 'foundry', aberta, pessoas: aberta ? foundry.usuarios || 0 : 0, texto: aberta ? `Foundry aberto${foundry.usuarios ? ` · ${plural(foundry.usuarios, 'pessoa', 'pessoas')}` : ''}` : 'Foundry', url: foundry && foundry.url ? foundry.url : '' };
  }
  const seloDaMesa = mesa => `<span class="hub-selo${mesa.aberta ? ' on' : ''}">${esc(mesa.texto)}</span>`;

  // ---------------- Página: o hub ----------------
  const hubPage = papel => ({
    eyebrow: papel === 'mestre' ? 'NetWire / todas as campanhas' : 'NetWire / as suas campanhas',
    title: 'Campanhas',
    lede: papel === 'mestre'
      ? 'Todas as campanhas que você mestra, com o grupo, a mesa e a próxima sessão de cada uma. Abra uma para ir à tela dela; edite, ponha jogadores ou crie outra por aqui.'
      : 'As campanhas em que você joga, os seus personagens em cada uma e a sua conta. Abra uma campanha para ir à tela dela.',
    largura: 'painel',
    html: '<div class="hub" data-hub><p class="note-status">Carregando…</p></div>'
  });

  function cartaoDaCampanha(item, estado, mestre, total) {
    const mesa = mesaDe(item, estado);
    const grupo = mestre
      ? (item.jogadores || []).map(conta => `<li title="Último acesso: ${esc(quando(conta.ultimoAcesso))}">${esc(conta.nome)}</li>`).join('')
      : (item.grupo || []).map(conta => `<li${conta.eu ? ' class="eu"' : ''}>${conta.eu ? 'você' : esc(conta.nome)}</li>`).join('');
    const info = mestre
      ? [plural(item.personagens || 0, 'personagem', 'personagens'), plural((item.jogadores || []).length, 'jogador', 'jogadores'), item.pedidos ? plural(item.pedidos, 'pedido na loja', 'pedidos na loja') : '', item.mundo ? `mundo ${item.mundo}` : ''].filter(Boolean)
      : [item.meus ? plural(item.meus, 'personagem seu', 'personagens seus') : 'nenhum personagem seu ainda'];
    const vazia = mestre && !item.personagens && !(item.jogadores || []).length;
    return `<article class="hub-cartao" style="--hub-cor: ${esc(cor(item.cor))}" data-hub-campanha="${esc(item.id)}">
      <div class="hub-cartao-topo"><span class="hub-tag">Campanha</span>${seloDaMesa(mesa)}</div>
      <h3 class="hub-nome">${esc(item.nome)}</h3>
      ${mestre && item.nomeJogadores && item.nomeJogadores !== item.nome ? `<p class="hub-sub">Os jogadores veem: ${esc(item.nomeJogadores)}</p>` : ''}
      <p class="hub-linha"><span class="hub-rotulo">Próxima sessão</span> <span class="hub-valor">${item.proxima ? sessao(item.proxima) : 'nenhuma marcada'}</span></p>
      <p class="hub-linha"><span class="hub-rotulo">${mestre ? 'Na campanha' : 'Você tem'}</span> <span class="hub-valor">${esc(info.join(' · '))}</span></p>
      <div class="hub-linha"><span class="hub-rotulo">Grupo</span> ${grupo ? `<ul class="hub-grupo">${grupo}</ul>` : '<span class="note-status">ninguém ainda</span>'}</div>
      <div class="hub-acoes">
        <button type="button" class="nw-btn nw-btn--primary" data-hub-abrir>Abrir</button>
        <button type="button" class="nw-btn" data-hub-mesa>Mesa</button>
        ${mestre ? `<button type="button" class="nw-btn" data-hub-editar>Editar</button><button type="button" class="nw-btn" data-hub-jogadores>Jogadores</button>${total > 1 && vazia ? '<button type="button" class="nw-btn hub-perigo" data-hub-apagar title="Só a campanha sem personagens e sem jogadores">Apagar</button>' : ''}` : ''}
      </div>
    </article>`;
  }

  function cartaoDoPersonagem(doc, campanha) {
    const n = doc.numeros || {};
    const hp = n.hp && n.hp.max ? n.hp : null;
    const hum = n.humanidade && n.humanidade.max > 0 ? n.humanidade : null;
    const eb = n.eb !== null && n.eb !== undefined && Number.isFinite(Number(n.eb)) ? `${Number(n.eb).toLocaleString('pt-BR')} eb` : '';
    const roles = window.playerAccount && window.playerAccount.rolesLabel ? window.playerAccount.rolesLabel(doc) : '';
    const numero = (rotulo, valor, classe = '') => (valor === '' || valor === null || valor === undefined ? '' : `<div class="hub-num${classe}"><small>${rotulo}</small><b>${esc(String(valor))}</b></div>`);
    const pendentes = (doc.pedidos && doc.pedidos.pendentes) || 0;
    return `<article class="hub-pc" style="--hub-cor: ${esc(cor(campanha && campanha.cor))}" data-hub-pc="${esc(doc.id)}" data-hub-pc-campanha="${esc(doc.campanha)}">
      ${doc.retrato ? `<img class="hub-pc-retrato" src="${esc(doc.retrato)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="hub-pc-retrato hub-pc-iniciais" aria-hidden="true">${esc(initials(doc.nome))}</span>`}
      <div class="hub-pc-texto">
        <span class="hub-pc-campanha">${esc(campanha ? campanha.nome : 'Campanha')}</span>
        <h3>${esc(doc.nome || 'Sem nome')}${doc.apelido ? ` <small>"${esc(doc.apelido)}"</small>` : ''}</h3>
        <p class="hub-sub">${esc(roles || 'sem Role')} · ${doc.emJogo ? 'em jogo' : 'na criação'}${pendentes ? ` · ${plural(pendentes, 'pedido esperando o mestre', 'pedidos esperando o mestre')}` : ''}</p>
        <div class="hub-nums">${numero(n.naMesa ? 'HP na mesa' : 'HP', hp ? `${hp.atual}/${hp.max}` : '', hp && hp.atual < hp.max ? ' ferido' : '')}${numero('Humanidade', hum ? `${hum.atual}/${hum.max}` : '')}${numero('Eddies', eb)}${numero('IP', n.ip)}</div>
      </div>
      <div class="hub-acoes"><button type="button" class="nw-btn nw-btn--primary" data-hub-ficha>Ficha</button><button type="button" class="nw-btn" data-hub-loja>Loja</button></div>
    </article>`;
  }

  function secaoDaConta(conta) {
    const aparelhos = conta.aparelhos || [];
    return `<section class="hub-secao" data-toc="Sua conta"><h3>Sua conta</h3>
      <div class="hub-conta">
        <p class="hub-linha"><span class="hub-rotulo">Jogador</span> <b>${esc(conta.nome)}</b></p>
        <p class="hub-linha"><span class="hub-rotulo">Este aparelho</span> <span class="hub-valor">${esc(conta.esteAparelho || 'entrou com o código antigo')}</span></p>
        <p class="hub-linha"><span class="hub-rotulo">Conectado em</span> <span class="hub-valor">${aparelhos.length ? `${plural(aparelhos.length, 'aparelho', 'aparelhos')}: ${esc(aparelhos.join(', '))}` : 'nenhum aparelho'}</span></p>
        <p class="note-status">Para jogar em outra campanha com esta mesma conta, peça ao mestre: ele põe o seu código nela, e ela aparece aqui.</p>
        <div class="hub-acoes"><button type="button" class="nw-btn" data-hub-sair>Sair deste aparelho</button><button type="button" class="nw-btn hub-perigo" data-hub-sair-todos>Sair de todos os aparelhos</button></div>
      </div></section>`;
  }

  function secaoDosJogadores(contas, campanhas) {
    const nomeDe = id => (campanhas.find(item => item.id === id) || {}).nome || id;
    const corDe = id => cor((campanhas.find(item => item.id === id) || {}).cor);
    const linhas = contas.map(conta => `<li class="hub-jogador" data-hub-conta="${esc(conta.id)}">
        <b>${esc(conta.nome)}</b>
        <span class="hub-chips">${conta.campanhas.map(id => `<span class="hub-chip" style="--hub-cor: ${esc(corDe(id))}">${esc(nomeDe(id))}</span>`).join('')}</span>
        <span class="note-status">${esc(quando(conta.ultimoAcesso))}${(conta.aparelhos || []).length ? ` · ${plural(conta.aparelhos.length, 'aparelho', 'aparelhos')}` : ''}</span>
        <button type="button" class="nw-btn" data-hub-conta-campanhas>Campanhas…</button>
      </li>`).join('');
    return `<section class="hub-secao" data-toc="Jogadores"><h3>Jogadores</h3>
      <p class="note-status">Uma conta (um código) pode jogar em várias campanhas. O código, os aparelhos e os personagens de cada um ficam em Personagens e códigos.</p>
      ${linhas ? `<ul class="hub-jogadores">${linhas}</ul>` : '<p class="note-status">Nenhum jogador ainda.</p>'}
      <div class="hub-acoes"><button type="button" class="nw-btn nw-btn--primary" data-hub-novo-jogador>+ Novo jogador</button></div></section>`;
  }

  async function setupHub(content) {
    const root = content.querySelector('[data-hub]');
    if (!root) return;
    const [hub, estado, personagens] = await Promise.all([api('api/hub'), api('api/estado'), api('api/personagens')]);
    if (!root.isConnected) return;
    if (hub.status !== 200) { root.innerHTML = `<div class="callout">${esc(hub.data.erro || 'Não consegui ler as campanhas.')}</div>`; return; }
    const data = hub.data;
    const mestre = data.papel === 'mestre';
    const campanhas = data.campanhas || [];
    const meus = (personagens.data.personagens || []).filter(doc => doc.meu);
    const porCampanha = id => campanhas.find(item => item.id === id) || null;
    root.innerHTML = `
      <section class="hub-secao" data-toc="Campanhas"><h3>${mestre ? 'Suas campanhas' : 'Campanhas em que você joga'}</h3>
        ${campanhas.length ? '' : '<p class="callout">Você ainda não está em nenhuma campanha. Peça ao mestre para pôr o seu código em uma.</p>'}
        <div class="hub-grade">${campanhas.map(item => cartaoDaCampanha(item, estado.data, mestre, campanhas.length)).join('')}
          ${mestre ? '<button type="button" class="hub-cartao hub-nova" data-hub-nova><span aria-hidden="true">+</span>Nova campanha</button>' : ''}</div></section>
      ${mestre ? '' : `<section class="hub-secao" data-toc="Seus personagens"><h3>Seus personagens</h3>
        ${meus.length ? `<div class="hub-grade hub-pcs">${meus.map(doc => cartaoDoPersonagem(doc, porCampanha(doc.campanha))).join('')}</div>` : '<p class="note-status">Nenhum personagem ainda. Abra uma campanha e crie o seu pela Ficha.</p>'}</section>`}
      ${mestre ? secaoDosJogadores(data.contas || [], campanhas) : secaoDaConta(data.conta || {})}`;
    root.onclick = event => clicouNoHub(event, { data, root, content });
  }

  async function clicouNoHub(event, { data, content }) {
    const campanhaEl = event.target.closest('[data-hub-campanha]');
    const id = campanhaEl && campanhaEl.dataset.hubCampanha;
    const item = id ? data.campanhas.find(entry => entry.id === id) : null;
    if (event.target.closest('[data-hub-abrir]') && item) return abrirCampanha(item.id);
    if (event.target.closest('[data-hub-mesa]') && item) return abrirCampanha(item.id, 'mesas');
    if (event.target.closest('[data-hub-editar]') && item) return editarCampanha(item);
    if (event.target.closest('[data-hub-jogadores]') && item) return jogadoresDaCampanha(item, data, content);
    if (event.target.closest('[data-hub-apagar]') && item) return apagarCampanha(item);
    if (event.target.closest('[data-hub-nova]')) return editarCampanha(null);
    const pc = event.target.closest('[data-hub-pc]');
    if (pc && event.target.closest('[data-hub-ficha]')) return abrirCampanha(pc.dataset.hubPcCampanha, 'ficha', { section: pc.dataset.hubPc });
    if (pc && event.target.closest('[data-hub-loja]')) return abrirCampanha(pc.dataset.hubPcCampanha, 'loja', { section: pc.dataset.hubPc });
    const conta = event.target.closest('[data-hub-conta]');
    if (conta && event.target.closest('[data-hub-conta-campanhas]')) return campanhasDaConta((data.contas || []).find(entry => entry.id === conta.dataset.hubConta), data, content);
    if (event.target.closest('[data-hub-novo-jogador]')) return novoJogador(data, content, []);
    if (event.target.closest('[data-hub-sair]')) {
      await api('api/sair', { method: 'POST', body: {} });
      return location.assign('/');
    }
    if (event.target.closest('[data-hub-sair-todos]')) {
      const sure = await popup().confirm({ title: 'Sair de todos os aparelhos', html: '<p>A sua conta sai deste aparelho e de todos os outros (o celular, outro computador). Para entrar de novo, use o seu código.</p>', ok: 'Sair de todos', danger: true });
      if (!sure) return undefined;
      const done = await api('api/sair-de-todos', { method: 'POST', body: {} });
      if (done.status !== 200) return toast(done.data.erro || 'Não consegui sair.', 'bad');
      return location.assign('/');
    }
    return undefined;
  }

  // ---------------- O mestre: editar, criar e apagar campanhas ----------------
  const campo = (name, label, value, extra = '') => `<label class="pv-field"><span>${label}</span><input name="${name}" value="${esc(value || '')}" ${extra}></label>`;
  async function editarCampanha(item) {
    const novo = !item;
    const valores = await popup().form({
      title: novo ? 'Nova campanha' : `Editar: ${item.nome}`,
      html: `<div class="pv-fields hub-form">
        ${campo('nome', 'Nome', item && item.nome, 'required maxlength="60" placeholder="Nome da campanha"')}
        ${campo('nomeJogadores', 'Nome para os jogadores', item && item.nomeJogadores, 'maxlength="60" placeholder="igual ao nome"')}
        <label class="pv-field small"><span>Cor</span><input name="cor" type="color" value="${esc(cor(item ? item.cor : '#ff3864'))}"></label>
        ${campo('mundo', 'Mundo do Foundry', item && item.mundo, 'maxlength="80" placeholder="id do mundo (opcional)"')}
      </div><p class="note-status">${novo ? 'Começa vazia, com as regras da loja do Protocolo Morana.' : 'O nome para os jogadores é o que eles veem no hub e no topo: o nome de verdade pode entregar um segredo.'} Onde a campanha joga (Foundry ou wiki) fica na Mesa dela.</p>`,
      ok: novo ? 'Criar campanha' : 'Salvar',
      read: dialog => {
        const value = name => dialog.querySelector(`[name="${name}"]`).value.trim();
        if (!value('nome')) { dialog.querySelector('[name="nome"]').focus(); return false; }
        return Object.fromEntries(['nome', 'nomeJogadores', 'cor', 'mundo'].map(name => [name, value(name)]));
      }
    });
    if (!valores) return;
    const saved = novo ? await api('api/campanhas', { method: 'POST', body: valores }) : await api(`api/campanhas/${encodeURIComponent(item.id)}`, { method: 'PUT', body: valores });
    if (saved.status !== (novo ? 201 : 200)) return toast(saved.data.erro || 'Não consegui salvar.', 'bad');
    recarregarEm('hub');
  }
  async function apagarCampanha(item) {
    const sure = await popup().confirm({ title: 'Apagar campanha', html: `<p>Apagar <b>${esc(item.nome)}</b>? O Publicar e as regras da loja dela vão para <code>campanhas/apagadas/</code> na pasta de dados.</p><p class="note-status">Os documentos (pasta documentos/${esc(item.id)}/) ficam no projeto.</p>`, ok: 'Apagar', danger: true });
    if (!sure) return;
    const removed = await api(`api/campanhas/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
    if (removed.status !== 200) return toast(removed.data.erro || 'Não consegui apagar.', 'bad');
    recarregarEm('hub');
  }

  // ---------------- O mestre: os jogadores de cada campanha ----------------
  // Marcar e desmarcar quem joga nesta campanha (as outras campanhas de cada um ficam). Quem só jogava nela não sai por aqui:
  // sem campanha nenhuma, o certo é revogar o código (em Personagens e códigos).
  async function jogadoresDaCampanha(item, data, content) {
    const contas = data.contas || [];
    const dentro = new Set(contas.filter(conta => conta.campanhas.includes(item.id)).map(conta => conta.id));
    const escolhidos = await popup().form({
      title: `Jogadores: ${item.nome}`,
      html: `${contas.length ? `<ul class="hub-marcar">${contas.map(conta => `<li><label><input type="checkbox" name="conta" value="${esc(conta.id)}"${dentro.has(conta.id) ? ' checked' : ''}${dentro.has(conta.id) && conta.campanhas.length < 2 ? ' disabled title="Só joga aqui: para tirar, revogue o código em Personagens e códigos"' : ''}> ${esc(conta.nome)}</label> <span class="note-status">${conta.campanhas.length} ${conta.campanhas.length === 1 ? 'campanha' : 'campanhas'}</span></li>`).join('')}</ul>` : '<p class="note-status">Nenhum jogador ainda.</p>'}
        ${campo('novo', 'Novo jogador nesta campanha (opcional)', '', 'maxlength="60" placeholder="nome do jogador"')}
        <p class="note-status">Quem joga só aqui fica marcado: sem campanha nenhuma, revogue o código em Personagens e códigos.</p>`,
      ok: 'Salvar',
      read: dialog => ({ marcados: [...dialog.querySelectorAll('[name="conta"]:checked')].map(input => input.value), novo: dialog.querySelector('[name="novo"]').value.trim() })
    });
    if (!escolhidos) return;
    const marcados = new Set(escolhidos.marcados);
    const erros = [];
    for (const conta of contas) {
      const estava = dentro.has(conta.id);
      const fica = marcados.has(conta.id) || (estava && conta.campanhas.length < 2);
      if (estava === fica) continue;
      const campanhas = fica ? [...conta.campanhas, item.id] : conta.campanhas.filter(id => id !== item.id);
      const saved = await api(`api/contas/${encodeURIComponent(conta.id)}`, { method: 'PUT', body: { campanhas } });
      if (saved.status !== 200) erros.push(`${conta.nome}: ${saved.data.erro || 'não salvou'}`);
    }
    if (erros.length) toast(erros.join(' · '), 'bad');
    if (escolhidos.novo) return criarJogador(escolhidos.novo, [item.id], content);
    return setupHub(content);
  }
  async function campanhasDaConta(conta, data, content) {
    if (!conta) return;
    const escolhidas = await popup().form({
      title: `Campanhas de ${conta.nome}`,
      html: `<ul class="hub-marcar">${data.campanhas.map(item => `<li><label><input type="checkbox" name="campanha" value="${esc(item.id)}"${conta.campanhas.includes(item.id) ? ' checked' : ''}> <span class="hub-chip" style="--hub-cor: ${esc(cor(item.cor))}">${esc(item.nome)}</span></label></li>`).join('')}</ul>
        <p class="note-status">Pelo menos uma. Para tirar o acesso de vez, revogue o código em Personagens e códigos.</p>`,
      ok: 'Salvar',
      read: dialog => [...dialog.querySelectorAll('[name="campanha"]:checked')].map(input => input.value)
    });
    if (!escolhidas) return;
    if (!escolhidas.length) return toast('Marque pelo menos uma campanha (para tirar o acesso de vez, revogue o código).', 'bad');
    const saved = await api(`api/contas/${encodeURIComponent(conta.id)}`, { method: 'PUT', body: { campanhas: escolhidas } });
    if (saved.status !== 200) return toast(saved.data.erro || 'Não consegui salvar.', 'bad');
    setupHub(content);
  }
  async function novoJogador(data, content, campanhas) {
    const valores = await popup().form({
      title: 'Novo jogador',
      html: `${campo('nome', 'Nome', '', 'required maxlength="60" placeholder="nome do jogador"')}
        <ul class="hub-marcar">${data.campanhas.map(item => `<li><label><input type="checkbox" name="campanha" value="${esc(item.id)}"${campanhas.includes(item.id) ? ' checked' : ''}> <span class="hub-chip" style="--hub-cor: ${esc(cor(item.cor))}">${esc(item.nome)}</span></label></li>`).join('')}</ul>
        <p class="note-status">O código aparece em seguida: passe para o jogador. Ele entra com o código e vê aqui as campanhas marcadas.</p>`,
      ok: 'Criar código',
      read: dialog => {
        const nome = dialog.querySelector('[name="nome"]').value.trim();
        return { nome, campanhas: [...dialog.querySelectorAll('[name="campanha"]:checked')].map(input => input.value) };
      }
    });
    if (!valores) return;
    if (!valores.campanhas.length) return toast('Marque pelo menos uma campanha para o jogador novo.', 'bad');
    return criarJogador(valores.nome, valores.campanhas, content);
  }
  async function criarJogador(nome, campanhas, content) {
    const created = await api('api/contas', { method: 'POST', body: { nome, campanhas } });
    if (created.status !== 201) { toast(created.data.erro || 'Não consegui criar o jogador.', 'bad'); return setupHub(content); }
    await popup().copy({ title: `Código de ${created.data.conta.nome}`, message: 'Passe este código para o jogador. Ele entra na wiki com ele.', value: created.data.conta.codigo });
    return setupHub(content);
  }

  // ---------------- Página: a mesa da campanha ----------------
  const mesasPage = papel => ({
    eyebrow: 'Campanha / mesa',
    title: 'Mesa',
    lede: papel === 'mestre'
      ? 'A mesa desta campanha: onde ela joga, quem está nela, a cena aberta e o combate. Daqui você entra, vira a chave, abre outra cena para os jogadores e tira alguém da mesa. Embaixo, as mesas das outras campanhas.'
      : 'A mesa da campanha: se está aberta, quem já entrou, a cena e a próxima sessão. Entre e saia por aqui, de qualquer aparelho.',
    largura: 'painel',
    html: '<div class="hub hub-mesas" data-hub-mesas><p class="note-status">Carregando…</p></div>'
  });

  async function setupMesas(content) {
    const root = content.querySelector('[data-hub-mesas]');
    if (!root) return;
    const desenhar = async () => {
      const campanha = app().activeCampaign();
      if (!campanha || campanha.real === false) { root.innerHTML = '<div class="callout">Entre com o seu código para ver a mesa.</div>'; return; }
      const [hub, estado, resumo] = await Promise.all([api('api/hub'), api('api/estado'), api(`api/mesa/resumo?campanha=${encodeURIComponent(campanha.id)}`)]);
      if (!root.isConnected) return;
      const campanhas = (hub.data && hub.data.campanhas) || [];
      const item = campanhas.find(entry => entry.id === campanha.id);
      if (!item) { root.innerHTML = `<div class="callout">${esc(hub.data.erro || 'Não consegui ler a campanha.')}</div>`; return; }
      const mestre = hub.data.papel === 'mestre';
      root.innerHTML = cartaoDaMesa(item, estado.data, resumo.status === 200 ? resumo.data : null, mestre)
        + (mestre && campanhas.length > 1 ? outrasMesas(campanhas.filter(entry => entry.id !== item.id), estado.data) : '');
      root.onclick = event => clicouNaMesa(event, { item, resumo: resumo.data || {}, desenhar });
    };
    await desenhar();
    // Enquanto a página está aberta, a cada 10 segundos (quem entrou, a cena que o mestre abriu).
    const timer = setInterval(() => {
      if (!root.isConnected) return clearInterval(timer);
      if (!document.hidden) desenhar();
      return undefined;
    }, ATUALIZAR);
  }

  function cartaoDaMesa(item, estado, resumo, mestre) {
    const mesa = mesaDe(item, estado);
    const naWiki = item.mesa === 'wiki';
    const pessoas = (resumo && resumo.pessoas) || [];
    const estou = pessoas.some(pessoa => pessoa.eu);
    const linhas = [];
    if (naWiki || mestre) {
      linhas.push(`<div class="hub-linha"><span class="hub-rotulo">Na mesa${naWiki ? '' : ' da wiki'}</span> ${pessoas.length ? `<ul class="hub-grupo hub-pessoas">${pessoas.map(pessoa => `<li style="--hub-cor: ${esc(cor(pessoa.cor))}"${pessoa.eu ? ' class="eu"' : ''}>${pessoa.eu ? 'você' : esc(pessoa.nome)}${mestre && pessoa.papel === 'jogador' && pessoa.conta ? ` <button type="button" class="hub-tirar" data-hub-tirar="${esc(pessoa.conta)}" title="Tirar ${esc(pessoa.nome)} da mesa (pode entrar de novo)">×</button>` : ''}</li>`).join('')}</ul>` : '<span class="note-status">ninguém</span>'}</div>`);
      if (resumo && resumo.cena) linhas.push(`<p class="hub-linha"><span class="hub-rotulo">Cena aberta</span> <span class="hub-valor">${esc(resumo.cena.nome)}</span></p>`);
      if (resumo && resumo.combate) linhas.push(`<p class="hub-linha"><span class="hub-rotulo">Combate</span> rodada ${esc(resumo.combate.rodada)}${resumo.combate.naCenaAberta ? '' : ' (em outra cena)'}</p>`);
    }
    if (!naWiki) linhas.push(`<p class="hub-linha"><span class="hub-rotulo">Foundry</span> <span class="hub-valor">${mesa.aberta ? `aberto no mundo desta campanha${mesa.pessoas ? `, ${plural(mesa.pessoas, 'pessoa conectada', 'pessoas conectadas')}` : ''}` : 'fechado (ou em outro mundo)'}</span></p>`);
    linhas.push(`<p class="hub-linha"><span class="hub-rotulo">Próxima sessão</span> <span class="hub-valor">${item.proxima ? sessao(item.proxima) : 'nenhuma marcada'}</span></p>`);
    const entrar = naWiki || mestre
      ? `<a class="nw-btn nw-btn--lg nw-btn--primary" href="/mesa?campanha=${encodeURIComponent(item.id)}" target="${MESA_ABA}" data-hub-entrar>${naWiki ? 'Entrar na mesa' : 'Preparar a mesa da wiki'}</a>`
      : '';
    const foundry = !naWiki && mesa.url ? `<a class="nw-btn${mesa.aberta ? ' nw-btn--primary' : ''}" href="${esc(mesa.url)}" target="_blank" rel="noopener">Entrar no Foundry</a>` : '';
    const sair = estou ? '<button type="button" class="nw-btn" data-hub-sair-mesa>Sair da mesa</button>' : '';
    const chave = mestre ? `<div class="hub-chave"><span class="hub-rotulo" id="hub-chave-rotulo">Onde a campanha joga</span><div class="cp-table-keys" role="group" aria-labelledby="hub-chave-rotulo">${[['foundry', 'Foundry'], ['wiki', 'Wiki']].map(([key, label]) => `<button type="button" data-hub-chave="${key}" aria-pressed="${naWiki === (key === 'wiki')}">${label}</button>`).join('')}</div></div>` : '';
    const cenas = mestre && resumo && (resumo.cenas || []).length
      ? `<details class="hub-cenas"${naWiki ? ' open' : ''}><summary>Cenas da mesa da wiki (${resumo.cenas.length})</summary><ul>${resumo.cenas.map(cena => `<li${cena.ativa ? ' class="ativa"' : ''}><span>${cena.ativa ? '▶ ' : ''}${esc(cena.nome)}${cena.pasta ? ` <small>${esc(cena.pasta)}</small>` : ''}</span>${cena.ativa ? '<span class="note-status">aberta para os jogadores</span>' : `<button type="button" class="nw-btn" data-hub-cena="${esc(cena.id)}">Abrir para os jogadores</button>`}</li>`).join('')}</ul></details>`
      : '';
    const aviso = !naWiki && !mestre ? '<p class="note-status">A mesa desta campanha é no Foundry. Quando o mestre trouxer a mesa para a wiki, ela aparece aqui.</p>' : '';
    return `<section class="hub-mesa" style="--hub-cor: ${esc(cor(item.cor))}">
      <div class="hub-cartao-topo"><span class="hub-tag">${naWiki ? 'Mesa da wiki' : 'Mesa no Foundry'}</span>${seloDaMesa(mesa)}</div>
      <h3 class="hub-nome">${esc(item.nome)}</h3>
      ${linhas.join('')}${aviso}
      <div class="hub-acoes">${entrar}${foundry}${sair}</div>
      ${chave}${cenas}
    </section>`;
  }

  function outrasMesas(campanhas, estado) {
    return `<section class="hub-secao" data-toc="Outras mesas"><h3>As outras mesas</h3><ul class="hub-outras">${campanhas.map(item => {
      const mesa = mesaDe(item, estado);
      return `<li style="--hub-cor: ${esc(cor(item.cor))}" data-hub-campanha="${esc(item.id)}"><b>${esc(item.nome)}</b>${seloDaMesa(mesa)}<span class="note-status">${item.proxima ? `próxima: ${sessao(item.proxima)}` : 'nenhuma sessão marcada'}</span><button type="button" class="nw-btn" data-hub-mesa>Ver a mesa</button></li>`;
    }).join('')}</ul></section>`;
  }

  async function clicouNaMesa(event, { item, desenhar }) {
    const outra = event.target.closest('[data-hub-campanha]');
    if (outra && event.target.closest('[data-hub-mesa]')) return abrirCampanha(outra.dataset.hubCampanha, 'mesas');
    const sala = `api/mesa/sair?campanha=${encodeURIComponent(item.id)}`;
    if (event.target.closest('[data-hub-sair-mesa]')) {
      const done = await api(sala, { method: 'POST', body: {} });
      if (done.status !== 200) return toast(done.data.erro || 'Não consegui sair da mesa.', 'bad');
      toast(done.data.abas ? 'Você saiu da mesa.' : 'Você já não estava na mesa.');
      return setTimeout(desenhar, 400);
    }
    const tirar = event.target.closest('[data-hub-tirar]');
    if (tirar) {
      const done = await api(sala, { method: 'POST', body: { conta: tirar.dataset.hubTirar } });
      if (done.status !== 200) return toast(done.data.erro || 'Não consegui tirar da mesa.', 'bad');
      return setTimeout(desenhar, 400);
    }
    const cena = event.target.closest('[data-hub-cena]');
    if (cena) {
      const done = await api(`api/mesa/op?campanha=${encodeURIComponent(item.id)}`, { method: 'POST', body: { tipo: 'cena.ativar', cena: cena.dataset.hubCena } });
      if (done.status !== 200) return toast(done.data.erro || 'Não consegui abrir a cena.', 'bad');
      return desenhar();
    }
    const chave = event.target.closest('[data-hub-chave]');
    if (chave && chave.getAttribute('aria-pressed') !== 'true') return virarChave(item, chave.dataset.hubChave, desenhar);
    return undefined;
  }
  // A chave da mesa: o mesmo aviso da página Campanhas, antes de virar.
  async function virarChave(item, mesa, desenhar) {
    const toWiki = mesa === 'wiki';
    const sure = await popup().confirm({
      title: toWiki ? 'Jogar na mesa da wiki' : 'Voltar para o Foundry',
      html: toWiki
        ? `<p>A partir de agora, os jogadores de <b>${esc(item.nome)}</b> entram na mesa da wiki, pela barra dela e por esta página.</p><ul><li>A ficha passa a ser a da wiki: o que muda nela aparece na mesa na hora, e o Foundry deixa de mandar fichas desta campanha.</li><li>Nada do mundo do Foundry se apaga, e dá para voltar.</li></ul>`
        : `<p>Os jogadores de <b>${esc(item.nome)}</b> voltam a entrar pelo Foundry, e quem estiver na mesa da wiki sai em alguns segundos.</p><ul><li>As cenas da mesa da wiki ficam guardadas, e você continua entrando nela.</li><li>Antes da próxima sessão, confira no Foundry as fichas que mudaram na mesa da wiki.</li></ul>`,
      ok: toWiki ? 'Jogar na wiki' : 'Voltar para o Foundry'
    });
    if (!sure) return;
    const saved = await api(`api/campanhas/${encodeURIComponent(item.id)}`, { method: 'PUT', body: { mesa } });
    if (saved.status !== 200) return toast(saved.data.erro || 'Não consegui mudar a mesa.', 'bad');
    desenhar();
  }

  // As páginas e o que monta cada uma, para a wiki de quem pede (papel: 'mestre' ou 'jogador').
  window.wikiHub = {
    paginas: papel => ({ hub: hubPage(papel), mesas: mesasPage(papel) }),
    setup: { hub: content => setupHub(content), mesas: content => setupMesas(content) }
  };
})();

// A janela Grupo do mestre na mesa (o C151; a conta e a marcação em compartilhado/grupo.mjs): os personagens dos jogadores
// lado a lado, que se redesenha quando um deles muda. Abre pelo botão na aba de Atores e no Balcão. É também a entrada da
// recompensa (o C155), do saque da cena (o C152) e da revista (o C154).
import { esc } from './combate/apoio.mjs';
import { SISTEMA } from './config.mjs';
import { htmlDoGrupo, resumoDoPersonagem } from './compartilhado/grupo.mjs';
import { lugaresDe } from './inventario-grade.mjs';
import { compatDoItem, detalheDoItem, itemNaRegra } from './regras-grade-ator.mjs';

const { ApplicationV2 } = foundry.applications.api;

// O grupo: os personagens com um jogador dono, menos o que saiu para outra campanha (o C35). O ator do jogador de agora,
// antes; no resto, pelo nome.
export const grupoDaMesa = () => game.actors.filter(ator => ator.type === 'personagem' && ator.hasPlayerOwner && !ator.getFlag(SISTEMA, 'saiu'))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

export const resumoDoAtor = ator => resumoDoPersonagem({
  id: ator.id, nome: ator.name, hp: { atual: ator.system.hp.value, max: ator.system.hp.max }, dinheiro: ator.system.dinheiro, lugares: lugaresDe(ator),
  itens: ator.items.map(item => ({ ...itemNaRegra(item), qtd: item.system.quantidade ?? 1, detalhe: detalheDoItem(item), compat: compatDoItem(item) })),
  lesoes: ator.items.filter(item => item.type === 'lesao').map(item => item.name)
});

// As ações dos outros módulos na janela (a recompensa, o saque e a revista se registram aqui): { rotulo, icone, fazer } no
// pé, e as de um personagem (porPersonagem: true), que recebem o ator.
const acoes = new Map();
export const registrarAcaoDoGrupo = (id, acao) => acoes.set(id, acao);

export class JanelaDoGrupo extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: `${SISTEMA}-grupo`,
    classes: [SISTEMA, 'janela-do-grupo', 'themed', 'theme-dark'],
    position: { width: 980, height: 'auto' },
    window: { title: 'Grupo', icon: 'fa-solid fa-people-group', resizable: true }
  };

  async _renderHTML() {
    const [doPersonagem, doGrupo] = [true, false].map(um => [...acoes].filter(([, acao]) => Boolean(acao.porPersonagem) === um));
    const botao = ([id, acao], ator = '') => `<button type="button" data-acao-do-grupo="${esc(id)}"${ator ? ` data-ator="${esc(ator)}"` : ''}><i class="${esc(acao.icone)}" inert></i> ${esc(acao.rotulo)}</button>`;
    return `${htmlDoGrupo(grupoDaMesa().map(resumoDoAtor), { botoes: r => (doPersonagem.length ? `<p class="botoes">${doPersonagem.map(acao => botao(acao, r.id)).join('')}</p>` : '') })}
      ${doGrupo.length ? `<footer class="acoes-do-grupo">${doGrupo.map(acao => botao(acao)).join('')}</footer>` : ''}`;
  }

  _replaceHTML(resultado, conteudo) {
    conteudo.innerHTML = resultado;
    conteudo.onclick = evento => {
      const abrir = evento.target.closest('[data-grupo-abrir]'), acao = evento.target.closest('[data-acao-do-grupo]');
      if (abrir) game.actors.get(abrir.dataset.grupoAbrir)?.sheet.render({ force: true });
      else if (acao) acoes.get(acao.dataset.acaoDoGrupo)?.fazer(game.actors.get(acao.dataset.ator) ?? null);
    };
  }
}

let janela = null;
export function abrirGrupo() {
  if (!game.user.isGM) { ui.notifications.warn('O painel Grupo é do mestre.'); return null; }
  janela ??= new JanelaDoGrupo();
  return janela.render({ force: true });
}

// Um personagem mudou (ou um item dele): a janela aberta se redesenha, uma vez por leva de mudanças.
let esperando = null;
function aoMudar(documento) {
  const ator = documento.documentName === 'Actor' ? documento : documento.parent;
  if (!janela?.rendered || ator?.type !== 'personagem') return;
  clearTimeout(esperando);
  esperando = setTimeout(() => { if (janela?.rendered) janela.render(); }, 150);
}

function botaoNaAbaDeAtores(app, html) {
  if (!game.user.isGM || html.querySelector('[data-painel-do-grupo]')) return;
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.dataset.painelDoGrupo = '';
  botao.innerHTML = '<i class="fa-solid fa-people-group" inert></i><span>Grupo</span>';
  botao.addEventListener('click', () => abrirGrupo());
  (html.querySelector('.directory-footer') ?? html).append(botao);
}

export function registrarGrupo() {
  Hooks.on('renderActorDirectory', botaoNaAbaDeAtores);
  for (const gancho of ['createActor', 'updateActor', 'deleteActor', 'createItem', 'updateItem', 'deleteItem']) Hooks.on(gancho, aoMudar);
}

export const API = { abrirGrupo, grupoDaMesa, resumoDoAtor };

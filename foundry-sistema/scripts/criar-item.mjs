// CORE 0.92.4: playersCreateInventory (settings.js) e item-create da ficha.
// A permissão é relida na ação: uma ficha aberta pode ter sido desenhada antes de o mestre desligar a opção.
import { config } from './configuracoes.mjs';
import { dadosDoItemNovo, ehTipoMochila } from './regras-mochila.mjs';

export function podeCriarItemNaFicha(ator) {
  return Boolean(ator?.isOwner && ['personagem', 'capanga'].includes(ator.type)
    && (game.user.isGM || config('jogadoresCriamItens')));
}

// tipo: o do item, ou "mochila" (o C160): um equipamento com o tamanho de mochila, que se muda na ficha que abre.
export async function criarItemNaFicha(ator, tipo) {
  if (!podeCriarItemNaFicha(ator) || !(ehTipoMochila(tipo) || Object.hasOwn(CONFIG.Item.dataModels, tipo))) return null;
  const [criado] = await ator.createEmbeddedDocuments('Item', [dadosDoItemNovo(tipo, game.i18n.localize('TYPES.Item.' + tipo))]);
  return criado ?? null;
}

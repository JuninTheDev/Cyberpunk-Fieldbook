// O que os conversores do Foundry 12 (importar-foundry.js) e do 14 (importar-foundry-14.js) dividem: o caminho de um
// arquivo na pasta Data, o texto sem o HTML e o volume.

// O caminho de um arquivo dentro da pasta Data (o Foundry guarda com %20 e às vezes com barra dobrada). Da internet, ou
// saindo da pasta, não é um arquivo do Foundry.
function caminhoDe(src) {
  if (!src || /^(https?:|data:)/i.test(src)) return '';
  let texto = String(src);
  try { texto = decodeURIComponent(texto); } catch { /* fica como está */ }
  texto = texto.replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^\.?\//, '');
  return texto.split('/').includes('..') ? '' : texto;
}
// Os arquivos do próprio programa do Foundry (os ícones, os sons e o mapa do tutorial): não estão na pasta Data.
const DO_PROGRAMA = /^(icons|nue|sounds|ui|cards|canvas|tours)\//i;

const resto = (a, n) => ((a % n) + n) % n;

// O volume do Foundry é o ganho (0 a 1); a mesa guarda a posição do controle, como o volumeToInput do Foundry 12
// (o ganho elevado a 1/1,5).
const nivelDoFoundry = volume => Math.round(Math.min(1, Math.max(0, Number(volume) || 0)) ** (1 / 1.5) * 100) / 100;

const semEntidades = texto => String(texto || '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// O HTML como texto corrido, com uma linha por parágrafo.
const textoDe = html => semEntidades(String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, ''))
  .split('\n').map(linha => linha.trim()).filter(Boolean).join('\n');
// Numa linha só: as marcas de dentro da frase (negrito, itálico, link) saem sem deixar espaço; os parágrafos viram espaço.
const semHtml = texto => String(texto || '').replace(/<\/?(?:b|i|em|strong|u|span|a)\b[^>]*>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
// O id do documento no fim de um uuid ("Actor.abc" → "abc").
const idDoAtor = uuid => String(uuid || '').split('.').pop();
const juntar = partes => [...new Set(partes.filter(Boolean))].join('\n\n');

module.exports = { caminhoDe, DO_PROGRAMA, resto, nivelDoFoundry, textoDe, semHtml, idDoAtor, juntar };

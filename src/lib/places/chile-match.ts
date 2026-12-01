import { regions } from '@/lib/chile/locations';

/**
 * Empareja la región y comuna que entrega Google («Región Metropolitana»,
 * «Las Condes») con la lista oficial que usan los formularios de Chile
 * (`src/lib/chile/locations.ts`). Sin coincidencia segura devuelve `null`:
 * mejor dejar el campo para elegirlo a mano que elegir uno equivocado.
 */
const COMBINING = new RegExp('[' + String.fromCharCode(0x300) + '-' + String.fromCharCode(0x36f) + ']', 'g');

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(COMBINING, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lo que distingue a una región: sin «región de/del», «y de la», etc. */
function regionCore(text: string): string {
  return normalize(text)
    .replace(/^(region|reg)( de| del)? /, '')
    .replace(/^(la |los |las )/, '')
    .replace(/ region$/, '');
}

export function matchChileRegion(googleRegion: string): string | null {
  const core = regionCore(googleRegion);
  if (!core) return null;
  if (core.startsWith('metropolitana') || core === 'santiago metropolitan' || core.includes('metropolitan')) {
    return regions.find((region) => normalize(region.name).includes('metropolitana'))?.name ?? null;
  }
  const exact = regions.find((region) => regionCore(region.name) === core);
  if (exact) return exact.name;
  // «O'Higgins», «Aysén», «Magallanes y la Antártica»: Google suele abreviar el nombre largo.
  // Se comparan las palabras con significado (sin «de», «la», «y»…) y solo vale una coincidencia ÚNICA.
  const words = significantWords(core);
  const partial = regions.filter((region) => {
    const candidate = significantWords(regionCore(region.name));
    return words.every((word) => candidate.includes(word)) || candidate[0] === words[0];
  });
  return partial.length === 1 ? partial[0].name : null;
}

const STOP_WORDS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y']);

function significantWords(text: string): string[] {
  return text.split(' ').filter((word) => word && !STOP_WORDS.has(word));
}

export function matchChileRegionComuna(googleRegion: string, googleComuna: string): { region: string; comuna: string | null } | null {
  const regionName = matchChileRegion(googleRegion);
  if (!regionName) return null;
  const comunas = regions.find((region) => region.name === regionName)?.comunas ?? [];
  const target = normalize(googleComuna);
  const comuna = target ? comunas.find((candidate) => normalize(candidate) === target) ?? null : null;
  return { region: regionName, comuna };
}

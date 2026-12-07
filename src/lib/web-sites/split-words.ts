/**
 * Palabras de un título para la animación «Cinematográfica»: cada palabra se
 * pinta en su propio `<span>` y entra con un pequeño retraso según su orden.
 *
 * Puro y sin perder texto: unir `word + space` de todas las piezas devuelve el
 * texto original tal cual (espacios, saltos y signos incluidos), así el título
 * se lee y se corta en líneas igual que sin animación.
 */
export interface WordPiece {
  word: string;
  /** Espacio que sigue a la palabra ('' en la última). */
  space: string;
}

/** Desde la palabra 12 en adelante, todas entran con el retraso máximo (un título largo no se hace eterno). */
export const MAX_WORD_STAGGER = 12;

export function splitWords(text: string): WordPiece[] {
  const pieces: WordPiece[] = [];
  const lead = /^\s*/.exec(text)?.[0] ?? '';
  if (lead) pieces.push({ word: '', space: lead });
  for (const match of text.slice(lead.length).matchAll(/(\S+)(\s*)/g)) pieces.push({ word: match[1] ?? '', space: match[2] ?? '' });
  return pieces;
}

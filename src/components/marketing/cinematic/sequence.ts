import manifest from '../../../../public/marketing/cinematic/seq/manifest.json';

/**
 * Fotogramas WebP de los videos v1 y v2 (scripts/generate-cinematic-frames.cjs).
 * La landing usa solo el primer cuadro de v1, como foto fija del hero
 * (HeroScene.tsx); el video de fondo del login (LoginVideo.tsx) recorre los
 * dos. Aquí quedan también dos ayudas numéricas que usan live.ts y heroSky.ts.
 */

export type Clip = 0 | 1;

export function clamp01(value: number): number {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

/** Interpolación de Hermite entre dos bordes: arranca y termina suave. */
export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Ruta de un fotograma. `?v=` cambia al regenerarlos, así se pueden cachear un año. */
export function frameUrl(clip: Clip, prefix: 'd' | 'm', index: number): string {
  return `/marketing/cinematic/seq/v${clip + 1}/${prefix}_${String(index + 1).padStart(3, '0')}.webp?v=${manifest.version}`;
}

/** Lo que comparten las etapas de `scripts/seed-manual-demo-history.ts`. */
export interface DemoContext {
  companyId: string;
  userId: string;
  userName: string;
  /** Bodega principal (la que muestran por defecto las pantallas de retail). */
  centralId: string;
  now: Date;
  /** Fecha (mediodía de Santiago, por defecto) de hace `daysAgo` días. */
  at: (daysAgo: number, hour?: number) => Date;
  /** `YYYY-MM-DD` de hoy ± `offset` días. */
  isoDay: (offset: number) => string;
}

/** Generador pseudoaleatorio determinista: dos corridas dan los mismos datos. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Dígito verificador del RUT (módulo 11). */
export function rutDv(body: number): string {
  let sum = 0;
  let factor = 2;
  for (const digit of String(body).split('').reverse()) {
    sum += Number(digit) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const rest = 11 - (sum % 11);
  return rest === 11 ? '0' : rest === 10 ? 'K' : String(rest);
}

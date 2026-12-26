/**
 * Geometría del estilo «Festival»: la estrella de ocho puntas y las cintas de
 * luz. Pura y sin imágenes, para que el sitio, el fondo de las secciones y la
 * imagen para compartir dibujen exactamente lo mismo.
 */

const POINTS = 8;

/** Cuánto entra cada valle respecto de la punta. */
export const FESTIVAL_STAR_VALLEY = 0.58;

/** Las 16 esquinas de la estrella (punta, valle, punta…), centrada en 0,0. */
export function festivalStarVertices(outer: number, inner = outer * FESTIVAL_STAR_VALLEY, turn = 0): [number, number][] {
  return Array.from({ length: POINTS * 2 }, (_, i) => {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = ((22.5 + i * 22.5 + turn) * Math.PI) / 180;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
}

/**
 * Contorno de la estrella: puntas en parejas (22,5°) y valles entre ellas,
 * centrada en 0,0. Parte a mitad de un lado y no en una punta: al dibujarse el
 * trazo, la unión del comienzo queda en una recta y ninguna punta se ve cortada.
 */
export function festivalStarPath(outer: number, inner?: number): string {
  const vertices = festivalStarVertices(outer, inner);
  const [first, last] = [vertices[0]!, vertices[vertices.length - 1]!];
  const middle = [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2] as const;
  return `M${[middle, ...vertices].map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;
}

export const FESTIVAL_STAR = { outer: festivalStarPath(100), middle: festivalStarPath(82), inner: festivalStarPath(62, 38), mark: festivalStarPath(56) } as const;

type Curve = readonly number[];

export interface FestivalRibbon {
  /** Cada hebra de la cinta, de borde a borde. */
  strands: string[];
  /** La superficie completa, para el velo de color. */
  body: string;
}

/** Cinta entre dos curvas (x,y por punto: inicio y tramos cúbicos): las hebras son los pasos intermedios. */
function lightRibbon(from: Curve, to: Curve, count: number): FestivalRibbon {
  const pairs = (curve: Curve) => Array.from({ length: curve.length / 2 }, (_, i) => `${curve[i * 2]} ${curve[i * 2 + 1]}`);
  const strands = Array.from({ length: count }, (_, step) => {
    const t = step / (count - 1);
    const [start, ...rest] = pairs(from.map((value, i) => Math.round(value + (to[i]! - value) * t)));
    return `M${start}C${rest.join(' ')}`;
  });
  const [end, ...back] = pairs(to).reverse();
  return { strands, body: `${strands[0]}L${end}C${back.join(' ')}Z` };
}

/** Las dos cintas de la portada, en un lienzo de 1600 × 900. */
export const FESTIVAL_RIBBONS: readonly FestivalRibbon[] = [
  lightRibbon([-80, 690, 260, 460, 470, 960, 840, 720, 1180, 500, 1330, 130, 1700, 250], [-80, 990, 330, 950, 610, 640, 900, 600, 1190, 560, 1420, 520, 1700, -60], 28),
  lightRibbon([-80, 860, 300, 1010, 560, 760, 900, 830, 1240, 900, 1420, 640, 1700, 700], [-80, 780, 260, 800, 620, 930, 930, 880, 1230, 830, 1460, 850, 1700, 520], 16),
];

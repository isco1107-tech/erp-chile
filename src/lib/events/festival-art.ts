/**
 * Geometría del estilo «Festival»: la estrella de ocho puntas y las cintas de
 * luz. Pura y sin imágenes, para que el sitio, el fondo de las secciones y la
 * imagen para compartir dibujen exactamente lo mismo.
 */

/**
 * La estrella es la de ocho puntas en parejas de la tradición mapuche, trazada
 * solo con líneas rectas y a 45°: dos puntas miran a cada lado, con un ángulo
 * recto entre un lado y el otro y una «V» entre las dos puntas de cada pareja.
 *
 * Dos medidas la definen: `tip`, hasta dónde llega la punta, y `side`, cuánto se
 * separa del eje. Todo lo demás (la esquina recta en `side, side` y el fondo de
 * la «V» en `tip - side`) sale de ahí, porque ningún borde se inclina de otra forma.
 */
const SIDE = 0.37;

/** Radio del círculo que cabe dentro de la estrella (su esquina recta), respecto de la punta. */
export const FESTIVAL_STAR_VALLEY = SIDE * Math.SQRT2;

/** Las 16 esquinas de la estrella (punta, esquina recta, punta, «V»…), centrada en 0,0 y girada `turn` grados. */
export function festivalStarVertices(tip: number, side = tip * SIDE, turn = 0): [number, number][] {
  const quarter = [[tip, side], [side, side], [side, tip], [0, tip - side]] as const;
  return Array.from({ length: 16 }, (_, i) => {
    const [x, y] = quarter[i % 4]!;
    const angle = ((Math.floor(i / 4) * 90 + turn) * Math.PI) / 180;
    return [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
  });
}

/**
 * Contorno de la estrella, centrado en 0,0. Parte a mitad de un lado y no en una
 * punta: al dibujarse el trazo, la unión del comienzo queda en una recta y
 * ninguna punta se ve cortada.
 */
export function festivalStarPath(tip: number, side?: number): string {
  const vertices = festivalStarVertices(tip, side);
  const [first, last] = [vertices[0]!, vertices[vertices.length - 1]!];
  const middle = [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2] as const;
  return `M${[middle, ...vertices].map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;
}

/** Grosor de cada franja, con la punta de la estrella en 100. */
export const FESTIVAL_STAR_BAND = 8;

/**
 * La estrella completa: dos franjas del mismo grosor, una dentro de la otra, con
 * un canal angosto entre medio y el centro vacío. `outer` e `inner` son el centro
 * de cada franja (se trazan con `FESTIVAL_STAR_BAND`); `shape` es la silueta y
 * `core`, el espacio del centro. `edges` son los cuatro bordes, para dibujarla en línea fina.
 */
export const FESTIVAL_STAR = {
  shape: festivalStarPath(100, 37),
  outer: festivalStarPath(90.4, 33),
  inner: festivalStarPath(58.9, 21.3),
  core: festivalStarPath(49.2, 17.3),
  edges: [festivalStarPath(100, 37), festivalStarPath(80.8, 29), festivalStarPath(68.6, 25.3), festivalStarPath(49.2, 17.3)],
} as const;

/** Todo menos el interior de la estrella (con `clip-rule: evenodd`): con un logo propio la luz sale solo hacia afuera y su fondo queda transparente. */
export const FESTIVAL_STAR_OUTSIDE = `M-220-220H220V220H-220Z${festivalStarPath(97, 32)}`;

/** El resplandor alrededor de la estrella: trazos cada vez más angostos y transparentes sobre `outer` (nunca un `filter`). */
export const FESTIVAL_BLOOM = Array.from({ length: 12 }, (_, i) => ({ width: 48 - i * 3.2, opacity: Number((0.03 + i * 0.0085).toFixed(3)) }));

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

/**
 * La corona de la portada «Gala»: una tiara de filigrana (volutas de alambre
 * de oro, un corazón al frente y brillantes) que continúa en una galería baja
 * hasta cerrar el aro. Se dibuja una vez «desenrollada» en un plano (`u` a lo
 * largo de la banda, `v` hacia arriba) y de ahí salen las dos versiones: la
 * malla 3D (`gala-scene.ts`) y el dibujo SVG de respaldo (`tiaraSvg`), que es
 * lo que se ve sin WebGL, con «reducir movimiento» y en las miniaturas del
 * editor. Puro: sin DOM ni azar, siempre devuelve lo mismo.
 */

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];

/** Radio del aro (la tiara mide `2 · RING` de ancho). */
export const RING = 2.55;
/** Cuánto se abre hacia afuera al subir. */
const FLARE = 0.13;
const TURN = Math.PI * 2;

export interface Wire {
  /** Trazo desenrollado, del comienzo al final. */
  points: Vec2[];
  /** Grosor del alambre. */
  radius: number;
  /** Cuándo empieza a tejerse y cuánto demora (0 a 1 de toda la corona). */
  start: number;
  span: number;
}

export interface Gem {
  at: Vec2;
  size: number;
  birth: number;
}

/** Voluta: radios cada cuarto de vuelta desde afuera hacia el centro. `turn` = 1 antihorario, -1 horario. */
function scroll(cx: number, cy: number, startDeg: number, turn: 1 | -1, radii: readonly number[], perQuarter: number): Vec2[] {
  const out: Vec2[] = [];
  const last = radii.length - 1;
  for (let step = 0; step <= last * perQuarter; step++) {
    const t = step / perQuarter;
    const i = Math.min(last - 1, Math.floor(t));
    const f = t - i;
    const p0 = radii[Math.max(0, i - 1)]!;
    const p1 = radii[i]!;
    const p2 = radii[i + 1]!;
    const p3 = radii[Math.min(last, i + 2)]!;
    // Catmull-Rom: el radio cambia sin quiebres entre un cuarto de vuelta y el siguiente.
    const r = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
    const angle = (startDeg * Math.PI) / 180 + (turn * t * Math.PI) / 2;
    out.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
  }
  return out;
}

/** Curva suave entre dos puntos con su dirección de salida y de llegada. */
function join(p0: Vec2, m0: Vec2, p1: Vec2, m1: Vec2, steps: number): Vec2[] {
  const out: Vec2[] = [];
  for (let step = 1; step < steps; step++) {
    const t = step / steps;
    const t2 = t * t;
    const t3 = t2 * t;
    const a = 2 * t3 - 3 * t2 + 1;
    const b = t3 - 2 * t2 + t;
    const c = -2 * t3 + 3 * t2;
    const d = t3 - t2;
    out.push([a * p0[0] + b * m0[0] + c * p1[0] + d * m1[0], a * p0[1] + b * m0[1] + c * p1[1] + d * m1[1]]);
  }
  return out;
}

const place = (points: Vec2[], scale: number, from: number, to: number): Vec2[] => points.map(([x, y]) => [(x - from) * scale + to, y * scale]);
const mirror = (points: Vec2[]): Vec2[] => points.map(([x, y]) => [-x, y]);

/** La «S» grande del frente: voluta de arriba, bajada y voluta de abajo. */
function mainScroll(q: number): Vec2[] {
  const top = scroll(0.48, 1.62, 180, -1, [0.4, 0.41, 0.39, 0.32, 0.21, 0.14, 0.1, 0.05], q).reverse();
  const bottom = scroll(0.46, 0.44, 0, -1, [0.54, 0.42, 0.37, 0.25, 0.17, 0.12, 0.09, 0.04], q);
  return [...top, ...join([0.08, 1.62], [0, -1.6], [1, 0.44], [-0.12, -1.15], q * 5), ...bottom];
}

/** El arco lateral: sube desde la banda y se enrosca hacia adentro. */
function archScroll(q: number): Vec2[] {
  const curl = scroll(1.1, 1.05, 0, 1, [0.66, 0.63, 0.46, 0.3, 0.26, 0.19, 0.12, 0.08, 0.04], q);
  return [[1.2, 0.02], ...join([1.2, 0.02], [0.75, 0.05], [1.76, 1.05], [0, 1.25], q * 3), ...curl];
}

/** La voluta chica que apoya el arco. */
function smallScroll(q: number): Vec2[] {
  const curl = scroll(1.36, 0.56, 0, 1, [0.32, 0.3, 0.26, 0.21, 0.16, 0.12, 0.08, 0.04], q);
  return [[0.92, 0.02], ...join([0.92, 0.02], [0.85, 0.02], [1.68, 0.56], [0, 0.7], q * 3), ...curl];
}

/** Módulos laterales: escala y dónde apoya cada uno. Los cuatro primeros son la tiara; el resto, la galería que cierra el aro. */
function modules(): Array<{ scale: number; at: number }> {
  const out: Array<{ scale: number; at: number }> = [];
  let at = 0.64;
  for (const scale of [1, 0.84, 0.68, 0.54]) {
    out.push({ scale, at });
    at += 1.12 * scale + 0.045;
  }
  const rest = Math.PI * RING - at;
  const count = 7;
  const scale = rest / count / 1.16;
  for (let i = 0; i < count; i++) out.push({ scale, at: at + (rest / count) * i });
  return out;
}

export interface Tiara {
  wires: Wire[];
  gems: Gem[];
}

/** Dibuja la corona desenrollada. `detail` = puntos por cuarto de vuelta (más = más suave). */
export function tiara(detail = 7): Tiara {
  const wires: Wire[] = [];
  const gems: Gem[] = [];
  const both = (points: Vec2[], radius: number, start: number, span: number) => {
    wires.push({ points, radius, start, span }, { points: mirror(points), radius, start, span });
  };
  const gem = (at: Vec2, size: number, birth: number) => {
    gems.push({ at, size, birth }, { at: [-at[0], at[1]], size, birth });
  };

  both(mainScroll(detail), 0.05, 0.06, 0.46);
  gem([0.48, 1.62], 0.085, 0.56);
  gem([0.46, 0.44], 0.1, 0.6);

  modules().forEach(({ scale, at }, index) => {
    const q = index < 4 ? detail : Math.max(3, Math.round(detail * 0.55));
    const start = Math.min(0.5, 0.14 + index * 0.075);
    const wire = Math.max(0.024, 0.046 * Math.sqrt(scale));
    both(place(archScroll(q), scale, 0.64, at), wire, start, 0.34);
    both(place(smallScroll(q), scale, 0.64, at), wire * 0.92, start + 0.05, 0.3);
    gem([(1.1 - 0.64) * scale + at, 1.05 * scale], 0.05 + 0.04 * scale, start + 0.38);
    gem([(1.36 - 0.64) * scale + at, 0.56 * scale], 0.045 + 0.03 * scale, start + 0.4);
  });

  // Brillantes engastados entre los dos aros de la banda.
  const studs = 46;
  for (let i = 0; i < studs; i++) gems.push({ at: [((i + 0.5) / studs - 0.5) * TURN * RING, -0.15], size: 0.078, birth: 0.62 + 0.3 * Math.abs((i + 0.5) / studs - 0.5) * 2 });
  return { wires, gems };
}

/** Las dos huinchas de la banda (alturas desenrolladas). */
export const BANDS = [0, -0.3] as const;

/** Envuelve un punto desenrollado alrededor del aro. El frente mira a `+z`. */
export function wrap([u, v]: Vec2, lift = 0): Vec3 {
  const angle = u / RING;
  const r = RING + FLARE * v + lift;
  return [Math.sin(angle) * r, v, Math.cos(angle) * r];
}

/** Contorno del corazón (ancho 1, alto ~0,95; la punta abajo en el origen). */
export function heartOutline(steps: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * TURN;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    out.push([x / 32, (y + 17) / 32]);
  }
  return out;
}

/** Corazón al frente: dónde apoya la punta y su tamaño. */
export const HEART = { at: [0, 1.74] as Vec2, size: 0.84 };

// ---------------------------------------------------------------------------
// Respaldo en SVG
// ---------------------------------------------------------------------------

export interface TiaraDrawing {
  viewBox: string;
  /** Alambres del frente, cada uno con su turno de dibujarse (0 a 1), y del fondo (galería, más tenue). */
  front: Array<{ d: string; at: number }>;
  back: string;
  heart: string;
  gems: Array<{ x: number; y: number; r: number }>;
}

let drawing: TiaraDrawing | null = null;

/** La corona vista de frente y un poco desde arriba, lista para `<path>`. Se calcula una sola vez. */
export function tiaraSvg(): TiaraDrawing {
  if (drawing) return drawing;
  const tilt = 0.2;
  const unit = 100;
  const project = (point: Vec2): { x: number; y: number; z: number } => {
    const [x, y, z] = wrap(point);
    return { x: Math.round(x * unit), y: Math.round((-y * Math.cos(tilt) + z * Math.sin(tilt)) * unit), z };
  };
  const { wires, gems } = tiara(3);
  const pair = ({ x, y }: { x: number; y: number }) => `${x} ${y}`;
  const outline = (points: Vec2[]) => `M${points.map((point) => pair(project(point))).join('L')}Z`;
  /** Curva por los puntos medios: con pocos puntos queda suave. Un punto medio de enteros es exacto, así que `T` no acumula error. */
  const path = (points: Vec2[]) => {
    const dots = points.map(project);
    const middle = dots.slice(1, -1).map((dot, i) => ({ x: (dot.x + dots[i + 2]!.x) / 2, y: (dot.y + dots[i + 2]!.y) / 2 }));
    return `M${pair(dots[0]!)}Q${pair(dots[1]!)} ${middle.map(pair).join('T')}L${pair(dots[dots.length - 1]!)}`;
  };
  const isBack = (points: Vec2[]) => Math.abs(points[Math.floor(points.length / 2)]![0]) > (Math.PI / 2) * RING;
  const ring = (v: number, from: number, to: number) => path(Array.from({ length: 25 }, (_, i): Vec2 => [(from + ((to - from) * i) / 24) * RING, v]));
  const quarter = Math.PI / 2;
  const front = wires.filter((wire) => !isBack(wire.points)).map((wire) => ({ d: path(wire.points), at: Math.round(wire.start * 100) / 100 }));
  const back = wires.filter((wire) => isBack(wire.points)).map((wire) => path(wire.points));
  for (const v of BANDS) {
    front.push({ d: ring(v, -quarter, quarter), at: 0 });
    back.push(ring(v, quarter, 3 * quarter));
  }
  drawing = {
    viewBox: '-290 -262 580 372',
    front,
    back: back.join(''),
    heart: outline(heartOutline(48).map(([x, y]): Vec2 => [x * HEART.size + HEART.at[0], y * HEART.size + HEART.at[1]])),
    gems: gems
      .filter((gem) => Math.abs(gem.at[0]) < quarter * RING * 0.92)
      .map((gem) => {
        const { x, y } = project(gem.at);
        return { x, y, r: Math.round(gem.size * unit * 0.8 * 10) / 10 };
      }),
  };
  return drawing;
}

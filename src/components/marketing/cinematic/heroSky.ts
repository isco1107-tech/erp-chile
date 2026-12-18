import { seeded, traceAmounts, wrap } from './constellation';
import { CONSTELLATIONS, projectStars, starRadius, type Point } from './constellations';
import { smoothstep } from './sequence';

/**
 * Cielo animado del hero de la landing (`/`): un canvas transparente sobre la
 * foto fija del hero (el cielo de Atacama, primer cuadro de v1) y detrás del
 * texto. Dibuja:
 *
 * - el planeta de la foto: recorre la órbita que la imagen ya trae alrededor
 *   de la estrella dorada (RING) y se esconde en su brillo al pasar por detrás;
 * - sistemas solares: una estrella con planetas en órbitas inclinadas, más
 *   rápidos los de adentro (tercera ley de Kepler);
 * - constelaciones reales del cielo austral (constellations.ts) que se trazan,
 *   muestran su nombre y se apagan por turnos, mientras derivan despacio;
 * - estrellas que titilan y derivan, y cada tanto una estrella fugaz.
 *
 * Cada constelación y cada sistema busca su lugar al cambiar el tamaño: el
 * cielo oscuro de la foto más cercano al que prefiere, sin tocar nunca el
 * texto (`[data-sky-avoid]`), la barra de arriba ni la órbita de la foto. Una
 * constelación sin espacio para su nombre va sin él; lo que no cabe en
 * ninguna parte, esa pantalla no lo muestra.
 *
 * Lo mueve el tiempo, no el scroll: con movimiento reducido o en modo liviano
 * (device.ts) se dibuja un solo cuadro quieto. Corre solo mientras el hero
 * está a la vista y la pestaña abierta, a ~30 cuadros por segundo (es fondo:
 * no necesita más). Las funciones puras se prueban sin DOM.
 */

export type FrameSet = 'desktop' | 'mobile';

/** Mismo corte que el `<picture>` del hero: hasta este ancho se ve el recorte vertical de la foto. */
export const MOBILE_FRAME_QUERY = '(max-width: 760px)';

/**
 * Tamaño de la foto en cada set (px). La móvil es el recorte vertical
 * centrado de la de escritorio (scripts/generate-cinematic-frames.cjs): todo
 * se mide en px de la de escritorio y en la móvil se corre `left`.
 */
export const FRAMES: Readonly<Record<FrameSet, { width: number; height: number; left: number }>> = {
  desktop: { width: 1920, height: 1080, left: 0 },
  mobile: { width: 608, height: 1080, left: 656 },
};

/**
 * Versión de los fotogramas (manifest.json) sobre la que se midieron STAR y
 * RING. Si se regeneran, hay que medirlas de nuevo (lo exige la prueba).
 */
export const MEASURED_ON = 'd3233868a4';

/** Estrella dorada de la foto: centro del brillo y radios del resplandor (px de la foto de escritorio). */
export const STAR = { x: 1146.5, y: 288.8, glare: 34, halo: 64 } as const;

export interface Ellipse {
  cx: number;
  cy: number;
  /** Semiejes mayor y menor. */
  a: number;
  b: number;
  /** Giro del eje mayor (radianes, horario en pantalla). */
  tilt: number;
}

/** Órbita que la foto trae alrededor de la estrella (ajuste por mínimos cuadrados sobre v1/d_001, error medio 0,3 px). */
export const RING: Ellipse = { cx: 1149.3, cy: 294.2, a: 232.2, b: 52.3, tilt: (-29.33 * Math.PI) / 180 };

export interface Cover {
  scale: number;
  /** Dónde cae el origen de la foto de escritorio en la caja (puede ser negativo). */
  x: number;
  y: number;
}

/** Cómo queda la foto con `object-fit: cover` centrado en una caja de width × height. */
export function coverOf(set: FrameSet, width: number, height: number): Cover {
  const frame = FRAMES[set];
  const scale = Math.max(width / frame.width, height / frame.height);
  return { scale, x: (width - frame.width * scale) / 2 - frame.left * scale, y: (height - frame.height * scale) / 2 };
}

/** Un punto de la foto de escritorio (px) en la caja. */
export function toScreen(cover: Cover, x: number, y: number): Point {
  return { x: cover.x + x * cover.scale, y: cover.y + y * cover.scale };
}

/** La órbita de la foto en la caja. */
export function ringOnScreen(cover: Cover): Ellipse {
  const center = toScreen(cover, RING.cx, RING.cy);
  return { cx: center.x, cy: center.y, a: RING.a * cover.scale, b: RING.b * cover.scale, tilt: RING.tilt };
}

/** Una caja en px del canvas. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** ¿Se tocan dos cajas, o quedan a menos de `gap` px? */
export function overlaps(a: Box, b: Box, gap = 0): boolean {
  return a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;
}

/** La caja agrandada `by` px por lado. */
export function grow(box: Box, by: number): Box {
  return { left: box.left - by, top: box.top - by, right: box.right + by, bottom: box.bottom + by };
}

/** La caja que encierra una elipse inclinada. */
export function ellipseBox({ cx, cy, a, b, tilt }: Ellipse): Box {
  const halfWidth = Math.hypot(a * Math.cos(tilt), b * Math.sin(tilt));
  const halfHeight = Math.hypot(a * Math.sin(tilt), b * Math.cos(tilt));
  return { left: cx - halfWidth, top: cy - halfHeight, right: cx + halfWidth, bottom: cy + halfHeight };
}

/** Un lugar para algo del cielo: centro y radio en px de la foto de escritorio (en la móvil, la misma zona de la imagen). */
export interface Spot {
  x: number;
  y: number;
  r: number;
}

/**
 * Zona donde prefiere ir algo del cielo: su lugar ideal (px de la foto), cuánto
 * puede correrse si ahí estorba y los radios que acepta, de mayor a menor.
 */
export interface Zone {
  x: number;
  y: number;
  reach: number;
  sizes: readonly number[];
}

/** Paso (px de la foto) con que se buscan lugares dentro de una zona. */
export const SEARCH_STEP = 20;

/**
 * Lugares a probar en una zona, en orden: el radio más grande primero y, con
 * cada radio, del lugar ideal hacia afuera.
 */
export function spotsAround(zone: Zone, step = SEARCH_STEP): Spot[] {
  const steps = step > 0 ? Math.floor(zone.reach / step) : 0;
  const offsets: [number, number][] = [];
  for (let i = -steps; i <= steps; i += 1) for (let j = -steps; j <= steps; j += 1) offsets.push([i * step, j * step]);
  offsets.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]));
  return zone.sizes.flatMap(r => offsets.map(([dx, dy]) => ({ x: zone.x + dx, y: zone.y + dy, r })));
}

/**
 * El primer lugar de la lista donde algo cabe entero en `bounds` sin acercarse
 * a menos de `gap` px de lo ocupado (`taken`). `null` si no cabe en ninguno.
 */
export function firstFit<T>(spots: readonly T[], boxOf: (spot: T) => Box, bounds: Box, taken: readonly Box[], gap: number): { spot: T; box: Box } | null {
  for (const spot of spots) {
    const box = boxOf(spot);
    const inside = box.left >= bounds.left && box.top >= bounds.top && box.right <= bounds.right && box.bottom <= bounds.bottom;
    if (inside && !taken.some(other => overlaps(box, other, gap))) return { spot, box };
  }
  return null;
}

/** Medio ancho, medio alto y borde de abajo de una figura de projectStars (coordenadas de −0,5 a 0,5). */
export function figureExtent(points: readonly Point[]): { x: number; y: number; bottom: number } {
  return {
    x: Math.max(0, ...points.map(point => Math.abs(point.x))),
    y: Math.max(0, ...points.map(point => Math.abs(point.y))),
    bottom: Math.max(0, ...points.map(point => point.y)),
  };
}

/**
 * Punto de una elipse inclinada para un ángulo. `depth` va de −1 (el borde de
 * atrás, arriba) a 1 (el de adelante, abajo): así se ve una órbita circular
 * mirada desde un poco más arriba de su plano.
 */
export function ellipsePoint(ellipse: Ellipse, angle: number): { x: number; y: number; depth: number } {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const ct = Math.cos(ellipse.tilt);
  const st = Math.sin(ellipse.tilt);
  return {
    x: ellipse.cx + ellipse.a * cos * ct - ellipse.b * sin * st,
    y: ellipse.cy + ellipse.a * cos * st + ellipse.b * sin * ct,
    depth: sin,
  };
}

/** Tercera ley de Kepler: el período crece con el radio a la 3/2 (los planetas de adentro van más rápido). */
export function keplerPeriod(radius: number, outerPeriod: number): number {
  return outerPeriod * Math.max(0, radius) ** 1.5;
}

/** Ángulo de un planeta a los `time` segundos. `spin` −1 gira al revés. */
export function orbitAngle(phase: number, period: number, time: number, spin: 1 | -1 = 1): number {
  return period > 0 ? phase + spin * ((2 * Math.PI * time) / period) : phase;
}

/**
 * Cuánto se ve un planeta (0 a 1): por delante, siempre; por detrás de su
 * estrella se esconde dentro del resplandor (`glare`) y reaparece hacia `halo`.
 */
export function planetVisibility(depth: number, distance: number, glare: number, halo: number): number {
  return depth >= 0 ? 1 : smoothstep(glare, halo, distance);
}

/** Brillo de una estrella que titila (0 a 1): una onda suave con su propia fase y ritmo (Hz). */
export function twinkle(phase: number, rate: number, time: number): number {
  return 0.5 + 0.5 * Math.sin(phase + 2 * Math.PI * rate * time);
}

/** Tiempos (s) de cada constelación: se traza, brilla con su nombre, se apaga y descansa. */
export const CYCLE = { trace: 2.8, hold: 5.6, fade: 2.4, rest: 1.4 } as const;
export const CYCLE_LENGTH = CYCLE.trace + CYCLE.hold + CYCLE.fade + CYCLE.rest;

export interface ConstellationStage {
  /** Turno: qué constelación de su lugar se ve (crece en 1 por ciclo). */
  turn: number;
  /** Avance del ciclo (0 a 1): mueve la deriva. */
  progress: number;
  /** Cuánto del trazo se ve (0 a 1). */
  trace: number;
  /** Opacidad de la figura (0 a 1). */
  alpha: number;
  /** Opacidad del nombre (0 a 1). */
  label: number;
}

/** Etapa de una constelación a los `time` segundos de su ciclo. */
export function constellationStage(time: number): ConstellationStage {
  const turn = Math.floor(time / CYCLE_LENGTH);
  const u = time - turn * CYCLE_LENGTH;
  const held = CYCLE.trace + CYCLE.hold;
  return {
    turn,
    progress: u / CYCLE_LENGTH,
    trace: smoothstep(0, CYCLE.trace, u),
    alpha: smoothstep(0, 0.6, u) * (1 - smoothstep(held, held + CYCLE.fade, u)),
    label: smoothstep(CYCLE.trace - 0.6, CYCLE.trace + 0.6, u) * (1 - smoothstep(held, held + CYCLE.fade * 0.6, u)),
  };
}

/** Cuadro quieto (movimiento reducido o modo liviano): la constelación entera, con su nombre. */
export const STILL_STAGE: ConstellationStage = { turn: 0, progress: 0.5, trace: 1, alpha: 1, label: 1 };

export interface DriftStar {
  /** Posición inicial (0 a 1 de la caja, con margen). */
  x: number;
  y: number;
  size: number;
  /** Cercanía (0,25 a 1): las cercanas derivan más rápido y brillan más. */
  depth: number;
  phase: number;
  /** Ritmo del titilar (Hz). */
  rate: number;
  gold: boolean;
  /** Las pocas que llevan destello en cruz, como la estrella de la foto. */
  sparkle: boolean;
}

/** Estrellas que titilan: siempre las mismas con la misma semilla. */
export function makeDriftStars(count: number, seed = 20261210): DriftStar[] {
  const random = seeded(seed);
  return Array.from({ length: count }, () => ({
    x: random(),
    y: random(),
    size: 0.6 + random() ** 3 * 1.3,
    depth: 0.25 + random() * 0.75,
    phase: random() * Math.PI * 2,
    rate: 0.12 + random() * 0.45,
    gold: random() < 0.2,
    sparkle: random() < 0.06,
  }));
}

type Rgb = readonly [number, number, number];

const GOLD: Rgb = [219, 192, 118];
const WHITE: Rgb = [250, 246, 236];
const ICE: Rgb = [176, 204, 242];
const WARM: Rgb = [255, 226, 184];
/** El fondo de la página (--bg). */
const INK: Rgb = [11, 14, 20];

interface PlanetSpec {
  /** Radio de su órbita (fracción del radio del sistema). */
  radius: number;
  /** Radio del planeta (px a escala 1). */
  size: number;
  phase: number;
  color: Rgb;
  moon?: boolean;
}

interface SystemSpec {
  /** Dónde puede ir en cada set; `r` es el radio de la órbita exterior. Sin zonas, ese set no lo muestra. */
  places: Readonly<Record<FrameSet, readonly Zone[]>>;
  tilt: number;
  /** Achatamiento de las órbitas (semieje menor / mayor): cuánto se inclinan hacia quien mira. */
  squash: number;
  /** Período de la órbita exterior (s). */
  period: number;
  spin: 1 | -1;
  planets: readonly PlanetSpec[];
}

interface SlotSpec {
  /** Dónde puede ir en cada set; `r` es el tamaño de la figura. Sin zonas, ese set no lo muestra. */
  places: Readonly<Record<FrameSet, readonly Zone[]>>;
  /** Constelaciones que se turnan en este lugar. */
  names: readonly string[];
  /** Desfase del ciclo (s): los lugares no se encienden juntos. */
  offset: number;
  /** Deriva durante el ciclo (fracción del tamaño de la figura) y giro (radianes): el cielo gira despacio. */
  drift: readonly [number, number];
  rotate: number;
}

/**
 * Sistemas solares, en el cielo oscuro de la foto: uno grande abajo a la
 * derecha, bajo la Vía Láctea, y uno lejano y chico arriba, a la izquierda de
 * la estrella (en celulares, junto al titular).
 */
export const SYSTEMS: readonly SystemSpec[] = [
  {
    places: { desktop: [{ x: 1690, y: 735, reach: 160, sizes: [165, 130, 100] }], mobile: [] },
    tilt: (-16 * Math.PI) / 180,
    squash: 0.36,
    period: 64,
    spin: 1,
    planets: [
      { radius: 0.36, size: 2.2, phase: 0.4, color: ICE },
      { radius: 0.64, size: 3.2, phase: 2.6, color: GOLD },
      { radius: 1, size: 2.7, phase: 4.4, color: WARM, moon: true },
    ],
  },
  {
    places: {
      desktop: [{ x: 800, y: 150, reach: 120, sizes: [80, 64] }],
      mobile: [{ x: 1125, y: 505, reach: 80, sizes: [62, 50] }],
    },
    tilt: (14 * Math.PI) / 180,
    squash: 0.42,
    period: 46,
    spin: -1,
    planets: [
      { radius: 0.55, size: 1.7, phase: 1.2, color: WHITE },
      { radius: 1, size: 2.3, phase: 3.8, color: GOLD },
    ],
  },
];

/**
 * Lugares de las constelaciones: cada uno turna las suyas (nunca la misma en
 * dos lugares a la vez). La principal va en el cielo oscuro entre el titular y
 * la Vía Láctea (si ahí no cabe, arriba a la izquierda; en celulares, arriba,
 * sobre el titular); la segunda, arriba a la derecha.
 */
export const SLOTS: readonly SlotSpec[] = [
  {
    places: {
      desktop: [
        { x: 910, y: 575, reach: 240, sizes: [180, 150, 120] },
        { x: 780, y: 170, reach: 80, sizes: [130, 105] },
      ],
      mobile: [{ x: 830, y: 175, reach: 120, sizes: [150, 120, 95, 80] }],
    },
    names: ['Cruz del Sur', 'Orión', 'Escorpión'],
    offset: 0,
    drift: [0.12, -0.07],
    rotate: 0.07,
  },
  {
    places: { desktop: [{ x: 1540, y: 175, reach: 120, sizes: [160, 130] }], mobile: [] },
    names: ['Can Mayor', 'Leo'],
    offset: CYCLE_LENGTH / 2,
    drift: [-0.1, 0.065],
    rotate: -0.06,
  },
];

/** Período (s) y sentido del planeta de la foto: por delante de la estrella va de izquierda a derecha. */
const RING_PERIOD = 26;
const RING_SPIN = -1;
/** Al empezar va por detrás, a la izquierda; en el cuadro quieto queda por delante, abajo a la izquierda. */
const RING_PHASE = 4.31;
/** Estela del planeta de la foto: cuánto de la órbita (radianes) y en cuántos tramos. */
const TRAIL = 0.8;
const TRAIL_STEPS = 18;
/** Deriva de las estrellas que titilan (px/s a cercanía 1): el cielo gira despacio. */
const DRIFT = { x: -2.6, y: 0.8 } as const;
const MARGIN = 24;
/** Aire mínimo (px) entre lo que se dibuja y el texto, la órbita de la foto u otra figura. */
const GAP = 16;
/** Aire mínimo (px) con los bordes de la pantalla. */
const EDGE = 12;
/** Lo que el halo de una estrella o de un planeta se sale de su figura (px a escala 1). */
const GLOW_ROOM = 12;
/** Nombre de una constelación: a cuánto de su estrella más baja, alto de la letra y segunda línea (px). */
const LABEL = { gap: 18, size: 11, line: 18 } as const;
/** Tiempo del cuadro quieto: los planetas quedan repartidos en sus órbitas. */
const STILL_TIME = 7.5;
const FRAME_MS = 1000 / 30;
/** Tope de píxeles del canvas: en pantallas grandes, más resolución no se nota y cuesta. */
const MAX_PIXELS = 3_200_000;

const css = ([r, g, b]: Rgb, alpha = 1) => `rgb(${r} ${g} ${b} / ${alpha})`;

/** Un halo radial pre-dibujado: dibujar una imagen es mucho más barato que un degradado en cada cuadro. */
function makeGlow(color: Rgb): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = 64;
  sprite.height = 64;
  const g = sprite.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, css(color, 1));
    gradient.addColorStop(0.22, css(color, 0.42));
    gradient.addColorStop(1, css(color, 0));
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  return sprite;
}

interface Meteor {
  x: number;
  y: number;
  dx: number;
  dy: number;
  start: number;
  duration: number;
}

export interface HeroSkyOptions {
  /** Media query del set móvil (MOBILE_FRAME_QUERY). */
  mobile: MediaQueryList;
  /** `(prefers-reduced-motion: reduce)`: un solo cuadro quieto. */
  reduced: MediaQueryList;
  /** Modo liviano (device.ts): un solo cuadro quieto. */
  lite: boolean;
  /**
   * Lo que el cielo no debe tapar: con `data-sky-avoid="text"` se esquivan
   * sus líneas de texto; con cualquier otro valor, su caja entera.
   */
  avoid?: readonly Element[];
}

interface PlacedSlot {
  slot: SlotSpec;
  center: Point;
  size: number;
  /** Si hubo espacio para su nombre. */
  named: boolean;
}

interface PlacedSystem {
  system: SystemSpec;
  center: Point;
  radius: number;
}

/**
 * Arranca el cielo del hero en `canvas` (que llena la caja de la foto).
 * Marca el canvas con `data-sky` (`animated` o `static`), `data-ready` al
 * dibujar el primer cuadro (el CSS lo hace aparecer) y `data-running`
 * mientras se anima. Devuelve cómo detenerlo.
 */
export function startHeroSky(canvas: HTMLCanvasElement, { mobile, reduced, lite, avoid = [] }: HeroSkyOptions): () => void {
  const context = canvas.getContext('2d');
  if (!context) return () => {};
  const ctx: CanvasRenderingContext2D = context;
  const family = getComputedStyle(canvas).fontFamily || 'sans-serif';
  const glows = { gold: makeGlow(GOLD), white: makeGlow(WHITE), ice: makeGlow(ICE) };
  const figures = new Map(
    CONSTELLATIONS.map(item => {
      const points = projectStars(item.stars);
      return [item.name, { item, points, extent: figureExtent(points), radii: item.stars.map(star => starRadius(star.mag)) }] as const;
    }),
  );
  /** Ancho (px) del rótulo de cada constelación: el nombre o la nota, el más largo. */
  const labels = new Map(CONSTELLATIONS.map(item => [item.name, Math.max(labelWidth(item.name.toUpperCase(), 600, 3), item.note ? labelWidth(item.note, 400, 1) : 0)]));
  const origin = performance.now();

  let width = 0;
  let height = 0;
  /** Escala de los puntos (estrellas, planetas): crece poco con la pantalla para que nunca se pierdan. */
  let dot = 1;
  let set: FrameSet = mobile.matches ? 'mobile' : 'desktop';
  let cover = coverOf(set, 1, 1);
  let stars: DriftStar[] = [];
  let animate = !lite && !reduced.matches;
  let visible = false;
  let raf = 0;
  let last = 0;
  let meteors: Meteor[] = [];
  let nextMeteor = 4;
  let slots: PlacedSlot[] = [];
  let systems: PlacedSystem[] = [];
  /** El texto y la barra de arriba, en px del canvas (las estrellas fugaces tampoco los cruzan). */
  let blocked: Box[] = [];

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const area = Math.max(1, width * height);
    const ratio = Math.max(1, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / area)));
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    dot = Math.max(0.8, Math.min(1.25, Math.min(width, height) / 900));
    cover = coverOf(set, width, height);
    stars = makeDriftStars(Math.round(Math.max(36, Math.min(120, area / 15000))));
  }

  /** Cajas (px del canvas) de lo que no se tapa: la barra de arriba (--header-h) y lo marcado con data-sky-avoid. */
  function measureBlocked(): Box[] {
    const origin = canvas.getBoundingClientRect();
    const boxes: Box[] = [];
    const header = Number.parseFloat(getComputedStyle(canvas).getPropertyValue('--header-h'));
    if (header > 0) boxes.push({ left: 0, top: 0, right: width, bottom: header });
    const range = document.createRange();
    for (const element of avoid) {
      const rects: DOMRect[] = [];
      if (element.getAttribute('data-sky-avoid') === 'text') {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent?.trim()) continue;
          range.selectNodeContents(node);
          rects.push(...range.getClientRects());
        }
      } else {
        rects.push(element.getBoundingClientRect());
      }
      for (const rect of rects) {
        if (rect.width > 0 && rect.height > 0) boxes.push({ left: rect.left - origin.left, top: rect.top - origin.top, right: rect.right - origin.left, bottom: rect.bottom - origin.top });
      }
    }
    return boxes;
  }

  /** Ancho (px) del nombre y de la nota de una constelación, como se dibujan. */
  function labelWidth(text: string, weight: number, spacing: number): number {
    ctx.font = `${weight} ${LABEL.size}px ${family}`;
    ctx.letterSpacing = `${spacing}px`;
    const measured = ctx.measureText(text).width;
    ctx.letterSpacing = '0px';
    return measured;
  }

  /** Lo que ocupa una constelación en un lugar: todas las de su turno, con su deriva, su giro y (si va) su nombre. */
  function slotBox(slot: SlotSpec, spot: Spot, named: boolean): Box {
    const center = toScreen(cover, spot.x, spot.y);
    const size = spot.r * cover.scale;
    const lean = Math.sin(Math.abs(slot.rotate) / 2);
    const swayX = (Math.abs(slot.drift[0]) / 2) * size;
    const swayY = (Math.abs(slot.drift[1]) / 2) * size;
    let half = 0;
    let up = 0;
    let down = 0;
    for (const name of slot.names) {
      const figure = figures.get(name);
      if (!figure) continue;
      const { x, y, bottom } = figure.extent;
      const reach = { x: (x + y * lean) * size + swayX + GLOW_ROOM * dot, y: (y + x * lean) * size + swayY + GLOW_ROOM * dot };
      half = Math.max(half, reach.x);
      up = Math.max(up, reach.y);
      down = Math.max(down, reach.y);
      if (!named) continue;
      half = Math.max(half, (labels.get(name) ?? 0) / 2 + swayX);
      down = Math.max(down, (bottom + x * lean) * size + swayY + LABEL.gap + LABEL.size + (figure.item.note ? LABEL.line : 0));
    }
    return { left: center.x - half, top: center.y - up, right: center.x + half, bottom: center.y + down };
  }

  /** Lo que ocupa un sistema en un lugar: su órbita exterior y el halo de sus planetas. */
  function systemBox(system: SystemSpec, spot: Spot): Box {
    const center = toScreen(cover, spot.x, spot.y);
    const a = spot.r * cover.scale;
    return grow(ellipseBox({ cx: center.x, cy: center.y, a, b: a * system.squash, tilt: system.tilt }), GLOW_ROOM * dot);
  }

  /**
   * Dónde va cada constelación y cada sistema en esta pantalla (al cambiar de
   * tamaño, no en cada cuadro): primero las constelaciones, después los sistemas.
   */
  function layout() {
    blocked = measureBlocked();
    const planet = Math.max(2.2, 3.6 * cover.scale);
    const taken: Box[] = [...blocked, grow(ellipseBox(ringOnScreen(cover)), planet * 5)];
    const bounds: Box = { left: EDGE, top: 0, right: width - EDGE, bottom: height - EDGE };
    slots = [];
    for (const slot of SLOTS) {
      const spots = slot.places[set].flatMap(zone => spotsAround(zone));
      // Con su nombre si hay espacio; si no, solo la figura.
      const named = firstFit(spots, spot => slotBox(slot, spot, true), bounds, taken, GAP);
      const fit = named ?? firstFit(spots, spot => slotBox(slot, spot, false), bounds, taken, GAP);
      if (!fit) continue;
      taken.push(fit.box);
      slots.push({ slot, center: toScreen(cover, fit.spot.x, fit.spot.y), size: fit.spot.r * cover.scale, named: named !== null });
    }
    systems = [];
    for (const system of SYSTEMS) {
      const fit = firstFit(system.places[set].flatMap(zone => spotsAround(zone)), spot => systemBox(system, spot), bounds, taken, GAP);
      if (!fit) continue;
      taken.push(fit.box);
      systems.push({ system, center: toScreen(cover, fit.spot.x, fit.spot.y), radius: fit.spot.r * cover.scale });
    }
  }

  function glowAt(sprite: HTMLCanvasElement, x: number, y: number, radius: number, alpha: number) {
    if (alpha <= 0.004 || radius <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  }

  function disc(x: number, y: number, radius: number, color: Rgb, alpha: number) {
    if (alpha <= 0.004) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = css(color);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Destello en cruz (como el de la estrella de la foto): dos trazos finos que se apagan en las puntas. */
  function sparkle(x: number, y: number, length: number, alpha: number) {
    if (alpha <= 0.004) return;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1;
    ctx.strokeStyle = css(WARM);
    for (const [dx, dy, share] of [[1, 0, 1], [0, 1, 1], [0.7, 0.7, 0.45], [0.7, -0.7, 0.45]] as const) {
      ctx.globalAlpha = alpha * share;
      ctx.beginPath();
      ctx.moveTo(x - dx * length * share, y - dy * length * share);
      ctx.lineTo(x + dx * length * share, y + dy * length * share);
      ctx.stroke();
    }
  }

  function drawStars(time: number) {
    const spanX = width + MARGIN * 2;
    const spanY = height + MARGIN * 2;
    for (const star of stars) {
      const x = wrap(star.x * spanX + DRIFT.x * star.depth * time, spanX) - MARGIN;
      const y = wrap(star.y * spanY + DRIFT.y * star.depth * time, spanY) - MARGIN;
      if (x < -10 || x > width + 10 || y < -10 || y > height + 10) continue;
      const shine = twinkle(star.phase, star.rate, time);
      const alpha = (0.18 + 0.55 * shine) * (0.45 + 0.55 * star.depth);
      const size = star.size * dot * (0.85 + 0.3 * shine);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = css(star.gold ? GOLD : WHITE);
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
      if (star.sparkle) {
        glowAt(glows.white, x, y, 7 * dot, 0.35 * shine);
        sparkle(x, y, (4 + 5 * shine) * dot, 0.55 * shine);
      }
    }
  }

  function drawSlot({ slot, center, size, named }: PlacedSlot, time: number, still: boolean) {
    const stage = still ? STILL_STAGE : constellationStage(time + slot.offset);
    if (stage.alpha <= 0.004) return;
    const name = slot.names[((stage.turn % slot.names.length) + slot.names.length) % slot.names.length];
    const figure = figures.get(name);
    if (!figure) return;
    const sway = stage.progress - 0.5;
    const cx = center.x + slot.drift[0] * size * sway;
    const cy = center.y + slot.drift[1] * size * sway;
    const angle = slot.rotate * sway;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const at = figure.points.map(point => ({ x: cx + (point.x * cos - point.y * sin) * size, y: cy + (point.x * sin + point.y * cos) * size }));

    // Líneas: se dibujan una tras otra mientras se traza.
    const amounts = traceAmounts(figure.item.lines.length, stage.trace);
    ctx.globalAlpha = stage.alpha;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = css(GOLD, 0.7);
    ctx.beginPath();
    figure.item.lines.forEach(([a, b], index) => {
      const amount = amounts[index];
      if (amount <= 0) return;
      ctx.moveTo(at[a].x, at[a].y);
      ctx.lineTo(at[a].x + (at[b].x - at[a].x) * amount, at[a].y + (at[b].y - at[a].y) * amount);
    });
    ctx.stroke();

    // Estrellas: su tamaño sale de la magnitud real; las brillantes llevan halo.
    at.forEach((point, index) => {
      const radius = figure.radii[index] * 0.85 * dot;
      if (radius >= 1.8) glowAt(glows.white, point.x, point.y, radius * 6, 0.4 * stage.alpha);
      disc(point.x, point.y, radius, WHITE, 0.95 * stage.alpha);
    });

    if (named && stage.label > 0.004) {
      const below = Math.max(...at.map(point => point.y)) + LABEL.gap;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.letterSpacing = '3px';
      ctx.font = `600 ${LABEL.size}px ${family}`;
      // Un contorno oscuro bajo la letra: se lee también sobre la Vía Láctea.
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = css(INK, 0.5);
      const name = figure.item.name.toUpperCase();
      ctx.globalAlpha = 0.88 * stage.label * stage.alpha;
      ctx.strokeText(name, cx, below);
      ctx.fillStyle = css(GOLD);
      ctx.fillText(name, cx, below);
      if (figure.item.note) {
        ctx.letterSpacing = '1px';
        ctx.font = `400 ${LABEL.size}px ${family}`;
        ctx.globalAlpha = 0.6 * stage.label * stage.alpha;
        ctx.strokeText(figure.item.note, cx, below + LABEL.line);
        ctx.fillStyle = css(WHITE);
        ctx.fillText(figure.item.note, cx, below + LABEL.line);
      }
      ctx.letterSpacing = '0px';
    }
  }

  function drawPlanet(x: number, y: number, planet: PlanetSpec, depth: number, visibility: number, time: number) {
    if (visibility <= 0.004) return;
    const near = (depth + 1) / 2;
    const size = planet.size * dot * (0.82 + 0.18 * near);
    const alpha = visibility * (0.55 + 0.45 * near);
    glowAt(planet.color === ICE ? glows.ice : glows.gold, x, y, size * 4.5, 0.55 * alpha);
    disc(x, y, size, planet.color, alpha);
    if (planet.moon) {
      const angle = orbitAngle(0.8, 6.5, time, 1);
      const distance = size * 3.4;
      disc(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance * 0.5, 0.9 * dot, WHITE, 0.8 * alpha);
    }
  }

  function drawSystem({ system, center, radius }: PlacedSystem, time: number) {
    const cx = center.x;
    const cy = center.y;

    // Órbitas: la mitad de adelante más marcada que la de atrás.
    ctx.lineWidth = 1;
    for (const planet of system.planets) {
      const a = radius * planet.radius;
      ctx.strokeStyle = css(ICE);
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.ellipse(cx, cy, a, a * system.squash, system.tilt, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.36;
      ctx.beginPath();
      ctx.ellipse(cx, cy, a, a * system.squash, system.tilt, 0, Math.PI);
      ctx.stroke();
    }

    const placed = system.planets.map(planet => {
      const a = radius * planet.radius;
      const angle = orbitAngle(planet.phase, keplerPeriod(planet.radius, system.period), time, system.spin);
      const point = ellipsePoint({ cx, cy, a, b: a * system.squash, tilt: system.tilt }, angle);
      const visibility = planetVisibility(point.depth, Math.hypot(point.x - cx, point.y - cy), 5 * dot, 14 * dot);
      return { planet, point, visibility };
    });
    for (const { planet, point, visibility } of placed) if (point.depth < 0) drawPlanet(point.x, point.y, planet, point.depth, visibility, time);

    // La estrella: halo, núcleo y destello que respira.
    const pulse = 0.85 + 0.15 * Math.sin(time * 1.1 + cx * 0.01);
    glowAt(glows.gold, cx, cy, 22 * dot * pulse, 0.8);
    sparkle(cx, cy, 13 * dot * pulse, 0.75);
    disc(cx, cy, 2.4 * dot, WHITE, 1);

    for (const { planet, point, visibility } of placed) if (point.depth >= 0) drawPlanet(point.x, point.y, planet, point.depth, visibility, time);
  }

  /** El planeta de la foto, con una estela que sigue la órbita dibujada en la imagen. */
  function drawRing(time: number) {
    const ring = ringOnScreen(cover);
    const star = toScreen(cover, STAR.x, STAR.y);
    const glare = STAR.glare * cover.scale;
    const halo = STAR.halo * cover.scale;
    const seen = (point: { x: number; y: number; depth: number }) => planetVisibility(point.depth, Math.hypot(point.x - star.x, point.y - star.y), glare, halo);
    const angle = orbitAngle(RING_PHASE, RING_PERIOD, time, RING_SPIN);
    const size = Math.max(2.2, 3.6 * cover.scale);

    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.2, 1.8 * cover.scale);
    ctx.strokeStyle = css(WARM);
    let previous = ellipsePoint(ring, angle - RING_SPIN * TRAIL);
    for (let step = 1; step <= TRAIL_STEPS; step += 1) {
      const point = ellipsePoint(ring, angle - RING_SPIN * TRAIL * (1 - step / TRAIL_STEPS));
      const fade = step / TRAIL_STEPS;
      const alpha = 0.5 * fade * fade * Math.min(seen(previous), seen(point));
      if (alpha > 0.004) {
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.moveTo(previous.x, previous.y);
        ctx.lineTo(point.x, point.y);
        ctx.stroke();
      }
      previous = point;
    }

    const point = ellipsePoint(ring, angle);
    const visibility = seen(point);
    if (visibility <= 0.004) return;
    const near = (point.depth + 1) / 2;
    glowAt(glows.gold, point.x, point.y, size * 5, visibility * (0.5 + 0.3 * near));
    disc(point.x, point.y, size * (0.82 + 0.18 * near), WARM, visibility * (0.75 + 0.25 * near));
  }

  /** Una estrella fugaz donde no cruce el texto (si no encuentra lugar, espera a la próxima). */
  function spawnMeteor(time: number) {
    nextMeteor = time + 6 + Math.random() * 7;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const angle = Math.PI * (0.62 + Math.random() * 0.16);
      const length = (180 + Math.random() * 160) * dot;
      const x = width * (0.3 + Math.random() * 0.65);
      const y = height * (0.06 + Math.random() * 0.3);
      const dx = Math.cos(angle) * length;
      const dy = Math.sin(angle) * length;
      const path: Box = { left: Math.min(x, x + dx), top: Math.min(y, y + dy), right: Math.max(x, x + dx), bottom: Math.max(y, y + dy) };
      if (blocked.some(box => overlaps(path, box, 8))) continue;
      meteors.push({ x, y, dx, dy, start: time, duration: 0.85 + Math.random() * 0.4 });
      return;
    }
  }

  function drawMeteors(time: number) {
    meteors = meteors.filter(meteor => time - meteor.start < meteor.duration);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.4;
    for (const meteor of meteors) {
      const t = (time - meteor.start) / meteor.duration;
      const eased = 1 - (1 - t) * (1 - t);
      const headX = meteor.x + meteor.dx * eased;
      const headY = meteor.y + meteor.dy * eased;
      const tail = Math.max(0, eased - 0.28);
      const tailX = meteor.x + meteor.dx * tail;
      const tailY = meteor.y + meteor.dy * tail;
      const gradient = ctx.createLinearGradient(tailX, tailY, headX, headY);
      gradient.addColorStop(0, css(GOLD, 0));
      gradient.addColorStop(1, css(WARM, 1 - t));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(headX, headY);
      ctx.stroke();
      glowAt(glows.white, headX, headY, 6 * dot, 0.6 * (1 - t));
    }
  }

  function draw(time: number, still: boolean) {
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    drawStars(time);
    for (const slot of slots) drawSlot(slot, time, still);
    for (const system of systems) drawSystem(system, time);
    drawRing(time);
    if (!still) drawMeteors(time);
    ctx.globalAlpha = 1;
  }

  /** Dibuja ya (al empezar, al cambiar de tamaño o de set, o al pasar a quieto). */
  function paint() {
    if (width === 0 || height === 0) return;
    draw(animate ? (performance.now() - origin) / 1000 : STILL_TIME, !animate);
    canvas.setAttribute('data-ready', '');
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (now - last < FRAME_MS - 2) return;
    last = now;
    const time = (now - origin) / 1000;
    if (time >= nextMeteor) spawnMeteor(time);
    draw(time, false);
  }

  /** Anima solo si corresponde, está a la vista y la pestaña está abierta. */
  function sync() {
    const run = animate && visible && !document.hidden;
    canvas.toggleAttribute('data-running', run);
    if (run && !raf) {
      // Al volver, la próxima estrella fugaz espera un poco: no aparece una de golpe.
      nextMeteor = Math.max(nextMeteor, (performance.now() - origin) / 1000 + 2);
      raf = requestAnimationFrame(frame);
    } else if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  /** Cambió el tamaño del canvas o del texto: se vuelve a medir y a ubicar todo. */
  const onResize = () => {
    if (canvas.clientWidth !== width || canvas.clientHeight !== height) resize();
    layout();
    paint();
  };
  const onSet = () => {
    set = mobile.matches ? 'mobile' : 'desktop';
    cover = coverOf(set, width, height);
    layout();
    paint();
  };
  const onMotion = () => {
    animate = !lite && !reduced.matches;
    canvas.dataset.sky = animate ? 'animated' : 'static';
    meteors = [];
    paint();
    sync();
  };

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  const resizeObserver = new ResizeObserver(onResize);
  canvas.dataset.sky = animate ? 'animated' : 'static';
  resize();
  layout();
  paint();
  observer.observe(canvas);
  resizeObserver.observe(canvas);
  for (const element of avoid) resizeObserver.observe(element);
  mobile.addEventListener('change', onSet);
  reduced.addEventListener('change', onMotion);
  document.addEventListener('visibilitychange', sync);

  return () => {
    cancelAnimationFrame(raf);
    raf = 0;
    observer.disconnect();
    resizeObserver.disconnect();
    mobile.removeEventListener('change', onSet);
    reduced.removeEventListener('change', onMotion);
    document.removeEventListener('visibilitychange', sync);
    canvas.removeAttribute('data-running');
    canvas.removeAttribute('data-ready');
    delete canvas.dataset.sky;
  };
}

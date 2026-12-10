import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { frameUrl } from '../src/components/marketing/cinematic/sequence';
import {
  CYCLE, CYCLE_LENGTH, FRAMES, MEASURED_ON, RING, SLOTS, STAR, SYSTEMS, constellationStage, coverOf, ellipseBox, ellipsePoint, figureExtent, firstFit, grow, keplerPeriod,
  makeDriftStars, orbitAngle, overlaps, planetVisibility, ringOnScreen, spotsAround, toScreen, twinkle, type Box, type Ellipse, type Spot,
} from '../src/components/marketing/cinematic/heroSky';
import { ENTER_FROM, ENTER_SPAN, MAX_STAGGER, enterProgress, viewProgress } from '../src/components/marketing/cinematic/live';
import { linkStrength, makeStars, streakLength, traceAmounts, wrap } from '../src/components/marketing/cinematic/constellation';
import { CONSTELLATIONS, centerFocus, constellationY, projectStars, starRadius } from '../src/components/marketing/cinematic/constellations';
import manifest from '../public/marketing/cinematic/seq/manifest.json';
import { approach, isWheelNotch, wheelPixels } from '../src/components/marketing/cinematic/smoothWheel';

const publicDir = path.join(__dirname, '..', 'public');

describe('landing v2 · hero fijo con cielo animado', () => {
  it('se midió sobre los fotogramas actuales: si se regeneran, hay que medir de nuevo la estrella y su órbita', () => {
    expect(manifest.version).toBe(MEASURED_ON);
  });

  it('calza con el tamaño de los fotogramas y con el recorte móvil centrado', () => {
    expect(FRAMES.desktop).toEqual({ width: manifest.clips.v1.desktop.width, height: manifest.clips.v1.desktop.height, left: 0 });
    expect(FRAMES.mobile).toMatchObject({ width: manifest.clips.v1.mobile.width, height: manifest.clips.v1.mobile.height });
    expect(FRAMES.mobile.left).toBe((FRAMES.desktop.width - FRAMES.mobile.width) / 2);
  });

  it('ubica la foto como object-fit: cover centrado, también el recorte móvil', () => {
    const wide = coverOf('desktop', 2560, 1080);
    expect(wide.scale).toBeCloseTo(2560 / 1920);
    expect(wide.x).toBeCloseTo(0);
    expect(wide.y).toBeCloseTo(-180);
    const phone = coverOf('mobile', 390, 844);
    const middle = toScreen(phone, FRAMES.mobile.left + FRAMES.mobile.width / 2, FRAMES.mobile.height / 2);
    expect(middle.x).toBeCloseTo(195);
    expect(middle.y).toBeCloseTo(422);
    const star = toScreen(phone, STAR.x, STAR.y);
    expect(star.x).toBeGreaterThan(0);
    expect(star.x).toBeLessThan(390);
  });

  it('la órbita de la foto escala con ella y encierra a su estrella', () => {
    expect(ringOnScreen(coverOf('desktop', 1920, 1080))).toEqual(RING);
    expect(ringOnScreen(coverOf('desktop', 960, 540)).a).toBeCloseTo(RING.a / 2);
    expect(Math.hypot(STAR.x - RING.cx, STAR.y - RING.cy)).toBeLessThan(RING.b);
    expect(STAR.glare).toBeLessThan(STAR.halo);
  });

  it('una órbita se ve desde un poco más arriba: la mitad de adelante va abajo', () => {
    const flat: Ellipse = { cx: 0, cy: 0, a: 10, b: 4, tilt: 0 };
    expect(ellipsePoint(flat, 0)).toEqual({ x: 10, y: 0, depth: 0 });
    const front = ellipsePoint(flat, Math.PI / 2);
    expect(front.y).toBeCloseTo(4);
    expect(front.depth).toBeCloseTo(1);
    const back = ellipsePoint(flat, -Math.PI / 2);
    expect(back.y).toBeCloseTo(-4);
    expect(back.depth).toBeCloseTo(-1);
  });

  it('los planetas de adentro giran más rápido (Kepler) y el ángulo solo depende del tiempo', () => {
    expect(keplerPeriod(1, 60)).toBe(60);
    expect(keplerPeriod(0.25, 64)).toBe(8);
    expect(orbitAngle(1, 10, 2.5)).toBeCloseTo(1 + Math.PI / 2);
    expect(orbitAngle(1, 10, 2.5, -1)).toBeCloseTo(1 - Math.PI / 2);
    expect(orbitAngle(1, 0, 5)).toBe(1);
    for (const system of SYSTEMS) {
      const radii = system.planets.map(planet => planet.radius);
      expect(radii).toEqual([...radii].sort((a, b) => a - b));
      expect(radii[radii.length - 1]).toBe(1);
      expect(system.squash).toBeGreaterThan(0);
      expect(system.squash).toBeLessThan(1);
    }
  });

  it('un planeta se esconde tras su estrella solo por detrás y dentro de su brillo', () => {
    expect(planetVisibility(0.5, 0, 10, 20)).toBe(1);
    expect(planetVisibility(-0.5, 5, 10, 20)).toBe(0);
    expect(planetVisibility(-0.5, 30, 10, 20)).toBe(1);
    const halfway = planetVisibility(-0.5, 15, 10, 20);
    expect(halfway).toBeGreaterThan(0);
    expect(halfway).toBeLessThan(1);
  });

  it('las estrellas titilan entre 0 y 1 y son siempre las mismas con la misma semilla', () => {
    for (const time of [0, 0.4, 1.7, 9.2]) {
      expect(twinkle(1.3, 0.3, time)).toBeGreaterThanOrEqual(0);
      expect(twinkle(1.3, 0.3, time)).toBeLessThanOrEqual(1);
    }
    expect(makeDriftStars(30)).toEqual(makeDriftStars(30));
    expect(makeDriftStars(30, 1)).not.toEqual(makeDriftStars(30, 2));
    for (const star of makeDriftStars(200)) {
      expect(star.x).toBeGreaterThanOrEqual(0);
      expect(star.x).toBeLessThan(1);
      expect(star.depth).toBeGreaterThanOrEqual(0.25);
      expect(star.depth).toBeLessThanOrEqual(1);
    }
  });

  it('cada constelación se traza, muestra su nombre, se apaga y deja el lugar a la siguiente', () => {
    expect(constellationStage(0)).toMatchObject({ turn: 0, trace: 0, alpha: 0, label: 0 });
    expect(constellationStage(CYCLE.trace - 1).label).toBe(0);
    expect(constellationStage(CYCLE.trace + CYCLE.hold / 2)).toMatchObject({ turn: 0, trace: 1, alpha: 1, label: 1 });
    expect(constellationStage(CYCLE_LENGTH - CYCLE.rest / 2)).toMatchObject({ alpha: 0, label: 0 });
    expect(constellationStage(CYCLE_LENGTH + 0.1).turn).toBe(1);
  });

  it('cada lugar turna constelaciones que existen, sin repetir ninguna entre lugares', () => {
    const names = SLOTS.flatMap(slot => slot.names);
    for (const name of names) expect(CONSTELLATIONS.some(item => item.name === name)).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });

  it('todo tiene dónde ir en escritorio, y en el celular solo busca dentro de su recorte de la foto', () => {
    for (const item of [...SYSTEMS, ...SLOTS]) {
      expect(item.places.desktop.length).toBeGreaterThan(0);
      for (const zone of [...item.places.desktop, ...item.places.mobile]) {
        expect(zone.sizes.length).toBeGreaterThan(0);
        expect(zone.sizes).toEqual([...zone.sizes].sort((a, b) => b - a));
        expect(zone.y - zone.reach).toBeGreaterThanOrEqual(0);
        expect(zone.y + zone.reach).toBeLessThanOrEqual(FRAMES.desktop.height);
      }
      for (const zone of item.places.mobile) {
        expect(zone.x - zone.reach).toBeGreaterThanOrEqual(FRAMES.mobile.left);
        expect(zone.x + zone.reach).toBeLessThanOrEqual(FRAMES.mobile.left + FRAMES.mobile.width);
      }
    }
  });

  it('mide cajas: dos se tocan si quedan a menos de su aire, y la de una elipse la encierra entera', () => {
    const a: Box = { left: 0, top: 0, right: 10, bottom: 10 };
    const b: Box = { left: 12, top: 0, right: 20, bottom: 10 };
    expect(overlaps(a, b)).toBe(false);
    expect(overlaps(a, b, 4)).toBe(true);
    expect(grow(a, 2)).toEqual({ left: -2, top: -2, right: 12, bottom: 12 });
    expect(ellipseBox({ cx: 0, cy: 0, a: 10, b: 4, tilt: 0 })).toEqual({ left: -10, top: -4, right: 10, bottom: 4 });
    const upright = ellipseBox({ cx: 5, cy: 5, a: 10, b: 4, tilt: Math.PI / 2 });
    expect(upright.right - upright.left).toBeCloseTo(8);
    expect(upright.bottom - upright.top).toBeCloseTo(20);
    const tilted: Ellipse = { cx: 3, cy: -2, a: 12, b: 5, tilt: 0.6 };
    const box = ellipseBox(tilted);
    for (let step = 0; step < 64; step += 1) {
      const point = ellipsePoint(tilted, (step / 64) * Math.PI * 2);
      expect(point.x).toBeGreaterThanOrEqual(box.left - 1e-9);
      expect(point.x).toBeLessThanOrEqual(box.right + 1e-9);
      expect(point.y).toBeGreaterThanOrEqual(box.top - 1e-9);
      expect(point.y).toBeLessThanOrEqual(box.bottom + 1e-9);
    }
    expect(figureExtent([{ x: -0.5, y: 0.1 }, { x: 0.2, y: -0.4 }])).toEqual({ x: 0.5, y: 0.4, bottom: 0.1 });
  });

  it('busca lugar desde el preferido hacia afuera, con el radio más grande primero', () => {
    const spots = spotsAround({ x: 100, y: 50, reach: 40, sizes: [30, 20] }, 20);
    expect(spots).toHaveLength(2 * 25);
    expect(spots[0]).toEqual({ x: 100, y: 50, r: 30 });
    const distances = spots.slice(0, 25).map(spot => Math.hypot(spot.x - 100, spot.y - 50));
    expect(distances).toEqual([...distances].sort((p, q) => p - q));
    expect(spots.slice(0, 25).every(spot => spot.r === 30)).toBe(true);
    expect(spots.slice(25).every(spot => spot.r === 20)).toBe(true);
    expect(spotsAround({ x: 0, y: 0, reach: 10, sizes: [5] }, 20)).toEqual([{ x: 0, y: 0, r: 5 }]);
  });

  it('nunca ubica algo sobre el texto ni fuera de la pantalla: si no cabe, no va', () => {
    const screen: Box = { left: 0, top: 0, right: 100, bottom: 100 };
    const square = (spot: Spot): Box => ({ left: spot.x - spot.r, top: spot.y - spot.r, right: spot.x + spot.r, bottom: spot.y + spot.r });
    const text: Box = { left: 0, top: 0, right: 40, bottom: 100 };
    const spots: Spot[] = [{ x: 30, y: 50, r: 10 }, { x: 95, y: 50, r: 10 }, { x: 70, y: 50, r: 10 }];
    expect(firstFit(spots, square, screen, [text], 8)).toEqual({ spot: spots[2], box: { left: 60, top: 40, right: 80, bottom: 60 } });
    expect(firstFit(spots, square, screen, [text, { left: 50, top: 0, right: 100, bottom: 100 }], 8)).toBeNull();
  });
});

describe('landing v2 · fotogramas generados', () => {
  const sets = [['desktop', 'd'], ['mobile', 'm']] as const;

  it.each(['v1', 'v2'] as const)('el manifiesto de %s calza con los archivos y su presupuesto', clip => {
    for (const [name, prefix] of sets) {
      const entry = manifest.clips[clip][name];
      const folder = path.join(publicDir, 'marketing/cinematic/seq', clip);
      const files = readdirSync(folder).filter(file => file.startsWith(`${prefix}_`));
      expect(files).toHaveLength(entry.count);
      const bytes = files.reduce((total, file) => total + statSync(path.join(folder, file)).size, 0);
      expect(bytes).toBe(entry.bytes);
      expect(bytes).toBeLessThanOrEqual(entry.maxBytes);
    }
  });

  it('usa la resolución de la fuente con su presupuesto: 15 MB escritorio y 5 MB móvil por video', () => {
    for (const clip of [manifest.clips.v1, manifest.clips.v2]) {
      expect(clip.desktop).toMatchObject({ width: 1920, height: 1080, maxBytes: 15_000_000 });
      expect(clip.mobile).toMatchObject({ width: 608, height: 1080, maxBytes: 5_000_000 });
    }
  });

  it('recorre v2 completo, desde el video elegido', () => {
    expect(manifest.clips.v2.source).toBe('v2 (2).mp4');
    expect(manifest.clips.v2.usedSeconds).toBe(manifest.clips.v2.sourceSeconds);
  });

  it('marca los tramos claros al final de v2 y ninguno en v1', () => {
    for (const set of ['desktop', 'mobile'] as const) {
      expect(manifest.clips.v1[set].light).toEqual([]);
      const last = manifest.clips.v2[set].count - 1;
      expect(manifest.clips.v2[set].light.some(([first, end]) => first <= last && last <= end)).toBe(true);
    }
  });

  it('arma las rutas de los fotogramas, versionadas por contenido', () => {
    expect(manifest.version).toMatch(/^[0-9a-f]{10}$/);
    expect(frameUrl(0, 'd', 0)).toBe(`/marketing/cinematic/seq/v1/d_001.webp?v=${manifest.version}`);
    expect(frameUrl(1, 'm', 76)).toBe(`/marketing/cinematic/seq/v2/m_077.webp?v=${manifest.version}`);
  });

  it('tiene el primer fotograma de v1, la foto fija del hero (LCP), en ambos sets', () => {
    const file = (url: string) => path.join(publicDir, url.split('?')[0]);
    expect(existsSync(file(frameUrl(0, 'd', 0)))).toBe(true);
    expect(existsSync(file(frameUrl(0, 'm', 0)))).toBe(true);
  });

  it('guarda el fundido de la unión v1→v2 según cuánto se parecen sus cuadros', () => {
    const { ssim, crossfadeMs } = manifest.boundary;
    expect(crossfadeMs).toBe(ssim !== null && ssim >= 0.9 ? 0 : 300);
  });
});

describe('landing v2 · movimiento con el scroll fuera del hero', () => {
  const viewport = 900;

  it('un bloque bajo la ventana no ha entrado y uno que ya subió está completo', () => {
    expect(enterProgress(viewport, viewport)).toBe(0);
    expect(enterProgress(viewport * (ENTER_FROM - ENTER_SPAN), viewport)).toBe(1);
    expect(enterProgress(-400, viewport)).toBe(1);
    const middle = enterProgress(viewport * (ENTER_FROM - ENTER_SPAN / 2), viewport);
    expect(middle).toBeGreaterThan(0);
    expect(middle).toBeLessThan(1);
  });

  it('los hermanos de una fila entran en cascada, con un tope', () => {
    const top = viewport * 0.8;
    expect(enterProgress(top, viewport, 1)).toBeLessThan(enterProgress(top, viewport, 0));
    expect(enterProgress(top, viewport, 20)).toBe(enterProgress(top, viewport, MAX_STAGGER));
  });

  it('mide el paso por la ventana de 0 a 1', () => {
    expect(viewProgress(viewport, 300, viewport)).toBe(0);
    expect(viewProgress(viewport / 2 - 150, 300, viewport)).toBe(0.5);
    expect(viewProgress(-300, 300, viewport)).toBe(1);
  });
});

describe('landing v2 · cielo interactivo', () => {
  it('genera siempre el mismo cielo con la misma semilla', () => {
    expect(makeStars(20, 800, 600)).toEqual(makeStars(20, 800, 600));
    expect(makeStars(20, 800, 600, 1)).not.toEqual(makeStars(20, 800, 600, 2));
    for (const star of makeStars(200, 800, 600)) {
      expect(star.x).toBeGreaterThanOrEqual(0);
      expect(star.x).toBeLessThan(800);
      expect(star.depth).toBeGreaterThan(0);
    }
  });

  it('las estrellas que salen por arriba vuelven por abajo', () => {
    expect(wrap(-10, 100)).toBe(90);
    expect(wrap(250, 100)).toBe(50);
  });

  it('une con más fuerza lo que está más cerca y nada fuera del radio', () => {
    expect(linkStrength(0, 100)).toBe(1);
    expect(linkStrength(50, 100)).toBeGreaterThan(linkStrength(80, 100));
    expect(linkStrength(100, 100)).toBe(0);
  });

  it('estira las estrellas con la velocidad del scroll, con tope', () => {
    expect(streakLength(0, 0.3)).toBe(0);
    expect(streakLength(20, 0.3)).toBeGreaterThan(streakLength(20, 0.1));
    expect(streakLength(10_000, 0.3)).toBe(90);
    expect(streakLength(-10_000, 0.3)).toBe(-90);
  });
});

describe('landing v2 · rueda del mouse suave', () => {
  it('distingue el clic de la rueda de un trackpad', () => {
    expect(isWheelNotch(0, 100)).toBe(true);
    expect(isWheelNotch(0, -120)).toBe(true);
    expect(isWheelNotch(1, 3)).toBe(true);
    expect(isWheelNotch(0, 4.5)).toBe(false);
  });

  it('convierte líneas y páginas a px', () => {
    expect(wheelPixels(0, 100, 900)).toBe(100);
    expect(wheelPixels(1, 3, 900)).toBe(120);
    expect(wheelPixels(2, -1, 900)).toBe(-900);
  });

  it('el acercamiento es independiente de los cuadros por segundo', () => {
    let at60 = 0;
    let at120 = 0;
    for (let i = 0; i < 12; i += 1) at60 = approach(at60, 100, 1 / 60, 0.11);
    for (let i = 0; i < 24; i += 1) at120 = approach(at120, 100, 1 / 120, 0.11);
    expect(at60).toBeCloseTo(at120, 6);
    expect(approach(40, 100, 0, 0.11)).toBe(40);
  });
});

describe('landing v2 · constelaciones reales', () => {
  it('cada línea une dos estrellas que existen', () => {
    for (const item of CONSTELLATIONS) {
      for (const [a, b] of item.lines) {
        expect(item.stars[a]).toBeDefined();
        expect(item.stars[b]).toBeDefined();
        expect(a).not.toBe(b);
      }
    }
  });

  it('se reparten a lo largo de toda la página, alternando de lado', () => {
    const ats = CONSTELLATIONS.map(item => item.at);
    expect(ats).toEqual([...ats].sort((a, b) => a - b));
    expect(ats[0]).toBeLessThan(0.1);
    expect(ats[ats.length - 1]).toBeGreaterThan(0.9);
    CONSTELLATIONS.forEach((item, index) => {
      if (index > 0) expect(item.side).not.toBe(CONSTELLATIONS[index - 1].side);
    });
    expect(new Set(CONSTELLATIONS.map(item => item.name)).size).toBe(CONSTELLATIONS.length);
  });

  it('proyecta con el este a la izquierda y el norte arriba, en un cuadro de lado 1', () => {
    const cross = CONSTELLATIONS.find(item => item.name === 'Cruz del Sur');
    if (!cross) throw new Error('falta la Cruz del Sur');
    const [acrux, mimosa, gacrux] = projectStars(cross.stars);
    // Gacrux (más al norte) queda arriba de Acrux; Mimosa (mayor ascensión recta, al este) a la izquierda.
    expect(gacrux.y).toBeLessThan(acrux.y);
    expect(mimosa.x).toBeLessThan(acrux.x);
    for (const item of CONSTELLATIONS) {
      const points = projectStars(item.stars);
      const spanX = Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x));
      const spanY = Math.max(...points.map(p => p.y)) - Math.min(...points.map(p => p.y));
      expect(Math.max(spanX, spanY)).toBeCloseTo(1, 6);
      for (const point of points) {
        expect(Math.abs(point.x)).toBeLessThanOrEqual(0.5 + 1e-9);
        expect(Math.abs(point.y)).toBeLessThanOrEqual(0.5 + 1e-9);
      }
    }
  });

  it('las estrellas más brillantes se dibujan más grandes', () => {
    expect(starRadius(-1.46)).toBeGreaterThan(starRadius(1));
    expect(starRadius(1)).toBeGreaterThan(starRadius(3.5));
    expect(starRadius(9)).toBe(0.7);
  });

  it('cada una pasa por el centro de la pantalla en su punto de la página', () => {
    expect(constellationY(0.5, 5000, 1000, 9000, 800, 0.45)).toBe(400);
    expect(constellationY(0.5, 4000, 1000, 9000, 800, 0.45)).toBeGreaterThan(400);
    expect(centerFocus(400, 800)).toBe(1);
    expect(centerFocus(20, 800)).toBe(0);
    expect(centerFocus(200, 800)).toBeGreaterThan(0);
    expect(centerFocus(200, 800)).toBeLessThan(1);
  });

  it('el trazo dibuja las líneas una tras otra', () => {
    expect(traceAmounts(4, 0)).toEqual([0, 0, 0, 0]);
    expect(traceAmounts(4, 0.5)).toEqual([1, 1, 0, 0]);
    expect(traceAmounts(4, 0.625)).toEqual([1, 1, 0.5, 0]);
    expect(traceAmounts(4, 1)).toEqual([1, 1, 1, 1]);
  });
});

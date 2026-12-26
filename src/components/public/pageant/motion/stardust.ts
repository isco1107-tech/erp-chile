/**
 * Polvo de estrellas: un lienzo fijo sobre el sitio con tres cosas y nada más.
 *   - brillos que suben lento y se corren con el scroll (dan profundidad);
 *   - chispas: la estela del mouse y los estallidos al tocar un botón principal;
 *   - flashes de cámara en la portada, la gala y el pie, como en una alfombra roja.
 *
 * Rendimiento: los dibujos se preparan una vez y se estampan; cada cuadro borra
 * solo lo que pintó el anterior. Se detiene con la pestaña oculta. Los flashes
 * son chicos y de a uno (nunca más de dos por segundo), muy por debajo del
 * límite de destellos de WCAG 2.3.1.
 */

const FLASH_ZONES = '.pgs-hero, #gala, #resultados, .pgs-footer';
const BURST = '.pgs-btn.is-gold, .pgs-card, .pgs-audience button';
/** Donde un flash taparía algo que se está leyendo o por tocar. */
const READING = 'h1, h2, h3, p, a, button, li, dl, form, .pgs-top, .pgs-dialog, .pgs-menu, .pgs-count, .pgs-fest-star';
const MAX_SPARKS = 150;

interface Mote { x: number; y: number; depth: number; size: number; phase: number; speed: number; tint: number }
interface Spark { x: number; y: number; vx: number; vy: number; size: number; age: number; life: number; tint: number; spin: number }
interface Flash { x: number; y: number; size: number; age: number }

/** Destello de cuatro puntas con un núcleo de luz, listo para estampar. */
function sprite(color: string, side: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const c = side / 2;
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, color);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.globalAlpha = 0.34;
  ctx.fillRect(0, 0, side, side);
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  const ray = (length: number, width: number) => {
    ctx.beginPath();
    ctx.moveTo(c - length, c);
    ctx.quadraticCurveTo(c, c - width, c, c - length);
    ctx.quadraticCurveTo(c, c - width, c + length, c);
    ctx.quadraticCurveTo(c, c + width, c, c + length);
    ctx.quadraticCurveTo(c, c + width, c - length, c);
    ctx.fill();
  };
  ray(c * 0.96, c * 0.07);
  ctx.fillStyle = '#fff';
  ray(c * 0.5, c * 0.05);
  return canvas;
}

export function startStardust(canvas: HTMLCanvasElement, root: HTMLElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx || !('IntersectionObserver' in window)) return () => undefined;
  const styles = getComputedStyle(root);
  const token = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  const accent = token('--a', '#ffffff');
  const tints = [accent, token('--spark', accent), '#ffffff'].map((color) => sprite(color, 64));
  const flashSprite = sprite('#ffffff', 256);

  let width = 0;
  let height = 0;
  let scale = 1;
  let motes: Mote[] = [];
  let sparks: Spark[] = [];
  let flash: Flash | null = null;
  let nextFlash = 1600;
  let dirty: [number, number, number][] = [];
  const zones = new Set<Element>();

  const resize = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    scale = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    dirty = [];
    const count = width < 700 ? 12 : 26;
    motes = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      depth: 0.08 + Math.random() * 0.4,
      size: 5 + Math.random() * 11,
      phase: Math.random() * Math.PI * 2,
      speed: 5 + Math.random() * 11,
      tint: Math.floor(Math.random() * 3),
    }));
  };
  resize();

  const burst = (x: number, y: number, count: number, force: number) => {
    for (let i = 0; i < count && sparks.length < MAX_SPARKS; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const speed = force * (0.35 + Math.random() * 0.65);
      sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: 8 + Math.random() * 16, age: 0, life: 0.6 + Math.random() * 0.7, tint: i % 3, spin: Math.random() * 3 });
    }
  };

  const stamp = (image: HTMLCanvasElement, x: number, y: number, size: number, alpha: number, turn = 0) => {
    if (alpha <= 0.01 || size < 0.5) return;
    ctx.globalAlpha = Math.min(1, alpha);
    const half = size / 2;
    if (turn) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.drawImage(image, -half, -half, size, size);
      ctx.restore();
    } else ctx.drawImage(image, x - half, y - half, size, size);
    dirty.push([x, y, size * 1.5 + 2]);
  };

  /** ¿Cae sobre un texto o un botón? Se mira el centro y las cuatro puntas. */
  const covers = (x: number, y: number, reach: number) =>
    [[0, 0], [reach, 0], [-reach, 0], [0, reach], [0, -reach]].some(([dx, dy]) => document.elementFromPoint(x + dx!, y + dy!)?.closest(READING));

  /** Un punto al azar de una zona con flashes que esté a la vista y no tape un texto, o nada. */
  const flashSpot = (): Flash | null => {
    const zone = [...zones][Math.floor(Math.random() * zones.size)];
    if (!zone) return null;
    const box = zone.getBoundingClientRect();
    const [top, bottom] = [Math.max(0, box.top), Math.min(height, box.bottom)];
    if (bottom - top < 120) return null;
    const size = 60 + Math.random() * 90;
    for (let tries = 0; tries < 4; tries++) {
      const [x, y] = [Math.random() * width, top + Math.random() * (bottom - top)];
      if (!covers(x, y, size / 2)) return { x, y, size, age: 0 };
    }
    return null;
  };

  let frame = 0;
  let last = 0;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    // Los brillos flotan lento: con la mitad de los cuadros se ven igual. Las chispas y los flashes sí van a cuadro completo.
    if (!sparks.length && !flash && now - last < 30) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    for (const [x, y, size] of dirty) ctx.clearRect(x - size / 2, y - size / 2, size, size);
    dirty = [];

    for (const mote of motes) {
      mote.y -= mote.speed * dt;
      mote.phase += dt * (0.9 + mote.depth * 2);
      if (mote.y < -20) mote.y += height + 40;
      if (mote.y > height + 20) mote.y -= height + 40;
      const twinkle = Math.max(0, Math.sin(mote.phase));
      stamp(tints[mote.tint]!, mote.x + Math.sin(mote.phase * 0.5) * 14, mote.y, mote.size * (0.6 + twinkle * 0.6), twinkle * twinkle * 0.75);
    }
    sparks = sparks.filter((spark) => (spark.age += dt) < spark.life);
    for (const spark of sparks) {
      const drag = Math.exp(-3.2 * dt);
      spark.vx *= drag;
      spark.vy = spark.vy * drag + 60 * dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      const left = 1 - spark.age / spark.life;
      stamp(tints[spark.tint]!, spark.x, spark.y, spark.size * (0.3 + left * 0.7), left, spark.spin * spark.age);
    }
    if (flash) {
      flash.age += dt;
      const t = flash.age / 0.42;
      if (t >= 1) flash = null;
      else stamp(flashSprite, flash.x, flash.y, flash.size * (0.5 + t * 0.7), t < 0.18 ? t / 0.18 : 1 - (t - 0.18) / 0.82);
    } else if ((nextFlash -= dt * 1000) <= 0) {
      flash = flashSpot();
      nextFlash = 550 + Math.random() * 1500;
    }
  };

  let scrolled = window.scrollY;
  const onScroll = () => {
    const delta = window.scrollY - scrolled;
    scrolled = window.scrollY;
    // Un salto a otra sección no debe barrer los brillos.
    if (Math.abs(delta) < height) for (const mote of motes) mote.y -= delta * mote.depth;
  };
  let trail = { x: 0, y: 0 };
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || Math.hypot(event.clientX - trail.x, event.clientY - trail.y) < 22) return;
    trail = { x: event.clientX, y: event.clientY };
    if (sparks.length < 60) sparks.push({ ...trail, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, size: 6 + Math.random() * 9, age: 0, life: 0.5 + Math.random() * 0.4, tint: sparks.length % 3, spin: 1 });
  };
  const onDown = (event: PointerEvent) => {
    if ((event.target as Element | null)?.closest(BURST)) burst(event.clientX, event.clientY, 26, 420);
  };
  const run = () => {
    cancelAnimationFrame(frame);
    if (document.visibilityState === 'visible') {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };
  const watcher = new IntersectionObserver((entries) => {
    for (const entry of entries) zones[entry.isIntersecting ? 'add' : 'delete'](entry.target);
  });
  root.querySelectorAll(FLASH_ZONES).forEach((zone) => watcher.observe(zone));
  // La estrella de la portada termina de dibujarse y estalla en luz.
  const opening = window.setTimeout(() => {
    const star = root.querySelector('.pgs-fest-star, .pgs-tiara')?.getBoundingClientRect();
    if (star && star.bottom > 0 && star.top < height) burst(star.left + star.width / 2, star.top + star.height / 2, 46, Math.min(900, star.width * 2.4));
  }, 1750);

  window.addEventListener('resize', resize);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('pointermove', onMove, { passive: true });
  root.addEventListener('pointerdown', onDown, { passive: true });
  document.addEventListener('visibilitychange', run);
  run();

  return () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(opening);
    watcher.disconnect();
    window.removeEventListener('resize', resize);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerdown', onDown);
    document.removeEventListener('visibilitychange', run);
  };
}

import { crownMesh, CROWN_STRIDE, GLINT_STRIDE } from './crown-mesh';
import {
  BACKDROP_FRAGMENT,
  BACKDROP_VERTEX,
  CROWN_FRAGMENT,
  CROWN_VERTEX,
  DUST_FRAGMENT,
  DUST_VERTEX,
  GLINT_FRAGMENT,
  GLINT_VERTEX,
} from './gala-shaders';

/**
 * Escena de la portada «Gala» en WebGL puro (sin librerías): enciende el
 * escenario, teje la corona de alambre y la deja girando lento bajo los focos.
 * Se descarga aparte y solo en el navegador (`HeroGala.tsx`); si la tarjeta de
 * video no alcanza avisa por `onFail` y queda el dibujo de respaldo.
 */

export interface GalaOptions {
  canvas: HTMLCanvasElement;
  /** Hueco del diseño donde va la corona: la escena se acomoda a él. */
  slot: HTMLElement;
  /** Colores `#rrggbb` del escenario: piso oscuro, neón y terciopelo del telón (`stageColors`). */
  colors: GalaColors;
  /** Parte con la corona ya tejida (el respaldo alcanzó a verse). */
  built: boolean;
  onReady: () => void;
  onFail: () => void;
}

export interface GalaColors {
  background: string;
  accent: string;
  velvet: string;
}

export interface GalaHandle {
  stop(): void;
  /** Congela la escena en el cuadro actual (botón de pausa) o la retoma. */
  pause(paused: boolean): void;
}

export interface GalaState {
  /** Segundos desde que partió la escena. */
  time: number;
  /** Cuánto se ha bajado por la portada (0 a 1). */
  scroll: number;
  pointer: readonly [number, number];
}

interface Program {
  use(): void;
  set(name: string, ...values: number[]): void;
  matrix(name: string, value: Float32Array): void;
  attributes: Record<string, number>;
}

/** Segundos que demoran las luces y el tejido de la corona. */
const LIGHTS = 2.5;
const WEAVE_AT = 0.5;
const WEAVE = 3.1;
/** Resolución: del total hacia abajo mientras el equipo no dé abasto. */
const QUALITY = [1, 0.74, 0.54] as const;
const CAMERA = 11;
/** Milisegundos sin gestos tras los que la escena baja a la mitad de los cuadros (cuida la batería). */
const CALM = 9000;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const ease = (value: number) => value * value * (3 - 2 * value);

export function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function program(gl: WebGLRenderingContext, vertex: string, fragment: string): Program | null {
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const handle = gl.createProgram();
  const vs = compile(gl.VERTEX_SHADER, vertex);
  const fs = compile(gl.FRAGMENT_SHADER, fragment);
  if (!handle || !vs || !fs) return null;
  gl.attachShader(handle, vs);
  gl.attachShader(handle, fs);
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) return null;
  const uniforms = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(handle, name));
    return uniforms.get(name) ?? null;
  };
  const attributes: Record<string, number> = {};
  const total = gl.getProgramParameter(handle, gl.ACTIVE_ATTRIBUTES) as number;
  for (let i = 0; i < total; i++) {
    const info = gl.getActiveAttrib(handle, i);
    if (info) attributes[info.name] = gl.getAttribLocation(handle, info.name);
  }
  return {
    attributes,
    use: () => gl.useProgram(handle),
    set: (name, ...v) => {
      const place = at(name);
      if (v.length === 1) gl.uniform1f(place, v[0]!);
      else if (v.length === 2) gl.uniform2f(place, v[0]!, v[1]!);
      else if (v.length === 3) gl.uniform3f(place, v[0]!, v[1]!, v[2]!);
      else gl.uniform4f(place, v[0]!, v[1]!, v[2]!, v[3]!);
    },
    matrix: (name, value) => gl.uniformMatrix3fv(at(name), false, value),
  };
}

export interface GalaRenderer {
  /** Medidas en píxeles CSS; `box` es el hueco de la corona dentro del lienzo. */
  resize(width: number, height: number, density: number, box: { x: number; y: number; width: number; height: number }): void;
  draw(state: GalaState): void;
}

/** Prepara la tarjeta de video. `null` si algo no se pudo crear. */
export function galaRenderer(canvas: HTMLCanvasElement, colors: GalaColors, light: boolean): GalaRenderer | null {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: true, depth: true, stencil: false, failIfMajorPerformanceCaveat: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const backdrop = program(gl, BACKDROP_VERTEX, BACKDROP_FRAGMENT);
  const crown = program(gl, CROWN_VERTEX, CROWN_FRAGMENT);
  const glint = program(gl, GLINT_VERTEX, GLINT_FRAGMENT);
  const dust = program(gl, DUST_VERTEX, DUST_FRAGMENT);
  if (!backdrop || !crown || !glint || !dust) return null;

  const buffer = (target: number, data: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) => {
    const handle = gl.createBuffer();
    gl.bindBuffer(target, handle);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return handle;
  };
  const mesh = crownMesh(light ? 6 : 9, light ? 6 : 8);
  const triangle = buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]));
  const vertices = buffer(gl.ARRAY_BUFFER, mesh.vertices);
  const indices = buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
  const glints = buffer(gl.ARRAY_BUFFER, mesh.glints);
  const grains = light ? 190 : 420;
  // Repartidos con razones irracionales: parejo, sin azar y siempre igual.
  const seeds = new Float32Array(grains * 4);
  for (let i = 0; i < grains; i++) seeds.set([(i * 0.754877) % 1, (i * 0.56984) % 1, (i * 0.332471 + 0.21) % 1, (i * 0.819173 + 0.5) % 1], i * 4);
  const dustSeeds = buffer(gl.ARRAY_BUFFER, seeds);

  const attach = (target: Program, handle: WebGLBuffer | null, stride: number, fields: Array<[string, number, number]>) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, handle);
    for (const [name, size, offset] of fields) {
      const place = target.attributes[name];
      if (place === undefined) continue;
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, size, gl.FLOAT, false, stride * 4, offset * 4);
    }
  };

  const bg = hexToRgb(colors.background);
  const mark = hexToRgb(colors.accent);
  const velvet = hexToRgb(colors.velvet);
  let width = 1;
  let height = 1;
  let dpr = 1;
  let focus: [number, number, number, number] = [0, 0, 1, 1];
  let stage: [number, number, number, number] = [0, 1, 1, 1];
  let unit = 1;
  let curtain = 0;

  const rotation = new Float32Array(9);
  const turnTo = (yaw: number, tilt: number) => {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cx = Math.cos(tilt);
    const sx = Math.sin(tilt);
    rotation.set([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
  };

  return {
    resize(cssWidth, cssHeight, density, box) {
      dpr = density;
      width = Math.max(1, Math.round(cssWidth * density));
      height = Math.max(1, Math.round(cssHeight * density));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      gl.viewport(0, 0, width, height);
      const w = box.width * density;
      const h = box.height * density;
      focus = [(box.x + box.width / 2) * density, height - (box.y + box.height / 2) * density, w, h];
      unit = Math.min(w / 6.6, h / 3.95);
      // Abierto, el telón ocupa los costados que la corona deja libres.
      curtain = Math.min(width * 0.13, Math.max(width * 0.035, (width - w) * 0.17));
      // El punto de fuga queda a la altura de la corona; el piso, bajo el texto.
      const horizon = focus[1] - h * 0.16;
      stage = [horizon, Math.max(width * 0.46, h * 1.05), Math.max(height - horizon, h) * 1.02, Math.max(horizon * 0.62, h * 0.7)];
    },
    draw({ time, scroll, pointer }) {
      const intro = clamp01(time / LIGHTS);
      const build = clamp01((time - WEAVE_AT) / WEAVE) * 1.14;
      const settle = ease(clamp01((time - WEAVE_AT) / (WEAVE + 0.9)));
      const yaw = (1 - settle) * -1.5 + Math.sin(time * 0.32) * 0.3 * settle + pointer[0] * 0.42 + scroll * 1.5;
      const tilt = 0.2 + pointer[1] * -0.14 + Math.sin(time * 0.41) * 0.025 + scroll * 0.35;
      turnTo(yaw, tilt);

      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      backdrop.use();
      attach(backdrop, triangle, 2, [['aPos', 2, 0]]);
      backdrop.set('uRes', width, height);
      backdrop.set('uDpr', dpr);
      backdrop.set('uTime', time);
      backdrop.set('uIntro', intro);
      backdrop.set('uScroll', scroll);
      backdrop.set('uPointer', ...pointer);
      backdrop.set('uBg', ...bg);
      backdrop.set('uAccent', ...mark);
      backdrop.set('uVelvet', ...velvet);
      backdrop.set('uFocus', ...focus);
      backdrop.set('uStage', ...stage);
      backdrop.set('uCurtain', curtain);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (build > 0) {
        // Un poco más arriba del centro: el aro queda entero dentro de su hueco, sobre el texto.
        const float = h(0.095) + Math.sin(time * 0.8) * h(0.012) + scroll * h(0.35);
        const scale = unit * (1 + scroll * 0.35);
        const place = [(focus[0] / width) * 2 - 1, ((focus[1] + float) / height) * 2 - 1, (scale * 2) / width, (scale * 2) / height] as const;
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        crown.use();
        attach(crown, vertices, CROWN_STRIDE, [['aPos', 3, 0], ['aCenter', 3, 3], ['aNormal', 3, 6], ['aMeta', 2, 9]]);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
        crown.matrix('uRot', rotation);
        crown.set('uPlace', ...place);
        crown.set('uLens', CAMERA, CAMERA, 9);
        crown.set('uBuild', build);
        crown.set('uPointer', ...pointer);
        crown.set('uTime', time);
        crown.set('uPower', 0.35 + 0.65 * ease(clamp01((time - 0.4) / 1.4)));
        // El reflejo del piso se suma a la luz: primero su profundidad, para no sumar lo que queda tapado.
        crown.set('uMirror', 1);
        gl.colorMask(false, false, false, false);
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
        gl.colorMask(true, true, true, true);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.depthFunc(gl.LEQUAL);
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
        gl.disable(gl.BLEND);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        crown.set('uMirror', 0);
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);

        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        glint.use();
        attach(glint, glints, GLINT_STRIDE, [['aCenter', 3, 0], ['aNormal', 3, 3], ['aMeta', 2, 6]]);
        glint.matrix('uRot', rotation);
        glint.set('uPlace', ...place);
        glint.set('uLens', CAMERA, CAMERA, 9);
        glint.set('uMirror', 0);
        glint.set('uBuild', build);
        glint.set('uTime', time);
        glint.set('uTurn', yaw);
        glint.set('uSize', Math.min(220, unit * 0.95));
        gl.drawArrays(gl.POINTS, 0, mesh.glints.length / GLINT_STRIDE);
      }

      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      dust.use();
      attach(dust, dustSeeds, 4, [['aSeed', 4, 0]]);
      dust.set('uRes', width, height);
      dust.set('uDpr', dpr);
      dust.set('uTime', time);
      dust.set('uIntro', intro);
      dust.set('uBuild', build / 1.14);
      dust.set('uScroll', scroll);
      dust.set('uPointer', ...pointer);
      dust.set('uFocus', ...focus);
      dust.set('uAccent', ...mark);
      gl.drawArrays(gl.POINTS, 0, grains);
    },
  };

  function h(part: number): number {
    return focus[3] * part;
  }
}

/** Parte la escena y devuelve cómo pausarla y detenerla. */
export function startGala({ canvas, slot, colors, built, onReady, onFail }: GalaOptions): GalaHandle {
  const light = window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const renderer = galaRenderer(canvas, colors, light);
  if (!renderer) {
    onFail();
    return { stop: () => undefined, pause: () => undefined };
  }
  let raf = 0;
  let quality = 0;
  let time = built ? WEAVE_AT + WEAVE + 1 : 0;
  let last = 0;
  let slow = 0;
  let seen = 0;
  let visible = true;
  let paused = false;
  let stopped = false;
  /** Último gesto (puntero o scroll): sin gestos por un rato la escena va a la mitad de los cuadros. */
  let touched = 0;
  let skipped = false;
  let scrolled = 0;
  const pointer: [number, number] = [0, 0];
  const target: [number, number] = [0, 0];

  const measure = () => {
    const frame = canvas.getBoundingClientRect();
    if (frame.width < 1 || frame.height < 1) return;
    const box = slot.getBoundingClientRect();
    const most = Math.min(window.devicePixelRatio || 1, light ? 2 : 1.75);
    const budget = Math.sqrt((light ? 1_300_000 : 2_300_000) / (frame.width * frame.height));
    renderer.resize(frame.width, frame.height, Math.min(most, budget) * QUALITY[quality]!, { x: box.left - frame.left, y: box.top - frame.top, width: box.width, height: box.height });
  };

  const paint = () => {
    const frame = canvas.getBoundingClientRect();
    renderer.draw({ time, scroll: clamp01(-frame.top / Math.max(1, frame.height)), pointer });
  };

  const stop = () => {
    stopped = true;
    cancelAnimationFrame(raf);
    sizes.disconnect();
    views.disconnect();
    document.removeEventListener('visibilitychange', toggle);
    window.removeEventListener('pointermove', move);
    canvas.removeEventListener('webglcontextlost', lost);
  };

  const step = (now: number) => {
    const top = Math.round(canvas.getBoundingClientRect().top);
    if (top !== scrolled || !touched) {
      scrolled = top;
      touched = now;
    }
    if (time > LIGHTS + WEAVE && now - touched > CALM && !skipped) {
      skipped = true;
      raf = requestAnimationFrame(step);
      return;
    }
    const calm = skipped;
    skipped = false;
    const delta = last ? now - last : 16;
    last = now;
    time += Math.min(delta, 50) / 1000;
    pointer[0] += (target[0] - pointer[0]) * Math.min(1, delta / 260);
    pointer[1] += (target[1] - pointer[1]) * Math.min(1, delta / 260);
    paint();
    // Los primeros cuadros compilan los programas: no cuentan para medir.
    if (++seen > 8) slow = delta > (calm ? 44 : 26) ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 22) {
      slow = 0;
      seen = 0;
      if (quality < QUALITY.length - 1) {
        quality += 1;
        measure();
        // Cambiar el tamaño borra el lienzo: se pinta de inmediato para que no parpadee.
        paint();
      } else if (delta > 70) {
        stop();
        onFail();
        return;
      }
    }
    raf = requestAnimationFrame(step);
  };

  function toggle() {
    cancelAnimationFrame(raf);
    last = 0;
    if (!stopped && !paused && visible && !document.hidden) raf = requestAnimationFrame(step);
  }
  function move(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return;
    touched = event.timeStamp;
    target[0] = (event.clientX / window.innerWidth) * 2 - 1;
    target[1] = 1 - (event.clientY / window.innerHeight) * 2;
  }
  function lost(event: Event) {
    event.preventDefault();
    stop();
    onFail();
  }

  const sizes = new ResizeObserver(() => {
    measure();
    if (!stopped) paint();
  });
  sizes.observe(canvas);
  sizes.observe(slot);
  const views = new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
    toggle();
  });
  views.observe(canvas);
  document.addEventListener('visibilitychange', toggle);
  window.addEventListener('pointermove', move, { passive: true });
  canvas.addEventListener('webglcontextlost', lost);
  measure();
  paint();
  onReady();
  return {
    stop,
    pause(value) {
      paused = value;
      toggle();
    },
  };
}

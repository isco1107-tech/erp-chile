import { BANDS, HEART, heartOutline, RING, tiara, wrap, type Vec3 } from './tiara';

/**
 * Malla 3D de la corona: cada alambre se convierte en un tubo, el corazón se
 * infla y cada brillante se talla con sus facetas. Cada vértice guarda además
 * el centro desde el que crece y cuándo «nace»: con un solo número (0 a 1) la
 * tarjeta de video teje la corona sola, sin volver a calcular nada aquí.
 */

/** Por vértice: posición (3), centro (3), normal (3), nacimiento y tipo (2). */
export const CROWN_STRIDE = 11;
/** Por brillante: centro (3), normal (3), nacimiento y semilla (2). */
export const GLINT_STRIDE = 8;

export interface CrownMesh {
  vertices: Float32Array<ArrayBuffer>;
  indices: Uint16Array<ArrayBuffer>;
  glints: Float32Array<ArrayBuffer>;
}

const PLATE = -1;
const GOLD = 0;
const GEM = 1;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const length = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};
const outward = (point: Vec3): Vec3 => unit([point[0], 0, point[2]]);

export function crownMesh(detail = 7, sides = 7): CrownMesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  const count = () => vertices.length / CROWN_STRIDE;
  const push = (p: Vec3, c: Vec3, n: Vec3, birth: number, kind: number) => {
    vertices.push(p[0], p[1], p[2], c[0], c[1], c[2], n[0], n[1], n[2], birth, kind);
  };

  const tube = (path: Vec3[], radiusAt: (t: number) => number, birthAt: (t: number) => number, closed = false) => {
    const base = count();
    const last = path.length - 1;
    path.forEach((point, i) => {
      const before = path[i > 0 ? i - 1 : closed ? last - 1 : 0]!;
      const after = path[i < last ? i + 1 : closed ? 1 : last]!;
      const along = unit(sub(after, before));
      // La dirección hacia afuera del aro sirve de guía: el tubo nunca se tuerce.
      const side = unit(cross(along, outward(point)));
      const up = cross(side, along);
      const t = i / last;
      const radius = radiusAt(t);
      const birth = birthAt(t);
      for (let s = 0; s < sides; s++) {
        const angle = (s / sides) * Math.PI * 2;
        const a = Math.cos(angle);
        const b = Math.sin(angle);
        const normal: Vec3 = [up[0] * a + side[0] * b, up[1] * a + side[1] * b, up[2] * a + side[2] * b];
        push([point[0] + normal[0] * radius, point[1] + normal[1] * radius, point[2] + normal[2] * radius], point, normal, birth, GOLD);
      }
    });
    for (let i = 0; i < last; i++) {
      for (let s = 0; s < sides; s++) {
        const a = base + i * sides + s;
        const b = base + i * sides + ((s + 1) % sides);
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  };

  const { wires, gems } = tiara(detail);
  for (const wire of wires) {
    const path = wire.points.map((point) => wrap(point));
    // El trazo adelgaza hacia las puntas, como el alambre estirado a mano.
    tube(path, (t) => wire.radius * (0.62 + 0.38 * Math.min(1, Math.min(t, 1 - t) * 7)), (t) => wire.start + wire.span * t);
  }

  const around = 132;
  const ring = (v: number, lift: number): Vec3[] => Array.from({ length: around + 1 }, (_, i) => wrap([(i / around - 0.5) * Math.PI * 2 * RING, v], lift));
  const bandBirth = (t: number) => 0.02 + 0.34 * Math.abs(t - 0.5) * 2;
  tube(ring(BANDS[0], 0), () => 0.058, bandBirth, true);
  tube(ring(BANDS[1], 0), () => 0.066, bandBirth, true);

  // Placa entre los dos aros, donde van engastados los brillantes.
  const top = ring(BANDS[0], -0.025);
  const bottom = ring(BANDS[1], -0.025);
  const plate = count();
  top.forEach((point, i) => {
    const under = bottom[i]!;
    const middle: Vec3 = [(point[0] + under[0]) / 2, (point[1] + under[1]) / 2, (point[2] + under[2]) / 2];
    push(point, middle, outward(point), bandBirth(i / around) + 0.1, PLATE);
    push(under, middle, outward(under), bandBirth(i / around) + 0.1, PLATE);
    if (i < around) {
      const a = plate + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });

  // Corazón del frente: dos conchas infladas que se juntan en el contorno.
  const outline = heartOutline(44).map(([x, y]) => [(x - 0) * HEART.size, (y - 0.56) * HEART.size] as const);
  const heartCenter = wrap([0, HEART.at[1] + 0.56 * HEART.size], 0.04);
  const shells = 7;
  for (const face of [1, -1] as const) {
    const base = count();
    for (let k = 0; k <= shells; k++) {
      const s = k / shells;
      const bulge = 0.2 * HEART.size * Math.sqrt(Math.max(0, 1 - s ** 2.4));
      const slope = (0.2 * HEART.size * 1.2 * s ** 1.4) / Math.sqrt(Math.max(0.04, 1 - s ** 2.4));
      for (const [x, y] of outline) {
        const length = Math.hypot(x, y) || 1;
        const normal = unit([(x / length) * slope, (y / length) * slope, face * 0.42 * HEART.size]);
        push([heartCenter[0] + x * s, heartCenter[1] + y * s, heartCenter[2] + face * bulge], heartCenter, normal, 0.46, GOLD);
      }
    }
    const n = outline.length;
    for (let k = 0; k < shells; k++) {
      for (let j = 0; j < n; j++) {
        const a = base + k * n + j;
        const b = base + k * n + ((j + 1) % n);
        indices.push(a, a + n, b, b, a + n, b + n);
      }
    }
  }

  // Brillantes: tabla de ocho lados y dieciséis facetas, con canto vivo.
  const glints: number[] = [];
  gems.forEach((gem, index) => {
    const base = wrap(gem.at, gem.at[1] < 0 ? 0.03 : 0.035);
    const n = outward(base);
    const right = unit(cross([0, 1, 0], n));
    const up = cross(n, right);
    const at = (angle: number, radius: number, height: number): Vec3 => {
      const x = Math.cos(angle) * radius * gem.size;
      const y = Math.sin(angle) * radius * gem.size;
      const z = height * gem.size;
      return [base[0] + right[0] * x + up[0] * y + n[0] * z, base[1] + right[1] * x + up[1] * y + n[1] * z, base[2] + right[2] * x + up[2] * y + n[2] * z];
    };
    const facet = (a: Vec3, b: Vec3, c: Vec3) => {
      const flat = unit(cross(sub(b, a), sub(c, a)));
      const start = count();
      for (const corner of [a, b, c]) push(corner, base, flat, gem.birth, GEM);
      indices.push(start, start + 1, start + 2);
    };
    const step = Math.PI / 4;
    for (let k = 0; k < 8; k++) {
      const a0 = k * step;
      const a1 = a0 + step;
      const mid = a0 + step / 2;
      facet(at(0, 0, 0.62), at(a0, 0.56, 0.62), at(a1, 0.56, 0.62));
      facet(at(a0, 0.56, 0.62), at(mid, 1, 0), at(a1, 0.56, 0.62));
      facet(at(a0, 0.56, 0.62), at(a0 - step / 2, 1, 0), at(mid, 1, 0));
    }
    glints.push(base[0], base[1], base[2], n[0], n[1], n[2], gem.birth, (index * 0.61803) % 1);
  });

  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices), glints: new Float32Array(glints) };
}

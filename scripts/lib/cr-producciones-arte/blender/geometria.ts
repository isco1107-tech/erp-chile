import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BANDS, HEART, heartOutline, RING, tiara, wrap } from '../../../../src/components/web-sites/site/gala/tiara';

/** Escribe `tiara.json` (la corona del sitio, con más detalle) para que `corona.py` la dibuje en Blender. */
const RING_POINTS = 288;
const { wires, gems } = tiara(14);

writeFileSync(
  fileURLToPath(new URL('tiara.json', import.meta.url)),
  JSON.stringify({
    bands: BANDS,
    wires: wires.map((wire) => ({ r: wire.radius, p: wire.points.map((point) => wrap(point)) })),
    gems: gems.map((gem) => ({ s: gem.size, c: wrap(gem.at, gem.at[1] < 0 ? 0.03 : 0.035) })),
    rings: BANDS.map((height) => Array.from({ length: RING_POINTS }, (_, i) => wrap([(i / RING_POINTS - 0.5) * 2 * Math.PI * RING, height]))),
    heart: { c: wrap([0, HEART.at[1] + 0.56 * HEART.size], 0.04), size: HEART.size, outline: heartOutline(96) },
  }),
);

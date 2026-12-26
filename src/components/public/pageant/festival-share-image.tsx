import type { ReactElement } from 'react';
import { FESTIVAL_BLOOM, FESTIVAL_RIBBONS, FESTIVAL_STAR, FESTIVAL_STAR_BAND, FESTIVAL_STAR_OUTSIDE } from '@/lib/events/festival-art';
import { FESTIVAL_COLORS } from '@/lib/events/pageant-look';
import { derivePaletteTokens, type PageantPalette } from '@/lib/events/pageant-palette';
import type { PageantTitle } from '@/lib/events/pageant-site';

/**
 * Imagen para compartir del estilo «Festival» (1200 × 630): la misma portada del
 * sitio, con el nombre a la izquierda y la estrella de neón a la derecha. Va en
 * satori, así que el dibujo entra como un SVG completo y cada caja con hijos
 * declara `display: flex`.
 */

const WIDTH = 1200;
const HEIGHT = 630;

function sharePaint(palette: PageantPalette | null) {
  const c = FESTIVAL_COLORS;
  if (!palette) {
    return { night: c.night, halo: c.violet, halo2: c.cobalt, halo3: c.magenta, accent: c.accent, spark: c.spark, ribbon: [c.cobalt, c.cyan, c.violet, c.magenta, c.spark], neon: ['#ffffff', '#dcd6ff', '#f6cdec'], aura: [c.cobalt, c.violet, c.magenta] };
  }
  const t = derivePaletteTokens(palette).main;
  const [glow, glow2, glow3] = [t['--glow-rgb'], t['--glow-2-rgb'], t['--glow-3-rgb']].map((rgb) => `rgb(${rgb})`) as [string, string, string];
  return { night: t['--night'], halo: glow, halo2: glow2, halo3: glow3, accent: t['--a'], spark: t['--a'], ribbon: [glow3, glow2, glow, t['--a-mid'], t['--a']], neon: ['#ffffff', t['--a-bright'], t['--a']], aura: [glow3, glow, t['--a-mid']] };
}

const stops = (colors: readonly string[]) => colors.map((color, i) => `<stop offset="${(i / (colors.length - 1)).toFixed(2)}" stop-color="${color}"/>`).join('');

/** Dónde va la estrella: su centro y su tamaño (208 unidades del dibujo). El logo propio ocupa el mismo lugar. */
const STAR_CENTER = { x: 925, y: 305 };
const STAR_SCALE = 2.3;
const LOGO_SIZE = Math.round(208 * STAR_SCALE);
export const FESTIVAL_SHARE_LOGO = { size: LOGO_SIZE, left: STAR_CENTER.x - LOGO_SIZE / 2, top: STAR_CENTER.y - LOGO_SIZE / 2 };

/** Fondo completo: halos, cintas y (salvo que haya foto) la estrella con su resplandor, o solo el resplandor si el certamen tiene logo. */
export function festivalShareArt(palette: PageantPalette | null, withStar: boolean, withLogo = false): string {
  const p = sharePaint(palette);
  const halo = (id: string, color: string, opacity: number) => `<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
  const ribbons = FESTIVAL_RIBBONS.map(
    ({ strands, body }, i) =>
      `<g stroke="url(#light)" stroke-width="1.6" fill="none" opacity="${i ? 0.55 : 0.95}"><path d="${body}" fill="url(#light)" stroke="none" opacity=".24"/>${strands.map((d) => `<path d="${d}" opacity=".45"/>`).join('')}</g>`
  ).join('');
  const { shape, outer, inner } = FESTIVAL_STAR;
  const bloom = FESTIVAL_BLOOM.map(({ width, opacity }) => `<path d="${outer}" stroke-width="${width}" opacity="${opacity}"/>`).join('');
  const drawn = `<path d="${shape}" fill="${p.night}" fill-opacity=".72"/><g stroke="url(#neon)" stroke-width="${FESTIVAL_STAR_BAND}"><path d="${outer}"/><path d="${inner}"/></g><path d="M-20.8 11.2-25.6-11.2-12 1.6 0-19.2 12 1.6 25.6-11.2 20.8 11.2ZM-20.8 16H20.8" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>`;
  const star = `<g transform="translate(${STAR_CENTER.x} ${STAR_CENTER.y}) scale(${STAR_SCALE})" fill="none" stroke-miterlimit="6"><g stroke="url(#aura)" stroke-linejoin="round"${withLogo ? ' clip-path="url(#outside)"' : ''}>${bloom}</g>${withLogo ? '' : drawn}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><defs>${halo('h1', p.halo, 0.62)}${halo('h2', p.halo2, 0.5)}${halo('h3', p.halo3, 0.42)}<linearGradient id="light" x1="0" y1="0" x2="1600" y2="0" gradientUnits="userSpaceOnUse">${stops(p.ribbon)}</linearGradient><linearGradient id="neon" x1="-90" y1="-100" x2="90" y2="100" gradientUnits="userSpaceOnUse">${stops(p.neon)}</linearGradient><linearGradient id="aura" x1="-90" y1="-70" x2="90" y2="80" gradientUnits="userSpaceOnUse">${stops(p.aura)}</linearGradient>${withLogo ? `<clipPath id="outside"><path d="${FESTIVAL_STAR_OUTSIDE}" clip-rule="evenodd"/></clipPath>` : ''}</defs>${withStar ? `<rect width="${WIDTH}" height="${HEIGHT}" fill="${p.night}"/>` : ''}<ellipse cx="925" cy="300" rx="470" ry="400" fill="url(#h1)"/><ellipse cx="0" cy="680" rx="560" ry="330" fill="url(#h2)"/><ellipse cx="1240" cy="-10" rx="360" ry="280" fill="url(#h3)"/><g transform="translate(0 -20) scale(.75)">${ribbons}</g>${withStar ? star : ''}</svg>`;
}

/** Ancho aproximado de una mayúscula de Poppins ExtraBold, en em (con holgura para la M y la W). */
const CAP_WIDTH = 0.76;

export function festivalShareImage({ title, kicker, meta, palette, cover, logo, fontFamily }: { title: PageantTitle; kicker: string; meta: string; palette: PageantPalette | null; cover: string | null; logo: string | null; fontFamily: string | undefined }): ReactElement {
  const paint = sharePaint(palette);
  const art = `data:image/svg+xml;base64,${Buffer.from(festivalShareArt(palette, !cover, Boolean(logo))).toString('base64')}`;
  // El nombre nunca invade la estrella: cada línea se dimensiona con su palabra más larga y con las líneas que ocupará.
  const words = title.main.toUpperCase().split(/\s+/).filter(Boolean);
  const longest = Math.max(4, ...words.map((word) => word.length));
  const mainSize = Math.floor(Math.min(150, 610 / (longest * CAP_WIDTH), 330 / (Math.max(1, words.length) + (title.edition ? 1 : 0))));
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: paint.night, color: FESTIVAL_COLORS.text, ...(fontFamily && { fontFamily }) }}>
      {cover && <img src={cover} alt="" width={WIDTH} height={HEIGHT} style={{ position: 'absolute', top: 0, left: 0, width: WIDTH, height: HEIGHT, objectFit: 'cover' }} />}
      {cover && <div style={{ position: 'absolute', top: 0, left: 0, width: WIDTH, height: HEIGHT, display: 'flex', opacity: 0.78, background: paint.night }} />}
      <img src={art} alt="" width={WIDTH} height={HEIGHT} style={{ position: 'absolute', top: 0, left: 0, width: WIDTH, height: HEIGHT }} />
      {logo && !cover && <img src={logo} alt="" width={LOGO_SIZE} height={LOGO_SIZE} style={{ position: 'absolute', top: FESTIVAL_SHARE_LOGO.top, left: FESTIVAL_SHARE_LOGO.left, width: LOGO_SIZE, height: LOGO_SIZE }} />}
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', width: 680, height: HEIGHT, paddingLeft: 70 }}>
        {title.lead && <div style={{ display: 'flex', fontSize: 34, letterSpacing: 12, marginBottom: 6 }}>{title.lead.toUpperCase()}</div>}
        {words.map((word, i) => (
          <div key={i} style={{ display: 'flex', fontSize: mainSize, lineHeight: 1, letterSpacing: -mainSize * 0.03 }}>
            {word}
          </div>
        ))}
        {title.edition && <div style={{ display: 'flex', fontSize: mainSize, lineHeight: 1, letterSpacing: -mainSize * 0.03, color: paint.accent }}>{title.edition}</div>}
        {kicker && <div style={{ display: 'flex', fontSize: 19, letterSpacing: 4, marginTop: 30, color: paint.spark }}>{kicker.toUpperCase()}</div>}
        {meta && <div style={{ display: 'flex', fontSize: 25, lineHeight: 1.35, marginTop: kicker ? 6 : 30, maxWidth: 580 }}>{meta}</div>}
      </div>
    </div>
  );
}

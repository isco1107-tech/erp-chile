/** @jest-environment node */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import { festivalShareArt } from '@/components/public/pageant/festival-share-image';
import { PageantPage } from '@/components/public/pageant/PageantPage';
import { formatCurrency } from '@/lib/chile/tax';
import { EMPTY_PAGEANT_LOGO, isCompanyLogo, isPlatformLogo, pageantLogoView } from '@/lib/events/pageant-logo';
import { pageantLogoPng } from '@/lib/events/pageant-logo-image';
import { buildPageantView } from '@/lib/events/pageant-site';
import { pageantSiteDesignSchema } from '@/lib/events/pageant-site-design';
import { projectPublicSiteSchema } from '@/modules/projects/schema';
import type { PublicPageantSite } from '@/modules/projects/services/public-site.service';
import { baseSite } from '../scripts/responsive/fixtures';

jest.mock('server-only', () => ({}), { virtual: true });
jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));

const FOLDER = '/branding/certamenes/miss-temuco-2027';
const LOGO = { symbolUrl: `${FOLDER}/simbolo.webp`, fullUrl: `${FOLDER}/logo.webp` };
const HOST = { name: 'Festival de la Canción', instagram: '@festival' };

function render(design: Record<string, unknown>, site: Partial<PublicPageantSite> = {}) {
  const full = baseSite({ ...site, creative: pageantSiteDesignSchema.parse(design) });
  return renderToStaticMarkup(<PageantPage site={full} view={buildPageantView(full, new Date('2026-12-26T12:00:00Z'), 'https://ejemplo.cl', formatCurrency)} />);
}
const footerOf = (html: string) => html.slice(html.indexOf('<footer'));

describe('logo del certamen', () => {
  it('un diseño sin logo, o con uno mal escrito, queda sin logo y conserva lo demás', () => {
    for (const logo of [undefined, 'x', { symbolUrl: 3 }]) {
      const design = pageantSiteDesignSchema.parse({ logo, options: { look: 'festival' } });
      expect(design.logo).toEqual(EMPTY_PAGEANT_LOGO);
      expect(design.options.look).toBe('festival');
    }
  });

  it('solo se pinta una imagen https o un logo de la carpeta de la plataforma', () => {
    for (const bad of ['javascript:alert(1)', 'http://x.test/a.png', '//x.test/a.png', '/api/backup/company', '/branding/certamenes/../../x.png', '/branding/certamenes/a/b.svg', '/branding/certamenes/a/b.png?x=1']) {
      expect(isPlatformLogo(bad)).toBe(false);
      expect(pageantLogoView({ symbolUrl: bad, fullUrl: bad })).toEqual({ symbol: null, full: null });
    }
    expect(pageantLogoView(LOGO)).toEqual({ symbol: LOGO.symbolUrl, full: LOGO.fullUrl });
    expect(pageantLogoView(undefined)).toEqual({ symbol: null, full: null });
  });

  it('al guardar no se acepta el logo de otra empresa, otra carpeta ni otro sitio', () => {
    const blob = (path: string) => `https://x.public.blob.vercel-storage.com/${path}`;
    expect(isCompanyLogo(blob('pageant-logos/co_1/pr_1-1.png'), 'co_1')).toBe(true);
    expect(isCompanyLogo(LOGO.symbolUrl, 'co_1')).toBe(true);
    for (const bad of [blob('pageant-logos/co_2/pr_1-1.png'), blob('pageant-logos/co_10/a.png'), blob('candidates/co_1/a.png'), 'https://otro.test/pageant-logos/co_1/a.png', '/dashboard']) expect(isCompanyLogo(bad, 'co_1')).toBe(false);
  });

  it('«Festival»: el símbolo va en el lugar de la estrella dibujada y en la barra superior', () => {
    const html = render({ options: { look: 'festival' }, logo: LOGO });
    expect(html).toContain(`<img class="pgs-fest-logo" src="${LOGO.symbolUrl}" alt=""`);
    expect(html).toContain(`<img class="pgs-brand-mark is-logo" src="${LOGO.symbolUrl}" alt=""/>`);
    expect(html).not.toContain('class="pgs-fest-tiara"');
    // La luz sale solo hacia afuera: detrás del logo no se pinta nada que parezca un fondo.
    expect(html).toContain('clip-path="url(#pgs-fest-outside)"');
    expect(html).not.toContain('class="pgs-fest-glow"');
    expect(html).not.toContain('class="pgs-fest-neon"');
    expect(render({ options: { look: 'festival' } })).toContain('class="pgs-fest-tiara"');
  });

  it('«Gala»: el símbolo reemplaza a la corona de la portada', () => {
    const html = render({ logo: LOGO });
    expect(html).toContain(`<img class="pgs-tiara is-logo" src="${LOGO.symbolUrl}"`);
    expect(html).not.toContain('pgs-fest-logo');
    expect(render({})).not.toContain('is-logo"');
  });

  it('el logo completo firma el pie sin repetir el nombre; un título distinto se conserva', () => {
    const site = { name: 'Miss Temuco 2027' };
    const signed = footerOf(render({ logo: LOGO }, site));
    expect(signed).toContain(`<img class="pgs-footer-logo" src="${LOGO.fullUrl}" alt="Miss Temuco 2027"`);
    expect(signed).not.toContain('pgs-footer-name');
    expect(footerOf(render({ logo: LOGO, footer: { title: 'Miss Temuco 2027' } }, site))).not.toContain('pgs-footer-name');
    expect(footerOf(render({ logo: LOGO, footer: { title: 'Corporación Cultural' } }, site))).toContain('Corporación Cultural');
    // Solo con el símbolo, el nombre se sigue escribiendo.
    expect(footerOf(render({ logo: { symbolUrl: LOGO.symbolUrl } }, site))).toContain('pgs-footer-name');
  });

  it('el ícono de la pestaña admite un archivo de la plataforma, no una ruta cualquiera', () => {
    const favicon = projectPublicSiteSchema.shape.faviconUrl;
    expect(favicon.parse(`${FOLDER}/icono.png`)).toBe(`${FOLDER}/icono.png`);
    expect(favicon.safeParse('/api/backup/company').success).toBe(false);
  });

  it('los archivos de Miss Temuco existen, son livianos y transparentes, y la migración los usa', async () => {
    const sql = readFileSync(join(process.cwd(), 'prisma/migrations/20261226180000_miss_temuco_logo/migration.sql'), 'utf8');
    const files = [...sql.matchAll(/\/branding\/certamenes\/[^"']+/g)].map(([file]) => file);
    expect(files).toEqual([LOGO.symbolUrl, LOGO.fullUrl, `${FOLDER}/icono.png`]);
    for (const file of files) {
      const path = join(process.cwd(), 'public', file);
      expect(isPlatformLogo(file) && existsSync(path)).toBe(true);
      expect(readFileSync(path).byteLength).toBeLessThan(120_000);
    }
    // El logo es la estrella blanca con la corona: sin el azul de la lámina ni afuera, ni adentro, ni entre las joyas.
    const { data, info } = await sharp(join(process.cwd(), 'public', LOGO.symbolUrl)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => data[(Math.round(y * info.height) * info.width + Math.round(x * info.width)) * 4 + 3];
    for (const [x, y] of [[0, 0], [0.24, 0.42], [0.5, 0.36], [0.5, 0.63], [0.385, 0.45]] as const) expect(alpha(x, y)).toBe(0);
    for (const [x, y] of [[0.36, 0.15], [0.5, 0.485], [0.5, 0.58]] as const) expect(alpha(x, y)).toBeGreaterThan(240);
  });

  it('la imagen para compartir lleva el símbolo en PNG, sin la estrella dibujada; si falta, vuelve el dibujo', async () => {
    const png = await pageantLogoPng(LOGO.symbolUrl, 64);
    expect(png).toMatch(/^data:image\/png;base64,/);
    expect(await pageantLogoPng('/branding/certamenes/no-existe/a.png', 64)).toBeNull();
    expect(await pageantLogoPng('https://otro.test/a.png', 64)).toBeNull();
    expect(await pageantLogoPng(null, 64)).toBeNull();
    expect(festivalShareArt(null, true, true)).not.toContain('stroke="url(#neon)"');
    expect(festivalShareArt(null, true, true)).toContain('clip-path="url(#outside)"');
    expect(festivalShareArt(null, true)).toContain('stroke="url(#neon)"');
  });
});

describe('Instagram del evento anfitrión al cierre', () => {
  it('va después de la cuenta del certamen, en los dos estilos', () => {
    for (const look of ['gala', 'festival']) {
      const footer = footerOf(render({ options: { look }, hostEvent: HOST }, { instagramHandles: ['certamen'] }));
      const [own, host] = [footer.indexOf('Síguenos en Instagram'), footer.indexOf('Instagram del Festival de la Canción')];
      expect(own).toBeGreaterThan(0);
      expect(host).toBeGreaterThan(own);
      expect(footer.match(/href="https:\/\/instagram\.com\/festival"/g)).toHaveLength(2);
    }
  });

  it('no se repite si es la misma cuenta, ni aparece con el contacto del pie apagado', () => {
    expect(footerOf(render({ hostEvent: HOST }, { instagramHandles: ['Festival'] })).match(/class="pgs-follow"/g)).toHaveLength(1);
    expect(footerOf(render({ hostEvent: HOST, footer: { showContact: false } }))).not.toContain('instagram.com');
  });
});

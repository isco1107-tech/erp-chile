import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sniffImageType } from '@/lib/security/file-signature';
import { blockImageUrls } from '@/lib/web-sites/blocks';
import { evaluateReadiness } from '@/lib/web-sites/readiness';
import { allBlocks, parseSiteDocument, siteDocumentSchema } from '@/lib/web-sites/site';
import { siteForms } from '@/lib/web-sites/site-forms';
import { activeKit, parseTheme, themeProblems } from '@/lib/web-sites/theme';
import { isPlatformImage, safeImageSrc } from '@/lib/web-sites/urls';
import { layoutsOf } from '@/lib/web-sites/variants';

const SITE = 'cmxcgimd10000qzb7obj73pfz';
const COMPANY = 'cmtast6m9000004jx89rbgb52';
const STORE = 'https://lfpkt2hogjqn2yov.public.blob.vercel-storage.com';
/** Biblioteca del sitio y portadas de los certámenes de la misma empresa. */
const OWN_FOLDERS = [`${STORE}/web-sites/${COMPANY}/${SITE}/`, `${STORE}/pageant-covers/${COMPANY}/`];

const sql = readFileSync(join(process.cwd(), 'prisma/migrations/20261227180000_cr_producciones_sitio_gala/migration.sql'), 'utf8');

function dollarQuoted(tag: string): unknown {
  const parts = sql.split(`$${tag}$`);
  expect(parts).toHaveLength(3);
  return JSON.parse(parts[1] ?? '') as unknown;
}

/** El texto que la migración le pone a una columna. */
const assigned = (column: string): string => new RegExp(`"${column}" = '((?:[^']|'')*)'`).exec(sql)?.[1]?.replaceAll("''", "'") ?? '';

/** Las imágenes que suma a la biblioteca: dirección y peso. */
const library = [...sql.matchAll(/^ {2}\('cr-gala-[\w-]+', '([^']+)', '[^']+', 'image\/jpeg', (\d+), '[^']+'\)/gm)].map(([, url = '', size]) => ({ url, size: Number(size) }));

describe('Migración que publica crproducciones.online', () => {
  const raw = dollarQuoted('sitio');
  const document = parseSiteDocument(raw);
  const theme = parseTheme(dollarQuoted('tema'));

  it('lleva un sitio que el panel guardaría sin corregirle nada y publicaría', () => {
    // Un campo o un diseño que el motor no conoce volvería al de fábrica sin avisar.
    expect(siteDocumentSchema.parse(raw)).toEqual(raw);
    expect(document).toEqual(raw);
    for (const block of allBlocks(document)) expect(layoutsOf(block.type).map((option) => option.value)).toContain(block.variant);
    expect(theme).toEqual(dollarQuoted('tema'));
    expect(activeKit(theme)?.id).toBe('gala');
    expect(themeProblems(theme)).toEqual([]);
    const report = evaluateReadiness({
      kind: 'CORPORATE',
      mode: 'GUIDED',
      seoTitle: assigned('seoTitle'),
      seoDescription: assigned('seoDescription'),
      logoUrl: `${OWN_FOLDERS[0]}logo.png`,
      theme,
      document,
      features: { hasWebSites: true, hasAcademy: true },
    });
    expect(report.items.filter((item) => !item.ok)).toEqual([]);
    expect(report.score).toBe(100);
  });

  it('cada imagen es de la empresa o viaja con el código, y está en la biblioteca con su peso real', () => {
    const used = [...new Set([...allBlocks(document).flatMap(blockImageUrls), assigned('ogImageUrl')])];
    expect(used.length).toBeGreaterThan(8);
    for (const url of used) {
      expect(safeImageSrc(url)).toBe(url);
      expect(isPlatformImage(url) || OWN_FOLDERS.some((folder) => url.startsWith(folder))).toBe(true);
      // Las que ya estaban en la biblioteca del sitio no se vuelven a sumar.
      if (!url.startsWith(OWN_FOLDERS[0] ?? '')) expect(library.map((image) => image.url)).toContain(url);
    }
    expect(library).toHaveLength(9);
    for (const { url, size } of library.filter((image) => isPlatformImage(image.url))) {
      const path = join(process.cwd(), 'public', url);
      expect(existsSync(path)).toBe(true);
      const bytes = readFileSync(path);
      expect(bytes.byteLength).toBe(size);
      expect(sniffImageType(bytes)).toBe('image/jpeg');
    }
  });

  it('los formularios conservan su id: los mensajes ya recibidos siguen con el suyo', () => {
    expect(siteForms(document).map((form) => [form.blockId, form.destination])).toEqual([
      ['academia-ficha', 'academy'],
      ['contacto-contacto', 'inbox'],
    ]);
  });

  it('toca un solo sitio, solo si sigue con el diseño anterior, y nunca borra', () => {
    const code = sql.replace(/\$sitio\$[\s\S]*?\$sitio\$/, '').replace(/^--.*$/gm, '');
    expect(code).not.toMatch(/\b(?:DELETE|DROP|TRUNCATE|ALTER)\b/i);
    expect(code.match(/\bUPDATE "/g)).toHaveLength(1);
    const update = code.slice(code.indexOf('UPDATE "WebSite"'));
    for (const guard of [`sitio."id" = '${SITE}'`, `sitio."companyId" = '${COMPANY}'`, `sitio."status" = 'PUBLISHED'`, `NOT LIKE '%/branding/sitios/cr-producciones/%'`])
      expect(update).toContain(guard);
    // Sin la copia archivada de la versión anterior no se cambia nada.
    expect(update).toContain(`copia."id" = 'cr-producciones-version-anterior'`);
    expect(code.indexOf(`'ARCHIVED'::"WebSiteStatus"`)).toBeLessThan(code.indexOf('UPDATE "WebSite"'));
  });
});

import { buildCrSite, CR_CHECKS, CR_PHOTO_SLOTS, CR_PHOTOS, CR_SITE, CR_THEME, crSlotFromFile, type CrPhotoSlot } from '../scripts/lib/cr-producciones-sitio';
import { blockAnchors, blockImageUrls } from '@/lib/web-sites/blocks';
import { formProblems } from '@/lib/web-sites/forms';
import { evaluateReadiness } from '@/lib/web-sites/readiness';
import { allBlocks, parsePageLink, type SiteDocument } from '@/lib/web-sites/site';
import { siteForms } from '@/lib/web-sites/site-forms';
import { themeProblems } from '@/lib/web-sites/theme';
import { createWebSiteSchema, saveWebSiteContentSchema, webSiteSettingsSchema } from '@/modules/web-sites/schema';

/** URL como las que deja la subida del editor (`web-sites/{empresa}/{sitio}/…`). */
const blobUrl = (slot: string) => `https://x.public.blob.vercel-storage.com/web-sites/empresa/sitio/${slot}.jpg`;
const ALL_PHOTOS = Object.fromEntries(CR_PHOTO_SLOTS.map((slot) => [slot, blobUrl(slot)])) as Record<CrPhotoSlot, string>;
const FULL = { photos: ALL_PHOTOS, contact: { email: 'contacto@crproducciones.cl', phone: '+56 9 1111 2222' }, quotesToCrm: true };

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

function readiness(document: SiteDocument, logoUrl: string | null) {
  return evaluateReadiness({
    kind: 'CORPORATE',
    mode: 'GUIDED',
    seoTitle: CR_SITE.seoTitle,
    seoDescription: CR_SITE.seoDescription,
    logoUrl,
    theme: CR_THEME,
    document,
    features: { hasAcademy: true, hasSalesPipeline: true },
  });
}

describe('Sitio de CR Producciones (contenido del script)', () => {
  it('lo que manda el script pasa los mismos esquemas que el panel', () => {
    const { document, theme } = buildCrSite(FULL);
    expect(saveWebSiteContentSchema.safeParse({ document, theme }).success).toBe(true);
    expect(createWebSiteSchema.safeParse({ name: CR_SITE.name, slug: CR_SITE.slug, kind: 'CORPORATE', mode: 'GUIDED' }).success).toBe(true);
    const settings = webSiteSettingsSchema.safeParse({
      name: CR_SITE.name,
      slug: CR_SITE.slug,
      seoTitle: CR_SITE.seoTitle,
      seoDescription: CR_SITE.seoDescription,
      indexable: true,
      logoUrl: ALL_PHOTOS.logo,
      ogImageUrl: ALL_PHOTOS.compartir,
      faviconUrl: ALL_PHOTOS.logo,
      contactId: null,
    });
    expect(settings.success).toBe(true);
    expect(themeProblems(CR_THEME)).toEqual([]);
    expect(document.pages.map((page) => page.slug)).toEqual(['', 'academia', 'certamenes', 'producciones', 'nosotros', 'contacto']);
  });

  it('se puede publicar con fotos (puntaje completo) y también sin ellas', () => {
    const full = readiness(buildCrSite(FULL).document, ALL_PHOTOS.logo);
    expect(full.canPublish).toBe(true);
    expect(full.score).toBe(100);
    const bare = readiness(buildCrSite({ photos: {} }).document, null);
    expect(bare.canPublish).toBe(true);
    expect(bare.items.filter((item) => item.required && !item.ok)).toEqual([]);
  });

  it('la ficha de inscripción va a Academia y pide todo lo que exige la inscripción pública', () => {
    const forms = siteForms(buildCrSite({ ...FULL, academyGroups: ['Teens sábado', 'Adultas martes y jueves'] }).document);
    const enrollment = forms.find((form) => form.destination === 'academy');
    expect(enrollment).toBeDefined();
    if (!enrollment) return;
    expect(enrollment.purpose).toBe('enrollment');
    expect(enrollment.consent).toBe('checkbox');
    expect(formProblems(enrollment, { hasAcademy: true }).filter((problem) => problem.blocking)).toEqual([]);
    const byRole = new Map(enrollment.fields.map((field) => [field.role, field]));
    // Obligatorios en `publicApplicationSchema`; el apoderado se exige al servidor solo si es menor de edad.
    for (const role of ['name', 'rut', 'birthDate', 'phone', 'emergencyContactName', 'emergencyContactPhone'] as const) expect(byRole.get(role)?.required).toBe(true);
    for (const role of ['guardianName', 'guardianPhone', 'guardianEmail', 'photoConsent'] as const) expect(byRole.has(role)).toBe(true);
    expect(byRole.get('group')?.options).toEqual(['Teens sábado', 'Adultas martes y jueves', 'Aún no lo sé']);
  });

  it('sin grupos activos, la ficha pregunta qué le interesa', () => {
    const enrollment = siteForms(buildCrSite(FULL).document).find((form) => form.destination === 'academy');
    expect(enrollment?.fields.find((field) => field.role === 'group')?.options).toEqual(['Academia de modelaje', 'Preparación para certámenes', 'Aún no lo sé']);
  });

  it('la cotización abre una oportunidad de producción de eventos en el CRM, o queda en la bandeja', () => {
    const quote = (quotesToCrm: boolean) => siteForms(buildCrSite({ ...FULL, quotesToCrm }).document).find((form) => form.purpose === 'quote');
    expect(quote(true)?.destination).toBe('crm');
    expect(quote(true)?.dealType).toBe('EVENT_PRODUCTION');
    expect(quote(false)?.destination).toBe('inbox');
    for (const form of siteForms(buildCrSite(FULL).document)) {
      expect(formProblems(form, { hasAcademy: true, hasSalesPipeline: true }).filter((problem) => problem.blocking)).toEqual([]);
    }
  });

  it('cada enlace interno lleva a una página y a una sección que existen', () => {
    const { document } = buildCrSite(FULL);
    const anchors = new Map(document.pages.map((page) => [page.id, new Set(blockAnchors(page.blocks.filter((block) => !block.hidden)).values())]));
    const links = strings(document).filter((text) => text.startsWith('page:') || text.startsWith('@@'));
    expect(links.length).toBeGreaterThan(5);
    for (const link of links) {
      const parsed = parsePageLink(link);
      expect(parsed).not.toBeNull();
      if (!parsed) continue;
      expect(anchors.has(parsed.pageId)).toBe(true);
      if (parsed.anchor) expect(anchors.get(parsed.pageId)?.has(parsed.anchor)).toBe(true);
    }
  });

  it('solo usa las fotos subidas, sin repetir una en la misma página, y sin fotos no deja imágenes rotas', () => {
    const { document } = buildCrSite(FULL);
    const known = new Set(Object.values(ALL_PHOTOS));
    for (const page of document.pages) {
      const urls = page.blocks.filter((block) => !block.hidden).flatMap(blockImageUrls).filter(Boolean);
      for (const url of urls) expect(known.has(url)).toBe(true);
      expect(new Set(urls).size).toBe(urls.length);
    }
    expect(allBlocks(buildCrSite({ photos: {} }).document).flatMap(blockImageUrls).filter(Boolean)).toEqual([]);
  });

  it('no inventa precios ni publica la dirección si no se la pasan', () => {
    const { document } = buildCrSite(FULL);
    expect(strings(document).filter((text) => /\$\s?\d/.test(text))).toEqual([]);
    const contacts = allBlocks(document).filter((block) => block.type === 'contact');
    expect(contacts.length).toBe(2);
    for (const block of contacts) {
      if (block.type !== 'contact') continue;
      expect(block.address).toBe('');
      expect(block.showMap).toBe(false);
      expect(block.email).toBe('contacto@crproducciones.cl');
    }
    const withAddress = allBlocks(buildCrSite({ ...FULL, contact: { ...FULL.contact, address: 'Av. Alemania 0123, Temuco' } }).document).find((block) => block.type === 'contact');
    expect(withAddress?.type === 'contact' && withAddress.showMap).toBe(true);
  });

  it('el WhatsApp sale del micrositio salvo que se pase otro', () => {
    expect(buildCrSite(FULL).document.whatsapp).toMatchObject({ enabled: true, number: CR_SITE.whatsapp });
    expect(buildCrSite({ ...FULL, whatsapp: '+56 9 3333 4444' }).document.whatsapp.number).toBe('+56 9 3333 4444');
  });

  it('cada foto tiene una sola casilla y el archivo se reconoce sin importar mayúsculas ni extensión', () => {
    expect(CR_PHOTOS.map((photo) => photo.slot).sort()).toEqual([...CR_PHOTO_SLOTS].sort());
    expect(new Set(CR_PHOTOS.map((photo) => photo.file.toLowerCase())).size).toBe(CR_PHOTOS.length);
    for (const photo of CR_PHOTOS) expect(photo.alt.trim().length).toBeGreaterThan(5);
    expect(crSlotFromFile('LOGO.PNG')).toBe('logo');
    expect(crSlotFromFile('fotos/Reinas-2026.webp')).toBe('reinas');
    expect(crSlotFromFile('C:\\fotos\\compartir.jpeg')).toBe('compartir');
    expect(crSlotFromFile('LEEME.md')).toBeNull();
    expect(crSlotFromFile('otra-foto.jpg')).toBeNull();
  });

  it('avisa lo que hay que confirmar antes de publicar', () => {
    expect(CR_CHECKS.some((check) => check.includes('WhatsApp'))).toBe(true);
    expect(CR_CHECKS.some((check) => check.includes('fotos'))).toBe(true);
  });
});

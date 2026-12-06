import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { toFeatureFlags } from '../src/lib/auth/modules';
import { prisma } from '../src/lib/prisma';
import { SNIFFED_IMAGE_EXTENSION, sniffImageType } from '../src/lib/security/file-signature';
import { del, put } from '../src/lib/storage/blob';
import { evaluateReadiness } from '../src/lib/web-sites/readiness';
import { releaseDomain } from '../src/modules/web-sites/services/web-site-domain.service';
import {
  assertCanAddAsset,
  createWebSite,
  deleteWebSite,
  publishWebSite,
  registerAsset,
  saveWebSiteContent,
  updateWebSiteSettings,
} from '../src/modules/web-sites/services/web-sites.service';
import { readPhotoFolder } from './lib/cr-producciones-fotos';
import * as images from './lib/cr-producciones-imagenes';
import { buildCrSite, CR_ALTS, CR_SITE, type CrImages } from './lib/cr-producciones-sitio';
import { assertScriptCanRun } from './lib/guard-production';

/**
 * Crea el sitio web de CR Producciones con el módulo «Sitios web»: cinco
 * páginas (Inicio, Academia con la ficha de inscripción que llega a
 * Academia → Inscripciones, Certámenes, Nosotros y Contacto), tema negro y
 * oro, y las fotos que la productora ya publicó en sus sitios de Aether. El
 * contenido vive en `scripts/lib/cr-producciones-sitio.ts` y las fotos en
 * `scripts/lib/cr-producciones-imagenes.ts`.
 *
 * Usa los mismos servicios que el panel (crear, biblioteca de imágenes,
 * guardar, ajustes y publicar), así que pasa por las mismas reglas: imágenes
 * de la biblioteca del sitio, lista «qué le falta» revisada en el servidor y
 * dominio predeterminado de la empresa si lo tiene. Lo deja en borrador;
 * `--publicar` lo publica. Publicar la ficha de inscripción equivale a crear
 * inscripciones en la academia: quien lo corre debe poder hacerlo (Dueño).
 *
 * Simulación por defecto: baja y procesa las fotos, arma el sitio y lo revisa
 * con la lista «qué le falta», sin escribir nada. La `DATABASE_URL` local es
 * la de PRODUCCIÓN (CLAUDE.md §5): escribir exige `--commit`. Es aditivo:
 * crea un sitio y su biblioteca; si la empresa ya tiene un sitio con ese
 * nombre, se detiene. Si algo falla antes de terminar, borra lo que alcanzó a
 * crear.
 *
 * Uso (correr con `--conditions=react-server`: los servicios son solo de servidor):
 *   npx tsx --conditions=react-server scripts/crear-sitio-cr-producciones.ts
 *   npx tsx --conditions=react-server scripts/crear-sitio-cr-producciones.ts --commit
 *   npx tsx --conditions=react-server scripts/crear-sitio-cr-producciones.ts --commit --publicar
 *   (--empresa "<RUT o razón social>" si la búsqueda por «CR Producciones» no da con una sola)
 *   (--fotos <carpeta> suma una galería con fotos propias de la productora,
 *    descritas en <carpeta>/fotos.json; ver `scripts/lib/cr-producciones-fotos.ts`)
 */

const SCRIPT = 'crear-sitio-cr-producciones';
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;

function arg(name: string): string | null {
  const args = process.argv.slice(2);
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1] ?? null) : null;
}

/** Baja un archivo de origen; solo PNG, JPG o WEBP (por su firma) y sin seguir redirecciones. */
async function download(url: string): Promise<Buffer> {
  const response = await fetch(url, { redirect: 'error' });
  if (!response.ok) throw new Error(`No se pudo bajar ${url} (HTTP ${response.status})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > MAX_SOURCE_BYTES) throw new Error(`${url} pesa más de 8 MB`);
  if (!sniffImageType(new Uint8Array(bytes))) throw new Error(`${url} no es una imagen PNG, JPG ni WEBP`);
  return bytes;
}

/** Nombre de archivo legible para la biblioteca: «Tanuki Restobar» → `tanuki-restobar`. */
function fileSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

interface PreparedFile {
  fileName: string;
  alt: string;
  image: images.ProcessedImage;
}

type Slot = Exclude<keyof CrImages, 'sponsors' | 'photos'> | 'og' | 'favicon';

type PreparedPhoto = PreparedFile & { caption: string };

async function prepareFiles(
  photoFolder: string | null,
): Promise<{ slots: Record<Slot, PreparedFile>; sponsors: Array<PreparedFile & { name: string }>; photos: PreparedPhoto[] }> {
  const [director, logo, winnerTemuco, winnerLoncoche, missUniverse, spring] = await Promise.all([
    download(images.CR_SOURCES.director),
    download(images.CR_SOURCES.logo),
    download(images.CR_SOURCES.winnerTemuco),
    download(images.CR_SOURCES.winnerLoncoche),
    download(images.CR_SOURCES.missUniverse),
    download(images.CR_SOURCES.spring),
  ]);
  const slots: Record<Slot, PreparedFile> = {
    logo: { fileName: 'cr-producciones-logo.png', alt: CR_ALTS.logo, image: await images.trimmedLogo(logo) },
    logoBadge: { fileName: 'cr-producciones-logo-circulo.png', alt: CR_ALTS.logoBadge, image: await images.logoBadge(logo) },
    director: { fileName: 'carolina-riffo.jpg', alt: CR_ALTS.director, image: await images.directorWide(director) },
    directorClose: { fileName: 'carolina-riffo-cerca.jpg', alt: CR_ALTS.directorClose, image: await images.directorClose(director) },
    winnerTemuco: { fileName: 'krishna-sandoval-miss-universo-temuco-2026.jpg', alt: CR_ALTS.winnerTemuco, image: await images.portrait(winnerTemuco) },
    winnerLoncoche: { fileName: 'victoria-jimenez-miss-universo-loncoche-2026.jpg', alt: CR_ALTS.winnerLoncoche, image: await images.portrait(winnerLoncoche) },
    missUniverse: { fileName: 'miss-universe-temuco.jpg', alt: CR_ALTS.missUniverse, image: await images.logoOnDark(missUniverse) },
    spring: { fileName: 'fiesta-primavera-verano-temuco.jpg', alt: CR_ALTS.spring, image: await images.fitWithBlur(spring) },
    logoTile: { fileName: 'cr-producciones-logo-cuadrado.jpg', alt: CR_ALTS.logoTile, image: await images.logoOnDark(logo, 1200, 1200) },
    og: { fileName: 'cr-producciones-compartir.jpg', alt: 'CR Producciones', image: await images.shareImage(logo, director) },
    favicon: { fileName: 'cr-producciones-icono.png', alt: 'CR Producciones', image: await images.logoBadge(logo, 192) },
  };
  // Un auspiciador que ya no esté publicado se omite: no detiene el sitio.
  const sponsors: Array<PreparedFile & { name: string }> = [];
  for (const sponsor of images.CR_SPONSOR_SOURCES) {
    try {
      const image = await images.sponsorLogo(await download(sponsor.url));
      sponsors.push({ name: sponsor.name, fileName: `auspiciador-${fileSlug(sponsor.name)}.png`, alt: sponsor.name, image });
    } catch (error) {
      console.warn(`  · Logo de ${sponsor.name}: ${error instanceof Error ? error.message : String(error)} (se omite).`);
    }
  }
  // Fotos propias (--fotos): un error aquí SÍ detiene el script, porque quien las eligió espera verlas.
  const photos: PreparedPhoto[] = [];
  if (photoFolder) {
    for (const [index, photo] of (await readPhotoFolder(photoFolder)).entries())
      photos.push({ fileName: `momento-${index + 1}-${fileSlug(photo.descripcion).slice(0, 60).replace(/-$/, '')}.jpg`, alt: photo.descripcion, caption: photo.pie, image: await images.galleryPhoto(photo.bytes) });
  }
  return { slots, sponsors, photos };
}

function siteImages(
  urls: Record<Slot, string>,
  sponsors: Array<{ name: string; url: string }>,
  photos: Array<{ url: string; alt: string; caption: string }>,
): CrImages {
  return {
    logo: urls.logo,
    logoBadge: urls.logoBadge,
    director: urls.director,
    directorClose: urls.directorClose,
    winnerTemuco: urls.winnerTemuco,
    winnerLoncoche: urls.winnerLoncoche,
    missUniverse: urls.missUniverse,
    spring: urls.spring,
    logoTile: urls.logoTile,
    sponsors,
    photos,
  };
}

async function main() {
  assertScriptCanRun(SCRIPT);
  const commit = process.argv.includes('--commit');
  const publish = process.argv.includes('--publicar');
  const search = arg('--empresa')?.trim() || 'CR Producciones';

  const companies = await prisma.company.findMany({
    where: { OR: [{ rut: search }, { businessName: { contains: search, mode: 'insensitive' } }] },
    select: { id: true, businessName: true, rut: true, status: true, features: true },
  });
  if (companies.length !== 1) {
    console.error(
      companies.length === 0
        ? `No hay ninguna empresa que coincida con «${search}». Usa --empresa con el RUT exacto o parte de la razón social.`
        : `«${search}» coincide con ${companies.length} empresas; usa el RUT exacto:\n${companies.map((c) => `  - ${c.businessName} (${c.rut})`).join('\n')}`,
    );
    process.exit(1);
  }
  const company = companies[0]!;
  console.log(`Empresa: ${company.businessName} (${company.rut}) · estado ${company.status}`);
  // Las fotos de origen son de CR Producciones: no se copian a la biblioteca de otra empresa.
  if (company.id !== images.CR_SOURCE_COMPANY_ID) {
    console.error(`Las fotos de origen pertenecen a la empresa ${images.CR_SOURCE_COMPANY_ID}, no a ${company.businessName}. Este script solo arma el sitio de CR Producciones.`);
    process.exit(1);
  }
  const features = toFeatureFlags(company.features);
  if (!features.hasWebSites) console.warn('  ! La empresa no tiene el módulo «Sitios web»: el sitio no se verá hasta activarlo desde la Supersuite.');
  if (!features.hasAcademy) console.warn('  ! Sin el módulo «Academia» las inscripciones quedan solo en la bandeja del sitio, no en Academia → Inscripciones.');

  const existing = await prisma.webSite.findFirst({
    where: { companyId: company.id, name: CR_SITE.name, status: { not: 'ARCHIVED' } },
    select: { id: true, slug: true },
  });
  if (existing) {
    console.error(`La empresa ya tiene el sitio «${CR_SITE.name}» (/web/${existing.slug}). No se crea otro: edítalo desde el panel.`);
    process.exit(1);
  }

  const academyGroups = (
    await prisma.academyGroup.findMany({ where: { companyId: company.id, isActive: true }, select: { name: true }, orderBy: { name: 'asc' } })
  ).map((group) => group.name);
  console.log(`Grupos activos de la academia: ${academyGroups.length ? academyGroups.join(', ') : 'ninguno (la ficha no pregunta por grupo)'}`);

  console.log('Bajando y preparando las fotos publicadas por la productora…');
  const photoFolder = arg('--fotos')?.trim() || null;
  const { slots, sponsors, photos } = await prepareFiles(photoFolder);
  if (photoFolder) console.log(`Fotos propias de ${photoFolder}: ${photos.length}`);
  for (const file of [...Object.values(slots), ...sponsors, ...photos])
    console.log(`  · ${file.fileName} (${file.image.width}×${file.image.height}, ${Math.round(file.image.bytes.byteLength / 1024)} KB)`);

  // Revisión completa antes de escribir nada: mismo esquema y misma lista «qué le falta» que el panel.
  const placeholder = (file: PreparedFile) => `https://ejemplo.public.blob.vercel-storage.com/web-sites/${company.id}/simulacion/${file.fileName}`;
  const draftUrls = Object.fromEntries(Object.entries(slots).map(([slot, file]) => [slot, placeholder(file)])) as Record<Slot, string>;
  const draft = buildCrSite(
    siteImages(
      draftUrls,
      sponsors.map((s) => ({ name: s.name, url: placeholder(s) })),
      photos.map((photo) => ({ url: placeholder(photo), alt: photo.alt, caption: photo.caption })),
    ),
    { academyGroups },
  );
  const report = evaluateReadiness({
    kind: 'CORPORATE',
    mode: 'GUIDED',
    seoTitle: CR_SITE.seoTitle,
    seoDescription: CR_SITE.seoDescription,
    logoUrl: draftUrls.logo,
    theme: draft.theme,
    document: draft.document,
    features,
  });
  console.log(`Páginas: ${draft.document.pages.map((page) => page.title).join(' · ')}`);
  console.log(`Lista «qué le falta»: ${report.score}/100${report.canPublish ? ', se puede publicar' : ''}`);
  for (const pending of report.items.filter((entry) => !entry.ok)) console.log(`  ${pending.required ? '✗' : '·'} ${pending.label}: ${pending.hint}`);
  if (!report.canPublish) {
    console.error('El sitio no pasa la lista «qué le falta»: no se escribió nada.');
    process.exit(1);
  }

  if (!commit) {
    console.log(`\nSIMULACIÓN: no se escribió nada. Repite con --commit para crear el sitio${publish ? ' (y --publicar para publicarlo)' : ''}.`);
    return;
  }

  const created = await createWebSite(company.id, { name: `script:${SCRIPT}` }, { name: CR_SITE.name, kind: 'CORPORATE', mode: 'GUIDED' });
  const uploaded: string[] = [];
  try {
    const upload = async (file: PreparedFile): Promise<string> => {
      await assertCanAddAsset(company.id, created.id, file.image.bytes.byteLength);
      const type = sniffImageType(new Uint8Array(file.image.bytes));
      if (!type) throw new Error(`${file.fileName} no quedó como PNG, JPG ni WEBP`);
      const blob = await put(`web-sites/${company.id}/${created.id}/${randomUUID()}.${SNIFFED_IMAGE_EXTENSION[type]}`, file.image.bytes, {
        access: 'public',
        contentType: type,
        addRandomSuffix: false,
      });
      uploaded.push(blob.url);
      await registerAsset(company.id, created.id, { url: blob.url, fileName: file.fileName, mimeType: type, sizeBytes: file.image.bytes.byteLength, alt: file.alt });
      return blob.url;
    };
    const urls = {} as Record<Slot, string>;
    for (const [slot, file] of Object.entries(slots) as Array<[Slot, PreparedFile]>) urls[slot] = await upload(file);
    const sponsorUrls: Array<{ name: string; url: string }> = [];
    for (const sponsor of sponsors) sponsorUrls.push({ name: sponsor.name, url: await upload(sponsor) });
    const photoUrls: Array<{ url: string; alt: string; caption: string }> = [];
    for (const photo of photos) photoUrls.push({ url: await upload(photo), alt: photo.alt, caption: photo.caption });

    const site = buildCrSite(siteImages(urls, sponsorUrls, photoUrls), { academyGroups });
    await saveWebSiteContent(company.id, created.id, { document: site.document, theme: site.theme });
    await updateWebSiteSettings(company.id, created.id, {
      name: CR_SITE.name,
      slug: created.slug,
      seoTitle: CR_SITE.seoTitle,
      seoDescription: CR_SITE.seoDescription,
      indexable: true,
      logoUrl: urls.logo,
      ogImageUrl: urls.og,
      faviconUrl: urls.favicon,
      contactId: null,
    });
  } catch (error) {
    console.error('Falló antes de terminar: se borra lo creado.');
    try {
      const removed = await deleteWebSite(company.id, created.id);
      await releaseDomain(company.id, removed.domain);
    } catch (cleanup) {
      console.error(`  ! No se pudo borrar el sitio a medio crear (${created.id}): elimínalo desde el panel. ${cleanup instanceof Error ? cleanup.message : ''}`);
    }
    if (uploaded.length) await del(uploaded).catch(() => console.error(`  ! Quedaron ${uploaded.length} archivo(s) sin borrar en web-sites/${company.id}/${created.id}/.`));
    throw error;
  }

  await prisma.auditLog.create({
    data: {
      companyId: company.id,
      userEmail: `script:${SCRIPT}`,
      action: 'CREATE',
      entity: 'WebSite',
      entityId: created.id,
      metadata: { name: CR_SITE.name, kind: 'CORPORATE', mode: 'GUIDED', slug: created.slug, images: uploaded.length },
    },
  });
  console.log(`\nSitio creado en borrador: ${created.id}`);

  if (publish) {
    try {
      const published = await publishWebSite(company.id, created.id, features);
      await prisma.auditLog.create({
        data: {
          companyId: company.id,
          userEmail: `script:${SCRIPT}`,
          action: 'UPDATE',
          entity: 'WebSite',
          entityId: created.id,
          metadata: { event: 'publish', score: published.report.score },
        },
      });
      console.log('Sitio publicado.');
    } catch (error) {
      // El sitio quedó completo: se publica desde el panel una vez resuelto el motivo.
      console.error(`No se pudo publicar (el sitio quedó en borrador): ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    }
  }

  const domain = (await prisma.webSite.findFirst({ where: { id: created.id, companyId: company.id }, select: { customDomain: true } }))?.customDomain;
  console.log(`Panel: /dashboard/web-sites/${created.id} · Público: /web/${created.slug}${domain ? ` · ${domain}` : ''}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
 * Academia → Inscripciones, Certámenes, Nosotros y Contacto), estilo «Gala»
 * en negro y oro, las fotos que la productora ya publicó en sus sitios de
 * Aether y las ilustraciones 3D hechas para este sitio. El contenido vive en
 * `scripts/lib/cr-producciones-sitio.ts` y las imágenes en
 * `scripts/lib/cr-producciones-imagenes.ts`.
 *
 * El sitio usa los diseños de la familia «Gala» e ilustraciones que viajan con
 * el código (`public/branding/sitios/cr-producciones/`): publicar este
 * contenido exige que esa versión YA esté desplegada. Con una anterior, un
 * diseño que no existe vuelve al de fábrica al guardar y esas imágenes no se
 * ven.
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
 * la de PRODUCCIÓN (CLAUDE.md §5): escribir exige `--commit`. Sin
 * `--actualizar` es aditivo: crea un sitio y su biblioteca; si la empresa ya
 * tiene un sitio con ese nombre, se detiene. Si algo falla antes de terminar,
 * borra lo que alcanzó a crear.
 *
 * `--actualizar` reemplaza el BORRADOR del sitio que ya existe con esta
 * versión (el público sigue viendo lo publicado hasta `--publicar`). Antes de
 * escribir guarda en `respaldo-sitio-cr-producciones-<fecha>.json` (carpeta
 * actual) el borrador, el tema y los ajustes anteriores; conserva nombre,
 * dirección, cliente e indexación; reutiliza las imágenes de la biblioteca
 * por nombre de archivo (una imagen que cambia necesita un nombre nuevo) y
 * solo sube las que faltan. Si algo falla, devuelve el borrador y el tema
 * anteriores y borra lo que alcanzó a subir.
 *
 * Uso (correr con `--conditions=react-server`: los servicios son solo de servidor):
 *   npx tsx --conditions=react-server scripts/crear-sitio-cr-producciones.ts
 *   npx tsx --conditions=react-server scripts/crear-sitio-cr-producciones.ts --commit
 *   npx tsx --conditions=react-server scripts/crear-sitio-cr-producciones.ts --commit --publicar
 *   npx tsx --conditions=react-server scripts/crear-sitio-cr-producciones.ts --actualizar --commit [--publicar]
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

type Slot = Exclude<keyof CrImages, 'photos' | 'municipality'> | 'og' | 'favicon';

type PreparedPhoto = PreparedFile & { caption: string };

async function prepareFiles(
  photoFolder: string | null,
): Promise<{ slots: Record<Slot, PreparedFile>; municipality: PreparedFile | null; photos: PreparedPhoto[] }> {
  const [director, logo, winnerTemuco, winnerLoncoche] = await Promise.all([
    download(images.CR_SOURCES.director),
    download(images.CR_SOURCES.logo),
    download(images.CR_SOURCES.winnerTemuco),
    download(images.CR_SOURCES.winnerLoncoche),
  ]);
  const slots: Record<Slot, PreparedFile> = {
    logo: { fileName: 'cr-producciones-logo.png', alt: CR_ALTS.logo, image: await images.trimmedLogo(logo) },
    logoBadge: { fileName: 'cr-producciones-logo-circulo.png', alt: CR_ALTS.logoBadge, image: await images.logoBadge(logo) },
    director: { fileName: 'carolina-riffo-mejor-directora-2026.jpg', alt: CR_ALTS.director, image: await images.directorFull(director) },
    directorClose: { fileName: 'carolina-riffo-cerca.jpg', alt: CR_ALTS.directorClose, image: await images.directorClose(director) },
    winnerTemuco: { fileName: 'krishna-sandoval-miss-universo-temuco-2026.jpg', alt: CR_ALTS.winnerTemuco, image: await images.portrait(winnerTemuco) },
    winnerLoncoche: { fileName: 'victoria-jimenez-miss-universo-loncoche-2026.jpg', alt: CR_ALTS.winnerLoncoche, image: await images.portrait(winnerLoncoche) },
    spring: { fileName: 'fiesta-primavera-verano-afiche.jpg', alt: CR_ALTS.spring, image: await images.artwork('spring') },
    runway: { fileName: 'ilustracion-pasarela-de-luz.jpg', alt: CR_ALTS.runway, image: await images.artwork('runway') },
    runwaySide: { fileName: 'ilustracion-pasarela-de-lado.jpg', alt: CR_ALTS.runwaySide, image: await images.artwork('runwaySide') },
    star: { fileName: 'ilustracion-pasarela-de-estrellas.jpg', alt: CR_ALTS.star, image: await images.artwork('star') },
    crown: { fileName: 'ilustracion-corona-de-cerca.jpg', alt: CR_ALTS.crown, image: await images.artwork('crown') },
    crownStage: { fileName: 'ilustracion-corona-en-escenario.jpg', alt: CR_ALTS.crownStage, image: await images.artwork('crownStage') },
    petals: { fileName: 'ilustracion-corona-entre-petalos.jpg', alt: CR_ALTS.petals, image: await images.artwork('petals') },
    og: { fileName: 'cr-producciones-compartir-corona.jpg', alt: 'CR Producciones', image: await images.artwork('share') },
    favicon: { fileName: 'cr-producciones-icono.png', alt: 'CR Producciones', image: await images.logoBadge(logo, 192) },
  };
  // El logo de la municipalidad (coorganizadora de la fiesta) es opcional: si ya no está publicado, la sección «Organizan» no aparece.
  let municipality: PreparedFile | null = null;
  try {
    municipality = { fileName: 'municipalidad-de-temuco.png', alt: 'Ilustre Municipalidad de Temuco', image: await images.sponsorLogo(await download(images.CR_SOURCES.municipality)) };
  } catch (error) {
    console.warn(`  · Logo de la Municipalidad de Temuco: ${error instanceof Error ? error.message : String(error)} (se omite).`);
  }
  // Fotos propias (--fotos): un error aquí SÍ detiene el script, porque quien las eligió espera verlas.
  const photos: PreparedPhoto[] = [];
  if (photoFolder) {
    for (const [index, photo] of (await readPhotoFolder(photoFolder)).entries())
      photos.push({ fileName: `momento-${index + 1}-${fileSlug(photo.descripcion).slice(0, 60).replace(/-$/, '')}.jpg`, alt: photo.descripcion, caption: photo.pie, image: await images.galleryPhoto(photo.bytes) });
  }
  return { slots, municipality, photos };
}

function siteImages(
  urls: Record<Slot, string>,
  municipality: string | null,
  photos: Array<{ url: string; alt: string; caption: string }>,
): CrImages {
  return {
    logo: urls.logo,
    logoBadge: urls.logoBadge,
    director: urls.director,
    directorClose: urls.directorClose,
    winnerTemuco: urls.winnerTemuco,
    winnerLoncoche: urls.winnerLoncoche,
    spring: urls.spring,
    runway: urls.runway,
    runwaySide: urls.runwaySide,
    star: urls.star,
    crown: urls.crown,
    crownStage: urls.crownStage,
    petals: urls.petals,
    ...(municipality ? { municipality } : {}),
    photos,
  };
}

async function main() {
  assertScriptCanRun(SCRIPT);
  const commit = process.argv.includes('--commit');
  const publish = process.argv.includes('--publicar');
  const updating = process.argv.includes('--actualizar');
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

  const matches = await prisma.webSite.findMany({
    where: { companyId: company.id, name: CR_SITE.name, status: { not: 'ARCHIVED' } },
    select: {
      id: true,
      slug: true,
      name: true,
      mode: true,
      status: true,
      contactId: true,
      indexable: true,
      seoTitle: true,
      seoDescription: true,
      logoUrl: true,
      ogImageUrl: true,
      faviconUrl: true,
      theme: true,
      draftBlocks: true,
    },
  });
  if (matches.length > 1) {
    console.error(`La empresa tiene ${matches.length} sitios llamados «${CR_SITE.name}» (${matches.map((m) => `/web/${m.slug}`).join(', ')}). Archiva los que sobran desde el panel.`);
    process.exit(1);
  }
  const existing = matches[0] ?? null;
  if (existing && !updating) {
    console.error(`La empresa ya tiene el sitio «${CR_SITE.name}» (/web/${existing.slug}). Para reemplazar su borrador con esta versión, repite con --actualizar.`);
    process.exit(1);
  }
  if (!existing && updating) {
    console.error(`--actualizar: la empresa no tiene un sitio «${CR_SITE.name}». Quita --actualizar para crearlo.`);
    process.exit(1);
  }
  if (existing && existing.mode !== 'GUIDED') {
    console.error(`El sitio «${CR_SITE.name}» está en modo HTML propio: no se reemplaza con secciones guiadas.`);
    process.exit(1);
  }
  if (existing) console.log(`Se actualizará el borrador de /web/${existing.slug} (estado ${existing.status}).`);

  const academyGroups = (
    await prisma.academyGroup.findMany({ where: { companyId: company.id, isActive: true }, select: { name: true }, orderBy: { name: 'asc' } })
  ).map((group) => group.name);
  console.log(`Grupos activos de la academia: ${academyGroups.length ? academyGroups.join(', ') : 'ninguno (la ficha no pregunta por grupo)'}`);

  console.log('Bajando y preparando las fotos publicadas por la productora…');
  const photoFolder = arg('--fotos')?.trim() || null;
  const { slots, municipality, photos } = await prepareFiles(photoFolder);
  if (photoFolder) console.log(`Fotos propias de ${photoFolder}: ${photos.length}`);
  for (const file of [...Object.values(slots), ...(municipality ? [municipality] : []), ...photos])
    console.log(`  · ${file.fileName} (${file.image.width}×${file.image.height}, ${Math.round(file.image.bytes.byteLength / 1024)} KB)`);

  // Revisión completa antes de escribir nada: mismo esquema y misma lista «qué le falta» que el panel.
  const placeholder = (file: PreparedFile) => file.image.url ?? `https://ejemplo.public.blob.vercel-storage.com/web-sites/${company.id}/simulacion/${file.fileName}`;
  const draftUrls = Object.fromEntries(Object.entries(slots).map(([slot, file]) => [slot, placeholder(file)])) as Record<Slot, string>;
  const draft = buildCrSite(
    siteImages(
      draftUrls,
      municipality ? placeholder(municipality) : null,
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
    console.log(
      `\nSIMULACIÓN: no se escribió nada. Repite con --commit para ${existing ? 'actualizar el borrador' : 'crear el sitio'}${publish ? ' (y --publicar para publicarlo)' : ''}.`,
    );
    return;
  }

  // Respaldo local ANTES de escribir: con él se puede volver a la versión anterior.
  if (existing) {
    const backupPath = resolve(process.cwd(), `respaldo-sitio-cr-producciones-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(backupPath, JSON.stringify({ savedAt: new Date().toISOString(), site: existing }, null, 2));
    console.log(`Respaldo del borrador anterior: ${backupPath}`);
  }

  const created = existing
    ? { id: existing.id, slug: existing.slug }
    : await createWebSite(company.id, { name: `script:${SCRIPT}` }, { name: CR_SITE.name, kind: 'CORPORATE', mode: 'GUIDED' });
  // En una actualización, lo que ya está en la biblioteca del sitio se reutiliza por nombre de archivo (el más reciente).
  const library = new Map<string, string>();
  if (existing) {
    const assets = await prisma.webSiteAsset.findMany({
      where: { companyId: company.id, siteId: existing.id },
      select: { url: true, fileName: true },
      orderBy: { createdAt: 'desc' },
    });
    for (const asset of assets) if (!library.has(asset.fileName)) library.set(asset.fileName, asset.url);
  }
  const uploaded: string[] = [];
  const registered: string[] = [];
  let reused = 0;
  let contentSaved = false;
  try {
    const upload = async (file: PreparedFile): Promise<string> => {
      const known = library.get(file.fileName);
      if (known) {
        reused += 1;
        return known;
      }
      await assertCanAddAsset(company.id, created.id, file.image.bytes.byteLength);
      const type = sniffImageType(new Uint8Array(file.image.bytes));
      if (!type) throw new Error(`${file.fileName} no quedó como PNG, JPG ni WEBP`);
      let url = file.image.url;
      if (!url) {
        const blob = await put(`web-sites/${company.id}/${created.id}/${randomUUID()}.${SNIFFED_IMAGE_EXTENSION[type]}`, file.image.bytes, {
          access: 'public',
          contentType: type,
          addRandomSuffix: false,
        });
        url = blob.url;
        uploaded.push(url);
      }
      // Las que viajan con el código también se anotan: así se pueden elegir desde el editor.
      registered.push(url);
      await registerAsset(company.id, created.id, { url, fileName: file.fileName, mimeType: type, sizeBytes: file.image.bytes.byteLength, alt: file.alt });
      return url;
    };
    const urls = {} as Record<Slot, string>;
    for (const [slot, file] of Object.entries(slots) as Array<[Slot, PreparedFile]>) urls[slot] = await upload(file);
    const municipalityUrl = municipality ? await upload(municipality) : null;
    const photoUrls: Array<{ url: string; alt: string; caption: string }> = [];
    for (const photo of photos) photoUrls.push({ url: await upload(photo), alt: photo.alt, caption: photo.caption });

    const site = buildCrSite(siteImages(urls, municipalityUrl, photoUrls), { academyGroups });
    await saveWebSiteContent(company.id, created.id, { document: site.document, theme: site.theme });
    contentSaved = true;
    await updateWebSiteSettings(company.id, created.id, {
      name: CR_SITE.name,
      slug: created.slug,
      seoTitle: CR_SITE.seoTitle,
      seoDescription: CR_SITE.seoDescription,
      // Al actualizar se respeta lo que la productora haya decidido en el panel.
      indexable: existing ? existing.indexable : true,
      logoUrl: urls.logo,
      ogImageUrl: urls.og,
      faviconUrl: urls.favicon,
      contactId: existing ? existing.contactId : null,
    });
  } catch (error) {
    if (existing) {
      console.error('Falló antes de terminar: se devuelve el borrador anterior y se borra lo que alcanzó a subir.');
      if (contentSaved)
        await prisma.webSite
          .updateMany({ where: { id: existing.id, companyId: company.id }, data: { draftBlocks: existing.draftBlocks ?? [], theme: existing.theme ?? {} } })
          .catch(() => console.error('  ! No se pudo devolver el borrador anterior: restáuralo con el archivo de respaldo.'));
      if (registered.length)
        await prisma.webSiteAsset.deleteMany({ where: { companyId: company.id, siteId: existing.id, url: { in: registered } } }).catch(() => undefined);
      if (uploaded.length) await del(uploaded).catch(() => console.error(`  ! Quedaron ${uploaded.length} archivo(s) sin borrar en web-sites/${company.id}/${existing.id}/.`));
      throw error;
    }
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
      action: existing ? 'UPDATE' : 'CREATE',
      entity: 'WebSite',
      entityId: created.id,
      metadata: existing
        ? { event: 'script_update', name: CR_SITE.name, slug: created.slug, imagesUploaded: uploaded.length, imagesReused: reused }
        : { name: CR_SITE.name, kind: 'CORPORATE', mode: 'GUIDED', slug: created.slug, images: uploaded.length },
    },
  });
  console.log(
    existing
      ? `\nBorrador actualizado: ${created.id} (${uploaded.length} imagen(es) nueva(s), ${reused} reutilizada(s)).${publish ? '' : ' El público sigue viendo lo publicado hasta publicar.'}`
      : `\nSitio creado en borrador: ${created.id}`,
  );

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

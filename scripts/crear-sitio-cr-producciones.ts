import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { formatRut, validateRut } from '../src/lib/chile/rut';
import { getAppUrl } from '../src/lib/email/mailer';
import { prisma } from '../src/lib/prisma';
import { del, put } from '../src/lib/storage/blob';
import { SNIFFED_IMAGE_EXTENSION, sniffImageType, type SniffedImageType } from '../src/lib/security/file-signature';
import { evaluateReadiness } from '../src/lib/web-sites/readiness';
import { siteSlugProblem, whatsappHref } from '../src/lib/web-sites/urls';
import { createWebSiteSchema, saveWebSiteContentSchema, webSiteSettingsSchema } from '../src/modules/web-sites/schema';
import {
  MAX_ASSET_BYTES,
  assertCanAddAsset,
  createWebSite,
  publishWebSite,
  registerAsset,
  saveWebSiteContent,
  updateWebSiteSettings,
} from '../src/modules/web-sites/services/web-sites.service';
import { assertScriptCanRun } from './lib/guard-production';
import { buildCrSite, CR_CHECKS, CR_PHOTOS, CR_SITE, crSlotFromFile, type CrPhotoSlot } from './lib/cr-producciones-sitio';

/**
 * Crea el sitio web de CR Producciones en su propio módulo «Sitios web» (modo
 * guiado, 6 páginas: Inicio, Academia, Certámenes, Producciones, Nosotros y
 * Contacto), con la ficha de inscripción conectada a «Academia →
 * Inscripciones» y el formulario de cotización al CRM (o a la bandeja si la
 * empresa no tiene el embudo). El contenido vive en
 * `scripts/lib/cr-producciones-sitio.ts`.
 *
 * Fotos: `--fotos <carpeta>` sube a la biblioteca del sitio cada archivo cuyo
 * nombre coincide con una foto del sitio (`CR_PHOTOS`, sin importar la
 * extensión), por el mismo camino que el editor: tipo por firma binaria, 4 MB
 * como máximo y carpeta `web-sites/{empresa}/{sitio}/`. La foto que falte deja
 * su sección sin imagen. Las fotos no van en el repositorio (son de terceros):
 * `cr-producciones-fotos/`, en la raíz del proyecto, está en `.gitignore`.
 *
 * Datos de contacto: correo y teléfono salen de la ficha de la empresa; la
 * dirección, solo con `--con-direccion` (la de la ficha puede ser la
 * tributaria). El WhatsApp es el del micrositio, o el de `--whatsapp`.
 *
 * Simulación por defecto. La `DATABASE_URL` local es la de PRODUCCIÓN
 * (CLAUDE.md §5): escribir exige `--commit`. Es aditivo: crea un sitio y no
 * toca nada más; si la empresa ya tiene un sitio con ese nombre, se detiene,
 * salvo que se pida otra dirección con `--direccion <slug>`: entonces crea un
 * sitio APARTE en `/web/<slug>` y no toca el existente (si esa dirección ya
 * está ocupada, se detiene en vez de inventar otra).
 * Queda como borrador para revisarlo en el panel; `--publicar` lo publica
 * (pasando la misma lista «Qué le falta» que exige el panel).
 *
 * Uso (`--conditions=react-server` permite importar los servicios `server-only`):
 *   npx tsx --conditions=react-server scripts/crear-sitio-cr-producciones.ts --fotos ./cr-producciones-fotos
 *   npx tsx --conditions=react-server scripts/crear-sitio-cr-producciones.ts --fotos ./cr-producciones-fotos --commit
 *   npx tsx --conditions=react-server scripts/crear-sitio-cr-producciones.ts --fotos ./cr-producciones-fotos --direccion cr-producciones-nuevo --commit
 *   npx tsx --conditions=react-server scripts/crear-sitio-cr-producciones.ts --empresa "76.123.456-7" --fotos ./fotos --commit --publicar
 */

const SCRIPT = 'crear-sitio-cr-producciones';
const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif|svg|heic|avif)$/i;

function arg(name: string): string | null {
  const args = process.argv.slice(2);
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1] ?? null) : null;
}

interface PhotoFile {
  slot: CrPhotoSlot;
  file: string;
  bytes: Buffer;
  type: SniffedImageType;
}

async function readPhotos(folder: string): Promise<PhotoFile[]> {
  const entries = (await readdir(folder, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'es'));
  const photos = new Map<CrPhotoSlot, PhotoFile>();
  for (const file of entries) {
    const slot = crSlotFromFile(file);
    if (!slot) {
      // El LEEME y otros archivos que no son fotos se ignoran sin aviso.
      if (IMAGE_EXTENSIONS.test(file)) console.warn(`  · ${file}: no corresponde a ninguna foto del sitio (se omite).`);
      continue;
    }
    if (photos.has(slot)) {
      console.warn(`  · ${file}: ya hay otro archivo para «${slot}» (${photos.get(slot)?.file}); se omite.`);
      continue;
    }
    const bytes = await readFile(path.join(folder, file));
    const type = sniffImageType(new Uint8Array(bytes));
    if (!type) {
      console.warn(`  · ${file}: no es JPG, PNG ni WEBP (se omite).`);
      continue;
    }
    if (bytes.byteLength > MAX_ASSET_BYTES) {
      console.warn(`  · ${file}: pesa más de ${MAX_ASSET_BYTES / (1024 * 1024)} MB (se omite; comprímela).`);
      continue;
    }
    photos.set(slot, { slot, file, bytes, type });
  }
  return CR_PHOTOS.flatMap((photo) => photos.get(photo.slot) ?? []);
}

async function main() {
  assertScriptCanRun(SCRIPT);
  const commit = process.argv.includes('--commit');
  const publish = process.argv.includes('--publicar');
  const withAddress = process.argv.includes('--con-direccion');
  const search = arg('--empresa')?.trim() || 'CR Producciones';
  const photosFolder = arg('--fotos');
  const whatsapp = arg('--whatsapp')?.trim() || CR_SITE.whatsapp;
  // --direccion: sitio aparte en otra dirección pública, aunque ya exista uno con el mismo nombre.
  const requestedSlug = arg('--direccion')?.trim().toLowerCase() || null;
  const slugProblem = requestedSlug ? siteSlugProblem(requestedSlug) : null;
  if (slugProblem) {
    console.error(`«${requestedSlug}» no sirve como dirección: ${slugProblem}.`);
    process.exit(1);
  }
  if (!whatsappHref(whatsapp)) {
    console.error(`«${whatsapp}» no es un número de WhatsApp válido. Escríbelo con código de país, por ejemplo +56 9 1234 5678.`);
    process.exit(1);
  }

  // El RUT se guarda con puntos y guion (76.123.456-7): se acepta escrito de cualquier forma.
  const ruts = validateRut(search) ? [search, formatRut(search)] : [search];
  const companies = await prisma.company.findMany({
    where: { OR: [{ rut: { in: ruts } }, { businessName: { contains: search, mode: 'insensitive' } }] },
    select: {
      id: true,
      businessName: true,
      rut: true,
      status: true,
      email: true,
      phone: true,
      address: true,
      comuna: true,
      features: { select: { hasWebSites: true, hasAcademy: true, hasSalesPipeline: true, hasTeamTasks: true } },
    },
  });
  if (companies.length !== 1) {
    console.error(
      companies.length === 0
        ? `No hay ninguna empresa que coincida con «${search}». Usa --empresa con el RUT exacto o parte de la razón social.`
        : `«${search}» coincide con ${companies.length} empresas; usa el RUT exacto:\n${companies.map((c) => `  - ${c.businessName} (${c.rut})`).join('\n')}`
    );
    process.exit(1);
  }
  const company = companies[0]!;
  const features = {
    hasAcademy: company.features?.hasAcademy ?? false,
    hasSalesPipeline: company.features?.hasSalesPipeline ?? false,
    hasTeamTasks: company.features?.hasTeamTasks ?? false,
  };
  console.log(`Empresa: ${company.businessName} (${company.rut}) · estado ${company.status}`);
  if (!company.features?.hasWebSites) {
    console.error('La empresa no tiene el módulo «Sitios web» encendido: actívalo desde la Supersuite y vuelve a correr el script.');
    process.exit(1);
  }
  if (!features.hasAcademy) console.warn('  ! Sin el módulo «Academia», las fichas de inscripción quedarán solo en la bandeja del sitio.');

  const existing = await prisma.webSite.findFirst({ where: { companyId: company.id, name: CR_SITE.name }, select: { id: true, slug: true, status: true } });
  if (existing && requestedSlug) {
    console.log(`  · Ya existe «${CR_SITE.name}» (/web/${existing.slug}, ${existing.status}): no se toca; se crea uno aparte en /web/${requestedSlug}.`);
  } else if (existing) {
    console.error(`La empresa ya tiene el sitio «${CR_SITE.name}» (/web/${existing.slug}, ${existing.status}). No se crea otro: edítalo desde el panel, o usa --direccion <otra-direccion> para crear uno aparte.`);
    process.exit(1);
  }
  // La dirección pública /web/<slug> es única entre TODAS las empresas: por eso esta consulta no filtra por empresa.
  const slug = requestedSlug ?? CR_SITE.slug;
  const slugTaken = await prisma.webSite.findFirst({ where: { slug }, select: { id: true } });
  if (slugTaken && requestedSlug) {
    console.error(`La dirección /web/${requestedSlug} ya la usa otro sitio: elige otra con --direccion.`);
    process.exit(1);
  }
  if (slugTaken) console.warn(`  ! La dirección /web/${CR_SITE.slug} ya la usa otro sitio: se arma una a partir del nombre.`);

  // Datos públicos del sitio, solo los que existen.
  const groups = features.hasAcademy
    ? (await prisma.academyGroup.findMany({ where: { companyId: company.id, isActive: true }, select: { name: true }, orderBy: { name: 'asc' } })).map((g) => g.name)
    : [];
  const address = withAddress ? [company.address, company.comuna].filter((part) => part?.trim()).join(', ') : '';
  const contact = { email: company.email, phone: company.phone, address };
  const quotesToCrm = features.hasSalesPipeline;

  const files = photosFolder ? await readPhotos(photosFolder) : [];
  const missing = CR_PHOTOS.filter((photo) => !files.some((file) => file.slot === photo.slot));
  console.log(`Fotos: ${files.length} de ${CR_PHOTOS.length}${missing.length ? ` · faltan: ${missing.map((photo) => photo.file).join(', ')}` : ''}`);
  if (!photosFolder) console.warn('  ! Sin --fotos el sitio queda sin imágenes (se pueden subir después desde el editor).');
  console.log(`Correo: ${contact.email || '—'} · Teléfono: ${contact.phone || '—'} · Dirección: ${address || (withAddress ? '— (la ficha no tiene)' : 'no se publica (usa --con-direccion)')}`);
  console.log(`WhatsApp: ${whatsapp} · Grupos de la ficha: ${groups.length ? groups.join(', ') : 'ninguno (se pregunta qué le interesa)'}`);
  console.log(`Cotizaciones: ${quotesToCrm ? 'abren una oportunidad en el CRM' : 'quedan en la bandeja del sitio (la empresa no tiene el CRM)'}`);

  // Vista previa completa antes de escribir nada: mismo armado y misma lista «Qué le falta» que el panel.
  const sample = (slot: CrPhotoSlot) => `https://x.public.blob.vercel-storage.com/web-sites/${company.id}/vista-previa/${slot}.jpg`;
  const previewPhotos = Object.fromEntries(files.map((file) => [file.slot, sample(file.slot)]));
  const preview = buildCrSite({ photos: previewPhotos, academyGroups: groups, contact, quotesToCrm, whatsapp });
  const report = evaluateReadiness({
    kind: 'CORPORATE',
    mode: 'GUIDED',
    seoTitle: CR_SITE.seoTitle,
    seoDescription: CR_SITE.seoDescription,
    logoUrl: previewPhotos.logo ?? null,
    theme: preview.theme,
    document: preview.document,
    features,
  });
  console.log('\nPáginas:');
  for (const page of preview.document.pages) console.log(`  /${page.slug || ''} ${page.title}: ${page.blocks.map((block) => block.type).join(' → ')}`);
  console.log(`\nLista «Qué le falta»: puntaje ${report.score}${report.canPublish ? ' · se puede publicar' : ' · NO se puede publicar todavía'}`);
  for (const item of report.items.filter((entry) => !entry.ok)) console.log(`  ${item.required ? '✗' : '·'} ${item.label}: ${item.hint}`);
  console.log('\nRevisa antes de publicar:');
  for (const check of CR_CHECKS) console.log(`  - ${check}`);

  if (!commit) {
    console.log(`\nSIMULACIÓN: no se escribió nada. Repite con --commit para crear el sitio${publish ? ' y publicarlo' : ''}.`);
    return;
  }
  if (publish && !report.canPublish) {
    console.error('\nNo se puede publicar: corrige lo marcado con ✗ o corre el script sin --publicar.');
    process.exit(1);
  }

  const site = await createWebSite(
    company.id,
    { name: `Script ${SCRIPT}` },
    createWebSiteSchema.parse({ name: CR_SITE.name, slug: slugTaken ? '' : slug, kind: 'CORPORATE', mode: 'GUIDED' })
  );
  console.log(`\nSitio creado: ${site.id} (/web/${site.slug})`);

  try {
    const urls: Partial<Record<CrPhotoSlot, string>> = {};
    for (const file of files) {
      const info = CR_PHOTOS.find((photo) => photo.slot === file.slot);
      await assertCanAddAsset(company.id, site.id, file.bytes.byteLength);
      const blob = await put(`web-sites/${company.id}/${site.id}/${randomUUID()}.${SNIFFED_IMAGE_EXTENSION[file.type]}`, file.bytes, {
        access: 'public',
        contentType: file.type,
        addRandomSuffix: false,
      });
      try {
        await registerAsset(company.id, site.id, { url: blob.url, fileName: file.file, mimeType: file.type, sizeBytes: file.bytes.byteLength, alt: info?.alt ?? '' });
      } catch (error) {
        // Sin su fila en la biblioteca, el archivo quedaría huérfano.
        await del(blob.url).catch(() => undefined);
        throw error;
      }
      urls[file.slot] = blob.url;
      console.log(`  ✓ ${file.file}`);
    }

    const { document, theme } = buildCrSite({ photos: urls, academyGroups: groups, contact, quotesToCrm, whatsapp });
    await saveWebSiteContent(company.id, site.id, saveWebSiteContentSchema.parse({ document, theme }));
    await updateWebSiteSettings(
      company.id,
      site.id,
      webSiteSettingsSchema.parse({
        name: CR_SITE.name,
        slug: site.slug,
        seoTitle: CR_SITE.seoTitle,
        seoDescription: CR_SITE.seoDescription,
        indexable: true,
        logoUrl: urls.logo ?? '',
        ogImageUrl: urls.compartir ?? '',
        faviconUrl: urls.logo ?? '',
        contactId: null,
      })
    );
    await prisma.auditLog.create({
      data: {
        companyId: company.id,
        userEmail: `script:${SCRIPT}`,
        action: 'CREATE',
        entity: 'WebSite',
        entityId: site.id,
        metadata: { name: CR_SITE.name, slug: site.slug, kind: 'CORPORATE', mode: 'GUIDED', photos: files.length },
      },
    });

    if (publish) {
      const published = await publishWebSite(company.id, site.id, features);
      await prisma.auditLog.create({
        data: { companyId: company.id, userEmail: `script:${SCRIPT}`, action: 'UPDATE', entity: 'WebSite', entityId: site.id, metadata: { event: 'publish', score: published.report.score } },
      });
    }
  } catch (error) {
    console.error(`\nEl sitio quedó creado pero incompleto (${site.id}). Elimínalo en Sitios web (panel) y vuelve a correr el script.`);
    throw error;
  }

  // Sin APP_URL en el .env, getAppUrl() cae en localhost: entonces se muestra la ruta dentro de Aether.
  const appUrl = getAppUrl();
  const link = (route: string) => (appUrl.includes('localhost') ? `${route} (en tu dominio de Aether)` : `${appUrl}${route}`);
  console.log(`\nListo. Vista previa en el panel: ${link(`/dashboard/web-sites/${site.id}`)}`);
  console.log(
    publish
      ? `Publicado en: ${link(`/web/${site.slug}`)}`
      : 'Quedó como BORRADOR: no es público. En el panel, «Vista previa» lo muestra en Escritorio, Tablet y Celular; para publicarlo, «Publicar» → «Publicar ahora».'
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

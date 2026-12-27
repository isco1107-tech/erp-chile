#!/usr/bin/env node
/**
 * Verificador de responsividad del micrositio de certámenes.
 *
 *   npm run verify:responsive                 → todos los casos en todos los dispositivos
 *   npm run verify:responsive -- --only=slash → un solo caso
 *   npm run verify:responsive -- --device=iphone-se
 *   npm run verify:responsive -- --only=normal,festival  (varios casos: sirve para repartirlos)
 *   npm run verify:perf                       → además mide la FLUIDEZ (cuadros por segundo) de la portada
 *
 * Renderiza el sitio real (mismos componentes y estilos que producción, con las
 * fuentes reales) con datos incómodos (`scripts/responsive/fixtures.ts`) en una
 * matriz de pantallas, y falla si algo desborda, se corta o se lee mal.
 * Además deja capturas y un `report.html` (visualizador) en
 * `.vercel/responsive-check/`. No usa base de datos ni red de la app.
 *
 * Regla del proyecto: se corre ANTES de publicar cualquier cambio de diseño en
 * páginas públicas (ver CLAUDE.md).
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const collectProblems = require('./responsive/page-checks.cjs');

const root = process.cwd();
const out = path.join(root, '.vercel', 'responsive-check');
const args = new Map(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });

/** Pantallas que se revisan: teléfonos chicos y grandes, tabletas (vertical/horizontal), notebooks y monitores anchos. */
export const DEVICES = [
  { id: 'galaxy-fold', label: 'Galaxy Fold plegado', width: 280, height: 653, mobile: true },
  { id: 'iphone-se-1', label: 'iPhone SE (1ª gen.)', width: 320, height: 568, mobile: true },
  { id: 'android-chico', label: 'Android chico', width: 360, height: 740, mobile: true },
  { id: 'iphone-se', label: 'iPhone SE', width: 375, height: 667, mobile: true },
  { id: 'iphone-15', label: 'iPhone 15', width: 390, height: 844, mobile: true },
  { id: 'iphone-max', label: 'iPhone Pro Max', width: 430, height: 932, mobile: true },
  { id: 'telefono-horizontal', label: 'Teléfono horizontal', width: 844, height: 390, mobile: true },
  { id: 'ipad-mini', label: 'iPad mini', width: 768, height: 1024, mobile: true },
  { id: 'ipad-pro', label: 'iPad Pro vertical', width: 1024, height: 1366, mobile: true },
  { id: 'notebook', label: 'Notebook', width: 1280, height: 720, mobile: false },
  { id: 'desktop', label: 'Escritorio', width: 1440, height: 900, mobile: false },
  { id: 'full-hd', label: 'Full HD', width: 1920, height: 1080, mobile: false },
  { id: 'ultra-ancho', label: 'Monitor ultra ancho', width: 2560, height: 1080, mobile: false },
];

// 1) Empaqueta los componentes reales (sin Next ni base de datos): uno para Node (lista de casos) y otro para el navegador.
const siteFontNames = [...fs.readFileSync(path.join(root, 'src/components/web-sites/site-fonts.ts'), 'utf8').matchAll(/^\s+([A-Z][A-Za-z_]+),$/gm)].map((m) => m[1]);
const stubs = {
  name: 'stubs',
  setup(build) {
    // next/font/google necesita el compilador de Next: las fuentes reales se cargan abajo con @font-face.
    build.onResolve({ filter: /\/fonts$/ }, (a) => (a.importer.includes('components/public/pageant') ? { path: 'fonts-stub', namespace: 'stub' } : null));
    // Las secciones del estudio visual (constructor de sitios) usan `next/font/google`, que necesita el compilador de Next.
    build.onResolve({ filter: /^next\/font\/google$/ }, () => ({ path: 'next-font-stub', namespace: 'stub' }));
    build.onLoad({ filter: /^fonts-stub$/, namespace: 'stub' }, () => ({ contents: "export const PAGEANT_FONT_CLASSES = '';", loader: 'js' }));
    build.onLoad({ filter: /^next-font-stub$/, namespace: 'stub' }, () => ({
      contents: `const f = () => ({ className: '', variable: '', style: {} });\n${siteFontNames.map((n) => `export const ${n} = f;`).join('\n')}`,
      loader: 'js',
    }));
  },
};
const bundle = path.join(out, 'pageant-entry.cjs');
await esbuild.build({ entryPoints: [path.join(root, 'scripts/responsive/pageant-entry.tsx')], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', packages: 'external', logLevel: 'error', plugins: [stubs] });
const browserBundle = path.join(out, 'pageant-browser.js');
await esbuild.build({
  entryPoints: [path.join(root, 'scripts/responsive/pageant-browser.tsx')],
  outfile: browserBundle,
  bundle: true,
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  minify: true,
  logLevel: 'error',
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY': '""' },
  banner: { js: 'var process={env:{}};' },
  plugins: [stubs],
});
const browserScript = fs.readFileSync(browserBundle, 'utf8');
// Tailwind de las secciones del estudio visual (mismo motor que el build), solo con las clases del renderizador.
const tailwindCss = (await postcss([tailwind({ base: root })]).process(`@import "tailwindcss" source(none);\n@source "${path.join(root, 'src/components/web-sites').replace(/\\/g, '/')}";\n`, { from: path.join(root, 'src/app/pageant-check.css') })).css;
/** Logos de prueba del carrusel de auspiciadores (`https://img.test/logo-N.svg`), sin red. */
const logoSvg = (name) => name.includes('foto-') ? `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1f5a3c"/><stop offset=".6" stop-color="#e9a3c0"/><stop offset="1" stop-color="#e3c46f"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="840" cy="280" r="150" fill="#fff" fill-opacity=".35"/></svg>` : `<svg xmlns="http://www.w3.org/2000/svg" width="${name.endsWith('1.svg') ? 520 : 240}" height="120"><rect width="100%" height="100%" rx="18" fill="#1f5a3c"/><circle cx="60" cy="60" r="34" fill="#e3c46f"/><rect x="110" y="44" width="${name.endsWith('1.svg') ? 380 : 100}" height="32" rx="8" fill="#f6c9da"/></svg>`;
const { FIXTURE_NAMES } = require(bundle);

// 2) Fuentes reales (las mismas que next/font descarga en producción), guardadas en local.
async function loadFonts() {
  const cssPath = path.join(out, 'fonts', 'fonts-v5.css');
  if (fs.existsSync(cssPath)) return fs.readFileSync(cssPath, 'utf8');
  const url = 'https://fonts.googleapis.com/css2?family=Italiana&family=Karla:wght@300;400;500;600;700&family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400;1,500&family=Raleway:wght@400;600&family=Playfair+Display:wght@400;700&family=Unbounded:wght@400&family=Cinzel:wght@400&family=Lora:ital,wght@0,400;1,400&family=Libre+Baskerville:wght@400;700&family=Montserrat:wght@400;500;600;700&family=Abril+Fatface&family=Work+Sans:wght@400;600&family=Merriweather:wght@400&family=Fraunces:wght@400&family=Poppins:wght@400;500;600;700&display=swap';
  const ua = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
  const css = execFileSync('curl', ['-sS', '-m', '30', '-A', ua, url], { encoding: 'utf8' });
  let result = '';
  let n = 0;
  for (const block of css.split('/* ').slice(1)) {
    if (!block.startsWith('latin */')) continue; // solo el subconjunto latino: es el que usa el sitio
    const src = /url\((https:[^)]+\.woff2)\)/.exec(block)?.[1];
    if (!src) continue;
    const file = path.join(out, 'fonts', `f${n++}.woff2`);
    execFileSync('curl', ['-sS', '-m', '60', '-o', file, src]);
    // Embebida como data: URL: la página del verificador no puede leer file://.
    const data = `data:font/woff2;base64,${fs.readFileSync(file).toString('base64')}`;
    result += `@font-face${block.slice(block.indexOf('{') - 1).replace(/;\s*\}.*/s, ';}').replace(src, data)}\n`.replace('latin */', '');
  }
  fs.writeFileSync(cssPath, result);
  return result;
}
const fontCss = await loadFonts();

// 3) Navegador.
function chromiumPath() {
  if (process.env.E2E_CHROMIUM_PATH) return process.env.E2E_CHROMIUM_PATH;
  const base = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  if (fs.existsSync(base)) {
    for (const dir of fs.readdirSync(base).filter((d) => d.startsWith('chromium-')).sort().reverse()) {
      const exe = path.join(base, dir, 'chrome-linux', 'chrome');
      if (fs.existsSync(exe)) return exe;
    }
  }
  return undefined;
}
const browser = await chromium.launch({ headless: true, executablePath: chromiumPath() });

const wrapper = () => `<!doctype html><html lang="es-CL"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>${fontCss}
html,body{margin:0}
.pgs{--pgs-display:'Italiana';--pgs-body:'Karla';--pgs-serif:'Cormorant Garamond'}
:root{--wsf-raleway:'Raleway';--wsf-playfair:'Playfair Display';--wsf-unbounded:'Unbounded';--wsf-cinzel:'Cinzel';--wsf-lora:'Lora';--wsf-libre-baskerville:'Libre Baskerville';--wsf-montserrat:'Montserrat';--wsf-abril:'Abril Fatface';--wsf-work-sans:'Work Sans';--wsf-merriweather:'Merriweather';--wsf-fraunces:'Fraunces';--wsf-poppins:'Poppins'}
${tailwindCss}
</style></head><body><div id="root"></div></body></html>`;

const only = args.get('only');
const onlyDevice = args.get('device');
const fixtures = FIXTURE_NAMES.filter((n) => !only || only.split(',').includes(n));
const devices = DEVICES.filter((d) => !onlyDevice || d.id === onlyDevice);
if (!fixtures.length || !devices.length) {
  console.error('Nada que revisar: revisa --only y --device');
  process.exit(2);
}

const results = [];
for (const name of fixtures) {
  const html = wrapper();
  for (const device of devices) {
    const context = await browser.newContext({ viewport: { width: device.width, height: device.height }, isMobile: device.mobile, hasTouch: device.mobile, deviceScaleFactor: 1, locale: 'es-CL' });
    await context.route('https://img.test/**', (route) => {
      const name = new URL(route.request().url()).pathname;
      const body = name === '/logo-cuadrado.svg'
        ? '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><circle cx="120" cy="120" r="116" fill="#e3c46f"/><path d="M60 170l60-100 60 100z" fill="#1f5a3c"/></svg>'
        : logoSvg(name);
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body });
    });
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.addScriptTag({ content: browserScript });
    await page.evaluate((n) => window.mountPageant(n), name);
    await page.evaluate(() => document.fonts.ready);
    // Deja que los efectos (ajuste de títulos, revelado) corran con la fuente real.
    await page.waitForTimeout(250);
    await page.evaluate(() => document.querySelectorAll('[data-reveal]').forEach((el) => el.setAttribute('data-in', '')));
    // Secciones del estudio visual: sus fotos y logos cargan en diferido (un logo sin cargar mide 0 px y la cinta
    // parecería corta) y su aparición va atada al scroll (`animation-timeline: view()`), que una captura de página
    // completa no recorre. Se cargan las imágenes y se muestra todo antes de medir.
    await page.evaluate(async () => {
      document.querySelectorAll('.ws-root img[loading=lazy], .pgs img[loading=lazy]').forEach((img) => img.setAttribute('loading', 'eager'));
      // `.pgs[data-still]`: el movimiento «Espectáculo» queda en su estado final (lo atado al scroll no se recorre en una captura completa).
      document.querySelectorAll('.ws-root, .pgs').forEach((el) => el.setAttribute('data-still', ''));
      await Promise.all([...document.querySelectorAll('.ws-root img, .pgs-partners img, .pgs-canvas-overlay img')].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
    });
    await page.waitForTimeout(100);
    const problems = await page.evaluate(collectProblems, '.pgs');
    // Formulario de inscripción con la «ficha ampliada» y en la página de convocatoria: se revisa vacío y con TODOS sus
    // errores a la vista (los mensajes de error alargan cada campo y es donde se desborda un formulario).
    const formFields = {
      fichaAmpliada: ['direccion', 'birthDate', 'heightCm', 'waistCm', 'hipsCm', 'shoeSize', 'hobbies', 'ocupacion', 'email', 'phone', 'instagram', 'photoUrl'],
      convocatoria: ['fullName', 'rut', 'age', 'phone', 'email', 'instagram', 'photoUrl', 'motivacion', 'declaraOrigen', 'declaraNacionalidadChilena', 'aceptaTratamientoDatos'],
      convocatoriaEstres: ['fullName', 'rut', 'age', 'participationComuna', 'phone', 'email', 'instagram', 'photoUrl', 'motivacion', 'declaraOrigen', 'declaraNacionalidadChilena', 'aceptaTratamientoDatos'],
    }[name];
    if (formFields) {
      const form = page.locator('.pgs-form');
      if (!(await form.count())) problems.push({ kind: 'formulario', detail: 'No se dibujó el formulario de inscripción' });
      else {
        const missing = await page.evaluate((ids) => ids.filter((id) => !document.getElementById(`insc-${id}`)), formFields);
        if (missing.length) problems.push({ kind: 'formulario', detail: `Faltan campos en el formulario: ${missing.join(', ')}` });
        await page.locator('.pgs-form button[type=submit]').click();
        await page.waitForTimeout(250);
        // La convocatoria resume los errores arriba: su título tiene que quedar a la vista, no bajo la barra fija.
        if (name !== 'fichaAmpliada') {
          const hidden = await page.evaluate(() => {
            const title = document.getElementById('insc-errores');
            if (!title) return 'no hay resumen de errores';
            const box = title.getBoundingClientRect();
            const hit = document.elementFromPoint(box.left + 4, box.top + box.height / 2);
            return hit && title.contains(hit) ? null : `el título del resumen de errores queda tapado o fuera de la pantalla (a ${Math.round(box.top)}px)`;
          });
          if (hidden) problems.push({ kind: 'formulario', detail: hidden });
        }
        const withErrors = await page.evaluate(collectProblems, '.pgs');
        const shown = await page.locator('.pgs-field-error').count();
        if (shown < 10) problems.push({ kind: 'formulario', detail: `Al enviar vacío debían verse al menos 10 errores y se ven ${shown}` });
        problems.push(...withErrors.map((p) => ({ ...p, kind: `formulario-con-errores:${p.kind}` })));
      }
    }
    if (name === 'portadaLogos') {
      const logoProblems = await page.evaluate(({ width }) => {
        const layer = (id) => document.querySelector(`[data-pageant-layer="portada-${id}"]`);
        const hero = document.querySelector('#inicio').getBoundingClientRect();
        const content = document.querySelector('.pgs-hero-inner').getBoundingClientRect();
        const compact = width <= 1024;
        const errors = [];
        const manual = layer('ajuste-manual').getBoundingClientRect();
        if (Math.abs(manual.left - hero.left - hero.width * (compact ? 0.04 : 0.9)) > 1) {
          errors.push('Se perdió la posición del logo ajustado manualmente');
        }
        const hidden = layer('oculto-movil');
        if ((getComputedStyle(hidden).display === 'none') !== (width <= 600)) {
          errors.push('No se respetó la visibilidad del logo oculto en móvil');
        }
        const logos = [layer('municipio'), layer('produccion'), ...(width > 600 ? [hidden] : [])];
        const boxes = logos.map((node) => node.getBoundingClientRect());
        logos.forEach((node, index) => {
          const box = boxes[index];
          const img = node.querySelector('img');
          if (!img.naturalWidth || getComputedStyle(img).objectFit !== 'contain') {
            errors.push(`El logo ${img.alt} no se muestra completo`);
          }
          if (compact && (box.width < 70 || box.height < 48 || box.top < content.bottom - 1 || box.bottom > hero.bottom)) {
            errors.push(`El logo ${img.alt} no tiene espacio propio debajo del contenido`);
          }
        });
        if (boxes.some((box, index) => boxes.slice(index + 1).some((other) =>
          box.left < other.right - 1 && other.left < box.right - 1 &&
          box.top < other.bottom - 1 && other.top < box.bottom - 1
        ))) errors.push('Los logos se enciman');
        if (!compact && (Math.abs(boxes[0].left - hero.left - hero.width * 0.06) > 1 ||
          Math.abs(boxes[1].left - hero.left - hero.width * 0.78) > 1)) {
          errors.push('Se perdió la posición de escritorio');
        }
        if (!layer('municipio').querySelector('a[href="https://example.cl/municipalidad"]')) {
          errors.push('Se perdió el enlace del logo');
        }
        return errors;
      }, device);
      problems.push(...logoProblems.map((detail) => ({ kind: 'logos-portada', detail })));
    }
    // La cinta tiene que estar girando de verdad (no solo existir): la posición cambia y la animación corre.
    const ribbon = await page.evaluate(async () => {
      const track = document.querySelector('.pgs-ribbon-track');
      if (!track) return null;
      // Fuera de pantalla se pausa a propósito (ahorra CPU): se lleva a la vista antes de medir.
      document.querySelector('.pgs-ribbon')?.scrollIntoView();
      await new Promise((r) => setTimeout(r, 500));
      const x = () => new DOMMatrix(getComputedStyle(track).transform).m41;
      const before = x();
      await new Promise((r) => setTimeout(r, 1200));
      const anim = track.getAnimations().find((a) => a.animationName === 'pgs-marquee');
      return { moved: Math.abs(x() - before), running: anim?.playState === 'running' };
    });
    if (ribbon && (!ribbon.running || ribbon.moved < 20)) {
      problems.push({ kind: 'cinta-quieta', detail: `La cinta no gira (se movió ${Math.round(ribbon.moved)}px en 1,2 s; debería avanzar ≈ 65px)` });
    }
    const shot = `shots/${name}__${device.id}.jpg`;
    await page.screenshot({ path: path.join(out, shot), fullPage: true, type: 'jpeg', quality: 55 });
    // Con «reducir movimiento» (común en Windows y iPhone) la hoja cambia las transiciones: los textos de una línea que se
    // ajustan solos deben seguir cabiendo. En producción la última letra del nombre salía cortada solo en esos equipos.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const cut = await page.evaluate(async () => {
      for (let i = 0; i < 2; i++) {
        window.dispatchEvent(new Event('resize'));
        await new Promise((r) => setTimeout(r, 60));
      }
      return [...document.querySelectorAll('.pgs-title-main, .pgs-follow-handle')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => `«${el.textContent}» mide ${el.scrollWidth}px en ${el.clientWidth}px`);
    });
    problems.push(...cut.map((detail) => ({ kind: 'corte-con-movimiento-reducido', detail })));
    results.push({ fixture: name, device, problems, shot });
    await context.close();
  }
}

// 3a) Interacciones: lo que una persona toca no puede hacer desaparecer contenido. Se probó en producción que tocar un
// paquete de sponsor lo dejaba en opacity 0 (React borraba la marca de "revelado"), dejando un hueco en blanco.
const interactionFailures = [];
if (!only || only === 'normal') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'es-CL' });
  const page = await ctx.newPage();
  await page.setContent(wrapper(), { waitUntil: 'load' });
  await page.addScriptTag({ content: browserScript });
  await page.evaluate(() => window.mountPageant('normal'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  // Sin forzar el revelado: se usa el real, por scroll.
  const invisible = () =>
    page.evaluate(() => {
      const vh = innerHeight;
      return [...document.querySelectorAll('[data-reveal], .pgs-package, .pgs-faq-list details, .pgs-card')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.bottom > 0 && r.top < vh && r.height > 0 && Number(getComputedStyle(el).opacity) < 0.5;
        })
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 2).join('.')}`);
    });
  const check = async (label) => {
    await page.waitForTimeout(1300);
    const hidden = await invisible();
    if (hidden.length) interactionFailures.push(`${label}: quedó invisible → ${[...new Set(hidden)].join(', ')}`);
  };
  await page.getByRole('button', { name: /sponsor/i }).first().click();
  await page.waitForTimeout(900);
  await page.evaluate(() => document.getElementById('paquetes')?.scrollIntoView());
  await check('al ver los paquetes de sponsor');
  const toggles = page.locator('.pgs-package-toggle');
  for (let i = 0; i < Math.min(await toggles.count(), 3); i++) {
    await toggles.nth(i).tap();
    await check(`al tocar el paquete ${i + 1} para ver qué incluye`);
    await toggles.nth(i).tap();
    await check(`al cerrar el paquete ${i + 1}`);
  }
  await page.locator('.pgs-package-toggle').first().tap();
  await page.getByRole('button', { name: /candidata/i }).first().click();
  await check('al volver a la vista de candidata');
  await page.evaluate(() => document.getElementById('preguntas')?.scrollIntoView());
  await page.waitForTimeout(600);
  const faq = page.locator('#preguntas details summary, #preguntas button[aria-expanded]').first();
  if (await faq.count()) {
    await faq.click();
    await check('al abrir una pregunta frecuente');
  }
  await ctx.close();
}

// 3a-bis) La página de convocatoria promete llegar al primer campo de un toque: se mide desde la portada en dos
// teléfonos chicos, sin teclado abierto (el foco queda en el título), y al abrir una pregunta nada puede desaparecer.
if (!only || only.split(',').includes('convocatoria')) {
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: 'es-CL', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.setContent(wrapper(), { waitUntil: 'load' });
    await page.addScriptTag({ content: browserScript });
    await page.evaluate(() => window.mountPageant('convocatoria'));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.locator('#inicio a[href="#postula"]').first().click();
    await page.waitForTimeout(900);
    const jump = await page.evaluate(() => {
      const label = document.querySelector('label[for="insc-fullName"]');
      const field = document.getElementById('insc-fullName');
      return label && field ? { top: label.getBoundingClientRect().top, bottom: field.getBoundingClientRect().bottom, height: innerHeight, focused: document.activeElement?.tagName } : null;
    });
    const at = `convocatoria ${viewport.width}×${viewport.height}`;
    if (!jump) interactionFailures.push(`${at}: no está el campo «Nombre completo»`);
    else {
      if (jump.top < 0 || jump.bottom > jump.height) interactionFailures.push(`${at}: «Quiero postular» no deja a la vista «Nombre completo» (va de ${Math.round(jump.top)} a ${Math.round(jump.bottom)}px)`);
      if (jump.focused === 'INPUT' || jump.focused === 'TEXTAREA') interactionFailures.push(`${at}: el salto abrió el teclado (foco en un campo)`);
    }
    const question = page.locator('#preguntas details summary').first();
    if (!(await question.count())) interactionFailures.push(`${at}: no hay preguntas frecuentes`);
    else {
      await question.click();
      await page.waitForTimeout(400);
      const answer = await page.evaluate(() => {
        const open = document.querySelector('#preguntas details[open]');
        return open ? Number(getComputedStyle(open).opacity) : 0;
      });
      if (answer < 0.9) interactionFailures.push(`${at}: al abrir una pregunta no se ve la respuesta`);
    }
    await ctx.close();
  }
}
for (const f of interactionFailures) console.log(`✗ [interacción] ${f}`);

// 3b) Fluidez (solo con --perf): la portada tiene capas animadas enormes; si alguien vuelve a poner un blur o una mezcla
// sobre ellas, el sitio "tirita" en equipos modestos. Se mide con la CPU frenada (x4 escritorio, x6 teléfono) y
// falla bajo el umbral. Emulación por software: sirve para comparar antes/después, no como cifra absoluta.
const perfFailures = [];
if (args.has('perf')) {
  const PERF = [
    { id: 'escritorio', width: 1440, height: 900, mobile: false, rate: 4, minIdle: 25, minScroll: 25 },
    { id: 'teléfono', width: 390, height: 844, mobile: true, rate: 6, minIdle: 35, minScroll: 30 },
  ];
  // Las dos portadas del micrositio (estilos «Gala» y «Festival»), una a la vez: en paralelo se robarían cuadros.
  const RUNS = ['normal', 'festival'].flatMap((fixture) => PERF.map((cfg) => ({ ...cfg, fixture, id: `${cfg.id} · ${fixture}` })));
  for (const cfg of RUNS) {
    const context = await browser.newContext({ viewport: { width: cfg.width, height: cfg.height }, isMobile: cfg.mobile, hasTouch: cfg.mobile, deviceScaleFactor: cfg.mobile ? 2 : 1, locale: 'es-CL' });
    const page = await context.newPage();
    await page.setContent(wrapper(), { waitUntil: 'load' });
    await page.addScriptTag({ content: browserScript });
    await page.evaluate((name) => window.mountPageant(name), cfg.fixture);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2500);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cfg.rate });
    const m = await page.evaluate(async () => {
      const frames = [];
      let last = performance.now();
      let run = true;
      const tick = (t) => { frames.push(t - last); last = t; if (run) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      await new Promise((r) => setTimeout(r, 2500));
      const idleCount = frames.length;
      for (let k = 0; k < 2; k++) {
        for (let y = 0; y <= innerHeight * 1.2; y += 25) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 16)); }
        for (let y = innerHeight * 1.2; y >= 0; y -= 25) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 16)); }
      }
      run = false;
      frames.shift();
      const fps = (a) => Math.round(1000 / (a.reduce((x, v) => x + v, 0) / a.length));
      return { idle: fps(frames.slice(0, idleCount)), scroll: fps(frames.slice(idleCount)) };
    });
    await context.close();
    const ok = m.idle >= cfg.minIdle && m.scroll >= cfg.minScroll;
    console.log(`${ok ? '✓' : '✗'} fluidez ${cfg.id} (CPU x${cfg.rate}): reposo ${m.idle} fps (mín. ${cfg.minIdle}) · scroll ${m.scroll} fps (mín. ${cfg.minScroll})`);
    if (!ok) perfFailures.push(cfg.id);
  }
}

await browser.close();

// 4) Visualizador: una fila por caso, una columna por dispositivo.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const rows = fixtures
  .map((name) => {
    const cells = results
      .filter((r) => r.fixture === name)
      .map((r) => {
        const bad = r.problems.filter((p) => p.kind !== 'letra-muy-chica');
        return `<figure class="${bad.length ? 'bad' : 'ok'}"><img loading="lazy" src="${r.shot}" alt=""><figcaption><b>${esc(r.device.label)}</b> ${r.device.width}×${r.device.height}<br>${bad.length ? `${bad.length} problema(s)` : 'sin problemas'}</figcaption></figure>`;
      })
      .join('');
    return `<section><h2>${esc(name)}</h2><div class="row">${cells}</div></section>`;
  })
  .join('');
fs.writeFileSync(
  path.join(out, 'report.html'),
  `<!doctype html><meta charset="utf-8"><title>Responsividad</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:1rem}h2{margin:2rem 0 .5rem}.row{display:flex;gap:1rem;overflow-x:auto;align-items:flex-start}figure{margin:0;flex:none;width:240px}figure img{width:100%;max-height:520px;object-fit:cover;object-position:top;border:2px solid #444;background:#222}figure.bad img{border-color:#e5484d}figure.ok img{border-color:#2f7d5b}figcaption{font-size:12px;margin-top:.3rem}</style><h1>Verificación de responsividad</h1>${rows}`
);

// 5) Resultado.
let failures = 0;
let warnings = 0;
// Un mismo elemento suele fallar en varias pantallas: se agrupa para que el informe se lea.
const grouped = new Map();
for (const r of results) {
  for (const p of r.problems) {
    if (p.kind === 'letra-muy-chica') {
      warnings++;
      continue;
    }
    failures++;
    const key = `${r.fixture}|${p.kind}|${p.detail.replace(/\d+(\.\d+)?px/g, 'Npx').replace(/va de -?\d+ a \d+/, 'va de …')}`;
    const g = grouped.get(key) ?? { fixture: r.fixture, kind: p.kind, detail: p.detail, devices: [] };
    g.devices.push(`${r.device.width}`);
    grouped.set(key, g);
  }
}
for (const g of grouped.values()) console.log(`✗ [${g.fixture}] ${g.kind}: ${g.detail}\n    pantallas: ${g.devices.join(', ')}px`);
console.log(`\n${results.length} combinaciones revisadas (${fixtures.length} casos × ${devices.length} pantallas).`);
console.log(`Visualizador: ${path.relative(root, path.join(out, 'report.html'))}`);
if (warnings) console.log(`Avisos de letra muy chica (<11px): ${warnings}`);
if (args.has('warnings')) {
  const bySel = new Map();
  for (const r of results) for (const p of r.problems) if (p.kind === 'letra-muy-chica') {
    const sel = p.detail.split(' «')[0];
    const size = /usa ([\d.]+)px/.exec(p.detail)?.[1];
    const key = `${sel} ${size}px`;
    bySel.set(key, (bySel.get(key) ?? 0) + 1);
  }
  for (const [k, n] of [...bySel].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`  ${n}× ${k}`);
}
if (interactionFailures.length) {
  console.log(`✗ ${interactionFailures.length} interacción(es) fallan (contenido invisible o salto al formulario). No publicar hasta corregirlo.`);
  process.exit(1);
}
if (perfFailures.length) {
  console.log(`✗ Fluidez insuficiente en: ${perfFailures.join(', ')}. Revisa filter/blur, mix-blend-mode y animaciones sobre capas grandes.`);
  process.exit(1);
}
if (failures) {
  console.log(`✗ ${failures} problema(s) de responsividad. No publicar hasta corregirlos.`);
  process.exit(1);
}
console.log('✓ Sin desbordes ni textos cortados en ninguna pantalla.');

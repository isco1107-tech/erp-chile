/*
 * Verificación de la landing (`/`) con Playwright (Chromium headless).
 *
 * Uso: node scripts/verify-landing-v2.cjs [origen] [ruta]   (por defecto http://localhost:3000 y /)
 *
 * Revisa el hero (foto fija y cielo animado: constelaciones y sistemas solares
 * que se mueven solos y se detienen fuera de pantalla), las anclas, las
 * pestañas, el diálogo de ampliar, el desborde horizontal, el movimiento
 * reducido (cielo quieto) y la versión sin JavaScript o con ventana baja, y
 * deja capturas en .vercel/landing-v2-check/.
 * No envía el formulario ni escribe en ninguna base de datos.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const origin = process.argv[2] || 'http://localhost:3000';
const url = `${origin}${process.argv[3] || '/'}`;
const out = path.resolve('.vercel/landing-v2-check');
const results = [];

fs.mkdirSync(out, { recursive: true });

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? '  ok ' : 'FALLA'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

/** Errores de la página. `next dev` pide el script de depuración de Vercel Analytics, que la CSP bloquea: solo pasa en desarrollo. */
function collectErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('va.vercel-scripts.com')) errors.push(message.text());
  });
  return errors;
}

/** Firma de lo que dibujó el cielo del hero: cuántos píxeles encendidos y un resumen de todos. */
async function skySignature(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-landing-hero] canvas');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let lit = 0;
    let signature = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] === 0) continue;
      lit += 1;
      signature = (signature * 31 + index + data[index] + data[index + 3]) % 1000000007;
    }
    return { lit, signature };
  });
}

async function hero(browser, label, viewport, set) {
  console.log(`\n── Hero ${label} (${viewport.width}×${viewport.height}, set ${set})`);
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: set === 'mobile', hasTouch: set === 'mobile' });
  const page = await context.newPage();
  const errors = collectErrors(page);
  const frames = [];
  page.on('response', response => {
    if (response.url().includes('/marketing/cinematic/seq/')) frames.push(new URL(response.url()).pathname);
  });

  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.fonts.status === 'loaded');
  await page.waitForSelector('[data-landing-hero] canvas[data-ready]', { timeout: 30000 });

  // Titular gigante a la izquierda, sobre la foto fija a pantalla completa.
  const h1 = await page.$eval('h1', node => {
    // Extensión real del texto: el h1 es un bloque del ancho del contenedor.
    const rects = [...node.children].map(span => {
      const range = document.createRange();
      range.selectNodeContents(span);
      return range.getBoundingClientRect();
    });
    const left = Math.min(...rects.map(rect => rect.left));
    return {
      text: node.innerText.replace(/\s+/g, ' ').trim(),
      box: { left, width: Math.max(...rects.map(rect => rect.right)) - left },
      size: parseFloat(getComputedStyle(node).fontSize),
    };
  });
  const scene = await page.$eval('[data-landing-hero]', node => {
    const image = node.querySelector('img');
    return {
      height: node.offsetHeight,
      image: image.getBoundingClientRect().toJSON(),
      loaded: image.complete && image.naturalWidth > 0,
      source: new URL(image.currentSrc).pathname,
      sticky: [...node.querySelectorAll('*')].some(child => getComputedStyle(child).position === 'sticky'),
    };
  });
  const expected = `/marketing/cinematic/seq/v1/${set === 'mobile' ? 'm' : 'd'}_001.webp`;
  check('1. H1 «OPERA. CONTROLA. DECIDE.»', h1.text === 'OPERA. CONTROLA. DECIDE.', h1.text);
  check('1. H1 a la izquierda', h1.box.left < viewport.width * 0.12 && h1.box.left + h1.box.width < viewport.width * 0.72, `x=${Math.round(h1.box.left)} ancho=${Math.round(h1.box.width)} fuente=${h1.size}px`);
  check('1. Foto fija a pantalla completa', scene.loaded && scene.image.width >= viewport.width && scene.image.height >= viewport.height, `${Math.round(scene.image.width)}×${Math.round(scene.image.height)}`);
  check('1. Es el primer cuadro de v1 del set que corresponde', scene.source === expected, scene.source);
  check('1. El hero mide una pantalla: sin pista de scroll ni escena fija', scene.height <= Math.max(viewport.height, 560) * 1.05 && !scene.sticky, `alto ${scene.height}px`);

  // Sin transición de fotogramas: una sola imagen y nada de <video>.
  await page.waitForLoadState('networkidle').catch(() => {});
  check('2. Descarga una sola imagen de la secuencia', frames.length === 1 && frames[0] === expected, frames.join(', ') || 'ninguna');
  check('2. Sin elemento <video>', await page.$$eval('video', nodes => nodes.length) === 0);

  // El cielo se mueve solo (constelaciones y sistemas solares), sobre la foto quieta.
  const sky = await page.$eval('[data-landing-hero] canvas', node => ({ sky: node.dataset.sky, running: node.hasAttribute('data-running'), opacity: getComputedStyle(node).opacity }));
  check('3. Cielo animado corriendo', sky.sky === 'animated' && sky.running, `data-sky=${sky.sky}, corriendo ${sky.running}`);
  const first = await skySignature(page);
  await page.waitForTimeout(1500);
  const later = await skySignature(page);
  check('3. Lo que dibuja cambia con el tiempo', first.lit > 50 && later.lit > 50 && first.signature !== later.signature, `${first.lit} y ${later.lit} píxeles encendidos`);
  // Las capturas, ya terminado el fundido de entrada del cielo (1,4 s).
  await page.screenshot({ path: path.join(out, `${label}-hero.png`) });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(out, `${label}-hero-despues.png`) });

  // Fuera de pantalla no gasta: se detiene y vuelve al subir.
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, document.getElementById('planes').getBoundingClientRect().top + window.scrollY);
  });
  await page.waitForTimeout(500);
  const away = await page.$eval('[data-landing-hero] canvas', node => node.hasAttribute('data-running'));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  const back = await page.$eval('[data-landing-hero] canvas', node => node.hasAttribute('data-running'));
  check('4. Se detiene fuera de pantalla y vuelve al subir', !away && back, `lejos ${away}, de vuelta ${back}`);

  // Sin corte visible hacia la sección siguiente.
  const seam = await page.evaluate(() => {
    const node = document.querySelector('[data-landing-hero]');
    window.scrollTo(0, node.offsetTop + node.offsetHeight - window.innerHeight / 2);
    return { root: getComputedStyle(node.closest('main')).backgroundColor };
  });
  await page.waitForTimeout(400);
  const boundary = await page.screenshot({ path: path.join(out, `${label}-union.png`) });
  const seamPixels = await page.evaluate(async png => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const line = Math.floor(image.height / 2);
    const sample = y => [...context.getImageData(Math.floor(image.width * 0.2), y, 1, 1).data.slice(0, 3)];
    return { above: sample(line - 6), below: sample(line + 6) };
  }, boundary.toString('base64'));
  const near = rgb => rgb.every((value, index) => Math.abs(value - [11, 14, 20][index]) <= 6);
  check('5. Fondo de la página #0b0e14', seam.root === 'rgb(11, 14, 20)', seam.root);
  check('5. Sin corte visible en la unión', near(seamPixels.above) && near(seamPixels.below), `arriba ${seamPixels.above} · abajo ${seamPixels.below}`);

  check(`Sin errores de consola (${label})`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}

async function page2(browser) {
  console.log('\n── Resto de la página (1440×900)');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = collectErrors(page);
  await page.goto(url, { waitUntil: 'load' });
  // Interactuar recién cuando React terminó de hidratar (los efectos marcan el DOM).
  await page.waitForSelector('#plataforma[data-tabs-ready]');
  await page.waitForSelector('main[data-in-hero]');

  const anchors = ['contenido', 'modulos', 'como-funciona', 'plataforma', 'tributacion', 'planes', 'preguntas', 'descargas'];
  const missing = await page.evaluate(ids => ids.filter(id => !document.getElementById(id)), anchors);
  check('Anclas presentes', missing.length === 0, missing.join(', '));
  check('Enlace «Ir al contenido»', await page.getByRole('link', { name: 'Ir al contenido' }).count() === 1);
  check('Navegación: 6 anclas (con «Módulos», «Saber más» y «Descargar») + «Para empresas» + «Cotizar»', await page.locator('nav[aria-label="Navegación principal"] a').count() === 7 && await page.locator('header').getByRole('link', { name: /^Cotizar/ }).count() === 1);
  check('JSON-LD presente', await page.locator('script[type="application/ld+json"]').count() === 1);

  // Las secciones lejanas usan content-visibility: el salto debe caer justo en la sección.
  for (const [label, id] of [['Planes', 'planes'], ['Módulos', 'modulos']]) {
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); });
    await page.locator('nav[aria-label="Navegación principal"]').getByRole('link', { name: label, exact: true }).click();
    await page.waitForFunction(target => {
      const top = document.getElementById(target).getBoundingClientRect().top;
      return Math.abs(top) < 2;
    }, id, { timeout: 15000 }).catch(() => {});
    const top = await page.evaluate(target => Math.round(document.getElementById(target).getBoundingClientRect().top), id);
    check(`El ancla #${id} aterriza en su sección`, Math.abs(top) < 2, `borde superior a ${top}px`);
  }
  await page.evaluate(() => window.scrollTo(0, 0));

  // Pestañas de «Todo cuadra.»: clic, teclado y ampliar.
  const tabs = page.locator('[role="tablist"][aria-label="Vistas del ERP"] [role="tab"]');
  check('Cinco vistas en pestañas', await tabs.count() === 5);
  await page.locator('#plataforma').scrollIntoViewIfNeeded();
  for (const name of ['Ventas', 'Inventario', 'Finanzas', 'Certámenes', 'Visión general']) {
    await page.getByRole('tab', { name, exact: true }).click();
    await page.waitForTimeout(460);
    const state = await page.evaluate(label => ({
      selected: document.querySelector('[role="tab"][aria-selected="true"]').textContent.trim(),
      shots: document.querySelectorAll('#product-panel svg[role="img"]').length,
      mock: document.querySelector('#product-panel svg[role="img"]').getAttribute('aria-label'),
    }), name);
    check(`Pestaña ${name}`, state.selected === name && state.shots === 1 && state.mock.includes('datos de ejemplo'));
  }
  await page.screenshot({ path: path.join(out, 'plataforma.png') });
  await page.getByRole('tab', { name: 'Visión general', exact: true }).press('ArrowRight');
  check('Flechas del teclado en pestañas', await page.getByRole('tab', { name: 'Ventas', exact: true }).getAttribute('aria-selected') === 'true');
  await page.getByRole('button', { name: 'Ampliar vista de Ventas' }).click();
  check('Ampliar abre el diálogo', await page.getByRole('dialog', { name: 'Vista ampliada: Ventas' }).isVisible());
  await page.keyboard.press('Escape');
  check('Escape cierra el diálogo', !(await page.getByRole('dialog').isVisible()));

  // Cómo funciona: los cinco pasos a la vista en una línea de tiempo (sin escena fija).
  await page.locator('#como-funciona').scrollIntoViewIfNeeded();
  const flow = await page.$$eval('#como-funciona ol > li h3', nodes => nodes.map(node => node.textContent));
  check('Los 5 pasos en la línea de tiempo', new Set(flow).size === 5, flow.join(' → '));
  check('Cómo funciona no queda fija', await page.$eval('#como-funciona', node => node.offsetHeight < window.innerHeight * 1.5));

  // Módulos: dos filas plegadas, filtro por área, casilla de cotizar y su barra (sin enviar).
  await page.locator('#modulos').scrollIntoViewIfNeeded();
  const cards = () => page.$$eval('#modulos-grilla > li', nodes => nodes.filter(node => getComputedStyle(node).display !== 'none').length);
  check('Módulos: «Todos» plegado en dos filas', await cards() === 8);
  await page.getByRole('button', { name: /^Ver los \d+ módulos/ }).click();
  const total = await cards();
  check('Módulos: «Ver todos» despliega la vitrina', total >= 28, `${total} recuadros`);
  await page.locator('#modulos').getByRole('button', { name: /^Finanzas/ }).click();
  const finance = await page.$$eval('#modulos-grilla article p:first-child', nodes => [...new Set(nodes.map(node => node.textContent))]);
  check('Módulos: el filtro deja solo su área', finance.length === 1 && finance[0] === 'Finanzas', finance.join(', '));
  check('Módulos: sin precios en la vitrina', !(await page.locator('#modulos').innerText()).includes('$'));
  await page.locator('#modulos-grilla input[type="checkbox"]').first().check();
  await page.locator('#modulos-grilla input[type="checkbox"]').nth(1).check();
  check('Módulos: la casilla abre la barra del carrito', await page.getByRole('region', { name: 'Tu cotización' }).getByText('2 módulos en tu cotización').isVisible());
  await page.getByRole('region', { name: 'Tu cotización' }).getByRole('button', { name: /^Cotizar/ }).click();
  const quote = page.getByRole('dialog', { name: 'Cotiza tus módulos' });
  check('Módulos: «Cotizar» abre el formulario con lo elegido', await quote.isVisible() && await quote.locator('ul li').count() === 2);
  check('Módulos: pide correo y teléfono', await quote.getByLabel('Correo').getAttribute('required') !== null && await quote.getByLabel('Teléfono o WhatsApp').getAttribute('required') !== null);
  await page.screenshot({ path: path.join(out, 'cotizacion.png') });
  await page.keyboard.press('Escape');
  await page.getByRole('region', { name: 'Tu cotización' }).getByRole('button', { name: 'Vaciar' }).click();
  check('Módulos: «Vaciar» quita la barra', await page.getByRole('region', { name: 'Tu cotización' }).count() === 0);
  await page.locator('#modulos').getByRole('button', { name: /^Todos/ }).click();

  // Sin formulario de demo aparte: se cotiza desde la vitrina.
  check('Sin formulario de demo en la landing', await page.locator('#cotizar').count() === 0 && await page.locator('a[href="#cotizar"]').count() === 0);
  check('El cierre lleva a armar la cotización', await page.locator('footer a[href="#modulos"]').count() >= 1);
  check('Descargas', await page.locator('#descargas a[download], #descargas a[href="/login"]').count() >= 3);

  // Recorre toda la página para que aparezca lo que se revela al entrar y guarda la captura completa.
  await page.evaluate(async () => {
    document.documentElement.style.scrollBehavior = 'auto';
    for (let y = 0; y < document.body.scrollHeight; y += Math.floor(window.innerHeight * 0.7)) {
      window.scrollTo(0, y);
      await new Promise(resolve => setTimeout(resolve, 70));
    }
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(out, 'pagina-1440.png'), fullPage: true });
  check('Sin errores de consola (página)', errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}

async function overflow(browser) {
  console.log('\n── Desborde horizontal');
  for (const width of [390, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    check(`Sin scroll horizontal a ${width}px`, widths.scroll <= widths.client, `${widths.scroll} vs ${widths.client}`);
    await context.close();
  }
}

/** Estado del hero y de la página, para los modos sin JavaScript, ventana baja y movimiento reducido. */
async function sceneState(page) {
  return page.evaluate(() => {
    const hero = document.querySelector('[data-landing-hero]');
    const image = hero.querySelector('img');
    const canvas = hero.querySelector('canvas');
    return {
      heroHeight: hero.offsetHeight,
      photo: image.complete && image.naturalWidth > 0,
      sky: canvas.dataset.sky ?? 'ninguno',
      painted: canvas.hasAttribute('data-ready'),
      running: canvas.hasAttribute('data-running'),
      steps: document.querySelectorAll('#como-funciona ol > li').length,
      stepsVisible: [...document.querySelectorAll('#como-funciona ol > li')].filter(step => getComputedStyle(step).visibility === 'visible').length,
      moduleCards: [...document.querySelectorAll('#modulos-grilla > li')].filter(card => getComputedStyle(card).display !== 'none').length,
      copies: [...document.querySelectorAll('#product-panel h3')].map(node => node.textContent),
    };
  });
}

async function staticModes(browser) {
  console.log('\n── Sin JavaScript y ventana baja');
  const cases = [
    ['sin-js-1440', { width: 1440, height: 900 }, { javaScriptEnabled: false }],
    ['sin-js-390', { width: 390, height: 844 }, { javaScriptEnabled: false }],
    ['ventana-baja', { width: 1280, height: 520 }, {}],
  ];
  for (const [tag, viewport, options] of cases) {
    const context = await browser.newContext({ viewport, ...options });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load' });
    if (options.javaScriptEnabled === false) await page.waitForTimeout(600);
    else {
      await page.waitForSelector('[data-landing-hero] canvas[data-ready]', { timeout: 30000 });
      await page.waitForTimeout(1600); // fundido de entrada del cielo
    }
    const state = await sceneState(page);
    check(`${tag}: hero de una pantalla con la foto`, state.photo && state.heroHeight < Math.max(viewport.height, 560) * 2.2, `alto ${state.heroHeight}px`);
    if (options.javaScriptEnabled === false) check(`${tag}: sin JavaScript queda la foto sola (el cielo no se pinta)`, !state.painted);
    else check(`${tag}: el cielo se pinta y corre`, state.painted && state.running);
    check(`${tag}: los 5 pasos a la vista`, state.steps === 5 && state.stepsVisible === 5);
    if (options.javaScriptEnabled === false) check(`${tag}: todos los módulos a la vista`, state.moduleCards >= 28, `${state.moduleCards} recuadros`);
    check(`${tag}: las 5 vistas en el HTML`, state.copies.length === 5, state.copies.join(' / '));
    await page.screenshot({ path: path.join(out, `${tag}.png`), fullPage: tag === 'sin-js-390' });
    await context.close();
  }
}

/** Con movimiento reducido el cielo del hero es un cuadro quieto: no corre ni cambia. */
async function reducedMotion(browser) {
  console.log('\n── Movimiento reducido (cielo quieto)');
  for (const [tag, viewport, set] of [['reducido-1440', { width: 1440, height: 900 }, 'desktop'], ['reducido-390', { width: 390, height: 844 }, 'mobile']]) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce', isMobile: set === 'mobile', hasTouch: set === 'mobile' });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForSelector('[data-landing-hero] canvas[data-ready]', { timeout: 30000 });
    const state = await sceneState(page);
    check(`${tag}: cielo quieto`, state.sky === 'static' && !state.running, `data-sky=${state.sky}, corriendo ${state.running}`);
    const first = await skySignature(page);
    await page.waitForTimeout(1500);
    const later = await skySignature(page);
    check(`${tag}: no cambia con el tiempo, pero se ve`, first.lit > 50 && first.signature === later.signature, `${first.lit} píxeles encendidos`);
    await page.screenshot({ path: path.join(out, `${tag}-hero.png`) });
    check(`${tag}: los 5 pasos a la vista`, state.steps === 5, `${state.steps} pasos`);
    await context.close();
  }
}

/**
 * El resto de la página también se mueve con el scroll, incluso con movimiento
 * reducido (así lo ve quien tiene apagados los efectos de animación del sistema).
 */
async function liveMotion(browser) {
  console.log('\n── Página viva (movimiento reducido: todo lo mueve el scroll)');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('main[data-live-ready]', { timeout: 20000 });
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; });
  // Dos veces: al saltar, las secciones de arriba (content-visibility) recién
  // toman su alto real y el destino se corre.
  const scrollTo = async (selector, fraction) => {
    for (let pass = 0; pass < 2; pass += 1) {
      await page.evaluate(([sel, off]) => {
        const node = document.querySelector(sel);
        window.scrollTo(0, node.getBoundingClientRect().top + window.scrollY - window.innerHeight * off);
      }, [selector, fraction]);
      await page.waitForTimeout(250);
    }
  };
  const enter = selector => page.$eval(selector, node => Number(node.style.getPropertyValue('--in') || 'NaN'));

  await scrollTo('#tributacion-title', 1.4);
  const before = await enter('#tributacion-title > span');
  await scrollTo('#tributacion-title', 0.3);
  const after = await enter('#tributacion-title > span');
  check('Los titulares suben con el scroll', before === 0 && after === 1, `--in ${before} → ${after}`);

  await scrollTo('#tributacion ul li', 0.9);
  const cascade = await page.$$eval('#tributacion ul li', nodes => nodes.slice(0, 3).map(node => Number(node.style.getPropertyValue('--in'))));
  check('Las tarjetas entran en cascada', cascade[0] > cascade[1] && cascade[1] >= cascade[2], cascade.map(value => value.toFixed(2)).join(' > '));

  // El cielo es un solo canvas: lo que dibuja cambia con el scroll.
  const skyPixels = () => page.evaluate(() => {
    const canvas = document.querySelector('main > div[aria-hidden] canvas');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let lit = 0;
    let signature = 0;
    for (let index = 3; index < data.length; index += 4 * 7) {
      if (data[index] > 0) {
        lit += 1;
        signature = (signature * 31 + index) % 1000000007;
      }
    }
    return { lit, signature };
  });
  const skyA = await skyPixels();
  await scrollTo('#planes', 0.6);
  const skyB = await skyPixels();
  check('El cielo de fondo se desplaza con el scroll', skyA.lit > 20 && skyB.lit > 20 && skyA.signature !== skyB.signature, `${skyA.lit} y ${skyB.lit} puntos encendidos`);

  await scrollTo('#planes', 0.1);
  const current = await page.$eval('nav[aria-label="Mapa de la página"]', node => node.querySelector('a[aria-current]')?.textContent);
  check('El mapa de estrellas marca la sección actual', current === 'Planes', current);

  // Cielo y cursor: con el mouse encima aparecen el cursor propio y la constelación.
  await page.mouse.move(1200, 500);
  await page.mouse.move(1230, 520);
  await page.waitForTimeout(300);
  const sky = await page.evaluate(() => {
    const canvas = document.querySelector('main > div[aria-hidden] canvas');
    const cursor = [...document.querySelectorAll('main > div[aria-hidden]')].find(node => node.children.length === 2 && node.firstElementChild.tagName === 'SPAN');
    return { canvas: Boolean(canvas && canvas.width > 0), cursor: cursor ? getComputedStyle(cursor).display : 'none' };
  });
  check('Cielo interactivo y cursor propio', sky.canvas && sky.cursor === 'block', `canvas ${sky.canvas}, cursor ${sky.cursor}`);

  // Constelaciones reales: el Escorpión pasa por el centro al 28 % de la página
  // (a la derecha) y se enciende con su nombre cuando el puntero se le acerca.
  for (let pass = 0; pass < 2; pass += 1) {
    await page.evaluate(() => {
      const hero = document.querySelector('[data-landing-hero]');
      const start = hero.offsetTop + hero.offsetHeight;
      const end = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, start + 0.28 * (end - start));
    });
    await page.waitForTimeout(700);
  }
  for (let step = 0; step < 10; step += 1) {
    await page.mouse.move(1100 + step * 10, 400 + step * 5);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(900);
  const lit = await page.$eval('main > div[aria-hidden] canvas', node => node.dataset.lit ?? '');
  check('Constelación real que se enciende con el puntero', lit === 'Escorpión', lit || 'ninguna');

  check('Sin errores (página viva)', errors.length === 0, errors.slice(0, 2).join(' | '));
  await context.close();

  // En pantallas táctiles, la tarjeta que pasa por el centro se enciende sola.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true });
  const mobile = await phone.newPage();
  await mobile.goto(url, { waitUntil: 'load' });
  await mobile.waitForSelector('main[data-live-ready]', { timeout: 20000 });
  await mobile.evaluate(async () => {
    document.documentElement.style.scrollBehavior = 'auto';
    for (let pass = 0; pass < 2; pass += 1) {
      const card = document.querySelector('#tributacion ul li');
      window.scrollTo(0, card.getBoundingClientRect().top + window.scrollY - window.innerHeight / 2 + card.offsetHeight / 2);
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  });
  const focused = await mobile.$$eval('[data-focus]', nodes => nodes.map(node => node.querySelector('h3')?.textContent));
  check('Celular: la tarjeta del centro se enciende', focused.length === 1 && Boolean(focused[0]), focused.join(''));
  await phone.close();
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    await hero(browser, 'escritorio', { width: 1440, height: 900 }, 'desktop');
    await hero(browser, 'movil', { width: 390, height: 844 }, 'mobile');
    await page2(browser);
    await overflow(browser);
    await reducedMotion(browser);
    await liveMotion(browser);
    await staticModes(browser);
  } finally {
    await browser.close();
  }
  const failed = results.filter(result => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} comprobaciones en verde. Capturas en ${path.relative(process.cwd(), out)}`);
  if (failed.length) process.exitCode = 1;
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

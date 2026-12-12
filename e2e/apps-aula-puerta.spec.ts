import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { hash } from 'bcryptjs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { db } from './db';

/**
 * Apps nuevas y mejoras del mostrador: Aether Aula (pasar lista de la clase
 * de hoy), Aether Puerta (validar una entrada y rechazar la segunda lectura)
 * y, en el POS, consultar precio, productos rápidos, pantalla del cliente y el
 * arqueo por billetes y monedas. Empresa propia con un usuario Dueño.
 */
const run = randomUUID().slice(0, 8);
const password = `Apps-${randomUUID()}!`;
const email = `apps-${run}@prueba.local`;
const captureDirectory = path.join(process.cwd(), '.vercel', 'apps-review');
const todayInChile = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

let companyId = '';
let userId = '';
let registerId = '';
let ticketCode = '';
let productName = '';
let productSku = '';

function requireLocalTestDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? 'postgresql://missing/missing');
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname) || !/(_test|_e2e)$/.test(url.pathname)) {
    throw new Error('Este recorrido exige una base local terminada en _test o _e2e; nunca producción.');
  }
}

async function signIn(browser: Browser, baseURL: string | undefined, entry: string, landing: RegExp, viewport = { width: 420, height: 900 }): Promise<Page> {
  const context = await browser.newContext({ baseURL, locale: 'es-CL', timezoneId: 'America/Santiago', viewport });
  await context.addInitScript((id) => localStorage.setItem(`tutorial-auto-off:${id}`, '1'), userId);
  const page = await context.newPage();
  await page.goto(entry);
  await page.locator('#username').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(landing, { timeout: 20_000 });
  return page;
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  requireLocalTestDatabase();
  mkdirSync(captureDirectory, { recursive: true });
  const company = await db().company.create({ data: {
    rut: `APP-E2E-${run}`, businessName: `Academia y eventos ${run}`, maxUsers: 3,
    features: { create: { hasPos: true, hasInventory: true, hasDteBilling: true, hasTreasury: true, hasAcademy: true, hasTicketing: true } },
    settings: { create: {} },
  } });
  companyId = company.id;
  userId = (await db().user.create({ data: { companyId, email, passwordHash: await hash(password, 10), name: `Dueña ${run}`, role: 'OWNER' } })).id;

  const group = await db().academyGroup.create({ data: { companyId, name: `Pasarela ${run}` } });
  await db().academyStudent.create({ data: { companyId, groupId: group.id, rut: '12.345.678-5', rutClean: '123456785', fullName: 'Ana Pérez Soto', startMonth: new Date(`${todayInChile.slice(0, 7)}-01T12:00:00Z`) } });
  await db().academySession.create({ data: { companyId, groupId: group.id, date: new Date(`${todayInChile}T12:00:00Z`), startTime: '18:00', endTime: '19:30', location: 'Sala 2' } });

  const project = await db().project.create({ data: { companyId, code: `GALA-${run}`, name: `Gala final ${run}`, startDate: new Date() } });
  const type = await db().ticketType.create({ data: { companyId, projectId: project.id, name: 'General', price: 10000 } });
  ticketCode = randomUUID();
  await db().ticketSale.create({ data: { companyId, projectId: project.id, ticketTypeId: type.id, buyerName: 'Carla Rojas', buyerEmail: 'carla@prueba.local', quantity: 2, totalAmount: 20000, paidAmount: 20000, paymentStatus: 'PAID', qrCode: ticketCode } });

  const warehouse = await db().warehouse.create({ data: { companyId, name: `Bodega ${run}`, code: `APP-${run}`, isDefault: true } });
  registerId = (await db().cashRegister.create({ data: { companyId, warehouseId: warehouse.id, name: `Caja ${run}` } })).id;
  productSku = `PAN-${run}`;
  productName = `Pan amasado ${run}`;
  const product = await db().product.create({ data: { companyId, sku: productSku, name: productName, netPrice: 1000, grossPrice: 1190, costPricePMP: 500 } });
  await db().stock.create({ data: { companyId, warehouseId: warehouse.id, productId: product.id, quantity: 50 } });
});

test.afterAll(async () => {
  if (!companyId) return;
  await db().cashRegister.updateMany({ where: { companyId }, data: { isActive: false } });
  await db().user.updateMany({ where: { companyId }, data: { isActive: false } });
});

test('Aether Aula: ve la clase de hoy y pasa lista', async ({ browser, baseURL }) => {
  const page = await signIn(browser, baseURL, '/aula/ingresar', /\/aula$/);
  await expect(page.getByRole('heading', { name: 'Clases de hoy' })).toBeVisible();
  const card = page.getByRole('button', { name: new RegExp(`Pasarela ${run}`) });
  await expect(card).toContainText('18:00–19:30');
  await card.click();
  await page.getByRole('group', { name: 'Asistencia de Ana Pérez Soto' }).getByRole('button', { name: 'Presente', exact: true }).click();
  await page.getByRole('button', { name: 'Guardar lista' }).click();
  await expect.poll(async () => db().academyAttendance.count({ where: { companyId, status: 'PRESENT' } })).toBe(1);
  await page.screenshot({ path: path.join(captureDirectory, 'aula.png'), fullPage: true });
  await page.context().close();
});

test('Aether Puerta: la entrada pasa una vez y la segunda lectura se rechaza', async ({ browser, baseURL }) => {
  const page = await signIn(browser, baseURL, '/puerta/ingresar', /\/puerta$/);
  await expect(page.getByRole('heading', { name: 'Control de acceso' })).toBeVisible();
  await page.getByLabel('Evento de esta puerta').selectOption({ label: `Gala final ${run}` });
  await expect(page.getByTestId('puerta-contador')).toContainText('Ingresaron 0 de 2');

  const code = page.getByLabel('Escribir el código');
  await code.fill(ticketCode.toUpperCase());
  await page.getByRole('button', { name: 'Validar', exact: true }).click();
  await expect(page.getByTestId('puerta-resultado')).toContainText('Entrada válida');
  await expect(page.getByTestId('puerta-resultado')).toContainText('Carla Rojas');
  await expect(page.getByTestId('puerta-resultado')).not.toContainText('carla@prueba.local');
  await expect(page.getByTestId('puerta-contador')).toContainText('Ingresaron 2 de 2');
  await page.screenshot({ path: path.join(captureDirectory, 'puerta-valida.png'), fullPage: true });

  await code.fill(ticketCode);
  await page.getByRole('button', { name: 'Validar', exact: true }).click();
  await expect(page.getByTestId('puerta-resultado')).toContainText('Entrada ya usada');

  await code.fill(randomUUID());
  await page.getByRole('button', { name: 'Validar', exact: true }).click();
  await expect(page.getByTestId('puerta-resultado')).toContainText('Entrada no encontrada');
  await page.context().close();
});

test('POS: consultar precio, producto rápido, pantalla del cliente y arqueo por billetes', async ({ browser, baseURL }) => {
  const page = await signIn(browser, baseURL, '/pos/ingresar', /\/pos$/, { width: 1440, height: 1000 });
  await page.getByLabel('Caja', { exact: true }).selectOption(registerId);
  await page.getByLabel('Monto inicial en caja', { exact: true }).fill('10000');
  await page.getByRole('button', { name: 'Abrir caja y comenzar a vender' }).click();
  await expect(page.getByRole('button', { name: 'Actualizar catálogo', exact: true })).toBeEnabled();

  // F1: ayuda de atajos.
  await page.keyboard.press('F1');
  await expect(page.getByRole('dialog', { name: 'Atajos de teclado' })).toBeVisible();
  await page.keyboard.press('Escape');

  // F3: consultar precio sin tocar la venta, y fijarlo como rápido.
  await page.keyboard.press('F3');
  const priceCheck = page.getByRole('dialog', { name: 'Consultar precio' });
  await priceCheck.getByLabel('Código de barras, SKU o nombre').fill(productSku);
  await priceCheck.getByLabel('Código de barras, SKU o nombre').press('Enter');
  await expect(priceCheck.getByTestId('price-check-price')).toHaveText('$1.190');
  await priceCheck.getByRole('button', { name: 'Fijar como rápido' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('table', { name: 'Productos de la venta' })).toContainText('Escanea o busca un producto');

  // La pantalla del cliente se abre en otra ventana y sigue el carrito.
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Pantalla del cliente' }).click();
  const display = await popupPromise;
  await expect(display.getByText('¡Bienvenido!')).toBeVisible();

  // El botón rápido agrega el producto.
  await page.getByRole('region', { name: 'Productos rápidos' }).getByRole('button', { name: new RegExp(productName) }).click();
  await page.getByRole('button', { name: 'Consumidor final' }).click();
  await expect(display.getByText('Total a pagar')).toBeVisible();
  await expect(display.getByText(productName)).toBeVisible();
  await expect(display.locator('body')).not.toContainText('66.666.666-6');
  await display.screenshot({ path: path.join(captureDirectory, 'pantalla-cliente.png') });
  await page.screenshot({ path: path.join(captureDirectory, 'pos-rapidos.png'), fullPage: true });

  // Arqueo por billetes y monedas.
  await page.getByRole('tab', { name: 'Caja y arqueo', exact: true }).click();
  await page.getByText('Contar por billetes y monedas').click();
  await page.getByLabel('Cantidad de billetes de $5.000').fill('2');
  await page.getByLabel('Cantidad de monedas de $100').fill('3');
  await expect(page.getByTestId('denomination-total')).toHaveText('$10.300');
  await page.getByRole('button', { name: 'Usar este total' }).click();
  await expect(page.getByLabel('Efectivo contado en el cajón')).toHaveValue('10300');
  await page.screenshot({ path: path.join(captureDirectory, 'arqueo.png'), fullPage: true });
  await page.context().close();
});

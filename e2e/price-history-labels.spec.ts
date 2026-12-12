import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { hash } from 'bcryptjs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { db } from './db';

/**
 * Historial de precios y cola de etiquetas: cambiar el precio en la ficha del
 * producto deja el cambio anotado, el producto aparece en Etiquetas como
 * «cambió de precio» y, al marcarlo impreso, sale de la lista. Empresa propia
 * con un usuario Dueño.
 */
const run = randomUUID().slice(0, 8);
const password = `Precios-${randomUUID()}!`;
const email = `precios-${run}@prueba.local`;
const captureDirectory = path.join(process.cwd(), '.vercel', 'price-history-review');

let companyId = '';
let userId = '';
let productId = '';
const productName = `Leche entera ${run}`;

function requireLocalTestDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? 'postgresql://missing/missing');
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname) || !/(_test|_e2e)$/.test(url.pathname)) {
    throw new Error('Este recorrido exige una base local terminada en _test o _e2e; nunca producción.');
  }
}

async function signIn(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ baseURL, locale: 'es-CL', timezoneId: 'America/Santiago', viewport: { width: 1366, height: 900 } });
  await context.addInitScript((id) => localStorage.setItem(`tutorial-auto-off:${id}`, '1'), userId);
  const page = await context.newPage();
  await page.goto('/login');
  await page.locator('#username').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
  return page;
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  requireLocalTestDatabase();
  mkdirSync(captureDirectory, { recursive: true });
  const company = await db().company.create({ data: {
    rut: `PRC-E2E-${run}`, businessName: `Almacén ${run}`, maxUsers: 3,
    features: { create: { hasInventory: true } },
    settings: { create: {} },
  } });
  companyId = company.id;
  userId = (await db().user.create({ data: { companyId, email, passwordHash: await hash(password, 10), name: `Dueño ${run}`, role: 'OWNER' } })).id;
  productId = (await db().product.create({ data: { companyId, sku: `LECHE-${run}`, name: productName, netPrice: 1000, grossPrice: 1190 } })).id;
});

test.afterAll(async () => {
  if (!companyId) return;
  await db().user.updateMany({ where: { companyId }, data: { isActive: false } });
});

test('cambiar el precio lo anota y pide reimprimir la etiqueta', async ({ browser, baseURL }) => {
  const page = await signIn(browser, baseURL);

  await page.goto(`/dashboard/products?q=${encodeURIComponent(productName)}`);
  await page.getByRole('row', { name: new RegExp(productName) }).getByRole('button', { name: 'Editar', exact: true }).click();
  const net = page.locator('#netPrice');
  await net.fill('1200');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect.poll(async () => db().productPriceChange.count({ where: { companyId, productId } })).toBe(1);
  const change = await db().productPriceChange.findFirstOrThrow({ where: { companyId, productId } });
  expect(change).toMatchObject({ previousNetPrice: 1000, netPrice: 1200, previousGrossPrice: 1190, grossPrice: 1428, userId, labelPrintedAt: null });

  await page.getByRole('row', { name: new RegExp(productName) }).getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByText('Historial de precios').click();
  await expect(page.getByTestId('price-history')).toContainText('$1.428');
  await expect(page.getByTestId('price-history')).toContainText(`Dueño ${run}`);
  await page.screenshot({ path: path.join(captureDirectory, 'historial.png'), fullPage: true });

  await page.goto('/dashboard/inventory/labels');
  await expect(page.getByText('1 producto cambió de precio desde su última etiqueta')).toBeVisible();
  await expect(page.getByTestId('pending-labels')).toContainText(productName);
  await page.getByRole('button', { name: 'Agregar los que cambiaron de precio' }).click();
  await expect(page.getByRole('button', { name: /Imprimir 1 etiqueta/ })).toBeVisible();
  await page.screenshot({ path: path.join(captureDirectory, 'etiquetas.png'), fullPage: true });
  await page.getByRole('button', { name: 'Ya las imprimí' }).click();
  await expect.poll(async () => db().productPriceChange.count({ where: { companyId, labelPrintedAt: null } })).toBe(0);
  await expect(page.getByText(/cambió de precio desde su última etiqueta/)).toBeHidden();
  await page.context().close();
});

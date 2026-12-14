import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { STATE } from './bodega-support';
import { db, disableGuidedTour, owner } from './db';

/**
 * Historial de precios y cola de etiquetas: cambiar el precio en la ficha del
 * producto deja el cambio anotado, el producto aparece en Etiquetas como
 * «cambió de precio» y, al marcarlo impreso, sale de la lista.
 *
 * Usa la sesión compartida del dueño (`auth.setup.ts`), sin iniciar sesión por
 * pantalla: el ingreso tiene tope de intentos por IP y toda la suite corre
 * desde la misma.
 */
test.use({ ...STATE, viewport: { width: 1366, height: 900 } });

const run = randomUUID().slice(0, 8);
const productName = `Leche entera ${run}`;
const captureDirectory = path.join(process.cwd(), '.vercel', 'price-history-review');

let companyId = '';
let userId = '';
let userName = '';
let productId = '';

test.beforeAll(async () => {
  mkdirSync(captureDirectory, { recursive: true });
  ({ companyId, id: userId, name: userName } = await owner());
  await db().companyFeatures.upsert({ where: { companyId }, update: { hasInventory: true }, create: { companyId, hasInventory: true } });
  // Lo que otra corrida haya dejado en la cola no debe confundir la cuenta de esta.
  await db().productPriceChange.updateMany({ where: { companyId, labelPrintedAt: null }, data: { labelPrintedAt: new Date() } });
  productId = (await db().product.create({ data: { companyId, sku: `LECHE-${run}`, name: productName, netPrice: 1000, grossPrice: 1190 } })).id;
});

test.afterAll(async () => {
  if (productId) await db().product.updateMany({ where: { companyId, id: productId }, data: { isActive: false } });
});

test('cambiar el precio lo anota y pide reimprimir la etiqueta', async ({ page }) => {
  await disableGuidedTour(page.context());

  await page.goto(`/dashboard/products?q=${encodeURIComponent(productName)}`);
  await page.getByRole('row', { name: new RegExp(productName) }).getByRole('button', { name: 'Editar', exact: true }).click();
  await page.locator('#netPrice').fill('1200');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect.poll(async () => db().productPriceChange.count({ where: { companyId, productId } })).toBe(1);
  const change = await db().productPriceChange.findFirstOrThrow({ where: { companyId, productId } });
  expect(change).toMatchObject({ previousNetPrice: 1000, netPrice: 1200, previousGrossPrice: 1190, grossPrice: 1428, userId, labelPrintedAt: null });

  await page.getByRole('row', { name: new RegExp(productName) }).getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByText('Historial de precios').click();
  await expect(page.getByTestId('price-history')).toContainText('$1.428');
  await expect(page.getByTestId('price-history')).toContainText(userName);
  await page.screenshot({ path: path.join(captureDirectory, 'historial.png'), fullPage: true });

  await page.goto('/dashboard/inventory/labels');
  await expect(page.getByText('1 producto cambió de precio desde su última etiqueta')).toBeVisible();
  await expect(page.getByTestId('pending-labels')).toContainText(productName);
  await page.getByRole('button', { name: 'Agregar los que cambiaron de precio' }).click();
  await expect(page.getByRole('button', { name: /Imprimir 1 etiqueta/ })).toBeVisible();
  await page.screenshot({ path: path.join(captureDirectory, 'etiquetas.png'), fullPage: true });
  await page.getByRole('button', { name: 'Ya las imprimí' }).click();
  await expect.poll(async () => db().productPriceChange.count({ where: { companyId, productId, labelPrintedAt: null } })).toBe(0);
  await expect(page.getByText(/cambió de precio desde su última etiqueta/)).toBeHidden();
});

test('programar un cambio de precio para otro día y cancelarlo', async ({ page }) => {
  await disableGuidedTour(page.context());
  await page.goto(`/dashboard/products?q=${encodeURIComponent(productName)}`);
  await page.getByRole('row', { name: new RegExp(productName) }).getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByText('Programar cambio de precio').click();
  await page.locator('#schedule-net-price').fill('1500');
  await expect(page.getByText('Bruto: $1.785')).toBeVisible();
  const date = await page.locator('#schedule-date').getAttribute('min');
  expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await page.locator('#schedule-date').fill(date!);
  await page.getByRole('button', { name: 'Programar', exact: true }).click();
  await expect(page.getByTestId('price-schedules')).toContainText('Programado');
  await expect(page.getByTestId('price-schedules')).toContainText('$1.500');
  const schedule = await db().productPriceSchedule.findFirstOrThrow({ where: { companyId, productId } });
  expect(schedule).toMatchObject({ netPrice: 1500, status: 'PENDING', createdById: userId });
  // Programar no toca el precio vigente.
  expect((await db().product.findFirstOrThrow({ where: { companyId, id: productId } })).netPrice).not.toBe(1500);
  await page.screenshot({ path: path.join(captureDirectory, 'programar.png'), fullPage: true });

  await page.getByTestId('price-schedules').getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar cambio' }).click();
  await expect(page.getByTestId('price-schedules')).toContainText('Cancelado');
  await expect.poll(async () => (await db().productPriceSchedule.findFirstOrThrow({ where: { id: schedule.id } })).status).toBe('CANCELLED');
});

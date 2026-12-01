import { expect, test, type Browser, type Page } from '@playwright/test';
import { SESSION_TEST_EMAIL, SESSION_TEST_PASSWORD, db, ensureSessionTestUser } from './db';
import { login } from './support';

/**
 * Un solo dispositivo activo por usuario: una licencia no se traspasa. Cada «dispositivo» es un contexto de
 * navegador con su propia cookie. Gana el último inicio de sesión y el anterior queda fuera con un aviso.
 *
 * Es UN solo recorrido con tres ingresos a propósito: el ingreso tiene tope de 10 por minuto por IP y todos los
 * recorridos de la suite salen de la misma, así que cada ingreso de más es un riesgo de falsa alarma.
 */
test.use({ storageState: { cookies: [], origins: [] } });

let userId = '';
test.beforeAll(async () => {
  userId = (await ensureSessionTestUser()).id;
});

async function device(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ baseURL, locale: 'es-CL', timezoneId: 'America/Santiago' });
  return context.newPage();
}

async function signIn(page: Page) {
  await login(page, SESSION_TEST_EMAIL, SESSION_TEST_PASSWORD);
  await page.waitForURL(/\/dashboard(\/|$|\?)/);
}

// Una ruta autenticada cualquiera: sin sesión responde 401, con ella no.
const protectedApi = '/api/exports/inventory-movements?rango=todo';
const liveSessions = () => db().userSession.count({ where: { userId, revokedAt: null } });

test('una persona, un dispositivo: el último en entrar desplaza al anterior y el motivo queda a la vista', async ({ browser, baseURL }) => {
  const first = await device(browser, baseURL);
  const second = await device(browser, baseURL);
  try {
    const since = new Date();

    await test.step('el primer dispositivo entra y trabaja', async () => {
      await signIn(first);
      expect((await first.request.get(protectedApi)).status()).not.toBe(401);
    });

    await test.step('la misma persona entra desde otro dispositivo: el primero deja de servir', async () => {
      await signIn(second);
      expect((await second.request.get(protectedApi)).status()).not.toBe(401);
      expect((await first.request.get(protectedApi)).status()).toBe(401);
      expect(await liveSessions()).toBe(1);
    });

    await test.step('en pantalla, el desplazado vuelve al acceso con el motivo (no un cierre mudo)', async () => {
      await first.goto('/dashboard');
      await expect(first).toHaveURL(/\/login\?reason=displaced/);
      await expect(first.getByText(/iniciaste sesión en otro dispositivo/)).toBeVisible();
      // El que quedó sigue trabajando con normalidad.
      await second.goto('/dashboard');
      await expect(second).toHaveURL(/\/dashboard/);
    });

    await test.step('gana siempre el último: volver a entrar en el primero desplaza al segundo', async () => {
      await first.context().clearCookies();
      await signIn(first);
      expect((await first.request.get(protectedApi)).status()).not.toBe(401);
      expect((await second.request.get(protectedApi)).status()).toBe(401);
      expect(await liveSessions()).toBe(1);
    });

    await test.step('cada desplazamiento queda en la bitácora', async () => {
      const displacements = await db().auditLog.count({
        where: { userId, entity: 'UserSession', createdAt: { gte: since }, metadata: { path: ['reason'], equals: 'displaced_by_new_login' } },
      });
      expect(displacements).toBe(2);
    });
  } finally {
    await first.context().close();
    await second.context().close();
  }
});

import { expect, test, type Browser, type Page } from '@playwright/test';
import { SESSION_TEST_EMAIL, SESSION_TEST_PASSWORD, db, ensureSessionTestUser } from './db';
import { login } from './support';

/**
 * Un solo dispositivo activo por usuario: una licencia no se traspasa. Cada «dispositivo» es un contexto de
 * navegador con su propia cookie. Gana el último inicio de sesión y el anterior queda fuera con un aviso.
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

test('iniciar sesión en un segundo dispositivo cierra el primero y le explica por qué', async ({ browser, baseURL }) => {
  const first = await device(browser, baseURL);
  const second = await device(browser, baseURL);
  try {
    await signIn(first);
    expect((await first.request.get(protectedApi)).status()).not.toBe(401);

    // La misma persona entra desde otro dispositivo: el primero deja de servir.
    await signIn(second);
    expect((await second.request.get(protectedApi)).status()).not.toBe(401);
    expect((await first.request.get(protectedApi)).status()).toBe(401);

    // En pantalla, el dispositivo desplazado vuelve al acceso con el motivo (no un cierre mudo).
    await first.goto('/dashboard');
    await expect(first).toHaveURL(/\/login\?reason=displaced/);
    await expect(first.getByText(/iniciaste sesión en otro dispositivo/)).toBeVisible();

    // El segundo sigue trabajando con normalidad.
    await second.goto('/dashboard');
    await expect(second).toHaveURL(/\/dashboard/);

    // Y la base nunca tiene más de una sesión viva de la persona.
    expect(await db().userSession.count({ where: { userId, revokedAt: null } })).toBe(1);
  } finally {
    await first.context().close();
    await second.context().close();
  }
});

test('gana siempre el último: volver a entrar en el primero desplaza al segundo', async ({ browser, baseURL }) => {
  const first = await device(browser, baseURL);
  const second = await device(browser, baseURL);
  try {
    await signIn(first);
    await signIn(second);
    expect((await first.request.get(protectedApi)).status()).toBe(401);

    await first.context().clearCookies();
    await signIn(first);
    expect((await first.request.get(protectedApi)).status()).not.toBe(401);
    expect((await second.request.get(protectedApi)).status()).toBe(401);
    expect(await db().userSession.count({ where: { userId, revokedAt: null } })).toBe(1);
  } finally {
    await first.context().close();
    await second.context().close();
  }
});

test('el desplazamiento queda en la bitácora con el dispositivo que perdió la sesión', async ({ browser, baseURL }) => {
  const first = await device(browser, baseURL);
  const second = await device(browser, baseURL);
  try {
    const since = new Date();
    await signIn(first);
    await signIn(second);
    const audit = await db().auditLog.findFirst({
      where: { userId, entity: 'UserSession', createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      select: { metadata: true },
    });
    expect(audit?.metadata).toMatchObject({ reason: 'displaced_by_new_login' });
  } finally {
    await first.context().close();
    await second.context().close();
  }
});

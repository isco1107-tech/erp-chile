/**
 * Ciclo de vida de empresas y usuarios contra PostgreSQL REAL (solo una base local cuyo nombre
 * termina en `_test`, con las migraciones aplicadas):
 *
 *   WAREHOUSE_TEST_DATABASE_URL=postgresql://postgres:test@localhost:5432/erp_test \
 *     npx jest tests/tenant-lifecycle-db.test.ts
 *
 * Lo que protege: la empresa nunca queda sin Dueño (ni con dos degradaciones simultáneas), la
 * transferencia de propiedad es atómica, una invitación se acepta solo por el hash de su token,
 * un correo se resuelve sin importar mayúsculas, la bitácora no se puede reescribir ni borrar, y
 * el cron de ciclo de vida suspende pruebas vencidas y suelta eliminaciones huérfanas.
 */
import type { PrismaClient } from '@prisma/client';

jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn() }));
jest.mock('@/lib/observability', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

const TEST_URL = process.env.WAREHOUSE_TEST_DATABASE_URL;

function isSafeTestDatabase(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname) && /_test$/.test(parsed.pathname.replace(/^\//, ''));
  } catch {
    return false;
  }
}

const describeDb = isSafeTestDatabase(TEST_URL) ? describe : describe.skip;

describeDb('ciclo de vida de empresas y usuarios contra PostgreSQL', () => {
  jest.setTimeout(60_000);

  let prisma: PrismaClient;
  let users: typeof import('@/lib/services/users.service');
  let lifecycle: typeof import('@/modules/platform/services/company-lifecycle.service');
  let accountEmail: typeof import('@/lib/auth/account-email');
  const suffix = Math.random().toString(36).slice(2, 8);
  const companyIds: string[] = [];

  async function newCompany(extra: { status?: 'ACTIVE' | 'TRIAL' | 'SUSPENDED' | 'PENDING_DELETION'; trialEndsAt?: Date; deletionScheduledAt?: Date } = {}) {
    const company = await prisma.company.create({
      data: { businessName: `Ciclo ${suffix} ${companyIds.length}`, status: extra.status ?? 'ACTIVE', trialEndsAt: extra.trialEndsAt, deletionScheduledAt: extra.deletionScheduledAt, maxUsers: 10 },
    });
    companyIds.push(company.id);
    return company;
  }

  async function newUser(companyId: string, role: 'OWNER' | 'ADMIN' | 'SALES', label: string, isActive = true) {
    return prisma.user.create({
      data: { companyId, role, isActive, name: label, email: `${label}-${suffix}-${companyIds.length}@ciclo.test`, passwordHash: 'x' },
    });
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_URL;
    process.env.TOTP_ENCRYPTION_KEY = process.env.TOTP_ENCRYPTION_KEY || 'clave-de-prueba-de-al-menos-32-caracteres!!';
    ({ prisma } = await import('@/lib/prisma'));
    users = await import('@/lib/services/users.service');
    lifecycle = await import('@/modules/platform/services/company-lifecycle.service');
    accountEmail = await import('@/lib/auth/account-email');
  });

  afterAll(async () => {
    if (companyIds.length > 0) {
      await prisma.$transaction([
        prisma.$executeRaw`SELECT set_config('aether.audit_purge', 'on', true)`,
        prisma.auditLog.deleteMany({ where: { companyId: { in: companyIds } } }),
      ]);
      await prisma.invitation.deleteMany({ where: { companyId: { in: companyIds } } });
      await prisma.userSession.deleteMany({ where: { companyId: { in: companyIds } } });
      await prisma.companyErasureRequest.deleteMany({ where: { companyId: { in: companyIds } } });
      await prisma.user.deleteMany({ where: { companyId: { in: companyIds } } });
      await prisma.company.deleteMany({ where: { id: { in: companyIds } } });
    }
    await prisma.$disconnect();
  });

  describe('Dueños', () => {
    it('el último Dueño activo no se degrada, suspende ni elimina', async () => {
      const company = await newCompany();
      const owner = await newUser(company.id, 'OWNER', 'dueno');
      const admin = await newUser(company.id, 'ADMIN', 'admin');
      // Un Administrador no puede tocar al Dueño (jerarquía) y el Dueño no se toca a sí mismo.
      await expect(users.changeUserRole(company.id, admin.id, owner.id, 'ADMIN', 'ADMIN')).rejects.toThrow();
      // Con otro Dueño, que intente dejar sin Dueño a la empresa.
      const second = await newUser(company.id, 'OWNER', 'segundo');
      await users.changeUserRole(company.id, second.id, owner.id, 'ADMIN', 'OWNER');
      await expect(users.toggleUserStatus(company.id, owner.id, second.id, 'OWNER')).rejects.toThrow(users.LAST_OWNER_ERROR);
      await expect(users.deleteUser(company.id, owner.id, second.id, 'OWNER')).rejects.toThrow();
      expect((await prisma.user.findUniqueOrThrow({ where: { id: second.id } })).role).toBe('OWNER');
    });

    it('dos Dueños que se degradan a la vez dejan uno (bloqueo de la empresa)', async () => {
      const company = await newCompany();
      const a = await newUser(company.id, 'OWNER', 'a');
      const b = await newUser(company.id, 'OWNER', 'b');
      const results = await Promise.allSettled([
        users.changeUserRole(company.id, a.id, b.id, 'ADMIN', 'OWNER'),
        users.changeUserRole(company.id, b.id, a.id, 'ADMIN', 'OWNER'),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(await prisma.user.count({ where: { companyId: company.id, role: 'OWNER', isActive: true } })).toBe(1);
    });

    it('transferir la propiedad cambia ambos roles en un paso', async () => {
      const company = await newCompany();
      const owner = await newUser(company.id, 'OWNER', 'dueno');
      const sales = await newUser(company.id, 'SALES', 'vendedor');
      const suspended = await newUser(company.id, 'SALES', 'suspendido', false);
      await expect(users.transferOwnership(company.id, owner.id, suspended.id)).rejects.toThrow(/suspendida/);
      await expect(users.transferOwnership(company.id, sales.id, owner.id)).rejects.toThrow(/Solo un Dueño/);
      const { newOwner, previousOwner } = await users.transferOwnership(company.id, owner.id, sales.id);
      expect(newOwner.role).toBe('OWNER');
      expect(previousOwner.role).toBe('ADMIN');
      expect(await prisma.user.count({ where: { companyId: company.id, role: 'OWNER' } })).toBe(1);
    });

    it('no se transfiere a alguien de otra empresa', async () => {
      const company = await newCompany();
      const other = await newCompany();
      const owner = await newUser(company.id, 'OWNER', 'dueno');
      const stranger = await newUser(other.id, 'SALES', 'ajeno');
      await expect(users.transferOwnership(company.id, owner.id, stranger.id)).rejects.toThrow('Usuario no encontrado');
    });
  });

  describe('invitaciones y correos', () => {
    it('la invitación se guarda con hash y se acepta solo con el token del enlace', async () => {
      const company = await newCompany();
      const issued = await users.inviteUser(company.id, { email: `  Nueva-${suffix}@Ciclo.TEST `, role: 'SALES' });
      expect(issued.email).toBe(`nueva-${suffix}@ciclo.test`);
      const row = await prisma.invitation.findUniqueOrThrow({ where: { id: issued.id } });
      expect(row.token).toBeNull();
      expect(row.tokenHash).not.toBe(issued.token);
      expect(await users.getInvitationToken(company.id, issued.id)).toBe(issued.token);
      // Con el hash (lo que tendría quien lea la base) no se entra.
      await expect(users.acceptInvitation(row.tokenHash!, { name: 'Intrusa', password: 'Clave-Segura-2026!', acceptTerms: true })).rejects.toThrow();
      const accepted = await users.acceptInvitation(issued.token, { name: 'Nueva', password: 'Clave-Segura-2026!', acceptTerms: true });
      expect(accepted).toBeTruthy();
      const after = await prisma.invitation.findUniqueOrThrow({ where: { id: issued.id } });
      expect(after.acceptedAt).not.toBeNull();
      expect(after.tokenEncrypted).toBeNull();
      // Reusar el enlace no crea otra cuenta.
      await expect(users.acceptInvitation(issued.token, { name: 'Otra', password: 'Clave-Segura-2026!', acceptTerms: true })).rejects.toThrow();
      expect(await prisma.user.count({ where: { email: `nueva-${suffix}@ciclo.test` } })).toBe(1);
    });

    it('un correo con mayúsculas se resuelve a su cuenta y cuenta como tomado', async () => {
      const company = await newCompany();
      const user = await newUser(company.id, 'SALES', 'Mixto');
      expect(await accountEmail.findAccountIdByEmail(prisma, user.email.toUpperCase())).toBe(user.id);
      expect(await accountEmail.accountEmailTaken(prisma, user.email.toUpperCase())).toBe(true);
      await expect(users.inviteUser(company.id, { email: user.email.toUpperCase(), role: 'SALES' })).rejects.toThrow();
    });
  });

  describe('bitácora inmutable', () => {
    it('no se edita ni se borra; borrar a la persona solo anula su referencia', async () => {
      const company = await newCompany();
      const user = await newUser(company.id, 'SALES', 'auditado');
      const log = await prisma.auditLog.create({ data: { companyId: company.id, userId: user.id, userEmail: user.email, action: 'UPDATE', entity: 'User', entityId: user.id } });
      await expect(prisma.auditLog.updateMany({ where: { id: log.id }, data: { entity: 'Otra' } })).rejects.toThrow();
      await expect(prisma.auditLog.deleteMany({ where: { id: log.id } })).rejects.toThrow();
      await prisma.user.delete({ where: { id: user.id } });
      const kept = await prisma.auditLog.findUniqueOrThrow({ where: { id: log.id } });
      expect(kept.userId).toBeNull();
      expect(kept.userEmail).toBe(user.email);
    });
  });

  describe('cron de ciclo de vida', () => {
    it('suspende pruebas vencidas, suelta eliminaciones sin solicitud y limpia lo viejo', async () => {
      const now = new Date();
      const day = 86_400_000;
      const expired = await newCompany({ status: 'TRIAL', trialEndsAt: new Date(now.getTime() - day) });
      const running = await newCompany({ status: 'TRIAL', trialEndsAt: new Date(now.getTime() + 5 * day) });
      const orphan = await newCompany({ status: 'PENDING_DELETION', deletionScheduledAt: new Date(now.getTime() + day) });
      const pending = await newCompany({ status: 'PENDING_DELETION', deletionScheduledAt: new Date(now.getTime() + day) });
      await prisma.companyErasureRequest.create({
        data: { companyId: pending.id, kind: 'DELETE', companyRut: '', companyName: 'x', codeHash: `h-${suffix}`, notBefore: new Date(now.getTime() + day), expiresAt: new Date(now.getTime() + 8 * day) },
      });
      const lapsed = await newCompany({ status: 'PENDING_DELETION', deletionScheduledAt: new Date(now.getTime() - 9 * day) });
      await prisma.companyErasureRequest.create({
        data: { companyId: lapsed.id, kind: 'DELETE', companyRut: '', companyName: 'x', codeHash: `h2-${suffix}`, notBefore: new Date(now.getTime() - 9 * day), expiresAt: new Date(now.getTime() - 2 * day) },
      });
      const owner = await newUser(running.id, 'OWNER', 'sesiones');
      await prisma.userSession.create({ data: { userId: owner.id, companyId: running.id, tokenHash: `old-${suffix}`, revokedAt: new Date(now.getTime() - 100 * day), expiresAt: new Date(now.getTime() - 100 * day) } });
      await prisma.invitation.create({ data: { companyId: running.id, email: `vieja-${suffix}@ciclo.test`, tokenHash: `inv-${suffix}`, tokenEncrypted: 'x.y.z', expiresAt: new Date(now.getTime() - 100 * day) } });
      await prisma.invitation.create({ data: { companyId: running.id, email: `vencida-${suffix}@ciclo.test`, tokenHash: `inv2-${suffix}`, tokenEncrypted: 'x.y.z', expiresAt: new Date(now.getTime() - day) } });

      const run = await lifecycle.runCompanyLifecycle(now);
      expect(run.failures).toEqual([]);

      const status = async (id: string) => (await prisma.company.findUniqueOrThrow({ where: { id } })).status;
      expect(await status(expired.id)).toBe('SUSPENDED');
      expect(await status(running.id)).toBe('TRIAL');
      expect(await status(orphan.id)).toBe('SUSPENDED');
      expect(await status(pending.id)).toBe('PENDING_DELETION');
      expect(await status(lapsed.id)).toBe('SUSPENDED');
      expect((await prisma.company.findUniqueOrThrow({ where: { id: orphan.id } })).deletionScheduledAt).toBeNull();
      expect(await prisma.userSession.count({ where: { tokenHash: `old-${suffix}` } })).toBe(0);
      expect(await prisma.invitation.count({ where: { email: `vieja-${suffix}@ciclo.test` } })).toBe(0);
      const stale = await prisma.invitation.findFirstOrThrow({ where: { email: `vencida-${suffix}@ciclo.test` } });
      expect(stale.tokenEncrypted).toBeNull();

      // Correrlo otra vez no cambia nada más.
      const again = await lifecycle.runCompanyLifecycle(now);
      expect(again).toMatchObject({ trialsSuspended: 0, pendingDeletionsReleased: 0, deletionRequestsExpired: 0 });
    });
  });
});

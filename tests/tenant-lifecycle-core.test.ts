/**
 * Núcleo puro del ciclo de vida de empresas y usuarios (sin base):
 * correos de cuenta, token de invitación, transiciones de estado de la empresa,
 * identificador tributario de contactos por país y receptor del DTE.
 * Lo que necesita Postgres real está en `tests/tenant-lifecycle-db.test.ts`.
 */
jest.mock('@/lib/observability', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { accountEmailSchema, normalizeAccountEmail } from '@/lib/auth/account-email';
import {
  decryptInvitationToken,
  encryptInvitationToken,
  hashInvitationToken,
  invitationTokenColumns,
  newInvitationToken,
} from '@/lib/auth/invitation-token';
import {
  canRequestDeletion,
  markPendingDeletion,
  releasePendingDeletion,
  statusOnDeletionRequest,
  trialEndFromDays,
  trialExpired,
} from '@/lib/company-lifecycle';
import { isLegalEntityType, LEGAL_ENTITY_LABELS, LEGAL_ENTITY_TYPES } from '@/lib/legal-entity';
import { chileanRutOf, dteReceiverOf, lacksChileanRut, RECEIVER_WITHOUT_RUT_ERROR, resolveContactTaxId } from '@/modules/contacts/tax-id';
import { contactCreateSchema, contactUpdateSchema } from '@/modules/contacts/schema';
import { siiCode } from '@/lib/chile/dte/codes';

describe('correo de cuenta', () => {
  it('se normaliza a minúsculas y sin espacios, en el esquema y en el helper', () => {
    expect(normalizeAccountEmail('  Ana.Perez@MiEmpresa.CL ')).toBe('ana.perez@miempresa.cl');
    expect(accountEmailSchema().parse(' Ana@X.cl ')).toBe('ana@x.cl');
    expect(accountEmailSchema('Correo malo').safeParse('no-es-correo').error?.issues[0]?.message).toBe('Correo malo');
  });
});

describe('token de invitación', () => {
  const previous = process.env.TOTP_ENCRYPTION_KEY;
  beforeAll(() => {
    process.env.TOTP_ENCRYPTION_KEY = 'clave-de-prueba-de-al-menos-32-caracteres!!';
  });
  afterAll(() => {
    process.env.TOTP_ENCRYPTION_KEY = previous;
  });

  it('la base guarda el hash y el cifrado, nunca el token en claro', () => {
    const token = newInvitationToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const columns = invitationTokenColumns(token);
    expect(columns.token).toBeNull();
    expect(columns.tokenHash).toBe(hashInvitationToken(token));
    expect(columns.tokenHash).not.toContain(token);
    expect(columns.tokenEncrypted).not.toContain(token);
    expect(decryptInvitationToken(columns.tokenEncrypted)).toBe(token);
  });

  it('el hash ignora espacios del enlace copiado y difiere entre tokens', () => {
    const token = newInvitationToken();
    expect(hashInvitationToken(` ${token}\n`)).toBe(hashInvitationToken(token));
    expect(hashInvitationToken(newInvitationToken())).not.toBe(hashInvitationToken(token));
  });

  it('un cifrado manipulado o vacío no se descifra (devuelve null, no lanza)', () => {
    const stored = encryptInvitationToken(newInvitationToken())!;
    const [iv, tag, data] = stored.split('.');
    const tampered = [iv, tag, Buffer.from('otra cosa').toString('base64')].join('.');
    expect(decryptInvitationToken(tampered)).toBeNull();
    expect(decryptInvitationToken(data!)).toBeNull();
    expect(decryptInvitationToken(null)).toBeNull();
  });
});

describe('estados de la empresa', () => {
  const now = new Date('2026-12-03T12:00:00Z');

  it('solo se pide eliminar una empresa que no opera', () => {
    expect(canRequestDeletion('SUSPENDED')).toBe(true);
    expect(canRequestDeletion('CANCELLED')).toBe(true);
    expect(canRequestDeletion('PENDING_DELETION')).toBe(true);
    expect(canRequestDeletion('ACTIVE')).toBe(false);
    expect(canRequestDeletion('TRIAL')).toBe(false);
    expect(statusOnDeletionRequest('SUSPENDED')).toBe('PENDING_DELETION');
    expect(statusOnDeletionRequest('CANCELLED')).toBe('CANCELLED');
  });

  it('la prueba vence solo en TRIAL y con fecha pasada', () => {
    expect(trialExpired({ status: 'TRIAL', trialEndsAt: new Date('2026-12-01') }, now)).toBe(true);
    expect(trialExpired({ status: 'TRIAL', trialEndsAt: now }, now)).toBe(true);
    expect(trialExpired({ status: 'TRIAL', trialEndsAt: new Date('2026-12-31') }, now)).toBe(false);
    expect(trialExpired({ status: 'TRIAL', trialEndsAt: null }, now)).toBe(false);
    expect(trialExpired({ status: 'ACTIVE', trialEndsAt: new Date('2026-01-01') }, now)).toBe(false);
  });

  it('los días de prueba terminan al final del día (UTC)', () => {
    expect(trialEndFromDays(7, now).toISOString()).toBe('2026-12-10T23:59:59.999Z');
  });

  it('marcar y liberar la eliminación son escrituras condicionadas por estado', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const db = { company: { updateMany } };
    const when = new Date('2026-12-10T00:00:00Z');
    await markPendingDeletion(db, 'c1', when);
    expect(updateMany).toHaveBeenNthCalledWith(1, { where: { id: 'c1', status: 'SUSPENDED' }, data: { status: 'PENDING_DELETION', deletionScheduledAt: when } });
    expect(updateMany).toHaveBeenNthCalledWith(2, { where: { id: 'c1', status: 'CANCELLED' }, data: { deletionScheduledAt: when } });
    updateMany.mockClear();
    expect(await releasePendingDeletion(db, 'c1')).toBe(true);
    expect(updateMany.mock.calls[0][0]).toEqual({ where: { id: 'c1', status: 'PENDING_DELETION' }, data: { status: 'SUSPENDED', deletionScheduledAt: null } });
    updateMany.mockResolvedValue({ count: 0 });
    expect(await releasePendingDeletion(db, 'c1')).toBe(false);
  });

  it('las formas jurídicas tienen etiqueta y se validan', () => {
    for (const type of LEGAL_ENTITY_TYPES) expect(LEGAL_ENTITY_LABELS[type]).toBeTruthy();
    expect(isLegalEntityType('NONPROFIT')).toBe(true);
    expect(isLegalEntityType('SPA')).toBe(false);
  });
});

describe('identificador tributario de contactos', () => {
  it('Chile (o sin país) exige RUT válido y se guarda igual que siempre', () => {
    expect(resolveContactTaxId({ rut: '76.086.428-5' })).toEqual({ ok: true, rut: '76.086.428-5', rutClean: '760864285', countryCode: null, taxIdType: null });
    expect(resolveContactTaxId({ rut: '760864285', countryCode: 'cl' })).toMatchObject({ ok: true, rut: '76.086.428-5', countryCode: null });
    expect(resolveContactTaxId({ rut: '' })).toMatchObject({ ok: false, field: 'rut' });
    expect(resolveContactTaxId({ rut: '11.111.111-2' })).toMatchObject({ ok: false, field: 'rut' });
  });

  it('otro país: el identificador es opcional y se valida con su tipo', () => {
    expect(resolveContactTaxId({ countryCode: 'US' })).toEqual({ ok: true, rut: '', rutClean: null, countryCode: 'US', taxIdType: null });
    const cuit = resolveContactTaxId({ countryCode: 'AR', taxIdType: 'CUIT', rut: '20-12345678-6' });
    expect(cuit).toMatchObject({ ok: true, countryCode: 'AR', taxIdType: 'CUIT' });
    // Con prefijo de país y tipo: nunca choca con un RUT chileno con los mismos dígitos.
    if (cuit.ok) expect(cuit.rutClean).toBe('AR-CUIT-20123456786');
    expect(resolveContactTaxId({ countryCode: 'AR', taxIdType: 'CUIT', rut: '20-12345678-0' })).toMatchObject({ ok: false, field: 'rut' });
    expect(resolveContactTaxId({ countryCode: 'AR', taxIdType: 'CNPJ', rut: '1' })).toMatchObject({ ok: false, field: 'taxIdType' });
    expect(resolveContactTaxId({ countryCode: 'XX' })).toMatchObject({ ok: false, field: 'countryCode' });
    // Una persona extranjera también vale (DNI no es de empresa, pero un contacto puede ser persona).
    expect(resolveContactTaxId({ countryCode: 'AR', taxIdType: 'DNI', rut: '12345678' })).toMatchObject({ ok: true, taxIdType: 'DNI' });
  });

  it('el esquema de alta y el de edición usan la misma regla', () => {
    const base = { razonSocial: 'Cliente Exterior LLC' };
    expect(contactCreateSchema.safeParse({ ...base, countryCode: 'US' }).success).toBe(true);
    expect(contactCreateSchema.safeParse({ ...base }).success).toBe(false);
    expect(contactCreateSchema.safeParse({ ...base, rut: '76.086.428-5' }).success).toBe(true);
    const bad = contactCreateSchema.safeParse({ ...base, rut: '11.111.111-2' });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.path).toEqual(['rut']);
    // Editar otra cosa no exige reenviar el RUT.
    expect(contactUpdateSchema.safeParse({ razonSocial: 'Nuevo nombre' }).success).toBe(true);
    expect(contactUpdateSchema.safeParse({ rut: 'basura' }).success).toBe(false);
  });

  it('solo un contacto chileno con RUT es receptor de factura', () => {
    const chileno = { rut: '76.086.428-5', rutClean: '760864285', countryCode: null, razonSocial: 'Cliente SpA', giro: 'Comercio', address: 'Calle 1', comuna: 'Santiago' };
    const extranjero = { rut: '20-12345678-6', rutClean: 'AR-CUIT-20123456786', countryCode: 'AR', razonSocial: 'Cliente SA', giro: null, address: null, comuna: null };
    const sinId = { ...extranjero, rut: '', rutClean: null, countryCode: 'US' };
    expect(chileanRutOf(chileno)).toBe('76.086.428-5');
    expect(chileanRutOf(extranjero)).toBeNull();
    expect(lacksChileanRut(chileno)).toBe(false);
    expect(lacksChileanRut(extranjero)).toBe(true);
    expect(lacksChileanRut(sinId)).toBe(true);

    expect(dteReceiverOf(chileno, siiCode('FACTURA_33'))).toMatchObject({ rut: '76.086.428-5', businessName: 'Cliente SpA' });
    // Boleta a un extranjero: consumidor final. Factura: se rechaza (la venta vuelve atrás).
    expect(dteReceiverOf(extranjero, siiCode('BOLETA_39'))).toBeNull();
    expect(() => dteReceiverOf(sinId, siiCode('FACTURA_33'))).toThrow(RECEIVER_WITHOUT_RUT_ERROR);
    expect(() => dteReceiverOf(extranjero, siiCode('NOTA_CREDITO_61'))).toThrow(RECEIVER_WITHOUT_RUT_ERROR);
  });
});

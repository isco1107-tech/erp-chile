import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import type { Company, Role, TenantStatus } from '@prisma/client';
import { CHILE } from '@/lib/country';
import { resolveCompanyTaxId } from '../tax-id';
import { DEFAULT_FEATURES } from '@/lib/auth/modules';
import { ensureChartOfAccounts } from '@/modules/accounting/services/chart-setup.service';
import { seedChartOfAccounts } from '@/modules/accounting/chart-of-accounts';
import { BATCH_TX_OPTIONS } from '@/lib/prisma-tx';
import { accountEmailTaken, normalizeAccountEmail } from '@/lib/auth/account-email';
import { isUniqueConstraintError, constraintInvolves } from '@/lib/prisma-errors';
import { setDisabledNavItems } from '@/modules/workspace/services/workspace.service';
import { assertDefaultDomainAvailable } from '@/lib/hosting/default-domain.service';
import type { CompanyCreateInput, CompanyPlanUpdateInput } from '../schema';

/**
 * Crea el tenant, sus feature flags, su bodega principal y su primer usuario
 * administrador en una sola transacción: una empresa a medio crear —sin usuario
 * o sin features— no sería accesible ni corregible desde la propia app.
 *
 * Si el correo del administrador ya tiene cuenta (dueño de otra empresa), no
 * se crea un usuario nuevo —el correo es único—: se lo vincula como Dueño vía
 * `CompanyMembership` y se activa `hasMultiCompany`, así entra con su misma
 * contraseña y al iniciar sesión elige en qué empresa trabajar.
 *
 * `mustChangePassword` obliga al administrador nuevo a elegir su propia clave en
 * el primer ingreso (la inicial la puso otra persona, no él).
 *
 * `provisioningKey` (el id de la orden de la Supersuite) hace el alta
 * idempotente: si ya hay una empresa creada con esa clave se devuelve esa, sin
 * crear otra, aunque no tenga identificador tributario con qué reconocerla.
 *
 * Todo —empresa, módulos, configuración, bodega, Dueño y, con Contabilidad, el
 * plan de cuentas— nace en UNA transacción: o queda la empresa lista para
 * operar o no queda nada.
 */
export async function createTenant(
  input: CompanyCreateInput,
  options: { mustChangePassword?: boolean; provisioningKey?: string; trialEndsAt?: Date | null } = {}
): Promise<{ company: Company; linkedExistingUser: boolean; alreadyProvisioned?: boolean }> {
  if (options.provisioningKey) {
    const provisioned = await prisma.company.findUnique({ where: { provisioningKey: options.provisioningKey } });
    if (provisioned) return { company: provisioned, linkedExistingUser: false, alreadyProvisioned: true };
  }

  const taxId = resolveCompanyTaxId(input);
  if (!taxId.ok) throw new Error(taxId.error);
  const rut = taxId.formatted;
  const isChile = taxId.countryCode === CHILE;

  // Sin identificador (empresa de otro país) la base guarda NULL: varias conviven y no hay con qué comparar.
  const existingCompany = rut ? await prisma.company.findUnique({ where: { rut } }) : null;
  if (existingCompany) throw new Error('Ya existe una empresa registrada con ese identificador tributario (RUT en Chile)');

  // Sin distinguir mayúsculas: "Ana@x.cl" y "ana@x.cl" son la misma persona, y
  // el índice único de la base sí los distingue (crearía una cuenta duplicada).
  const adminEmail = normalizeAccountEmail(input.adminEmail);
  const existingUser = await prisma.user.findFirst({
    where: { email: { equals: adminEmail, mode: 'insensitive' } },
    select: { id: true, companyId: true },
  });
  if (existingUser && !existingUser.companyId) {
    throw new Error('Ese correo es de una cuenta de plataforma sin empresa; usa otro correo para el administrador');
  }
  if (!existingUser && !input.adminPassword) throw new Error('Ingresa la contraseña inicial del administrador');

  // El dominio ya comprado con el que nacerán sus páginas: no puede ser de otra empresa (ni de una de sus páginas).
  // El índice único de la base respalda esta revisión si dos altas lo piden a la vez.
  if (input.defaultDomain) await assertDefaultDomainAvailable(input.defaultDomain, null);

  const passwordHash = existingUser ? null : await bcrypt.hash(input.adminPassword!, 12);
  const features = existingUser ? { ...input.features, hasMultiCompany: true } : input.features;

  const run = () => prisma.$transaction(async (tx) => {
    const company = await tx.company.create({
      data: {
        rut,
        taxIdType: taxId.taxIdType,
        ...(options.provisioningKey ? { provisioningKey: options.provisioningKey } : {}),
        ...(options.trialEndsAt ? { trialEndsAt: options.trialEndsAt } : {}),
        ...(input.legalEntityType ? { legalEntityType: input.legalEntityType } : {}),
        businessName: input.businessName,
        email: input.email || undefined,
        status: input.status,
        planName: input.planName,
        maxUsers: input.maxUsers,
        maxWarehouses: input.maxWarehouses,
        // Sin valor, la columna usa su default (el tope que regía hasta ahora).
        ...(input.maxWebSites !== undefined ? { maxWebSites: input.maxWebSites } : {}),
        features: { create: features },
        // Sin esto, una empresa nueva quedaba sin `CompanySettings` hasta que
        // alguien guardara el formulario de Configuración por primera vez —
        // cualquier lectura que asumiera la fila existente (el wizard de
        // onboarding, `getCompanySettings`) fallaba o tenía que manejar el
        // caso nulo a mano. Todos los campos tienen default en el schema, así
        // que un `create: {}` basta. El dominio predeterminado (si lo tiene) nace con ella.
        settings: {
          create: {
            ...(input.defaultDomain ? { defaultDomain: input.defaultDomain } : {}),
            // País, moneda e impuesto. En Chile el IVA es el del SII: no se toca y solo se guarda lo que se pidió.
            ...(isChile
              ? { ...(input.baseCurrency ? { baseCurrency: input.baseCurrency } : {}) }
              : {
                  countryCode: taxId.countryCode,
                  baseCurrency: input.baseCurrency!,
                  taxName: input.taxName!,
                  taxRateBps: Math.round(input.taxRatePercent! * 100),
                }),
          },
        },
      },
    });

    await tx.warehouse.create({
      data: { companyId: company.id, name: 'Bodega Principal', code: 'PRINCIPAL', isDefault: true },
    });

    if (existingUser) {
      await tx.companyMembership.create({ data: { userId: existingUser.id, companyId: company.id, role: 'OWNER' } });
    } else {
      // Doble chequeo dentro de la transacción: otra alta pudo crear la cuenta entretanto.
      if (await accountEmailTaken(tx, adminEmail)) throw new Error('Ese correo ya tiene cuenta; vuelve a enviar la orden para vincularlo');
      await tx.user.create({
        data: {
          email: adminEmail,
          passwordHash: passwordHash!,
          name: input.adminName,
          role: 'OWNER',
          companyId: company.id,
          ...(taxId.countryCode !== CHILE ? { residenceCountry: taxId.countryCode } : {}),
          mustChangePassword: options.mustChangePassword ?? false,
        },
      });
    }

    // Antes se sembraba fuera de la transacción y, si fallaba, quedaba una
    // empresa con Contabilidad pero sin plan de cuentas. Son ~50 escrituras:
    // por eso la transacción usa el timeout extendido de lotes.
    if (input.features.hasAccounting) {
      await seedChartOfAccounts(tx, company.id, 'COMMERCE');
    }

    return company;
  }, BATCH_TX_OPTIONS);

  try {
    const created = await run();
    return { company: created, linkedExistingUser: Boolean(existingUser) };
  } catch (error) {
    // Dos entregas simultáneas de la misma orden: la segunda choca con la clave
    // única y devuelve la empresa que creó la primera.
    if (options.provisioningKey && isUniqueConstraintError(error) && constraintInvolves(error, 'provisioningKey')) {
      const provisioned = await prisma.company.findUnique({ where: { provisioningKey: options.provisioningKey } });
      if (provisioned) return { company: provisioned, linkedExistingUser: false, alreadyProvisioned: true };
    }
    throw error;
  }
}

export async function updateTenantPlan(companyId: string, input: CompanyPlanUpdateInput): Promise<Company> {
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new Error('Empresa no encontrada');

  const updated = await prisma.$transaction(async (tx) => {
    await tx.companyFeatures.upsert({
      where: { companyId },
      update: input.features,
      create: { companyId, ...input.features },
    });

    return tx.company.update({
      where: { id: companyId },
      data: {
        planName: input.planName,
        maxUsers: input.maxUsers,
        maxWarehouses: input.maxWarehouses,
        // `undefined` = no tocar: quien no habla de sitios no puede resetear el tope fijado por la Supersuite.
        ...(input.maxWebSites !== undefined ? { maxWebSites: input.maxWebSites } : {}),
      },
    });
  });

  // Activar Contabilidad deja lista la contabilidad automática: siembra el
  // plan de cuentas si falta (no-op si ya existe). Apagarla no borra nada:
  // el plan y los asientos quedan, solo se dejan de generar asientos nuevos.
  if (input.features.hasAccounting) await ensureChartOfAccounts(companyId);
  // Pantallas del menú apagadas: la misma lista que la empresa edita en Configuración → Módulos y menú.
  if (input.disabledNavItems) await setDisabledNavItems(companyId, input.disabledNavItems);
  return updated;
}

export async function setTenantStatus(companyId: string, status: TenantStatus): Promise<Company> {
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new Error('Empresa no encontrada');
  return prisma.company.update({ where: { id: companyId }, data: { status } });
}

/**
 * Válvula de emergencia: si una empresa activa la lista de IPs sin agregar
 * la propia y queda bloqueada, nadie de adentro puede volver a entrar para
 * arreglarlo — solo la Supersuite (orden `seguridad.ip.liberar`) puede. Apaga la restricción sin borrar las
 * entradas ya configuradas, para que el cliente las revise y las corrija
 * antes de reactivarla.
 */
export async function disableTenantIpAllowlist(companyId: string): Promise<void> {
  const settings = await prisma.companySettings.findUnique({ where: { companyId } });
  if (!settings) throw new Error('Esta empresa no tiene configuración inicializada');
  await prisma.companySettings.update({ where: { companyId }, data: { ipAllowlistEnabled: false } });
}

export interface TenantMembership {
  id: string;
  userEmail: string;
  userName: string;
  role: string;
  createdAt: Date;
}

/**
 * Vincula (módulo `hasMultiCompany`) a un usuario YA EXISTENTE de OTRA
 * empresa como miembro adicional de esta — no crea cuenta ni la mueve de su
 * empresa hogar (`User.companyId`), solo le da una identidad secundaria acá
 * (ver `CompanyMembership`, `switch-company.actions.ts`). Solo la Supersuite
 * (orden `acceso.otorgar`) puede hacerlo: es la única forma de que un login administre 2+ empresas,
 * no hay autoservicio para evitar que un OWNER se auto-invite a otra
 * empresa del SaaS.
 *
 * Vincular enciende `hasMultiCompany` en esta empresa: sin el módulo la
 * membresía no se puede usar (guards la ignora), y antes quedaba creada pero
 * inactiva sin que nada lo avisara. El correo se busca sin distinguir
 * mayúsculas, igual que se escribe en el formulario.
 */
export async function grantCompanyMembership(companyId: string, userEmail: string, role: Role): Promise<TenantMembership> {
  const user = await prisma.user.findFirst({
    where: { email: { equals: userEmail.trim(), mode: 'insensitive' } },
    select: { id: true, name: true, email: true, companyId: true },
  });
  if (!user) throw new Error('No existe ningún usuario con ese correo');
  if (user.companyId === companyId) throw new Error('Este usuario ya pertenece a esta empresa como su empresa hogar');

  const membership = await prisma.$transaction(async (tx) => {
    const saved = await tx.companyMembership.upsert({
      where: { userId_companyId: { userId: user.id, companyId } },
      update: { role },
      create: { userId: user.id, companyId, role },
    });
    await tx.companyFeatures.upsert({
      where: { companyId },
      update: { hasMultiCompany: true },
      create: { companyId, ...DEFAULT_FEATURES, hasMultiCompany: true },
    });
    return saved;
  });
  return { id: membership.id, userEmail: user.email, userName: user.name, role: membership.role, createdAt: membership.createdAt };
}

export async function revokeCompanyMembership(companyId: string, membershipId: string): Promise<void> {
  const result = await prisma.companyMembership.deleteMany({ where: { id: membershipId, companyId } });
  if (result.count === 0) throw new Error('Membresía no encontrada');
}

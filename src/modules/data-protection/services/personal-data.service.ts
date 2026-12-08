import 'server-only';

import { prisma } from '@/lib/prisma';
import { cleanRut, formatRut } from '@/lib/chile/rut';
import { revealProtectedFields } from '@/lib/security/field-crypto';
import {
  PERSONAL_DATA_SOURCES,
  type ErasureTreatment,
  type PersonalDataCategory,
  type PersonalDataSource,
  type SourcePermission,
} from '@/lib/privacy/data-map';

/**
 * Búsqueda de TODO lo que la empresa guarda de una persona (derecho de acceso
 * y portabilidad, arts. 5 y 9 de la Ley 21.719). Solo lectura y siempre dentro
 * de la empresa de la sesión.
 *
 * Las fuentes salen de `src/lib/privacy/data-map.ts`: una prueba contra el
 * DMMF de Prisma impide que un modelo nuevo con datos de personas quede fuera.
 * Cada fuente selecciona campos explícitos: nunca `include` completo ni
 * credenciales. No suprime nada: para eliminar o corregir, el equipo usa las
 * pantallas de cada módulo (auditadas), a las que esta búsqueda enlaza. Los
 * documentos tributarios y contables no se pueden eliminar mientras dure el
 * plazo legal de conservación.
 */

export interface PersonQuery {
  email?: string;
  rut?: string;
}

/**
 * Qué puede ver quien consulta. La búsqueda NO se salta la separación de
 * permisos del resto del sistema: sin `candidates:sensitive` no se ven salud,
 * apoderado ni fecha de nacimiento de candidatas, sin `payroll:read` no se ven
 * los trabajadores y las demás fuentes piden el permiso de su módulo
 * (`granted`). Lo que no se declara se trata como NO concedido.
 */
export interface PersonalDataAccess {
  candidatesSensitive: boolean;
  payroll: boolean;
  /** Permisos de módulo que quien consulta sí tiene (academia, Socios y Cobros, CRM, sitios web, tesorería…). */
  granted?: readonly SourcePermission[];
}

export type MatchedBy = 'correo' | 'RUT';

export interface PersonalDataSection {
  key: string;
  label: string;
  /** Pantalla del panel donde se ve o corrige el registro (por registro: `{id}` se reemplaza). */
  hrefTemplate: string | null;
  /** Qué pasa con el registro si se pide su supresión. */
  retention: ErasureTreatment;
  retentionReason: string | null;
  categories: readonly PersonalDataCategory[];
  /** Id de la actividad de tratamiento (finalidad, base, plazo y destinatarios del registro de actividades). */
  activityId: string;
  /** Otros datos de la misma persona que se revisan desde la ficha. */
  related: readonly string[];
  /** `matchedBy` dice por qué identificador apareció cada registro: uno que coincide solo por RUT (o solo por correo) merece verificarse. */
  records: Array<Record<string, unknown> & { id: string; matchedBy: MatchedBy[] }>;
}

export interface PersonalDataResult {
  query: { email: string | null; rutClean: string | null };
  sections: PersonalDataSection[];
  totalRecords: number;
  /** Secciones que existen pero no se muestran por los permisos de quien consulta. */
  omitted: string[];
}

const normalizeEmail = (email?: string): string | null => {
  const value = email?.trim().toLowerCase();
  return value ? value : null;
};

const normalizeRut = (rut?: string): string | null => {
  const value = rut ? cleanRut(rut) : '';
  return value ? value : null;
};

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

interface Delegate {
  findMany(args: { where: Where; select: Record<string, true>; take: number; orderBy?: Record<string, 'desc'> }): Promise<Row[]>;
  count(args: { where: Where }): Promise<number>;
}

/** El delegado de Prisma de un modelo, por nombre. Los nombres de campo los valida `tests/privacy-data-map.test.ts` contra el DMMF. */
function delegateOf(model: string): Delegate {
  const name = model.charAt(0).toLowerCase() + model.slice(1);
  return (prisma as unknown as Record<string, Delegate>)[name]!;
}

const DEFAULT_TAKE = 50;

function selectOf(fields: readonly string[]): Record<string, true> {
  return Object.fromEntries(fields.map((field) => [field, true as const]));
}

/** `OR` entre los identificadores que vengan: el RUT ubica fichas con otro correo y viceversa. */
function identifierFilter(source: PersonalDataSource, email: string | null, rutClean: string | null, prefix = ''): Where[] {
  const or: Where[] = [];
  if (email) for (const field of source.emailFields) or.push({ [`${prefix}${field}`]: { equals: email, mode: 'insensitive' } });
  if (rutClean) {
    for (const spec of source.rutFields) {
      or.push(spec.format === 'clean' ? { [`${prefix}${spec.field}`]: rutClean } : { [`${prefix}${spec.field}`]: { in: [rutClean, formatRut(rutClean)] } });
    }
  }
  return or;
}

function matchesOf(source: PersonalDataSource, record: Row, email: string | null, rutClean: string | null): MatchedBy[] {
  const found: MatchedBy[] = [];
  if (email && source.emailFields.some((field) => String(record[field] ?? '').trim().toLowerCase() === email)) found.push('correo');
  if (rutClean && source.rutFields.some((spec) => cleanRut(String(record[spec.selectField ?? spec.field] ?? '')) === rutClean)) found.push('RUT');
  return found;
}

function isAllowed(source: PersonalDataSource, access: PersonalDataAccess): boolean {
  if (!source.permission) return true;
  if (source.permission === 'payroll:read') return access.payroll;
  return access.granted?.includes(source.permission) ?? false;
}

async function queryCompanySource(source: PersonalDataSource, companyId: string, or: Where[]): Promise<Row[]> {
  const rows = await delegateOf(source.model).findMany({
    where: { companyId, OR: or },
    select: selectOf(source.select),
    take: source.take ?? DEFAULT_TAKE,
    ...(source.orderBy ? { orderBy: { [source.orderBy]: 'desc' as const } } : {}),
  });
  // Campos cifrados en reposo (field-crypto): la persona recibe su dato legible.
  return rows.map((row) => revealProtectedFields(source.model, row));
}

/**
 * Accesos al portal del proveedor: la persona no tiene `companyId` (puede
 * trabajar para varias empresas), así que se llega por su membresía en ESTA
 * empresa y solo se devuelve lo suyo, nunca sus otras empresas.
 */
async function querySupplierPeople(source: PersonalDataSource, companyId: string, email: string | null, rutClean: string | null): Promise<Row[]> {
  const or = identifierFilter(source, email, rutClean);
  if (or.length === 0) return [];
  const memberships = await (prisma.supplierPortalMembership.findMany({
    where: { companyId, person: { OR: or } },
    select: { person: { select: selectOf(source.select) } },
    take: DEFAULT_TAKE,
  }) as unknown as Promise<Array<{ person: Row }>>);
  return memberships.map((m) => m.person);
}

export async function findPersonalData(
  companyId: string,
  query: PersonQuery,
  access: PersonalDataAccess = { candidatesSensitive: false, payroll: false }
): Promise<PersonalDataResult> {
  const email = normalizeEmail(query.email);
  const rutClean = normalizeRut(query.rut);
  if (!email && !rutClean) {
    return { query: { email, rutClean }, sections: [], totalRecords: 0, omitted: [] };
  }

  const omitted: string[] = [];

  const results = await Promise.all(
    PERSONAL_DATA_SOURCES.map(async (source) => {
      const or = identifierFilter(source, email, rutClean);
      // Una fuente sin identificador aplicable (p. ej. compras de entradas buscando solo por RUT) no se consulta.
      if (or.length === 0) return { source, rows: [] as Row[] };

      if (!isAllowed(source, access)) {
        // Cuántos habría, para avisar que no se muestran (sin traer sus datos).
        const hidden = source.scope === 'supplier-membership' ? 0 : await delegateOf(source.model).count({ where: { companyId, OR: or } });
        if (hidden > 0 && source.omittedLabel) omitted.push(source.omittedLabel);
        return { source, rows: [] as Row[] };
      }

      const rows = source.scope === 'supplier-membership' ? await querySupplierPeople(source, companyId, email, rutClean) : await queryCompanySource(source, companyId, or);
      return { source, rows };
    })
  );

  const sections: PersonalDataSection[] = results
    .filter(({ rows }) => rows.length > 0)
    .map(({ source, rows }) => {
      const stripped = !access.candidatesSensitive && source.sensitiveFields ? new Set<string>(source.sensitiveFields) : null;
      return {
        key: source.key,
        label: source.label,
        hrefTemplate: source.hrefTemplate,
        retention: source.treatment,
        retentionReason: source.retentionReason ?? null,
        categories: source.categories,
        activityId: source.activityId,
        related: source.related ?? [],
        records: rows.map((row) => {
          const matchedBy = matchesOf(source, row, email, rutClean);
          const visible: Row = { ...row };
          if (stripped) for (const field of stripped) delete visible[field];
          return { ...visible, id: String(row.id), matchedBy };
        }),
      };
    });

  return {
    query: { email, rutClean },
    sections,
    totalRecords: sections.reduce((sum, s) => sum + s.records.length, 0),
    omitted,
  };
}

/** Copia legible por máquina para entregar al titular (acceso y portabilidad). */
export function buildPersonalDataExport(result: PersonalDataResult, meta: { companyName: string; generatedAt: Date }) {
  return {
    generadoPor: meta.companyName,
    generadoEl: meta.generatedAt.toISOString(),
    titular: { correo: result.query.email, rut: result.query.rutClean },
    nota: 'Copia de los datos personales que la organización guarda sobre la persona indicada. Los documentos tributarios y contables se conservan por el plazo legal.',
    // `matchedBy` es una ayuda interna para quien verifica; no es un dato de la persona.
    datos: Object.fromEntries(
      result.sections.map((section) => [section.key, section.records.map(({ matchedBy: _matchedBy, ...record }) => record)])
    ),
  };
}

import 'server-only';

import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { notifyCompany } from '@/lib/notifications/company-notification';
import { solicitudBorradoCerradaSupersuite, solicitudBorradoSupersuite } from '@/lib/supersuite';
import {
  collectRealDataSignals,
  confirmationMatches,
  countRows,
  loadSchemaFacts,
  runReset,
  type RealDataSignal,
} from '@/lib/company-erasure/core';
import {
  CategoryPlanError,
  categoryLabel,
  resolveCategorySelection,
  summarizeByCategory,
  type CategoryImpact,
  type CategorySelection,
} from '@/lib/company-erasure/categories';
import { deleteStoredFiles, scanStoredFileRefs } from '@/lib/company-erasure/files';
import { MAX_CODE_ATTEMPTS, RUNNING_STALE_MS } from '@/lib/company-erasure/policy';
import { takeBackup } from './company-erasure.service';

/**
 * Borrado de datos POR CATEGORÍAS, pedido por la empresa y aprobado por la Supersuite (ADR 0019).
 *
 *  1. Un Dueño o Administrador elige categorías en Aether (`createDataErasureRequest`). Eso NO borra nada: guarda la
 *     solicitud con lo que se borraría (las categorías pedidas y las que dependen de ellas) y abre una alerta en
 *     la Supersuite.
 *  2. Alguien de la Supersuite la revisa (`reviewDataErasureRequest`: orden `datos.borrar.revisar`, con las filas de
 *     HOY) y la aprueba (`approveDataErasureRequest`: `datos.borrar.aprobar`, con la razón social escrita) o la
 *     rechaza (`rejectDataErasureRequest`: `datos.borrar.rechazar`, con el motivo).
 *  3. Aprobar hace lo mismo que reiniciar una empresa pero solo con esas tablas: respaldo completo al almacenamiento
 *     PRIVADO antes de tocar nada, UNA transacción (borrado + huella en `PlatformAuditLog` + marca `DONE`) y, si
 *     confirmó, los archivos subidos que ninguna fila conservada sigue usando.
 *
 * Lo que se conserva es todo lo que no es de esas categorías, y SIEMPRE la empresa, sus usuarios, roles, módulos y
 * configuración (`PROTECTED_TABLES`). Una orden reentregada después de `DONE` responde «ya estaba».
 */

const TX_OPTIONS = { maxWait: 30_000, timeout: 5 * 60_000 };
const MAX_REASON = 500;
/** Tablas que nunca cuentan como «uso» de un archivo al decidir si se puede borrar (son constancias, no contenido). */
const NOT_FILE_OWNERS: readonly string[] = ['AuditLog', 'PlatformAuditLog', 'UserSession', 'DataErasureRequest', 'CompanyErasureRequest'];

export type DataErasureStatus = 'REQUESTED' | 'RUNNING' | 'DONE' | 'REJECTED' | 'CANCELLED';

/** Error de negocio: el mensaje ya es accionable y en español, se le muestra tal cual a quien llamó. */
export class DataErasureError extends Error {}

export interface DataErasurePreview {
  /** Categorías que eligió la persona. */
  requested: string[];
  /** Categorías que pierden datos: las pedidas y las que dependen de ellas. */
  categories: string[];
  draggedCategories: string[];
  rows: number;
  tables: Record<string, number>;
  impact: CategoryImpact[];
  /** Cosas que no parecen de prueba y SÍ se borrarían: la aprobación exige aceptarlas. */
  signals: RealDataSignal[];
}

interface Resolved {
  selection: CategorySelection;
  preview: DataErasurePreview;
}

/** Qué se borraría con estas categorías, con las filas de ahora. No escribe nada. */
async function resolvePreview(companyId: string, requested: readonly string[]): Promise<Resolved> {
  const facts = await loadSchemaFacts(prisma);
  let selection: CategorySelection;
  try {
    selection = resolveCategorySelection({ requested, tenantTables: facts.tenantTables, foreignKeys: facts.foreignKeys });
  } catch (error) {
    if (error instanceof CategoryPlanError) throw new DataErasureError(error.message);
    throw error;
  }
  const tables = await countRows(prisma, selection.plan.deleteOrder, companyId);
  const signals = (await collectRealDataSignals(prisma, companyId)).filter((signal) => selection.tables.includes(signal.table));
  return {
    selection,
    preview: {
      requested: selection.requested,
      categories: selection.categories,
      draggedCategories: selection.draggedCategories,
      rows: Object.values(tables).reduce((sum, n) => sum + n, 0),
      tables,
      impact: summarizeByCategory(selection, tables),
      signals,
    },
  };
}

/** Vista previa para la pantalla de la empresa: sin guardar nada. */
export async function previewDataErasure(companyId: string, requested: readonly string[]): Promise<DataErasurePreview> {
  return (await resolvePreview(companyId, requested)).preview;
}

export interface DataErasureActor {
  userId: string;
  name: string;
  email: string;
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && [...a].sort().every((value, index) => value === [...b].sort()[index]);

/** Paso 1 (Aether): guarda la solicitud y avisa a la Supersuite. No borra nada. */
export async function createDataErasureRequest(
  input: { companyId: string; actor: DataErasureActor; requested: readonly string[]; reason?: string | null },
  now: Date = new Date()
): Promise<{ id: string; preview: DataErasurePreview }> {
  const { companyId, actor } = input;
  const reason = input.reason?.trim() ? input.reason.trim().slice(0, MAX_REASON) : null;
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true, rut: true, businessName: true } });
  if (!company) throw new DataErasureError('La empresa no existe');

  const running = await prisma.dataErasureRequest.count({ where: { companyId, status: 'RUNNING', startedAt: { gt: new Date(now.getTime() - RUNNING_STALE_MS) } } });
  if (running > 0) throw new DataErasureError('Hay un borrado de datos en curso. Espera a que termine para pedir otro.');

  const { preview } = await resolvePreview(companyId, input.requested);
  if (preview.rows === 0) throw new DataErasureError('No hay datos que borrar en esas categorías: están vacías.');

  const created = await prisma.$transaction(async (tx) => {
    // Una solicitud nueva reemplaza a la anterior: la Supersuite nunca tiene dos abiertas de la misma empresa.
    await tx.dataErasureRequest.updateMany({
      where: { companyId, status: 'REQUESTED' },
      data: { status: 'CANCELLED', finishedAt: now, decisionNote: 'Reemplazada por una solicitud nueva' },
    });
    return tx.dataErasureRequest.create({
      data: {
        companyId,
        companyRut: company.rut ?? '',
        companyName: company.businessName,
        requested: preview.requested,
        categories: preview.categories,
        reason,
        requestedByUserId: actor.userId,
        requestedByName: actor.name,
        requestedByEmail: actor.email,
        requestedAt: now,
        preview: { rows: preview.rows, tables: preview.tables, impact: preview.impact, signals: preview.signals.map((s) => `${s.count} ${s.label}`) } as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
  });

  solicitudBorradoSupersuite(companyId, {
    id: created.id,
    categorias: preview.categories,
    etiquetas: preview.categories.map(categoryLabel),
    filas: preview.rows,
  });
  return { id: created.id, preview };
}

/** La empresa retira su solicitud antes de que se decida. Devuelve si había una por retirar. */
export async function cancelDataErasureRequest(input: { companyId: string; requestId: string; note?: string }, now: Date = new Date()): Promise<boolean> {
  const result = await prisma.dataErasureRequest.updateMany({
    where: { id: input.requestId, companyId: input.companyId, status: 'REQUESTED' },
    data: { status: 'CANCELLED', finishedAt: now, decisionNote: input.note ?? 'La retiró quien la pidió' },
  });
  if (result.count > 0) solicitudBorradoCerradaSupersuite(input.companyId);
  return result.count > 0;
}

export interface DataErasureRequestView {
  id: string;
  status: DataErasureStatus;
  requested: string[];
  categories: string[];
  reason: string | null;
  requestedByName: string;
  requestedAt: Date;
  rows: number;
  decidedAt: Date | null;
  decisionNote: string | null;
  finishedAt: Date | null;
  /** Filas que de verdad se borraron (solo si ya se aplicó). */
  deletedRows: number | null;
}

/** Las últimas solicitudes de la empresa, para su pantalla. */
export async function listDataErasureRequests(companyId: string, limit = 20): Promise<DataErasureRequestView[]> {
  const rows = await prisma.dataErasureRequest.findMany({ where: { companyId }, orderBy: { requestedAt: 'desc' }, take: limit });
  return rows.map((row) => {
    const preview = (row.preview ?? {}) as { rows?: number };
    const result = (row.result ?? {}) as { rows?: number };
    return {
      id: row.id,
      status: row.status as DataErasureStatus,
      requested: row.requested,
      categories: row.categories,
      reason: row.reason,
      requestedByName: row.requestedByName,
      requestedAt: row.requestedAt,
      rows: preview.rows ?? 0,
      decidedAt: row.decidedAt,
      decisionNote: row.decisionNote,
      finishedAt: row.finishedAt,
      deletedRows: row.status === 'DONE' ? (result.rows ?? 0) : null,
    };
  });
}

// ── Lo que hace la Supersuite (órdenes `datos.borrar.*`) ───────────────────────────────────────────────────────

/** La solicitud indicada o, si la orden no trae id, la abierta de la empresa. Siempre acotada a la empresa. */
async function findRequest(companyId: string, requestId: string | null) {
  const request = requestId
    ? await prisma.dataErasureRequest.findFirst({ where: { id: requestId, companyId } })
    : await prisma.dataErasureRequest.findFirst({ where: { companyId, status: 'REQUESTED' }, orderBy: { requestedAt: 'desc' } });
  if (!request) throw new DataErasureError(requestId ? 'Esa solicitud no existe en esta empresa.' : 'La empresa no tiene una solicitud de borrado abierta.');
  return request;
}

export interface DataErasureReview {
  solicitudId: string;
  estado: DataErasureStatus;
  /** Quién la pidió: la Supersuite lo necesita para confirmar con esa persona antes de aprobar. */
  solicitante: { nombre: string; correo: string };
  motivo: string | null;
  pedidaEn: string;
  /** Lo que se borraría HOY (no lo de cuando se pidió). */
  categorias: Array<{ id: string; etiqueta: string; alcance: 'pedida' | 'dependencia'; filas: number; consecuencia: string }>;
  filas: number;
  advertencias: string[];
  /** `true` si lo que se borraría ya no coincide con lo que la empresa vio al pedirlo: hay que pedirla de nuevo. */
  alcanceCambio: boolean;
  /** Para una solicitud que ya se decidió. */
  nota: string | null;
  borradas?: number;
}

/** Orden `datos.borrar.revisar`: lo que la Supersuite necesita para decidir. No escribe nada. */
export async function reviewDataErasureRequest(input: { companyId: string; requestId: string | null }): Promise<DataErasureReview> {
  const request = await findRequest(input.companyId, input.requestId);
  const base = {
    solicitudId: request.id,
    estado: request.status as DataErasureStatus,
    solicitante: { nombre: request.requestedByName, correo: request.requestedByEmail },
    motivo: request.reason,
    pedidaEn: request.requestedAt.toISOString(),
    nota: request.decisionNote,
  };
  if (request.status !== 'REQUESTED' && request.status !== 'RUNNING') {
    const stored = (request.preview ?? {}) as { rows?: number; impact?: CategoryImpact[] };
    const result = (request.result ?? {}) as { rows?: number };
    return {
      ...base,
      categorias: (stored.impact ?? []).map((entry) => ({ id: entry.id, etiqueta: entry.label, alcance: entry.scope === 'requested' ? 'pedida' as const : 'dependencia' as const, filas: entry.rows, consecuencia: entry.impact })),
      filas: stored.rows ?? 0,
      advertencias: [],
      alcanceCambio: false,
      ...(request.status === 'DONE' ? { borradas: result.rows ?? 0 } : {}),
    };
  }
  const { preview } = await resolvePreview(input.companyId, request.requested);
  return {
    ...base,
    categorias: preview.impact.map((entry) => ({ id: entry.id, etiqueta: entry.label, alcance: entry.scope === 'requested' ? 'pedida' as const : 'dependencia' as const, filas: entry.rows, consecuencia: entry.impact })),
    filas: preview.rows,
    advertencias: preview.signals.map((signal) => `${signal.count} ${signal.label}`),
    alcanceCambio: !sameSet(preview.categories, request.categories),
  };
}

export interface DataErasureOutcome {
  alreadyDone: boolean;
  rows: number;
  tables: number;
  categories: string[];
  backup?: { ref: string; bytes: number; sha256: string };
  files?: { found: number; deleted: number; failed: number; inUse: number };
}

const outcomeOf = (request: { categories: string[]; result: unknown }, alreadyDone: boolean): DataErasureOutcome => {
  const stored = (request.result ?? {}) as Partial<DataErasureOutcome>;
  return { alreadyDone, rows: stored.rows ?? 0, tables: stored.tables ?? 0, categories: request.categories, backup: stored.backup, files: stored.files };
};

/** Un intento fallido (razón social que no calza): a los 5, la solicitud se cancela. */
async function registerFailedAttempt(companyId: string, requestId: string): Promise<void> {
  await prisma.dataErasureRequest.updateMany({ where: { id: requestId, companyId, status: 'REQUESTED' }, data: { attempts: { increment: 1 } } });
  const exhausted = await prisma.dataErasureRequest.updateMany({
    where: { id: requestId, companyId, status: 'REQUESTED', attempts: { gte: MAX_CODE_ATTEMPTS } },
    data: { status: 'CANCELLED', finishedAt: new Date(), decisionNote: `Se canceló por ${MAX_CODE_ATTEMPTS} confirmaciones fallidas` },
  });
  if (exhausted.count > 0) solicitudBorradoCerradaSupersuite(companyId);
}

/**
 * Orden `datos.borrar.aprobar`: ejecuta el borrado. Lanza `DataErasureError` con un mensaje claro si algo no se
 * cumple; en ese caso NO se borró nada. `approvedCategories` es el alcance que vio quien aprobó: si ya no coincide
 * con el de la solicitud, se niega (nunca se borra más de lo que se mostró).
 */
export async function approveDataErasureRequest(
  input: {
    companyId: string;
    requestId: string | null;
    businessName: string;
    approvedCategories?: readonly string[] | null;
    acceptRealData?: boolean;
    orderId?: number | null;
  },
  now: Date = new Date()
): Promise<DataErasureOutcome> {
  const { companyId } = input;
  if (!input.businessName.trim()) throw new DataErasureError('La orden no trae la razón social escrita');
  // Primero la solicitud, sin buscar la empresa: una orden reentregada después de DONE responde «ya estaba».
  const request = await findRequest(companyId, input.requestId);

  if (request.status === 'DONE') return outcomeOf(request, true);
  if (request.status === 'REJECTED') throw new DataErasureError('Esa solicitud fue rechazada. La empresa tiene que pedirla de nuevo.');
  if (request.status === 'CANCELLED') throw new DataErasureError('Esa solicitud fue cancelada o reemplazada. La empresa tiene que pedirla de nuevo.');
  if (request.status === 'RUNNING' && request.startedAt && now.getTime() - request.startedAt.getTime() < RUNNING_STALE_MS) {
    throw new DataErasureError('Esa solicitud ya se está ejecutando. Espera a que termine; si no responde en unos minutos, vuelve a enviarla.');
  }

  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true, rut: true, businessName: true } });
  if (!company) throw new DataErasureError('La empresa ya no existe en Aether');
  if (!confirmationMatches(company.businessName, input.businessName)) {
    await registerFailedAttempt(companyId, request.id);
    throw new DataErasureError(`La razón social escrita no coincide con la de la empresa («${company.businessName}»).`);
  }
  if (input.approvedCategories && !sameSet(input.approvedCategories, request.categories)) {
    throw new DataErasureError('Lo que ibas a aprobar ya no coincide con la solicitud. Vuelve a revisarla.');
  }

  const { selection, preview } = await resolvePreview(companyId, request.requested);
  if (!sameSet(preview.categories, request.categories)) {
    throw new DataErasureError('Lo que se borraría cambió desde que la empresa hizo la solicitud (hay datos o dependencias nuevas). Rechaza esta solicitud y pide a la empresa que la haga de nuevo.');
  }
  if (preview.signals.length > 0 && !input.acceptRealData) {
    throw new DataErasureError(`Hay datos que no parecen de prueba: ${preview.signals.map((s) => `${s.count} ${s.label}`).join('; ')}. Si de verdad quieres perderlos, vuelve a enviar la aprobación con aceptoDatosReales.`);
  }

  // Una sola ejecución a la vez: lo único que gana la carrera es quien cambia REQUESTED (o un RUNNING muerto) a RUNNING.
  const staleBefore = new Date(now.getTime() - RUNNING_STALE_MS);
  const claimed = await prisma.dataErasureRequest.updateMany({
    where: { id: request.id, companyId, OR: [{ status: 'REQUESTED' }, { status: 'RUNNING', startedAt: { lt: staleBefore } }] },
    data: { status: 'RUNNING', startedAt: now, decidedAt: now, decidedOrder: input.orderId ?? null },
  });
  if (claimed.count === 0) throw new DataErasureError('Esa solicitud ya se está ejecutando. Espera a que termine.');

  let filesToDelete: string[] = [];
  let filesInUse = 0;
  let result: DataErasureOutcome;
  try {
    const backup = await takeBackup(company, now);

    const facts = await loadSchemaFacts(prisma);
    const plan = selection.plan;
    const keptTables = facts.tenantTables.filter((table) => !selection.tables.includes(table));
    // Las direcciones de los archivos se leen ANTES de borrar las filas que las guardan; los que alguna fila
    // conservada sigue usando (una foto compartida con un producto, un logo) se dejan.
    const deletingWithRows = Object.keys(preview.tables);
    const scan = await scanStoredFileRefs(prisma, deletingWithRows, companyId);
    if (scan.own.length > 0) {
      const stillUsed = await scanStoredFileRefs(prisma, keptTables.filter((table) => !NOT_FILE_OWNERS.includes(table)), companyId);
      const used = new Set([...stillUsed.own, ...stillUsed.foreign]);
      filesToDelete = scan.own.filter((ref) => !used.has(ref));
      filesInUse = scan.own.length - filesToDelete.length;
    }

    let committed: DataErasureOutcome | null = null;
    await prisma.$transaction(
      (tx) =>
        runReset(tx, {
          companyId,
          plan,
          facts,
          mode: 'reset',
          keptTables,
          afterDelete: async (inner, summary) => {
            const done: DataErasureOutcome = {
              alreadyDone: false,
              rows: summary.totalRows,
              tables: Object.keys(summary.deleted).length,
              categories: selection.categories,
              backup: { ref: backup.ref, bytes: backup.bytes, sha256: backup.sha256 },
            };
            await inner.platformAuditLog.create({
              data: {
                action: 'company.data_erased',
                companyId,
                companyRut: company.rut ?? '',
                companyBusinessName: company.businessName,
                performedByUserId: 'supersuite',
                performedByEmail: 'supersuite',
                metadata: {
                  solicitud: request.id,
                  orden: input.orderId ?? null,
                  pedidaPor: request.requestedByUserId,
                  categorias: selection.categories,
                  pedidas: selection.requested,
                  filas: summary.totalRows,
                  tablas: summary.deleted,
                  respaldo: done.backup,
                  datosReales: preview.signals.map((s) => `${s.count} ${s.label}`),
                },
              },
            });
            await inner.dataErasureRequest.update({
              where: { id: request.id },
              data: { status: 'DONE', finishedAt: new Date(), lastError: null, result: { ...done } as unknown as Prisma.InputJsonValue },
            });
            committed = done;
          },
        }),
      TX_OPTIONS
    );
    if (!committed) throw new Error('el borrado terminó sin resultado');
    result = committed;
  } catch (error) {
    // Nada se borró (el borrado es una transacción): se libera la solicitud para poder reintentarla.
    const detail = error instanceof Error ? error.message : String(error);
    await prisma.dataErasureRequest
      .updateMany({ where: { id: request.id, companyId, status: 'RUNNING' }, data: { status: 'REQUESTED', startedAt: null, lastError: detail.slice(0, 480) } })
      .catch(() => undefined);
    captureException(error, { module: 'platform', companyId, extra: { step: 'approveDataErasure', request: request.id } });
    throw new DataErasureError(`No se pudo borrar y no se borró nada. ${detail}`.slice(0, 480));
  }

  // Desde acá el borrado ya confirmó: nada de lo que sigue puede hacerlo fallar ni deshacerlo.
  try {
    const removed = await deleteStoredFiles(filesToDelete);
    result = { ...result, files: { found: filesToDelete.length + filesInUse, deleted: removed.deleted, failed: removed.failed.length, inUse: filesInUse } };
    await prisma.dataErasureRequest.updateMany({
      where: { id: request.id, companyId },
      data: { result: { ...result, archivosNoBorrados: removed.failed.slice(0, 200) } as unknown as Prisma.InputJsonValue },
    });
    if (removed.failed.length > 0) {
      captureException(new Error('No se pudieron borrar algunos archivos de un borrado por categorías'), {
        module: 'platform',
        companyId,
        extra: { failed: removed.failed.length, first: removed.failed.slice(0, 5) },
      });
    }
    await createAuditLog({
      companyId,
      userEmail: 'supersuite',
      action: 'DELETE',
      entity: 'DataErasureRequest',
      entityId: request.id,
      metadata: { origen: 'supersuite', orden: input.orderId ?? null, categorias: selection.categories, filas: result.rows, respaldo: result.backup?.ref },
    });
    solicitudBorradoCerradaSupersuite(companyId);
    await notifyCompany(companyId, {
      severity: 'INFO',
      title: 'Se borraron los datos que pediste',
      message: `Se eliminaron ${result.rows.toLocaleString('es-CL')} registros de: ${selection.categories.map(categoryLabel).join(', ')}. Antes de borrar se guardó un respaldo completo.`,
      href: '/dashboard/settings/erase-data',
    });
  } catch (error) {
    captureException(error, { module: 'platform', companyId, extra: { step: 'approveDataErasure.afterCommit', request: request.id } });
  }
  return result;
}

/** Orden `datos.borrar.rechazar`: la Supersuite dice que no, con un motivo que la empresa lee. */
export async function rejectDataErasureRequest(
  input: { companyId: string; requestId: string | null; note: string; orderId?: number | null },
  now: Date = new Date()
): Promise<{ alreadyRejected: boolean }> {
  const note = input.note.trim();
  if (!note) throw new DataErasureError('Escribe el motivo del rechazo: la empresa lo lee.');
  const request = await findRequest(input.companyId, input.requestId);
  if (request.status === 'REJECTED') return { alreadyRejected: true };
  if (request.status !== 'REQUESTED') {
    throw new DataErasureError(request.status === 'DONE' ? 'Esa solicitud ya se ejecutó: no se puede rechazar.' : request.status === 'RUNNING' ? 'Esa solicitud se está ejecutando.' : 'Esa solicitud ya estaba cancelada.');
  }
  const updated = await prisma.dataErasureRequest.updateMany({
    where: { id: request.id, companyId: input.companyId, status: 'REQUESTED' },
    data: { status: 'REJECTED', decidedAt: now, finishedAt: now, decidedOrder: input.orderId ?? null, decisionNote: note.slice(0, 500) },
  });
  if (updated.count === 0) throw new DataErasureError('Esa solicitud cambió de estado mientras se rechazaba. Vuelve a revisarla.');
  solicitudBorradoCerradaSupersuite(input.companyId);
  try {
    await createAuditLog({
      companyId: input.companyId,
      userEmail: 'supersuite',
      action: 'UPDATE',
      entity: 'DataErasureRequest',
      entityId: request.id,
      metadata: { origen: 'supersuite', orden: input.orderId ?? null, decision: 'rechazada' },
    });
    await notifyCompany(input.companyId, {
      severity: 'WARNING',
      title: 'No se aprobó tu solicitud de borrar datos',
      message: note.slice(0, 300),
      href: '/dashboard/settings/erase-data',
    });
  } catch (error) {
    captureException(error, { module: 'platform', companyId: input.companyId, extra: { step: 'rejectDataErasure', request: request.id } });
  }
  return { alreadyRejected: false };
}

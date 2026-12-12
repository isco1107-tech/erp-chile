'use server';

import { checkBudgetLinesExceeded } from '@/modules/budgets/services/budget-alerts.service';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { Prisma, type Payment } from '@prisma/client';
import { assertModuleEnabled, requireAuthWithPermission, authErrorMessage } from '@/lib/auth/guards';
import { prisma } from '@/lib/prisma';
import { getRateBook } from '@/modules/currency/services/rates.service';
import { moduleEnabled } from '@/lib/auth/modules';
import { listOpenBudgetLineOptions, type BudgetLineOption } from '@/modules/budgets/services/budgets.service';
import { createAuditLog } from '@/lib/auth/audit';
import { toFriendlyErrorMessage } from '@/lib/prisma-errors';
import { registerPaymentSchema, registerSplitPaymentSchema } from '../schema';
import * as treasuryService from '../services/treasury.service';
import type {
  CashFlowResult,
  CxCSummary,
  CxPSummary,
  PayableRow,
  ReceivableRow,
} from '../services/treasury.service';

export type ActionResult<T> =
  | { success: true; data: T; message?: string }
  | { success: false; error: string };

function toErrorMessage(error: unknown): string {
  const authMessage = authErrorMessage(error);
  if (authMessage) return authMessage;
  // Cualquier error de Prisma (incluido ValidationError, que NO es
  // KnownRequestError) se generaliza: sus mensajes exponen nombres de tablas,
  // columnas y fragmentos de query al cliente.
  if (error instanceof Prisma.PrismaClientKnownRequestError) return 'Error al registrar el movimiento';
  if (error instanceof Prisma.PrismaClientValidationError) return 'Datos inválidos para la operación';
  return toFriendlyErrorMessage(error);
}

export async function registerSalesPaymentAction(
  salesDocumentId: string,
  input: unknown
): Promise<ActionResult<Payment>> {
  try {
    const session = await requireAuthWithPermission('treasury:write');
    const parsed = registerPaymentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    // Cobrar en otra moneda es parte de Multimoneda (interruptor propio).
    if (parsed.data.currency) assertModuleEnabled(session, 'hasMultiCurrency');
    const data = await treasuryService.registerSalesPayment(session.companyId, salesDocumentId, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'Payment',
      entityId: data.id,
      metadata: { type: 'INCOME', salesDocumentId, amount: data.amount, paymentMethod: data.paymentMethod, ...(data.currency ? { currency: data.currency, foreignAmount: data.foreignAmount, exchangeRate: data.exchangeRate } : {}) },
    });
    revalidatePath('/dashboard/sales');
    revalidatePath(`/dashboard/sales/${salesDocumentId}`);
    revalidatePath('/dashboard/treasury/cxc');
    revalidatePath('/dashboard/treasury/cashflow');
    return { success: true, data, message: 'Cobro registrado correctamente' };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function registerPurchasePaymentAction(
  purchaseDocumentId: string,
  input: unknown
): Promise<ActionResult<Payment>> {
  try {
    const session = await requireAuthWithPermission('treasury:write');
    const parsed = registerPaymentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    if (parsed.data.currency) assertModuleEnabled(session, 'hasMultiCurrency');
    // Sin el módulo de presupuestos la etiqueta no se guarda: nadie podría verla ni corregirla.
    const budgetLineId = moduleEnabled(session.features, 'hasBudgets') ? parsed.data.budgetLineId : undefined;
    const data = await treasuryService.registerPurchasePayment(session.companyId, purchaseDocumentId, { ...parsed.data, budgetLineId });
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'Payment',
      entityId: data.id,
      metadata: { type: 'EXPENSE', purchaseDocumentId, amount: data.amount, paymentMethod: data.paymentMethod, budgetLineId: data.budgetLineId, ...(data.currency ? { currency: data.currency, foreignAmount: data.foreignAmount, exchangeRate: data.exchangeRate } : {}) },
    });
    if (data.budgetLineId) revalidatePath('/dashboard/budgets', 'layout');
    void checkBudgetLinesExceeded(session.companyId, [data.budgetLineId]);
    revalidatePath('/dashboard/purchases');
    revalidatePath(`/dashboard/purchases/${purchaseDocumentId}`);
    revalidatePath('/dashboard/treasury/cxp');
    revalidatePath('/dashboard/treasury/cashflow');
    return { success: true, data, message: 'Pago registrado correctamente' };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

/**
 * Cobro de un documento de venta con varios medios (efectivo + transferencia,
 * dos tarjetas…): una fila de Tesorería y un asiento por medio, todas o ninguna.
 */
export async function registerSalesPaymentSplitAction(salesDocumentId: string, input: unknown): Promise<ActionResult<Payment[]>> {
  try {
    const session = await requireAuthWithPermission('treasury:write');
    const parsed = registerSplitPaymentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    const data = await treasuryService.registerSalesPaymentSplit(session.companyId, salesDocumentId, parsed.data);
    for (const payment of data) {
      await createAuditLog({
        companyId: session.companyId,
        userId: session.id,
        userEmail: session.email,
        action: 'CREATE',
        entity: 'Payment',
        entityId: payment.id,
        metadata: { type: 'INCOME', salesDocumentId, amount: payment.amount, paymentMethod: payment.paymentMethod, variosMedios: data.length },
      });
    }
    revalidatePath('/dashboard/sales');
    revalidatePath(`/dashboard/sales/${salesDocumentId}`);
    revalidatePath('/dashboard/treasury/cxc');
    revalidatePath('/dashboard/treasury/cashflow');
    return { success: true, data, message: `Cobro registrado con ${data.length} medios de pago` };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

/** Pago a proveedor con varios medios. Mismas reglas que el cobro. */
export async function registerPurchasePaymentSplitAction(purchaseDocumentId: string, input: unknown): Promise<ActionResult<Payment[]>> {
  try {
    const session = await requireAuthWithPermission('treasury:write');
    const parsed = registerSplitPaymentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    const budgetLineId = moduleEnabled(session.features, 'hasBudgets') ? parsed.data.budgetLineId : undefined;
    const data = await treasuryService.registerPurchasePaymentSplit(session.companyId, purchaseDocumentId, { ...parsed.data, budgetLineId });
    for (const payment of data) {
      await createAuditLog({
        companyId: session.companyId,
        userId: session.id,
        userEmail: session.email,
        action: 'CREATE',
        entity: 'Payment',
        entityId: payment.id,
        metadata: { type: 'EXPENSE', purchaseDocumentId, amount: payment.amount, paymentMethod: payment.paymentMethod, budgetLineId: payment.budgetLineId, variosMedios: data.length },
      });
    }
    if (budgetLineId) revalidatePath('/dashboard/budgets', 'layout');
    void checkBudgetLinesExceeded(session.companyId, data.map((payment) => payment.budgetLineId));
    revalidatePath('/dashboard/purchases');
    revalidatePath(`/dashboard/purchases/${purchaseDocumentId}`);
    revalidatePath('/dashboard/treasury/cxp');
    revalidatePath('/dashboard/treasury/cashflow');
    return { success: true, data, message: `Pago registrado con ${data.length} medios de pago` };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

/**
 * Líneas de presupuesto abiertas para cargar un pago a proveedor. Vacío si la
 * empresa no tiene el módulo de presupuestos (el formulario oculta el campo).
 */
export async function listBudgetLineOptionsForPaymentsAction(): Promise<ActionResult<BudgetLineOption[]>> {
  try {
    const session = await requireAuthWithPermission('treasury:write');
    if (!moduleEnabled(session.features, 'hasBudgets')) return { success: true, data: [] };
    const data = await listOpenBudgetLineOptions(session.companyId);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function listReceivablesAction(): Promise<ActionResult<ReceivableRow[]>> {
  try {
    const session = await requireAuthWithPermission('treasury:read');
    const data = await treasuryService.listReceivables(session.companyId);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function listPayablesAction(): Promise<ActionResult<PayableRow[]>> {
  try {
    const session = await requireAuthWithPermission('treasury:read');
    const data = await treasuryService.listPayables(session.companyId);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function getCxCSummaryAction(): Promise<ActionResult<CxCSummary>> {
  try {
    const session = await requireAuthWithPermission('treasury:read');
    const data = await treasuryService.getCxCSummary(session.companyId);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function getCxPSummaryAction(): Promise<ActionResult<CxPSummary>> {
  try {
    const session = await requireAuthWithPermission('treasury:read');
    const data = await treasuryService.getCxPSummary(session.companyId);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

const cashFlowRangeSchema = z
  .object({ startDate: z.coerce.date(), endDate: z.coerce.date() })
  .refine((r) => r.startDate <= r.endDate, { message: 'La fecha inicial es posterior a la final' });

export async function getCashFlowAction(startDate: string, endDate: string): Promise<ActionResult<CashFlowResult>> {
  try {
    const session = await requireAuthWithPermission('treasury:read');
    // Sin este parseo, una fecha malformada producía `Invalid Date`, Prisma
    // lanzaba un ValidationError y su mensaje interno terminaba en la UI.
    const parsed = cashFlowRangeSchema.safeParse({ startDate, endDate });
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Rango de fechas inválido' };
    }
    const data = await treasuryService.getCashFlow(session.companyId, parsed.data.startDate, parsed.data.endDate);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function listPaymentsForSalesDocumentAction(salesDocumentId: string): Promise<ActionResult<Payment[]>> {
  try {
    const session = await requireAuthWithPermission('sales:read');
    const data = await treasuryService.listPaymentsForSalesDocument(session.companyId, salesDocumentId);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function listPaymentsForPurchaseDocumentAction(purchaseDocumentId: string): Promise<ActionResult<Payment[]>> {
  try {
    const session = await requireAuthWithPermission('purchases:read');
    const data = await treasuryService.listPaymentsForPurchaseDocument(session.companyId, purchaseDocumentId);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export interface PaymentCurrencyContext {
  /** Moneda base de la empresa. */
  base: string;
  /** Moneda del documento si no es la base, con su tipo de cambio congelado. */
  documentCurrency: string | null;
  documentRate: number | null;
  /** Unidades base por unidad de cada moneda con tipo de cambio vigente. */
  rates: Record<string, number>;
}

/**
 * Qué monedas se pueden usar para cobrar o pagar un documento. `null` si la
 * empresa no tiene Multimoneda: el diálogo cobra solo en la moneda base.
 */
export async function getPaymentCurrencyContextAction(kind: 'sales' | 'purchase', documentId: string): Promise<ActionResult<PaymentCurrencyContext | null>> {
  try {
    const session = await requireAuthWithPermission('treasury:write');
    if (!moduleEnabled(session.features, 'hasMultiCurrency')) return { success: true, data: null };
    const book = await getRateBook(session.companyId, session.baseCurrency);
    let documentCurrency: string | null = null;
    let documentRate: number | null = null;
    if (kind === 'sales') {
      const doc = await prisma.salesDocument.findFirst({ where: { id: documentId, companyId: session.companyId }, select: { currency: true, exchangeRate: true } });
      documentCurrency = doc?.currency ?? null;
      documentRate = doc?.exchangeRate ?? null;
    }
    return { success: true, data: { base: session.baseCurrency, documentCurrency, documentRate, rates: book.ratePerUnit } };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

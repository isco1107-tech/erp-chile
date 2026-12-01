/**
 * Socios y Cobros — informe mensual (lógica pura, sin Prisma ni reloj propio).
 *
 * Todo se calcula «al corte»: el último día del mes del informe, o hoy si el mes
 * está en curso. Lo pagado al corte se reconstruye desde los pagos (`paidOn`),
 * no desde el estado actual del cobro: así el informe de noviembre dice lo
 * mismo hoy que dentro de un año, aunque después se registren más pagos.
 *
 * Regla del módulo (y de Inteligencia): una cifra sin datos se omite (`null`),
 * nunca se rellena con un valor inventado.
 */

import { addMonthsKeepingDay, diffDays, subscriptionDueDates } from './calc';

export const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «noviembre de 2026». */
export function periodLabel(period: string): string {
  return `${MONTHS[Number(period.slice(5, 7)) - 1]} de ${period.slice(0, 4)}`;
}

/** «nov 26», para ejes de gráficos. */
export function periodShortLabel(period: string): string {
  return `${MONTHS_SHORT[Number(period.slice(5, 7)) - 1]} ${period.slice(2, 4)}`;
}

/** Suma `n` meses a un período "YYYY-MM" (n puede ser negativo). */
export function addPeriods(period: string, n: number): string {
  return addMonthsKeepingDay(`${period}-01`, n, 1).slice(0, 7);
}

export function periodStart(period: string): string {
  return `${period}-01`;
}

export function periodEnd(period: string): string {
  return addMonthsKeepingDay(`${period}-01`, 0, 31);
}

/** El mes anterior al de `todayIso` (el que cubre el informe automático del día 1). */
export function previousPeriod(todayIso: string): string {
  return addPeriods(todayIso.slice(0, 7), -1);
}

/** Período válido y no futuro; si no, el mes en curso. Lo usan la pantalla y la descarga por igual. */
export function parsePeriod(raw: string | null | undefined, todayIso: string): string {
  const current = todayIso.slice(0, 7);
  if (!raw || !PERIOD.test(raw) || raw > current) return current;
  return raw;
}

// ─── Entradas ────────────────────────────────────────────────────────────────

export interface ReportPerson {
  id: string;
  name: string;
  rut: string | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  /** Día (Santiago) en que se anotó. */
  createdIso: string;
  groupId: string | null;
  groupName: string | null;
}

export interface ReportCharge {
  id: string;
  personId: string;
  subscriptionId: string | null;
  concept: string;
  installmentNo: number | null;
  installmentCount: number | null;
  amount: number;
  /** Pagado HOY (suma de todos sus pagos). */
  paidAmount: number;
  dueIso: string;
  /** Día (Santiago) en que se anuló, o `null`. */
  cancelledIso: string | null;
}

export interface ReportPayment {
  chargeId: string;
  personId: string;
  amount: number;
  method: string;
  paidOnIso: string;
}

export interface ReportSubscription {
  id: string;
  personId: string;
  amount: number;
  startsOnIso: string;
  endsOnIso: string | null;
  dayOfMonth: number;
  isActive: boolean;
  personActive: boolean;
}

export interface ReportInput {
  period: string;
  todayIso: string;
  people: ReportPerson[];
  charges: ReportCharge[];
  /** Al menos los pagos con `paidOn` desde el inicio de la serie de 12 meses (ver `reportWindow`). */
  payments: ReportPayment[];
  subscriptions: ReportSubscription[];
  /** Filtro aplicado al cargar (los datos ya vienen solo de ese grupo); solo se informa. */
  group?: ReportGroupFilter | null;
}

/** `NONE` = personas sin grupo. */
export interface ReportGroupFilter {
  id: string;
  name: string;
}

export const NO_GROUP = 'NONE';
export const NO_GROUP_LABEL = 'Sin grupo';

/** `?grupo=` de la dirección: un id con forma razonable o `NONE`; cualquier otra cosa = sin filtro. */
export function parseGroupParam(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (raw === NO_GROUP) return NO_GROUP;
  return /^[A-Za-z0-9_-]{1,40}$/.test(raw) ? raw : null;
}

/**
 * Qué datos hay que cargar para armar el informe sin traer toda la historia:
 *  - pagos con `paidOn >= windowStartIso`;
 *  - cobros con vencimiento desde `windowStartIso`, más los anteriores que hoy
 *    siguen impagos o que tienen algún pago desde `windowStartIso` (así se sabe
 *    si al corte se debían y a qué cobro corresponde cada pago del período).
 */
export function reportWindow(period: string, todayIso: string): { windowStartIso: string; cutoffIso: string } {
  return { windowStartIso: periodStart(addPeriods(period, -(SERIES_MONTHS - 1))), cutoffIso: cutoffFor(period, todayIso) };
}

export function cutoffFor(period: string, todayIso: string): string {
  const end = periodEnd(period);
  return end < todayIso ? end : todayIso;
}

// ─── Salida ──────────────────────────────────────────────────────────────────

export const SERIES_MONTHS = 12;
export const PROJECTION_MONTHS = 3;

export const AGING_BUCKETS = [
  { id: 'D1_30', label: '1 a 30 días', min: 1, max: 30 },
  { id: 'D31_60', label: '31 a 60 días', min: 31, max: 60 },
  { id: 'D61_90', label: '61 a 90 días', min: 61, max: 90 },
  { id: 'D90_PLUS', label: 'Más de 90 días', min: 91, max: Number.POSITIVE_INFINITY },
] as const;

export interface AgingBucket {
  id: (typeof AGING_BUCKETS)[number]['id'];
  label: string;
  amount: number;
  charges: number;
  people: number;
}

export interface DebtorRow {
  personId: string;
  name: string;
  groupName: string | null;
  rut: string | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  overdue: number;
  overdueCharges: number;
  oldestDueIso: string;
  daysLate: number;
}

export interface PersonReportRow {
  personId: string;
  name: string;
  groupName: string | null;
  rut: string | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  createdIso: string;
  /** Suma mensual de sus mensualidades activas. */
  monthlyAmount: number;
  billedInPeriod: number;
  paidInPeriod: number;
  overdue: number;
  /** Lo que vencía hasta fin de mes (vencido o no) y no estaba pagado al corte. */
  pending: number;
}

export interface MonthPoint {
  period: string;
  label: string;
  /** Vencimientos del mes (no anulados al corte). */
  billed: number;
  /** Pagos con fecha en el mes. */
  collected: number;
  /** De lo que venció en el mes, cuánto se había pagado al corte. */
  collectedOfBilled: number;
}

export interface ProjectionPoint {
  period: string;
  label: string;
  /** Cobros ya creados (cuotas, cobros únicos, mensualidades ya generadas) + mensualidades que aún no se generan. */
  expected: number;
  /** Parte de `expected` que ya está pagada por adelantado. */
  prepaid: number;
  fromSubscriptions: number;
}

export interface GroupReportRow {
  /** `null` = sin grupo. */
  groupId: string | null;
  name: string;
  activePeople: number;
  billed: number;
  collectedOfBilled: number;
  /** Lo que ya venció al corte (en un mes cerrado, todo el mes) y cuánto de eso estaba pagado. */
  dueSoFar: number;
  collectedOfDue: number;
  collectionRate: number | null;
  collected: number;
  overdue: number;
  debtors: number;
}

export interface ConceptRow {
  concept: string;
  billed: number;
  collected: number;
  pending: number;
  charges: number;
}

export interface ChargeReportRow {
  chargeId: string;
  personId: string;
  personName: string;
  concept: string;
  installmentLabel: string | null;
  dueIso: string;
  amount: number;
  paidAtCutoff: number;
  pendingAtCutoff: number;
  status: 'PAID' | 'PARTIAL' | 'UNPAID' | 'CANCELLED';
  daysLate: number;
}

export interface BillingReport {
  period: string;
  periodLabel: string;
  cutoffIso: string;
  /** El mes aún no termina: las cifras son «a la fecha». */
  inProgress: boolean;
  group: ReportGroupFilter | null;
  summary: {
    billed: number;
    billedCharges: number;
    collected: number;
    payments: number;
    collectedOfBilled: number;
    /** Del mes, lo que ya venció al corte (en un mes cerrado = `billed`) y lo pagado de eso. */
    dueSoFar: number;
    collectedOfDue: number;
    /** % de lo ya vencido en el mes que se pagó al corte; `null` si aún no vence nada (no se inventa). */
    collectionRate: number | null;
    /** Pagos del mes que saldaron deuda de meses anteriores. */
    recoveredFromPrevious: number;
    /** Pagos del mes por cobros que vencen después. */
    collectedInAdvance: number;
    cancelled: number;
    cancelledCharges: number;
    overdue: number;
    debtors: number;
    pending: number;
    activePeople: number;
    inactivePeople: number;
    newPeople: number;
    activeSubscriptions: number;
    /** Suma mensual de las mensualidades activas hoy de personas activas. */
    monthlyRecurring: number;
  };
  aging: AgingBucket[];
  byMethod: Array<{ method: string; amount: number; payments: number }>;
  series: MonthPoint[];
  projection: ProjectionPoint[];
  concepts: ConceptRow[];
  /** Desglose por grupo; vacío si nadie tiene grupo (no se inventa una fila). */
  byGroup: GroupReportRow[];
  debtors: DebtorRow[];
  people: PersonReportRow[];
  /** Cobros que vencen en el mes. */
  periodCharges: ChargeReportRow[];
  /** Todos los cobros vencidos e impagos al corte (de cualquier mes). */
  overdueCharges: ChargeReportRow[];
  /** Pagos con fecha en el mes. */
  periodPayments: Array<ReportPayment & { personName: string; concept: string; installmentLabel: string | null }>;
}

const installmentLabel = (c: ReportCharge) => (c.installmentNo && c.installmentCount ? `Cuota ${c.installmentNo} de ${c.installmentCount}` : null);
const inPeriod = (iso: string, period: string) => iso.slice(0, 7) === period;

export function buildBillingReport(input: ReportInput): BillingReport {
  const { period, todayIso } = input;
  const cutoff = cutoffFor(period, todayIso);
  const firstSeries = addPeriods(period, -(SERIES_MONTHS - 1));
  const personById = new Map(input.people.map((p) => [p.id, p]));

  // Lo pagado al corte = lo pagado hoy − lo que se pagó después del corte.
  const paidAfterCutoff = new Map<string, number>();
  for (const p of input.payments) {
    if (p.paidOnIso > cutoff) paidAfterCutoff.set(p.chargeId, (paidAfterCutoff.get(p.chargeId) ?? 0) + p.amount);
  }
  const paidAt = (c: ReportCharge) => Math.max(0, c.paidAmount - (paidAfterCutoff.get(c.id) ?? 0));
  const liveAtCutoff = (c: ReportCharge) => c.cancelledIso === null || c.cancelledIso > cutoff;

  const chargeRow = (c: ReportCharge): ChargeReportRow => {
    const live = liveAtCutoff(c);
    const paid = paidAt(c);
    const pending = live ? c.amount - paid : 0;
    return {
      chargeId: c.id,
      personId: c.personId,
      personName: personById.get(c.personId)?.name ?? '',
      concept: c.concept,
      installmentLabel: installmentLabel(c),
      dueIso: c.dueIso,
      amount: c.amount,
      paidAtCutoff: paid,
      pendingAtCutoff: pending,
      status: !live ? 'CANCELLED' : pending <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
      daysLate: live && pending > 0 && c.dueIso < cutoff ? diffDays(c.dueIso, cutoff) : 0,
    };
  };

  const chargeById = new Map(input.charges.map((c) => [c.id, c]));
  const rows = input.charges.map(chargeRow);
  const rowById = new Map(rows.map((r) => [r.chargeId, r]));

  // ─── Resumen del mes ───
  let billed = 0;
  let billedCharges = 0;
  let collectedOfBilled = 0;
  let dueSoFar = 0;
  let collectedOfDue = 0;
  let cancelled = 0;
  let cancelledCharges = 0;
  const concepts = new Map<string, ConceptRow>();
  const periodCharges: ChargeReportRow[] = [];
  for (const c of input.charges) {
    if (!inPeriod(c.dueIso, period)) continue;
    const row = rowById.get(c.id)!;
    periodCharges.push(row);
    if (row.status === 'CANCELLED') {
      cancelled += c.amount;
      cancelledCharges++;
      continue;
    }
    billed += c.amount;
    billedCharges++;
    collectedOfBilled += row.paidAtCutoff;
    // La tasa mide lo que YA venció: un cobro que vence el 20 no baja la tasa del día 5.
    if (c.dueIso <= cutoff) {
      dueSoFar += c.amount;
      collectedOfDue += row.paidAtCutoff;
    }
    const concept = concepts.get(c.concept) ?? { concept: c.concept, billed: 0, collected: 0, pending: 0, charges: 0 };
    concept.billed += c.amount;
    concept.collected += row.paidAtCutoff;
    concept.pending += row.pendingAtCutoff;
    concept.charges++;
    concepts.set(c.concept, concept);
  }

  let collected = 0;
  let payments = 0;
  let recoveredFromPrevious = 0;
  let collectedInAdvance = 0;
  const methods = new Map<string, { method: string; amount: number; payments: number }>();
  const periodPayments: BillingReport['periodPayments'] = [];
  for (const p of input.payments) {
    if (!inPeriod(p.paidOnIso, period) || p.paidOnIso > cutoff) continue;
    collected += p.amount;
    payments++;
    const charge = chargeById.get(p.chargeId);
    if (charge && charge.dueIso < periodStart(period)) recoveredFromPrevious += p.amount;
    if (charge && charge.dueIso > periodEnd(period)) collectedInAdvance += p.amount;
    const m = methods.get(p.method) ?? { method: p.method, amount: 0, payments: 0 };
    m.amount += p.amount;
    m.payments++;
    methods.set(p.method, m);
    periodPayments.push({ ...p, personName: personById.get(p.personId)?.name ?? '', concept: charge?.concept ?? '', installmentLabel: charge ? installmentLabel(charge) : null });
  }

  // ─── Deuda al corte: antigüedad, morosos y saldo por persona ───
  const aging = AGING_BUCKETS.map((b) => ({ id: b.id, label: b.label, amount: 0, charges: 0, people: new Set<string>() }));
  const debtorAcc = new Map<string, { overdue: number; charges: number; oldest: string }>();
  const pendingByPerson = new Map<string, number>();
  const overdueCharges: ChargeReportRow[] = [];
  for (const row of rows) {
    if (row.pendingAtCutoff <= 0 || row.dueIso > periodEnd(period)) continue;
    pendingByPerson.set(row.personId, (pendingByPerson.get(row.personId) ?? 0) + row.pendingAtCutoff);
    if (row.daysLate <= 0) continue;
    overdueCharges.push(row);
    const bucket = aging[AGING_BUCKETS.findIndex((b) => row.daysLate >= b.min && row.daysLate <= b.max)]!;
    bucket.amount += row.pendingAtCutoff;
    bucket.charges++;
    bucket.people.add(row.personId);
    const d = debtorAcc.get(row.personId) ?? { overdue: 0, charges: 0, oldest: row.dueIso };
    d.overdue += row.pendingAtCutoff;
    d.charges++;
    if (row.dueIso < d.oldest) d.oldest = row.dueIso;
    debtorAcc.set(row.personId, d);
  }
  overdueCharges.sort((a, b) => b.daysLate - a.daysLate || a.personName.localeCompare(b.personName, 'es'));

  const debtors: DebtorRow[] = [...debtorAcc.entries()]
    .map(([personId, d]) => {
      const p = personById.get(personId);
      return {
        personId,
        name: p?.name ?? '',
        groupName: p?.groupName ?? null,
        rut: p?.rut ?? null,
        email: p?.email ?? null,
        phone: p?.phone ?? null,
        isActive: p?.isActive ?? false,
        overdue: d.overdue,
        overdueCharges: d.charges,
        oldestDueIso: d.oldest,
        daysLate: diffDays(d.oldest, cutoff),
      };
    })
    .sort((a, b) => b.overdue - a.overdue || b.daysLate - a.daysLate);

  // ─── Serie de 12 meses ───
  const series: MonthPoint[] = Array.from({ length: SERIES_MONTHS }, (_, i) => {
    const p = addPeriods(firstSeries, i);
    return { period: p, label: periodShortLabel(p), billed: 0, collected: 0, collectedOfBilled: 0 };
  });
  const seriesIndex = new Map(series.map((s, i) => [s.period, i]));
  for (const row of rows) {
    const i = seriesIndex.get(row.dueIso.slice(0, 7));
    if (i === undefined || row.status === 'CANCELLED') continue;
    series[i]!.billed += row.amount;
    series[i]!.collectedOfBilled += row.paidAtCutoff;
  }
  for (const p of input.payments) {
    const i = seriesIndex.get(p.paidOnIso.slice(0, 7));
    if (i === undefined || p.paidOnIso > cutoff) continue;
    series[i]!.collected += p.amount;
  }

  // ─── Proyección: lo que viene ───
  // Empieza en el mes siguiente al informe, pero nunca antes del mes en curso.
  const nextMonth = addPeriods(period, 1);
  const currentMonth = todayIso.slice(0, 7);
  const projectionStart = nextMonth > currentMonth ? nextMonth : currentMonth;
  const existingSubDues = new Set(input.charges.filter((c) => c.subscriptionId).map((c) => `${c.subscriptionId}|${c.dueIso}`));
  const projection: ProjectionPoint[] = Array.from({ length: PROJECTION_MONTHS }, (_, i) => {
    const p = addPeriods(projectionStart, i);
    let expected = 0;
    let prepaid = 0;
    let fromSubscriptions = 0;
    for (const c of input.charges) {
      if (!inPeriod(c.dueIso, p) || c.cancelledIso !== null) continue;
      expected += c.amount;
      prepaid += c.paidAmount;
      if (c.subscriptionId) fromSubscriptions += c.amount;
    }
    for (const s of input.subscriptions) {
      if (!s.isActive || !s.personActive) continue;
      const dues = subscriptionDueDates({ startsOn: s.startsOnIso, endsOn: s.endsOnIso, dayOfMonth: s.dayOfMonth }, periodEnd(p));
      for (const due of dues) {
        if (!inPeriod(due, p) || existingSubDues.has(`${s.id}|${due}`)) continue;
        expected += s.amount;
        fromSubscriptions += s.amount;
      }
    }
    return { period: p, label: periodShortLabel(p), expected, prepaid, fromSubscriptions };
  });

  // ─── Personas ───
  const monthlyByPerson = new Map<string, number>();
  let activeSubscriptions = 0;
  let monthlyRecurring = 0;
  for (const s of input.subscriptions) {
    if (!s.isActive || !s.personActive) continue;
    if (s.endsOnIso && s.endsOnIso < todayIso) continue;
    activeSubscriptions++;
    monthlyRecurring += s.amount;
    monthlyByPerson.set(s.personId, (monthlyByPerson.get(s.personId) ?? 0) + s.amount);
  }
  const billedByPerson = new Map<string, number>();
  for (const row of periodCharges) {
    if (row.status !== 'CANCELLED') billedByPerson.set(row.personId, (billedByPerson.get(row.personId) ?? 0) + row.amount);
  }
  const paidByPerson = new Map<string, number>();
  for (const p of periodPayments) paidByPerson.set(p.personId, (paidByPerson.get(p.personId) ?? 0) + p.amount);

  const people: PersonReportRow[] = input.people
    // Anotada al corte, o con movimiento en este reporte (p. ej. importada hoy con deuda de meses atrás).
    .filter((p) => p.createdIso <= cutoff || billedByPerson.has(p.id) || paidByPerson.has(p.id) || pendingByPerson.has(p.id))
    .map((p) => ({
      personId: p.id,
      name: p.name,
      groupName: p.groupName,
      rut: p.rut,
      email: p.email,
      phone: p.phone,
      isActive: p.isActive,
      createdIso: p.createdIso,
      monthlyAmount: monthlyByPerson.get(p.id) ?? 0,
      billedInPeriod: billedByPerson.get(p.id) ?? 0,
      paidInPeriod: paidByPerson.get(p.id) ?? 0,
      overdue: debtorAcc.get(p.id)?.overdue ?? 0,
      pending: pendingByPerson.get(p.id) ?? 0,
    }))
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, 'es'));

  // ─── Por grupo ───
  const groupKey = (personId: string) => personById.get(personId)?.groupId ?? null;
  const groupAcc = new Map<string | null, GroupReportRow>();
  const groupRow = (key: string | null): GroupReportRow => {
    let row = groupAcc.get(key);
    if (!row) {
      const name = key === null ? NO_GROUP_LABEL : (input.people.find((p) => p.groupId === key)?.groupName ?? '');
      row = { groupId: key, name, activePeople: 0, billed: 0, collectedOfBilled: 0, dueSoFar: 0, collectedOfDue: 0, collectionRate: null, collected: 0, overdue: 0, debtors: 0 };
      groupAcc.set(key, row);
    }
    return row;
  };
  for (const p of people) if (p.isActive) groupRow(groupKey(p.personId)).activePeople++;
  for (const row of periodCharges) {
    if (row.status === 'CANCELLED') continue;
    const g = groupRow(groupKey(row.personId));
    g.billed += row.amount;
    g.collectedOfBilled += row.paidAtCutoff;
    if (row.dueIso <= cutoff) {
      g.dueSoFar += row.amount;
      g.collectedOfDue += row.paidAtCutoff;
    }
  }
  for (const p of periodPayments) groupRow(groupKey(p.personId)).collected += p.amount;
  for (const d of debtors) {
    const g = groupRow(groupKey(d.personId));
    g.overdue += d.overdue;
    g.debtors++;
  }
  const anyGroup = input.people.some((p) => p.groupId !== null);
  const byGroup = anyGroup
    ? [...groupAcc.values()]
        .map((g) => ({ ...g, collectionRate: g.dueSoFar > 0 ? Math.round((g.collectedOfDue / g.dueSoFar) * 1000) / 10 : null }))
        .sort((a, b) => (a.groupId === null ? 1 : b.groupId === null ? -1 : a.name.localeCompare(b.name, 'es')))
    : [];

  const overdue = debtors.reduce((sum, d) => sum + d.overdue, 0);
  const pending = [...pendingByPerson.values()].reduce((sum, v) => sum + v, 0);

  return {
    period,
    periodLabel: periodLabel(period),
    cutoffIso: cutoff,
    inProgress: cutoff < periodEnd(period),
    group: input.group ?? null,
    summary: {
      billed,
      billedCharges,
      collected,
      payments,
      collectedOfBilled,
      dueSoFar,
      collectedOfDue,
      collectionRate: dueSoFar > 0 ? Math.round((collectedOfDue / dueSoFar) * 1000) / 10 : null,
      recoveredFromPrevious,
      collectedInAdvance,
      cancelled,
      cancelledCharges,
      overdue,
      debtors: debtors.length,
      pending,
      activePeople: people.filter((p) => p.isActive).length,
      inactivePeople: people.filter((p) => !p.isActive).length,
      newPeople: people.filter((p) => inPeriod(p.createdIso, period)).length,
      activeSubscriptions,
      monthlyRecurring,
    },
    aging: aging.map((b) => ({ id: b.id, label: b.label, amount: b.amount, charges: b.charges, people: b.people.size })),
    byMethod: [...methods.values()].sort((a, b) => b.amount - a.amount),
    series,
    projection,
    concepts: [...concepts.values()].sort((a, b) => b.billed - a.billed),
    byGroup,
    debtors,
    people,
    periodCharges: periodCharges.sort((a, b) => a.dueIso.localeCompare(b.dueIso) || a.personName.localeCompare(b.personName, 'es')),
    overdueCharges,
    periodPayments: periodPayments.sort((a, b) => a.paidOnIso.localeCompare(b.paidOnIso) || a.personName.localeCompare(b.personName, 'es')),
  };
}

/**
 * Panel «Pagar varias cuotas» (ficha de la persona en Socios y Cobros): ofrece
 * los atajos que corresponden y el adelanto solo a quien tiene mensualidad activa.
 * El reparto en sí se prueba en `member-billing-bulk-payment.test.ts`.
 */

jest.mock('@/modules/member-billing/actions/member-billing.actions', () => ({ registerBulkPaymentAction: jest.fn() }));

import { renderToStaticMarkup } from 'react-dom/server';
import BulkPaymentPanel from '@/components/member-billing/BulkPaymentPanel';
import type { PersonDetail } from '@/modules/member-billing/services/member-billing.service';

const TODAY = '2026-12-18';

const charge = (id: string, dueIso: string, extra: Partial<PersonDetail['charges'][number]> = {}): PersonDetail['charges'][number] => ({
  id,
  concept: 'Mensualidad',
  installmentLabel: null,
  dueIso,
  amount: 30_000,
  paidAmount: 0,
  pending: 30_000,
  state: dueIso < TODAY ? 'OVERDUE' : 'PENDING',
  fromSubscription: true,
  subscriptionId: 's1',
  ...extra,
});

const detail = (over: Partial<PersonDetail> = {}, active = true): PersonDetail => ({
  person: { id: 'p1', name: 'María', rut: null, email: null, phone: null, notes: null, isActive: active, remindersEnabled: true, groupId: null, groupName: null },
  subscriptions: [{ id: 's1', concept: 'Mensualidad', amount: 30_000, dayOfMonth: 5, startsOnIso: '2026-11-05', endsOnIso: '2027-03-05', isActive: true }],
  charges: [charge('c1', '2026-11-05'), charge('c2', '2026-12-05'), charge('c3', '2027-01-05')],
  payments: [],
  totals: { pending: 90_000, overdue: 60_000, paid: 0 },
  ...over,
});

const render = (d: PersonDetail) =>
  renderToStaticMarkup(<BulkPaymentPanel detail={d} bankAccounts={[]} today={TODAY} busy={false} run={jest.fn()} onClose={jest.fn()} />);

describe('BulkPaymentPanel', () => {
  it('ofrece ponerse al día y adelantar solo las mensualidades que aún no existen', () => {
    const html = render(detail());
    expect(html).toContain('Pagar varias cuotas');
    expect(html).toContain('Lo vencido');
    expect(html).toContain('Todo lo pendiente');
    // Enero ya existe; con término en marzo quedan febrero y marzo por adelantar.
    expect(html).toContain('Adelantar mensualidades hasta');
    expect(html).toMatch(/febrero(?: de)? 2027 \(1 mensualidad\)/);
    expect(html).toMatch(/marzo(?: de)? 2027 \(2 mensualidades\)/);
    expect(html).not.toMatch(/enero(?: de)? 2027/);
    // Sin monto todavía no se puede registrar.
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Registrar pago<\/button>/);
  });

  it('a una persona de baja no le ofrece adelantar', () => {
    const html = render(detail({}, false));
    expect(html).toContain('Lo vencido');
    expect(html).not.toContain('Adelantar mensualidades hasta');
  });

  it('sin deuda ni mensualidad activa lo dice en vez de mostrar atajos', () => {
    const html = render(detail({ subscriptions: [], charges: [charge('c1', '2026-11-05', { paidAmount: 30_000, pending: 0, state: 'PAID' })] }));
    expect(html).not.toContain('Lo vencido');
    expect(html).toContain('No tiene cobros pendientes ni mensualidades activas para adelantar.');
  });
});

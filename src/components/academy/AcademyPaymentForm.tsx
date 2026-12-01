'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Banknote, CalendarDays, CreditCard, Upload } from 'lucide-react';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { ACADEMY_RECEIPT_ACCEPT, ACADEMY_RECEIPT_MAX_BYTES } from '@/lib/academy/payments';
import { PublicBadge, PublicButton, PublicCard, PublicCardHeader, PublicField, PublicPage, PublicShell, PublicTopBar, PublicTotal } from '@/components/public/PublicShell';
import type { AcademyPaymentPortal } from '@/modules/academy/services/academy-payment.service';
import { periodLabel } from './shared';
import styles from './academy-public.module.css';

type PaymentAction = 'transfer' | 'online' | 'sync';
type PaymentResponse = { success: true; data: { checkoutUrl: string } | null } | { success: false; error: string };

export default function AcademyPaymentForm({ portal, token, initialPeriod }: { portal: AcademyPaymentPortal; token: string; initialPeriod?: string }) {
  const { formatBase: formatCurrency } = useMoney();
  const router = useRouter();
  const [period, setPeriod] = useState(() => initialPeriod ?? portal.periods.find((item) => item.paidAmount === null)?.period ?? portal.periods[0]?.period ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receiptName, setReceiptName] = useState('');
  const [submittedPeriod, setSubmittedPeriod] = useState('');
  const selected = portal.periods.find((item) => item.period === period) ?? portal.periods[0];

  async function send(action: PaymentAction, form = new FormData()) {
    if (!selected || busy) return;
    setError('');
    setBusy(true);
    form.set('period', selected.period);
    form.set('action', action);
    try {
      const response = await fetch('/api/public/academy/' + token + '/payments', { method: 'POST', body: form });
      const result = (await response.json()) as PaymentResponse;
      if (!result.success) {
        setError(result.error);
        return;
      }
      if (result.data?.checkoutUrl) {
        window.location.assign(result.data.checkoutUrl);
        return;
      }
      if (action === 'transfer') {
        setSubmittedPeriod(selected.period);
        setReceiptName('');
      }
      router.refresh();
    } catch {
      setError('No pudimos completar la solicitud. Revisa tu conexión e intenta nuevamente.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const receipt = form.get('receipt');
    if (receipt instanceof File && receipt.size > ACADEMY_RECEIPT_MAX_BYTES) {
      setError('El comprobante debe pesar hasta 4 MB.');
      return;
    }
    void send(portal.online ? 'online' : 'transfer', form);
  }

  const transferPending = selected?.pending === 'TRANSFER' || (selected?.period === submittedPeriod && !selected.reviewNote);
  const checkoutPending = selected?.pending === 'KHIPU';
  const isPaid = selected?.paidAmount != null;
  const canPay = Boolean(selected && !isPaid && !transferPending && !checkoutPending && portal.amount && (portal.online || portal.bankTransferInfo));

  return (
    <PublicPage accent="violet" className={styles.page}>
      <PublicTopBar brand={portal.companyName} right="Mensualidades" />
      <PublicShell>
        <PublicCard glow className={styles.card}>
          <PublicCardHeader icon={<CreditCard size={22} />} title="Paga tu mensualidad" />
          <div className="pub-form">
            {selected ? (
              <>
                <fieldset className={styles.section}>
                  <legend><CalendarDays size={18} aria-hidden="true" /> Cuota de Academia</legend>
                  <PublicField id="payment-period" label="Mes">
                    <select id="payment-period" className={styles.monthSelect} disabled={busy} value={selected.period} onChange={(event) => { setPeriod(event.target.value); setError(''); setReceiptName(''); }}>
                      {portal.periods.map((item) => <option key={item.period} value={item.period}>{periodLabel(item.period)}</option>)}
                    </select>
                  </PublicField>
                  {isPaid ? (
                    <PublicTotal label="Cuota pagada" value={formatCurrency(selected.paidAmount ?? 0)} />
                  ) : transferPending ? (
                    <div role="status"><PublicBadge tone="warn">Comprobante en revisión</PublicBadge><p className="pub-hint">La academia verificará la transferencia y actualizará la cuota.</p></div>
                  ) : checkoutPending ? (
                    <div role="status"><PublicBadge tone="warn">Confirmación de Khipu pendiente</PublicBadge><p className="pub-hint">Si ya pagaste, puedes actualizar el estado de tu cuota.</p></div>
                  ) : portal.amount ? (
                    <PublicTotal label="Total a pagar" value={formatCurrency(portal.amount)} />
                  ) : (
                    <p className="pub-hint">Pide a la academia que configure el monto de tu mensualidad.</p>
                  )}
                  {selected.reviewNote && !isPaid && (
                    <p className="pub-error" role="status">La academia no pudo confirmar el último comprobante. {selected.reviewNote}</p>
                  )}
                </fieldset>

                {checkoutPending && !isPaid && (
                  <div className="pub-form">
                    {selected.checkoutUrl && <a href={selected.checkoutUrl} className={styles.continueLink}>Continuar en Khipu</a>}
                    <PublicButton type="button" disabled={busy} onClick={() => void send('sync')}>{busy ? 'Consultando…' : 'Actualizar estado'}</PublicButton>
                  </div>
                )}

                {canPay && (
                  <form key={selected.period} className="pub-form" onSubmit={submit} aria-busy={busy}>
                    {portal.online ? (
                      <fieldset className={styles.section}>
                        <legend><Banknote size={18} aria-hidden="true" /> Pago en línea</legend>
                        <PublicField id="payer-email" label="Correo de quien paga">
                          <input id="payer-email" type="email" name="email" autoComplete="email" maxLength={120} required />
                        </PublicField>
                      </fieldset>
                    ) : (
                      <>
                        <fieldset className={styles.section}>
                          <legend><Banknote size={18} aria-hidden="true" /> Datos de transferencia</legend>
                          <p className={styles.bankDetails}>{portal.bankTransferInfo}</p>
                        </fieldset>
                        <fieldset className={styles.section}>
                          <legend><Upload size={18} aria-hidden="true" /> Comprobante</legend>
                          <PublicField id="payment-receipt" label="Adjunta el comprobante" hint="PDF, JPG, PNG o WebP de hasta 4 MB.">
                            <div className={styles.filePicker}>
                              <input id="payment-receipt" className={styles.fileInput} type="file" name="receipt" accept={ACADEMY_RECEIPT_ACCEPT} required onChange={(event) => setReceiptName(event.target.files?.[0]?.name ?? '')} />
                              <label htmlFor="payment-receipt" className={styles.fileTrigger}>Elegir archivo</label>
                              {receiptName && <span role="status">{receiptName}</span>}
                            </div>
                          </PublicField>
                        </fieldset>
                      </>
                    )}
                    <PublicButton type="submit" full disabled={busy}>{busy ? 'Enviando…' : portal.online ? 'Pagar con Khipu' : 'Enviar comprobante'}</PublicButton>
                  </form>
                )}
                {!isPaid && !transferPending && !checkoutPending && !portal.online && !portal.bankTransferInfo && (
                  <p className="pub-hint">La academia aún no ha publicado sus datos bancarios. Contáctala para consultar cómo pagar.</p>
                )}
              </>
            ) : (
              <p className="pub-hint">Todavía no tienes cuotas disponibles.</p>
            )}
            {error && <p className="pub-error" role="alert">{error}</p>}
          </div>
        </PublicCard>
      </PublicShell>
    </PublicPage>
  );
}

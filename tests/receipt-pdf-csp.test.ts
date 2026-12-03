/**
 * Los comprobantes de pago se abren en PDF en la pestaña del navegador. El visor de PDF de
 * Chrome/Edge es un plugin embebido: con `object-src 'none'` (la política global) la pestaña
 * queda en blanco. Estas rutas deben llevar `object-src 'self'` y el resto de la app, `'none'`.
 */
const nextConfig = require('../next.config.js') as { headers: () => Promise<Array<{ source: string; headers: Array<{ key: string; value: string }> }>> };

const csp = (rule: { headers: Array<{ key: string; value: string }> } | undefined) =>
  rule?.headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';

describe('CSP de los comprobantes en PDF', () => {
  const RECEIPT_SOURCES = [
    '/api/member-billing/payments/:id/receipt',
    '/api/payment-plans/online-payments/:orderId/receipt',
    '/api/public/installments/orders/:accessToken/receipt',
  ];

  it.each(RECEIPT_SOURCES)('%s permite el visor de PDF (object-src self)', async (source) => {
    const rules = await nextConfig.headers();
    const value = csp(rules.find((r) => r.source === source));
    expect(value).toContain("object-src 'self'");
    expect(value).not.toContain("object-src 'none'");
  });

  it('la política global sigue bloqueando plugins y las de comprobante van después de ella', async () => {
    const rules = await nextConfig.headers();
    const globalIdx = rules.findIndex((r) => r.source.startsWith('/((?!epione'));
    expect(csp(rules[globalIdx])).toContain("object-src 'none'");
    for (const source of RECEIPT_SOURCES) {
      expect(rules.findIndex((r) => r.source === source)).toBeGreaterThan(globalIdx);
    }
  });

  it('solo cambia object-src: el resto de la política es idéntico a la global', async () => {
    const rules = await nextConfig.headers();
    const global = csp(rules.find((r) => r.source.startsWith('/((?!epione')));
    const receipt = csp(rules.find((r) => r.source === RECEIPT_SOURCES[0]));
    expect(receipt.replace("object-src 'self'", "object-src 'none'")).toBe(global);
  });
});

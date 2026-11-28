export const ACADEMY_RECEIPT_MAX_BYTES = 4 * 1024 * 1024;
export const ACADEMY_RECEIPT_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
export const ACADEMY_PAYMENT_TOKEN_PATTERN = /^[a-f0-9]{64}$/;

export function academyPaymentPath(token: string): string {
  return `/academia/pagos/${token}`;
}

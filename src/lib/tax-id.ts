import { cleanRut, formatRut, validateRut } from '@/lib/chile/rut';

/**
 * Identificador tributario a guardar: en Chile el RUT validado con módulo 11 y
 * en formato canónico; fuera de Chile el del país (RFC, NIT, CUIT, EIN…), que
 * solo se normaliza (sin espacios de más, en mayúsculas) porque cada país tiene
 * su propio algoritmo.
 */
export function normalizeCompanyTaxId(raw: string, isChile: boolean): string {
  if (isChile) {
    const rutClean = cleanRut(raw);
    if (!validateRut(rutClean)) throw new Error('RUT inválido');
    return formatRut(rutClean);
  }
  const taxId = raw.trim().replace(/\s+/g, ' ').toUpperCase();
  if (taxId.length < 3 || taxId.length > 30 || !/^[A-Z0-9Ñ& .\-/]+$/u.test(taxId)) {
    throw new Error('Identificación tributaria inválida: usa entre 3 y 30 letras, números, puntos, guiones o barras');
  }
  return taxId;
}

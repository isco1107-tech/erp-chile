import {
  describeScaleLabel,
  parseScaleLabel,
  scaleCodeKey,
  scaleLabelQuantity,
  scaleProblemMessage,
  type ScaleLabelFormat,
} from '@/lib/pos/scale-label';

export interface CountScanLine {
  id: string;
  sku: string;
  name: string;
  barcode: string | null;
  packagings: { barcode: string; factor: number; name: string }[];
  scaleCode: string | null;
  grossPrice: number;
}

export type CountScanResult =
  | { ok: true; lineId: string; quantity: number; label: string }
  | { ok: false; error: string };

export interface CountScanIndex {
  codes: Map<string, { lineId: string; factor: number; label: string }>;
  plu: Map<string, CountScanLine>;
}

/** Índice de lo que se puede escanear en un conteo: SKU, código de barras, empaques y PLU de balanza. */
export function buildCountScanIndex(lines: CountScanLine[]): CountScanIndex {
  const codes = new Map<string, { lineId: string; factor: number; label: string }>();
  const plu = new Map<string, CountScanLine>();
  for (const line of lines) {
    codes.set(line.sku.toUpperCase(), { lineId: line.id, factor: 1, label: line.name });
    for (const packaging of line.packagings) {
      codes.set(packaging.barcode.toUpperCase(), { lineId: line.id, factor: packaging.factor, label: `${line.name} (${packaging.name})` });
    }
    if (line.barcode) codes.set(line.barcode.toUpperCase(), { lineId: line.id, factor: 1, label: line.name });
    const key = scaleCodeKey(line.scaleCode);
    if (key) plu.set(key, line);
  }
  return { codes, plu };
}

/**
 * Qué suma un código escaneado en la toma de inventario. Un código del
 * catálogo (SKU, EAN o empaque) gana siempre; si no lo es y la empresa usa
 * balanza, se lee como etiqueta de balanza: suma los kilos impresos (o el
 * precio impreso ÷ precio con IVA, al gramo) al producto de ese PLU. Igual que
 * en la caja, nunca se adivina: una etiqueta ilegible o de un PLU fuera del
 * conteo se rechaza con un mensaje.
 */
export function resolveCountScan(raw: string, index: CountScanIndex, format: ScaleLabelFormat | null): CountScanResult {
  const code = raw.trim().toUpperCase();
  if (!code) return { ok: false, error: 'Escanea o escribe un código' };
  const match = index.codes.get(code);
  if (match) return { ok: true, lineId: match.lineId, quantity: match.factor, label: match.label };

  const label = format ? parseScaleLabel(code, format) : null;
  if (!label) return { ok: false, error: `El código ${code} no está en este conteo` };
  if (!label.ok) return { ok: false, error: scaleProblemMessage(label) };
  const line = index.plu.get(label.code);
  if (!line) return { ok: false, error: `La etiqueta de balanza es del PLU ${label.code}, que no está en este conteo` };
  const quantity = scaleLabelQuantity(label, line.grossPrice);
  if (quantity === null) {
    return { ok: false, error: `${line.name} no tiene precio en el catálogo: la etiqueta con precio no se puede convertir a kilos` };
  }
  return { ok: true, lineId: line.id, quantity, label: `${line.name} (balanza ${describeScaleLabel(label)})` };
}

/** Suma al conteo sin arrastrar error de coma flotante (al milésimo, como el resto del inventario). */
export function addCounted(current: number | null, quantity: number): number {
  return Math.round(((current ?? 0) + quantity) * 1000) / 1000;
}

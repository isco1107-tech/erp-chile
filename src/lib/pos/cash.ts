/**
 * Efectivo en el mostrador: vuelto y montos sugeridos. CLP en enteros; los
 * billetes vigentes en Chile son $1.000, $2.000, $5.000, $10.000 y $20.000.
 */
export const CASH_BILLS = [1000, 2000, 5000, 10000, 20000] as const;

/** Cuántos dígitos acepta el campo de efectivo recibido (el esquema del servidor exige un entero). */
export const MAX_CASH_DIGITS = 9;

/** Solo dígitos: el campo ignora cualquier otra tecla que entregue el teclado o el lector. */
export function parseCashDigits(input: string): number {
  const digits = input.replace(/\D/g, '').slice(0, MAX_CASH_DIGITS);
  return digits ? Number(digits) : 0;
}

/** Positivo = vuelto; negativo = lo que falta. */
export function changeFor(total: number, received: number): number {
  return received - total;
}

/**
 * Montos con los que suele pagar el cliente, de menor a mayor, sin repetir el
 * total exacto (que tiene su propio botón). Se redondea el total hacia arriba
 * a mil, cinco mil, diez mil y veinte mil, y se suman los billetes que lo
 * cubren: con $3.490 salen 4.000, 5.000, 10.000 y 20.000.
 */
export function suggestTenders(total: number, limit = 4): number[] {
  if (!Number.isFinite(total) || total <= 0) return [];
  const options = new Set<number>();
  for (const step of [1000, 5000, 10000, 20000]) options.add(Math.ceil(total / step) * step);
  for (const bill of CASH_BILLS) if (bill >= total) options.add(bill);
  options.delete(total);
  return [...options].sort((a, b) => a - b).slice(0, limit);
}

/**
 * Billetes y monedas de Chile para contar el cajón al cerrar, de mayor a
 * menor. Las monedas de $1 y $5 dejaron de acuñarse (la Ley 20.956 redondea los pagos en
 * efectivo a la decena), así que no se piden.
 */
export const CLP_DENOMINATIONS = [20000, 10000, 5000, 2000, 1000, 500, 100, 50, 10] as const;

/** Cuántas piezas de cada valor hay en el cajón (`{ 20000: 3, 100: 12 }`). */
export type DenominationCounts = Readonly<Record<number, number>>;

/** Tope por denominación: un cajón real no guarda cien mil piezas de nada; evita un número desbordado. */
export const MAX_PIECES_PER_DENOMINATION = 99_999;

/** Cantidad de piezas escrita por el cajero: solo dígitos; vacío = 0; fuera de rango = `null`. */
export function parsePieceCount(input: string): number | null {
  const text = input.trim();
  if (text === '') return 0;
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return value <= MAX_PIECES_PER_DENOMINATION ? value : null;
}

/**
 * Total contado a partir de las piezas. Ignora valores que no son de la lista
 * y cantidades inválidas (negativas, decimales o sobre el tope): mejor un
 * total menor que el cajero ve y corrige que uno inflado sin aviso.
 */
export function sumDenominations(counts: DenominationCounts, denominations: readonly number[] = CLP_DENOMINATIONS): number {
  let total = 0;
  for (const value of denominations) {
    const pieces = counts[value];
    if (pieces === undefined || !Number.isSafeInteger(pieces) || pieces < 0 || pieces > MAX_PIECES_PER_DENOMINATION) continue;
    total += value * pieces;
  }
  return total;
}

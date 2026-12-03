import { z } from 'zod';
import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * Correo de una cuenta del panel (`User.email`).
 *
 * Toda cuenta nueva guarda su correo en minúsculas y sin espacios: «Ana@x.cl» y
 * «ana@x.cl» son la misma persona. El índice único de la base distingue
 * mayúsculas, así que sin esto podían nacer dos cuentas para el mismo correo y
 * el login fallaba si la persona lo escribía distinto.
 *
 * Las cuentas creadas antes pueden tener mayúsculas: por eso la búsqueda prueba
 * primero el texto exacto y después sin distinguir mayúsculas, y solo acepta esa
 * segunda si hay UNA coincidencia (con dos, no adivina a cuál se refiere).
 */
export function normalizeAccountEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Campo de correo de cuenta para los esquemas Zod: valida y entrega el correo ya normalizado. */
export function accountEmailSchema(message = 'Correo electrónico inválido') {
  return z.string().trim().toLowerCase().email(message);
}

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Id de la cuenta con ese correo, o `null`. Exacto primero; si no, sin distinguir
 * mayúsculas y solo con una coincidencia. No lanza si hay duplicados heredados.
 */
export async function findAccountIdByEmail(db: Db, email: string): Promise<string | null> {
  const typed = email.trim();
  if (!typed) return null;
  const exact = await db.user.findUnique({ where: { email: typed }, select: { id: true } });
  if (exact) return exact.id;
  const matches = await db.user.findMany({
    where: { email: { equals: typed, mode: 'insensitive' } },
    select: { id: true },
    take: 2,
  });
  return matches.length === 1 ? matches[0]!.id : null;
}

/** ¿Ya hay una cuenta con ese correo (sin distinguir mayúsculas)? Para impedir duplicados al crear. */
export async function accountEmailTaken(db: Db, email: string): Promise<boolean> {
  const count = await db.user.count({ where: { email: { equals: email.trim(), mode: 'insensitive' } } });
  return count > 0;
}

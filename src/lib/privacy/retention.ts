import { prisma } from '@/lib/prisma';

/**
 * Retención y minimización (arts. 3 c, 14 d y 14 quáter, Ley 21.719): lo que ya no
 * sirve se elimina. Este motor solo toca datos SIN obligación legal de conservación
 * (mensajes de contacto, invitaciones vencidas, sesiones caducadas, huella técnica
 * de postulaciones). Los documentos tributarios, contables y laborales NO entran.
 *
 * Los plazos son valores por defecto, prudentes, por confirmar con la asesoría legal de
 * cada empresa. Por defecto el motor solo SIMULA (cuenta lo que borraría): borrar exige
 * `PRIVACY_RETENTION_EXECUTE=1`. Es irreversible, por eso no se enciende solo.
 * Es una tarea de mantenimiento de toda la plataforma: no filtra por empresa porque
 * ningún criterio depende de ella.
 */

export interface RetentionRule {
  key: string;
  label: string;
  /** Meses que se conserva antes de eliminar. */
  months: number;
  count(cutoff: Date): Promise<number>;
  apply(cutoff: Date): Promise<number>;
}

export const RETENTION_RULES: readonly RetentionRule[] = [
  {
    key: 'webMessages',
    label: 'Mensajes recibidos por los formularios de sitios web',
    months: 24,
    count: (cutoff) => prisma.webSiteMessage.count({ where: { createdAt: { lt: cutoff } } }),
    apply: async (cutoff) => (await prisma.webSiteMessage.deleteMany({ where: { createdAt: { lt: cutoff } } })).count,
  },
  {
    key: 'expiredInvitations',
    label: 'Invitaciones vencidas que nadie aceptó',
    months: 3,
    count: (cutoff) => prisma.invitation.count({ where: { acceptedAt: null, expiresAt: { lt: cutoff } } }),
    apply: async (cutoff) => (await prisma.invitation.deleteMany({ where: { acceptedAt: null, expiresAt: { lt: cutoff } } })).count,
  },
  {
    key: 'oldSessions',
    label: 'Sesiones caducadas (IP y navegador)',
    months: 6,
    count: (cutoff) => prisma.userSession.count({ where: { expiresAt: { lt: cutoff } } }),
    apply: async (cutoff) => (await prisma.userSession.deleteMany({ where: { expiresAt: { lt: cutoff } } })).count,
  },
  {
    key: 'candidateTechnicalData',
    label: 'IP y navegador guardados en postulaciones',
    months: 12,
    count: (cutoff) => prisma.candidate.count({ where: { createdAt: { lt: cutoff }, OR: [{ ipOrigen: { not: null } }, { userAgent: { not: null } }] } }),
    apply: async (cutoff) =>
      (await prisma.candidate.updateMany({ where: { createdAt: { lt: cutoff }, OR: [{ ipOrigen: { not: null } }, { userAgent: { not: null } }] }, data: { ipOrigen: null, userAgent: null } })).count,
  },
];

/** Fecha de corte: lo anterior a ella ya cumplió su plazo. */
export function retentionCutoff(now: Date, months: number): Date {
  const cutoff = new Date(now.getTime());
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  return cutoff;
}

export interface RetentionRunResult {
  executed: boolean;
  rules: Array<{ key: string; label: string; months: number; affected: number }>;
}

/** Corre todas las reglas. Con `execute: false` solo cuenta. Una regla que falla no detiene a las demás. */
export async function runRetention(options: { execute: boolean; now?: Date }): Promise<RetentionRunResult> {
  const now = options.now ?? new Date();
  const rules: RetentionRunResult['rules'] = [];
  for (const rule of RETENTION_RULES) {
    const cutoff = retentionCutoff(now, rule.months);
    const affected = options.execute ? await rule.apply(cutoff) : await rule.count(cutoff);
    rules.push({ key: rule.key, label: rule.label, months: rule.months, affected });
  }
  return { executed: options.execute, rules };
}

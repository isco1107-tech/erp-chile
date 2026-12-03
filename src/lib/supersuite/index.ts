import 'server-only';

import { after } from 'next/server';
import { DteType, type AuditAction } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { captureException } from '@/lib/observability';
import { ACCION_LEAD, ACCION_VISITA, CLIENTE_AETHER, MODULO_MARKETING } from '@/lib/marketing/supersuite-events';
import { crearSupersuite, type ClienteSupersuite } from './cliente';
import { accionDeAuditoria, alertaDeBorrado, alertaDeFolios, alertaDeSolicitud, CLAVE_SOLICITUD_BORRADO, CLAVE_SOLICITUD_MODULOS, empresaActiva, ENTIDADES_DE_EMPRESA, fichaDeEmpresa, MODULO_PLATAFORMA, moduloDeEntidad } from './modulos';

/**
 * Telemetría hacia la Supersuite (el centro de mando que monitorea a las empresas
 * que usan Aether): uso por módulo, ficha de cada empresa, latidos del POS y
 * alertas propias (folios del SII).
 *
 * Reglas:
 *  - Sin SUPERSUITE_URL y SUPERSUITE_KEY todo es un no-op: Aether funciona igual.
 *  - Nunca lanza ni frena una operación de negocio: los errores van a observabilidad.
 *  - Aether corre en Vercel (serverless): no hay envío periódico; la cola se vacía
 *    al terminar cada request con `after()`.
 *  - No sale ningún dato personal ni del documento: solo empresa, módulo y acción.
 */

let cliente: ClienteSupersuite | null | undefined;

function monitor(): ClienteSupersuite | null {
  if (cliente !== undefined) return cliente;
  const url = process.env.SUPERSUITE_URL?.trim();
  const apiKey = process.env.SUPERSUITE_KEY?.trim();
  cliente = url && apiKey
    ? crearSupersuite({
        url,
        apiKey,
        intervaloMs: 0,
        timeoutMs: 4000,
        alError: (error) => captureException(error, { module: 'supersuite' }),
      })
    : null;
  return cliente;
}

export const supersuiteHabilitada = () => monitor() !== null;

/** Programa el envío de lo encolado para cuando termine la respuesta actual. */
function enviarAlFinal(m: ClienteSupersuite): void {
  try {
    after(() => m.flush());
  } catch {
    // Fuera de un request (scripts, crons invocados a mano): se envía de inmediato.
    void m.flush();
  }
}

/**
 * Toda acción auditada viaja a la Supersuite, que es el panel de mando de lo que
 * pasa en Aether: lo de un módulo de negocio cuenta como uso de ese módulo, y lo
 * demás (usuarios, roles, ajustes, automatizaciones…) va como `plataforma`, que
 * la Supersuite muestra en Actividad sin contarlo como adopción. Viajan solo la
 * entidad, la operación y el id opaco de quien la hizo: nunca el registro.
 * Un cambio de la empresa (plan, módulos, estado) además reenvía su ficha.
 */
export function registrarUsoSupersuite(input: { companyId: string; entity: string; action: AuditAction; userId?: string }): void {
  try {
    const m = monitor();
    if (!m) return;
    if (ENTIDADES_DE_EMPRESA.has(input.entity)) void sincronizarEmpresaSupersuite(input.companyId);
    const modulo = moduloDeEntidad(input.entity) ?? MODULO_PLATAFORMA;
    m.evento(input.companyId, modulo, accionDeAuditoria(input.entity, input.action), { entidad: input.entity, operacion: input.action }, input.userId);
    enviarAlFinal(m);
  } catch (error) {
    captureException(error, { module: 'supersuite', companyId: input.companyId, extra: { entity: input.entity } });
  }
}

/** Envía la ficha actual de la empresa: nombre, ciudad, plan, alta, estado y módulos contratados. */
export async function sincronizarEmpresaSupersuite(companyId: string): Promise<void> {
  try {
    const m = monitor();
    if (!m) return;
    const empresa = await prisma.company.findFirst({
      where: { id: companyId },
      select: { businessName: true, rut: true, ciudad: true, comuna: true, planName: true, status: true, createdAt: true, maxUsers: true, maxWarehouses: true, maxWebSites: true, features: true },
    });
    if (!empresa) return;
    m.cliente(companyId, fichaDeEmpresa(empresa));
    enviarAlFinal(m);
  } catch (error) {
    captureException(error, { module: 'supersuite', companyId, extra: { step: 'sincronizarEmpresa' } });
  }
}

/** La empresa se eliminó de Aether: en la Supersuite queda como dada de baja (conserva su historia). */
export function empresaEliminadaSupersuite(companyId: string, businessName: string): void {
  try {
    const m = monitor();
    if (!m) return;
    m.cliente(companyId, { nombre: businessName, activo: false, metadata: { estadoAether: 'DELETED' } });
    enviarAlFinal(m);
  } catch (error) {
    captureException(error, { module: 'supersuite', companyId, extra: { step: 'empresaEliminada' } });
  }
}

/**
 * Folios del SII (lo llama el cron diario de alertas operativas): alerta por cada
 * tipo con pocos folios y cierre de la alerta de los tipos que ya se repusieron.
 */
export async function avisarFoliosSupersuite(companyId: string, bajos: { dteType: string; remaining: number }[]): Promise<void> {
  try {
    const m = monitor();
    if (!m) return;
    const conAlerta = new Set(bajos.map((f) => f.dteType));
    for (const f of bajos) {
      const a = alertaDeFolios(f.dteType, f.remaining);
      m.alerta(a.severidad, a.mensaje, companyId, a.clave);
    }
    // COTIZACION no es DTE: no tiene folios que avisar.
    for (const tipo of Object.values(DteType)) {
      if (tipo !== 'COTIZACION' && !conAlerta.has(tipo)) m.resolverAlerta(`folios:${tipo}`, companyId);
    }
    // El cron corre en su propio request: se espera el envío para no perderlo al terminar.
    await m.flush();
  } catch (error) {
    captureException(error, { module: 'supersuite', companyId, extra: { step: 'avisarFolios' } });
  }
}

/**
 * Latido de una caja POS. `apagada` = se cerró el turno: la Supersuite la muestra
 * apagada (no "sin señal") y no levanta alertas hasta el próximo turno.
 */
export function latidoCajaSupersuite(companyId: string, caja: { id: string; name: string }, apagada = false): void {
  try {
    const m = monitor();
    if (!m) return;
    const datos = { tipo: 'pos' as const, nombre: caja.name };
    if (apagada) m.apagado(companyId, `caja-${caja.id}`, datos);
    else m.latido(companyId, `caja-${caja.id}`, datos);
    enviarAlFinal(m);
  } catch (error) {
    captureException(error, { module: 'supersuite', companyId, extra: { step: 'latidoCaja' } });
  }
}

/**
 * Un usuario de la empresa está conectado (lo llama el latido del panel, ~60 s).
 * La Supersuite cuenta como activo a quien tuvo señal en los últimos 5 minutos.
 * Sale solo el id del usuario (opaco): nunca correo ni nombre. Al personal de
 * Aether (cuentas heredadas de plataforma) ya no se le distingue: cuenta como cualquier usuario.
 */
export function presenciaSupersuite(companyId: string, userId: string): void {
  try {
    const m = monitor();
    if (!m) return;
    m.presencia(companyId, userId);
    enviarAlFinal(m);
  } catch (error) {
    captureException(error, { module: 'supersuite', companyId, extra: { step: 'presencia' } });
  }
}

/**
 * Una empresa pidió contratar módulos o cambiar de plan. Queda una sola solicitud
 * abierta por empresa: la última reemplaza a la anterior (la Supersuite ignora una
 * alerta nueva mientras haya otra abierta con la misma clave, así que primero se
 * cierra la previa).
 */
export function solicitudModulosSupersuite(
  companyId: string,
  solicitud: { planLabel: string | null; modulos: string[]; net: number; total: number }
): void {
  try {
    const m = monitor();
    if (!m) return;
    const a = alertaDeSolicitud(solicitud);
    m.resolverAlerta(a.clave, companyId);
    m.alerta(a.severidad, a.mensaje, companyId, a.clave);
    enviarAlFinal(m);
  } catch (error) {
    captureException(error, { module: 'supersuite', companyId, extra: { step: 'solicitudModulos' } });
  }
}

/**
 * Marketing PROPIO de Aether (ADR 0015): una visita al landing desde una
 * campaña o un lead recibido. Viaja con el `clienteId` reservado `aether` y
 * solo con la campaña y fichas de listas cerradas: nunca datos de la persona.
 */
export function marketingSupersuite(accion: typeof ACCION_VISITA | typeof ACCION_LEAD, datos: Record<string, unknown>): void {
  try {
    const m = monitor();
    if (!m) return;
    m.evento(CLIENTE_AETHER, MODULO_MARKETING, accion, datos);
    enviarAlFinal(m);
  } catch (error) {
    captureException(error, { module: 'supersuite', extra: { step: 'marketing', accion } });
  }
}

/** La Supersuite ya cambió el plan o los módulos de la empresa: la solicitud abierta queda atendida. */
export function solicitudModulosAtendidaSupersuite(companyId: string): void {
  try {
    const m = monitor();
    if (!m) return;
    m.resolverAlerta(CLAVE_SOLICITUD_MODULOS, companyId);
    enviarAlFinal(m);
  } catch (error) {
    captureException(error, { module: 'supersuite', companyId, extra: { step: 'solicitudAtendida' } });
  }
}

/**
 * Un administrador de la empresa pidió borrar datos por categorías (ADR 0019). Queda UNA solicitud abierta por
 * empresa: la última reemplaza a la anterior (se cierra la previa antes de abrir la nueva). Nada se borra hasta
 * que alguien de la Supersuite la revisa y la confirma con las órdenes `datos.borrar.*`.
 */
export function solicitudBorradoSupersuite(companyId: string, solicitud: { id: string; categorias: string[]; etiquetas: string[]; filas: number }): void {
  try {
    const m = monitor();
    if (!m) return;
    const a = alertaDeBorrado(solicitud);
    m.resolverAlerta(a.clave, companyId);
    m.alerta(a.severidad, a.mensaje, companyId, a.clave, a.datos);
    enviarAlFinal(m);
  } catch (error) {
    captureException(error, { module: 'supersuite', companyId, extra: { step: 'solicitudBorrado' } });
  }
}

/** La solicitud de borrado ya no está abierta (se aprobó, se rechazó, la retiraron o venció): se cierra su alerta. */
export function solicitudBorradoCerradaSupersuite(companyId: string): void {
  try {
    const m = monitor();
    if (!m) return;
    m.resolverAlerta(CLAVE_SOLICITUD_BORRADO, companyId);
    enviarAlFinal(m);
  } catch (error) {
    captureException(error, { module: 'supersuite', companyId, extra: { step: 'solicitudBorradoCerrada' } });
  }
}

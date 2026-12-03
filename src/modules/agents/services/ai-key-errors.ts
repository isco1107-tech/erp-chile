/**
 * ¿El proveedor de IA rechazó la LLAVE (401/403) en vez de fallar por una
 * ráfaga o una caída? Es un problema de configuración del servidor: ningún
 * reintento lo arregla y al usuario hay que decírselo claro, no como una falla
 * pasajera. Función pura, sin I/O, para poder probarla sin red.
 *
 * El SDK de Gemini lanza un `ApiError` con `status` numérico; el cliente de
 * NVIDIA, un `NvidiaHttpError` con `status` (nunca llega acá: ante cualquier
 * error de NVIDIA se vuelve a Gemini).
 */
export function isAiKeyRejected(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status ?? (error as { code?: unknown } | null)?.code;
  return status === 401 || status === 403;
}

export const AI_KEY_REJECTED_MESSAGE =
  'El asistente no está disponible: la llave de IA del servidor fue rechazada. Avisa al administrador de la plataforma para que la renueve';

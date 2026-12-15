/**
 * Descarga un archivo de una ruta de la API desde el navegador.
 *
 * Un enlace `<a href>` a una ruta que falla (sesión vencida, módulo apagado,
 * error del servidor) deja al usuario mirando un JSON o una pestaña en blanco
 * sin saber qué pasó. Con `fetch` se lee el error de la respuesta y se muestra.
 */
export async function downloadFromApi(url: string, fallbackName: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      return { ok: false, error: body?.error ?? (res.status === 401 ? 'Tu sesión venció. Vuelve a iniciar sesión' : 'No se pudo descargar el archivo') };
    }
    const blob = await res.blob();
    const disposition = res.headers.get('Content-Disposition') ?? '';
    downloadBlob(blob, disposition.match(/filename="(.+?)"/)?.[1] ?? fallbackName);
    return { ok: true };
  } catch {
    return { ok: false, error: 'No se pudo descargar el archivo. Revisa tu conexión e intenta de nuevo' };
  }
}

/** Entrega al navegador un archivo armado en la misma pantalla (p. ej. un `.bpmn`). */
export function downloadBlob(blob: Blob, name: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Algunos navegadores (Safari) necesitan un respiro antes de soltar el blob.
  setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}

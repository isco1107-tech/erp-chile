import { appManifestResponse } from '@/lib/apps/manifest';

/** Manifest de la app «aula»: su identidad, alcance e íconos salen de `src/lib/apps/registry.ts`. */
export function GET(request: Request) {
  return appManifestResponse('aula', request);
}

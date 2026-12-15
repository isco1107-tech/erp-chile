/**
 * Control documental del Manual de Usuario (ISO 9001:2015 §7.5; regla en
 * `.claude/rules/documentos-y-diagramas.md`). El Word que se descarga es una
 * COPIA NO CONTROLADA: la versión vigente es el manual en línea, y la copia
 * dice de qué edición y de qué versión del sistema salió.
 *
 * Una fila nueva en `MANUAL_REVISIONS` cuando cambia la edición del documento
 * (estructura, alcance o presentación). Los textos de cada pantalla siguen al
 * sistema y los identifica la versión del sistema impresa en la portada.
 */

export const MANUAL_DOCUMENT_CODE = 'MA-AET-001';

export interface ManualRevision {
  version: string;
  /** dd-mm-aaaa */
  date: string;
  description: string;
  author: string;
}

/** De la más antigua a la más reciente. */
export const MANUAL_REVISIONS: readonly ManualRevision[] = [
  {
    version: '1.0',
    date: '15-12-2026',
    description:
      'Primera edición con control documental: identificación del documento, títulos numerados, figuras numeradas y control de cambios.',
    author: 'Aether ERP',
  },
];

export function currentManualRevision(): ManualRevision {
  return MANUAL_REVISIONS[MANUAL_REVISIONS.length - 1]!;
}

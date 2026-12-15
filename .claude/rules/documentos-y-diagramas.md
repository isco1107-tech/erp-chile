---
paths:
  - "docs/**"
  - "**/*.bpmn"
---

# Documentos y diagramas: estándar de calidad

Regla del dueño del proyecto: **todo diagrama y todo documento que se entregue sigue un estándar reconocido**, no un formato improvisado. Vale para lo que se guarda en `docs/`, para los archivos que se entregan al dueño o a un cliente (Word, PDF, imágenes) y para los documentos nuevos que genere Aether. Las reglas generales de `CLAUDE.md` siguen mandando (nunca un dato inventado; montos, RUT y fechas en formato chileno).

## 1. Diagramas de flujo y de procesos: BPMN 2.0 al estilo Bizagi Modeler

Norma: **BPMN 2.0 (OMG; norma ISO/IEC 19510:2013)**, dibujado como lo deja Bizagi Modeler. Un proceso **nunca** se entrega como `flowchart` de Mermaid, arte ASCII, cajas y flechas a mano ni diagrama de flujo ANSI: esos formatos no tienen carriles, tipos de evento ni compuertas con semántica.

**Entregables (siempre los dos, del mismo origen):**
- El modelo en **BPMN 2.0 XML** (`.bpmn`) **con BPMNDI** (posición de cada figura y conector), para que se abra editable y con su diseño en Bizagi Modeler, Camunda Modeler o bpmn.io. Punto de partida: `docs/plantillas/proceso-bpmn.bpmn`.
- La imagen **renderizada desde ese mismo `.bpmn`** (`.svg`; `.png` a 2x para Word/PDF), nunca redibujada aparte. Receta probada: `bpmn-js` (`bpmn-viewer.production.min.js`) cargado en el Chromium de Playwright que ya está instalado → `importXML` → `saveSVG`; sin advertencias de importación. Ejemplo: `docs/plantillas/proceso-bpmn.svg`.
- **Dentro de Aether** (pantallas que muestran un proceso): el modelo con coordenadas sale de UNA función pura y de él salen el dibujo SVG y el `.bpmn` que se descarga, sin dependencias nuevas. Referencia: «Flujos del negocio» (`src/lib/intelligence/flow-bpmn.ts` → `BpmnFlowCanvas` + «Descargar BPMN»; pruebas en `tests/intelligence-flow-bpmn.test.ts`, que validan la notación y el XML). Los colores en pantalla son los tokens `--bpmn-*` de `globals.css`, iguales a `BPMN_PALETTE`.

**Reglas de modelado** (estilo de Bizagi y de *BPMN Method and Style*):
1. **Un pool por proceso**, con el nombre del proceso. **Carriles = roles o áreas** («Cajero», «Supervisor», «Bodega», «Sistema Aether»), nunca nombres de personas. Cada participante externo (Cliente, Proveedor, SII, Khipu, banco) va en su propio pool **colapsado** (caja negra).
2. **Horizontal, de izquierda a derecha**; cabecera del pool y de los carriles a la izquierda, como en Bizagi. Conectores **ortogonales** (en ángulo recto) y sin cruces cuando se puedan evitar.
3. **Eventos**: un inicio por pool (salvo disparadores distintos), nombrado con lo que lo dispara («Llega una solicitud», «Cliente llega a la caja»), y tipado si corresponde (mensaje, temporizador). **Todo camino termina en un evento de fin**, uno por resultado distinto, nombrado como estado final («Venta registrada», «Venta anulada»).
4. **Actividades**: **verbo en infinitivo + objeto** («Registrar venta», «Emitir boleta»), máximo ~5 palabras, y con su **tipo**: de usuario (persona en una pantalla de Aether), de servicio (lo hace Aether solo), manual (fuera del sistema), de envío/recepción (correo, webhook, mensaje).
5. **Compuertas**: la exclusiva (X) se nombra con una **pregunta** («¿Hay stock suficiente?») y **cada salida con su respuesta** («Sí» / «No»). La paralela (+) siempre cierra con su par. Ninguna compuerta divide y une a la vez.
6. **Flujo de secuencia** (línea continua) solo dentro de un pool; **flujo de mensaje** (punteado) solo entre pools.
7. Más de ~15–20 actividades → **subprocesos** colapsados (+), cada uno en su propio diagrama.
8. Documentos y datos (Boleta, Orden de compra, base de Aether) como **objetos de datos**; reglas de negocio, permisos y normas como **anotaciones de texto** asociadas a la actividad.
9. **Fiel al sistema real**: cada actividad y compuerta corresponde a lo que el código hace hoy (verificado contra la pantalla, la acción o el servicio, como en el manual) o a un paso manual declarado como tal. Nunca un paso, botón o validación que no exista; lo que es propuesta se rotula «(propuesto)».

**Paleta de la casa, al estilo Bizagi** (atributos `bioc:` y `color:` de BPMNDI; copiarlos de la plantilla):

| Elemento | Relleno | Borde |
|---|---|---|
| Evento de inicio | `#E6FF97` | `#62A716` |
| Evento intermedio | `#FFF7C2` | `#B38F00` |
| Evento de fin (borde grueso) | `#EEAAAA` | `#A50000` |
| Actividad / subproceso | `#ECEFFF` | `#03689A` |
| Compuerta | `#FFF7C2` | `#B38F00` |
| Pool, carril, anotación | `#FFFFFF` | `#4A4A4A` |

**Documentación del proceso** (como la exportación de Bizagi a Word): junto al diagrama va (a) la **ficha del proceso** —objetivo, dueño del proceso, alcance (desde qué evento hasta cuál), entradas, salidas, roles, indicadores, riesgos y controles, documentos relacionados— y (b) la **tabla de elementos**: una fila por actividad, compuerta y evento con *Elemento · Tipo · Responsable (carril) · Descripción · Reglas o condiciones · Pantalla o acción de Aether*. En las compuertas, la condición de cada salida.

**Otros diagramas, cada uno en su notación estándar**: arquitectura de software en **C4** (contexto, contenedores, componentes); secuencia, estados y clases en **UML 2.5**; modelo de datos en **entidad-relación (pata de gallo)**; organigramas como organigrama jerárquico. Mermaid sirve solo como dibujante de esas notaciones (`sequenceDiagram`, `stateDiagram`, `classDiagram`, `erDiagram`), nunca para un proceso.

## 2. Documentos: control documental (ISO 9001:2015, §7.5 «información documentada»)

Todo documento formal —procedimiento, instructivo, manual, informe, auditoría, propuesta— lleva:
- **Identificación**: título, código, versión, fecha (`dd-mm-aaaa`), estado (Borrador · En revisión · Aprobado; «Copia no controlada» en un documento que Aether genera) y **Elaboró / Revisó / Aprobó**. Si no se sabe quién revisa o aprueba, «Por definir»: nunca un nombre inventado. Código `<TIPO>-<ÁREA>-<NNN>` (PR procedimiento, IT instructivo, MA manual, IN informe, DP diagrama de proceso; área en tres letras, p. ej. `PR-VEN-001`); un documento que ya tiene código lo conserva.
- **Control de cambios** al final: *Versión · Fecha · Descripción del cambio · Autor*. Cada cambio sube la versión (1.0 primera aprobada; 0.x borradores).
- **Estructura de un procedimiento**: 1. Objetivo · 2. Alcance · 3. Referencias (normas y documentos relacionados) · 4. Definiciones · 5. Responsabilidades (matriz RACI) · 6. Desarrollo (diagrama BPMN + tabla de elementos) · 7. Registros · 8. Indicadores · 9. Anexos. Un informe: resumen ejecutivo, alcance y método, hallazgos, conclusiones y recomendaciones, anexos. Plantilla: `docs/plantillas/procedimiento.md`.
- **Forma**: títulos numerados (1, 1.1, 1.1.1); índice si pasa de ~5 páginas; figuras y tablas **numeradas y con título** («Figura 1. Proceso de venta en caja»); en Word/PDF, encabezado con título y código y pie «Página X de Y»; una sola familia tipográfica; español de Chile; montos `$1.250.000`, RUT `12.345.678-K`, fechas `dd-mm-aaaa`.
- **Citas verificables**: una ley, resolución del SII o norma se cita con su número exacto solo si se verificó; si no, se dice que falta confirmarla.
- **Formato de entrega**: para personas fuera del desarrollo, Word (`.docx`) o PDF con los diagramas incrustados como imagen y el `.bpmn` adjunto; dentro del repo, Markdown en `docs/` con el bloque de identificación arriba.

**Excepción — ADR** (`docs/adr/`): siguen su formato propio ya establecido (número · título, «Fecha … Estado …», Contexto, Decisiones, lo que NO resuelve, Alternativas descartadas). Un ADR no se versiona: se reemplaza con otro ADR que lo diga.

**Archivos que genera Aether para el cliente** (manual en Word, PDF, exportaciones): un generador nuevo o un rediseño de uno existente aplica esta presentación (portada con identificación, índice, encabezado y pie con página X de Y, figuras y tablas numeradas). Lo que Aether genera es una **copia no controlada** de su versión en línea: lo dice en la portada y en el pie, con la fecha de emisión y la versión del sistema (`VERCEL_GIT_COMMIT_SHA`). Referencia: el Manual de Usuario en Word (`src/modules/manual/docx.ts` + `document-control.ts`, código `MA-AET-001`): un cambio de edición del manual (estructura, alcance o presentación) suma una fila a `MANUAL_REVISIONS`. No se reescriben los demás generadores sin que se pida.

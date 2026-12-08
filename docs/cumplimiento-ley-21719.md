# Cumplimiento de la Ley 21.719 — análisis del sistema y plan de implementación

Análisis del 8 de diciembre de 2026. Complementa (y en tres puntos corrige) `docs/proteccion-datos.md`.

**Cómo se hizo:** se leyó el texto oficial de la ley (Diario Oficial del 13-dic-2024, nueva Ley 19.628) y de la Ley 21.855 (Diario Oficial del 23-nov-2026), y se contrastó con el código: esquema Prisma (199 modelos), módulo `data-protection`, `src/lib/privacy/`, formularios públicos, IA, retención, cifrado, subencargados y documentos de `docs/legal/`. **No** se revisó línea a línea cada uno de los 59 módulos: donde se dice «verificar», es porque solo se muestreó. No se ejecutó la suite de pruebas. Esto no es asesoría legal: los puntos marcados **[Abogado]** requieren revisión profesional.

---

## 0. Estado de implementación (actualizado 8-dic-2026)

Lo que ya está en el código, con su prueba:

| Fase | Qué quedó hecho | Dónde |
|---|---|---|
| 0 | Fecha de vigencia corregida (15-oct-2027, Ley 21.855) en política pública y docs legales; `PRIVACY_POLICY_VERSION` subida; EIPD ya no figura como voluntaria. | `src/app/politica-privacidad`, `src/app/aether/privacidad`, `docs/legal/*` |
| 1 | **Mapa de datos personales** (~28 fuentes) y búsqueda/acceso derivados de él, con permisos por módulo. Una prueba recorre el DMMF de Prisma y **falla** si se agrega un modelo con campos personales sin declararlo. | `src/lib/privacy/data-map.ts`, `tests/privacy-data-map.test.ts` |
| 2 | **Responder al titular** por correo (solo al correo de la solicitud) guardando fecha, destino y texto íntegro; **denegación fundada** con causal obligatoria y aviso de 30 días hábiles para reclamar ante la Agencia; **bloqueo temporal** (rige desde que se pide, respuesta en 2 días hábiles, sin prórroga; las automatizaciones no envían correo a bloqueados); calendario de **días hábiles**; representante/heredero en el formulario público; aviso de acceso gratuito trimestral. | `src/lib/privacy/response.ts`, `src/lib/chile/business-days.ts`, `blocks.service.ts`, `response.service.ts` |
| 3 | **Constancia de consentimiento** (`ConsentRecord`) escrita en la misma transacción de la postulación (titular o apoderado, finalidad, versión de la política) y regla de edad `consentRequirement` (<14 apoderado; 14–15 apoderado si hay datos sensibles; ≥16 el titular). | `consent.service.ts`, `src/lib/privacy/consent.ts` |
| 7 | **Incidentes**: contenido del aviso (categorías, consecuencias, medidas), y un incidente **no se cierra en silencio**: exige el aviso a la Agencia (y a los afectados si hay datos sensibles, de menores o económicos) o una explicación escrita. | `src/lib/privacy/incidents.ts` |
| 8 | Cada subencargado declara cómo se cubre su transferencia internacional (`transferSafeguard`) y, si es IA, si entrena con los datos. **Todas figuran «por confirmar»**: no se afirma nada que no esté verificado. | `src/lib/privacy/subprocessors.ts` |
| 4 | **Política de privacidad por empresa** (art. 14 ter), generada con datos reales del sistema (lo que no hay figura «No definido») y publicada en `/privacidad/<token>`; **aceptación del contrato de encargo** con constancia (versión, quién, cuándo). Los textos son **borradores** a revisar por un abogado. | `src/lib/privacy/company-policy.ts`, `PolicyPanel.tsx`, `CompanyProcessingAgreement` |
| 5 | **Motor de retención** (`/api/privacy/retention/cron`, mensual): simula por defecto y solo borra lo que la empresa definió; sin plazos supuestos. | `src/lib/privacy/retention.ts`, `tests/privacy-retention.test.ts` |
| 7b | **Plantilla de aviso de brecha** a los afectados generada desde el incidente. | `IncidentsPanel.tsx`, `incidents.ts` |
| 3b | Regla de edad conectada a la postulación y a la academia (constancia de consentimiento en la misma transacción). | `candidates.service.ts`, `academy-enrollment.service.ts` |
| 8 bis | **Perfilamiento:** las personas con bloqueo vigente quedan fuera del RFM/ABC de clientes de la Radiografía 360 y se informa cuántas. | `activeBlockIdentifiers`, `radiography.service.ts` |
| 6 | **Cifrado por campo** (AES-256-GCM, llave propia o de respaldo) de `Candidate.condicionesMedicas`: se cifra al escribir y se descifra al leer (ficha, lista, acceso del titular, respaldo). Lectura tolerante de lo antiguo en claro; script de relleno en simulación por defecto. | `src/lib/security/field-crypto.ts`, `scripts/encrypt-personal-fields.ts`, `tests/field-crypto.test.ts` |

Migración (aditiva e idempotente, **sin aplicar a ninguna base**): `prisma/migrations/20261208120000_data_subject_response_and_block`. El build de producción la aplica; revisarla antes con `prisma migrate diff`.

**Pendiente — no depende del código:**

- **Revisión de un abogado** de la política por empresa, el contrato de encargo, el texto de denegación y el aviso de brecha (todos son borradores).
- **Confirmar la salvaguarda de transferencia internacional de cada subencargado** (todas figuran «por confirmar») y que la IA gratuita no entrene con datos de clientes.
- **Plazos de retención** y qué es «obligación prescrita» (art. 17): los define cada empresa con su abogado; el motor no asume ninguno.
- **Correr `scripts/encrypt-personal-fields.ts --commit`** contra producción solo con la llave configurada, un respaldo y la confirmación del dueño del proyecto (la base local es la de producción). Hasta entonces lo antiguo sigue en claro. Otros campos sensibles (bancarios, de salud de RR. HH.) siguen sin cifrado por campo: se agregan a `PROTECTED_FIELDS` uno a uno.
- **Fase 9 (EIPD, delegado, modelo de prevención):** gobierno de la empresa, no de código.
- **Feriados móviles**: el calendario solo conoce los fijos y Semana Santa (criterio conservador: plazo más corto); los feriados móviles se pasan como parámetro.
- Baja de marketing (`List-Unsubscribe`): hoy no se envían campañas; si se agregan, debe sumarse.
- Lo que depende de la Agencia (autenticación del titular, costos, estándares para pymes, países adecuados): sin publicar; los parámetros quedan configurables.
- Bucket privado para certificados médicos (R2) y revisión del agente guardián.

---

## 1. Lo primero: la fecha cambió

| Dato | Antes (repo) | Ahora (fuente oficial) |
|---|---|---|
| Vigencia de la Ley 21.719 | 1 de diciembre de 2026 | **15 de octubre de 2027** (Ley 21.855, art. único n.º 2, publicada el 23-nov-2026) |
| Consejo de la Agencia | 3 consejeros | 5 consejeros (misma ley) |
| Período de gracia para pymes | — | Las empresas de menor tamaño (Ley 20.416) pueden recibir solo **amonestación escrita** durante los **12 primeros meses** de vigencia (art. 6 transitorio) |

Consecuencias:

- Hay unos **10 meses** para preparar el sistema. La ley todavía no rige: no hay multa posible hoy.
- **Hay texto público incorrecto en producción.** `/aether/privacidad` (línea 32) y `/politica-privacidad` (línea 66) dicen «entren en vigencia (1 de diciembre de 2026)». También `docs/proteccion-datos.md`, `docs/legal/respuesta-incidentes.md` (paso 5) y `docs/legal/lista-lanzamiento.md`. Corregir y subir `PRIVACY_POLICY_VERSION`.
- La Agencia **aún no existe operativamente**: faltan sus instrucciones generales (autenticación de identidad, costos de acceso/portabilidad, estándares diferenciados por tamaño, lista de EIPD, países adecuados, cláusulas modelo). Varios plazos y formatos del sistema deben quedar **configurables** y no escritos en código.

Qué NO cambió (confirmado en el texto): plazo de respuesta **30 días corridos**, prorrogable **una sola vez por hasta 30 más** (art. 11); el repo ya lo tiene bien.

---

## 2. Roles: quién debe cumplir qué

- **Cada empresa cliente = responsable** (decide fines y medios). Las obligaciones de los arts. 12–16 recaen en ella. El sistema debe darle las herramientas y la evidencia.
- **Aether = encargado** de los datos de las empresas (art. 15 bis) **y además responsable de lo suyo**: cuentas de usuarios, sesiones, IP, visitantes del landing, prospectos del cotizador, correos de soporte. Aether debe cumplir también como responsable.
- Si Aether usa los datos para algo distinto del encargo (p. ej. IA que entrena con ellos), **pasa a ser responsable por ley** y responde solidariamente por los daños (art. 15 bis inc. 2). Esto pesa en la sección 5 (Gemini gratuito).

Sanciones (arts. 34–37): leves hasta 5.000 UTM, graves hasta 10.000, gravísimas hasta 20.000; reincidencia hasta 3×; en empresas que no son de menor tamaño, reincidencia grave/gravísima hasta **2 % / 4 % de los ingresos anuales**. Atenuante: modelo de prevención certificado (art. 36 n.º 5). La suspensión de tratamiento (art. 38) existe para gravísimas reiteradas.

---

## 3. Correcciones a lo que dice hoy el repo

1. **«Evaluación de impacto: voluntaria»** (`docs/proteccion-datos.md` punto 6 y `lista-lanzamiento.md`) es **incorrecto**. El art. 15 ter la hace **obligatoria** en: (a) perfilamiento/decisiones automatizadas con efectos jurídicos significativos, (b) tratamiento masivo o a gran escala, (c) monitoreo sistemático de zona pública, (d) datos sensibles bajo las excepciones al consentimiento. Omitirla donde corresponde es infracción **gravísima** (art. 34 quáter k). Solo el delegado de protección de datos y el modelo de prevención son voluntarios (arts. 49–50).
2. **Aviso de brechas.** La ley no fija 72 horas: dice «por los medios más expeditos posibles y sin dilaciones indebidas» a la Agencia, y **también a los titulares** si la brecha toca datos sensibles, datos de **menores de 14 años** o datos de obligaciones económicas/financieras/bancarias/comerciales (art. 14 sexies). El modelo `PrivacyIncident` usa `affectsMinors` sin distinguir los 14 años.
3. **Bloqueo.** El repo lo trata como «medida manual». El art. 11 lo vuelve un deber con plazo: si el titular pide rectificar, suprimir u oponerse, puede pedir bloqueo temporal; hay que **responder en 2 días hábiles** y, mientras no se resuelva, **no se pueden tratar** esos datos (solo almacenarlos). No responder o rechazar sin causa es infracción **grave** (art. 34 ter f).
4. **«Situación socioeconómica» es dato sensible** (art. 2 g), junto con salud, biométricos, origen étnico, afiliación sindical, etc. Afecta cobranza, morosidad, ficha de clientes, Radiografía 360 y puntajes de cliente.

---

## 4. Estado por obligación (matriz)

Leyenda: ✅ cumple · 🟡 parcial · ❌ falta. «Art.» = artículo de la nueva Ley 19.628.

| # | Obligación | Art. | Estado | Evidencia / brecha |
|---|---|---|---|---|
| 1 | Plazo 30 + 30 días corridos | 11 | ✅ | `constants.ts`, `deadlines.ts` |
| 2 | Acuse de recibo | 11 | ✅ | `buildDataSubjectRequestAckEmail` |
| 3 | Medios simples y ágiles para ejercer derechos | 10 | 🟡 | Formulario `/derechos/[token]` ✅; **no** pide representante/mandatario, ni causal de supresión/oposición, ni modela herederos (art. 4) |
| 4 | Autenticar identidad «según la Agencia» | 11 a | 🟡 | Verificación manual; estándar de la Agencia pendiente → dejar configurable |
| 5 | Responder por escrito y **guardar prueba** (fecha, destino, contenido íntegro) | 11 | ❌ | Solo `resolutionNote`. No hay envío de la respuesta desde el sistema ni copia inmutable |
| 6 | Denegación fundada + informar **30 días hábiles** para reclamar ante la Agencia | 11, 41 | ❌ | Sin plantilla ni campo de causal; el cierre «Rechazada» solo exige nota |
| 7 | Bloqueo temporal (2 días hábiles; frena el tratamiento) | 8 ter, 11 | ❌ | No hay estado de bloqueo ni calendario de días hábiles de la solicitud |
| 8 | Acceso: datos, origen, finalidad, destinatarios, plazo, lógica de perfilamiento | 5 | 🟡 | `findPersonalData` cubre **7 de ~25** fuentes (ver 4.1); no entrega origen/finalidad/destinatarios/plazo/lógica |
| 9 | Acceso gratis al menos trimestral; cobro solo de costos directos desde la 2.ª vez | 10 | ❌ | No se cuenta cuántas veces pidió el titular por trimestre |
| 10 | Rectificación y aviso a quienes se cedieron los datos | 6, 11 | 🟡 | Se corrige a mano en cada módulo; no hay registro de destinatarios a avisar |
| 11 | Supresión (y excepciones: obligación legal, contrato) | 7 | 🟡 | Solo candidatas (`deleteCandidate`, `purgeRejectedCandidates`). Resto sin ejecutor ni constancia de lo conservado y por qué |
| 12 | Oposición, incl. **marketing directo** | 8 | ❌ | Sin lista de exclusión ni enlace de baja en correos |
| 13 | Decisiones automatizadas / perfiles: oponerse, explicación, intervención humana | 8 bis, 5 f, 14 ter l | ❌ | `intelligence/rfm.ts`, `health-score.ts`, Radiografía 360 son perfilamiento (art. 2 w); no se informa ni hay canal de revisión. **Verificar** que ninguna decisión con efecto jurídico sea 100 % automática |
| 14 | Portabilidad (automatizado + consentimiento; formato estructurado) | 9 | 🟡 | JSON existe (`buildPersonalDataExport`); sin CSV, sin transmisión directa responsable→responsable |
| 15 | Consentimiento libre, informado, específico, previo, inequívoco; **probar** que se tiene; revocar tan fácil como dar | 12 | 🟡 | Constancia solo en `Candidate` (`privacyConsentAt`) y `AcademyApplication.consentAt`. Entradas, votos, tienda, sitios web, encuesta, socios: **solo aviso**, sin registro. No hay revocación |
| 16 | No agrupar consentimiento innecesario (presunción de no libre) | 12 inc. 5 | 🟡 | `aceptaMarketing` separado en candidatas ✅; revisar cada formulario |
| 17 | Principio de proporcionalidad y **conservación acotada** | 3 c | ❌ | Única purga automática: candidatas descartadas. `vercel.json` no tiene otra tarea de retención. Los plazos del registro son texto, no reglas ejecutadas |
| 18 | Información y transparencia permanente (12 ítems) | 14 ter | 🟡 | Política de postulación ✅. Faltan, por empresa: sitio web, tienda, socios, portales; fuente de los datos; decisiones automatizadas; plazos propios; política de seguridad pública; representante legal |
| 19 | Protección desde el diseño y por defecto (solo datos estrictamente necesarios) | 14 quáter | 🟡 | Ver 4.3 (minimización de la ficha de candidatas, IP/navegador indefinidos) |
| 20 | Medidas de seguridad; cifrado/seudonimización; **acreditarlas** | 14 quinquies | 🟡 | Cifrado de credenciales y mensajes ✅; datos personales y sensibles en claro a nivel de aplicación; **base de producción compartida con desarrollo** (CLAUDE.md §5) |
| 21 | Reportar brechas a la Agencia y a titulares; registro con 5 campos | 14 sexies | 🟡 | `PrivacyIncident` existe; faltan efectos, categorías de datos, medidas preventivas, lista de titulares afectados, plantilla de aviso, reloj de «sin dilación» |
| 22 | Contrato de encargo con contenido mínimo; subencargado solo con **autorización específica y escrita** | 15 bis | 🟡 | `/aether/encargado`: autoriza «de forma general» (la ley pide específica); falta duración, finalidad, aceptación registrada **por empresa** |
| 23 | Evaluación de impacto cuando corresponde | 15 ter | ❌ | No existe |
| 24 | Datos sensibles: consentimiento **expreso** o excepción | 16 | 🟡 | Ver 4.2 |
| 25 | Salud: solo fines sanitarios; **prohibido** tratar/ceder salud recolectada en ámbito laboral, educativo, deportivo o social salvo ley | 16 bis | ❌ | **Riesgo alto**: `Candidate.condicionesMedicas` y certificado médico (certamen = ámbito social/deportivo); academia (educativo). **[Abogado]** |
| 26 | Biométricos: informar sistema, finalidad, período, derechos | 16 ter | ✅ | No se detectó tratamiento biométrico. Mantener fuera (fotos de rostro con IA incluidas) |
| 27 | Niños (<14): consentimiento de padres. Adolescentes: reglas de adultos, **pero sensibles <16 con padres** | 16 quáter | 🟡 | Hay apoderado y bandera `privacyGuardianProvided`; no hay lógica por tramo de edad ni prueba de quién consintió |
| 28 | Geolocalización: informar tipo, finalidad, duración | 16 sexies | ✅ | Solo dirección de empresas; no se capta ubicación de personas. Verificar `quality` y `bodega` |
| 29 | Transferencia internacional con país adecuado o garantías | 27–28 | 🟡 | `subprocessors.ts` lista países, **no el mecanismo** (cláusulas, DPA firmado). Neon (EE. UU.), Vercel, Gemini, NVIDIA, Sentry |
| 30 | Registro de actividades | (buena práctica; sustenta arts. 13 y 14 ter) | 🟡 | Estático en código; no cubre CRM, socios, tienda, proveedores, bodega, honorarios, Hermes, IA; sin edición por empresa |
| 31 | Prevención de infracciones; delegado; modelo certificable | 48–51 | ❌ | Voluntario, pero atenúa multas y es obligatorio **prevenir** (art. 48) |
| 32 | Datos de obligaciones económicas: Título III (borrar prescritas sin solicitud) | 13 a, 17–19 | ❌ | Leí solo la parte modificatoria; **verificar texto consolidado** (plazos y condiciones) antes de construir. Hoy nada borra deudas prescritas |
| 33 | Deber de secreto | 14 bis | ✅ | RBAC, aislamiento por empresa, permisos sensibles |

### 4.1 Derecho de acceso: la cobertura real

`personal-data.service.ts` busca en: candidatas, contactos, trabajadores, entradas, votos, pagos de cuotas y usuarios.

**No busca** (todos guardan correo, teléfono o RUT de personas): `AcademyStudent`, `AcademyApplication`, `AcademyMonthlyPayment`, `BillingPerson` (socios), `StoreOrder` (tienda), `WebSiteMessage`, `CrmPerson`, `Opportunity` (prospectos), `SupplierPortalPerson`, `StaffAccreditation`, `JudgeAssignment`, `FeeDocument`, `ExpenseItem`, `Cheque` (RUT del girador), `Invitation`, respuestas de encuesta, `Payslip`, y las trazas con IP/correo (`AuditLog`, `SecurityEvent`, `UserSession`, `ScoreSheet`, `PushSubscription`, `Candidate.ipOrigen`).

Responder un acceso sin cubrir estas fuentes es **entregar una respuesta incompleta** (infracción leve, art. 34 bis c) o **obstaculizar** el derecho (grave, art. 34 ter e). Y la supresión o el bloqueo que no encuentre un dato no lo borra ni lo frena.

### 4.2 Sensibles y de menores: dónde están

| Dato | Dónde | Categoría legal |
|---|---|---|
| Condiciones médicas, certificado médico | `Candidate.condicionesMedicas`, documentos | Salud (art. 16 bis) |
| Estatura, cintura, caderas, calzado | `Candidate` | Características físicas; no figura en la lista del art. 2 g, pero es **minimizable** (art. 3 c, 14 quáter) |
| Fecha de nacimiento, RUT y nombre del apoderado | `Candidate`, `AcademyStudent/Application` | Menores (art. 16 quáter) |
| Sistema de salud (Fonasa/Isapre), plan en UF | `Employee` | Plausible salud: tratar como sensible; base: obligación laboral/previsional (art. 16 e) |
| Mora, saldo adeudado, puntajes de cliente | tesorería, `intelligence/` | **Situación socioeconómica** (art. 2 g) |
| IP + navegador | `Candidate`, `ScoreSheet`, `AuditLog`, `SecurityEvent`, `UserSession` | Personal; sin plazo de retención |

### 4.3 Minimización y diseño por defecto

- `Candidate.ipOrigen` y `userAgent`: ¿para qué se guardan? Si es antifraude, **vencerlos** (p. ej. 90 días).
- Medidas corporales y `condicionesMedicas`: hacerlas opcionales, por certamen, con propósito explícito; el campo médico, **desactivado por defecto** hasta que el abogado confirme la base (ver fila 25).
- Datos recolectados en la etapa precontractual (postulaciones): deben **suprimirse o anonimizarse** si no se concreta el contrato (art. 14 d). La purga a 12 meses aplica solo a «descartadas».

---

## 5. Riesgos que no son de funcionalidad

1. **Desarrollo contra la base de producción.** CLAUDE.md §5: el `.env` local apunta a la misma Neon que producción, con datos reales de personas. Incumple el principio de seguridad (art. 3 f) y el diseño por defecto (art. 14 quáter), y el responsable debe poder **acreditar** sus medidas (art. 14 quinquies inc. final). Crear rama `desarrollo` en Neon con datos sintéticos es el cambio de mayor retorno de todo este documento. Ya está en `lista-lanzamiento.md` como pendiente.
2. **Gemini en plan gratuito.** El propio código lo reconoce (`gemini-agent.ts`: «el contenido enviado puede usarse para mejorar sus productos»). Con datos personales de clientes eso es usar el encargo para un fin ajeno (art. 15 bis). Antes de la vigencia: plan de pago sin entrenamiento, o **no enviar** datos personales (seudonimizar antes de llamar) y apagar por defecto por empresa. Aplica igual a NVIDIA y a los proveedores de `personal-ai` y MCP.
3. **Autorización de subencargados «general»** (`/aether/encargado` §5) frente a «específica y por escrito» (art. 15 bis). Solución: cada empresa acepta la lista versionada; un cambio de lista pide nueva aceptación.
4. **Respaldos y borrado.** `platform-backups/<companyId>/` no expira solo (`conservacion-y-respaldos.md`). Un titular borrado seguiría ahí indefinidamente. Hace falta vencimiento automático y política escrita de cómo la supresión alcanza a los respaldos.
5. **Ramas `preview/*` de Neon** recrean copias de producción cada vez (`proteccion-datos.md`).
6. **Bucket privado R2 no configurado en producción**; los certificados médicos ya subidos siguen en Blob público. Es el hallazgo más urgente de seguridad sobre datos de salud y de menores.

---

## 6. Plan de implementación

Orden por riesgo y dependencias. Toda migración **aditiva e idempotente** (CLAUDE.md §5). Todo módulo nuevo sigue el checklist de CLAUDE.md (flag, `FLAG_A_MODULO`, manual, `SCREEN_PURPOSES`, respaldo). Cada fase termina con `npm run ci` en verde.

### Fase 0 — Inmediato (días; sin esquema)
- Corregir la fecha a **15 de octubre de 2027** en `/aether/privacidad`, `/politica-privacidad`, `docs/proteccion-datos.md`, `docs/legal/*`; subir `PRIVACY_POLICY_VERSION`.
- Corregir en docs que la EIPD **no** es voluntaria.
- [Tú] Crear bucket R2 privado y migrar certificados médicos. [Tú] Rama Neon `desarrollo` y dejar de usar producción desde `.env`. [Tú] Gemini de pago o apagar IA con datos personales. **[Abogado]** fila 25 (salud en ámbito social/educativo).

### Fase 1 — Motor de datos personales dirigido por registro (la base de todo)
Hoy cada función (acceso, supresión, retención, registro de actividades) conoce a mano sus modelos. Se reemplaza por **un registro único** `src/lib/privacy/data-map.ts`: por modelo, qué campos son personales, qué identifica a la persona (correo/RUT), su categoría (común/sensible/menor/socioeconómico), base de licitud, retención, y qué se hace ante supresión (`ERASE` | `ANONYMIZE` | `RETAIN_LEGAL(motivo, plazo)`).
- Una **prueba** recorre el DMMF de Prisma (igual que `src/modules/backup/`) y **falla** si un modelo con campos tipo `email|phone|rut|address|birthDate|ip|userAgent|guardian…` no está en el registro. Así «100 %» se sostiene solo cuando se agregue un módulo.
- `findPersonalData` pasa a derivarse del registro (cubre las ~25 fuentes) y devuelve por registro: origen, finalidad, destinatarios, plazo (art. 5), con los mismos filtros de permisos sensibles de hoy.
- El registro de actividades (`processing-activities.ts`) se genera desde el mismo mapa; se completan CRM, socios, tienda, proveedores, bodega, honorarios, Hermes, IA.

### Fase 2 — Ciclo de vida de la solicitud (arts. 5–11)
Migración: ampliar `DataSubjectRequest` y agregar tablas.
- Campos: `representativeName/Rut`, `onBehalfOfDeceased`, `invokedGround`, `denialGround`, `extensionNotifiedAt`, `responseSentAt`, `responseBody` (inmutable), `responseMessageId`, `recipientsNotifiedAt`.
- Acción **«Responder al titular»**: envía el correo desde el sistema, guarda fecha, destino y contenido íntegro (art. 11). Si es rechazo total/parcial, la plantilla **incluye obligatoriamente** la causal y la frase de los 30 días hábiles para reclamar ante la Agencia.
- **Bloqueo temporal:** tabla `DataSubjectBlock` (persona por correo/RUT hash, solicitud, desde/hasta, alcance). Función `isBlocked(companyId, subject)` que consultan: envío de correos no transaccionales, IA, exportaciones, agentes, webhooks salientes. Plazo de 2 días **hábiles**: reutilizar/centralizar el calendario de feriados chileno (hoy hay lógica en `hr/leave.service.ts`; verificar y extraer a `src/lib/chile/business-days.ts`).
- Ejecutor de **supresión** que recorre el mapa: borra o anonimiza lo `ERASE/ANONYMIZE`, y para lo `RETAIN_LEGAL` deja **constancia con motivo y fecha de término** y lo **bloquea para otros usos**. Registra destinatarios a quienes avisar (art. 6, 11).
- Contador trimestral de accesos/portabilidades por titular (art. 10), solo informativo hasta que la Agencia fije costos.
- Portabilidad: además de JSON, CSV; limitada a datos «facilitados por el titular», base consentimiento y tratamiento automatizado (art. 9).
- Portal de derechos: campos de representante/heredero, causal, y aviso del derecho de reclamo ante la Agencia.

### Fase 3 — Consentimiento y oposición (arts. 8, 12, 16, 16 quáter)
- Tabla `ConsentRecord`: `companyId`, titular (hash correo/RUT + referencia), `purpose`, `textVersion`, `grantedAt`, `channel`, `grantedByGuardian`, `ageBracket`, `revokedAt`. Un servicio `recordConsent / revokeConsent / hasConsent`, usado por **todos** los formularios públicos (entradas, votos, tienda, sitios web, encuesta, academia, auspicio, socios).
- Formularios: casillas **nunca premarcadas**, una por finalidad; marketing separado; sin condicionar el servicio a consentimientos innecesarios (art. 12 inc. 5).
- **Revocación** pública: `/privacidad/preferencias/[token]` con enlace firmado; efecto inmediato y sin efecto retroactivo.
- **Baja de marketing:** `MarketingSuppression` + enlace y cabecera `List-Unsubscribe` en todo correo no transaccional (reactivación de clientes, avisos de academia, campañas). Los correos contractuales (cobranza, comprobantes) no llevan baja, pero sí el canal de oposición.
- **Menores:** función única `consentRequirement(birthDate, dataCategory)` → `{ owner: 'TITULAR' | 'GUARDIAN', needsGuardianProof }` con los umbrales del art. 16 quáter (<14 todo con padres; 14–15 sensibles con padres; ≥16 reglas de adulto). Se usa en candidatas y academia; el formulario exige que **quien acepta sea el apoderado** y lo registra.

### Fase 4 — Transparencia por empresa (art. 14 ter)
- Tabla `CompanyPrivacyProfile`: razón social/representante, domicilio y correo de derechos, **encargado de prevención/DPO**, plazos de retención por actividad (override del mapa), si usa IA y con qué proveedores, mecanismo de transferencia por proveedor.
- Generar y **versionar** `/privacidad/[empresa]`: los 12 ítems del art. 14 ter, armados desde el mapa + el perfil (nada inventado: sin dato, se muestra «no definido» y la empresa ve la alerta). Reutilizar `LegalDocumentLayout` y `assignDefaultDomain`.
- Enlazarla desde **todos** los sitios públicos que hoy no tienen aviso: tienda en línea (`CheckoutScreen`), socios, portal de proveedor, Seller Center, POS con ficha de cliente.
- Si Radiografía 360 / puntajes se mantienen: informar «existe perfilamiento, lógica y consecuencias» (14 ter l) y entregar la explicación en el acceso (5 f). Agregar a cada puntaje un texto de lógica y la opción «excluir a esta persona» (se apoya en `DataSubjectBlock`).

### Fase 5 — Retención y minimización (arts. 3 c, 14 d, 14 quáter, 17)
- Motor de retención: cron único `/api/privacy/retention/cron` que lee el mapa y aplica `ERASE/ANONYMIZE` por `createdAt/closedAt` según el plazo de la empresa (con tope por defecto). Dry-run por defecto y bitácora de lo purgado (conteos, nunca contenido).
- Cubrir: mensajes de sitios web, encuestas, prospectos CRM sin movimiento, compradores sin obligación contable (separando lo tributario, que se conserva), `Candidate.ipOrigen/userAgent`, `SecurityEvent`, `UserSession`, `AuditLog.ipAddress` (se **seudonimiza** la IP a los N días, conservando la traza), `AgentRun`, `Invitation`, suscripciones push, archivos huérfanos, `platform-backups` vencidos.
- Fichas de candidatas: campos opcionales por certamen; datos precontractuales de quien no se contrata → suprimir/anonimizar (art. 14 d).
- **Obligaciones prescritas (art. 17 inc. 8):** antes de construir, **leer el Título III consolidado** y definir con el abogado qué es «prescrita» en cobranza; luego un proceso que anonimice la deuda prescrita sin solicitud.

### Fase 6 — Seguridad demostrable (art. 14 quinquies)
- Cifrado a nivel de campo con el `keyring` existente para: `condicionesMedicas`, documentos médicos, cuentas bancarias de `Employee`/`Contact`, RUT del apoderado. Para búsqueda, **índice ciego** (HMAC del RUT/correo) y no el dato en claro. Migración con relleno gradual y lectura tolerante a ambos formatos.
- «Evidencia de seguridad» (`docs/legal/evidencia-seguridad.md` o pantalla): pruebas de restauración, pentest, revisión trimestral, 2FA — lo que el responsable debe poder **acreditar** ante la Agencia.
- Bitácora de acceso a archivos sensibles ya existe; extender a lecturas de campos sensibles descifrados.

### Fase 7 — Brechas (art. 14 sexies)
- Ampliar `PrivacyIncident`: `effects`, `dataCategories[]`, `affectedSubjectsCount`, `preventiveMeasures`, `affectsMinorsUnder14`, `agencyChannel/reference`, hitos con hora (`detectedAt`, `assessedAt`, `agencyNotifiedAt`, `subjectsNotifiedAt`) y alerta por incidente abierto sin aviso.
- **Lista de titulares afectados** (exportable) y plantilla de aviso en lenguaje claro: datos afectados, consecuencias, medidas (art. 14 sexies inc. 3); alternativa de aviso público si no se puede individualizar.
- Flujo **encargado → responsable**: cuando Aether detecte una brecha (`SecurityEvent` graves, orden de la Supersuite), crear el incidente en cada empresa afectada y notificar a sus Dueños. Es una capacidad de plataforma: **una orden de la Supersuite con su prueba** en `tests/supersuite-ordenes.test.ts`, no una pantalla (CLAUDE.md).

### Fase 8 — Contrato de encargo y transferencias (arts. 15 bis, 27–28)
- `CompanyProcessingAgreement`: versión, hash del texto, fecha, usuario que acepta (Dueño). Aceptación al primer ingreso y ante cada cambio de versión o de lista de subencargados.
- Completar `/aether/encargado`: **duración**, **finalidad**, tipo de datos, **categorías de titulares**, derechos y obligaciones; autorización **específica** por subencargado; reporte de brechas; devolución/supresión al término.
- `subprocessors.ts`: añadir `transferMechanism` (`ADEQUATE_COUNTRY | CONTRACTUAL_CLAUSES | CERTIFICATION | NONE`), `dpaSignedAt`, `usesDataForTraining`. La página pública y el registro muestran el mecanismo, y una prueba falla si un subencargado fuera de Chile no lo declara. Evaluar mover Neon a una región más cercana; **la lista de países adecuados la fija la Agencia**.

### Fase 9 — Gobierno: EIPD, delegado y modelo de prevención (arts. 15 ter, 48–51)
- **EIPD** por actividad: plantilla (descripción, finalidad, necesidad y proporcionalidad, riesgos, medidas), con versión y fecha, y bloqueo del encendido de un módulo marcado «alto riesgo» sin EIPD. Obligatoria como mínimo para candidatas/menores/salud y Radiografía 360 si perfila a gran escala. Entregar una EIPD base por módulo como encargado, que cada empresa completa.
- Pantalla «Programa de cumplimiento»: designación de delegado (PYME: el dueño puede asumirlo, art. 50), plan anual de trabajo, capacitaciones, reportes internos, canal de denuncia y las cláusulas para contratos de trabajo (art. 49).
- Esto prepara la **certificación** (art. 51) que además atenúa multas.

### Fase 10 — Verificación continua
- Pruebas: cada fase aporta las suyas (hay base en `tests/data-protection*.test.ts`, `public-privacy-notice.test.ts`). Prueba global del mapa vs DMMF (Fase 1) y prueba de que todo formulario público tiene aviso + `ConsentRecord`.
- `verify:responsive` en todas las páginas públicas nuevas o tocadas (CLAUDE.md).
- Revisión de `security-multitenant-guardian` en todo lo que toque guards, rutas públicas y consultas por `companyId`.

---

## 7. Lo que ninguna línea de código resuelve

- **[Abogado]** Revisar política, contrato de encargo, plantillas de respuesta/denegación y aviso de brecha; decidir base de licitud de salud (fila 25), postulaciones de menores, perfilamiento y cobranza.
- **[Tú]** Bucket R2 privado, rama Neon de desarrollo, Gemini de pago, 2FA y segunda persona administradora, completar `AETHER_LEGAL_*`, completar contactos de emergencia.
- **Cada cliente** debe designar a su responsable de datos, definir sus plazos de retención y su base de licitud (el sistema lo guía, no decide por ellos).
- **Seguimiento regulatorio:** instrucciones de la Agencia (autenticación, costos, estándares para pymes, lista de EIPD, países adecuados, cláusulas modelo). Revisar al menos mensualmente desde que se designe el Consejo; hasta entonces mantener esos parámetros configurables.

## 8. Alcance de «100 %»

El cumplimiento total no se alcanza solo con software: depende de decisiones del responsable, de la revisión legal y de normas que la Agencia aún no dicta. Lo que el sistema **sí** puede garantizar es que: (1) ningún dato personal queda fuera del mapa (la prueba contra el DMMF lo hace verificable), (2) cada derecho tiene un procedimiento con plazo, prueba y registro, (3) cada tratamiento tiene base, consentimiento o excepción documentados y (4) existe evidencia para acreditarlo (art. 13, 14 quinquies). Ese es el estándar realista a perseguir antes del **15 de octubre de 2027**.

---

**Fuentes primarias:** Ley 21.719, Diario Oficial 13-dic-2024 (núm. 44.023, CVE 2583630): arts. 2–11, 12–16 sexies, 27–29, 34–39, 48–50 y disposiciones transitorias. Ley 21.855, Diario Oficial 23-nov-2026 (núm. 44.606, CVE 2907953).

---
paths:
  - "src/modules/{customer-care,quality,tasks}/**"
  - "src/lib/{customer-care,quality,tasks}/**"
  - "src/components/{customer-care,quality,tasks}/**"
  - "src/app/encuesta/**"
  - "src/app/**/dashboard/{customer-care,quality,tasks}/**"
  - "tests/{customer,quality,tasks}*"
---

# Fidelización, calidad y equipo

Detalle del módulo, movido sin cambios desde `CLAUDE.md` §1. Claude Code carga este archivo solo al leer o editar un archivo de las rutas de arriba. Las reglas generales de `CLAUDE.md` (seguridad §2, tributario §3, base compartida con producción §5) siguen mandando.

- **Fidelización, calidad y equipo** (pensados a partir del diagnóstico de una elaboradora de alimentos; cada uno con su flag y permisos): `customer-care/` (`hasCustomerCare`, `customercare:read|write`): canal de origen del cliente (`Contact.acquisitionChannel`, lista cerrada en `src/lib/customer-care/channels.ts`), encuesta CSAT/NPS por enlace público `/encuesta/[token]` (una sola respuesta: el `UPDATE` lleva `respondedAt: null`; la empresa sale del token, nunca del cuerpo; una mala nota abre un `CustomerFollowUp` y avisa por campanita), y seguimiento de clientes inactivos (`findInactiveCustomers`, pura; el consumidor final 66.666.666-6 no cuenta; genera seguimientos sin duplicar). `quality/` (`hasQuality`, `quality:read|write|manage`): procedimientos con versión y acuse de lectura por persona y versión (editar uno vigente sube la versión y los acuses previos dejan de valer; los borradores solo los ve quien tiene `quality:manage`), plantillas e inspecciones (`evaluateInspection`, pura: el resultado SIEMPRE lo calcula el servidor; una no aprobada exige acción correctiva), ficha de productor/proveedor (`SupplierProfile`, solo contactos `isSupplier`) con % de lotes aprobados. Las plantillas iniciales (`src/lib/quality/starter.ts`) NO traen mínimos ni máximos: cada empresa los fija según su resolución sanitaria, no se inventan cifras. `tasks/` (`hasTeamTasks`, `tasks:read|write|manage`): tareas con responsable y recurrencia (`nextDueDate`, pura; completar una recurrente crea la siguiente en la misma transacción y el `UPDATE` condicionado al estado evita duplicarla con un doble clic) y reglas de delegación (`evaluateDelegation`, pura). **Las reglas de delegación orientan y se consultan; NO reemplazan al RBAC ni bloquean por sí solas ninguna acción** (hoy solo `purchaseApprovalThreshold` se hace cumplir en compras).

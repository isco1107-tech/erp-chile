# ADR 0021 — Claude y GPT dentro del panel del Asistente, con la clave de cada persona

Estado: aceptado (2026-12)

## Contexto

Se pidió que Claude o GPT trabajen dentro de Aether, eligiéndolos por su logo e iniciando sesión,
como en un editor de código. Anthropic no permite que un producto de terceros ofrezca el inicio de
sesión de claude.ai ni use los límites de la suscripción sin aprobación previa, y "Sign in with
ChatGPT" para sitios web está limitado a socios seleccionados. La vía disponible es la clave de API.

## Decisión

- Cada persona conecta **su** clave de API (`AiProviderKey`, una por empresa, persona y proveedor).
  Se comprueba contra el proveedor antes de guardarla, se cifra con la llave de credenciales de
  integración y nunca vuelve al navegador. Nunca se pide la contraseña de Claude ni de ChatGPT.
- La empresa lo habilita con el mismo interruptor del conector (`mcpConnectorEnabled`): en ambos
  casos los datos salen hacia la cuenta de IA de la persona. Apagarlo corta el uso de inmediato.
- Se reutiliza el Asistente: mismas instrucciones, consultas, permisos, y `proposeAction` con botón
  **Confirmar**. A diferencia del conector externo (ADR 0020), aquí nada se crea sin ese botón.
- Sin SDK nuevos: llamadas HTTP a destinos fijos (Messages de Anthropic; Responses de OpenAI con
  `store: false`).
- Los logos no vienen en el repositorio: se dejan los archivos oficiales en `public/brands/`.

## Consecuencias

- El uso se cobra en la cuenta de API de cada persona, aparte de cualquier suscripción.
- La clave no entra en respaldos ni se borra al reiniciar la operación de una empresa.
- Si un proveedor retira un modelo, la persona elige otro en el selector.
- Si Anthropic u OpenAI abren el inicio de sesión a terceros, se puede sumar como otra forma de
  conectar sin cambiar el resto.

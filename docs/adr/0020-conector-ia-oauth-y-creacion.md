# 0020 — Conector de IA: inicio de sesión OAuth y creación de registros

## Contexto

Cada persona quiere trabajar en Aether desde su propia suscripción de Claude o ChatGPT. El conector MCP solo leía y solo aceptaba tokens personales, que la mayoría de esas aplicaciones no puede enviar.

## Decisión

1. **OAuth 2.1 propio** (`src/modules/mcp/oauth/`): clientes públicos con registro dinámico, código de autorización con PKCE S256, acceso de 1 hora y renovación rotativa de 30 días (reusar una ya rotada revoca la conexión). En la base solo hay hashes.
2. **Retornos en lista cerrada** (claude.ai, claude.com, chatgpt.com y loopback): el registro es abierto, así que sin la lista cualquiera podría hacerse pasar por «Claude».
3. **La cookie sigue siendo `sameSite: strict`.** `/oauth/authorize` solo salta, ya en nuestro dominio, a `/oauth/consent`.
4. **Crear sin confirmación dentro de Aether** (decisión del dueño del producto), reusando únicamente las acciones de `agent-actions/`. Puertas: la empresa lo enciende (`mcpWriteEnabled`, apagado por defecto), la persona lo autoriza al conectar, permiso en cada llamada, tope por minuto, bloqueo de repeticiones idénticas durante 10 minutos y Auditoría. Los tokens personales nunca escriben.
5. En una empresa distinta de la propia, la sesión usa el rol de la membresía (antes usaba el de la empresa de origen).

## Consecuencias

- Una instrucción maliciosa dentro de datos que la IA lea podría hacerle crear registros; por eso el alcance excluye documentos tributarios, stock y pagos.
- La lista de IPs permitidas de la empresa no se aplica a las llamadas del conector: vienen de los servidores de Anthropic u OpenAI.
- Una aplicación nueva con otra dirección de retorno requiere agregarla a la lista.

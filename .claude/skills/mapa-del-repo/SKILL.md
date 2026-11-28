---
name: mapa-del-repo
description: >
  Escanear el repo con el grafo de código de graphify ANTES de cambiar algo: quién
  llama a una función, qué se rompe si cambia, cómo se conectan dos piezas y qué
  regla de `.claude/rules/` o ADR la cita. Usar al empezar cualquier tarea que toque
  código existente (corregir, refactorizar, agregar a un módulo), siempre antes de
  tocar funciones compartidas (`calc.ts`, `tax.ts`, `stock.service.ts`, guards,
  `proxy.ts`), y cuando el usuario pida "escanea el repo", "mapa", "qué afecta",
  "quién usa X" o "graphify".
---

# Mapa del repo (graphify)

El grafo sale del código (AST local) y ubica en segundos lo que con `Grep` cuesta varias vueltas. Orienta; la verdad sigue siendo el código.

## 1. Tener el grafo al día

1. Si `graphify` no existe: en una sesión en la nube, `uv tool install graphifyy==0.9.122` (paquete `graphifyy` de PyPI, repo `Graphify-Labs/graphify`). En el computador del usuario, pídeselo antes de instalar nada. Si no se puede, ve al punto 4.
2. `graphify update .` desde la raíz: solo AST local, **sin IA ni red**. Tarda ~40 s la primera vez y ~8 s después (incremental). Córrelo al empezar y otra vez si cambiaste archivos y vas a volver a consultar. `graphify-out/` no se versiona (`.gitignore`).
3. **Nunca** `graphify extract`, `label`, `cluster-only` con backend, `add` ni el `/graphify` del paquete: mandan el contenido del repo a un LLM externo (en el entorno hay claves de Gemini, NVIDIA y OpenRouter que detectaría solo). Tampoco `graphify install` ni `hook install`: copian su propio skill y hooks.

## 2. Antes de editar

- `graphify explain "<símbolo>"`: quién lo llama, qué llama, sus pruebas y qué documento lo cita. Si aparece una línea `[references]` a `.claude/rules/…` o `docs/adr/…`, **lee esa regla antes de cambiar el código**.
- `graphify affected "<símbolo>"`: lo que se ve afectado si cambia, pruebas incluidas. Obligatorio antes de tocar una función compartida.
- `graphify path "<A>" "<B>"`: cómo se conectan dos piezas (p. ej. una acción y el movimiento de stock).
- `graphify query "<pregunta>" --budget 1500`: en lenguaje natural trae ruido en este repo; prefiere un símbolo concreto.
- Código de salida 3 = nombre ambiguo (lista los candidatos: repite con la ruta o el id); 4 = no existe ese nodo.

## 3. Cómo leer lo que devuelve

- `[EXTRACTED]` sale del código. `[INFERRED 0.xx]` es una deducción (p. ej. que un documento menciona el símbolo): orienta, no prueba.
- Antes de editar, lee con `Read` cada archivo que vas a cambiar y sus llamadores directos: el grafo no ve tipos, valores ni lógica.
- En un cambio grande, resume en 2–4 líneas qué se ve afectado antes de empezar.

## 4. Sin graphify

Para dónde está algo o quién lo usa, el agente `code-scout`; si no, `Grep` del símbolo con `-w` en `src/`, `tests/` y `scripts/`.

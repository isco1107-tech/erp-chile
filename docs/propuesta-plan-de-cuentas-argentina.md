# Propuesta: plan de cuentas para una asociación civil en Argentina

Borrador para revisar con un **contador matriculado en Argentina**. Lo escribió el equipo de desarrollo a partir de lo que hoy hace el sistema; **no es asesoría contable ni tributaria**. Las decisiones marcadas con ❓ son del contador, no nuestras.

Caso de partida: la tesorería de una logia (asociación civil sin fines de lucro) que cobra cuotas, paga gastos, hace retiros y necesita contabilidad completa.

## 1. Situación actual

- El sistema siembra **un único plan de cuentas, el chileno**, para cualquier empresa con Contabilidad activa (`src/modules/accounting/chart-of-accounts.ts`). No hay variante por país.
- **Hoy no hay pantalla para renombrar cuentas ni cambiar sus mapeos.** El plan solo nace con la siembra. Adaptarlo exige un cambio de código (siembra por país), no un ajuste a mano del contador.
- Cuentas chilenas que no aplican en Argentina: «PPM por recuperar» y «PPM por pagar» (pago provisional mensual del SII), «Retenciones por pagar» pensada para boletas de honorarios chilenas, y los nombres «Ventas afectas / exentas», que son de IVA chileno.

## 2. Lo que el sistema exige (no negociable sin tocar código)

Cada operación automática busca su cuenta por una **clave de mapeo**. Toda clave debe apuntar a una cuenta del plan:

| Clave | Quién la usa | Cuenta chilena actual |
|---|---|---|
| `CAJA`, `BANCO` | cobros, pagos, turnos de caja, cuotas de socios | 1101, 1102 |
| `CLIENTES`, `PROVEEDORES` | ventas, compras y sus cobros/pagos | 1103, 2101 |
| `IVA_CREDITO`, `IVA_DEBITO`, `IVA_POR_PAGAR` | ventas y compras con impuesto | 1105, 2103, 2104 |
| `VENTAS_AFECTAS`, `VENTAS_EXENTAS` | ventas | 4101, 4102 |
| `EXISTENCIAS`, `COSTO_VENTAS`, `DIFERENCIA_INVENTARIO` | inventario | 1107, 5101, 5102 |
| `GASTOS_OPERACIONALES`, `DIFERENCIA_CAJA` | compras sin inventario, descuadres de caja | 6106, 6107 |
| `GASTO_REMUNERACIONES`, `OBLIGACIONES_POR_PAGAR_RRHH` | cierre de remuneraciones (**solo Chile**) | 6101, 2107 |
| `GASTO_HONORARIOS`, `RETENCION_HONORARIOS` | boletas de honorarios (**solo Chile**) | 6108, 2106 |
| `GASTO_REEMBOLSOS` | rendición de gastos | 6109 |
| `CUOTAS_SOCIOS` | pagos de Socios y Cobros | 4105 |
| `PPM_POR_RECUPERAR` | F29 (**solo Chile**) | 1106 |
| `RESULTADOS_ACUMULADOS`, `RESULTADO_EJERCICIO` | cierre de ejercicio | 3102, 3103 |

Además, **activo fijo escribe con códigos fijos** `6105` (depreciación del ejercicio) y `1202` (depreciación acumulada). Por eso la propuesta **conserva la numeración** y solo cambia nombres y agrega cuentas.

## 3. Propuesta de plan

Se mantienen los códigos del plan actual. «Cambio» indica qué se toca respecto del chileno.

### Activo
| Código | Nombre propuesto | Clave | Cambio |
|---|---|---|---|
| 1101 | Caja | `CAJA` | igual |
| 1102 | Bancos (cuentas corrientes y cajas de ahorro) | `BANCO` | nombre |
| 1103 | Cuotas y cobros a socios a cobrar | `CLIENTES` | nombre ❓ (ver 5.2) |
| 1104 | Documentos y cheques a depositar | — | nombre |
| 1105 | IVA Crédito Fiscal | `IVA_CREDITO` | igual; ❓ solo si la entidad es responsable inscripta |
| 1106 | Retenciones y percepciones a favor | `PPM_POR_RECUPERAR` | **reemplaza PPM**; ❓ qué impuestos corresponden |
| 1107 | Bienes de cambio (existencias) | `EXISTENCIAS` | nombre; inactiva por defecto en servicios |
| 1108 | Anticipos a proveedores | — | igual |
| 1201 | Bienes de uso | — | nombre |
| 1202 | Amortización acumulada | — | nombre (código fijo) |
| 1203 | Activos intangibles | — | igual |

### Pasivo
| Código | Nombre propuesto | Clave | Cambio |
|---|---|---|---|
| 2101 | Proveedores | `PROVEEDORES` | igual |
| 2102 | Documentos y cheques diferidos a pagar | — | nombre |
| 2103 | IVA Débito Fiscal | `IVA_DEBITO` | igual |
| 2104 | IVA a pagar (saldo) | `IVA_POR_PAGAR` | nombre |
| 2105 | Deudas fiscales y tasas a pagar | — | **reemplaza PPM por pagar** ❓ |
| 2106 | Retenciones a depositar | `RETENCION_HONORARIOS` | nombre ❓ |
| 2107 | Remuneraciones y cargas sociales a pagar | `OBLIGACIONES_POR_PAGAR_RRHH` | nombre |
| 2108 | Previsiones | — | igual |
| 2109 / 2201 | Préstamos bancarios corto / largo plazo | — | nombre |

### Patrimonio (terminología de entes sin fines de lucro) ❓
| Código | Nombre propuesto | Clave |
|---|---|---|
| 3101 | Fondo social | — |
| 3102 | Resultados no asignados | `RESULTADOS_ACUMULADOS` |
| 3103 | Superávit o déficit del ejercicio | `RESULTADO_EJERCICIO` |

### Ingresos
| Código | Nombre propuesto | Clave | Cambio |
|---|---|---|---|
| 4101 | Ventas gravadas | `VENTAS_AFECTAS` | nombre |
| 4102 | Ventas exentas | `VENTAS_EXENTAS` | nombre |
| 4103 | Otros ingresos | — | igual |
| 4104 | Devoluciones y descuentos | — | igual |
| 4105 | Cuotas sociales | `CUOTAS_SOCIOS` | nombre |
| 4106 | Donaciones y legados | — | **nueva** |
| 4107 | Intereses y rendimientos financieros | — | **nueva** |

### Costos y gastos
| Código | Nombre propuesto | Clave | Cambio |
|---|---|---|---|
| 5101 / 5102 | Costo de ventas / Diferencias de inventario | `COSTO_VENTAS` / `DIFERENCIA_INVENTARIO` | igual |
| 6101 | Sueldos y cargas sociales | `GASTO_REMUNERACIONES` | nombre |
| 6102 | Alquileres | — | nombre |
| 6103 | Servicios (luz, gas, agua, internet) | — | nombre |
| 6104 | Gastos y comisiones bancarias | — | nombre |
| 6105 | Amortizaciones del ejercicio | — | nombre (código fijo) |
| 6106 | Gastos generales y de administración | `GASTOS_OPERACIONALES` | nombre |
| 6107 | Diferencias de caja | `DIFERENCIA_CAJA` | igual |
| 6108 | Honorarios profesionales | `GASTO_HONORARIOS` | igual |
| 6109 | Reintegro de gastos | `GASTO_REEMBOLSOS` | nombre |
| 6110 | Ayuda solidaria y beneficencia | — | **nueva** ❓ |
| 6111 | Aportes a la federación u obediencia | — | **nueva** ❓ si corresponde |
| 6112 | Impuestos, tasas y contribuciones | — | **nueva** |

## 4. Lo que esta propuesta NO resuelve

- **Facturación electrónica argentina** (comprobantes A/B/C/E con CAE ante ARCA, antes AFIP): el sistema no la tiene. Para una logia que solo cobra cuotas no hace falta, pero cualquier venta formal sí la exigiría.
- **Libros y declaraciones de IVA, Ingresos Brutos, Ganancias, retenciones y percepciones**: no existen en el sistema; hoy solo hay F29/RCV, que son chilenos y se ocultan fuera de Chile.
- **Ajuste por inflación**: no existe. En Argentina puede ser obligatorio para estados contables.
- **Separar cuotas por concepto** (ordinaria, derecho de ingreso, aporte extraordinario): hoy todo pago de Socios y Cobros va a `4105`. Separarlo requiere elegir cuenta según el concepto del cobro (fase 2).
- **Fondos con destino específico** (por ejemplo beneficencia): si deben llevarse como patrimonio restringido o con cuentas aparte es decisión contable.

## 5. Preguntas para el contador

1. **Forma legal y normas:** ¿es asociación civil, con personería de qué jurisdicción? ¿Qué normas contables aplica al balance (por ejemplo las de entes sin fines de lucro de la FACPCE) y con qué estructura de estados?
2. **Criterio de reconocimiento de las cuotas:** hoy se registran **al cobro** (caja). ¿Corresponde **devengado**, con cuotas a cobrar en el activo? De ser así, cambia el asiento al crear el cobro.
3. **IVA:** ¿es responsable inscripta o exenta/no alcanzada? Si no, las cuentas de IVA se dejan sin uso.
4. **Ganancias, Ingresos Brutos y otros tributos:** ¿qué cuentas de retenciones, percepciones y deudas fiscales hacen falta y cómo se llaman?
5. **Cuentas de patrimonio y fondos:** nombres definitivos y si hay fondos restringidos.
6. **Ayuda solidaria y aportes a la federación:** ¿se llevan como gasto o como movimiento de fondos?
7. **Retiros de dinero:** ¿cuenta de contrapartida para retiros sin documento? Hoy se haría con un asiento manual.
8. **Ajuste por inflación** y moneda de los estados.
9. **Numeración:** ¿conviene un plan por rubros con otra numeración? Cambiarla obliga a tocar los códigos fijos de activo fijo y de las claves de arriba.

## 6. Plan técnico (se hace después de la validación)

1. Hacer la siembra **dependiente del país**: un plan por `countryCode` (`CL` igual que hoy; `AR` con esta propuesta), usando el país que ya guarda `CompanySettings`. Las empresas existentes **no cambian**.
2. Que activo fijo resuelva sus cuentas por **clave de mapeo** y no por los códigos 6105/1202 escritos en código.
3. Agregar las cuentas nuevas con sus claves y que Socios y Cobros pueda elegir cuenta por concepto (fase 2).
4. Pruebas: cada clave de mapeo del sistema existe en cada plan; el plan de cada país no tiene códigos duplicados ni padres faltantes.
5. Sin migración de esquema: es solo código y datos de siembra.

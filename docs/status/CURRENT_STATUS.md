# Estado actual de NÉMESIS CUBA

Fecha de corte: **2026-12-03**.

## GitHub

- Repositorio: `Lean031110/NEMESIS_MCA`.
- Rama de trabajo: `game/nemesis-cuba-foundation-2026-12-02`.
- PR: #12 (Draft, base `main`) continúa abierto.
- `main` no se ha modificado.
- No hay despliegue, ni backend, ni workflows de NÉMESIS CUBA.

## Fase

- **Diseño:** especificación y línea base listas para iniciar la fundación técnica. El repositorio privado independiente ya existe y el corpus documental se importó a `main`; aún faltan validación de acceso del agente, protección de rama, CI y pruebas de implementación. La disponibilidad de documentos no equivale a release.
- **F1/F2 (base de plataforma y vertical slice):** iniciadas por autorización del propietario (NC-062) con un **prototipo local jugable**.

## Lo que ya funciona (prototipo local, documento 46)

El código del prototipo permanece en `games/nemesis-cuba/app/` dentro de la rama fuente pública `NEMESIS_MCA`; no se copió en la migración documental.

- Creación de personaje con nombre visible y uno de los 16 territorios como origen.
- Distrito 2D determinista con calles, plaza, parque y ocho tipos de edificio.
- Movimiento con teclado o toque, colisión y consumo de energía.
- Némesis Bank con libro de doble partida, saldo derivado, historial e indicador de conciliación.
- Empleo en el Órgano de Trabajo, contrato y turnos con nómina pagada por la Tesorería.
- Viajes a los 16 territorios con tarifa, duración y llegada persistentes.
- Cama (3 usos diarios), siesta de 30 s, comida y ánimo.
- Teléfono con Inicio, Perfil, Banco, Trabajo, Viajar, Ayuda y Ajustes; el resto aparece como «Próximamente».
- Reloj 1:1 con presentación `America/Havana` y guardado local.

## Evidencia

- `npx tsc -b`: sin errores.
- `npx vitest run`: 11 pruebas PASS (libro mayor y simulación).
- `npm run build`: build de producción correcto.
- No se ha probado en un teléfono físico ni con lector de pantalla; no hay medición de rendimiento.

## Lo que no existe todavía

Servidor autoritativo, autenticación, multijugador, WebSocket, PostgreSQL, panel administrativo, NEM, CUP-R, pagos, casino, lotería con apuestas, social, radio, negocios, catastro, energía doméstica, Revolico, Mercado Estatal, PWA instalable y despliegue.

## Hechos verificados

- 15 provincias + municipio especial en el mapa conceptual y en el prototipo (mapa esquemático, no geográfico).
- 2D oblicuo 3/4 y estilo Costumbrismo Pixel Caribeño aprobados como dirección; benchmark de motor pendiente.
- Phaser 4 + TypeScript seleccionado por NC-068; React/Vite para UI. El prototipo Canvas no es el motor de producción. Benchmark de aceptación pendiente.
- CUP/NEM/CUP-R documentados; solo CUP existe en el prototipo y los pagos reales están apagados.
- Logotipo original generado por código en `brand/logos/` (ver `brand/BRAND.md`).
- Transfermóvil no se considera integrado.

## Laboratorio de simulación económica (herramienta local)

- Ubicación: `tools/economy-lab/` (TypeScript sobre Node, sin dependencias de ejecución). Documentos [54](../economy/54_ECONOMIC_SIMULATION_LAB.md) y [55](../economy/55_ECONOMIC_SCENARIO_RESULTS.md).
- Autorización acotada NC-074; interpretación `TEST_ONLY` en NC-075. El gate RESEARCH AND DESIGN ONLY sigue vigente para el juego.
- Evidencia (2026-12-03): `npx tsc -p tsconfig.json` sin errores; `node --test tests/all.test.ts` 66/66 PASS; campaña de 36 escenarios sin fallos de conciliación; cobertura global 93,33 % de líneas y 74,20 % de ramas.
- Hallazgos: la Tesorería se agota en casi toda la campaña (31 de 36 escenarios con inflación negativa), el desempleo y el Gini empeoran al alargar el horizonte, y los apagones (951,32 %) y la especulación (533,14 %) disparan la inflación; la divergencia de precios produce 21 quiebras.
- Límites: modelo parcial (sin sector exterior, migración ni banca central endógena), suite de 90 días con una semilla por escenario y sin validación contra datos reales.
- No es backend, no se despliega y no cambia el registro 44. Rama `feature/economy-simulation-lab`, PR abierto sin fusionar.

## Gates críticos abiertos

1. Definir licencia/avisos para el código y la documentación del juego; el repositorio privado ya fue creado.
2. Parámetros económicos y simulador de estabilidad (F0-021).
3. Benchmark de aceptación Phaser 4 en Android modesto y navegador móvil (reabrir selección solo ante incumplimiento medido).
4. Inventario municipal, barrios y establecimientos con fuente y licencia (F0-024).
5. Seguridad, privacidad, edad, moderación y revisión legal (F0-018, F0-025).
6. Hosting, coste mensual y concurrencia objetivo (F0-023).
7. Proveedor/territorios y flujos para compras y donaciones.
8. Licencias musicales si se activa radio con repertorio externo.
9. Accesibilidad y rendimiento en dispositivos modestos.

## Documentos de referencia inmediata

- `docs/README.md` — índice y precedencia.
- `docs/status/44_PARAMETER_REGISTRY_AND_CONFIG_GATES.md` — valores PENDING/DISABLED y gates de configuración.
- `docs/architecture/45_MODULE_CONTRACT_TEMPLATE_AND_INTEGRATION_RULES.md` — contrato estándar de módulos.
- `docs/implementation/46_PROTOTYPE_BASE_AND_RUNBOOK.md` — qué hay, cómo correrlo y qué no hay.
- `docs/status/CONSISTENCY_REPORT_2026-12-03.md` — auditoría y correcciones.
- `docs/status/42_IMPLEMENTATION_READINESS_CHECKLIST.md` — evidencia por tarea.


## Addendum de estado — auditoría final 2026-12-02

- Corpus: documentos numerados 01–50; línea base técnica y orden de fases en docs/implementation/48; prompt operativo en 49; auditoría vigente en docs/status/50.
- Decisiones de producción: Phaser 4 + TypeScript para mundo web; React/Vite para UI; Node.js LTS + Fastify + PostgreSQL; monolito modular; scheduler durable y outbox/inbox; Workers Builds + Static Assets + Worker Previews para previews estáticas y GitHub Actions para CI una vez autorizado el repo privado.
- La app actual continúa siendo un prototipo React/Canvas local. No hay backend, autenticación, multijugador, PostgreSQL, WebSocket, Dashboard real, economía multiusuario ni URL preview.
- Prototipo auditado estáticamente: movimiento/tick/estado contable en cliente, persistencia editable en localStorage, validación incompleta de snapshots/operaciones idempotentes y mapa esquemático. No es autoridad de producción.
- Los 11 tests registrados anteriormente no fueron reejecutados por esta auditoría. No hay evidencia de ejecución CI para el HEAD consultado; no declarar CI verde.
- UI 47 está suficientemente definida para empezar; faltan evidencias visuales reales, pruebas de regresión/accesibilidad y dispositivos físicos.
- El repositorio privado independiente ya existe. Pendiente confirmar el acceso del agente de programación, decidir licencia/avisos, proteger `main` y configurar CI. Los demás gates PENDING/DISABLED están en doc44 y bloquean solo los módulos afectados.
- PR #12 sigue Draft y main no se modificó. No está aprobado para producción.

# 51 — Auditoría de reutilización del prototipo y matriz de disposición

**Estado:** ENTREGADA (auditoría estática con lectura directa de código fuente).
**Fecha:** 2026-12-03 (America/Havana).
**Rama de entrega:** `feature/phase-a-foundation`.
**Fuente auditada:** `Lean031110/NEMESIS_MCA`, rama `game/nemesis-cuba-foundation-2026-12-02`, ruta `games/nemesis-cuba/app/` (commit de origen `d048692`).
**Propósito:** cumplir NC-071, §12 del doc 48 y §4 del prompt 49 antes de migrar, reutilizar o descartar cualquier fragmento del prototipo.

## 1. Método y evidencia

- **Lectura directa y completa** de: `package.json`, `src/core/ledger.ts`, `src/core/persistence.ts`, `src/core/clock.ts`, `src/core/jobs.ts` y la estructura de `src/` y `src/core/__tests__/`.
- **Caracterización vía auditorías previas** (doc 46 y doc 50 §4) para: `src/core/sim.ts`, `src/core/geo.ts`, `src/App.tsx`, `src/ui/WorldCanvas.tsx`, `src/ui/Phone.tsx`, `styles.css`. Sus hallazgos se reproducen aquí y se marcan como procedentes de esa fuente.
- **Ejecución de la suite del prototipo en esta auditoría:** NOT RE-RUN. La evidencia vigente es la registrada en el doc 46 (2026-12-03): `tsc -b` sin errores, 11 pruebas PASS (Vitest, 2 archivos), `npm run build` correcto, probado en navegador de escritorio del entorno de desarrollo. No se re-declara como VERIFICADA sin re-ejecución.

## 2. Veredicto global

El prototipo **no es base de producción** (NC-071): es una referencia local de una sola sesión, sin servidor, sin autoridad, con datos de prueba. **Nada migra como autoridad.** El código permanece en la rama de origen del repositorio padre. La reutilización se limita a patrones, invariantes, reglas puras y activos originales, siempre con pruebas nuevas escritas en este repositorio privado.

## 3. Matriz archivo por archivo

| Archivo | Disposición | Motivo (evidencia) | Destino en producción | Pruebas exigidas |
|---|---|---|---|---|
| `package.json` | REFACTOR | scripts útiles (dev/build/test/typecheck); dependencias mínimas y correctas | convención de scripts replicada en el monorepo | CI de cada workspace |
| `src/core/ledger.ts` | **REWRITE** | defectos confirmados por lectura directa (§4); el contrato idempotente del doc 45 §3 no se cumple | ledger autoritativo en PostgreSQL (Fase C) | property/fuzz, replay, carreras, caída a mitad de transacción, reversos, reconciliación |
| `src/core/clock.ts` | **KEEP** | UTC interno + `Intl` con `America/Havana`; sin offset fijo; cumple TIME-001 | `packages/domain` (ya portado con pruebas nuevas en Fase A) | frontera de día, medianoche Havana, duraciones |
| `src/core/geo.ts` | REWRITE | distrito esquemático 44×30, coordenadas artificiales, catálogo reducido (doc 50 §4); GEO-001 PENDING | mundo por chunks validado en servidor | determinismo por semilla, colisiones, límites |
| `src/core/jobs.ts` | REFACTOR | catálogo razonable pero con importes de prueba | registro de empleos versionado con gates (ECON-003) | validación de catálogo versionado |
| `src/core/sim.ts` | REWRITE | `GameWorld` muta estado, reloj, nómina y viajes en el navegador (doc 50 §4) | dominio autoritativo del servidor | adversariales: concurrencia, replay, permisos |
| `src/core/persistence.ts` | **DISCARD (producción)** | localStorage editable por el jugador; sin autoridad | sin equivalente en producción (guardado solo demo) | n/a |
| `src/core/__tests__/` | KEEP (referencia) | 11 pruebas PASS registradas (doc 46 §5) | casos base que la suite de producción debe cubrir y ampliar | mantener la rejilla de casos + nuevos |
| `src/ui/WorldCanvas.tsx` | REWRITE | `requestAnimationFrame` ejecuta `tick(Date.now())` y `move()` sobre estado de dominio local (doc 50 §4) | Phaser 4 + intenciones al servidor (NC-068) | benchmark móvil, FPS/memoria |
| `src/ui/Phone.tsx` | REFACTOR | flujos de UX válidos como referencia; doc 47 manda el diseño | apps React DOM conforme al doc 47 | responsive, visual regression, accesibilidad |
| `src/App.tsx` | REFACTOR | orquestación de demo útil como referencia de flujo | shell React conforme al doc 47 | E2E cuando exista backend |
| `src/styles.css` | REFACTOR (referencia) | estética de demo no tokenizada | sistema de tokens del doc 47 §2.2 | visual regression |
| `index.html`, `vite.config.ts`, `tsconfig.json` | REWRITE | configuración de app única | configuración del monorepo estricto | CI |
| `public/logo.svg` y demás activos de marca | KEEP | logotipo original generado por código; ya registrados en `brand/` | `brand/` (ya migrado) | registro de licencia (BRAND.md) |

**Leyenda:** KEEP = se conserva (adapta y prueba de nuevo); REFACTOR = se conserva la semántica con cambios estructurales; REWRITE = se implementa de nuevo bajo contrato propio; DISCARD = no se usa en producción.

## 4. Defectos confirmados por lectura directa del ledger local

Estos hallazgos se verificaron leyendo `src/core/ledger.ts` en la rama de origen y deben corregirse en el ledger de la Fase C (no aplican al port `clock.ts`):

1. **Idempotencia incompleta:** `post()` lanza error cuando la clave idempotente ya existe, en lugar de devolver el recibo original (doc 45 §3: misma key + mismo payload → recibo original; misma key + payload distinto → rechazo).
2. **`Number.isInteger` en vez de `Number.isSafeInteger`:** permite importes hasta 2^53−1 sin control de seguridad acumulativa.
3. **Sin unicidad de ID de transacción:** solo se comprueba la clave idempotente; dos transacciones distintas pueden compartir `id`.
4. **Constructor desde snapshot sin validación profunda:** acepta cuentas duplicadas, transacciones duplicadas y estados que violan invariantes (sumas descuadradas) sin rechazarlos.
5. **Sin concurrencia ni transaccionalidad:** contexto de navegador; imposible para un servidor autoritativo.
6. **`balanceOf` es O(n·m):** inaceptable a escala de servidor; la Fase C usa saldos materializados conciliables.
7. **Sin actor/motivo obligatorios en el asiento:** el registro de auditoría exigido por el contrato 45 no existe.

**Invariantes que SÍ son correctas y se conservan como especificación:** importes enteros en unidades menores; transacción de doble partida con suma cero; saldo derivado nunca editado; una sola moneda por transacción; rechazo de sobregiro en cuentas de jugador.

## 5. Qué se rescata en esta Fase A (con pruebas nuevas)

- `clock.ts` → `packages/domain/src/havanaClock.ts` (veredicto KEEP). Pruebas nuevas: medianoche de La Habana, cruce de día exacto, formato y duraciones.
- Invariantes del dinero → `packages/domain/src/money.ts`: tipos de moneda CUP/NEM/CUP-R, enteros seguros, formato sin aritmética flotante, suma con control de desbordamiento.
- Rejilla de casos del prototipo (11 pruebas) → queda como referencia mínima obligatoria para la suite del ledger de Fase C.
- Activos de marca → ya migrados en `brand/` (ver `THIRD_PARTY_NOTICES.md` y `brand/BRAND.md`).

## 6. Regla de custodia del prototipo

El prototipo **no se borra ni se archiva** hasta que su sustituto exista y el titular revise esta comparación (NC-071 y §4 del prompt 49). Permanece en `NEMESIS_MCA`, rama `game/nemesis-cuba-foundation-2026-12-02`, como expediente histórico. El repositorio padre no recibe backend, secretos ni código de producción.

## 7. Riesgos y limitaciones de esta auditoría

- Revisión estática: no se ejecutó la suite del prototipo en esta auditoría (NOT RE-RUN).
- `sim.ts`, `geo.ts`, `App.tsx`, `Phone.tsx`, `WorldCanvas.tsx` y `styles.css` se caracterizan por las auditorías 46/50 más la lectura de su estructura y encabezados; su disposición podría afinarse cuando el mundo 2D y el teléfono se implementen.
- Ningún veredicto de esta matriz autoriza copiar código sin las pruebas nuevas que exige cada fila.

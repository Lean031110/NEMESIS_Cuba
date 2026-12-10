# 46 — Base jugable del prototipo y guía de ejecución

> **Estado documental:** CONTEXTO HISTÓRICO. Este documento describe una fase anterior y no es fuente de estado vigente. Prevalece `docs/status/CURRENT_STATUS.md`; la evidencia actual está en `docs/audit/TEST_EVIDENCE_2026-12-10.md`.

> **Nota de migración (2026-12-03):** esta guía se conserva para describir el prototipo de referencia. El código de `app/` no se copió en la migración documental. Sigue en el repositorio de origen [`NEMESIS_MCA`, rama `game/nemesis-cuba-foundation-2026-12-02`](https://github.com/Lean031110/NEMESIS_MCA/tree/game/nemesis-cuba-foundation-2026-12-02/games/nemesis-cuba/app). No asumas que existe una carpeta `app/` en este repositorio independiente; recupérala solo para la auditoría autorizada KEEP / REFACTOR / REWRITE / DISCARD.

**Estado:** IMPLEMENTED (código en la rama `game/nemesis-cuba-foundation-2026-12-02`).
**Fecha:** 2026-12-03.
**Alcance:** vertical slice local de F1/F2 descrito en el documento 35. No es un despliegue, no es multijugador y no usa dinero real.

## 1. Qué existe ahora

Aplicación web en `games/nemesis-cuba/app/` construida con TypeScript, React y un renderizador 2D sobre Canvas. El núcleo de simulación es un paquete puro, independiente del renderizador, que podría ejecutarse en un servidor autoritativo sin cambiar su contrato.

Funciona en el navegador, en una sola sesión local:

1. **Creación de personaje** con nombre visible y provincia de origen entre los 15 territorios y el municipio especial.
2. **Distrito 2D determinista** por territorio, con calles, plaza, parque y ocho tipos de edificio.
3. **Movimiento** con WASD, flechas o toque en el mapa, con colisión y consumo de energía.
4. **Némesis Bank** con libro de doble partida, saldo derivado de asientos, historial e indicador de conciliación.
5. **Empleo** en el Órgano de Trabajo, contrato y turnos con nómina contable pagada por la Tesorería.
6. **Viajes** desde la Terminal a los 16 territorios, con tarifa cobrada, duración y llegada persistentes.
7. **Energía, ánimo, cama (3 usos/día), siesta de 30 s y comida** comprada en bodega o mercado.
8. **Teléfono de juego** con Inicio, Perfil, Banco, Trabajo, Viajar, Ayuda y Ajustes; el resto figura como «Próximamente».
9. **Tutorial de cinco pasos** y reloj 1:1 presentado en `America/Havana`.
10. **Guardado local** del estado y del libro contable en el navegador.

No existe todavía: servidor, autenticación, multijugador, WebSocket, PostgreSQL, panel administrativo, negocios, vivienda comprable, Revolico, Mercado Estatal, energía doméstica, social, radio, NEM, CUP-R, pagos ni despliegue. Todo eso sigue siendo diseño (documentos 01–43).

## 2. Cómo ejecutarlo

```bash
cd games/nemesis-cuba/app
npm install
npm run dev      # servidor de desarrollo Vite en 0.0.0.0:5173
npm run build    # comprobación TypeScript + build de producción
npm test         # pruebas del núcleo (Vitest)
```

La app no necesita backend ni variables de entorno. El estado se guarda en `localStorage` con la clave `nemesis-cuba.save.v1`.

> El servidor de desarrollo se abre en el navegador del usuario. En un entorno remoto debe publicarse el puerto correspondiente; el prototipo no se ha desplegado en ningún proveedor.

## 3. Estructura del código

```text
app/
  index.html
  public/logo.svg, icon.svg, favicon.svg
  src/
    main.tsx
    App.tsx                 # estado de sesión, HUD, acciones contextuales
    styles.css
    core/
      ledger.ts             # dinero entero y libro de doble partida
      clock.ts              # UTC + America/Havana (Intl)
      geo.ts                # 16 territorios, generador de distrito, tarifas
      jobs.ts               # catálogo mínimo de empleo
      sim.ts                # estado, reloj, acciones, nómina, viajes, descanso
      persistence.ts        # guardado local
      __tests__/            # pruebas del núcleo
    ui/
      WorldCanvas.tsx       # render 2D, cámara, entrada, snapshot de HUD
      Phone.tsx             # teléfono y apps
```

Reglas respetadas:

- **Dinero:** enteros en centavos; cada transacción suma cero; el saldo se deriva; claves de idempotencia; sin sobregiro en cuentas de jugador.
- **Tiempo:** instantes UTC; presentación con `Intl` y zona `America/Havana`; sin offset fijo.
- **Separación renderizador/dominio:** `core/` no importa React ni Canvas.
- **Determinismo:** el distrito se genera con PRNG sembrado por territorio.

## 4. Parámetros del prototipo (todos ficticios)

| Parámetro | Valor actual | Nota |
|---|---|---|
| Asignación inicial | 800,00 CUP | Paquete de prueba, asiento desde la Tesorería |
| Dotación de Tesorería | 200.000,00 CUP | Emisión inicial de prueba con contrapartida |
| Comida | 80,00 CUP | +22 energía, +6 ánimo |
| Turno de bodega | 120,00 CUP · 16 s | Paga de prueba, no salario real |
| Turno de mercado | 145,00 CUP · 20 s | |
| Turno de banco | 160,00 CUP · 12 s | |
| Siesta | 30 s reales · +25 energía | +12 desde la cuarta siesta del día |
| Cama | 100% · 3 veces por día de juego | Reinicio por día en hora de La Habana |
| Viaje | 8–45 s según distancia | NC-053 fija 3 min como objetivo de diseño |
| Pasaje | desde 50,00 CUP | Distancia esquemática, no tarifa real |

Ningún valor debe presentarse como cifra oficial, salario real ni tipo de cambio. El balance definitivo exige simulación (F0-021).

## 5. Evidencia de verificación

Ejecutado el 2026-12-03 en el entorno de desarrollo:

- `npx tsc -b`: sin errores.
- `npx vitest run`: 11 pruebas PASS en 2 archivos.
  - Libro mayor: saldo derivado, rechazo de descuadre, rechazo de importes no enteros, rechazo de sobregiro, idempotencia.
  - Simulación: creación con libros cuadrados, nómina de turno, viaje con cobro y llegada, siesta de 30 s sin mover el reloj, bloqueo de viaje sin saldo, formato monetario.
- `npm run build`: build de producción correcto.
- Prueba en navegador de escritorio del entorno (2026-12-03): carga de la portada, creación de personaje, HUD con saldo, apertura del banco con libro cuadrado y avance del tutorial al abrir la app Banco. Sin errores de consola.

Evidencia pendiente: prueba en un teléfono físico, medición de rendimiento y auditoría de accesibilidad. No se ha desplegado en ningún proveedor.

## 6. Relación con los documentos

| Documento | Cómo se aplica |
|---|---|
| 01, 02 | Bucle básico: situación → actividad → consecuencia → administración |
| 03 | Núcleo separado del renderizador; cliente ligero |
| 05 | 15 provincias + municipio especial; mapa esquemático, no geográfico |
| 07 | Reloj 1:1, UTC + America/Havana, siesta que no acelera el mundo |
| 12 | Entidades mínimas de cuenta, personaje, libro y viaje |
| 14 | Energía, ánimo, vivienda estatal inicial y descanso |
| 24 | Paleta y pixel art ligero; logotipo original |
| 25 | CUP libre ficticio; NEM y CUP-R no implementados |
| 28 | Apps del teléfono y estados «Próximamente» |
| 35, 42 | Alcance F1/F2 y registro de evidencia |

## 7. Decisiones y límites conscientes

1. **Sin servidor:** el cliente es la autoridad en esta versión. Es una limitación declarada; no se ha demostrado equivalencia para trasladar el núcleo a un servidor. Extraer únicamente reglas puras que pasen revisión y pruebas nuevas.
2. **Un solo personaje y un solo mundo local:** no hay cuentas ni sesiones.
3. **Mapa esquemático:** no se usan límites ni datos geográficos oficiales; faltan fuentes y licencias (F0-024).
4. **Renderizador Canvas de prototipo:** NC-068 selecciona Phaser 4 para producción web. El Canvas actual valida algunos flujos y apariencia aproximada; no es benchmark gráfico ni autoridad del dominio.
5. **Balance provisional:** los importes son de prueba.

## 8. Próximos pasos recomendados

1. Revisión del propietario del alcance y del logotipo.
2. Backend autoritativo mínimo (HTTP + persistencia) y migración del núcleo sin cambiar contratos.
3. Benchmark de aceptación de Phaser 4 en Android modesto y navegador móvil; reabrir NC-068 solo si mediciones objetivas incumplen criterios.
4. Inventario municipal con fuente y licencia para sustituir el mapa esquemático.
5. Simulador económico para fijar salarios, precios y tarifas (F0-021).


## 9. Revisión de reutilización — NC-071

La demo se conserva como referencia hasta que el agente entregue una matriz KEEP / REFACTOR / REWRITE / DISCARD archivo por archivo. No importar a producción GameWorld, ledger local, localStorage ni movimiento/tick del cliente como autoridad. Deben rediseñarse en backend con base de datos, transacciones, idempotencia, autorización, reloj de servidor, concurrencia y pruebas adversariales. La ausencia de backend no se soluciona moviendo el mismo código sin cambiar sus contratos.

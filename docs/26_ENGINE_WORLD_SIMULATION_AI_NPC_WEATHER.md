# 26 — Motor web, simulación, IA interna, NPC y clima

## 1. Selección del motor

La evaluación comparativa completa está en `docs/27_GAME_ENGINE_EVALUATION_2026-12-02.md`.

**Decisión vigente NC-068:** Phaser 4 + TypeScript es el motor del mundo 2D web; React + Vite mantiene portal, HUD DOM, teléfono y paneles. Se seleccionó por el objetivo navegador/PWA mobile-first, integración directa con la plataforma web y soporte TypeScript. Godot 4 y Defold quedan descartados para la primera implementación, no se mantienen como motores paralelos. El benchmark real en Android modesto y navegador sigue siendo una puerta de aceptación; solo se reabre el motor si mediciones reproducibles demuestran incumplimiento.

Las recomendaciones anteriores NC-029 y NC-037 quedan supersedidas por NC-068. No construir un motor gráfico propio.

Punto crítico: Phaser no es un editor visual completo como Godot; la herramienta de mapas y el pipeline de assets se documentan aparte. Mantener el pipeline pequeño y versionado. El benchmark medirá exactamente la escena de aceptación en teléfonos reales; no se hará una comparación paralela de tres motores salvo que Phaser incumpla los criterios.

## 2. Separación

Motor cliente dibuja y recibe input; servidor autoritativo valida posición, colisiones, inventario, tiempo, contratos, transacciones y resultados; simulador actualiza ciudades/NPC/economía/clima por eventos; IA estatal evalúa indicadores y propone/aplica políticas limitadas; DB guarda eventos/ledger; PWA cachea recursos pero no es autoridad. El cliente envía intención, nunca resultado.

## 3. NPC nacionales por niveles

A: NPC cercanos al jugador: movimiento, colisiones, entradas y animación detallada con límite de entidades.

B: NPC de ciudad: horarios, trabajo, consumo y rutas por eventos/intervalos, sin pathfinding cada frame.

C: población nacional: agregados por ciudad/sector (empleo, demanda, movilidad, stock), scheduler por eventos y lotes. NPC agregado se materializa cuando es relevante. Misma semilla/versión reproduce resultados.

NPC visibles pueden caminar, entrar a edificios, comprar, trabajar y volver a casa. Fuera de cámara se simulan por agenda/estadísticas. No calcular cada habitante del país cada segundo.

## 4. IA estatal

Reglas deterministas, modelos estadísticos simples, optimización con límites, anomalías y simulación de escenarios. No LLM para impuestos, tasas, multas, nóminas o mercado. Cada política tiene inputs/outputs, restricciones, versión, vigencia, explicación, métricas y rollback. No crea CUP sin asiento; no confisca sin regla/evidencia; no multa solo por score; no altera odds por gasto premium. La IA publica eventos de dominio; no controla directamente renderer ni sprites.

## 5. Navegación

Mapa por nodos/tiles transitables; A* o grafo para NPC; cachear rutas y recalcular solo si cambian obstáculos. Red vial separada de peatones. Reservas de puertas/colas para no bloquear accesos. Jitter determinista en horarios. Fallback si NPC queda atrapado, con telemetría y sin teleport visible injustificado.

## 6. Clima oficial

INSMET (https://www.insmet.cu/) es fuente primaria a investigar; no asumir API pública estable ni permiso de reutilización. Adaptador guarda fuente, estación, observación/pronóstico, timestamp, provincia, calidad y TTL. Modos automático (dato oficial fresco), simulado (estacional/determinista) y manual (override con autor, motivo y vigencia). Si vence TTL, no mostrar como tiempo actual; usar simulación etiquetada. Al principio la lluvia afecta ambientación, charcos y rutinas leves, no salud/economía.

## 7. Tiempo y scheduler

UTC interno; presentación America/Havana. Scheduler durable, idempotente, eventos versionados, recuperación tras reinicio, procesamiento por lotes y límites de progreso offline. No tick por personaje cada segundo.

## 8. Rendimiento

Medir FPS/frame-time, memoria, descarga, primera carga, sprites visibles, NPC activos, coste pathfinding, latencia/reconexión y datos. Usar chunks, atlas, batching, culling, pooling, animaciones compartidas, límites de partículas/filtros, snapshots reducidos y caché versionada. Evitar blur global por frame.

## 9. Aceptación

Servidor valida posición/transacciones; políticas reproducibles; NPC no bloquean ni saturan; clima por provincia muestra fuente/fecha/estado; fallback no presenta datos obsoletos; scheduler recupera sin duplicar pagos/recompensas; el benchmark de aceptación Phaser documenta escena, assets, configuración y hardware.


## 10. Modelo detallado y remisión canónica

El documento 32 desarrolla la arquitectura de servidor y los tres niveles de NPC. Regla obligatoria: el cliente dibuja y transmite intenciones; el servidor valida el estado y ejecuta las reglas; la población fuera de cámara se simula por eventos/lotes y agregados, nunca por un tick costoso por individuo a cada frame.

La IA estatal se divide en controladores deterministas para economía/tesorería, electricidad, abastecimiento, movilidad, misiones/eventos y supervisión. Un modelo generativo, si se usa, solo propone texto de ambientación filtrado y aprobado; nunca tiene autoridad monetaria, electoral, contractual o sancionadora.

La electricidad se describe en documento 30: generación regional, subestaciones, circuitos por barrio y medidores de hogar. Las fachadas residenciales e interiores privados se describen en el mismo documento. No desarrollar un motor gráfico propio.

## 11. NPC, economía nacional e IA de gestión ampliados — NC-084/088

Los tres niveles existentes son requisito de fundación:
- **Local:** NPC visibles con agenda, roles, trabajo, compra, conversación, desplazamiento y estados sencillos.
- **Ciudad:** NPC/negocios no visibles que avanzan por eventos e intervalos; se materializa detalle cuando hay interacción.
- **Nacional:** cohortes de hogares, trabajadores, consumidores, empresas y perfiles socioeconómicos por región/sector; generan demanda, empleo, ahorro y consumo sin simular cada persona por frame.

La simulación es coherente entre escalas. Al materializar un NPC desde una cohorte, identidad/procedencia y estado agregado se reconcilian; no se duplican ingresos, necesidades, compras o empleo.

Los controladores estatales deterministas cubren producción, abastecimiento, energía, transporte, mercados, Tesorería, eventos y supervisión. No escriben tablas o libros directamente: emiten comandos/eventos que ejecutan servicios transaccionales autorizados. Cada decisión registra inputs, versión, motivo, resultado y rollback.

Un LLM opcional solo redacta texto no vinculante. No decide precios, stock, salario, producción, contrato, empleo, sanción, dinero ni política. Doc 56 define economía/población y doc 57 el orden de implementación.

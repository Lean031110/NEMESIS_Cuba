# Mundo persistente: tiempo continuo, movimiento por destino, proximidad y cámara

> **Estado de implementación al 2026-12-28:** NC-101/NC-102 están integradas en `main` mediante `0032_continuous_world_clock.sql`; NC-103/NC-105 están integradas mediante `0031_player_destination_route.sql` y la entrega #110. Estos contratos ya no deben etiquetarse como pendientes de implementación en `main`. NC-104 conserva su propio estado de implementación/validación en [CURRENT_STATUS](../status/CURRENT_STATUS.md). La proyección isométrica 2.5D se define en VIS-002 y es exclusivamente de renderizado: no cambia las coordenadas lógicas ortogonales ni los contratos de este documento.

**Estado:** CANÓNICO · DECISIONES APROBADAS · IMPLEMENTACIÓN PENDIENTE  
**Aprobación:** propietario, 2026-12-12  
**Ámbito:** reloj mundial, vida/siesta, movimiento del jugador, interacción espacial y cámara Phaser 4.

Este documento reúne NC-101 a NC-105. Prevalece sobre código, prototipos, contratos y ejemplos antiguos que permitan pausar el mundo, congelen el tiempo personal durante la siesta o describan el movimiento como una secuencia de botones direccionales. La aprobación de este documento no afirma que las capacidades ya estén implementadas.

## 1. Decisiones no negociables

| ID | Decisión aprobada | Consecuencia |
|---|---|---|
| NC-101 | El reloj del mundo avanza continuamente a escala 1:1 con el tiempo real del servidor. Nunca se pausa, ni global ni individualmente. | Retirar pausa/reanudación y compensaciones de tiempo personal. El tiempo transcurre durante desconexiones, mantenimiento, siesta y ausencia de jugadores. |
| NC-102 | La siesta es una actividad del personaje de 30 segundos reales, no una operación de reloj. | El mundo, el calendario y las necesidades siguen avanzando. La recuperación se aplica una sola vez al completar. |
| NC-103 | El control principal es movimiento por destino: tocar/clicar terreno caminable. | Sin cruceta ni joystick virtual. Los botones visibles se reservan para teléfono, navegación, paneles y acciones de interfaz. |
| NC-104 | La interacción se habilita por proximidad. | NPC, puertas, edificios, comercios y objetos muestran acciones contextuales al acercarse. Acercarse no ejecuta automáticamente una compra o acción irreversible. |
| NC-105 | La cámara tiene modo seguimiento y modo libre, con zoom gradual. | El jugador cambia de modo, desplaza la cámara libre y acerca/aleja. El LOD visual puede variar sin alterar reglas del servidor. |

### Precedencia

1. Estas decisiones y este documento.
2. Documentos canónicos relacionados, especialmente 07, 14, 16, 39, 47, 70, 71 y 73.
3. Contratos de API vigentes y código verificado.
4. Documentos históricos, ejemplos y prototipos.

Si el código o la documentación contradicen estas decisiones, el agente corrige ambos y añade regresiones. No conserva una pausa “por si acaso”, un modo de desarrollo capaz de activarla en producción ni una segunda línea temporal para el jugador.

## 2. Reloj mundial continuo

### 2.1 Fuente y fórmula

- La única autoridad temporal es el servidor. Los instantes se persisten en UTC y la interfaz presenta el calendario usando America/Havana/tzdata IANA.
- Escala: un segundo real = un segundo de mundo. El navegador, el reloj local, el estado de pestaña y la conexión no son fuentes autoritativas.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:cf279287b5befc3273b1067ceb6a4e874460abb8b42a9c152c5c4538ae9ac0a8 -->

- Mantener anclas estables de mundo y servidor. Bajo bloqueo de la fila por mundo, calcular `candidato = epochMs + max(0, serverNowMs - lastRealMs)` y `worldTimeMs = max(maximoPublicadoMs, candidato)`. Persistir el máximo en almacenamiento durable y confirmar antes de responder, emitir eventos o entregar tiempo a otro proceso. Serializar también lecturas que puedan adelantar el máximo. Si falla el commit no publicar la muestra. No reanclar en una corrección hacia atrás: se conserva el máximo hasta que el reloj lo alcance, sin contar dos veces la recuperación. Una instancia nueva recupera ese máximo; una réplica retrasada no sirve lecturas autoritativas. Descartar mensajes antiguos por versión en el cliente.
- Scheduler: usar el origen y paso persistidos de cada `runtime_world`, nunca el ancla de `game_world_clock` ni un cociente Unix absoluto. El worker actual recibe `nowMs` del servidor; en la transición usará el instante mundial confirmado en la misma escala UTC. Si es anterior al origen, conservar el cursor. En otro caso `objetivo = floor((instanteMs - runtime_world.epoch_ms) / runtime_world.tick_ms)`. Avanzar solo si supera el tick persistido, por lotes. `WORLD_EPOCH_MS` solo inicializa mundos nuevos. El campo `tick` absoluto de la API histórica no es ese cursor; versionar cualquier cambio de semántica.

<!-- /coderabbit-ai-generated:v1 -->
- Tras reinicio, cambio de instancia o caída, el reloj incluye todo el tiempo real transcurrido. El scheduler puede ponerse al día por lotes durables; nunca congela el reloj para alcanzar el presente.
- Los tests pueden inyectar un reloj controlado, pero no debe existir una palanca de pausa o aceleración temporal en producción.

### 2.2 Prohibición absoluta

No existe pausa para administradores, operadores, moderadores, agentes o jugadores. Cerrar navegador, perder conexión, cerrar sesión, suspender el teléfono, dejar una pestaña en segundo plano, entrar en siesta, abrir una conversación, comprar, mostrar una pantalla de carga o activar cámara libre nunca pausa el mundo. El mantenimiento puede bloquear nuevas conexiones o mutaciones y mostrar una pantalla informativa, pero reloj y procesos temporales continúan.

No se reemplaza la pausa global por pausas selectivas de NPC, economía, calendario o jugadores. Todos los subsistemas usan el mismo tiempo mundial. Los tests controlan el reloj mediante dependencias inyectadas; no mediante un flag productivo.

Retirar métodos pauseClock/resumeClock, endpoints administrativos de pausa/reanudación, permisos, acciones de UI, mensajes “Pausado” y lógica de runtime que los consuma. Ningún endpoint administrativo puede detener el reloj. Si un campo antiguo se conserva temporalmente por compatibilidad, solo puede valer false, debe marcarse obsoleto y nunca controlar lógica.

### 2.3 Migración de estado antiguo

El esquema histórico tiene paused_at_ms y pause_reason. Migración segura:

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:679bbe63e23bb13bf3c7c222d77a3d42b5f0637b97f7626cddb2ab4d1ef613ce -->

1. Inventariar API, workers, tareas administrativas, autoescalado y otros escritores. Tomar copia y ensayar restauración. Preparar una migración aditiva y contigua y el binario sin pausa. No modificar migraciones aplicadas.
2. Abrir mantenimiento **antes** de tocar filas. Cerrar tráfico, impedir reinicios, detener y drenar escritores y transacciones, bloquear el acceso del rol antiguo a la base y verificar que no queden sesiones ni transacciones preparadas. Mantener el bloqueo durante todo el corte; si no se puede demostrar exclusión, abortar. Un bloqueo de fila por sí solo no evita escrituras posteriores.
3. En una transacción bloquear filas, guardar anclas e historial y validar pausas abiertas. Conservar `epoch_ms` y `last_real_ms` incluso en pausadas, cerrar el historial abierto en el corte sin descontar ese intervalo, limpiar marcadores, inicializar el máximo con la fórmula anterior y el mayor instante confirmado recuperable. Si faltan evidencias para reconstruirlo, detener el corte y reconciliar. Impedir por restricción nuevas pausas. Registrar versión y filas afectadas; repetir el migrador no vuelve a liquidar intervalos.
4. Arrancar solo binarios nuevos con otro rol. Verificar continuidad, siestas, cursor y rechazo de escrituras antiguas antes de reabrir. Si falla, mantener aislamiento y reparar hacia delante; para restaurar la copia, reconciliar primero el máximo alcanzado. No reactivar procesos incompatibles. Retirar columnas en otra entrega cuando no existan consumidores.
5. Ensayar instalación vacía y actualización poblada: anclas 1000/1000, publicar 1200, reiniciar a 1100, esperar 1200 y luego 1300 al llegar a 1300. Simular dos escritores, caída antes del commit, pausa abierta y reintento tras el corte. Con origen 1767225600000 y paso 60000, el instante origen + 300000 corresponde al tick 5. Estas son condiciones de aceptación, no evidencia de que el reloj de juego ya las cumpla.

<!-- /coderabbit-ai-generated:v1 -->

No eliminar ni resetear personajes, posiciones, inventarios, NPC, trabajos, eventos, cuentas ni saldos.

## 3. Siesta y tiempo del personaje

La siesta de 30 segundos reales es una actividad breve, no una excepción al reloj:

- startedAtMs y endsAtMs se basan en tiempo autoritativo del servidor; duración 30 000 ms reales.
- Durante la siesta el personaje está en estado resting: no camina ni inicia acciones incompatibles. La cancelación, si existe, debe ser una regla explícita y probada.
- Reloj mundial, NPC, negocios, horarios, calendario, scheduler y jugadores siguen activos.
- Las necesidades pasivas se calculan con el tiempo real transcurrido, incluso durante la siesta. La recuperación configurada se aplica una sola vez al completarla; no se congela hambre, saciedad ni hora personal.
- Recuperación, enfriamiento y límites pertenecen al balance y registro de parámetros 44. No elevar un valor de laboratorio (por ejemplo, 25 puntos en código actual) a regla productiva sin confirmar procedencia.
- Si el jugador se desconecta, el servidor determina el fin usando tiempo real. La recuperación se aplica como máximo una vez aunque API, worker o proceso se reinicien.
- Todos los personajes observan el tiempo mundial vigente. No se resta una ventana de sueño, timeOffsetMs ni siestaWorldStartMs.

Retirar progresivamente lógica y persistencia cuyo propósito sea congelar hora personal o descontar tiempo de siesta (incluida la forma antigua de characterWorldTimeAt, timeOffsetMs y siestaWorldStartMs). Conservar datos históricos solo el tiempo imprescindible para migrar; no usarlos para producir una segunda hora.

## 4. Movimiento del jugador por destino

### 4.1 Entrada principal

El jugador señala dónde quiere ir tocando/clicando una superficie caminable. El personaje camina mediante una ruta transitable.

**Teléfono:** toque breve sobre suelo caminable fija el destino; otro toque durante el recorrido cambia la ruta. No hay cruceta ni joystick. En modo cámara libre, un arrastre se distingue del toque mediante un umbral de gesto probado. Pellizcar cambia zoom y nunca camina.

**PC:** clic izquierdo sobre terreno caminable fija/cambia el destino; rueda del ratón cambia zoom. En cámara libre se arrastra con un gesto que no interfiera con el clic (por ejemplo, botón central o tecla modificadora + clic izquierdo). WASD/flechas pueden conservarse como alternativa accesible sobre el mismo controlador, no como control principal ni con botones visuales.

Los botones en pantalla se reservan a teléfono, navegación entre apps, paneles, ajustes, mensajes contextuales y confirmaciones. Ningún evento iniciado dentro de HUD, teléfono, panel, diálogo o control HTML se convierte en destino.

### 4.2 Destino, ruta y autoridad

- Tocar/clicar no teletransporta: crea una intención de destino.
- El cliente convierte coordenadas de pantalla a coordenadas del mundo usando la cámara y el zoom actuales. Nunca confunde píxeles del canvas con coordenadas del mapa.
- El destino debe estar en una superficie realmente caminable. Un punto en edificio, agua, fuera del mapa o en obstáculo se rechaza o se asocia solo a un punto de aproximación válido y visible; nunca se mueve silenciosamente al otro lado de una pared.
- El servidor valida identidad, mundo, versión, secuencia/idempotencia, zona, geometría, destino, huella física, ruta completa, velocidad y tiempo. El cliente no envía velocidad, tiempo transcurrido ni posición final como hecho consumado.
- El servidor calcula o valida la ruta canónica. El cliente puede previsualizarla, pero no decide qué ruta es válida.
- La posición y la llegada confirmadas pertenecen al servidor. La interpolación/predicción del cliente es presentación temporal: no confirma colisiones, llegada, presencia ni acciones económicas.
- No emitir HTTP por frame ni por píxel. Persistir una intención/ruta con ID estable y derivar progreso del tiempo del servidor o de ticks durables idempotentes. Elegir estrategia con pruebas de reinicio, reconexión y concurrencia.
- La ruta/progreso sobreviven recarga y reinicio. Cambiar destino sustituye la ruta anterior de forma atómica; dos rutas no avanzan simultáneamente.
- Usar coordenadas enteras y parámetros versionados. Velocidades, celda, tolerancias, radios y límites sintéticos permanecen TEST_ONLY hasta aprobarse en registro 44.
- Conservar versión optimista, idempotencia, aislamiento por mundo/personaje y reconciliación P2. Evolucionar/versionar el contrato HTTP; no fingir que la API cardinal actual acepta destinos.

### 4.3 Pathfinding y colisiones

- Reutilizar y evolucionar findPath() del dominio; no copiar otro A* dentro de Phaser.
- Usar geometría/navmesh determinista compartida por servidor y renderizador.
- Respetar huella completa, límites, edificios, muros, agua y superficies no transitables.
- Si se admite diagonal, normalizar velocidad y evitar cortar esquinas.
- Si cambia geometría o una puerta deja de ser transitable, el servidor detiene o recalcula de forma segura.
- NPC/jugadores no son paredes permanentes por accidente. La evitación dinámica entre actores será una capa separada, acotada y probada.
- Sin camino: informar y conservar la última posición confirmada.

### 4.4 Conectividad

La UI distingue orden enviada, ruta aceptada, posición confirmada, llegada, bloqueo, reconexión y rechazo. Sin conexión no se da por realizado el movimiento. La caché puede conservar la última lectura y mostrar que la orden no está confirmada; al reconectar se resincroniza con idempotencia.

## 5. Interacción por proximidad

La interacción normal nace al acercarse, no al hacer clic directamente en sprite/edificio.

- Cada objetivo tiene ID estable, punto de aproximación, radio, categoría y acciones permitidas. Reutilizar FIRST_NEIGHBORHOOD.places e interactionPoints.
- Al entrar al radio válido aparece una sugerencia contextual con nombre y acciones: hablar, visitar, abrir, comprar, consultar o entrar.
- Proximidad habilita la acción; no la ejecuta. Comprar, vender, transferir, entrar a propiedad privada y otras mutaciones requieren acción explícita y validación de servidor.
- La tarjeta contextual puede tener botón porque es interfaz; no es un control permanente de movimiento.
- En PC puede ofrecerse E/Enter como atajo. En móvil se toca la acción contextual.
- Al salir del radio se oculta el contexto. Usar histéresis configurable para evitar parpadeo, con parámetros registrados.
- Si varios objetivos se solapan, priorizar por distancia y regla estable; si el empate es relevante, presentar selector compacto.
- El cliente puede anticipar el prompt; el servidor siempre revalida posición autoritativa, distancia, permisos, horario, disponibilidad, propiedad y estado. No confiar en nearby=true enviado por navegador.
- Puertas/NPC requieren punto caminable de aproximación; un sprite/edificio no es terreno.
- El diálogo NPC no entrega autoridad económica al LLM.
- Tiendas se conectan a contratos existentes: mercado estatal y Revolico son sistemas distintos. Vendedor NPC no crea saldos/inventario. Toda compra usa servicios de economía y recibos existentes; este documento no autoriza ledger paralelo.

## 6. Cámara: seguimiento y libre

La cámara es visualización del cliente; no cambia posición, reloj, colisiones, proximidad, permisos ni simulación.

**Seguimiento (predeterminado):** sigue suavemente al jugador, respeta límites de zona/viewport y evita perderlo. La velocidad y dead zone, si se usa, deben medirse en hardware modesto.

**Libre:** desplaza la vista sin mover al personaje. PC usa gesto de arrastre; teléfono usa un dedo cuando supera umbral. No sale de límites del mapa. Volver a seguimiento recentra suavemente y no cancela ruta.

El modo es preferencia local del dispositivo, no estado mundial.

### 6.1 Zoom

- PC: rueda del ratón.
- Teléfono: pellizco de dos dedos.
- Zoom gradual con límites configurados y transición suave.
- Conversión pantalla↔mundo respeta zoom, scroll, viewport y escala del canvas.
- Mantener nitidez pixel art cuando proceda.
- El zoom solo afecta presentación/área visible; nunca velocidad, radios, alcance de interacción, colisiones ni autoridad.
- Aplicar culling/LOD: al alejarse se pueden ocultar decoraciones pequeñas, etiquetas secundarias, nombres NPC y efectos secundarios; al acercarse reaparecen. No ocultar elementos críticos ni la acción contextual activa.
- LOD no crea/destruye estado ni simula que un NPC dejó de existir. La simulación fuera de cámara depende del sistema NPC/scheduler, nunca del zoom de un cliente.
- Calibrar límites con registro 44 y benchmarks de Android modesto, navegador móvil y PC. No afirmar valores productivos sin evidencia.

### 6.2 Gestos

Toque corto: destino. Arrastre que supera umbral en modo libre: cámara. Pellizco: zoom. UI HTML: no llega a Phaser. Al cambiar orientación/viewport/zoom se recalculan coordenadas; no reutilizar posiciones antiguas.

## 7. Interfaz y responsabilidades

Phaser representa mundo, terreno, edificios, NPC y personaje. React presenta HUD, teléfono, apps, ajustes de cámara, diálogos y tarjetas contextuales. No añadir cruceta, joystick ni panel permanente de movimiento. Abrir el teléfono no pausa reloj/simulación. Limpiar listeners al desmontar y evitar duplicación por React StrictMode. Mantener mobile-first, accesibilidad, contraste, estados de carga/error/desconexión y rendimiento en redes móviles.

## 8. Pruebas de aceptación

**Tiempo**
- Avanza 1:1 durante siesta, logout, cierre de navegador, pestaña oculta, desconexión, reinicio y mantenimiento.
- Servidor detenido N segundos vuelve con N segundos adicionales, sin rebobinar.
- Fila antigua con paused_at_ms se normaliza; se cuenta íntegro el tiempo desde last_real_ms.
- No existe ruta/método ejecutable que pause.
- Siesta expira por tiempo real y recuperación ocurre una sola vez tras reinicio.
- Todos los personajes observan el mismo reloj, sin timeOffsetMs.

**Movimiento**
- Toque y clic en suelo producen la misma intención.
- Clic/toque sobre edificio no atraviesa ni teletransporta.
- Cambio de destino sustituye ruta sin duplicación.
- Probar ruta imposible, borde, obstáculo fino, esquina, diagonal y huella.
- Timeout, reintento, dos sesiones y conflicto no duplican avance.
- Recarga/reinicio/reconexión recuperan destino/progreso determinísticamente.
- No hay solicitudes por frame ni cola obsoleta ilimitada.

**Proximidad**
- Entrada/salida de radio estable; varios candidatos se resuelven determinísticamente.
- No se compra al entrar al radio.
- Servidor rechaza fuera de rango, sin permiso, tienda cerrada o no disponible.
- NPC/puertas/edificios/mercado/vivienda usan contratos de dominio.

**Cámara/dispositivos**
- Seguimiento/libre no mueven al jugador.
- Rueda y pellizco hacen zoom y conservan coordenadas de destino correctas.
- Toque, arrastre y pellizco se distinguen; HUD/teléfono no genera movimiento.
- Límites y LOD se verifican.
- E2E en viewports de CI y prueba manual en dispositivo táctil real modesto. Chromium no sustituye hardware real.
- Medir FPS, memoria, latencia, solicitudes/minuto y tamaño de assets.

## 9. Orden de implementación

1. Auditar y retirar pausa/offsets; migrar datos y rehacer pruebas temporales.
2. Versionar contrato de destino, pathfinding compartido, ruta durable y progreso basado en tiempo de servidor.
3. Implementar toque/clic y distinción de gestos; retirar botones direccionales.
4. Implementar proximidad, radios/histéresis, puntos de aproximación y validación servidor.
5. Implementar seguimiento/libre, arrastre, zoom, límites, conversión pantalla-mundo y LOD.
6. Integrar teléfono/HUD/NPC/establecimientos/economía existente; accesibilidad, E2E y dispositivo real.
7. Revisión adversarial: pausas residuales, teletransporte, desincronización, spam, acciones fuera de radio y reinicios.

## 10. Estado real al aprobar

Se conserva: AuthoritativeMovementClient, servidor autoritativo, versión optimista, idempotencia, persistencia P2; findPath() y geometría compartida; FIRST_NEIGHBORHOOD.places, interactionPoints y renderizador; NPC server-authoritative, inventario, EconomyService, mercado estatal y Revolico.

**Estado al 2026-12-29 (`main@d1a0ccd5`):** implementados el reloj continuo y la siesta como actividad (`0032`, #114), el movimiento por destino (`0031`, #110), la cámara con seguimiento/zoom (#110) y la barrera de entrada a interiores corregida (#155). Siguen pendientes: sistema de proximidad completo (NC-104), prueba física en dispositivo táctil, medición de rendimiento y la proyección isométrica VIS-002 (solo renderizado). La zona/velocidad P2 permanecen TEST_ONLY.

**SPECIFIED no equivale a IMPLEMENTED, VERIFIED ni APPROVED_FOR_RELEASE.** Solo cambiar el estado con código localizado, pruebas reproducibles y evidencia del commit/PR.

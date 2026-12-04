# 03 — Arquitectura técnica propuesta

## 1. Objetivo

Separar presentación, simulación, persistencia y operación. El mundo debe ser determinista donde sea posible, reproducible en pruebas y autoritativo en el servidor. El renderizador solo muestra estado y envía intenciones.

## 2. Arquitectura lógica

```text
Navegador móvil/PC
  ├─ Portal público (noticias, FAQ, estado, registro)
  ├─ Interfaz React (teléfono, paneles, accesibilidad)
  └─ Cliente de mundo (Phaser 4 + TypeScript, 2D oblicuo 3/4)
              │ HTTPS / WebSocket
              ▼
        API Gateway / Backend
              │
      Host modular de dominios
  ├─ Identidad y personajes
  ├─ Mundo, mapas y transporte
  ├─ Reloj y scheduler
  ├─ Libro mayor / banco / tesorería
  ├─ Empleo / necesidades / vivienda
  ├─ Negocios / mercado / inversiones
  ├─ Estado inteligente / ley
  ├─ Comunidad / amistades / grupos / salas / fiestas
  ├─ Misiones / eventos / encuestas / elecciones
  ├─ Audio / radio / derechos de catálogo
  └─ Noticias / rankings / administración
              │
       Motor de simulación headless
              │
   PostgreSQL + cola/outbox + artefactos
              │
   caché/pub-sub opcional cuando haga falta
```

## 3. Stack aprobado para la primera implementación (NC-068 y NC-069)

| Capa | Candidato | Qué debe probarse |
|---|---|---|
| Lenguaje principal | TypeScript | Madurez, tipado, herramientas y contratación |
| Portal/UI | React + Vite o alternativa SSR | SEO, carga móvil, accesibilidad y tamaño |
| Mundo 2D | Phaser 4 + TypeScript | Benchmark de aceptación en Android modesto y navegador; peso, memoria, accesibilidad, consumo y mantenimiento |
| Backend | Node.js LTS + TypeScript + Fastify | API HTTP/WebSocket, modularidad, observabilidad y coste |
| Persistencia | PostgreSQL con migraciones SQL versionadas | Transacciones, restricciones, índices, backups y recuperación |
| Scheduler | Cola durable respaldada por PostgreSQL | Reintentos, idempotencia, retención y recuperación |
| Tiempo real | WebSocket con reconexión y fallback HTTP | Redes móviles, latencia y coste |
| Cache/pub-sub | Valkey u opción compatible, solo si se justifica | Licencia actual, memoria y operación |
| Mapas | Vector tiles/GeoJSON de fuentes licenciadas | Calidad de límites, atribución, uso offline y peso |
| Infraestructura | Docker/Compose inicialmente | Coste de VPS, backups, monitoreo y rolling deployments |

Decisión de motor: Phaser 4 + TypeScript es el objetivo de producción para el cliente web, porque el producto es navegador/PWA mobile-first. Godot 4 y Defold quedan descartados para la primera implementación. El rendimiento real en móviles modestos continúa siendo un gate de aceptación; no es permiso para iniciar tres prototipos en paralelo. Fijar versiones estables exactas en el primer lockfile y revisarlas con Dependabot/Renovate y CI.

## 4. Motor propio vs reutilización

Construir desde cero:
- Reglas de vida y progreso.
- Modelo de tiempo y scheduler.
- Economía, banco, tesorería y mercados.
- IA determinista de gestión estatal.
- Viajes, asignación de parcelas, servicios y eventos.
- Simulación de NPC y generador de escenarios.
- Contratos de dominio y reglas de consistencia.

Reutilizar bibliotecas maduras:
- Renderizador, UI, router, HTTP/WebSocket.
- PostgreSQL, drivers, migraciones, validación de esquemas.
- Autenticación estándar, hashing de contraseñas y criptografía.
- Observabilidad, logging, métricas, backups y despliegue.
- GIS, formatos y parsers geográficos.
- Pruebas, análisis estático y CI.

“Motor hecho desde cero” no significa reimplementar TLS, un motor gráfico, TCP, SQL, hashing o protocolos de red. Eso aumentaría riesgo y no aporta identidad al juego.

## 5. Monolito modular primero

El primer despliegue debe ser un monolito modular con límites de dominio y interfaces estrictas. Separar en microservicios solo cuando métricas de CPU, memoria, despliegue, aislamiento o escala lo justifiquen. Cada módulo puede vivir como paquete interno con su propia API y pruebas; no significa que cada función deba tener un servidor independiente.

La lógica del juego debe poder ejecutarse como librería headless y en pruebas deterministas sin navegador.

## 6. Modelo de autoridad

- Cliente: muestra información, solicita acciones y mantiene caché visual.
- API: autentica, valida intención y aplica permisos.
- Motor: calcula la consecuencia usando estado actual y reglas versionadas.
- Base de datos: guarda hechos y movimientos confirmados.
- Worker: ejecuta tareas programadas e idempotentes.
- Telemetría: observa, pero no cambia directamente la economía.

Toda acción sensible pasa por validación server-side y transacción atómica. El cliente no puede elegir el saldo resultante ni el precio final.

## 7. Eventos y persistencia

Usar un outbox transaccional: el cambio de estado y el evento a publicar se confirman en la misma transacción. Los consumidores usan claves idempotentes y registran offsets/estado de procesamiento. Eventos con esquema versionado y política de compatibilidad.

El libro contable y los contratos son fuentes persistentes de verdad. Los cachés y vistas materializadas se reconstruyen a partir de datos de origen.

## 8. Infraestructura por presupuesto

- Desarrollo: entorno local con contenedores y datos de prueba.
- Alpha: una VPS pequeña puede alojar backend + base de datos, pero no ofrece garantía real de cero interrupciones.
- Producción con objetivo de continuidad: al menos dos instancias de aplicación detrás de proxy/balanceador, base de datos con respaldo y recuperación comprobada, tareas durables, despliegues rolling/blue-green y monitoreo.
- Evitar Kubernetes al inicio salvo que una prueba demuestre su necesidad; el coste operativo puede superar sus ventajas en un proyecto pequeño.
- Separar assets estáticos del proceso de simulación; cachear y comprimir para conexiones móviles.


## 9. Resiliencia del cliente y medios

El cliente debe implementar estados BOOT, COMPATIBILITY, ASSETS, AUTH, CONNECT, SYNC, READY, DEGRADED, MAINTENANCE y FATAL, con pantallas descritas en docs/ux/39. WebSocket usa reconexión con backoff/jitter y fallback HTTP de lectura; operaciones críticas nunca se confirman desde caché. Los errores se notifican como incidentes saneados al Dashboard.

El audio no se transmite a través del proceso de simulación. Los efectos y música local usan assets empaquetados/cacheados; la radio futura envía metadatos de estación y playlist, mientras el cliente descarga pistas desde CDN/R2 según docs/audio/38.

## 10. Hosting web y staging

El portal y cliente React/Phaser estáticos se despliegan en Cloudflare Pages con GitHub integration y previews por PR. El backend persistente, PostgreSQL, scheduler y WebSocket se alojan aparte. La conexión solo se configura en el repositorio privado independiente y requiere autorización del propietario. El proyecto no se despliega hasta existir repositorio de juego independiente, aplicación construible, backend de staging y secretos separados.

## 11. Instituciones bancarias

Némesis Bank es el banco comercial de los jugadores. Banco Central Némesis (BCN) gestiona política monetaria, reservas y supervisión. Tesorería del Estado administra impuestos y presupuesto. No son sinónimos; véanse docs/04 y docs/economy/37.

## 12. Motores headless y simulación híbrida — NC-087

La lógica de dominio se implementa como motores headless que no dependen de Phaser, React ni navegador. El cliente visual consume APIs y eventos; no tiene autoridad económica ni simula la población nacional.

Los motores mínimos incluyen reloj/scheduler/eventos; persistencia/replay; identidad y permisos; ledger; catálogo/inventario/almacenes; producción y empresas; hogares/empleo/consumo; mercados/precios; logística/transporte; comercio exterior; energía/clima; NPC/agenda; movimiento/mundo; vivienda/necesidades; misiones/eventos/progresión; social y administración.

Se integran por contratos versionados, transacciones y outbox/inbox. Población nacional por cohortes/lotes; NPC cercanos con detalle limitado. Esta prioridad supersede secuencias anteriores que coloquen la UI completa antes de motores económicos y NPC. Véanse docs 48, 56 y 57.

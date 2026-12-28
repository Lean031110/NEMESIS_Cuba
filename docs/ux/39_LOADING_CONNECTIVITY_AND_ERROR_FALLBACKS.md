# 39 — Pantallas de carga, conectividad, errores y recuperación del cliente

Estado: requisito transversal para portal, PWA, juego y teléfono.

## 1. Principio

Nunca dejar al jugador mirando una pantalla congelada o un spinner sin explicación. Toda fase de inicio, sincronización, pérdida de conexión, error y actualización debe tener estado, mensaje, acción posible y salida segura.

## 2. Secuencia de arranque

Estados sugeridos:
1. BOOT: cargar shell, configuración y versión.
2. COMPATIBILITY: comprobar versión mínima de cliente y APIs.
3. ASSETS: cargar recursos críticos de la región; resto bajo demanda.
4. AUTH: restaurar sesión de forma segura o pedir login.
5. CONNECT: establecer HTTPS/WebSocket.
6. SYNC: descargar snapshot y eventos desde cursor confirmado.
7. READY: habilitar acciones.
8. DEGRADED: acceso de lectura/caché en red inestable.
9. MAINTENANCE: mantenimiento o actualización obligatoria.
10. FATAL: error que impide continuar con diagnóstico.

Mostrar progreso por etapas, nombre de etapa y ayuda breve. No fingir un porcentaje exacto si no se puede medir; usar progreso indeterminado con texto específico. Si la carga tarda más de umbral, mostrar “La conexión está lenta” y opciones seguras.

## 3. Pantallas de carga

- Splash breve con marca y versión.
- Pantalla de entrada/carga del distrito con arte ligero y mensaje útil.
- Progreso de assets: descargados, pendientes y tamaño aproximado cuando esté disponible.
- Sincronización: “Recuperando tu última sesión”.
- Viaje: pantalla/ruta dedicada con salida, destino y tiempo.
- Interior: transición rápida con skeleton/placeholder en vez de bloquear todo el cliente.

La descarga inicial prioriza interfaz, sprites esenciales y primer distrito; el resto se solicita por chunks. Permitir reintentar un asset o saltar contenido no esencial. Evitar videos pesados de inicio.

### 3.1 Composición visual de entrada por etapas

La pantalla puede adoptar una composición narrativa compacta: marca y versión; avatar del personaje, saludo y contexto territorial cuando la sesión y el personaje ya estén confirmados; panel central con las etapas; progreso; y una tarjeta inferior de consejo/contexto. Antes de tener datos personales se muestra un avatar neutro y no se inventan nombre, categoría ni ubicación.

El panel de etapas representa la máquina de estados real del §2 (BOOT, COMPATIBILITY, ASSETS, AUTH, CONNECT, SYNC, READY y los estados de excepción):
- Una etapa terminada solo recibe check cuando su operación concluyó de verdad.
- La etapa en curso se destaca con una etiqueta comprensible y un mensaje específico.
- Las etapas posteriores permanecen pendientes; no se adelantan por animación ni temporizador local.
- El progreso numérico solo aparece si se puede medir. En caso contrario se usa una barra indeterminada acompañada del nombre de fase.
- Un error, timeout o mantenimiento sustituye el estado de carga por la vista de recuperación apropiada; nunca se deja una lista congelada sin salida.

La tarjeta «¿Sabías que…?» puede rotar consejos breves de la Academia/manuales, controles o sistemas activos. El contenido debe ser correcto para la versión actual, no revelar datos personales y no anunciar funciones futuras como disponibles. El consejo puede seleccionarse de forma determinista por versión/usuario para evitar parpadeo durante reintentos.

El mensaje final debe describir el estado comprobado. No prometer que la partida está guardada hasta recibir confirmación de persistencia; no mostrar «Conectado» antes del handshake real; no dar por cargado un distrito antes de completar su preparación. Esta composición complementa, pero no sustituye, los estados técnicos ni las acciones de reintento del documento.

## 4. Pérdida de conexión

Cuando WebSocket cae:
- marcar estado “Reconectando” de forma visible;
- bloquear temporalmente operaciones no confirmables;
- conservar la última vista de lectura con hora de sincronización;
- mantener borradores no sensibles;
- no inventar que el personaje sigue moviéndose si no hay autoridad del servidor;
- iniciar reconexión con backoff exponencial y jitter, por ejemplo 1, 2, 4, 8, 16 segundos con tope configurable;
- alternar fallback HTTP/polling de baja frecuencia cuando proceda;
- detener reintentos si la sesión expiró, hay actualización obligatoria o el usuario cierra sesión;
- mostrar botón Reintentar y código de estado.

Al reconectar se autentica, envía último cursor de eventos, solicita snapshot/delta, resuelve divergencias y confirma operaciones idempotentes. No reejecutar dos veces un pago, compra, venta, movimiento de propiedad o mensaje.

## 5. Clases de error y pantallas

- Red desconectada/timeout: Reintentar, modo lectura, volver al inicio.
- HTTP 401/403: sesión expirada o permiso insuficiente; reautenticar o mostrar motivo.
- HTTP 409: estado cambió; refrescar snapshot y pedir reconfirmación.
- HTTP 429: demasiadas solicitudes; respetar Retry-After y no repetir en bucle.
- HTTP 5xx: servicio temporalmente indisponible; mostrar ID de incidente.
- API incompatible: actualización requerida, descargar nueva versión.
- Asset corrupto: limpiar solo caché de ese asset y volver a descargar.
- Error fatal de escena: volver al distrito anterior o inicio seguro y enviar informe saneado.
- Mantenimiento: horario, sistemas afectados y estado público.

Cada pantalla ofrece “Copiar código del error”, “Reportar problema” y “Volver a un lugar seguro”. No exponer stack completo al jugador; el Dashboard recibe los detalles saneados según documento 33.

## 6. Límites de acciones en modo degradado

Permitido: leer cache marcada, consultar manuales, editar ajustes locales y redactar borradores. Bloqueado: CUP/NEM/CUP-R, transferencias, ventas, compras, contratos, alquileres, votos, recompensas, entrega de remesa, publicación monetizada, sanciones y llegada/viaje confirmado. Una acción solo pasa a Confirmada tras respuesta del servidor.

## 7. Actualizaciones y compatibilidad

El cliente incluye client_version y schema_version. El servidor indica versión mínima y ventana de compatibilidad. Si se exige actualización, guardar borradores seguros, mostrar notas de versión y bloquear solo operaciones incompatibles. No borrar caché total automáticamente ni perder preferencias. Rollback del cliente y API debe conservar contratos durante la ventana definida.

## 8. Aceptación

- Ninguna operación económica se confirma offline.
- El cliente muestra la causa o categoría y un código de incidente.
- Reconexión no duplica mensajes ni movimientos.
- Reintentos tienen backoff y límites.
- No se queda en carga infinita sin salida.
- Se prueban pérdida de red durante login, carga, viaje, compra, chat, guardado y cambio de versión.

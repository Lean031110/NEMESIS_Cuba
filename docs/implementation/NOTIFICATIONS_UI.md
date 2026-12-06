# Sistema visual de notificaciones

**Estado:** IMPLEMENTED en `feature/web-visual-notifications`; pendiente de revisión y fusión de la PR Draft.

## Alcance

Esta microtarea entrega una bandeja temporal reutilizable para el cliente web. Soporta `SUCCESS`, `INFO`, `WARNING` y `ERROR`; muestra título y mensaje; apila varias entradas; permite cierre manual; expira automáticamente; y ofrece deduplicación opcional mediante `dedupeKey`.

La bandeja es solo de presentación en memoria. No confirma operaciones de economía, no escribe en el servidor y no sustituye la bandeja persistente de 24 horas definida en el diseño. Esa persistencia requiere el contrato de servidor y queda fuera de esta microtarea.

El ciclo de vida es seguro ante actualizaciones y desmontaje: reemplazar una notificación deduplicada cancela su temporizador anterior y un callback antiguo no puede retirar la versión vigente. Los identificadores se hacen únicos incluso si el generador configurado colisiona. `clear()` y `dispose()` cancelan todos los temporizadores; el proveedor libera únicamente el almacén que creó internamente y no destruye uno recibido por la propiedad `store`.

Las duraciones no finitas, negativas o cero usan el fallback seguro (5 segundos por defecto). Las duraciones positivas se redondean hacia arriba y las superiores a 24 horas se limitan a 24 horas, el máximo coherente con la vigencia ordinaria definida para notificaciones. Esto evita timers inválidos o indefinidamente activos sin introducir una duración mínima arbitraria.

## Ubicación

- `apps/web/src/notifications/notificationStore.ts`: modelo, ciclo de vida, expiración y API `notify`.
- `apps/web/src/notifications/NotificationCenter.tsx`: proveedor React, hook y tarjetas accesibles.
- `apps/web/src/notifications/notificationCenter.css`: identidad visual, responsive, foco visible y `prefers-reduced-motion`.
- `apps/web/src/notifications/notificationStore.test.ts`: pruebas unitarias del comportamiento.
- `apps/web/src/main.tsx`: integración del proveedor en el shell web.

## Uso desde otro módulo React

```tsx
import { useNotify } from '../notifications';

function PurchaseAction() {
  const notify = useNotify();

  function onComplete() {
    notify.success('Compra realizada', 'Has comprado el producto correctamente');
  }

  return <button onClick={onComplete}>Comprar</button>;
}
```

Para estados repetidos, por ejemplo reconexión, el módulo puede pasar una clave estable:

```ts
notify.warning('Conexión', 'Reconectando', { dedupeKey: 'connection' });
```

El proveedor ya está montado en `apps/web/src/main.tsx`, por lo que los módulos descendientes solo necesitan `useNotify()`.

## Accesibilidad y responsive

Cada entrada usa texto visible, etiqueta de categoría, `role="status"` y un botón de cierre con nombre accesible. Los colores se acompañan de símbolo y texto; el foco de teclado es visible; la pila se adapta a pantallas estrechas; y la animación se desactiva cuando el sistema solicita reducir movimiento.

## Pruebas y pendiente

La suite de `apps/web` cubre creación y categorías, callback de cierre extraído como el utilizado por la tarjeta, cierre aislado, expiración con fake timers, deduplicación, callbacks obsoletos, limpieza en `dismiss`/`clear`/`dispose`, duraciones inválidas, colisiones de IDs y suscripciones. No se añadió una biblioteca DOM: la rama no tiene `jsdom` ni una herramienta de renderizado React, por lo que el montaje/desmontaje del proveedor queda pendiente de una prueba de componente cuando exista ese entorno.

La integración con eventos del servidor, historial persistente, acciones contextuales y pruebas E2E en móvil requieren que estén disponibles los contratos y el runtime correspondiente. No se implementan aquí para evitar inventar APIs o duplicar la futura bandeja persistente.


## UI-002 — gestión de cola y prioridades

**Estado:** implementada en `feature/ui-002-notification-queue-management`; validada localmente y publicada en la [PR Draft #14](https://github.com/Lean031110/NEMESIS_Cuba/pull/14), con base `feature/web-visual-notifications`. UI-001 permanece intacta como rama base y no se fusiona aquí. GitHub reporta actualmente cero checks remotos para la PR.

El store mantiene una colección única en memoria y la divide en visibles y pendientes. La capacidad predeterminada es de **3 visibles + 50 pendientes**; ambas capacidades se pueden configurar con enteros seguros no negativos. Un valor inválido recupera el fallback predeterminado. La capacidad total efectiva es la suma de ambas y no se aceptan avisos silenciosamente más allá de ella.

Las prioridades son `CRITICAL > HIGH > NORMAL > LOW`. Por defecto, `ERROR` y `WARNING` son `HIGH`, `INFO` es `NORMAL` y `SUCCESS` es `LOW`. La ordenación es descendente por prioridad y FIFO estable dentro de cada prioridad. Un aviso de prioridad superior puede desplazar el aviso de menor prioridad y más antiguo cuando la capacidad total está llena. Si no supera la prioridad mínima existente, se conserva la colección y se incrementa el contador de overflow. El contador expone `total` y `sinceViewed`; `acknowledgeOverflow()` marca lo acumulado como revisado sin generar otra notificación.

`getViewState()` devuelve `visible`, `pending`, `pendingCount`, `overflow` y `capacity`; `getPendingSnapshot()` permite consultar solo la cola. El cierre manual funciona tanto para visibles como para pendientes y la promoción ocurre automáticamente al liberar una ranura. La deduplicación mediante `dedupeKey` es global entre ambas zonas: actualiza el mismo ID y reinicia su temporizador. Los timers de avisos desplazados, cerrados, expirados, limpiados o destruidos se cancelan; las generaciones impiden que callbacks antiguos eliminen una versión vigente. Los IDs se hacen únicos incluso si el generador configurado devuelve colisiones.

La API anterior se conserva:

```ts
notify.success('Título', 'Mensaje');
notify.info('Título', 'Mensaje', { priority: 'NORMAL', dedupeKey: 'estable' });
notify.warning('Título', 'Mensaje');
notify.error('Título', 'Mensaje', { priority: 'CRITICAL' });
```

La interfaz muestra la prioridad como texto, mantiene símbolos y texto de categoría, ofrece un botón accesible para consultar/ocultar pendientes, un indicador de overflow con acción explícita de revisión y mantiene foco visible, responsive móvil y `prefers-reduced-motion`. Los avisos críticos no abren modal ni roban el foco.

### Evidencia de pruebas UI-002

`apps/web/src/notifications/notificationStore.test.ts` contiene 31 pruebas de store (además de las pruebas de versión): defaults y categorías, prioridades y FIFO, capacidad separada, promoción y cierre de pendientes, overflow aceptado/rechazado, deduplicación visible/pendiente, expiración pendiente, ráfagas de 10 y 100, límites inválidos y cero, overflow revisable, IDs únicos, snapshots estables, timers huérfanos, cleanup y `clear()` idempotente. Se usan fake timers de Vitest. El workspace no incluye `jsdom` ni un entorno DOM, por lo que el montaje React/StrictMode queda documentado como pendiente y no se afirma como prueba ejecutada.

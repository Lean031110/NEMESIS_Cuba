# UX-001 — Mundo a pantalla completa, HUD persistente y centro de aplicaciones

**Fecha:** 2026-12-25  
**Estado:** **CANÓNICO · SPECIFIED · PENDIENTE DE IMPLEMENTACIÓN Y VALIDACIÓN VISUAL**  
**Aprobación:** requisitos expresados por el propietario y contrastados con las seis capturas aportadas el 2026-12-25.  
**Auditoría inicial:** `main@387e84aca6fff6a4f9b6764265e5f3fe072abcf5` (corte 2026-12-25; snapshot histórico).  
**Ámbito:** shell de juego, mundo Phaser, HUD, teléfono/centro de aplicaciones, inicio, notificaciones, orientación responsive, carga y dirección artística del cliente.

**Actualización de reconciliación — 2026-12-28:** esta especificación conserva los requisitos de producto aprobados; las secciones de auditoría que citan `main@387e84a` son fotografías del código del 2026-12-25, no el estado actual. El corte actual de `main` es `5231271225940fcfb7a8d44c6303805a67d84cde`; consulta `../status/CURRENT_STATUS.md` antes de afirmar implementación. PR #138 sigue abierta como documentación; PR #122 y #123 están integradas. La fase 2 de interiores sigue fuera de `main` en #155/#141. El documento no declara construido el shell full-screen ni el cambio de escenas.

> Este documento define el resultado visual y funcional que deben implementar los agentes. **No declara que la experiencia esté construida.** Un requisito en estado SPECIFIED no equivale a una función implementada, probada ni desplegada.

## 1. Decisión de producto

La pantalla principal de NÉMESIS CUBA es **el mundo 2D jugable a pantalla completa**. El personaje vive y se mueve dentro de la ciudad; la interfaz informa de su vida sin quitarle al mundo el protagonismo.

El teléfono es **el centro de aplicaciones y administración de la vida virtual**. El nombre «teléfono» identifica su función —reunir los módulos del juego—, no obliga a representar una carcasa física de smartphone. Al abrirlo, ocupa la superficie de juego y muestra sus aplicaciones; al cerrarlo, devuelve al jugador a la misma escena, posición y estado de cámara.

La relación de superficies queda así:

1. **Mundo:** experiencia principal y estado por defecto tras entrar al juego.
2. **HUD:** franja compacta y persistente sobre el mundo; desaparece mientras el centro de aplicaciones está abierto.
3. **Centro de aplicaciones:** espacio de trabajo completo para Inicio, catálogo de apps, carpetas, búsqueda y módulos.
4. **Panel contextual:** aparece solo cuando una interacción espacial o una acción lo necesita; no es otra barra de navegación fija.
5. **Carga y recuperación:** superficie temporal de estado real antes de entrar o al recuperar conexión.

Esta topología sustituye la composición heredada en la que el mundo se presenta como una aplicación dentro del marco estrecho del teléfono. Se conservan y reutilizan los módulos funcionales existentes y sus contratos siempre que sea posible; no se debe reescribir un módulo solo para cambiar su contenedor.

## 2. Reglas de pantalla completa y orientación

### 2.1 Mundo como superficie principal

- La ruta de juego debe ocupar el viewport disponible del navegador: ancho completo y altura dinámica del viewport (`100dvh`, con fallback compatible), incluyendo las áreas seguras del dispositivo.
- El shell de juego no debe heredar el `max-width`, márgenes, encabezado de portal ni carcasa de la antigua vista de teléfono.
- No debe existir desplazamiento vertical de la página exterior durante el juego. El desplazamiento, zoom y navegación de las apps pertenecen a sus superficies internas.
- El canvas Phaser ocupa todo el espacio disponible **debajo del HUD y encima de las áreas de acciones/contexto**, sin una relación fija 3:2 que deje bandas vacías cuando la pantalla sea alta o panorámica.
- Cambiar orientación, redimensionar ventana, abrir/cerrar el teclado virtual o abrir/cerrar el centro de aplicaciones debe recalcular el tamaño del canvas sin reiniciar la escena, perder la posición confirmada, alterar la ruta ni reiniciar el zoom.
- El mundo no se pausa por abrir el teléfono, cambiar de aplicación, perder foco, minimizar, desconectar o mostrar una pantalla de carga. Esta regla se alinea con NC-101 y `WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md`.

### 2.2 Móvil vertical y escritorio horizontal

- **Teléfono:** diseño vertical por defecto, con el HUD condensado y el mundo visible en el área restante. También debe seguir siendo usable en horizontal cuando el usuario rote el dispositivo.
- **PC y portátil:** aprovechar el formato horizontal, mostrando el mayor campo de mundo posible. El HUD puede distribuir más datos en una sola línea o en dos niveles compactos, sin aumentar su altura innecesariamente.
- **Tablet:** adaptar el número de columnas, separación y distribución al ancho efectivo; no estirar una composición móvil de cuatro columnas ni encoger el diseño de escritorio hasta volverlo ilegible.
- No bloquear la orientación con una orden obligatoria del navegador. El usuario decide cómo sostiene o gira el dispositivo; la interfaz responde a ese cambio.
- Breakpoints y composición deben basarse en el espacio disponible, no en detectar una marca concreta de teléfono.

### 2.3 Qué significa «pantalla completa» en web

El contenido del juego debe llenar el viewport. Ocultar la barra del navegador o los indicadores del sistema operativo **no puede prometerse para todas las visitas web**: depende del navegador, del sistema y de si el usuario instaló/abrió la PWA en modo independiente. Cuando se use la Fullscreen API, la solicitud debe ocurrir tras una acción explícita del usuario y manejar el rechazo. No bloquear el juego ni simular un estado fullscreen si el navegador no lo concedió.

La instalación PWA puede ofrecer una experiencia más inmersiva cuando el sistema la soporte, pero el juego web normal debe seguir siendo completamente usable dentro del viewport del navegador.

## 3. HUD persistente del mundo

### 3.1 Tamaño y jerarquía

- El HUD ocupa como objetivo **15–18 % de la altura visible** en móvil y nunca debe superar aproximadamente el **20 %** en una vista normal, salvo una alerta crítica temporal.
- Debe ser una franja integrada en la escena, no un panel que tape medio mapa. En móviles pequeños puede condensarse, mover datos secundarios a una segunda fila o permitir expandir detalles de forma voluntaria.
- Identidad, hora/ubicación, datos económicos y necesidades se agrupan visualmente; no se convierten en una larga línea de texto ilegible.
- La marca de NÉMESIS CUBA puede aparecer pequeña en una esquina, con el nombre discreto y sin competir con el avatar o el mundo.
- El HUD debe adaptarse al ancho: en vertical se aceptan dos filas compactas; en escritorio puede usar una distribución horizontal. No ocultar información crítica por falta de espacio: se prioriza y se reordena.

### 3.2 Contenido

El HUD debe poder presentar, cuando exista una fuente real y autorizada:

| Grupo | Información |
|---|---|
| Identidad | Avatar, nombre visible del personaje y username cuando sea útil. |
| Ubicación | Ciudad, municipio/provincia y barrio/zona actual; mostrar el nivel disponible más específico. |
| Vida social | Empleo actual, negocio/centro de trabajo, asociación/grupo, título/rango o estatus social que el personaje realmente posea y pueda mostrar. |
| Mundo | Hora y fecha del mundo en `America/Havana`, clima del lugar, temperatura si existe, estado del transporte/servicios y evento o actividad vigente. |
| Economía | Dinero llevado encima (`cash / cartera`) y saldo bancario confirmado, claramente separados y etiquetados. |
| Necesidades | Energía, alimentación/saciedad, ánimo y salud; incorporar otras barras solo si están definidas como variables reales del dominio. |
| Alertas | Estado de conexión y frescura de datos; notificación urgente, turno, viaje o actividad en curso cuando sea relevante. |
| Acceso | Un único botón fijo y reconocible para abrir «Mi teléfono». |

Los datos no disponibles se omiten o se muestran como no disponibles con explicación; nunca se rellenan con números de ejemplo ni con datos inventados. Cada valor económico debe especificar su tipo de saldo y moneda ficticia según el contrato monetario vigente.

### 3.3 Contrato de datos y huecos encontrados

La auditoría de `main@387e84a` encontró:

- `GameView` recibe nombre, hora, ubicación, estado de movimiento y `LifeSnapshot`; presenta un HUD de prototipo con `TEST_ONLY`, hora, ubicación, energía y hambre/saciedad, teléfono y métricas técnicas de versión/secuencia/coordenadas.
- `ProfileView` ya define `city`, `province`, `occupation` y `avatarKey`, pero esos atributos no se componen hoy en el HUD del mundo.
- `LifeSnapshot` contiene `energy`, `hunger`, `mood` y siesta; no contiene actualmente una variable numérica independiente de salud. El modelo del cliente no debe fingir que sí existe.
- `EconomyWalletView` ofrece saldos `CUP`, `NEM` y `CUP-R` de la cartera económica. La vista actual no expone un modelo diferenciado de efectivo llevado encima y cuentas bancarias.
- La información de clima/temperatura, asociaciones, rango/estatus y estado de servicios urbanos no llega actualmente al contrato que alimenta el HUD de `GameView`.

Antes de representar un dato que falte, el agente debe localizar su fuente de dominio/API y comprobar su semántica y permisos. Si el dato no existe, documentar el contrato de backend/dominio necesario y no crear un placeholder que parezca real.

**Separación económica obligatoria:** dinero en mano y dinero depositado en el banco son conceptos distintos. No duplicar el mismo balance en dos tarjetas ni inferir el saldo bancario a partir de la cartera. La interfaz debe consumir snapshots confirmados por servidor/ledger; las preferencias o datos cacheados nunca se convierten en autoridad.

### 3.4 Comportamiento del HUD

- El HUD está visible mientras el mundo está activo.
- Al abrir el centro de aplicaciones, se oculta por completo (no dejar debajo un segundo encabezado del mundo que reduzca la altura de las apps).
- Al cerrar el centro de aplicaciones vuelve al mismo estado visual, ubicación, zoom y posición del mundo.
- La barra de estado crítico puede seguir comunicando una pérdida de conexión dentro del centro de aplicaciones, pero no se duplican todos los widgets del HUD.
- La información técnica para depuración (versión, secuencia, coordenadas internas, FPS y etiquetas `TEST_ONLY`) no forma parte del HUD normal de producción. Debe vivir en diagnóstico o en una herramienta de QA, detrás de una condición de desarrollo autorizada.
- Ningún medidor comunica estado únicamente por color: incluye etiqueta/valor accesible y comportamiento comprensible.

## 4. Mundo 2D y dirección artística

### 4.1 Referencia visual

Las capturas aportadas muestran una ciudad viva desde una cámara 2D oblicua, espacios exteriores e interiores, casas y edificios reconocibles, vías, mobiliario, piscina/patio, NPC con nombres, rótulos contextuales, acceso a edificios, vehículos, vegetación y puntos de interés. La escena debe transmitir que el personaje está dentro de una localidad, no en un mapa vacío con unos pocos marcadores.

La referencia a **TheoTown** es una orientación de género y sensación: ciudad pixel-art, lectura visual clara, animación ambiental sencilla y variedad de construcciones. No es una orden de copiar sprites, mapas, interfaz, nombres, edificios exactos o contenido protegido de TheoTown ni de otro juego.

### 4.2 Precedencia de arte existente

La dirección vigente es **pixel art 2D con proyección isométrica 2.5D**, rombos 2:1 y tile de referencia 32×16, según [VIS-002 — Dirección de arte isométrica](../design/ISOMETRIC_PIXEL_ART_DIRECTION.md). La transformación existe en la capa de renderizado: la cuadrícula lógica X/Y, coordenadas de servidor, pathfinding, colisiones, proximidad y contratos de movimiento permanecen ortogonales y autoritativos en el servidor. La antigua cámara top-down oblicua 3/4 y sus tiles 16×16 quedan como referencia histórica, no como instrucción vigente. La escena actual no se declara migrada hasta que el código y las pruebas en `main` lo demuestren.

La identidad visual debe ser propia de NÉMESIS CUBA y coherente con VIS-001. Los arquetipos equivalentes comparten prefabs; el entorno costero/interior responde a los datos geográficos, no a una variante arbitraria por provincia.

### 4.3 Animación y densidad del mundo

La ciudad debe progresar desde el primer barrio hacia escenas urbanas completas con capas de terreno, fachadas, interiores, mobiliario, árboles/vegetación, vehículos y ciudadanos. Las animaciones deben cubrir, a medida que existan assets aprobados:

- reposo y ciclos de respiración/vida;
- caminar por orientación y transición entre pasos;
- acciones contextuales (usar teléfono, sentarse, trabajar, entrar/salir);
- estados visibles de NPC y rutinas;
- elementos ambientales discretos (agua, vegetación, iluminación y efectos climáticos);
- vehículos dinámicos solo cuando existan movimiento, rutas y colisiones coherentes.

Evitar movimiento decorativo sin relación con el estado simulado. Los sprites y animaciones no pueden cambiar colisiones ni autoridad del servidor. Respetar movimiento reducido y presupuestos de rendimiento móvil.

### 4.4 Interacciones y controles

- El movimiento primario sigue siendo tocar/clicar un destino caminable, validado por el servidor (NC-103); no introducir joystick/cruceta permanente como control principal.
- La cámara conserva seguimiento/libre, arrastre y zoom aprobados (NC-105).
- Edificios, puertas, NPC y objetos muestran acciones contextuales por proximidad (NC-104); una acción sensible requiere confirmación y validación del servidor.
- Los marcadores y etiquetas deben permanecer legibles sin ocultar al personaje ni bloquear el área caminable.
- El único acceso permanente global en el borde inferior del mundo es **«Mi teléfono»**. No mantener una barra fija de Inicio/Chat/Casa/Comer u otras apps encima de la ciudad.
- Las acciones contextuales de lugar, descanso, viaje o actividad aparecen cuando corresponde y desaparecen al terminar o salir de alcance.

## 5. Centro de aplicaciones («Mi teléfono»)

### 5.1 Presentación

El centro de aplicaciones es un entorno de interfaz propio, no una carcasa real de smartphone:

- En móvil puede ocupar el viewport completo, respetando safe areas, teclado y navegación atrás.
- En PC/landscape ocupa el espacio disponible en una composición amplia, con columnas/áreas que aprovechen el ancho; no limitar los módulos a una tarjeta de 430 px que simula una pantalla de teléfono.
- No mostrar notch decorativo, operador ficticio, barras de señal o batería inventada. Hora, conexión y batería solo si tienen una fuente y un significado claros.
- El HUD del mundo se oculta mientras el centro está abierto. La hora, cartera, notificaciones y demás resumen se presentan dentro del propio Inicio, sin duplicar el banner anterior.
- Cerrar o volver al mundo restaura la misma escena, cámara, zoom y posición confirmada. El reloj global continúa avanzando.

### 5.2 Inicio del centro de aplicaciones

La pantalla de Inicio debe organizar la información como un resumen útil, inspirado por la captura de referencia, y no como un formulario:

1. **Resumen superior:** hora/fecha de Cuba, ubicación actual, estado de conexión y notificaciones sin leer.
2. **Tarjeta de contexto:** ciudad/clima/temperatura solo con dato de mundo válido, sello de última actualización cuando aplique.
3. **Resumen económico:** efectivo en cartera y saldo bancario como importes separados, con acceso a sus módulos.
4. **Vida y actividad:** indicadores compactos de necesidades, empleo/turno, viaje o actividad que esté en curso.
5. **Misiones y agenda:** progreso y recompensa solo si están definidos por servicios existentes.
6. **«Para ti hoy»:** sugerencias provenientes de notificaciones, misiones, eventos y contexto real; ocultar una sugerencia no debe borrar/leer la notificación original.
7. **Notificaciones:** vista previa de los avisos recientes/no leídos, contadores y acceso a la bandeja completa.
8. **Búsqueda global:** buscar apps y servicios disponibles, con resultados filtrados por permisos, estado y feature flags.
9. **Lanzador de aplicaciones:** cuadrícula desplazable de iconos con nombre legible, contador de avisos y categorías/carpetas.
10. **Dock personal:** accesos favoritos configurables, limitado a un número pequeño (máximo cinco como preset por defecto); no duplicar docks.

Las tarjetas se adaptan al ancho y se pueden contraer cuando el usuario necesita priorizar las aplicaciones. No llenar Inicio con datos ficticios para imitar una captura.

### 5.3 Catálogo extensible y aplicaciones

La cantidad de apps no debe quedar limitada a una constante de siete elementos ni a una lista rígida dentro de un componente React. Debe existir un catálogo/registro extensible de aplicaciones que permita añadir módulos sin rediseñar toda la shell.

Cada definición de app debe declarar, como mínimo:

- identificador estable y ruta/componente;
- nombre, icono, categoría y descripción;
- permisos/roles y feature flag;
- estado: disponible, próximamente, bloqueada o deshabilitada, con razón visible;
- contador/prioridad de notificaciones cuando proceda;
- orden inicial, ubicación/carpeta por defecto y posibilidad de fijar al dock;
- versión de contrato/configuración para migrar preferencias sin perder organización.

La cuadrícula genera sus accesos desde ese catálogo. Una app no implementada se oculta o se muestra inequívocamente como «Próximamente»; nunca abre una pantalla vacía con botones falsos. El catálogo puede crecer sin límite de diseño predeterminado, con paginación/carga diferida y búsqueda para mantener rendimiento.

### 5.4 Carpetas y organización personal

El usuario debe poder:

- crear y eliminar carpetas (eliminar carpeta no borra las apps);
- cambiar nombre de carpeta;
- mover apps dentro/fuera y entre carpetas;
- reordenar apps y carpetas;
- elegir favoritos y accesos del dock;
- buscar apps aunque estén dentro de una carpeta;
- restaurar la organización predeterminada;
- usar perfiles/plantillas de organización cuando se incorporen.

La preferencia de organización debe persistir asociada al jugador. Se puede ofrecer una copia local temporal para una experiencia degradada, pero la sincronización/versión del servidor resuelve conflictos. Nunca usar preferencias locales como fuente de verdad de permisos o disponibilidad de un servicio.

### 5.5 Apps y módulos

El catálogo debe ir cubriendo el inventario aprobado en `docs/28_PRODUCT_EXPERIENCE_AND_APPLICATION_CATALOG_2026-12-02.md` y `docs/18_PHONE_PWA_NOTIFICATIONS_ANNOUNCEMENTS.md`: perfil/vida, banco y cartera, trabajo, negocios, vivienda, inventario, misiones, viajes/transporte, mapa/territorio, social, chat, notificaciones, noticias/eventos, salud/educación, mercados, servicios urbanos, ayuda y ajustes. La administración continúa fuera del teléfono normal y solo para roles autorizados.

El teléfono es el punto de acceso unificado; no implica que todos esos módulos deban fingirse como funcionales de inmediato. Cada módulo conserva su contrato, permisos, fuentes de datos, pruebas y estados de carga/vacío/error/offline. Las apps que falten se agregan al catálogo en cuanto tengan una especificación/feature flag explícitos y un plan de implementación.

### 5.6 Notificaciones

Se mantiene el contrato canónico de la bandeja persistente del servidor: ID estable, categoría, prioridad, fecha, vencimiento, leído/no leído, acción autorizada y contador calculado de la bandeja. Inicio muestra un resumen, no reemplaza la bandeja. Abrir una sugerencia o cerrar una tarjeta no marca automáticamente una notificación como leída. Cada acción vuelve a validar vigencia y permisos en el servidor.

## 6. Banco y presentación de saldos

La captura bancaria sirve como inspiración de jerarquía: saldo total destacado, tarjetas de cuentas, accesos a operaciones, pestañas/categorías e historial/gráfico. No se copian importes, porcentaje de interés, nombres de bancos, promociones ni promesas de rendimiento de la referencia.

La implementación debe separar:

- efectivo/cartera que lleva el personaje;
- cuenta(s) bancaria(s) y sus saldos;
- ahorro, tarjetas, préstamos e inversiones, solo cuando cada producto tenga modelo de dominio, ledger/API, reglas y controles antifraude implementados.

Depósitos, retiros, transferencias y cualquier operación contable requieren una mutación de servidor idempotente, validación de saldo/cuenta/permisos y recibo. Intereses, tasas, rendimientos, límites y fechas provienen de parámetros/reglas aprobados; nunca se codifican en el frontend ni se rellenan con porcentajes diarios como los de la imagen. Si una pestaña todavía no tiene módulo, se etiqueta o se oculta, sin aparentar que la operación funciona.

La app económica existente no debe rebautizarse como un banco completo sin reconciliar sus funciones actuales. Reutilizar sus vistas y contratos donde corresponda y crear los recursos bancarios faltantes como entrega de dominio independiente.

## 7. Pantalla de carga y entrada

Inspirada en la sexta captura, la pantalla de carga debe explicar el progreso de la entrada al mundo mediante pasos verificables, por ejemplo:

1. iniciar cliente/comprobar compatibilidad;
2. autenticar sesión;
3. conectar con el servidor;
4. cargar/sincronizar estado del personaje;
5. cargar assets y región actual;
6. entrar al mundo.

Los pasos y su orden definitivo deben corresponder a estados reales del pipeline de `docs/ux/39_LOADING_CONNECTIVITY_AND_ERROR_FALLBACKS.md`. Un check verde solo aparece tras una confirmación real. El porcentaje solo se muestra si la fase permite medir progreso; de lo contrario usar indicador indeterminado. Ofrecer reintento cuando sea seguro, mostrar error/conexión degradada y no declarar «tu vida está guardada» sin evidencia de persistencia confirmada.

Puede incluir un consejo breve, novedad o aviso del juego, pero debe proceder de contenido editorial vigente y no prometer funciones aún no implementadas. Los banners informativos deben poder descartarse con reglas de frecuencia y no tapar el flujo de entrada.

## 8. Lectura de las seis referencias visuales

Las imágenes se revisaron en conjunto y se usan como guía de composición, no como material para clonación:

| Captura aportada | Lo que se toma como referencia | Adaptación a NÉMESIS |
|---|---|---|
| `IMG_1054.webp` — mansión/interior | HUD superior con identidad y necesidades, mundo visible, nombres/etiquetas de vecinos y acción de salida contextual. | Componer HUD compacto; interiores accesibles desde la escena; botón fijo de teléfono y acciones contextuales, sin barra global antigua. |
| `IMG_1069.webp` — lanzador | Cuadrícula de apps con iconos, nombres, badges, dock inferior y organizar el espacio. | Catálogo generado desde registro extensible, búsqueda y carpetas reales, organización persistente y adaptabilidad a escritorio/móvil. |
| `IMG_1071.webp` — ciudad/aeropuerto | Localidad urbana densa, cabecera con jugador/moneda/necesidades, clima/hora/servicios y ficha de entrada a edificio. | Escenas por zona con contenido real, datos confirmados, interacción por proximidad y mapas conectados conforme a GEO-001. |
| `IMG_1070.png` — banco | Jerarquía de saldo, tarjeta de cuenta, acciones financieras, categorías e historial/gráfico. | Usar solo cuentas y operaciones ya respaldadas por dominio/ledger; no copiar saldos, bancos o intereses ficticios. |
| `IMG_1068.webp` — Inicio del teléfono | Tarjetas de clima y cartera, misión, recomendaciones, búsqueda, apps y resumen de avisos. | Inicio como dashboard de vida virtual con datos en vivo, separados por fuente y frescura. |
| `IMG_1067.webp` — carga | Presentación de bienvenida, progreso por etapas, consejos y comunicación de conexión. | Pasos reales, progreso medible, recuperación honesta y consejos verificados. |

**Disponibilidad de archivos de referencia:** las seis imágenes se recibieron y revisaron en esta sesión. Este cambio documental no las incorpora como binarios al repositorio; por tanto, los nombres de archivo de la tabla identifican la referencia original de la conversación y no son enlaces locales del repo. Si se desean usar en futuras revisiones de agentes sin depender del historial de conversación, deben añadirse como archivos de referencia en `docs/ux/references/` mediante una entrega que suba los binarios y registre autoría/permisos. No extraer ni redistribuir logos, sprites o pantallas protegidas de terceros.

## 9. Auditoría del estado actual en main

Base contrastada: `main@387e84aca6fff6a4f9b6764265e5f3fe072abcf5`, código y archivos de documentación leídos el 2026-12-25.

| Área | Implementado comprobado | Diferencia frente al objetivo |
|---|---|---|
| Shell de juego | `PhoneShell` es la superficie de aplicación; el usuario navega por una carcasa `.phone` y un `.phone-stage`. | El mundo está dentro de la navegación/teléfono y no es la pantalla primaria full-screen. |
| Layout responsive | Existe CSS para móvil y escritorio y E2E de la entrega anterior con cinco tamaños. | No hay composición final de pantalla de juego con orientación vertical/horizontal, viewport total y rotación sin reinicio. |
| HUD | `GameView` muestra `TEST_ONLY`, nombre, conexión/movimiento, hora, ubicación, energía, hambre/saciedad y botón Teléfono; también métricas técnicas. | Falta avatar, empleo/asociación/estatus, clima, efectivo separado de banco, barras completas y top layout de 15–20 %. |
| Datos personales | `ProfileView` ya contiene ciudad, provincia, ocupación y avatarKey. | No se reúnen en HUD ni se dispone de todos los campos sociales solicitados. |
| Necesidades | `LifeSnapshot` contiene energía, hambre/saciedad, ánimo y siesta. | Salud no es una propiedad independiente del snapshot actual; falta contrato si se aprueba como indicador de juego. |
| Finanzas | `EconomyWalletView` contiene balances CUP/NEM/CUP-R y `EconomyApp` dispone de cartera, bodega, precios, empleo, Revolico y negocios. | No existe aún en la UI auditada una presentación diferenciada de efectivo llevado y saldos bancarios/ahorros con el alcance de la captura. |
| Teléfono | Hay `PhoneShell`, `HomeApp`, módulos de social/chat/mundo/economía/inventario/misiones/perfil/notificaciones y sincronización de notificaciones. | Navegación y dock se definen en listas finitas; Inicio es un conjunto corto de tarjetas y accesos, sin catálogo universal con carpetas/búsqueda/organización completa. |
| Estado móvil | Notificaciones y algunos estados de conectividad están integrados. | La cabecera del teléfono contiene valores presentacionales ficticios como operador/batería; deben quitarse o basarse en fuente real al rehacer la shell. |
| Mundo y arte | Phaser 4, movimiento por destino, cámara follow/free/zoom, una escena `TEST_ONLY`, actores y renderizado pixel-art preliminar. | Solo está empaquetado un barrio de prueba; faltan mapa nacional jugable/streaming/interiores/vehículos dinámicos/arte final y más ciclos animados. |
| Clima y carga | Hay especificación de carga y sistemas de reloj/conectividad. | No se acredita en el HUD un clima activo ni una pantalla de carga completa con las etapas de las referencias. |

### 9.1 Entregas relacionadas

- **PR #123 (integrada el 2026-12-23):** primer vertical slice del mundo Phaser, movimiento, cámara y reloj. Su alcance no significa que existan streaming nacional, interiores completos, vehículos dinámicos, arte final o todas las zonas.
- **PR #122 (integrada el 2026-12-28):** biblioteca de assets generados, galería QA e integración Phaser con fallback. Su merge no equivale a una experiencia visual final ni a aprobación de distribución: los packs que no superan el gate de derechos siguen en `owner-review-required` y `distributionReady=false`.
- **Documento 47:** ya define HUD y teléfono responsive como objetivo, pero está clasificado SPECIFIED y contiene una composición anterior de escritorio/teléfono que debe reinterpretarse de acuerdo con la topología de este UX-001.
- **Documento 18:** ya pide carpetas, organización, resumen del Inicio y notificaciones; este UX-001 concreta la composición y exige que el catálogo deje de estar limitado por un dock/lista estática.

No extrapolar los checks de las PR #122/#123 como si verificaran la composición completa de UX-001. En el corte actual, CI de `main` acredita format/design/lint/types/tests/build, laboratorios PG17/18 y Chromium en cinco viewports; esos checks no sustituyen la validación visual de la experiencia fullscreen completa ni una prueba en Android físico. PR #138 sigue abierta y el cambio fullscreen permanece especificado, no implementado por el mero hecho de que este documento se integre.

## 10. Orden recomendado de implementación

La implementación debe hacerse por etapas pequeñas, cada una verificable, y no mediante un rediseño grande sin pruebas:

1. **Reestructurar shell/rutas:** hacer del mundo la pantalla principal de `/juego`; sacar el juego de la carcasa limitada de `PhoneShell`; preservar sesión, instancias y estado de escena.
2. **HUD y contrato de datos:** crear un modelo de presentación consolidado y tipado; reutilizar perfil/reloj/vida/ledger existentes; especificar API/domain faltantes para clima, salud, dinero en mano, cuentas y asociaciones/rangos antes de mostrarlos.
3. **Overlay/centro de aplicaciones:** abrir/cerrar sin desmontar Phaser, ocultar HUD, restaurar el mismo contexto; diseño full-screen móvil y workspace ancho en escritorio.
4. **Registro extensible de apps:** sustituir navegación/dock finitos como única fuente por catálogo de módulos, permisos/feature flags, búsqueda, badges y estados claros.
5. **Inicio y organización:** dashboard de contexto, resumen de notificaciones, catálogo/cuadrícula, carpetas, dock personal y persistencia versionada.
6. **Banca y módulos:** separar cartera, efectivo y cuentas; conectar cada operación únicamente a endpoints/ledger reales; dejar productos futuros claramente deshabilitados.
7. **Arte/mundo:** integrar gradualmente assets aprobados, escenas, interiores, animaciones y contenido territorial; medir rendimiento antes de aumentar densidad.
8. **Carga y recuperación:** conectar las etapas visuales a los estados reales de inicio/sincronización y a sus errores recuperables.
9. **QA visual y dispositivos:** automatizar matriz responsive, capturas comparables, accesibilidad, rendimiento y revisión física en teléfonos modestos.

No fusionar toda la funcionalidad en un solo componente monolítico. Mantener separación entre simulación/Phaser, shell React, catálogo de módulos, datos del servidor y sistema de diseño.

## 11. Criterios de aceptación obligatorios

### 11.1 Viewport y orientación

- Validar como mínimo en 360×640, 390×844, 768×1024, 844×390, 1280×720 y 1366×768.
- Añadir prueba de rotación/reflow (portrait → landscape → portrait) sin recrear la escena ni perder posición, ruta o zoom.
- Durante el juego, el shell ocupa el viewport; no hay scroll exterior ni marco de teléfono alrededor del mundo.
- El HUD normal ocupa ≤20 % de la altura visible y, en móvil, su objetivo habitual es 15–18 %.
- El canvas ocupa el área restante sin bandas de letterbox no justificadas.
- Probar safe areas, teclado virtual, orientación y reanudación de pestaña.

### 11.2 HUD y estado

- La identidad, ubicación, reloj, conexión, cartera/finanzas y necesidades se muestran únicamente cuando cada fuente existe y está fresca.
- El dinero en mano y el dinero bancario son distintos y no se duplican.
- Los campos ausentes (por ejemplo, salud, clima, asociación/rango o saldo bancario) se registran como dependencia de dominio/API; no se simulan.
- Las métricas de depuración y etiquetas de piloto no aparecen en modo de jugador normal.
- Al abrir el centro de aplicaciones el HUD desaparece; al cerrar vuelve sin perder estado.

### 11.3 Centro de aplicaciones

- Abre como superficie de pantalla completa en móvil y workspace ancho en escritorio; no hereda el ancho máximo de la vieja carcasa.
- Tiene resumen de Inicio, avisos, búsqueda y catálogo que se genera desde definiciones de apps.
- Se pueden crear, renombrar, mover y reordenar carpetas/apps, fijar favoritos/dock y restaurar plantilla.
- La navegación sigue accesible por teclado, tacto y botón Atrás; cada app ofrece loading/empty/error/offline/disabled/success donde corresponda.
- Al cerrar vuelve al mismo punto/cámara; el reloj mundial no se detiene.

### 11.4 Calidad, seguridad y rendimiento

- Reusar `packages/design-system`, tokens y componentes compartidos. `npm run design:check` no se elimina ni se debilita.
- Controles táctiles ≥44×44 CSS px; foco visible, lector de pantalla, contraste WCAG 2.2 AA y movimiento reducido.
- No exponer datos privados de perfil ni datos bancarios en etiquetas públicas/NPC.
- No mostrar acciones no respaldadas por servidor/contrato, ni confirmar operaciones económicas antes del commit del servidor.
- Extender E2E para el flujo mundo → abrir teléfono → usar app → cerrar → continuar misma escena.
- Probar eventos de notificación, badges, carpetas y preferencias persistentes; asegurar que descartar una tarjeta no marca la notificación como leída.
- Medir FPS/frametime, memoria, carga inicial y uso de CPU/GPU en un Android modesto físico además de Chromium de escritorio virtual. Los datos de simulación de actores no deben presentarse como medición de FPS real.

## 12. Documentos relacionados y precedencia

- `docs/ux/47_GAME_INTERFACE_AND_VISUAL_SPECIFICATION.md`: componentes compartidos, accesibilidad, reglas visuales, detalles de HUD, módulos y errores.
- `docs/18_PHONE_PWA_NOTIFICATIONS_ANNOUNCEMENTS.md`: catálogo de apps, organización, resumen, widgets y semántica de notificaciones.
- `docs/28_PRODUCT_EXPERIENCE_AND_APPLICATION_CATALOG_2026-12-02.md`: catálogo funcional del producto.
- `docs/ux/39_LOADING_CONNECTIVITY_AND_ERROR_FALLBACKS.md`: etapas de entrada/carga/recuperación.
- `docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md`: reloj continuo, movimiento, interacción y cámara.
- `docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md`: VIS-001, identidad compartida de assets y reglas de vivienda.
- `docs/design/DESIGN_SYSTEM.md` y `packages/design-system/`: tokens/componentes de UI.

**Precedencia:** UX-001 manda sobre la topología de pantalla, jerarquía mundo/HUD/teléfono, fullscreen, orientación y organización visual del centro de aplicaciones cuando un texto anterior de 47 o 18 describa la composición heredada de un teléfono físico/estrecho. Los documentos 18, 28, 39, VIS-001 y las reglas de diseño compartido siguen mandando en sus dominios: catálogo de servicios, semántica de notificaciones, contratos, carga, arte, accesibilidad y componentes. Ningún requisito de UI autoriza a inventar funciones de dominio ni a alterar la autoridad del servidor.

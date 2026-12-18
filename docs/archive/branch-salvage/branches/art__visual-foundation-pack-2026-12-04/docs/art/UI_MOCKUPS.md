# Interfaz: kit entregado y mapas de pantallas — NÉMESIS CUBA

**Estado:** el kit de componentes y los recursos del teléfono están `IMPLEMENTATION_READY`; los mockups son `REVIEW_REQUIRED` (propuesta visual al titular, doc 47). Este documento no implementa interfaz funcional: eso es responsabilidad del agente técnico.

## 1. Kit de componentes entregado (`assets/ui/components/`)

Todos los paneles y botones son maestros 9-slice 24×24 con cortes en 8 y 16, exportados a 2× (48×48), consumibles por Phaser NineSlice o CSS border-image.

| Familia | Piezas | Estados |
|---|---|---|
| Paneles | panel, panel-elevado, panel-oscuro | — |
| Botones | primario, secundario, destructivo | normal, hover, pressed |
| Botones | quiet (fantasma transparente), disabled (común) | — |
| Progreso | pista 9-slice, tile de relleno, tapa | — |
| Medidores | segmentos (energía gold, ánimo sun, salud success), pista y tapas | — |
| Pestañas | tab-activa, tab-inactiva (9-slice horizontal) | — |
| Tarjetas | card-elevada (historial/listas) | — |
| Diálogo | dialog-bubble 9-slice, toast con borde dorado, modal 24×32 con barra coral | — |
| Marcos | frame dorado (confirmaciones/énfasis), tooltip | — |
| Formularios | input 9-slice, checkbox (vacío/marcado), radio (vacío/activo), slider | — |
| Varios | separadores H/V, chip de notificación, scroll thumb/track | — |

`components.json` declara los tokens semánticos y la convención 9-slice. Los colores siguen el doc 47 §2.2 y `brand/palettes/palette-tokens.json`.

## 2. Teléfono (`assets/ui/phone/`)

- Carcasa 360×800 (borde tinta, notch y altavoz; pantalla interior 340×780).
- Barra de estado 340×20 (hora, batería, señal) y barra de navegación 340×24 (inicio/notificaciones/perfil).
- Fondo de pantalla «atardecer» 340×780 y pantalla de bloqueo (mockup con candado y hora).
- Plantilla interna de apps (doc 47 §7.4) representada por el mockup del Banco: cabecera (icono+nombre+CUP ficticio), tarjeta de saldo, filas de historial con importes coloreados por signo, acción principal y pestañas.

## 3. Mockups entregados (`assets/ui/mockups/`)

| Mockup | Superficie (doc 47 §3) | Contenido |
|---|---|---|
| mockup-phone-home-360x800 | Teléfono · Inicio | carcasa, fondo, rejilla de 20 apps, dock de 4, navegación |
| mockup-hud-mundo-360x640 | Mundo jugable | HUD superior (ubicación/hora), chip CUP, medidores, tecla E de interacción, botón teléfono, objetivo |
| mockup-app-banco-360x800 | Teléfono · Banco | saldo, conciliación, movimientos con importes, acción, pestañas |
| mockup-portal-desktop-1280x720 | Portal público | cabecera, héroe con estado honesto, escena real, notas de moneda/legal |
| mockup-creacion-personaje-360x800 | Creación | usuario, selector de territorio, vista previa con capas, condiciones, privacidad |
| mockup-app-trabajo-360x800 | Teléfono · Trabajo | estado de empleo, vacantes con requisitos/paga de prueba, pestañas |
| mockup-app-viajar-360x800 | Teléfono · Viajar | origen fijo, destinos con estados, resumen, confirmación |
| mockup-estado-error-360x800 | Sistema · Error | banner de reconexión, toast, acciones deshabilitadas, código de incidente |
| mockup-mapa-360x640 | Sistema · Mapa | territorios esquemáticos con estados, panel de viaje |
| mockup-inventario-360x800 | Sistema · Inventario | rejilla de objetos, capacidad, ficha de objeto |
| mockup-mensajes-360x800 | Teléfono · Mensajes | lista con no leídos, conversación con burbujas |
| mockup-social-360x800 | Teléfono · Némesis Social | tarjeta de perfil, feed de publicaciones, compositor |

Estos tres mockups son las pruebas de composición del kit (iconos sobre teléfono, HUD sobre escena, componentes en contexto) y quedan `REVIEW_REQUIRED`.

## 4. Pantallas del doc 47 — cobertura actual

| # | Superficie | Estado |
|---|---|---|
| 1 | Portal de entrada | mockup completo `mockup-portal-desktop-1280x720.png` (cabecera, héroe con estado honesto, escena real, notas legales) + fondo/bienvenida/banner |
| 2 | Registro e inicio de sesión | estructura en el portal (botones ENTRAR/CREAR CUENTA); formulario completo pendiente de backend |
| 3 | Creación de personaje | mockup completo `mockup-creacion-personaje-360x800.png` (usuario, selector de provincia, vista previa con capas, condiciones sin cifras inventadas, nota de privacidad) |
| 4 | Pantalla de carga | recursos listos: fondo 360×800 y 1280×720 + lockup vertical |
| 5 | Entrada al mundo | pendiente |
| 6 | HUD principal | recursos listos (mockup + medidores + iconos) |
| 7 | Paneles de estado | kit listo; pantalla concreta pendiente |
| 8 | Inventario | mockup `mockup-inventario-360x800.png` (rejilla de objetos, capacidad, objeto seleccionado) |
| 9 | Mapa | mockup `mockup-mapa-360x640.png` (territorios esquemáticos con estados, acción de viaje) |
| 10 | Menús e interacciones | kit listo (paneles/modal); pantalla concreta pendiente |
| 11–20 | Tiendas, negocios, banco, mercados, viviendas, misiones, redes, mensajes, transporte, ajustes | Banco: mockup listo; **Trabajo** `mockup-app-trabajo-360x800.png` y **Viajar** `mockup-app-viajar-360x800.png` listos; resto pendiente |
| 21 | Errores/conectividad | `mockup-estado-error-360x800.png`: banner de reconexión, acciones deshabilitadas, código de incidente y botones copiar/reportar |

Ningún mockup añade funciones no aprobadas: el Banco muestra saldo/historial/consulta (doc 47 §8.1) sin transferencias ni préstamos; NEM/CUP-R no aparecen salvo la gema NEM como CONCEPTO apagado.

## 5. Reglas de accesibilidad aplicadas

- Objetivos táctiles y separación ya previstos por los tamaños (botones ≥ 44×44 CSS px al integrar; los 9-slice lo permiten).
- El color nunca es la única señal: importes con signo y color; estados con forma + color; medidores con valor numérico y etiqueta al integrar.
- Contraste: texto cream sobre deep/teal cumple el objetivo AA de la especificación; la verificación formal queda para el equipo técnico (doc 47 §12).

## 6. Nota para el agente técnico

- Consumir `components.json` y `palette-tokens.json` como fuente de tokens.
- Los mockups no son corte de implementación: los componentes reales (React) replican el estilo con los 9-slice y los iconos aquí provistos.
- El teléfono del juego dibuja la carcasa con CSS/Phaser; los PNG de carcasa son referencia y recurso rápido.

# 18 — Teléfono virtual, PWA, widgets, notificaciones y anuncios

> **Nota de precedencia — 2026-12-25:** la organización de apps, carpetas, catálogo y semántica de notificaciones de este documento siguen vigentes. La composición visual y la jerarquía de navegación quedan concretadas por [UX-001 — Mundo a pantalla completa, HUD persistente y centro de aplicaciones](ux/UX-001_FULLSCREEN_WORLD_HUD_AND_PHONE_EXPERIENCE.md): el mundo pasa a ser la superficie principal y el centro de aplicaciones sustituye al HUD cuando se abre. Las referencias a una carcasa física de smartphone o un dispositivo compacto en PC se consideran metáfora funcional heredada, no requisito visual de la shell definitiva.

## 1. Teléfono virtual

El centro de aplicaciones es la interfaz principal de gestión y permanece accesible desde el mundo mediante el botón «Mi teléfono». En PC y landscape se abre como workspace amplio adaptable, no como dispositivo físico pequeño fijo en una esquina. En móvil ocupa el viewport completo. Al abrirlo sustituye el HUD; al cerrarlo restaura mundo, posición y cámara. El reloj mundial y la simulación continúan.

El jugador puede elegir:
- **Diseño predeterminado:** distribución recomendada por el juego.
- **Diseño personalizado:** mover aplicaciones, crear carpetas, renombrar carpetas, elegir orden, ocultar accesos que no usa y restaurar valores iniciales.
- **Perfiles de organización:** juego/vida diaria, negocio, viaje, social u otras plantillas futuras.

La configuración se sincroniza con la cuenta cuando hay conexión y tiene una copia temporal local para restaurarse tras una reconexión.

## 2. Organización inicial

Aplicaciones importantes fuera de carpetas: Mapa; Notificaciones; Perfil/personaje; Misiones/agenda; Némesis Bank y cartera CUP; Estado del servidor/conexión.

Carpetas sugeridas:
- **Mi vida:** salud, energía, alimentación, ánimo, vivienda, familia y reputación.
- **Trabajo:** empleo, estudios, habilidades, contratos y nómina.
- **Negocios:** empresa, empleados, inventario, proveedores, ventas y anuncios.
- **Finanzas:** banco, impuestos, inversiones y movimientos.
- **Viajes:** rutas, transporte, vehículos, combustible y terminales.
- **Social:** reels, publicaciones, seguidores, mensajes habilitados, contactos y grupos.
- **Ciudad y gobierno:** trámites, servicios, noticias, instituciones y reportes.
- **Ocio:** dominó, casino simulado, lotería, eventos y logros.
- **Ajustes:** apariencia, privacidad, accesibilidad, notificaciones, almacenamiento y seguridad.

El propietario del teléfono puede mover cualquier app entre carpetas y fuera de ellas. Las apps esenciales siguen disponibles mediante búsqueda y accesos de emergencia.

### 2.1 Inicio: resumen personal y lanzador de aplicaciones

La pantalla Inicio adopta una composición de «vista rápida» como la referencia aportada, sin convertirse en una copia de otra marca:

1. **Franja superior:** hora local `America/Havana`, conexión real, estado/antigüedad de la última sincronización y cierre del teléfono. La batería solo se muestra cuando el dispositivo/navegador ofrece un dato fiable y su uso está justificado; no inventar porcentajes ni barras de señal.
2. **Tarjetas de contexto:** una tarjeta de ubicación y clima actual, y otra de cartera CUP. El clima debe proceder del subsistema/fuente configurada, indicar frescura y tener estado de dato no disponible/desactualizado. La ubicación es la ubicación actual del personaje, no su origen. La tarjeta financiera muestra saldo CUP confirmado y, si existe, reputación; nunca un saldo calculado en el cliente.
3. **Misiones de hoy:** tarjeta compacta con progreso, tareas pendientes y recompensa únicamente cuando una misión/periodo y su recompensa existan en el servicio. No inventar una lista diaria ni importes por motivos visuales.
4. **«Para ti hoy»:** bloque de sugerencias contextuales provenientes de misiones, eventos, avisos y estado real del personaje. Puede contraerse y cada tarjeta puede ocultarse de Inicio. Ocultar una recomendación no elimina el registro de notificación del servidor ni la marca como leída/archivada.
5. **Búsqueda global:** permite encontrar apps y servicios disponibles en el catálogo del jugador. Los resultados respetan permisos y feature flags.
6. **Cuadrícula de aplicaciones:** icono y nombre legible, con desplazamiento vertical independiente. El número de columnas se adapta al ancho; las apps no implementadas se ocultan o se etiquetan «Próximamente» sin controles operativos falsos.
7. **Dock inferior fijo:** hasta cinco accesos principales, siempre visible mientras se desplaza la cuadrícula. Debe respetar safe areas y no cubrir el último elemento del contenido. El dock y el catálogo son una sola navegación coherente, no dos barras duplicadas.

Los widgets no muestran datos de prueba como si fueran actuales. Si falla una fuente, cada tarjeta expone su estado sin bloquear el resto del teléfono; los datos cacheados llevan hora de sincronización. La distribución predeterminada puede personalizarse más adelante según §1 y §8, sin cambiar la autoridad de los datos.

## 3. Widgets fijos superiores

Una franja superior configurable puede mostrar hora de Cuba (America/Havana), misiones activas y progreso, número de notificaciones no leídas, estado de conexión y última sincronización, salud, energía y ánimo, estado de servicios urbanos, próximo viaje o turno y alertas críticas de ciudad.

Widgets por defecto: hora, misión, conexión y notificaciones. Otros se activan desde un catálogo; se pueden ordenar, reducir, ocultar o restaurar. No mostrar indicadores que todavía no tienen fuente real de datos. El widget de apagón solo se activa cuando exista un subsistema energético o incidencia del mundo confirmada.

## 4. Notificaciones persistentes

Las notificaciones se guardan en una bandeja del servidor y se sincronizan entre dispositivos. Cada una tiene ID, categoría, prioridad, fecha, vencimiento, estado leído/no leído, acción posible, versión de esquema y referencia al evento.

- Las notificaciones estándar caducan a las **24 horas** desde su creación.
- Se pueden abrir, marcar como leídas, archivar antes del vencimiento, responder o ejecutar una acción autorizada.
- Las acciones importantes piden confirmación; el botón no ejecuta la operación sin validar condiciones.
- El servidor valida que la acción siga vigente al pulsar.
- El contador del widget se deriva de la bandeja, no del almacenamiento local.

Tipos: empleo, nómina, venta, compra, viaje, familia, vecindario, comentario, seguidores, eventos, trámites, seguridad y novedades.

Los avisos críticos de seguridad o cambios obligatorios de cuenta requieren política separada y visible. La caducidad de 24 horas se aplica a notificaciones ordinarias; un registro legal o transaccional no se borra porque desaparezca una notificación.

## 5. Anuncios y comunicados del sistema

El panel de administración permite crear comunicados globales con texto de plantilla, audiencia (todos/provincia/ciudad/segmento/versión), fecha, expiración, prioridad, frecuencia, modalidad (banner/tarjeta/bandeja/pantalla completa), vista previa y aprobación.

Los anuncios publicitarios pueden mostrarse a pantalla completa, pero deben indicar claramente que son anuncios, ser cerrables salvo mantenimiento crítico o cambio de seguridad imprescindible, tener límites de frecuencia, no reaparecer tras cada acción, no tapar una transacción en curso, respetar filtros de categoría y utilizar solo datos de juego no sensibles para segmentar.

### Avisos de actualización

Cada versión publica un “Qué cambió” con número y fecha, funciones nuevas, cambios de reglas/equilibrio, correcciones, problemas conocidos, acciones requeridas y enlace a la explicación ampliada e historial.

Se muestra al entrar después de actualizar. Puede abrirse como pantalla completa de novedades, pero el usuario conserva acceso al juego y puede volver a consultarlo desde el historial. No describir como arreglado algo que no se verificó.

## 6. PWA instalable y enfoque offline

La web debe ofrecer manifest, iconos, service worker, HTTPS, estrategia de actualización, fallback y pruebas en navegadores Android/desktop compatibles. La instalación PWA no debe confundirse con una aplicación nativa ni garantizar las mismas capacidades en todos los navegadores.

### Datos que se pueden cachear

Shell de aplicación, estilos/scripts versionados, iconos y assets gratuitos aprobados, plantillas de interfaz, tutorial, mapa parcial descargado voluntariamente y última lectura de noticias/misiones/perfil marcada con su hora de sincronización.

### Datos que nunca se consideran autoridad local

Saldo confirmado y movimientos no sincronizados; precio/stock actual; propiedad y disponibilidad de vivienda; resultado de casino, lotería o dominó; contratos, nóminas, impuestos y transferencias; ubicación final, combustible consumido y llegada de viaje; recompensas, pagos de creador o sanciones.

### Modo desconectado

Durante una caída:
- Mostrar “Sin conexión / datos de hace X”.
- Mantener mapa y pantallas con datos cacheados.
- Permitir editar preferencias locales y redactar contenido como borrador.
- Encolar solo intenciones seguras y no financieras, con ID idempotente, fecha, versión de reglas y expiración.
- Bloquear apuestas, transferencias, compras, ventas, pagos, publicaciones monetizadas, cambios de propiedad y acciones irreversibles.
- No confirmar una acción hasta recibir respuesta del servidor.

Al reconectar: autenticar, revisar sesión, enviar cola compatible, deduplicar, revalidar reglas y permisos, resolver conflictos y mostrar qué se aceptó, rechazó o requiere intervención. Nunca reproducir automáticamente una acción caducada.

El almacenamiento del navegador puede ser limpiado o limitado. El servidor sigue siendo la copia oficial; los datos locales son temporales y no sustituyen backups. Al cerrar sesión se borran datos privados temporales según política y se evita guardar secretos, contraseñas o datos de pago en caché.

## 7. Explicación de cada aplicación

Cada app tendrá un centro “Qué es / Para qué sirve / Cómo funciona / Requisitos / Costes / Privacidad / Ayuda”. Si una operación tiene comisión, coste, tiempo o requisito geográfico, se muestra antes de confirmar.

## 8. Criterios de aceptación

- Se puede instalar la PWA y abrirla sin conexión tras la primera carga, dentro de capacidades del navegador.
- Los datos cacheados se muestran con su antigüedad.
- La app no simula saldos ni confirma operaciones económicas offline.
- Las acciones en cola son idempotentes y caducan correctamente.
- Las notificaciones ordinarias vencen a las 24 horas y sus acciones se revalidan.
- El usuario puede restaurar una plantilla de teléfono tras reorganizarlo.
- Los anuncios globales respetan frecuencia, público, caducidad y opción de cierre.
- Las novedades muestran diferencias reales entre versiones y permanecen consultables.


## 9. Catálogo ampliado

La lista canónica de apps y su propósito está en el documento 28. Deben añadirse, cuando cada módulo exista: Revolico, Mercado Estatal, Bodega, Oficina de Correos, Energía del Hogar, Encuestas, Elecciones, Eventos, Academia/Ayuda, Soporte, Donaciones y Tienda NEM con solicitud manual pendiente de aprobación. El Dashboard administrativo es una aplicación separada para roles privilegiados y no aparece en el teléfono ordinario.


## 10. Ampliación social, banca y radio

El catálogo canónico de teléfono incluye amistades/perfiles, Némesis Social, grupos/comunidades, salas de texto, fiestas, dominó, Ahorro/Préstamos dentro de Némesis Bank y Radio (fase futura). La app Radio no inicia sonido sin interacción explícita del usuario. Véanse docs/social/36, docs/economy/37 y docs/audio/38. La tarjeta pública de perfil nunca muestra saldo bancario, ahorro, deuda o dirección privada.

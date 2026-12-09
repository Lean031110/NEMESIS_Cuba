# 28 — Experiencia integral, sitio principal, ciudades y catálogo de aplicaciones

**Estado:** especificación de producto para F0. Desarrolla requisitos del propietario; no significa que exista una web o aplicación implementada.

## 1. Principio de experiencia

NÉMESIS CUBA debe sentirse como una vida virtual continua, no como una colección de menús inconexos. El mapa es el espacio físico; el teléfono virtual organiza servicios; los edificios representan servicios que también deben poder visitarse; el servidor conserva la verdad de lo que ocurre.

Toda función tendrá una explicación dentro del juego. El jugador debe conocer qué es, para qué sirve, qué necesita, cuánto cuesta, cuánto tarda, dónde puede usarla, qué consecuencias tiene y cómo pedir ayuda. No debe tener que adivinar reglas económicas ni desplazarse para descubrir un requisito oculto.

## 2. Sitio público antes de iniciar sesión

La portada pública será rápida, móvil primero y ligera. Secciones:

1. **Inicio:** identidad del juego, captura real del prototipo cuando exista, propuesta de valor y botones claros para jugar, registrarse o iniciar sesión.
**Público internacional:** explicar que es un simulador social inspirado en la Cuba contemporánea, para cubanos y personas de otros países; distinguir realidad investigada y ficción.
2. **Cómo se juega:** explicación breve de personaje, ciudades, empleo, negocios, vivienda, economía y vida social.
3. **Mapa de Cuba:** provincias, municipio especial, ciudades disponibles y estado de desarrollo de cada zona. No mostrar como terminadas las áreas aún no implementadas.
4. **Noticias y eventos:** anuncios del servidor, cambios, calendario de eventos y notas de versión.
5. **Estado del servicio:** disponibilidad, latencia general, mantenimiento, incidentes conocidos y fecha de actualización.
6. **Ayuda:** preguntas frecuentes, tutorial inicial, manuales de apps y contacto de soporte.
7. **Apoyo comunitario:** mostrar la fase real, el próximo hito, su presupuesto, el destino previsto de los fondos, avances y reportes. Mostrar un mecanismo para aportar solo después de superar el gate legal, financiero y de proveedor. El apoyo no concede ventajas y no se presenta como donación benéfica ni como ingreso personal del creador.
8. **Cuenta:** registro, acceso, recuperación segura y política de privacidad.
9. **Información legal:** términos, privacidad, reglas comunitarias, clasificación por edades, licencias y aviso de moneda ficticia.
10. **¿Por qué se llama Némesis?:** explicación breve de la idea «el mundo que recuerda», su inspiración en el equilibrio y las consecuencias, y el acrónimo ficticio. El texto debe seguir docs/PRODUCT_IDENTITY_AND_NAME.md, sin presentar el acrónimo como etimología histórica.

La portada no debe cargar el motor del juego, cientos de sprites ni conexiones WebSocket antes de que el jugador pulse «Jugar».

## 3. Entrada al mundo

Tras iniciar sesión, el jugador ve una pantalla de carga breve, selección de personaje si procede, avisos críticos y el mapa en su ubicación persistente. En pantalla se priorizan:

- mapa 2D y personaje;
- barra de estado con hora de Cuba, conexión, energía, salud y ánimo;
- acceso fijo al teléfono;
- objetivo o misión activa, si el jugador desea mostrarla;
- indicación visible de datos desactualizados cuando exista caché.

La interfaz nunca debe cubrir permanentemente el área de juego en móvil. En PC el teléfono puede aparecer en una esquina y ampliarse; en móvil abre un panel o pantalla completa.

## 4. Catálogo de apps del teléfono

Las apps se pueden ordenar, mover, ocultar en carpetas y restaurar. Las funciones esenciales siempre se encuentran por búsqueda.

| App | Para qué sirve |
|---|---|
| Mapa | Ver barrio, ciudades, edificios, rutas y ubicación propia autorizada |
| Misiones | Tutorial, objetivos de historia, trabajos y progreso personal |
| Notificaciones | Avisos de empleo, correo, remesas, compras, viajes, eventos y seguridad |
| Mi perfil | Avatar, reputación, habilidades, logros y privacidad |
| Némesis Bank | Cuenta CUP, pagos, transferencias, historial y recibos |
| CADECA | Cotización y conversión NEM→CUP-R cuando esté habilitada |
| Revolico | Clasificados y anuncios de venta/alquiler publicados por jugadores |
| Mercado Estatal | Ofertas de venta al Estado a precios y cupos publicados |
| Bodega | Mandados semanales, inventario doméstico y consumo de alimentos |
| Oficina de Correos | Recoger remesas del juego, consultar avisos y correspondencia |
| Vivienda | Contrato, alquiler, compra, ocupantes, decoración y mantenimiento |
| Energía del Hogar | Medidor, consumo, factura, apagones, paneles y baterías |
| Trabajo | Vacantes, contratos, turnos, asistencia, salarios y referencias |
| Negocios | Empresa, empleados, proveedores, inventario, producción y sucursales |
| Educación | Escuela, cursos, títulos, formación técnica y universidad |
| Salud | Policlínico, hospital de referencia, farmacia, citas y estado vital ficticio |
| Transporte | Paradas, terminales, rutas, vehículos, combustible y viajes |
| Némesis Social | Publicaciones/reels textuales, comentarios, grupos y perfiles |
| Publicidad | Campañas de negocios y estadísticas de anuncios |
| Noticias | Comunicados del servidor, gobierno virtual y cambios de versión |
| Encuestas | Consultas semanales y resultados agregados |
| Elecciones | Candidatos, propuestas, padrón, votación y resultados |
| Eventos | Ferias, torneos, cultura, mantenimiento y actividades comunitarias |
| Ayuda / Academia | Tutoriales, glosario, manuales y búsqueda de soluciones |
| Soporte | Reportar bugs, errores, abuso, estafas o cuenta comprometida |
| Tienda NEM | Solicitudes manuales de recarga y catálogo premium, apagada hasta aprobar los requisitos |
| Donaciones | Aportaciones voluntarias separadas de NEM y sin ventaja de juego |
| Ajustes | Accesibilidad, privacidad, controles, datos, sonido y notificaciones |

La app de Administración no aparece para jugadores normales: es un panel separado, protegido y accesible solo a roles autorizados.

## 5. Catálogo de establecimientos por escala urbana

La cobertura debe ser funcional, no decorativa. Se aplican niveles para no colocar un aeropuerto, universidad u hospital completo en cada asentamiento pequeño.

### Nivel A — localidad y barrio

Viviendas y apartamentos, bodega, oficina de correos o agencia permanente de recogida, parada de autobús, restaurante/comedor, consultorio o punto de salud, área verde/parque pequeño, punto de servicio eléctrico y circuito/subestación de distribución. Debe haber presencia bancaria mediante sucursal, agencia, cajero o terminal atendido. En asentamientos pequeños pueden ser instalaciones compactas, pero los servicios básicos deben existir.

### Nivel B — ciudad o cabecera municipal

Incluye el nivel A y, como mínimo, una agencia bancaria funcional, bodega, oficina de correos, oficina de servicios eléctricos, subestación o nodo de distribución, restaurante, terminal o parada principal, policlínico, farmacia, escuela, estación de policía, mercado, parque, oficina municipal de trámites y viviendas de varios tipos.

### Nivel C — capital provincial

Incluye el nivel B y añade hospital de mayor capacidad, universidad o campus, terminal interprovincial, aeropuerto/terminal aéreo del juego, centro administrativo provincial, estación de bomberos/rescate, centro comercial, instalaciones culturales y deportivas, discoteca o espacio nocturno y zonas principales de publicidad.

La terminal aérea en cada capital provincial es una regla de diseño del juego: no afirma que todas esas ciudades tengan hoy un aeropuerto real ni obliga a reproducir su infraestructura actual.

### Electricidad y generación

Cada ciudad tendrá un punto visible de servicio eléctrico y una subestación/nodo de distribución. Las centrales generadoras se sitúan en nodos regionales o nacionales y alimentan la red; no se construye una gran central térmica en cada ciudad. La diferencia entre central, subestación y oficina de atención se explica en el juego.

La lista exacta de localidades jugables se cerrará con el inventario geográfico de municipios. La cobertura mínima se valida por cada cabecera municipal y por los asentamientos que se incluyan como ciudades jugables.

### 5.1 Identidad visual compartida de establecimientos

Los establecimientos del mismo arquetipo usan el mismo prefab exterior en todas las provincias y municipios. La sucursal de Némesis Bank de Camagüey debe verse igual que una sucursal equivalente de La Habana; la misma regla se aplica a CADECA, bodegas, mercados, correos, salud, educación, oficinas y demás estructuras equivalentes.

La escala urbana determina qué servicios existen y con qué capacidad, no una fachada provincial alternativa. Horarios, personal, colas, inventario, presupuesto, precios, disponibilidad y otros comportamientos pueden cambiar por localidad mediante datos del servidor. El entorno puede ser `INLAND` o `COASTAL`; únicamente el perfil costero incorpora mar, litoral, playa o instalaciones marítimas cuando sean geográficamente pertinentes.

La referencia obligatoria para arte, catálogo y aceptación es [VIS-001](architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md).

## 6. Búsqueda y directorio

El teléfono tendrá un buscador común para personas, negocios, productos, empleos, instituciones, eventos, rutas y manuales. Los filtros principales serán provincia, ciudad, categoría, precio, horario, distancia, requisitos y disponibilidad. Nunca se revela la dirección privada exacta de una vivienda.

## 7. Publicidad visible en la ciudad

Se reservarán espacios fijos para anuncios en zonas de tránsito alto de cada provincia: plazas, avenidas comerciales, terminales, parques, centros de estudio y áreas donde el sistema mida concentración de jugadores. Cada espacio tiene ID, tamaño, ubicación, periodo, audiencia, cuota de frecuencia y estado. Los negocios de jugadores pueden pagar campañas con CUP del juego, que funcionan como sumidero económico y no como ingreso real del servidor. Los anunciantes externos solo pueden contratar y pagar mediante una ruta comercial/legal admisible. La publicidad del servidor y los comunicados de servicio público rellenan espacios no vendidos. Los anuncios pagados se identifican claramente y no tapan rutas, diálogos, pagos ni acciones críticas.

## 8. Regla de coherencia

No se anuncia en la interfaz un edificio, app, botón, horario o servicio si todavía no existe un endpoint o una interacción definida que lo respalde. Si una función está planificada, se muestra como «Próximamente» o se oculta mediante feature flag.

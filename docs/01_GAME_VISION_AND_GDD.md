# 01 — Visión del juego y Game Design Document

## 1. Fantasía central

“Construye una vida en una Cuba virtual que nunca se detiene.” El jugador no es un héroe que salva el mundo: es una persona que nace con determinadas circunstancias, elige cómo ganarse la vida, administra su tiempo, busca vivienda, se relaciona con la economía y toma decisiones cuyas consecuencias se reflejan en un país compartido.

El objetivo es generar historias emergentes: una persona puede empezar buscando su primer empleo, ahorrar para alquilar una habitación, estudiar una profesión, abrir un pequeño negocio, viajar a otra provincia, invertir, contratar a otros jugadores o llegar a administrar una empresa grande. No hay una única ruta correcta ni un final obligatorio.

## 2. Identidad

- Título: **NÉMESIS CUBA**.
- Género: simulador de vida persistente + economía social + mundo abierto multijugador.
- Modelo: un mundo nacional compartido, con regiones/provincias lógicas.
- Plataforma inicial: navegador web, móvil primero; PC también.
- Cámara/renderizado: **mundo 2D pixel art con proyección isométrica 2.5D**, rombos 2:1 y tile de referencia 32×16, según [VIS-002](design/ISOMETRIC_PIXEL_ART_DIRECTION.md). No implementar 3D. La cuadrícula lógica X/Y sigue siendo ortogonal; la proyección se aplica solo al renderizador y no modifica movimiento, pathfinding, colisiones ni autoridad del servidor. La dirección está aprobada, pero la migración completa de escenas solo se considera implementada cuando exista evidencia en `main`.
- Edad mínima, moderación y consentimiento: pendientes de validación legal; la audiencia internacional ya está definida como destino del producto.
- Sostenibilidad: el destino es un proyecto apoyado por la comunidad, sin enriquecimiento personal del creador. Las aportaciones voluntarias, si se habilitan, financiarán únicamente costes y mejoras documentados; no comprarán ventajas. La política canónica está en [PRODUCT_VISION_AND_COMMUNITY_SUSTAINABILITY.md](PRODUCT_VISION_AND_COMMUNITY_SUSTAINABILITY.md).
- Audiencia: jugadores de Cuba, la diáspora y cualquier país; experiencia internacional y cultural, no exclusivamente local.

La identidad verbal y el significado canónico del nombre se desarrollan en [PRODUCT_IDENTITY_AND_NAME.md](PRODUCT_IDENTITY_AND_NAME.md). **NÉMESIS es el mundo que recuerda:** una sociedad persistente donde las decisiones de sus habitantes dejan huella. En la ficción, el nombre también expande como **Núcleo de Experiencias, Memoria, Evolución, Sociedad, Identidad y Simulación**; es un acrónimo narrativo propio, no la etimología griega de la palabra.

**Lema principal:** «El mundo no se detiene por ti. Pero nunca será el mismo después de ti».

## 3. Fantasía y pilares

1. **Vida creíble:** las decisiones cotidianas tienen coste y consecuencias.
2. **Economía viva:** bienes, empleo, negocios, escasez, salarios, impuestos, ahorro y mercados responden a oferta y demanda.
3. **Territorio cubano reconocible:** provincias, municipios, ciudades, barrios, rutas e instituciones.
4. **Autonomía:** el mundo sigue trabajando mientras el jugador está offline.
5. **Justicia sistémica:** reglas iguales, explicables y auditables; no manipulación secreta.
6. **Accesibilidad:** una interfaz móvil clara y un teléfono virtual como centro de gestión.
7. **Expansión sin reinicios globales:** funcionalidades modulares y despliegues progresivos.
8. **Descubrimiento cultural respetuoso:** mostrar vida cotidiana cubana con diversidad, contexto y equilibrio; sin postal artificial, propaganda ni explotación de las dificultades.
9. **Comunidad internacional:** perfiles, amistades, convivencia, hogares y familia voluntaria, con privacidad, consentimiento y moderación.
10. **Sostenibilidad comunitaria:** crecer mediante apoyo voluntario y transparente, sin pay-to-win ni beneficio personal del creador.

## 4. Experiencia de entrada

### Página pública

La página de inicio debe ser una web completa y no solo un botón de login. Componentes:
- Cabecera con marca, navegación, estado del servicio y botón **Jugar**.
- Hero con arte del mundo, descripción breve y CTA.
- Indicadores públicos: jugadores conectados ahora, cuentas/ personajes activos (solo agregados), estado de servidores y versión actual.
- Noticias, anuncios, eventos, notas de actualización y calendario.
- Tarjeta pública de perfil compartible, privacidad visible y enlace que puede enviarse fuera del juego.
- Sección de apoyo al proyecto, con estado real, presupuesto, hitos y reportes; solo habilitar aportaciones cuando el gate legal/financiero esté superado.
- Blog/diario de desarrollo.
- “Cómo se juega”, características, mapa de provincias y próximos sistemas.
- Preguntas frecuentes, reglas, normas de comunidad, privacidad y términos.
- Sección de seguridad/estado del servicio y cambios recientes.
- Footer con enlaces y contacto de soporte.

Los contadores se obtienen de telemetría agregada del servidor; no exponer correo, teléfono, nombre real, IP ni actividad privada.

### Flujo de registro y acceso

1. El visitante pulsa Jugar.
2. Puede iniciar sesión o crear cuenta.
3. Registro obligatorio: nombre de usuario único, correo y contraseña. Nombre completo y teléfono son datos privados opcionales: solo se solicitarán si una finalidad concreta y una revisión de privacidad/legal justifican su necesidad.
4. Inicio de sesión por nombre de usuario o correo más contraseña.
5. Verificación de correo y recuperación segura.
6. Creación del personaje: nombre visible igual al nombre de usuario, provincia de origen seleccionada y aceptación de reglas.
7. El sistema asigna de forma reproducible un paquete inicial aleatorio dentro de bandas equilibradas.
8. El personaje aparece en un punto residencial seguro de la provincia elegida.
9. Tutorial breve: teléfono, mapa, perfil, banco, empleo y primer objetivo.

La cuenta y el personaje son entidades separadas. Para la primera versión se recomienda un personaje activo por cuenta; múltiples personajes quedan para después.

## 5. La interfaz del teléfono

Un teléfono virtual permanece visible en una esquina de la pantalla. Debe ser accesible con un toque, con modo compacto para móviles y sin tapar controles importantes. No será el único medio para todo: las acciones contextuales también pueden aparecer al tocar objetos del mundo.

Apps iniciales del teléfono:
- Perfil y estado personal.
- Banco/Némesis Bank.
- Empleo y formación.
- Mapa, viajes y transporte.
- Vivienda y propiedades.
- Negocios.
- Mercado e inversiones.
- Salud y citas.
- Trámites/leyes del juego.
- Mensajes y notificaciones.
- Noticias y eventos.
- Social: amistades, grupos, salas de chat de texto y perfiles.
- Radio opcional (fase futura), con emisora gratuita y acceso de catálogo sujeto a derechos.
- Rankings y estadísticas.
- Ajustes, privacidad, soporte.

Los módulos no habilitados muestran “Próximamente” de forma honesta; nunca botones muertos.

## 6. El bucle principal

**Entrar → revisar situación → elegir actividad → ejecutar/esperar → recibir consecuencias → administrar recursos → planificar el siguiente paso.**

Ejemplos de actividades:
- Acudir a un turno de trabajo.
- Estudiar y mejorar requisitos para otro puesto.
- Comprar comida o artículos.
- Pagar renta, electricidad u obligaciones simuladas.
- Ahorrar o invertir.
- Viajar a otra provincia por empleo, comercio o turismo.
- Abrir/abastecer un negocio.
- Comprar o alquilar una vivienda.
- Solicitar un servicio de salud.
- Participar en eventos públicos del mundo.

Cada actividad necesita propósito, duración, coste, riesgo, recompensa, dependencias, alternativa y condición de cancelación.

## 7. Progresión

La progresión debe surgir de habilidades, credenciales, reputación profesional, patrimonio, relaciones, experiencia y oportunidades. Evita niveles genéricos que hagan que un jugador antiguo gane siempre. Los nuevos deben encontrar rutas de entrada y especialización.

Los paquetes de inicio pueden variar en:
- Nivel educativo/credenciales iniciales.
- Situación residencial inicial.
- Ahorros iniciales dentro de rangos pequeños y equilibrados.
- Habilidades básicas.
- Oportunidades locales y contactos NPC.

No debe haber premios aleatorios de valor extremo, ni provincia de origen con ventaja económica injusta. Usa semillas reproducibles y distribución revisada por simulación.

## 8. Alcance inicial y exclusiones

En la primera versión jugable se prioriza: cuenta/personaje, página pública, teléfono, mapa nacional, territorios conectados, viaje, reloj, banco, economía mínima, empleo básico y vivienda inicial.

No se exige al primer MVP:
- Voz, vídeo, adjuntos multimedia ni chat abierto sin moderación. Las salas de texto se incorporan por fase tras pruebas de moderación y escalado.
- Radio con catálogo comercial hasta aprobar licencias.
- 3D fotorealista.
- Reproducción de toda la ciudad calle por calle.
- Trading de activos reales o criptomonedas.
- Integración automática con pagos bancarios reales. El flujo manual de NEM está especificado aparte y queda bloqueado por gates.
- Simulación médica clínica detallada.
- Generación de contenido con LLM.
- Multijugador competitivo de combate.

## 9. Éxito del producto

El producto es exitoso cuando la simulación produce decisiones interesantes sin explotar a los jugadores con esperas arbitrarias, la economía puede sostenerse, el mapa nacional es transitable, el sistema funciona en móviles, y se pueden añadir módulos sin reiniciar el mundo completo.

# 29 — Misiones, eventos, encuestas y elecciones

**Estado:** diseño funcional F0. Los calendarios y recompensas definitivos requieren pruebas de retención saludable y economía.

## 1. Propósito del contenido continuo

El mundo debe ofrecer razones variadas para volver, pero no castigar a quien no puede conectarse. La continuidad se logra con metas de largo plazo, historias, empleos, relaciones, negocios, cambios urbanos, eventos y decisiones comunitarias; no mediante alarmas constantes, pérdida de rachas o tareas obligatorias cada pocas horas.

Cada misión o evento debe tener: ID, versión, descripción, objetivo, condiciones previas, pasos, lugar, ventana temporal, coste, recompensa, fuente presupuestaria, límite de repetición, criterios de cierre, ayuda contextual y registro de auditoría.

## 2. Tipos de misiones

1. **Tutorial de inicio:** moverse, usar el teléfono, entrar en una bodega, conseguir comida, visitar el banco, abrir una cuenta, descansar y llegar a un empleo. Guiado, pausado y repetible desde Ayuda.
2. **Historia personal:** trayectoria del personaje, llegada a la ciudad, búsqueda de vivienda, estudios, primer empleo y primeras relaciones.
3. **Trabajo y carrera:** turnos, entregas, atención al cliente, formación, ascensos, mantenimiento y cumplimiento de contratos.
4. **Negocios:** encontrar proveedor, comprar insumos, producir, publicar en Revolico, vender, pagar gastos y fidelizar clientes.
5. **Cadenas de suministro:** llevar materia prima a una fábrica, transportar carga, reponer un comercio o entregar productos a un comprador estatal.
6. **Comunidad:** limpiar o mejorar una plaza, organizar un torneo, ayudar en una feria o coordinar una actividad del barrio.
7. **Servicios y emergencias:** reportar un apagón simulado, trasladar suministros, reparar una avería o apoyar una campaña de prevención.
8. **Educación:** completar cursos, conseguir credenciales y demostrar habilidades.
9. **Sociales:** conocer vecinos, participar en dominó casual, comentar una publicación o formar un grupo.
10. **Exploración:** visitar edificios, descubrir zonas, rutas, parques y lugares culturales.
11. **Gobierno y ciudadanía:** leer una propuesta, participar en una encuesta, asistir a una reunión y votar en elecciones.
12. **Legado y largo plazo:** desarrollar un negocio, formar un hogar voluntario, mejorar una vivienda, crear una cadena de sucursales o dejar un legado al sucesor.

Las recompensas se diferencian: experiencia de habilidad, reputación contextual, artículos de inventario, CUP presupuestado, cosméticos o desbloqueo de contenido. Una misión no produce CUP ilimitado por repetición. Las tareas de alto valor tienen cupo, coste o presupuesto.

## 3. Ciclos y ventanas de contenido

- **Continuas:** historia, carrera, negocios, vivienda, relaciones y exploración; no caducan por desconexión.
- **Diarias opcionales:** actividades pequeñas con límite de recompensa; no se pierde progreso permanente al faltar un día.
- **Semanales:** proyectos comunitarios, torneos, objetivos de barrio y encuestas.
- **Temporadas:** festivales, campañas culturales, cambios de catálogo, retos empresariales y capítulos narrativos.
- **Emergencias:** averías, interrupciones de servicio, incidentes meteorológicos ficticios o falta temporal de suministros.
- **Eventos editoriales:** noticias, aniversarios, inauguraciones y actualizaciones publicados por Administración.

Las notificaciones se agrupan. La app permite silenciar categorías y establecer horario de descanso. Los recordatorios de servicio no deben convertirse en spam.

## 4. Catálogo de eventos

| Familia | Ejemplos | Qué cambia |
|---|---|---|
| Cultural | fiesta de barrio, concierto textual, feria, exposición | afluencia y consumo local |
| Deportivo | torneo de dominó, carrera recreativa, campeonato | clasificación y reputación deportiva |
| Económico | feria de empleo, mercado agrícola, jornada de proveedores | oferta, demanda y contratos |
| Comunitario | limpieza del parque, reparación de cancha, asamblea | presupuesto y bienestar del barrio |
| Educativo | matrícula, feria universitaria, cursos | cupos y credenciales |
| Energético | mantenimiento de circuito, avería, campaña de ahorro | distribución y consumo |
| Transporte | salida especial, retraso, reparación de ruta | itinerarios y tiempos |
| Comercial | apertura de sucursal, campaña de descuentos, liquidación | inventario y anuncios |
| Institucional | consulta pública, elección, rendición de cuentas | participación y gobierno virtual |
| Estacional | lluvias, calor, temporada turística ficticia | ambiente y demanda, con impacto limitado |

Cada evento indica organizador, fecha local, aforo, requisitos, premios, coste, presupuesto, reglas, estado, incidencias y explicación. Los eventos que modifican precios, servicios o presupuesto requieren simulación previa.

## 5. Encuestas semanales

Cada semana el sistema puede publicar una consulta sobre transporte, horarios, parques, servicios, comercio, actividades culturales o prioridades de inversión. La encuesta muestra pregunta, opciones, ámbito, plazo, quién puede votar, si es anónima y cómo se usarán los resultados.

Los resultados se publican agregados. La Administración debe añadir una respuesta: aceptar, planificar, probar, posponer o rechazar, con motivo. La encuesta es consultiva; no cambia automáticamente una política ni autoriza gasto. Las consultas que sí sean vinculantes deben indicarlo antes de votar y tener presupuesto/competencias definidos.

## 6. Elecciones del mundo virtual

### Estructura

- **País:** un Gobierno Central, dirigido por una autoridad nacional (presidente o cargo equivalente).
- **Provincia:** un gobierno autónomo por cada una de las 15 provincias, dirigido por un gobernador/presidente provincial o cargo equivalente.
- **Isla de la Juventud:** administración territorial equivalente, respetando su condición de municipio especial.
- **Ciudad/municipio:** dirigentes y representantes locales según la escala y las competencias delegadas.
- **Barrio:** un presidente o representante de barrio cuando la participación y la carga de gobierno lo justifiquen.

La existencia de los niveles nacional y provincial/territorial es una decisión de arquitectura (NC-098), no una opción condicionada a población. La cantidad de cargos auxiliares, comités o representantes municipales sí puede escalar según población y carga de gobierno.

La elección es una mecánica cívica ficticia del juego. No representa, sustituye ni describe procedimientos electorales de la República de Cuba.

### Funciones de los cargos

El Gobierno Central fija el marco nacional y competencias. Los gobiernos provinciales administran presupuestos locales y reglas expresamente delegadas, sin invadir otras provincias. La administración de Isla de la Juventud ejerce atribuciones equivalentes dentro de su jurisdicción especial. Los mecanismos de selección de gobernador/presidente provincial y de la autoridad nacional quedan pendientes de una decisión de gobernanza; no se deben inferir a partir de las elecciones municipales.

Los representantes pueden proponer proyectos, priorizar una partida presupuestaria previamente asignada, convocar reuniones, organizar eventos y responder encuestas. No pueden crear CUP, alterar saldos de bancos o jugadores, usar el presupuesto de otra jurisdicción, emitir NEM/CUP-R, confiscar propiedades, sancionar jugadores ni cambiar las reglas nacionales. Las reglas locales solo se aplican dentro del territorio, dentro de las competencias delegadas y con versión, vigencia, simulación/auditoría y rollback. Las acciones con impacto económico necesitan presupuesto, aprobación y auditoría. Los bancos provinciales y sus libros no están bajo edición directa del gobernador: Némesis Bank administra los depósitos; el BCN supervisa; las tesorerías administran fondos públicos. Las estadísticas provinciales se agregan en el panel nacional sin exponer datos personales.

### Integridad

Una cuenta elegible equivale a un voto por elección y circunscripción. Se fijan requisitos transparentes de residencia virtual, antigüedad y actividad legítima; nunca se compra elegibilidad con NEM. El voto es secreto, los resultados son agregados, las candidaturas y propuestas son públicas y las actas pueden auditarse sin revelar el voto individual. Se establecen campaña, periodo de silencio, cierre, escrutinio, impugnación y apelación.

### Calendario propuesto

El primer prototipo puede probar mandatos de 30 días reales y una ventana de votación de 48 horas, ambos configurables. Son parámetros de juego, no decisiones irrevocables. El calendario final depende del tamaño de población y de las pruebas de participación. Si no hay candidatos o votantes suficientes, se usa una administración provisional NPC claramente identificada; nunca se inventan votos de jugadores.

## 7. Generación de misiones mediante IA

La IA puede seleccionar plantillas, dificultad, NPC, ubicación, recursos requeridos y diálogos de contexto. Las condiciones y recompensas se calculan con reglas deterministas. Un LLM no crea CUP, no cambia el inventario, no aplica sanciones y no decide una elección. Todo contenido generado pasa por validación, lista permitida y registro de versión.

## 8. Criterios de aceptación

- Una misión repetida no duplica su recompensa.
- El jugador ausente puede retomar misiones no caducadas.
- Los eventos tienen presupuesto y cierre verificables.
- Las encuestas muestran cómo se utilizarán los resultados.
- Una elección se puede auditar y repetir con la misma evidencia.
- Ningún cargo elegido puede cambiar directamente el ledger ni sancionar sin procedimiento.

# 22 — Backlog vivo, riesgos, omisiones y oportunidades de mejora

**Estado:** registro vivo de F0. No autoriza implementar automáticamente cada elemento.  
**Propósito:** que las ideas futuras no se pierdan y que cada ampliación se incorpore de forma coherente, priorizada y comprobable.

## 1. Cómo utilizar este backlog

Cada entrada contiene prioridad, dependencia y condición para pasar a diseño detallado. Las prioridades son:
- **P0 — Bloqueo:** resolver antes de implementar el núcleo afectado.
- **P1 — Base:** incluir en la arquitectura o MVP temprano.
- **P2 — Expansión:** planificar después de demostrar estable el núcleo.
- **P3 — Futuro:** reservar extensión, sin construir por ahora.

Toda nueva idea se evalúa por valor jugable, coste operativo, efecto económico, privacidad, legalidad, accesibilidad, conectividad, superficie de abuso y pruebas. Los elementos de P0 pueden bloquear una función concreta sin bloquear el resto del juego.

## 2. Riesgos transversales prioritarios

| ID | Prioridad | Riesgo u omisión | Prevención / tarea necesaria | Depende de |
|---|---|---|---|---|
| R-001 | P0 | CUP creado sin contrapartida o sumideros insuficientes | simulador económico de varios años, límites de emisión, doble partida, catálogo de fuentes/sumideros y pruebas de inflación | economía |
| R-002 | P0 | NEM transforma dinero real en ventaja económica o apuesta | no conversión, no transferencia, cosméticos no productivos, libro separado, compra desactivada hasta aprobación | premium/legal |
| R-003 | P0 | Pagos incompatibles con la ubicación o el estatus legal de operador/usuario | análisis por jurisdicción, elegibilidad de proveedor y comprador, revisión contractual; no falsear país, entidad ni domicilio | NEM |
| R-004 | P0 | El cliente modifica saldos, ubicación, velocidad, resultados o inventario | autoridad servidor, pruebas de cliente manipulado, validación en endpoints y WebSocket, ledger y trazabilidad | plataforma |
| R-005 | P0 | La supuesta seguridad total crea falsa confianza | threat model independiente, pentest, bug bounty solo cuando sea sostenible, respuesta a incidentes y apelaciones | seguridad |
| R-006 | P0 | Casino/lotería mal clasificados o no permitidos | investigación legal por país/canal, edad mínima, geobloqueo si corresponde; feature flags off hasta aprobar | ocio/legal |
| R-007 | P0 | Moderación insuficiente para red social, comentarios y La Calle | normas, reportes, bloqueo, filtros, apelación, herramientas del moderador y protección contra acoso/estafa | social |
| R-008 | P0 | Backups existen pero nunca se restauran | pruebas regulares de recuperación, RPO/RTO definidos y simulacros de fallo | operación |
| R-009 | P1 | Diferencias de hora, tareas duplicadas o pérdida de progreso | UTC interno, America/Havana en UI, scheduler durable, idempotencia, replay y pruebas DST | tiempo |
| R-010 | P1 | La escala de juego exige servidores más caros de lo previsto | benchmark por dispositivo y carga, coste por 100/500/1k concurrentes, límites de mundo y presupuesto | arquitectura |
| R-011 | P1 | Funciones offline muestran información engañosa | timestamp de caché, etiquetas de dato antiguo, cola local solo para borradores/intenciones seguras | PWA |
| R-012 | P1 | El abuso de cuentas nuevas contamina mercado y comunidad | confianza por hitos legítimos, límites progresivos, revisión y apelación; nunca pagar NEM para desbloquear confianza | seguridad |
| R-013 | P1 | La publicidad interrumpe o manipula al jugador | frecuencia máxima, etiqueta clara, cierre, control del usuario, exclusiones de flujo crítico y medición de fatiga | anuncios |
| R-014 | P1 | La economía regional genera arbitraje trivial | coste de carga, distancia, combustible, stock, caducidad, almacenamiento y límites anti-colusión | logística |
| R-015 | P1 | El progreso social depende de popularidad previa | feed diverso, distribución a creadores nuevos y recompensas por calidad/audiencia auténtica, no conteo bruto | social |
| R-016 | P1 | El juego se vuelve obligatorio por necesidades/timers | periodo de gracia, progresión offline moderada, no castigos irreversibles y accesibilidad | vida |
| R-017 | P1 | Datos privados mezclados con perfil público y telemetría | separación de datos, retención, minimización, permisos y acceso auditado | identidad |
| R-018 | P1 | El administrador puede manipular economía sin control | RBAC, doble aprobación, registros de auditoría y política de corrección contable | operaciones |
| R-019 | P2 | Desbalance de recursos entre provincias | sensores regionales, inversiones públicas, logística y simulación de impacto territorial | economía/ciudad |
| R-020 | P2 | Saturación de contenido, notificaciones y anuncios | cuotas, digest/resumen, prioridades y controles individuales | teléfono/social |
| R-021 | P2 | Acumulación de módulos produce complejidad inmanejable | arquitectura modular monolítica inicialmente, contratos versionados y revisión de dependencias | arquitectura |
| R-022 | P2 | Contenido de terceros pierde licencia o cambia condiciones | inventario de assets, snapshots de licencia, atribuciones y auditoría periódica | contenido |

## 3. Sistemas que conviene evaluar y podrían faltar

### 3.1 Tutorial, onboarding y misiones
- Introducción guiada sin saturar al jugador.
- Misiones de aprendizaje: caminar, entrar en banco, conseguir empleo, comprar comida, descansar, usar transporte.
- Misiones diarias/semanales opcionales, sin convertirlas en obligación de inicio de sesión.
- Objetivos de largo plazo y logros permanentes.
- El tutorial no debe regalar CUP ilimitado ni saltarse verificaciones.
- Panel de ayuda y glosario de términos económicos.

**Prioridad:** P1. Depende de personaje, mapa, empleo, comercio y teléfono.

### 3.2 NPC y vida urbana
- Residentes y trabajadores NPC con horarios razonables.
- Tráfico peatonal y actividad por franjas horarias.
- Comercios, oficinas y servicios con horarios/capacidad.
- Conversaciones mediante opciones estructuradas y respuestas moderadas; no es obligatorio usar LLM.
- Rutinas simplificadas con coste de CPU controlado y simulación por eventos, no un tick pesado por cada NPC cada segundo.
- Reacciones a precios, empleo, apagones y eventos locales.

**Prioridad:** P1/P2. Depende de mapa, scheduler y presupuesto de CPU.

### 3.3 Clima, calendario y eventos
- Calendario del mundo, temporadas y días festivos ficticios.
- Lluvia, calor y condiciones que afecten rutas o consumo de forma moderada.
- Eventos culturales/deportivos, ferias, torneos, campañas de empleo y mantenimiento.
- Debe distinguirse el clima ficticio del real; no copiar previsiones reales como dato jugable sin fuente y licencia.
- Evitar penalizaciones regionales extremas por eventos aleatorios.

**Prioridad:** P2. Depende de reloj, catálogos de eventos y ciudad.

### 3.4 Servicios públicos y resiliencia urbana
- Electricidad, agua, conectividad, saneamiento, transporte y recogida de residuos como subsistemas potenciales.
- Widget de apagón solo cuando exista una incidencia confirmada en el mundo ficticio.
- Incidencias por barrio con inicio, alcance, previsión, alternativas y compensaciones coherentes.
- Las interrupciones no deben destruir inventarios indiscriminadamente ni volver inútil una provincia.
- La infraestructura futura afecta fábricas, frío, negocios, salud, producción y calidad de vida.

**Prioridad:** P2. Depende de economía y operaciones.

### 3.5 Salud y servicios médicos del juego
- Red de policlínicos, hospitales de referencia, ambulancias como evento simplificado y servicios por capacidad.
- Costes, distancia, espera y derivación desde municipios pequeños.
- Salud ficticia y abstracta; no es consejo médico ni simulación clínica.
- Nada de muerte permanente en la primera versión; la salud baja limita acciones y activa recuperación/atención.

**Prioridad:** P2. Depende de mapa, necesidades y economía.

### 3.6 Educación y carrera
- Escuelas, cursos, universidades y certificaciones ficticias.
- Requisitos verificables para puestos de trabajo.
- Formación con tiempo, coste, materiales y becas presupuestadas.
- Historial de credenciales y validación de empleadores.
- No permitir comprar diplomas con NEM.

**Prioridad:** P1/P2. Depende de empleo y ciudad.

### 3.7 Relaciones y vida comunitaria
- Amistad, confianza vecinal, grupos, clubes, asociaciones y actividades.
- Invitaciones, consentimiento, listas de bloqueo y privacidad de ubicación.
- Eventos de barrio y proyectos comunitarios financiados con presupuesto real del juego.
- Familia: acuerdos voluntarios y permisos revocables.
- Chat libre permanece separado y posterior al sistema de moderación.

**Prioridad:** P2. Depende de identidad, moderación, vivienda y social.

### 3.8 Comercio seguro entre jugadores
- Mercado clasificado con catálogo y publicación estructurada.
- Compra protegida con reserva temporal de CUP y stock (escrow interno), liberada al cumplir condiciones.
- Evidencia de entrega para bienes que requieren traslado.
- Cancelación, devolución y arbitraje con reglas visibles.
- Límites por edad de cuenta, historial y valor.
- No incluir artículos NEM ni objetos premium revendibles.

**Prioridad:** P1. Depende de ledger, inventario, ubicaciones y reputación.

### 3.9 Soporte y confianza del jugador
- Centro de ayuda, preguntas frecuentes y tutoriales contextuales.
- Reporte de errores con ID de sesión y consentimiento para adjuntar telemetría no sensible.
- Tickets de soporte, estado, historial y protección frente a suplantación.
- Política pública de sanciones, apelación y compensaciones por errores del juego.
- Página de estado y registro de incidentes.
- Canales de comunicación para mantenimiento y cambios.

**Prioridad:** P1 antes de beta. Depende de administración y seguridad.

### 3.10 Accesibilidad y personalización
- Tamaño de texto, contraste, daltonismo, vibración/sonido opcional y control de animaciones.
- Interfaz en español claro; definir política para otros idiomas futuros.
- Alternativas a gestos complejos; controles accesibles de teclado en PC.
- Ajustes de movimiento reducido y consumo de datos.
- Mapa y teléfono con acciones claras y ayuda contextual.

**Prioridad:** P1 desde prototipo. Depende de UI.

### 3.11 Búsqueda y navegación
- Buscar personas, empresas, empleos, direcciones, instituciones, productos y eventos.
- Filtros de provincia, ciudad, precio, categoría, distancia y requisitos.
- Historial de destinos y favoritos.
- Información de accesibilidad, horarios y disponibilidad.
- No revelar la dirección exacta de viviendas privadas.

**Prioridad:** P2. Depende de mapa y datos.

### 3.12 Economía doméstica
- Gastos fijos opcionales: alquiler, electricidad/agua/conectividad si se simulan, comida, mantenimiento.
- Presupuesto personal, metas de ahorro y alertas.
- Historial de gasto por categorías.
- Evitar deudas en cascada y quiebra irreversible.
- Créditos/préstamos solo después de modelo de solvencia probado; nunca para jugar al azar.

**Prioridad:** P2. Depende de banco y vivienda.

### 3.13 Mercado laboral avanzado
- Curriculum/portafolio interno, referencias verificadas, entrevista por preguntas predefinidas.
- Periodo de prueba, ascensos, vacaciones, turnos y evaluaciones.
- Herramientas de contratación, nómina y evaluación transparentes para empresarios.
- Protección contra anuncios de empleo falsos, discriminación abusiva y vacantes fantasma.

**Prioridad:** P2. Depende de empleo y reputación.

### 3.14 Gestión de flotas y carga
- Vehículos comerciales, furgones/camiones, choferes, rutas y contratos logísticos.
- Carga limitada por volumen/peso, combustible, mantenimiento y seguros ficticios.
- Seguimiento de entrega y penalización proporcional por retrasos verificados.
- Base necesaria para distribución de fábrica en cada ciudad.

**Prioridad:** P2/Futuro. Depende de transporte y negocios.

### 3.15 Seguros, daños y protección patrimonial
- Seguro opcional de hogar, vehículo o negocio con cobertura, exclusiones, prima y reclamación.
- No usar contratos opacos ni asegurar pérdidas causadas por abuso.
- Reservas actuariales simuladas y test de solvencia antes de activar.

**Prioridad:** P3. Depende de economía estable.

## 4. Riesgos de contradicción que requieren pruebas

1. **Tiempo 1:1 vs viajes largos:** validar rutas, distancias de juego, espera y posibilidad de jugar mientras viaja. No acelerar el reloj ni dejar al jugador sin actividad prolongadamente.
2. **CUP vs recompensas sociales:** cada recompensa requiere presupuesto/cuenta emisora; una vista o like no crea dinero.
3. **NEM vs status/phone upgrades:** las mejoras premium se limitan a cosmética. Las funciones esenciales del teléfono siguen siendo gratuitas.
4. **Vivienda única vs alta población:** definir densidad por ciudad, parcelas, alquiler compartido y vivienda NPC, evitando que no quede hogar inicial para jugadores nuevos.
5. **Familias vs cuentas alternativas:** consentimientos, límites de transferencias, permisos y trazabilidad.
6. **Publicidad fullscreen vs confianza:** límites, cierre, frecuencia y exclusiones de acciones críticas; medir abandono y quejas.
7. **Offline vs persistencia:** las colas locales deben expirar, revalidarse y no crear transacciones duplicadas.
8. **Casino vs moneda premium:** no cruzar circuitos. El azar puede seguir siendo regulado aun con monedas ficticias; gate legal separado.
9. **La Calle vs seguridad comunitaria:** mantener ficción sistémica sin habilitar fraude real, acoso o robo de cuentas.
10. **Administración vs imparcialidad:** el operador no debe poder modificar reglas económicas/sanciones sin rastro ni doble control.

## 5. Elementos pendientes de aclaración del propietario

- La expresión “distintas tipos de escogida” del pedido original no es suficientemente clara para transformarla en una mecánica concreta. Mantenerla sin interpretación hasta aclarar a qué se refiere.
- Definir edad mínima, países/territorios de lanzamiento y política de menores.
- Definir si el programa de creadores paga CUP ficticio, beneficios cosméticos o solo promoción; la recomendación de diseño actual es CUP presupuestado, sin dinero real.
- Definir si existe más de un personaje por cuenta.
- Definir si la publicidad es solo del mundo/jugadores o también de anunciantes externos.
- Confirmar si las apuestas CUP ficticias son indispensables o si sirven juegos sin apuestas.
- Definir cuánta granularidad debe tener el interior de edificios y casas.
- Definir si se permiten mascotas y actividades de cuidado.
- Definir la prioridad entre simulación realista y sesiones cortas.

## 6. Backlog de futuras expansiones (reserva)

| ID | Idea | Prioridad futura | Contrato que conviene reservar ahora |
|---|---|---|---|
| FUT-001 | Fábricas y motor de producción nacional | P0/P1 — fundación | catálogo, recetas, activos estatales iniciales, líneas, capacidad, insumos, personal, energía, mantenimiento, lotes, almacenes y distribución; doc 56 |
| FUT-002 | Agricultura, pesca y ganadería | P3 | terreno, temporadas, ciclos, insumos, cosecha y cadena fría |
| FUT-003 | Viajes al extranjero | P3 | país, ciudad, frontera, aeropuerto/puerto, permisos ficticios y divisa interna |
| FUT-004 | Puertos, comercio exterior y logística internacional abstracta | P1 — fundación | proveedores/compradores externos, contratos, divisas, stock portuario, importación/exportación, carga, tarifas y entrega; doc 56 |
| FUT-005 | Turismo y hostelería | P3 | reservas, habitaciones, servicios, reseñas y ocupación |
| FUT-006 | Servicios de agua, energía y comunicaciones | P2 | capacidad, incidencia, reparación, cobertura y tarifas |
| FUT-007 | Transporte ferroviario, marítimo y aéreo | P2/P3 | rutas, horarios, terminales, mantenimiento y billetes |
| FUT-008 | Mascotas | P3 | necesidades, cuidado, salud abstracta, adopción y convivencia |
| FUT-009 | Chat privado y grupal | P2 | canales, moderación, bloqueos, retención y reportes |
| FUT-010 | Torneos y eventos nacionales | P2 | reglas, calendario, inscripciones, resultados y premios con presupuesto |
| FUT-011 | Cooperativas y asociaciones | P2 | membresías, gobierno interno, aportes y contabilidad |
| FUT-012 | Construcción y reformas avanzadas | P2 | permisos, materiales, trabajadores, plazos y contratos |

## 7. Gate de incorporación

Una fila no pasa a implementación hasta contar con:
- Ficha de función y flujo de usuario.
- Propietario de datos y contrato de dominio.
- Dependencias y permiso de seguridad.
- Impacto en ledger CUP/NEM, fuentes/sumideros y presupuesto.
- Regla offline y reconciliación.
- Riesgos legales, de privacidad y moderación.
- Pruebas unitarias, integración, abuso y criterios E2E.
- Métrica de éxito y condición de rollback.
- Explicación “qué es, para qué sirve y cómo funciona”.
- Aprobación del propietario cuando la decisión cambie alcance, monetización o datos.

## 8. Revisión continua

Este archivo debe revisarse al cerrar cada fase, tras incidentes, al cambiar legislación/plataformas o cuando una prueba descubra una contradicción. Marcar los ítems como pendiente, investigando, diseñado, aprobado, implementado o descartado, con fecha y evidencia. Nunca borrar silenciosamente una idea descartada: registrar el motivo.


## 9. Estado del backlog después de la ampliación documental — 2026-12-02

Los siguientes temas ya tienen diseño canónico en documentos 28–35. Eso cambia su estado de «idea por investigar» a «especificado», pero no los convierte en software implementado:

| Área | Estado documental | Implementación recomendada |
|---|---|---|
| Vivienda compartida e interiores instanciados | Especificado, doc 30 | Vertical slice del distrito |
| Electricidad, apagones, factura y respaldo | Especificado, doc 30 | P2 después de vivienda/ledger |
| Revolico y Mercado Estatal separados | Especificado, doc 31 | P1 tras ledger e inventario |
| Cadena de suministro con NPC de respaldo | Especificado, doc 31 | P1/P2 tras inventario y logística |
| Bodega y remesas | Especificado, doc 31 | P2 tras scheduler y simulador de inflación |
| Misiones/eventos/encuestas/elecciones | Especificado, doc 29 | Misiones básicas P1; gobierno/elecciones P2 |
| Dashboard y telemetría de errores | Especificado, doc 33 | P1 antes de beta cerrada |
| Pago NEM manual y donaciones | Especificado, doc 33; gate legal abierto | Bloqueado hasta viabilidad y seguridad |
| Manuales y tutoriales | Estándar definido, doc 34 | Escribirlos junto a cada módulo implementado |
| Assets asistidos por IA y CC0 | Pipeline definido, docs 21 y 24 | Prototipo artístico con registro de licencias |

La prioridad expresa el orden técnico, no una promesa de fecha. Mantener como P0 cualquier riesgo de legalidad, seguridad, integridad contable o licencia que afecte al módulo.


## 10. Estado después de la auditoría social, bancaria y operativa — 2026-12-02

Estas funciones pasan de idea a **SPECIFIED**, no a implementadas:

| Dominio | Estado | Canonical | Bloqueos antes de producción |
|---|---|---|---|
| perfiles compartibles, amigos y grupos | SPECIFIED | doc 36 | privacidad, moderación y pruebas multi-cuenta |
| salas de texto, fiestas y ranking provincial | SPECIFIED | doc 36 | moderación, escalado y métricas anti-farming |
| cuentas de ahorro y préstamos | SPECIFIED | doc 37 | simulador de balance, liquidez y morosidad |
| radio y audio | SPECIFIED / futura | doc 38 | derechos de composición/master, territorios y coste CDN |
| pantallas de carga y recuperación | SPECIFIED | doc 39 | pruebas E2E de red/servidor/cliente |
| despliegue web automático | INVESTIGADO / no configurado | doc 40 | repositorio independiente y aplicación compilable |
| monetización sin P2W | SPECIFIED | doc 41 | revisión legal/proveedor, coste marginal y tests de paridad |
| checklist de release | SPECIFIED | doc 42 | evidencia real por módulo |
| revisión diaria | SPECIFIED | doc 43 | automatización activa y resultados diarios |

Se corrige una política económica: CUP-R no paga servicios que sustituyan gastos CUP o liberen CUP (transporte, comida esencial, energía, ahorro, préstamos, trámites necesarios, inventario, anuncios, etc.). Solo cosméticos, decoración, coleccionables no transferibles y entretenimiento opcional. Esta regla evita pay-to-win indirecto.

El backlog mantiene como P0 la licencia, datos geográficos, benchmark, simulador económico, límites del hosting, edad/legalidad, privacidad y moderación mientras no exista evidencia.

## 11. Riesgos y prioridades revisados — 2026-12-04

La decisión aprobada convierte en fundación los sistemas antes anotados como expansión: fábricas/producción, almacenes, logística de carga, hogares NPC y demanda agregada, clases socioeconómicas dinámicas, mercados multicanal y comercio exterior abstracto. No basta con reservar campos en una UI: deben existir contratos, entidades, motores y pruebas headless.

Riesgos P0/P1:
- Inventario inicial re-aplicado y mercancía duplicada tras reinicio.
- Producción sin insumos o sobre capacidad.
- Arrendamiento parcial que duplica líneas, lotes o capacidad.
- Mercados que venden una unidad dos veces o permiten reservas solapadas.
- Precios erráticos por actualización en cada operación.
- Cohortes NPC que crean demanda o CUP sin fuente.
- Clases estáticas que bloquean movilidad o crean privilegios ocultos.
- Comercio exterior como grifo infinito de bienes/divisas.
- Falta de efectivo físico ficticio que bloquee pagos válidos.
- IA/LLM con autoridad sobre dinero, stock, contrato o sanción.

FUT-001 y FUT-004 dejan de ser expansión lejana. El contenido se habilita progresivamente, pero contratos y motores pertenecen a la fundación. Prioridad y aceptación: docs 48, 56 y 57.

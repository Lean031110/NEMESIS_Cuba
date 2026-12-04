# 09 — Plan de trabajo y gates de aceptación

El desarrollo se realizará por fases pequeñas. No se construye todo al mismo tiempo. Cada fase deja una versión ejecutable, pruebas, documentación y criterio de salida.

| Fase | Entrega | Condición para avanzar |
|---|---|---|
| F0 | Investigación, GDD, leyes, mapas, arquitectura, costes y riesgos | Propietario aprueba diseño, licencias y alcance |
| F1 | Repositorio independiente, CI, entorno, seguridad, portal y cuentas | Alta/login, pruebas y backups verificables |
| F2 | País, provincias, municipios, mapa y viajes | 15 provincias + municipio especial conectados |
| F3 | Reloj, eventos, scheduler y offline progress | Reinicios y ticks sin duplicados |
| F4 | Libro mayor, Némesis Bank y Tesorería | Doble partida y conciliación exacta |
| F5 | Personaje, necesidades, empleo y formación | Contratos, turnos y nóminas reproducibles |
| F6 | Parcelas, viviendas e instituciones | Propiedad única y servicios funcionales |
| F7 | Negocios, inventarios, ventas y mercado | Ciclo de producción/venta rentable solo con demanda |
| F8 | Núcleo de Gestión Estatal | Política explicable, limitada, simulada y reversible |
| F9 | Inversiones, rankings y mercado avanzado | Órdenes auditables y pruebas de manipulación |
| F10 | Beta nacional, carga y operación gradual | SLO, recuperación y despliegue sin caída global probados |
| F11 | Chat provincial y expansión social | Moderación, reportes, privacidad y escalado aprobados |

## F0 — Lista de entregables obligatorios

- GDD validado.
- Matriz de requisitos.
- Investigación de tecnología con pruebas/benchmarks o hipótesis explícitas.
- Diagrama de arquitectura.
- Modelo de datos.
- Reglas contables y económicas.
- Especificación del Núcleo de Gestión Estatal.
- Especificación geográfica y fuentes/licencias.
- Estudio legal versionado.
- Threat model y privacidad.
- Modelo de hosting y coste en tres escenarios.
- Roadmap, riesgos, plan de pruebas y decisión de licencia.
- Revisión adversarial por alguien/agente que no escribió la propuesta.

## F1 — Base de plataforma

Incluye:
- CI y comprobaciones automáticas.
- Ambiente local reproducible.
- API y base de datos con migraciones.
- Sitio público con noticias FAQ y estado.
- Registro, login con username/correo y perfil.
- Telemetría agregada y panel de administración seguro.
- Observabilidad y backups restaurables.

## F2 — Mapa nacional

Gate mínimo:
- Todos los territorios aparecen y se pueden elegir.
- La ciudad inicial se carga y el personaje aparece.
- Hay al menos un nodo/servicio funcional por provincia/territorio.
- Existe viaje conectado entre cualquier origen y destino previstos.
- Las rutas usan datos atribuibles/licenciados.

## F4 — Economía

Gate mínimo:
- 100% de transacciones de prueba balancean por moneda.
- Reintentos no duplican transferencias.
- Conciliación cuadra.
- Emisión monetaria tiene contrapartida y límite.
- No hay mutación directa del saldo.
- El cierre de periodo se puede repetir sin duplicar cargos.

## F8 — Estado algorítmico

Gate mínimo:
- Cada decisión produce explicación y registro reproducible.
- Las políticas se prueban primero en sandbox.
- Cambios respetan límites y cooldowns.
- La política puede detenerse y revertirse.
- Ninguna multa se aplica sin evento, evidencia y proceso de reclamación.
- Se demuestra estabilidad ante escenarios adversos antes de activarla.

## F10 — Continuidad

Gate mínimo:
- Rolling deploy con dos instancias.
- Una instancia puede caer sin perder el mundo.
- WebSocket reconecta y recupera estado.
- Migración expand/contract se prueba.
- Restauración desde backup demostrada.
- Simulacro de caída de base de datos/cola completado.
- SLO de disponibilidad y presupuesto aprobados.

## Regla de salida

Una fase está terminada solo cuando sus criterios se ejecutaron y los resultados quedaron en un informe. “Código escrito”, “compila” o “parece funcionar” no son criterios suficientes.


## Roadmap armonizado con la ampliación NC-039 a NC-054

La secuencia detallada más reciente está en el documento 35. Para evitar que una lista antigua del roadmap contradiga las nuevas especificaciones, el orden de construcción recomendado queda así:

1. F0: coherencia de diseño, licencia, investigación legal, modelo económico y criterios de aceptación.
2. F1: benchmark del motor y escena 2D; identidad, PWA base, backend autoritativo, telemetría y Dashboard operativo mínimo.
3. F2: distrito compartido, fachadas, unidades de vivienda, interiores privados, movimiento y NPC cercanos.
4. F3: ledger CUP, banco, empleo, necesidades, cama/siesta/sofá y consumo básico.
5. F4: inventario, proveedores, Revolico, Mercado Estatal, escrow, impuestos inmobiliarios y primera cadena de suministro.
6. F5: transporte con viajes de hasta tres minutos, terminales, anuncios de ruta y minijuego opcional.
7. F6: vivienda inicial estatal, bodega semanal, correos/remesas y energía doméstica con circuito de apagón, factura y respaldo solar/batería.
8. F7: eventos, misiones, noticias, encuestas, manuales y moderación.
9. F8: elecciones de barrio/ciudad, servicios avanzados, educación, salud y redes sociales por fases.
10. F9: tienda NEM con solicitud manual y donaciones solo tras superar gate legal/proveedor/territorio/contabilidad.
11. F10: expansión de provincias/municipios, fábricas, flotas, turismo e internacionalización.

La secuencia de las fases F0–F10 de este bloque sustituye la primera aproximación del roadmap. El orden canónico vigente es:

1. F0 — documentación, contratos, legalidad, licencias, parámetros económicos, benchmark y threat model.
2. F1 — repositorio independiente, CI, portal, identidad, backend modular, observabilidad, Dashboard mínimo y pantallas de carga/error/reconexión.
3. F2 — vertical slice de distrito 2D, fachadas compartidas, unidades residenciales, interiores privados, movimiento y NPC cercanos.
4. F3 — ledger CUP, Némesis Bank corriente, empleo, necesidades, descanso, alimentación y manuales básicos.
5. F4 — proveedores, inventario, Revolico, Mercado Estatal, escrow, impuestos inmobiliarios y primera cadena productiva.
6. F5 — transporte/terminales, viajes de hasta tres minutos, promociones de ruta y minijuego opcional.
7. F6 — vivienda estatal inicial, bodega, remesas, energía doméstica, apagones, factura y respaldo solar/baterías.
8. F7 — misiones, noticias, eventos, feed, perfiles, amistades, grupos, salas de texto, dominó y moderación progresiva.
9. F8 — fiestas, ranking provincial, encuestas, elecciones, educación, salud y banca de ahorro.
10. F9 — préstamos, intereses de ahorro, crédito empresarial y administración social avanzada tras simulaciones.
11. F10 — radio licenciada, NEM, donaciones, anuncios externos y monetización solo si los gates legales/proveedor/territorio se cumplen.
12. Expansión — más municipios, fábricas, flotas, turismo, transporte ferroviario/marítimo/aéreo e internacionalización.

Cada fase puede subdividirse; este orden no obliga a construirlo todo en una release. Radio comercial y monetización externa son posteriores a derechos/proveedor/territorio. La beta gratuita no debe esperar a que existan compras. Ver docs/README.md y checklist 42 para dependencias, responsables y aceptación.

Una función solo pasa a VERIFIED cuando exista código, pruebas reproducibles PASS y evidencia enlazada; su especificación no basta.

## 12. Roadmap de fundación headless — NC-089 (vigente)

Este roadmap supersede el orden anterior cuando coloque la UI completa antes de economía, NPC o motores centrales. Primero debe existir un mundo persistente y verificable con contratos/API; después se construyen las pantallas.

1. Auditoría de PRs/ramas y contratos.
2. Núcleo: reloj, scheduler durable, eventos, outbox/inbox, RNG, reglas versionadas, checkpoint/replay y recuperación.
3. Identidad, permisos, auditoría, observabilidad y ledger.
4. Catálogo, lotes, inventario inicial y almacenes.
5. Sectores, recetas, fábricas, líneas, capacidad y producción.
6. Propiedad empresarial, arrendamientos, concesiones, cooperativas y adquisición.
7. Hogares NPC, consumo, empleo, cualificaciones, salarios y movilidad socioeconómica.
8. Mercados por canal, precios, Revolico, Mercado Estatal, mayoristas y retail.
9. Logística/carga, energía, clima e infraestructura.
10. Comercio exterior: puertos, contratos, divisas, importación/exportación.
11. NPC locales/ciudad/nacionales e IA determinista del Estado.
12. Motores headless de movimiento, vivienda, necesidades, formación, misiones, eventos, social y servicios.
13. API HTTP/WebSocket, sincronización, seguridad y flujos end-to-end headless.
14. Carga, soak, caos, recuperación, balance multisemilla y cierre de deuda crítica.
15. Solo después: portal, HUD, teléfono, apps, Dashboard y UI completa.

Cada fase requiere contrato, migraciones, pruebas, manual y evidencia. No marcar una fase completa por un esqueleto. Véanse docs 48, 56 y 57.

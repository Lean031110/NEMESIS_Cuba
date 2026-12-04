# 35 — Auditoría integrada de documentación y puertas de publicación

**Fecha:** 2026-12-02  
**Estado:** auditoría documental ampliada. No es una auditoría de código, pentest, benchmark ni aprobación de lanzamiento.

## 1. Resultado de la revisión cruzada

La documentación previa ya definía mundo persistente, monedas, seguridad, mercados, IA estatal, NPC, clima, transporte, móvil y panel administrativo. La ampliación incorpora los requisitos que no tenían una especificación canónica suficiente: portada y catálogo de apps; misiones y ciclos de contenido; elecciones; vivienda compartida; energía doméstica; remesas y bodega; distinción formal/informal de mercados; Dashboard de errores; compra manual de NEM; donaciones y manuales.

## 2. Matriz de documentos canónicos

| Dominio | Fuente principal vigente | Documentos relacionados | Regla de precedencia |
|---|---|---|---|
| Producto y portada | 28 | 01, 02, 13, 18 | 28 define experiencia y navegación |
| Misiones y contenido vivo | 29 | 02, 07, 18, 22 | 29 define catálogo y ventanas |
| Vivienda e interiores | 30 | 12, 14, 05 | 30 define fachada compartida y unidades |
| Electricidad y hogar | 30 | 07, 12, 19, 21 | 30 define el modelo jugable |
| Mercados y cadenas | 31 | 04, 12, 13, 25 | 31 define Revolico vs compra estatal |
| Remesas y bodega | 31 | 07, 12, 18 | 31 define calendario, cupo y expiración |
| Servidor, IA y NPC | 32 | 03, 04, 26, 27 | 32 define reparto de carga |
| Dashboard y soporte | 33 | 06, 11, 18, 19 | 33 define alertas y flujos administrativos |
| NEM manual/donaciones | 33 | 15, 25, 10 | 33 describe UX; legal y proveedor son gates |
| Manuales | 34 | 01–33 | 34 define plantilla mínima de ayuda |
| Decisiones | DECISION_LOG | todos | DECISION_LOG prevalece y conserva historial |
| Fuentes externas | research/SOURCES | 10, 21, 27, 33 | fuentes primarias verificadas prevalecen |

## 3. Contradicciones históricas que deben quedar claramente marcadas

1. NC-016/documento 15 prohibía toda conversión NEM; NC-026 y documento 25 la sustituyeron por conversión unidireccional NEM→CUP-R. El documento 15 debe leerse como antecedente histórico y nunca como regla vigente.
2. Históricamente NC-029 situaba Phaser primero y NC-037 lo sustituyó por Godot provisional. Ambas recomendaciones quedan supersedidas por NC-068, que selecciona Phaser 4; el benchmark de aceptación permanece pendiente.
3. NC-013 ya aprobó 2D; NC-028 aprobó cámara oblicua 3/4; NC-038 confirmó arte ligero. Los párrafos anteriores que dejan cámara/proyección abierta deben marcarse como supersedidos.
4. NEM no es solo cosmética absoluta en la documentación histórica; el modelo actual permite conversión limitada a CUP-R bajo reglas de categoría y tasa. Esto sigue siendo un área de riesgo pay-to-win y requiere pruebas económicas y aprobación legal/proveedor antes de pagos.
5. Las reglas de negocio TCP/MiPyME son progresión ficticia del videojuego, no afirmaciones de legislación vigente.
6. Los impuestos, tarifas eléctricas, alquileres, remesas y mandados son parámetros de juego; no deben copiarse de la ley o tarifas reales sin verificación y revisión.

## 4. Auditoría de economía y causalidad

Para cada fuente CUP se exige cuenta emisora, motivo, presupuesto o contrapartida, límite y asiento. Para cada sumidero se exige cuenta receptora y regla de cálculo. NEM y CUP-R se registran separadamente. Tesorería estatal, Banco Central simulado, banco comercial, negocios y hogares no se mezclan.

Revolico solo publica anuncios; la operación P2P usa reserva/escrow. Mercado Estatal compra cantidades finitas con precio fijo y presupuesto. Las compraventas de inmuebles cobran impuesto solo en cierre exitoso. Bodega y remesas tienen IDs de periodo y claves idempotentes. Los NPC y Estado no compran stock infinito ni crean CUP sin respaldo.

## 5. Auditoría de experiencia y equilibrio

El jugador puede progresar sin pagar NEM ni entrar cada pocas horas. Misiones diarias son opcionales; historias, carrera, vivienda, negocios y legado persisten. Notificaciones de caducidad no deben convertirse en presión injusta; la remesa de 30 minutos es una actividad puntual y limitada, no una fuente dominante de riqueza. Ausencias no deben provocar pérdida de casa, hambre extrema, enfermedad irreversible ni cierre permanente de negocio.

Los sistemas energéticos deben tener incertidumbre explicable, alternativas y respaldo. No convertir las interrupciones en una obligación de pagar. Las elecciones no confieren poder para tocar saldos o sanciones. El contenido de IA se valida antes de publicarse.

## 6. Aspectos que siguen abiertos

- Motor definitivo: benchmark real Godot/Phaser/Defold en Android y navegador.
- Licencia/repo independiente del juego antes de código de producción.
- Tasas y límites de CUP-R; aún no hay simulación de riesgo de conversión.
- Proveedor y ruta jurídicamente admisible para compra NEM/donaciones; no existe confirmación de autorización universal.
- Requisitos contractuales y API/condiciones de Transfermóvil; la operación manual está descrita, no conectada.
- Tasas de impuestos de propiedad, electricidad, alquiler, precios de mandados y monto de remesa; deben balancearse con simulador.
- Mandato electoral, elegibilidad, quórum, umbrales y mapa oficial de barrios; probar con población real del juego.
- Duraciones exactas de sueño, cooldowns y energía; el máximo de tres descansos completos/día y la siesta corta quedan definidos como reglas de diseño, pero sus cifras operativas se calibrarán.
- Fuentes geográficas, datos INSMET y permisos de redistribución actualizados.
- Capacidad del servidor, SLO, concurrencia y presupuesto mensual; requieren carga y soak tests.
- Moderación de contenido, edad mínima y menores; no lanzar funciones sensibles antes del gate.
- Manuales completos: los documentos 34 y las fichas de contenido son plantilla y mapa; deben redactarse conforme cada función se implemente.

## 7. Orden recomendado de trabajo

1. Cerrar decisiones legales, licencias, economía base y criterios del MVP.
2. Benchmark de motor y escena 2D ligera.
3. Prototipo de un distrito con fachadas compartidas, interiores instanciados, NPC cercano y teléfono.
4. Backend autoritativo, identidad, scheduler, telemetría y panel mínimo.
5. Ledger CUP, empleo, necesidades, vivienda inicial y compras NPC.
6. Revolico, Mercado Estatal, proveedor, inventario y cadena de suministro de un distrito.
7. Energía doméstica y apagón de circuito con batería/solar.
8. Bodega, correos/remesa y misiones con pruebas de inflación.
9. Eventos, encuestas, elecciones y moderación.
10. Donaciones/NEM solo después de viabilidad legal y técnica.
11. Expandir localidades, transporte, fábricas y servicios nacionales por lotes.

## 8. Veredicto

La especificación queda mucho más completa y se han definido reglas de diseño coherentes para las nuevas funciones. **No se debe declarar el proyecto listo para producción ni fusionar el PR a main**: faltan pruebas ejecutables, benchmark, licencias del repositorio del juego, revisión jurídica de los pagos y parámetros económicos. Mantener el PR en Draft es la decisión responsable hasta que los gates estén satisfechos.


## 9. Auditoría cruzada de documentos 36–43

La segunda ampliación incorpora las fuentes de verdad en docs/README.md. La separación institucional queda fijada: Némesis Bank = banco comercial; Banco Central Némesis = autoridad monetaria; Tesorería = presupuesto y fiscalidad. El catálogo CUP-R se endurece contra sustitución económica: solo estética, no comerciable y entretenimiento opcional.

Social graph, chats, grupos y fiestas están diseñados pero no habilitados; primero se exige moderación, bloqueo, controles y privacidad. Las tarjetas públicas no muestran dinero ni información privada. Préstamos/ahorro remunerado quedan detrás del gate de solvencia/ledger y en fases diferentes. Radio queda futura tras licencias; el servidor solo envía catálogo y metadata, el cliente descarga desde CDN. Cloudflare Workers Builds + Static Assets es la decisión vigente para previews del frontend nuevo; no hay build ni integración conectada todavía.

La lista maestra de aceptación es doc 42; su autoridad prevalece para el estado SPECIFIED/IN_PROGRESS/VERIFIED/BLOCKED. La gobernanza diaria es doc 43. Ningún agente puede marcar un módulo implementado/VERIFIED por leer una especificación o crear un commit de documentación.


## 10. Parámetros y contratos de integración — docs 44–45

La segunda auditoría añade dos condiciones transversales: ningún agente completa parámetros PENDING/DISABLED por intuición (doc 44) y ningún módulo se implementa sin contrato común de integración, seguridad y prueba (doc 45). Importes de remesa, tasas, salarios, precios, intereses, tarifas, límites sociales y capacidades siguen pendientes de simulación o aprobación. La existencia de estas especificaciones no significa que los módulos estén implementados.


## 11. Addendum de auditoría final — NC-067 a NC-073

La auditoría vigente del repositorio es el documento 50. Este documento conserva su función de auditoría histórica de la ampliación 28–45; no debe citarse como el inventario más reciente.

Decisiones actuales:
- NC-067: código de producción en repositorio privado independiente; NEMESIS_MCA conserva documentación y prototipo.
- NC-068: Phaser 4 + TypeScript para mundo web; React + Vite para UI DOM.
- NC-069: Node.js LTS + TypeScript + Fastify + PostgreSQL en monolito modular; scheduler durable/outbox/inbox.
- NC-070: documento 47 gobierna toda la interfaz.
- NC-071: el Canvas/localStorage/GameWorld es prototipo local, no autoridad de producción.
- NC-072: Cloudflare Workers Builds + Static Assets + Worker Previews para previews automáticas, y GitHub Actions para CI, tras autorización del propietario en el repositorio privado.
- NC-073: 100% de criterios de aceptación trazados a pruebas; cobertura objetivo 85% general y 95% para dominios críticos, más pruebas de integración, abuso, seguridad, carga, visuales y dispositivos.

El inventario de código y riesgos del prototipo, las pruebas no reejecutadas en esta auditoría, los estados reales de CI/preview y los gates pendientes se registran en docs/status/50. La existencia de la documentación no convierte una feature en implementada ni verificada.

## 12. Supersesión de alcance económico y orden de fundación — 2026-12-04

Doc 56 es la especificación canónica de economía nacional viva. Fábricas, producción, almacenes, logística, hogares NPC, clases socioeconómicas dinámicas, mercados diferenciados y comercio exterior abstracto no son futuras decoraciones: modelos, contratos y motores headless forman parte de la fundación.

Doc 57 fija el orden: núcleo de ejecución, ledger, inventario, producción, propiedad, hogares/empleo, mercados, logística, comercio exterior, NPC/IA, motores de mundo/vida y APIs; la UI completa queda después. El contenido se activa progresivamente, pero la arquitectura debe admitirlo desde la base.

La liquidez CUP no requiere patrón oro ni bóveda física finita. Emisión/crédito sigue siendo contable y auditable; presupuesto público y riesgo crediticio conservan reglas. Parámetros cuantitativos siguen PENDING en doc 44.

Esta sección supersede el orden anterior cuando relega fábricas o comercio exterior a F10/expansión, y cualquier lectura que considere suficiente la economía parcial del laboratorio 54/55.

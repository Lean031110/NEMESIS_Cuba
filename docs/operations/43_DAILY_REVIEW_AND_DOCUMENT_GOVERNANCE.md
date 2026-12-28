# 43 — Revisión diaria, mantenimiento documental y gobierno de cambios

**Última actualización del procedimiento:** 2026-12-17 (America/Havana).  
**Repositorio:** `Lean031110/NEMESIS_Cuba` (público en el corte comprobado); la visibilidad y la rama se verifican siempre en GitHub.  
**Naturaleza:** este documento define el proceso de revisión, no el estado operativo; ese estado se resume en `docs/status/CURRENT_STATUS.md`.

## 1. Propósito

Cada revisión diaria busca mejoras verificables del producto y del proceso de ingeniería. No se trata de añadir funciones por añadir: se priorizan diversión sostenible, vida social, economía equilibrada, claridad, accesibilidad, rendimiento, seguridad y costes operativos bajos.

## 2. Alcance diario

1. Verificar el repositorio `Lean031110/NEMESIS_Cuba`, visibilidad, usuario conectado, rama por defecto, ramas, HEAD, PR, base/head SHA y diferencias.
2. Verificar workflows reales de GitHub Actions, checks, ejecuciones, artefactos, previews Cloudflare y URLs. Un documento que describe un flujo no demuestra que exista.
3. Leer `docs/README.md` como índice, `docs/DECISION_LOG.md` como registro de decisiones, checklist 42, registro de parámetros 44, contrato 45, línea base 48, prompt 49, auditoría 50 y documentos canónicos de los módulos afectados.
4. Revisar `docs/implementation/51`, `52`, `53` y auditorías de Fase A si siguen aplicando; comprobar que los estados coinciden con código, CI y tests.
5. Investigar novedades sobre MMO/simuladores sociales, economía virtual, misiones/eventos, comunidades, NPC, audio, derechos musicales, assets, monetización no pay-to-win, UX móvil, accesibilidad, seguridad/moderación, motores 2D, PWA, hosting barato y CI/CD.
6. Comparar cada propuesta con los contratos y sistemas existentes; revisar riesgos de inflación, abuso, privacidad, moderación, costes y complejidad.
7. Actualizar solo documentos canónicos, backlog, checklist, índice, fuentes o log diario cuando exista un hallazgo comprobable y valioso.
8. Registrar fuente, URL, fecha de publicación o última actualización, fecha de consulta, hallazgo, confianza y aplicación al proyecto.
9. Informar con estados PASS / FAIL / BLOCKED / NOT TESTED y la evidencia. Si no hay cambio demostrable, decir «sin cambios verificables».

## 3. Reglas de repositorio y permisos

- El repositorio de producción es `Lean031110/NEMESIS_Cuba`. `Lean031110/NEMESIS_MCA` es el repositorio padre y fuente histórica; no es el destino del código productivo.
- Trabajar sobre la rama de la PR activa autorizada. En la revisión del 2026-12-03 era `feature/phase-a-foundation` y PR #1; si la PR cambia, comprobar el estado real antes de actuar.
- No trabajar directamente en `main` ni fusionar PRs salvo autorización explícita y limitada del propietario. La autorización para una entrega documental solo permite fusionar el diff documental aprobado; no incluye código, migraciones, despliegues ni otras PR. No force-push, reescribir historia ni borrar ramas.
- No crear ramas paralelas salvo autorización específica. No hacer releases ni despliegues productivos.
- Esta revisión diaria puede proponer y actualizar documentación, checklist, fuentes y reportes en la rama autorizada, pero **no debe implementar código de juego ni aceptar pagos, comprar infraestructura, cambiar proveedores o alterar políticas de cuenta**.
- Antes de editar cualquier archivo: obtener HEAD y SHA actuales, leer contenido completo, preservar cambios ajenos y escribir un commit pequeño. Después hacer fetch del archivo y comparar el resultado.
- Los workflows existentes se inspeccionan en `.github/workflows/`. No usar una plantilla antigua para crear un segundo flujo; las modificaciones de CI requieren autorización y cambios revisables.
- Cloudflare Workers Builds + Static Assets + Worker Previews es la ruta elegida para previews web (NC-072), pero su conexión/estado se confirma solo con un Worker, run exitoso y Preview URL actuales. No inferir estado de documentos históricos ni publicar una URL por su cuenta.
- `apps/admin` no puede exponerse públicamente hasta que tenga autenticación, MFA, RBAC o una capa equivalente de Cloudflare Access.
- Las decisiones económicas, legales, de privacidad/edad, pago, licencia, música y dinero real requieren un gate explícito y evidencia actual; no se cambian silenciosamente.

## 4. Política de estados y aceptación

- **SPECIFIED:** descrito; sin código.
- **IMPLEMENTED:** código localizado en una rama y commit.
- **VERIFIED:** pruebas reproducibles PASS, SHA identificado, evidencia enlazada y aceptación de todos los criterios aplicables.
- **APPROVED_FOR_RELEASE:** además de VERIFIED, revisión de seguridad, privacidad, licencia, legalidad y operación; requiere autorización humana cuando afecte pagos, exposición pública o datos.
- Si una regresión aparece, volver a REOPENED. Nunca mantener una casilla marcada por antigüedad ni por texto de documentación.
- Un resultado local no equivale a CI. Un build no equivale a prueba en Android. Un Preview URL no equivale a backend funcional.

## 5. Investigación para hacer crecer el juego

Priorizar mejoras que generen relaciones entre jugadores y actividad orgánica:
- misiones emergentes y eventos comunitarios;
- progresión de empleos, negocios, proveedores y cadenas de suministro;
- amistad, perfiles, comunidades, salas, fiestas, dominó y regalos con límites;
- NPC económicos y sociales eficientes por niveles;
- ranking provincial basado en contribución verificable, no solo riqueza;
- tutoriales contextuales y recuperación de jugadores que vuelven tras ausencias;
- producción de contenido original y audio con derechos;
- monetización cosmética, donaciones y patrocinios transparentes sin ventajas competitivas.

No recomendar rachas punitivas, FOMO, cajas de botín pagadas, anuncios invasivos, recompensas que exijan vigilancia constante, spam de notificaciones, compra de ventajas ni extracción de datos sensibles.

## 6. Reporte de cada revisión

Incluir:
- fecha y hora America/Havana;
- repositorio, rama, HEAD, PR y estado de main;
- checks, workflow runs, previews y pruebas reales;
- archivos y contradicciones revisados;
- documentos modificados y commits;
- fuentes y fechas;
- checklist PASS / FAIL / BLOCKED / NOT TESTED;
- riesgos, gates y prioridad siguiente.

Si no hubo novedades relevantes, escribir «sin cambios verificables» y no crear commits vacíos.

## 7. Control documental

`docs/README.md` es la puerta de entrada y define la fuente canónica por dominio. `DECISION_LOG.md` registra decisiones aprobadas, supersedidas y pendientes. Los documentos de apoyo no duplican las reglas: enlazan a la fuente canónica. Las propuestas se etiquetan PROPOSAL/PENDING hasta su aprobación.

El índice, el estado actual y el log diario se actualizan solo con cambios reales. Cada cambio debe tener motivo, fecha, autoría del agente y evidencia suficiente para reproducir la revisión.

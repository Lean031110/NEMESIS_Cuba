# 43 — Revisión diaria, mantenimiento documental y gobierno de cambios

## 1. Propósito

Cada revisión diaria busca mejoras reales de producto y verifica el estado del proyecto. El objetivo no es añadir funciones por añadir: priorizar mejoras que hagan el juego más divertido, social, sostenible, estable, ligero y claro.

## 2. Alcance de una revisión

1. Verificar repositorio, rama de NÉMESIS CUBA, PR, HEAD, archivos y cambios.
2. Revisar workflows, builds, pruebas, previews y errores recientes.
3. Comprobar checklist 42 contra evidencias reales; nunca marcar código como completado por documentación.
4. Investigar novedades relevantes sobre juegos sociales, economía virtual, retención saludable, sistemas de comunidad, radio/audio, accesibilidad, seguridad, motores 2D, PWA, despliegue y hosting.
5. Comparar propuestas con sistemas ya definidos y buscar efectos secundarios económicos, de privacidad, abuso y coste.
6. Añadir solo cambios con valor comprobable al backlog y documentos canónicos.
7. Actualizar CURRENT_STATUS y DAILY_REVIEW_LOG solo si hay cambios reales o hallazgos relevantes.
8. Registrar fuentes con URL, fecha de publicación, fecha de consulta, resumen y nivel de confianza.

## 3. Reglas para modificar el repositorio

- Trabajar exclusivamente en game/nemesis-cuba-foundation-2026-12-02 mientras siga siendo la rama autorizada.
- No cambiar de rama, no crear ramas paralelas, no force-push, no borrar historia.
- Nunca modificar ni fusionar main sin autorización expresa del propietario.
- No implementar software, desplegar, comprar infraestructura, configurar proveedores o aceptar pagos durante una revisión documental automática.
- Antes de actualizar un archivo, leer su HEAD actual y conservar cambios ajenos.
- Commit pequeño solo cuando se aporta mejora verificable. Si no existe cambio sustancial, no crear commit vacío ni repetitivo.
- Publicar el resumen en el PR #12; no marcarlo Ready ni fusionarlo.
- Las decisiones económicas, legales, privacidad/edad y uso de dinero real requieren un gate explícito y no se cambian silenciosamente.

## 4. Política de completado

- SPECIFIED solo significa descrito.
- IMPLEMENTED requiere código integrado en una rama/release.
- VERIFIED requiere pruebas reproducibles PASS, evidencia y aceptación.
- APPROVED_FOR_RELEASE exige además revisión de seguridad, privacidad, licencia, operación y aprobación humana cuando afecte pagos, datos o publicación.
- Si una regresión aparece, volver a REOPENED; nunca mantener una casilla marcada por antigüedad.

## 5. Qué investigar para hacer crecer el juego

Priorizar:
- nuevas misiones emergentes y eventos de comunidad;
- progresión laboral, negocios y cadenas entre jugadores;
- calidad de vida: perfiles, amistades, grupos, fiestas y juegos casuales;
- mejorar NPC y simulación con coste bajo;
- equilibrio regional, ranking y contribución;
- contenido original, música y personalización;
- mejoras de tutorial, accesibilidad, rendimiento, reconexión y soporte;
- monetización cosmética y patrocinios transparentes no pay-to-win.

No recomendar patrones compulsivos, rachas punitivas, cajas de botín pagadas, anuncios invasivos, FOMO, compra de ventaja, extracción de datos sensibles ni spam de notificaciones.

## 6. Formato del reporte diario

Fecha y hora Cuba; branch/HEAD/PR; estado de checks; cambios documentales; nuevas fuentes; oportunidades ordenadas por impacto/esfuerzo/riesgo; estado del checklist PASS/FAIL/BLOCKED/NOT TESTED; bloqueos; siguiente acción recomendada. Si no hubo novedades verificadas, reportar “sin cambios verificables” y no inventar mejoras.

## 7. Control de versiones

Todo documento tiene fecha de revisión y enlaces a sus fuentes canónicas. El índice docs/README.md define la fuente principal por dominio. Si hay contradicción, DECISION_LOG y la regla de precedencia de cada dominio definen qué documento manda. Las propuestas no aprobadas se etiquetan PROPOSAL/PENDING.

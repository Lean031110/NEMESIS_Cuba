## Resumen

<!-- Qué cambia y por qué. Una o dos frases. -->

## Issue o misión relacionada

<!-- Enlace al issue, a la misión de auditoría o a la PR de la que depende. -->

## Tipo de cambio

- [ ] Corrección de error
- [ ] Funcionalidad nueva
- [ ] Refactorización sin cambio de comportamiento
- [ ] Documentación
- [ ] Infraestructura, CI o seguridad
- [ ] Migración de base de datos

## Verificación

<!-- Comandos ejecutados y resultado. No marques una casilla si no la ejecutaste. -->

- [ ] `npm run format:check`
- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] Pruebas específicas del módulo:
- [ ] `npm run design:check` (solo si hay interfaz)

## Interfaz y sistema de diseño

- [ ] No aplica.
- [ ] La interfaz usa `packages/design-system` y tokens de `tokens.css`.
- [ ] No se añadieron colores, tamaños, radios ni sombras literales.

## Base de datos y migraciones

- [ ] No aplica.
- [ ] La migración usa un número libre y no colisiona con otras ramas activas.
- [ ] Se probó desde una base vacía y sobre la versión anterior.
- [ ] No se ejecutaron migraciones destructivas en producción.

## Seguridad

- [ ] No se añadieron secretos, credenciales ni datos personales.
- [ ] Los permisos de los workflows son los mínimos necesarios.
- [ ] Las acciones nuevas están fijadas a una versión o SHA.
- [ ] El cambio no amplía la superficie de exposición sin justificación.

## Divulgación de autoría

- [ ] Si la PR fue generada total o parcialmente por un agente de IA, se indica en la descripción.

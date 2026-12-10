/**
 * Modelo de escena territorial por datos.
 *
 * La implementación vive en `@nemesis/domain` para que el renderizador y el
 * exportador del registro de contenido compartan un único validador. Este
 * módulo solo reexporta el contrato: no hay copia local de las reglas.
 */
export * from '@nemesis/domain';

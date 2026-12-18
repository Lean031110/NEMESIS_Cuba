<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:96f1071e9bb730a44555d430737da21955f2766c8e5ad8c094a7c9837098f451 -->

# Relevo de catálogo y continuidad de datos hasta 0030

Este procedimiento pertenece a la candidata. No autoriza operaciones sobre instalaciones reales. La rama conserva el comportamiento de juego de main; no habilita las rutas experimentales de alimentación, el trabajador de metabolismo ni la transición NC-101/102. Las comprobaciones del reloj son requisitos previos de mantenimiento. Si los escritores disponibles no preservan la evidencia, no reabrir el servicio.

## Primera instalación con reglas económicas propias

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:92afd5571d3263f9cd46cde70b79b7108fbc887ee859fd083c733e19758c92be -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e9c10a30810f4b13db6263f4aecab68084ddd907c3ea393ca3316b7e42b78b45 -->

Antes de arrancar Compose, Render, el API o el worker sobre la base nueva y aislada, ejecutar `node packages/runtime/dist/migrate-cli.js --prepare-food-bootstrap` con la conexión directa del migrador y el manifiesto completo. Este modo aplica los archivos originales hasta 0027 y rechaza una base que ya pasó 0028. Inicializar con `EconomyStore.bootstrap('nemesis-cuba')` y el mismo conjunto de reglas autorizado que usará el servicio; comprobar precio, límite por comprador, existencias y marca con el preflight. Entonces completar explícitamente dentro de la ventana aislada con `node packages/runtime/dist/migrate-cli.js --apply` y verificar readiness antes de habilitar escritores. No ejecutar el arranque automático entre los dos pasos. La instalación ordinaria con catálogo predeterminado puede continuar en un solo paso. <!-- coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c032f8199c1b18b0ac18627438d3faadc2b8fcf34fd7c4f1875cea4b329bd84f -->

Si la base ya tiene productos, no sobrescribirlos para aceptar una política distinta.

Si la primera preparación se interrumpe antes de 0027, comprobar los checksums y demostrar que la base nueva ha permanecido aislada desde su creación, sin API, worker ni escrituras de juego. Solo en esa ventana de mantenimiento ejecutar `node packages/runtime/dist/migrate-cli.js --prepare-food-bootstrap --resume-isolated-food-bootstrap`: reanuda el prefijo original sin llegar a 0028. Continuar con el bootstrap personalizado y las verificaciones anteriores. Si no se puede demostrar el aislamiento o falta historial, detenerse; no usar esta opción para el arranque automático ni para reconstruir datos.

<!-- /coderabbit-ai-generated:v1 -->

## Corte de 0026 a 0027

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bdc8968a0ee5df409d18daa674d6f362868ed955822883dc77ec628dd273666a -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bddc311526d99a0b0890525de483760f2bcdd3275f8a952368c9dd439f0e3901 -->

Aislar el tráfico y detener todos los procesos capaces de liquidar siestas o modificar el reloj, incluidos los workers. Obtener una copia consistente y enumerar todas las filas con `siesta_started_ms IS NOT NULL`, también las de jugadores desconectados. Una lectura de vida en 0026 puede modificar la fila: empezar por una inspección SQL de solo lectura.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:9e377583104b7bb0e45a08c39e6acdafd8396036d7a0d783a8e6038ff2f64db0 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5141c4e70ce977248cc7e13df18700707fa8cd78ce08c286d29682f86a294dd9 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:47e129856734e45951fde7641ccaf82de332e6af775107bf2d8cf44780d32836 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5345797517f6c910132768d8ef702c0702b1e0571f9b8a365d5e0a46b631d775 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:820ed35022633234acff0c00b7f43ba5cb4287e8a5d60c363e5e45e219d2a1ce -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5a5c83545806af8c437a52be20ae79cecd5883561d6e275e232a46ab5b0fdc87 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:72d2c81388b26e4ed560621cbd71cfe6efc2633e08d4d7f5a26447653ca23477 -->

El arranque propuesto de Render y el servicio `migrate` de Compose usan `--service-start`: solo admiten el historial completo y compatible. También después de preparar el catálogo en 0027 se requiere completar la actualización explícita. Antes del relevo aislar todos los escritores anteriores, incluso los de 0030, investigar el historial y ejecutar el control de cambio de escritores descrito abajo. El bloqueo del migrador no detiene a un proceso antiguo. Impedir que los escritores de 0026 se reconecten y aplicar el migrador explícito con `--apply` sólo desde la ventana aislada. Si el checksum de una migración ya aplicada no corresponde al manifiesto, detenerse y conservar ambos para diagnóstico; no reemplazar el archivo ni editar el historial. Una discrepancia entre el reloj y su pausa abierta detiene las nuevas liquidaciones, pero esa comprobación no puede reconstruir una pausa cerrada que nunca se registró. Si una instalación nueva se interrumpe después de confirmar un archivo y antes de 0027, el siguiente arranque también se detiene. Ese esquema parcial no demuestra que nunca haya tenido escritores antiguos. No resetear la base. Si se necesita un catálogo personalizado y el proceso se interrumpió antes de 0027, no ejecutar `--apply`: verificar el historial y demostrar aislamiento continuo antes de usar `--prepare-food-bootstrap --resume-isolated-food-bootstrap`. Detenerse en 0027, instalar y verificar el catálogo autorizado antes de permitir 0028. Sin evidencia suficiente, detener el corte. En Compose, solo para una base local desechable y aislada con catálogo predeterminado o con el catálogo autorizado ya verificado en 0027, ejecutar `docker compose run --rm -e MIGRATION_DATABASE_URL=postgres://nemesis:nemesis_local@postgres:5432/nemesis_cuba migrate node packages/runtime/dist/migrate-cli.js --apply`. En todos los entornos se exige conexión directa de mantenimiento.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:234a367fd9df226d3ba785504046d110af011fda3b0598b4fb55a7877ed64bf0 -->

**Cambio de escritores, incluso sobre 0030.** Revisar qué versiones escribieron en la base desde el inicio de cada siesta pendiente. Si alguna no registraba todas las pausas o se desconoce su procedencia, aislar el tráfico, impedir la reconexión de los escritores anteriores y obtener una copia verificable. Antes de admitir al nuevo runtime, ejecutar `psql -X -v ON_ERROR_STOP=1 -f tools/migrations/check-clock-handoff.sql` con una conexión de solo lectura al esquema ya migrado. Exigir salida cero y mantener el aislamiento hasta completar el relevo. Este control operativo no se ejecuta en cada reinicio ordinario: una siesta legítima puede sobrevivir al reinicio de escritores compatibles. El manifiesto y `--service-start` por sí solos no certifican el historial.

Si falla el control, detener el relevo. No cerrar pausas ni liquidar siestas automáticamente. Aplicar el criterio de reconstrucción siguiente también al escritor anterior de 0030: contrastar su cálculo real en una copia con los intervalos acreditados. Si falta evidencia, conservar la copia y las filas originales y exigir una recuperación revisada. Repetir la comprobación después de la conciliación.

0026 no conservaba las pausas cerradas. Para cada siesta pendiente, reconstruir con evidencia externa completa y fiable qué intervalos del mundo estuvieron en marcha entre su inicio y su fin. Contar solo el solapamiento con esa ventana, incluida cualquier pausa que ya estuviera abierta al inicio. Si falta el estado inicial o algún intervalo, **detener la actualización sin modificar la fila**. El reloj actual y la mera espera de 30 segundos no prueban el historial.

<!-- /coderabbit-ai-generated:v1 -->

Con un instante fijo posterior al fin, comparar ese tiempo demostrado con el incremento que calcularía 0026: la diferencia entre el reloj del mundo en ese instante y el reloj guardado al inicio, limitada a entre cero y la duración de la siesta. Ensayar primero en la copia con el mismo instante. Solo si coinciden para todas las filas, ejecutar bajo el mismo bloqueo operativo `GameStore.getLife(worldId, characterId, nowMs)` de 0026 con ese instante y verificar los offsets y que no quede ninguna siesta pendiente. Si difieren, parar y preparar una recuperación específica revisada; no borrar campos ni corregir offsets a mano. La migración 0027 rechaza las filas pendientes y revierte la transacción.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:465ce6af2c72c7a6965c7fadca18234793af61e98de9dda5854a91a0ba852d88 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1c682ba06c10965911a89f3a7eabdf7c837caa57ed57fe5fff1598e37cf2e996 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:97ef29c5aa3631d2b11720d0400bff4700887e871e01d72c98e39805cd4ab3a5 -->

Para revertir la aplicación mediante otra PR, conservar el manifiesto y todos los archivos de migración aplicados, incluidos 0027–0029. Conservar también los escritores del historial de pausas y los lectores que liquidan las siestas usando ese historial. Si se necesita retirar esos lectores, impedir nuevas siestas y cambios de reloj y liquidar primero **todas** las pendientes con el runtime nuevo; verificar los offsets y el recuento cero antes del cambio. No reactivar siestas sobre un lector antiguo que no respete los intervalos. No mezclar versiones. Ensayar readiness, pausa, reanudación y liquidación tardía sobre una copia desechable antes de devolver tráfico. Conservar también el escritor de vida que consulta la política de metabolismo de la base. Antes de una reversión, contrastar las tasas y el avance de un intervalo de prueba en una copia de cada mundo personalizado. Si el reemplazo solo usa los valores predeterminados, mantener bloqueados los escritores de vida, incluidas las lecturas que liquidan intervalos. Reiniciar la versión correcta no recalcula un checkpoint ya confirmado con tasas incorrectas.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

## Verificación en laboratorio

Ejecutar `npm run test:migrations` con la base sintética aislada. La prueba interrumpe el prefijo, rechaza la continuación implícita, exige historial previo para reanudar y compara todos los productos, precios y límites antes y después del paso por 0028 hasta 0030. No usar `--apply` antes de verificar los valores autorizados en 0027. La ausencia de una sola prueba de aislamiento obliga a detenerse.

<!-- /coderabbit-ai-generated:v1 -->

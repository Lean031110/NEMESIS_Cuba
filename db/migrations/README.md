<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e300e5c1cc4cb91276d801a64315f93e5f341cb091690e7a292e31785334172f -->

# Migraciones de NÉMESIS CUBA

PostgreSQL 17 y 18. Cada archivo `NNNN_descripcion.sql` amplía una serie contigua e inmutable. El migrador de `packages/runtime` controla la transacción y registra el SHA-256 en `schema_migrations`: **no** incluir `BEGIN` ni `COMMIT` de nivel superior en el archivo. Coordinar el número en la PR y probar instalación, actualización con datos, fallo y reintento. Para cambios incompatibles ampliar primero, retirar en otra versión. El bloqueo asesor serializa migradores; no detiene al API ni al worker.

## Ensayo de actualización de 0026 a 0031

1. Restaurar una copia aislada y comprobar la recuperación. Comparar historial, nombres y hashes con el artefacto. Ante una versión experimental distinta (por ejemplo economía en 0027, misiones en 0026 o NPC en 0023), detenerse: no renumerar registros ni cambiar checksums. Diseñar una reconciliación específica sobre otra copia y comprobar saldos, referencias y recibos antes de decidir el corte.
2. En mantenimiento cerrar tráfico, impedir reinicios, parar API, workers y tareas, bloquear accesos de los roles escritores antiguos y comprobar sesiones y transacciones pendientes. Mantener la exclusión hasta verificar la nueva versión. Tomar respaldo consistente. Inventariar por SQL las siestas abiertas, incluso de jugadores desconectados. Si falta el historial para liquidarlas correctamente, **detenerse**. No deducir pausas del tiempo de pared. Seguir el [procedimiento de metabolismo](../../docs/metabolism/README.md).
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:be726f6081e6bed69a4d7de60d09ca8e98ffefad75cb83d1bbdf8dbaa2da2f9a -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fc137418024c4bf958547226cd217d1a611a163f2b54375c02e18bc6336565cc -->

3. Construir desde la raíz (`npm ci`, `npm run build`). Inyectar `MIGRATION_DATABASE_URL` directa con TLS y certificado verificado. Ejecutar `node packages/runtime/dist/migrate-cli.js --dry-run`: compara el historial, no ensaya el DDL. Revisar `tools/migrations/food-preflight.sql` antes de 0028. En instalación **nueva y aislada** con precios propios, seguir el modo `--prepare-food-bootstrap` de metabolismo y verificar el catálogo antes de continuar. `--service-start` solo lee el historial con `DATABASE_URL` y rechaza cualquier pendiente, incluso en una base vacía. Antes de 0031 aislar también escritores de 0030, revisar los registros de pausas y ejecutar `tools/migrations/check-clock-handoff.sql` según la guía de metabolismo. Un resultado limpio no demuestra que escritores antiguos hayan registrado las pausas cerradas.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7d09510a37b77298dba51bd853d10f766a1d2fa55235ecd5f548d3b61c6ef545 -->

4. Ejecutar explícitamente `node packages/runtime/dist/migrate-cli.js --apply`. 0027 incorpora metabolismo e historial de pausas; 0028 completa alimentos; 0029 incorpora instituciones; 0030 agrega producción y reservas sobre el ledger; 0031 agrega ventanas de misión. Si hay restricciones locales de tipo de propietario en `economy_account`, revisar su semántica antes de 0030: no eliminarlas para forzar el avance. Un fallo puede dejar versiones anteriores confirmadas. Corregir la causa, contrastar el historial y reintentar con los mismos archivos.

<!-- /coderabbit-ai-generated:v1 -->
5. Repetir el plan en seco, comprobar `/health/ready`, claves foráneas, saldos por moneda, existencias, sesiones, siestas e idempotencia. Activar solo binarios compatibles. Ante fallo mantener aislamiento, reparar hacia delante o restaurar y reconciliar escrituras. No reactivar escritores anteriores. Repetir `npm run test:migrations` y los laboratorios específicos solo con bases desechables.

Estas versiones conservan el modelo histórico de pausas. La transición futura a [tiempo continuo](../../docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md) requiere otro corte y una migración aditiva. Este ensayo no autoriza producción.

<!-- /coderabbit-ai-generated:v1 -->

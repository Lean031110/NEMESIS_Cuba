# 06 — Cuentas, identidad, seguridad y privacidad

## 1. Identidad pública y privada

- Nombre de usuario: único, normalizado y visible dentro del juego.
- Nombre completo: dato privado de cuenta, no visible para otros jugadores ni usado para economía, rankings o decisiones del juego.
- Correo: identificador alternativo de login, verificación y recuperación.
- Teléfono: privado; solo almacenar si existe finalidad real y mecanismo de verificación.
- Contraseña: nunca se almacena ni registra en texto claro.
- Personaje: entidad separada de la cuenta; nombre visible inicial igual al username.
- Provincia de origen: selección del jugador al crear el personaje; ubicación actual se actualiza por viajes.

**Decisión aprobada por el propietario:** username, correo y contraseña son obligatorios. Nombre completo y teléfono son privados y no forman parte del registro obligatorio; solo podrán solicitarse si una finalidad concreta los hace necesarios y se documenta la justificación, la base aplicable, el plazo de conservación y quién puede acceder. La Ley cubana 149/2022 de Protección de Datos Personales exige tratar con cuidado la obtención y uso de datos; aplica minimización, finalidad, transparencia y seguridad. No recopilar nombre completo ni teléfono “por si acaso”.

## 2. Flujo

1. Formulario de alta con username único, correo y contraseña obligatorios. Nombre completo y teléfono no se solicitan por defecto; solo se habilitan como campos privados opcionales cuando exista necesidad justificada y revisión de privacidad.
2. Validación de formato, normalización y unicidad.
3. Hash de contraseña con algoritmo moderno como Argon2id, parámetros revisados en hardware real.
4. Verificación de correo y, si se aprueba, del teléfono.
5. Consentimiento y aviso de privacidad antes de guardar datos.
6. Selección de provincia, creación del personaje y asignación aleatoria controlada.
7. Login con username o correo y contraseña.
8. Rotación/revocación de sesiones y recuperación segura.

## 3. Medidas mínimas

- HTTPS obligatorio en producción.
- Hashing Argon2id o mecanismo actualizado, sal única y parámetros medidos.
- Protección contra fuerza bruta, credential stuffing y enumeración de cuentas.
- Cookies de sesión seguras/HttpOnly/SameSite o tokens cortos con refresh rotation; no guardar secretos en localStorage sin análisis.
- CSRF donde aplique, validación estricta de inputs y control de acceso en cada endpoint.
- MFA opcional en etapa posterior.
- Cifrado de campos PII sensibles en reposo y gestión de claves fuera del repositorio.
- Logs sin contraseñas, teléfonos, correos completos, tokens ni documentos.
- Backups cifrados, restauración probada y acceso mínimo.
- Panel administrativo con RBAC, MFA y auditoría.
- Protección anti-XSS, SQL injection, SSRF, CSRF, IDOR y abuso de WebSocket.
- Política de retención, corrección y eliminación de datos; plan de respuesta ante incidentes.

## 4. Clasificación y visibilidad

| Dato | Visible al jugador | Visible públicamente | Acceso administrativo |
|---|---|---|---|
| Username | Sí | Sí, según contexto | Sí |
| Nombre completo | Solo propietario | Nunca | Restringido y justificado |
| Correo | Solo propietario | Nunca | Restringido |
| Teléfono | Solo propietario | Nunca | Restringido |
| Saldo y movimientos | Solo propietario | No; rankings agregados opt-in o reglas claras | Acceso auditado |
| Provincia/ubicación | Según reglas del juego | Solo estado de personaje permitido | Acceso operativo justificado |
| IP/dispositivo | No | Nunca | Seguridad, con retención limitada |

## 5. Seguridad económica

- Límites de transferencia y detección de patrones anómalos.
- Confirmación adicional para acciones de alto valor.
- Claves de idempotencia y prevención de replay.
- Separación de roles de soporte, moderación, administración técnica y economía.
- No ofrecer endpoint para modificar balance manualmente.
- Procedimiento de reversión con asiento contable, evidencia y auditoría.

## 6. Edad y comunidad

La edad mínima y el tratamiento de menores deben decidirse tras revisión normativa y de protección. No aceptar usuarios menores ni recopilar fecha de nacimiento sin una decisión expresa y asesoría apropiada. Antes de habilitar chat, definir moderación, bloqueo, reportes, conservación de evidencia y reglas de comunidad.


## 7. Perfil público, tarjeta compartible y comunidades

El perfil puede tener campos públicos editables y moderados. El propietario elige cuáles compartir; dinero bancario, ahorro, deudas, correo, teléfono, nombre real, dirección, ubicación exacta, mensajes y vínculos familiares son privados por defecto. La tarjeta compartible solo expone los campos seleccionados, tiene URL pública y metadatos de vista previa que se regeneran al cambiar privacidad. No incluir saldos ni movimientos en la tarjeta.

Las solicitudes de amistad son bilaterales; el usuario controla quién puede solicitarlas. Bloquear impide mensajes, invitaciones y contacto. Comunidades y salas de chat necesitan roles, bloqueo, reportes, filtros, retención limitada y revisión antes de habilitarse. El detalle funcional está en doc 36.

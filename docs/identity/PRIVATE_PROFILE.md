# Identidad privada de la cuenta

**Estado:** implementada y probada en la rama de identidad.
**Datos privados:** nombre completo y teléfono. Ambos son opcionales.
**Dato de cuenta:** correo electrónico, visible solo para el dueño de la sesión.

## Reglas

1. El registro exige usuario, correo y contraseña; no exige nombre legal ni
   teléfono.
2. `GET /auth/account/private` solo responde al dueño de la cookie de sesión.
3. `PUT /auth/account/private` exige CSRF y origen permitido.
4. Los campos ausentes o `null` borran el dato; no se guardan cadenas vacías.
5. El nombre se normaliza (trim y espacios repetidos) y admite letras, marcas,
   espacio, punto, apóstrofo y guion; longitud 2–120.
6. El teléfono admite `+`, dígitos, espacios, paréntesis y guiones; debe quedar
   con al menos 7 dígitos y 32 caracteres como máximo.
7. Los cambios están limitados a 20 por cuenta y hora.
8. Los datos privados no aparecen en logs, en `/auth/session` ni en perfiles
   públicos.

## Persistencia

La tabla `account_private_profile` ya existe en `0004_account_identity.sql` con
`full_name` y `phone`, clave foránea a `account` y borrado en cascada. Esta
entrega no necesita una migración nueva.

## Pruebas

- `services/api/src/auth.test.ts`: normalización, nombres inválidos, teléfonos
  inválidos y longitudes límite.
- `tools/e2e/run.mjs` (`identidad-privada`): guarda desde el perfil, consulta la
  API privada y comprueba que la sesión no expone `phone` ni `fullName`.

## Pendiente

- Verificación de teléfono por SMS: no implementada; requeriría un proveedor y
  autorización expresa. El campo es informativo y editable por el dueño.
- Cambio de correo: fuera de esta entrega; el correo sigue siendo el
  identificador de registro.

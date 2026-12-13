> **Actualización 2026-12-10:** el entorno de pruebas de la entrega actual usa
> el proyecto independiente `nemesis-cuba-test` (`frosty-resonance-96688864`,
> PostgreSQL 18.7, `aws-us-east-2`), no el proyecto histórico descrito abajo.
> Ese proyecto tiene 19 migraciones aplicadas, 11 entradas editoriales y una
> cuenta sintética verificada. Usa el rol propietario del proyecto Neon
> (`neondb_owner`) solo porque la base contiene datos sintéticos; no hay roles
> separados de aplicación/migración en este proyecto nuevo. El resto de este
> documento se conserva como historial de la primera provisión y no debe usarse
> para elegir credenciales.

# Entorno de pruebas PostgreSQL — NÉMESIS CUBA

**Verificado:** 2026-12-05 (America/Havana)  
**Estado de infraestructura:** `READY`  
**Estado de integración con la aplicación/CI:** `PENDING` — todavía no se han cargado secretos de GitHub Actions ni aplicado migraciones del juego.  
**Propósito:** pruebas locales, integración, migraciones y QA. Nunca producción.

## 1. Regla fundamental

Este entorno es independiente de la rama Neon `production`. Todo agente que necesite ejecutar pruebas contra PostgreSQL debe usar exclusivamente:

- Base de datos: `nemesis_cuba_test`
- Rama Neon: `testing`
- Rol de aplicación: `nemesis_test_app`
- Rol de migraciones: `nemesis_test_migrator`

**No uses** `DATABASE_URL` de producción, el rol `neondb_owner`, el rol heredado `nemesis_app`, ni las bases `nemesis_cuba` o `neondb` en jobs de pruebas. No hagas fallback automático a credenciales de producción cuando falte una variable de test.

La base `nemesis_cuba_test` se creó como una base nueva y vacía. En la verificación inicial tenía cero tablas de usuario en el esquema `public`. No se copiaron perfiles ni registros de jugadores a esta base.

## 2. Identificación de Neon

| Propiedad | Valor |
|---|---|
| Organización | `org-divine-cloud-08158244` |
| Proyecto Neon | `lingering-poetry-40900064` |
| Región | `aws-us-east-2` |
| Versión del servidor comprobada | PostgreSQL `18.7` |
| Rama de pruebas | `testing` |
| ID de rama | `br-restless-sea-bek3fb4f` |
| Rama padre | `development` |
| ID de rama padre | `br-little-surf-bea17qy1` |
| Base de pruebas | `nemesis_cuba_test` |
| Rol de aplicación | `nemesis_test_app` |
| Rol de migraciones | `nemesis_test_migrator` |

**Panel de Neon:** [abrir la rama testing](https://console.neon.tech/app/projects/lingering-poetry-40900064/branches/br-restless-sea-bek3fb4f).

La rama `testing` se creó desde `development`, pero la base `nemesis_cuba_test` se creó después como base nueva, no como clon de la base de juego. Neon también muestra en la rama las bases heredadas `nemesis_cuba` y `neondb`; para impedir que las credenciales de test las utilicen, se revocó el permiso `CONNECT` de `PUBLIC` en esas dos bases y en la base test, y se concedió conexión explícita solo a los dos roles indicados.

La cuenta actual no permite proteger ramas ni cambiar desde esta operación el tiempo de suspensión del cómputo. Por tanto, `testing` aparece como rama no protegida en Neon. No declares que la rama esté protegida ni que tenga una política de suspensión concreta.

## 3. Roles y permisos

### `nemesis_test_app` — aplicación y pruebas de integración

- Acceso `read_write` limitado a `nemesis_cuba_test` y al esquema `public`.
- Puede conectarse a la base de pruebas y realizar operaciones DML sobre las tablas autorizadas.
- No puede crear objetos ni ejecutar migraciones DDL.
- No puede conectarse a las bases heredadas `nemesis_cuba` ni `neondb`.

Usa este rol para ejecutar la aplicación y las pruebas que no cambian el esquema.

### `nemesis_test_migrator` — migraciones y preparación de esquema

- Acceso `read_write` limitado a `nemesis_cuba_test` y al esquema `public`.
- Tiene permiso `CREATE` en `public` para crear tablas, índices y demás objetos de las migraciones.
- Los privilegios por defecto de PostgreSQL se configuraron para conceder a `nemesis_test_app` lectura/escritura sobre las tablas nuevas y permisos de uso/lectura/actualización sobre las secuencias creadas por este rol.
- No debe usarse como usuario de ejecución normal del servidor.

Usa este rol solo para aplicar migraciones y preparar o limpiar el esquema de pruebas. No lo conviertas en administrador de Neon.

## 4. Variables de entorno

Los agentes deben leer las cadenas de conexión desde variables de entorno. **Nunca escribas contraseñas ni cadenas de conexión reales en este documento, commits, logs, capturas, issues o prompts.**

| Variable | Rol que debe contener | Uso |
|---|---|---|
| `DATABASE_URL_TEST` | `nemesis_test_app` | Aplicación y pruebas de integración |
| `DATABASE_URL_TEST_MIGRATIONS` | `nemesis_test_migrator` | Migraciones DDL y preparación del esquema |

Para obtener cada URI:

1. Abre el panel de Neon enlazado arriba.
2. Selecciona la rama `testing` y la base `nemesis_cuba_test`.
3. En Connect, selecciona primero el rol correspondiente (`nemesis_test_app` o `nemesis_test_migrator`).
4. Copia la URI PostgreSQL que genera Neon; conserva el host, usuario, base, parámetros TLS y demás opciones exactas.
5. Asigna la URI del rol de aplicación a `DATABASE_URL_TEST` y la del rol de migraciones a `DATABASE_URL_TEST_MIGRATIONS`.

### Desarrollo local

Guarda las variables en un archivo local ignorado por Git, por ejemplo `.env.test.local`. Comprueba que `.env*` con secretos no se añade al repositorio. No compartas ese archivo con agentes ni lo adjuntes a issues.

### GitHub Actions

Crea un GitHub Actions Environment llamado `testing` y añade allí los dos Environment secrets:

- `DATABASE_URL_TEST`
- `DATABASE_URL_TEST_MIGRATIONS`

Los jobs que necesiten la base deben declarar `environment: testing` y mapear esos secretos a las variables del mismo nombre. No pongas las URI como variables públicas ni como valores literales del workflow. Los secretos todavía **no están configurados** en GitHub; este documento no afirma lo contrario.

Ejemplo de conexión en un job:

```yaml
jobs:
  postgres-integration:
    environment: testing
    env:
      DATABASE_URL_TEST: ${{ secrets.DATABASE_URL_TEST }}
      DATABASE_URL_TEST_MIGRATIONS: ${{ secrets.DATABASE_URL_TEST_MIGRATIONS }}
```

Los nombres de las variables deben validarse en el esquema de configuración de la aplicación cuando se integre el backend. Si una variable de test falta, el test debe fallar con un mensaje claro; nunca reutilizar la conexión de producción.

## 5. Uso obligatorio por agentes

Antes de ejecutar una prueba, el agente debe:

1. Confirmar que la rama objetivo es `testing` y que el nombre de la base en la URI es `nemesis_cuba_test`.
2. Conectar primero con `DATABASE_URL_TEST` y verificar:
   ```sql
   SELECT current_database(), current_user, current_setting('server_version');
   ```
3. Confirmar que `current_database()` devuelve `nemesis_cuba_test` y que `current_user` devuelve `nemesis_test_app`.
4. Aplicar migraciones únicamente con `DATABASE_URL_TEST_MIGRATIONS`.
5. Ejecutar las pruebas con `DATABASE_URL_TEST`, no con el rol de migraciones.
6. Registrar la versión real de PostgreSQL, migración aplicada, comando, resultado y evidencia sin publicar secretos.

Si el nombre de la base o del rol no coincide, detén la prueba. No intentes “arreglar” la URI cambiando el host o el nombre de base por intuición: vuelve a copiar la conexión del panel Neon.

## 6. Límites y precauciones

- **PostgreSQL 18.7:** la instancia disponible ejecuta la versión 18.7. Es útil para probar PostgreSQL real, pero no demuestra compatibilidad específica con PostgreSQL 17. La validación de PG17 debe seguir como pendiente si algún módulo fija esa versión como requisito.
- **Migraciones:** al verificarse este documento no se había aplicado ninguna migración del juego; el esquema `public` tenía cero tablas de usuario.
- **Datos:** utiliza fixtures sintéticos. Está prohibido copiar perfiles, correos, conversaciones, saldos, credenciales o cualquier dato real de producción.
- **Operaciones destructivas:** cualquier reset, truncado o borrado debe apuntar explícitamente a `nemesis_cuba_test` y ejecutarse con el rol de migraciones. Nunca uses un comando genérico que pueda resolver a producción por defecto.
- **Backups/restores:** no restaures snapshots ni reinicies ramas desde agentes de prueba.
- **Frontend:** el navegador y el cliente del juego nunca reciben una URI PostgreSQL. Solo el backend de pruebas puede conectarse directamente a Neon.
- **Producción:** no usar esta base como fallback de producción ni viceversa.

## 7. Evidencia de creación y comprobación (2026-12-05)

Comprobaciones realizadas directamente contra Neon:

| Comprobación | Resultado |
|---|---|
| Rama `testing` | `ready` |
| Base `nemesis_cuba_test` | creada |
| Tablas de usuario iniciales en `public` | `0` |
| Conexión con `nemesis_test_app` | PASS |
| Acceso DML separado del rol de migraciones | configurado |
| Creación de objetos con `nemesis_test_app` | denegada |
| Creación de objetos con `nemesis_test_migrator` | permitida |
| Acceso del rol de aplicación a `nemesis_cuba` y `neondb` | denegado |
| Privilegios por defecto de tablas y secuencias para el rol de aplicación | verificados |
| Conexión con producción | no utilizada ni modificada |
| Secretos de GitHub Actions | pendientes de configuración |
| Migraciones del juego | pendientes |
| Pruebas de integración del backend | pendientes |

**Estado final correcto:** infraestructura de base de pruebas creada y acceso de roles verificado; integración automática, migraciones y pruebas de aplicación aún no verificadas.

## 8. Regla para el futuro

Cuando se cree un entorno nuevo (local, preview, staging o producción), debe tener URI, roles y secretos propios. Ningún agente puede copiar una URI de un entorno a otro. Las migraciones se prueban primero en `nemesis_cuba_test`, luego en el entorno de integración que corresponda y nunca directamente en producción.

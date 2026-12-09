# Rutas y pantallas — NÉMESIS CUBA

**Estado:** no hay router todavía. La URL transporta la sesión implícita y dos tokens de identidad.

---

## 1. Superficies actuales

| Superficie | Condición | Componente | URL |
|---|---|---|---|
| Carga de sesión | `GET /auth/session` en curso | `SessionLoading` | `/` |
| Entrada / identidad | Sin sesión | `AuthPanel` | `/`, `/?verify=…`, `/?reset=…` |
| Juego | Sesión válida | `GameView` + `PlayerStatusPanel` | `/` |
| Mundo (lazy) | Sesión válida | `GameView` (chunk Phaser) | `/` |

No existe una ruta de administración en `apps/web`. `apps/admin` es un esqueleto separado y no comparte esta sesión.

---

## 2. Parámetros de URL

| Parámetro | Efecto | Seguridad |
|---|---|---|
| `?verify=<token>` | `AuthPanel` muestra el botón «Verificar mi correo» | El token se envía en el cuerpo de `POST /auth/verify-email`; no se registra |
| `?reset=<token>` | `AuthPanel` muestra el formulario de nueva contraseña | Igual; el token no se guarda |
| `?invite=<token>` | **No implementado** | Pendiente de contrato de invitaciones |

Al autenticar, `App` limpia la URL con `history.replaceState` para que el token no quede en el historial.

---

## 3. Máquina de estados de la aplicación

```
                ┌──────────────┐
                │  session === │
                │  undefined   │
                └──────┬───────┘
                       │ GET /auth/session
          ┌────────────┴────────────┐
          │ 200                     │ 401 / error
          ▼                         ▼
   ┌──────────────┐          ┌──────────────┐
   │   in-game    │◄─────────│  auth panel  │
   │ GameView +   │  login   │  (sin sesión)│
   │ status panel │─────────►│              │
   └──────┬───────┘  logout  └──────────────┘
          │ 401 en cualquier consulta
          └──────────────────────────────► auth panel
```

- `session === undefined` no significa “sin sesión”; significa “todavía no sé”.
- Un error de red al recuperar la sesión se trata como sin sesión, pero no borra nada del servidor.
- El `401` de una consulta de feature se propaga una vez; no se muestran datos de una sesión caducada.

---

## 4. Pantallas previstas (doc 47) y estado

| Pantalla | Estado | Dependencia |
|---|---|---|
| Entrada / registro / verificación | **COMPLETED** (Entrega 1) | — |
| HUD de mundo + estado del jugador | **COMPLETED** (Entrega 1) | `life`, `economy/me`, `world-clock` |
| Perfil del personaje | PENDING | `GET /players/me/life` + datos de personaje |
| Inventario | PENDING | `GET /players/me/inventory` |
| Economía / banco / comercios | PENDING | Contratos de economía y decisión de movimientos |
| Vivienda | PENDING | Contratos de vivienda |
| Transporte | PENDING | Contratos de vehículo/combustible |
| Social y chat | PENDING | Contratos sociales y WebSocket |
| Misiones y eventos | PENDING | `missions`, `events` |
| Administración | BLOCKED | `apps/admin`, `ADMIN_TOKEN`, RBAC/MFA |
| Mapa nacional / municipios | BLOCKED | Datos de mapa; el backend solo expone zona de prueba |

---

## 5. Cuándo introducir un router

Se introducirá cuando exista al menos una segunda superficie real (por ejemplo, perfil o inventario) y se decida la estructura de URL del doc 47. Requisitos previos:

1. Definir rutas y deep-linking.
2. Resolver la carga de sesión antes de renderizar rutas protegidas.
3. Code-splitting por ruta.
4. Actualizar el E2E para navegar entre superficies.
5. Documentar rutas públicas, privadas y de administración.

Hasta entonces, un router sería una dependencia sin uso real.

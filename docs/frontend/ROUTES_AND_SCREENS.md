# Rutas y pantallas — NÉMESIS CUBA

**Estado:** no hay router todavía. La URL transporta la sesión implícita y dos tokens de identidad. Las superficies autenticadas se cambian con una vista local (`world` / `character`) sin recargar.

---

## 1. Superficies actuales

| Superficie | Condición | Componente | URL |
|---|---|---|---|
| Carga de sesión | `GET /auth/session` en curso | `SessionLoading` | `/` |
| Entrada / identidad | Sin sesión | `AuthPanel` | `/`, `/?verify=…`, `/?reset=…` |
| Juego | Sesión válida, vista `world` | `GameView` + `PlayerStatusPanel` | `/` |
| Mundo (lazy) | Sesión válida, vista `world` | `GameView` (chunk Phaser) | `/` |
| Mi personaje | Sesión válida, vista `character` | `CharacterPage` (lazy) | `/` |
| Perfil | Pestaña `profile` | `ProfilePanel` | `/` |
| Inventario | Pestaña `inventory` | `InventoryPanel` | `/` |

La navegación «Mundo» / «Mi personaje» es estado de React (`App.view`), no una ruta. No hay deep-linking a perfil o inventario todavía. `characterVisited` conserva el montaje de la pantalla al volver al mundo para no repetir la carga en cada cambio.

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
   │ view=world   │  login   │  (sin sesión)│
   │ GameView +   │─────────►│              │
   │ status panel │  logout  └──────────────┘
   └──────┬───────┘
          │ nav-character
          ▼
   ┌────────────────────────────┐
   │ view=character             │
   │ CharacterPage (lazy)       │
   │ ProfilePanel | Inventory   │
   └──────┬─────────────────────┘
          │ nav-world
          └──────────────► view=world
```

- `session === undefined` no significa “sin sesión”; significa “todavía no sé”.
- Un error de red al recuperar la sesión se trata como sin sesión, pero no borra nada del servidor.
- El `401` de una consulta de feature se propaga una vez; no se muestran datos de una sesión caducada.
- `characterVisited` evita desmontar `CharacterPage` al volver al mundo; la primera visita sí carga el chunk lazy.
- Cambiar de pestaña no cambia la URL ni recarga el perfil.

---

## 4. Pantallas previstas (doc 47) y estado

| Pantalla | Estado | Dependencia |
|---|---|---|
| Entrada / registro / verificación | **COMPLETED** (Entrega 1) | — |
| HUD de mundo + estado del jugador | **COMPLETED** (Entrega 1) | `life`, `economy/me`, `world-clock` |
| Perfil del personaje | **COMPLETED** (Entrega 2) | `GET/PUT /players/me/profile` |
| Inventario | **COMPLETED** (Entrega 2), solo lectura | `GET /players/me/inventory` |
| Economía / banco / comercios | PENDING | Contratos de economía y decisión de movimientos |
| Vivienda | PENDING | Contratos de vivienda |
| Transporte | PENDING | Contratos de vehículo/combustible |
| Social y chat | PENDING | Contratos sociales y WebSocket |
| Misiones y eventos | PENDING | `missions`, `events` |
| Administración | BLOCKED | `apps/admin`, `ADMIN_TOKEN`, RBAC/MFA |
| Mapa nacional / municipios | BLOCKED | Datos de mapa; el backend solo expone zona de prueba |

---

## 5. Cuándo introducir un router

Ya existe una segunda superficie (perfil/inventario), pero se resolvió con una vista local para no bloquear la entrega. El router se introducirá cuando se decida la estructura de URL del doc 47 y se necesite deep-linking. Requisitos previos:

1. Definir rutas (`/juego`, `/personaje`, `/personaje/inventario`, etc.) y deep-linking.
2. Resolver la carga de sesión antes de renderizar rutas protegidas.
3. Code-splitting por ruta y conservar el chunk de Phaser fuera de la entrada.
4. Actualizar el E2E para navegar entre superficies y recargar una ruta profunda.
5. Documentar rutas públicas, privadas y de administración.
6. Decidir si el estado de pestaña viaja en la URL o se mantiene local.

Hasta entonces, un router sería una dependencia sin una estructura de URL aprobada. Ver `DECISIONS.md` ADR-013.

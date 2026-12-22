# Catálogo de componentes — NÉMESIS CUBA

**Ubicación:** `apps/web/src/ui/`.
**Exportación:** `import { Button, Card, Meter } from '../ui';`
**Estilos:** `tokens.css` + `ui.css` se importan una vez en `main.tsx`.

---

## 1. Primitivas

### Button

```tsx
<Button variant="primary" size="sm" loading={saving} onClick={save}>
  Guardar
</Button>
```

| Prop | Tipo | Defecto | Descripción |
|---|---|---|---|
| `variant` | `'primary' \| 'secondary' \| 'quiet' \| 'danger'` | `secondary` | Jerarquía visual |
| `size` | `'md' \| 'sm'` | `md` | `sm` reduce altura a 36 px |
| `block` | `boolean` | `false` | Ocupa el ancho disponible |
| `loading` | `boolean` | `false` | Deshabilita, añade spinner y `aria-busy` |
| `type` | `'button' \| 'submit' \| 'reset'` | `button` | Evita envíos accidentales |

Estados: normal, hover (elevación 1 px), active, focus-visible, disabled, loading.
Pruebas: `ui/primitives.test.tsx`.

---

### Card

```tsx
<Card variant="raised" labelledBy="wallet-title" title="Cartera" subtitle="Saldo confirmado">
  …
</Card>
```

| Prop | Tipo | Descripción |
|---|---|---|
| `variant` | `'surface' \| 'raised'` | Elevación |
| `flush` | `boolean` | Sin padding (para tablas/listas) |
| `title` / `subtitle` | `ReactNode` | Cabecera opcional |
| `actions` | `ReactNode` | Acción a la derecha |
| `labelledBy` | `string` | `id` del título para `aria-labelledby` |

Usado por: `AuthPanel`, `PlayerStatusPanel`.

---

### Badge

| Tono | Uso |
|---|---|
| `neutral` | Etiqueta sin semántica |
| `info` | Servidor, siesta, información |
| `gold` | CUP / moneda ficticia |
| `success` | En marcha, ánimo bueno |
| `warning` | Pausado |
| `danger` | Error |

No usar un badge como única fuente de un estado crítico; acompañarlo de texto.

---

### Meter

```tsx
<Meter label="Energía" value={65} tone="energy" hint="Se recupera con la siesta." />
```

- Limita `value` a `0..max` y redondea para mostrar.
- `role="progressbar"` con `aria-valuenow`, `aria-valuemax`, `aria-valuetext`.
- `testId` permite localizar el contenedor en pruebas; el rol queda dentro.
- Tonos: `energy` (oro), `success`, `warning`, `danger`, `info` (turquesa).

---

### Field

```tsx
<Field id="email" label="Correo" hint="Usa uno real" error={error}>
  {(control) => <input {...control} type="email" name="email" />}
</Field>
```

- El render prop entrega `id`, `aria-describedby` y `aria-invalid`.
- El error se muestra con `role="alert"`.
- No incluye el `<input>`: cada formulario decide el tipo y los atributos.

---

### StatusBanner

| Tono | Rol ARIA | Uso |
|---|---|---|
| `info` | `status` | Información neutral |
| `success` | `status` | Confirmación |
| `warning` | `alert` | Advertencia |
| `danger` | `alert` | Error |

Acepta `title`, `children`, `action` y `testId`. `AuthPanel` usa `testId="auth-notice"` y `testId="auth-error"`.

---

### EmptyState

Para ausencia real de datos. No se usa para disimular un error; para eso está `StatusBanner`.

---

### Spinner

`role="status"` con etiqueta accesible (`label`). Se usa en carga de sesión, carga del mundo y botones.

---

### Icon

Nombres disponibles: `coin`, `clock`, `refresh`, `bolt`, `food`, `heart`, `user`, `moon`, `wifi-off`, `alert`, `check`, `compass`, `box`.

```tsx
<Icon name="moon" />
```

Es decorativo (`aria-hidden`). Si transmite información, el texto cercano debe decirla.

---

### Avatar

```tsx
<Avatar name={profile.name} avatarKey={profile.avatarKey} size="lg" />
```

| Prop | Tipo | Descripción |
|---|---|---|
| `name` | `string` | Nombre usado para iniciales y etiqueta accesible |
| `avatarKey` | `string \| null` | Clave del contrato; se expone como `data-avatar-key` |
| `size` | `'sm' \| 'md' \| 'lg'` | Tamaño visual |

No carga imágenes externas. Si no hay ilustración para la clave, muestra iniciales; nunca inventa una URL.

---

### Toggle

```tsx
<Toggle
  label="Mostrar ciudad"
  checked={form.showCity}
  onChange={(value) => update('showCity', value)}
/>
```

- `role="switch"` con `aria-checked`.
- Control de al menos 44 px; etiqueta dentro del botón.
- `hint` opcional se asocia visualmente; el estado siempre se anuncia.
- No se usa para acciones destructivas ni para enviar formularios.

---

### ErrorBoundary

Envuelve el chunk lazy de Phaser. Si el render falla, muestra un `StatusBanner` con botón «Recargar». No captura errores asíncronos de red; esos los maneja cada consulta.

---

## 2. Componentes de feature

| Componente | Ubicación | Responsabilidad | Estados |
|---|---|---|---|
| `AuthPanel` | `auth/AuthPanel.tsx` | Login, registro, verificación, recuperación y reset | carga, error, aviso, modos |
| `GameView` | `game/GameView.tsx` | Canvas Phaser, HUD de movimiento, controles | conectando, conectado, error, reintento |
| `PlayerStatusPanel` | `player/PlayerStatusPanel.tsx` | Necesidades, cartera y reloj desde el servidor | carga, error por sección, vacío, actualización |
| `CharacterPage` | `character/CharacterPage.tsx` | Composición de perfil e inventario con pestañas | carga diferida, pestaña activa |
| `ProfilePanel` | `character/ProfilePanel.tsx` | Perfil público y edición con visibilidad | carga, error, vacío, edición, guardando, conflicto |
| `InventoryPanel` | `character/InventoryPanel.tsx` | Unidades confirmadas por el servidor | carga, error, vacío, actualización |

### PlayerStatusPanel

Props:

```ts
interface PlayerStatusPanelProps {
  api: PlayerStatusApi;
  worldId: string;
  onUnauthorized?: () => void;
}
```

- Consulta en paralelo `life`, `economy/me` y `world-clock`.
- Si una sección falla, las otras siguen visibles.
- Si las tres fallan, muestra un único error y ninguna cifra.
- Si alguna devuelve 401, llama a `onUnauthorized` una vez.
- El botón «Actualizar» vuelve a consultar; no hay sondeo automático.
- La siesta activa un contador de 1 s solo mientras está en curso.

Pruebas: `player/PlayerStatusPanel.test.tsx` (carga, éxito, error parcial, 401, fallo total).

### CharacterPage

- Se carga con `React.lazy`; `App` muestra `CharacterLoading` mientras llega el chunk.
- Pestañas «Perfil» e «Inventario» con `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls` y navegación con flechas/Home/End.
- Mantiene el perfil montado al cambiar de pestaña para no perder el formulario; el inventario se monta al activarse.
- Recibe `worldId` y `onUnauthorized`.

### ProfilePanel

Props principales:

```ts
interface ProfilePanelProps {
  worldId: string;
  api?: ProfileApi;
  onUnauthorized?: () => void;
}
```

- Carga `GET profile` y muestra solo los campos visibles.
- Edición con `PUT profile` y `expectedVersion`; envía el formulario completo y los campos no modificados conservan el valor cargado.
- Un `409 profile_version_conflict` conserva el formulario y pide recargar; no pisa el servidor.
- Vacío real: el perfil siempre existe si la sesión es válida; si el servidor no devuelve campos, se muestran textos neutros, no datos inventados.
- Pruebas: `characterPanels.test.tsx` (carga, guardado, deduplicación de guardados, error, visibilidad).

### InventoryPanel

- Carga `GET inventory`; muestra `displayName`, `category`, `unit` y `units` confirmados.
- Estados: carga, error con reintento, vacío con acción «Actualizar», éxito.
- No permite editar cantidades ni productos.
- Pruebas: `characterPanels.test.tsx` (carga, items, vacío, error, reintento).

---

## 3. Convenciones

- Un componente = una carpeta/archivo; sin archivos gigantes.
- Props `readonly` y tipadas; sin `any`.
- `className` se combina con `cx` solo cuando el componente lo expone.
- Los `data-testid` son estables y semánticos (`player-status-refresh`, `balance-cup`).
- Los componentes de `ui/` no importan API ni dominio de juego.
- Los textos de UI están en español y usan el vocabulario del juego (CUP, NEM, CUP-R, siesta, ánimo).

---

## 4. Pendientes del catálogo

| Componente | Motivo | Dependencia |
|---|---|---|
| `Modal` / `Dialog` | No hay aún una pantalla que lo necesite | Comercio o confirmación de compra |
| `Select` estilizado | No hay formulario con selector real | Filtros de mercado |
| `Toast` | Los avisos actuales son inline | Sistema de notificaciones |
| `Table` | No hay listado administrativo | `apps/admin` |
| `Pagination` | El inventario actual devuelve la lista completa | Contrato de paginación |


---

## Componentes de la Entrega 3

| Componente | Archivo | Uso |
|---|---|---|
| `PublicLayout` | `app/layouts/PublicLayout.tsx` | Cabecera, menú móvil y pie del portal |
| `AuthLayout` | `app/layouts/AuthLayout.tsx` | Superficie de acceso |
| `ProtectedLayout` (`AppShell`) | `app/layouts/AppShell.tsx` | Juego, personaje y onboarding |
| `RouterProvider`, `Link`, `useRouter` | `app/router.tsx` | Navegación real |
| `ActionLink` | `app/components/ActionLink.tsx` | Enlace con apariencia de botón |
| `PageHero`, `Section`, `Callout`, `AsyncBlock`, `EmptyBlock`, `ErrorBlock`, `LoadingBlock`, `Breadcrumbs`, `Pagination`, `StateBadge`, `ActionPair` | `public/components/content.tsx` | Composición del portal |
| `AvatarPreview` | `character/onboarding/AvatarPreview.tsx` | Vista previa vectorial del personaje |
| `PasswordInput` | `auth/pages/AuthPages.tsx` | Contraseña con mostrar/ocultar |

Se reutilizan `Button`, `Card`, `Field`, `Badge`, `StatusBanner`, `EmptyState`,
`Spinner`, `Meter`, `Avatar`, `Toggle` y los tokens existentes. No se creó un
segundo sistema visual.


---

## Componentes de conectividad

| Componente | Archivo | Uso |
|---|---|---|
| `ConnectivityProvider` | `connectivity/ConnectivityProvider.tsx` | Estado global y aviso, montado en la raíz de `App` |
| `useConnectivity` | `connectivity/ConnectivityContext.ts` | Estado (`status`, `isOnline`, `isDegraded`), `retry` y `dismissRecovery` |
| `ConnectivityBanner` | `connectivity/ConnectivityBanner.tsx` | Avisos de offline, servidor no disponible, reconexión y recuperación |

El aviso **no duplica** primitivas: compone `StatusBanner` y `Button` del paquete
`packages/design-system` y usa solo tokens `--nc-*` en `connectivity.css`.

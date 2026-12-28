# Sistema de diseño compartido — NÉMESIS CUBA

**Estado:** obligatorio para todas las superficies React.
**Fuente de verdad:** `packages/design-system/`.

## Objetivo

Todas las páginas, módulos y aplicaciones deben parecer partes del mismo producto. El diseño no pertenece a cada pantalla ni a cada agente: pertenece a este paquete compartido. Una página nueva compone los mismos patrones y tokens; no crea su propio lenguaje visual.

## Estructura canónica

| Ruta | Responsabilidad |
|---|---|
| `packages/design-system/tokens.css` | Única fuente de colores, tipografía, espaciado, radios, sombras, capas y medidas |
| `packages/design-system/base.css` | Reset y estilos globales/patrones CSS compartidos |
| `packages/design-system/components.tsx` | Componentes React reutilizables |
| `packages/design-system/index.ts` | API pública de componentes |
| `AGENTS.md` | Reglas que todos los agentes deben obedecer |
| `CLAUDE.md` | Reenvía a las reglas de AGENTS.md |

## Integración obligatoria

Cada aplicación importa `packages/design-system/base.css` una sola vez desde su punto de entrada. Las hojas locales solo pueden definir composición específica del módulo y deben consumir tokens `--nc-*`; no pueden declarar otra paleta ni redefinir reset, tipografía o escala global.

Los componentes disponibles son:

- `PageLayout`: contenedor y encabezado coherentes de página.
- `Section`: agrupación semántica de contenido.
- `Card`: superficie compartida.
- `Button`: control con variantes semánticas primary, secondary y quiet. En
  `secondary`, el estado hover cambia el borde y conserva el color de texto
  principal: usar el color de acento como texto sobre el fondo hover no alcanza
  el contraste AA (3.7:1).
- `Badge`: indicador compacto.
- `Field`: etiqueta y agrupación de control de formulario.
- `StatusBanner`: aviso de estado; `ConnectivityBanner` lo reutiliza con los
  tonos `warning`, `info` y `success` en lugar de crear uno propio.

Antes de crear uno nuevo, busca en el paquete. Si falta una capacidad, extiende este paquete, actualiza sus pruebas y documenta su API. No copies y pegues componentes en las aplicaciones.

## Tokens y estilo

- Colores: únicamente `--nc-color-*`.
- Tipografía: `--nc-font-*`.
- Espaciado: `--nc-space-*`.
- Radios: `--nc-radius-*`.
- Sombras y foco: `--nc-shadow-*`, `--nc-focus-*`.
- Medidas y capas: `--nc-content-*`, `--nc-control-*`, `--nc-layer-*`.

No se permiten colores hexadecimales, RGB/HSL, nombres de color ni valores de color inline fuera de `tokens.css`. Tampoco se permiten medidas visuales arbitrarias si existe un token equivalente. Para un nuevo valor común, primero se añade un token con nombre semántico y se justifica aquí.

Los colores del motor Phaser, shaders, assets y datos del mundo no son tokens de interfaz. No deben utilizarse para estilos de controles React.

### Extensiones para teléfono y avisos (2026-12-10)

La entrega de notificaciones y el teléfono necesitan superficies densas y estados
semánticos que no existían en la escala inicial. Se añadieron a `tokens.css`, no a
las hojas locales:

- `--nc-color-info-soft`, `--nc-color-success-soft`, `--nc-color-warning-soft`,
  `--nc-color-danger-soft`, `--nc-color-brand-soft`: fondos de badges, símbolos y
  tarjetas de estado con contraste suficiente.
- `--nc-font-size-2xs`: etiquetas compactas del HUD y del teléfono.
- `--nc-space-12`: separación de 48 px para composiciones amplias.
- `--nc-radius-xs`, `--nc-border-width-strong`: detalles finos y acentos.
- `--nc-control-height-compact`: controles secundarios de 32 px.
- `--nc-phone-width`, `--nc-phone-height`, `--nc-phone-radius`,
  `--nc-phone-max-height`: marco del teléfono.
- `--nc-overlay-max-height`: altura máxima de paneles flotantes.

Estas extensiones son compartidas y semánticas. No autorizan una paleta local ni
valores arbitrarios por página.

## Reglas de consistencia

1. Las aplicaciones web y admin usan el mismo paquete y la misma versión de tokens.
2. Misma función significa mismo componente y misma variante; no se crean botones/tarjetas locales equivalentes.
3. Las diferencias entre jugador y administración son de información, permisos y composición, no de identidad visual.
4. Responsive, accesibilidad, foco visible, estados disabled/loading/error y touch targets son parte del componente compartido.
5. Los cambios de tokens deben revisar todas las aplicaciones consumidoras en una misma entrega.
6. Las páginas existentes se migran progresivamente sin romper contratos funcionales; toda página nueva nace ya dentro del sistema.

## Validación automática

Ejecuta:

```bash
npm run design:check
```

El verificador falla si encuentra colores literales, medidas de UI no tokenizadas en CSS o estilos inline React dentro de las aplicaciones. El workflow CI ejecuta este control. No se aceptan exclusiones globales ni cambios para silenciar falsos positivos sin añadir una prueba que documente la excepción técnica.

## Criterios de aceptación

- [ ] Web y admin importan el mismo `base.css`.
- [ ] Los tokens existen en un único archivo canónico.
- [ ] Los componentes compartidos se exportan desde un único punto de entrada.
- [ ] No hay paletas duplicadas en las apps.
- [ ] El control automático detecta hex, RGB/HSL, nombres de color, medidas visuales no tokenizadas y estilos inline React.
- [ ] CI ejecuta el control.
- [ ] AGENTS.md obliga a todos los agentes a consultar y reutilizar el sistema.

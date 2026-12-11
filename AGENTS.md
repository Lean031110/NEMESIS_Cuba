# Instrucciones obligatorias para agentes — NÉMESIS CUBA

Lee primero `AGENT_GUIDE.md`. Sus reglas de ingeniería, seguridad, arquitectura, pruebas y límites de autorización siguen vigentes.

## Sistema de diseño: autoridad única

La única fuente de verdad visual del producto es `packages/design-system/`:

- `tokens.css`: colores, tipografía, espaciado, radios, sombras, bordes, capas y medidas.
- `base.css`: normalización y estilos globales compartidos.
- `components.tsx` / `index.ts`: componentes React reutilizables.
- `docs/design/DESIGN_SYSTEM.md`: contrato visual, uso y criterios de aceptación.

### Reglas no negociables

1. Antes de crear o modificar una interfaz, lee `docs/design/DESIGN_SYSTEM.md`.
2. Reutiliza los componentes existentes de `packages/design-system`; no recrees botones, tarjetas, campos, badges, encabezados, contenedores ni secciones.
3. Importa el sistema global compartido en cada aplicación. No crees otra paleta, reset, tipografía o escala de espaciado por aplicación.
4. Todos los colores, tamaños, radios, sombras, tipografías y espacios de UI deben venir de variables de `tokens.css`. Prohibidos los valores visuales arbitrarios en CSS, atributos `style` y estilos inline.
5. No crees variantes visuales locales para una misma función. Si un componente no cubre un caso real, extiende el componente compartido de forma compatible y documenta el cambio.
6. No inventes estilos por página, agente, provincia, municipio, dispositivo o módulo. Las diferencias funcionales se expresan con composición, variantes semánticas aprobadas y datos; no con diseños independientes.
7. La identidad visual del mundo (sprites, tiles, fachadas y prefabs) se rige además por VIS-001. No mezcles tokens de UI con colores internos de assets o renderizado del mundo.
8. No cambies la paleta ni los tokens sin actualizar la documentación, pruebas y todas las superficies consumidoras.
9. No elimines ni debilites el control automático de consistencia visual para hacer pasar una PR.
10. Ejecuta `npm run design:check` antes de entregar cualquier cambio de interfaz. CI lo ejecuta obligatoriamente.

### Excepciones acotadas

Los valores numéricos de color requeridos por el motor de juego, shaders, generación de assets o datos de simulación no son estilos de interfaz. Deben vivir en el módulo técnico correspondiente, estar justificados y no usarse para pintar controles React. Las excepciones deben ser explícitas y verificables; nunca se permiten exclusiones globales de carpetas de UI.

### Orden de trabajo

No desarrolles páginas nuevas hasta comprobar que los componentes y patrones compartidos cubren el caso. Si falta algo, propone primero una extensión al sistema compartido; no construyas una alternativa local. Toda nueva pantalla debe componerse con el mismo layout y componentes, manteniendo identidad visual y comportamiento responsive/accesible.

# THIRD_PARTY_NOTICES — registro de dependencias y licencias

Regla (AGENT_GUIDE §5): ninguna dependencia, asset, fuente tipográfica o
música se incorpora sin registrar licencia, origen y compatibilidad con la
política de derechos reservados del titular. Este archivo se actualiza en el
mismo PR que añade la dependencia.

## Dependencias de build y pruebas (Fase A)

| Paquete | Ámbito | Licencia | Uso |
|---|---|---|---|
| typescript | dev (todos los workspaces) | Apache-2.0 | compilación y typecheck |
| eslint, @eslint/js, typescript-eslint | dev (raíz) | MIT | lint |
| prettier | dev (raíz) | MIT | formato |
| vitest | dev (todos los workspaces con pruebas) | MIT | pruebas unitarias |
| @types/node | dev (services, packages) | MIT | tipos de Node |
| @types/react, @types/react-dom | dev (apps) | MIT | tipos de React |
| vite, @vitejs/plugin-react | dev (apps) | MIT | build del cliente |
| react, react-dom | runtime (apps) | MIT | UI del shell |
| fastify | runtime (services/api) | MIT | servidor HTTP |

Licencias por confirmar con la versión exacta instalada en el primer lockfile
comprometido (NC-078); cualquier cambio de licencia en una versión futura se
reevalúa aquí antes de actualizar.

## Runtime de infraestructura (fuera del paquete npm)

| Componente | Licencia | Uso |
|---|---|---|
| Node.js LTS 22 | Licencia de Node (MIT y componentes con licencia propia) | runtime JS |
| PostgreSQL 17 | Licencia PostgreSQL (estilo BSD/MIT) | persistencia (Fase B) |
| Alpine Linux (imagen base) | MIT y otras | contenedores |

No hay aún assets, tipografías ni música de terceros en el juego.

## Assets generados con PixelLab

| Asset | Herramienta | Fecha | Licencia | Uso |
|---|---|---|---|---|
| assets/tilesets/camaguey-pilot/tileset-tierra-hierba-16px.png (SHA-256 a3267d5f10b7903cbbe48bd2fa750eb4269b54d3804f7cd05720fc6dc3d175da) | PixelLab MCP create_topdown_tileset (standard, 16px, 16 tiles Wang), id cbf621d2-4124-49eb-afd6-41a9e0e6b621, coste 1 generacion | 2026-12-23 | PixelLab Terms of Service (2026-10-30): el usuario es dueno del copyright de sus creaciones, con uso comercial y no comercial sin permiso adicional. Ver https://www.pixellab.ai/termsofservice | Piloto Camaguey: terreno tierra seca/hierba. Estado review en el registro de assets; no es arte aprobado hasta revision visual e integracion. |
| assets/tilesets/camaguey-pilot/tileset-hierba-asfalto-16px.png (SHA-256 d3187869bdbedfce8ec578edbaa3782ee12bf1c98a363b7b485f24cbff991988) | PixelLab MCP create_topdown_tileset (standard, 16px, 16 tiles Wang), id ae02b5ba-437b-4b8b-a3d2-f49c23e29335, encadenado desde la hierba de C1a, coste 1 generacion | 2026-12-23 | PixelLab Terms of Service (2026-10-30): el usuario es dueno del copyright de sus creaciones, con uso comercial y no comercial sin permiso adicional. Ver https://www.pixellab.ai/termsofservice | Piloto Camaguey: calle de asfalto sobre hierba (paso C1b). Estado draft en el registro de assets hasta revision del propietario; no es arte aprobado. |
| assets/tilesets/camaguey-pilot/tileset-asfalto-acera-16px.png (SHA-256 499bdf97145280beb961646371301ad765e145d3736bacd953dfc6fa52837ba3) | PixelLab MCP create_topdown_tileset (standard, 16px, 16 tiles Wang), id 2b1ce8d7-9d29-41f9-b216-3ca21a6d7b8c, encadenado desde el asfalto de C1b, coste 1 generacion | 2026-12-23 | PixelLab Terms of Service (2026-10-30): el usuario es dueno del copyright de sus creaciones, con uso comercial y no comercial sin permiso adicional. Ver https://www.pixellab.ai/termsofservice | Piloto Camaguey: acera de concreto sobre asfalto (paso C1c). Estado draft en el registro de assets hasta revision del propietario; no es arte aprobado. |
| assets/pixellab/camaguey/camaguey-palm-tree-32x32.png (SHA-256 342b8e0a9c404a09aa2d32ceb222cce17fb129b29daed26e5a77b908688bdedb) | PixelLab MCP create_object_pro_flash (32x32, 1 direccion, vista cenital), object id 923b52f2-8ee2-426e-8fdc-d2132b158adc, coste 5 generaciones | 2026-12-23 | PixelLab Terms of Service (2026-10-30): el usuario es dueno del copyright de sus creaciones, con uso comercial y no comercial sin permiso adicional. Ver https://www.pixellab.ai/termsofservice | Piloto Camaguey: palmera reutilizable (unidad C3). Estado draft en el registro de assets hasta revision del propietario; referencia de arte, el render sigue procedural. |
| assets/pixellab/camaguey/camaguey-shade-tree-32x32.png (SHA-256 95863e98e25b5a3bd2c22f1e6abb6daa2ab43bbfbe9c066a7fc8268ddc503555) | PixelLab MCP create_object_pro_flash (32x32, 1 direccion, vista cenital), object id cfa04a21-5f27-4c53-89d2-a93de9d2ff8a, coste 5 generaciones | 2026-12-23 | PixelLab Terms of Service (2026-10-30): el usuario es dueno del copyright de sus creaciones, con uso comercial y no comercial sin permiso adicional. Ver https://www.pixellab.ai/termsofservice | Piloto Camaguey: arbol de sombra de plaza reutilizable (unidad C3). Estado draft en el registro de assets hasta revision del propietario; referencia de arte, el render sigue procedural. |

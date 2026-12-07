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

## Recursos artísticos del proyecto (rama de arte, 2026-12-04)

| Recurso | Origen | Licencia | Notas |
|---|---|---|---|
| Logotipo, isotipo, variantes y maestros SVG | generado por código propio del proyecto (`nmart`) | propietario del proyecto (ver LICENSE/NOTICE) | sin fuentes externas |
| Iconos, componentes UI, teléfono, sprites, tiles y material de marca | generado por código propio del proyecto | propietario del proyecto | sin assets de terceros |

No se incorporan tipografías distribuidas, sprites, imágenes ni música de
terceros: todos los recursos visuales del lote son originales. Si en el
futuro se añade un recurso externo, se registra aquí con autor, URL,
versión, licencia, fecha, atribución, restricciones y hash (doc 24 §6).

<p align="center">
  <img src="brand/logos/nemesis-cuba-logo.png" alt="NÉMESIS CUBA" width="240">
</p>

<h1 align="center">NÉMESIS CUBA</h1>

<p align="center">
  <strong>Tu vida. Tu barrio. Tu historia.</strong><br>
  Un simulador de vida persistente inspirado en la Cuba contemporánea.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/estado-prototipo_jugable-e3b04b?style=for-the-badge" alt="Estado: prototipo jugable">
  <img src="https://img.shields.io/badge/plataforma-web_mobile--first-12606b?style=for-the-badge" alt="Plataforma: web mobile first">
  <img src="https://img.shields.io/badge/lenguaje-TypeScript-3178c6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Node.js-22%2B-43853d?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 22 o superior">
</p>

<p align="center">
  <a href="https://github.com/Lean031110/NEMESIS_Cuba/stargazers">
    <img src="https://img.shields.io/github/stars/Lean031110/NEMESIS_Cuba?style=flat-square&color=e3b04b" alt="GitHub stars">
  </a>
  <a href="https://github.com/Lean031110/NEMESIS_Cuba/network/members">
    <img src="https://img.shields.io/github/forks/Lean031110/NEMESIS_Cuba?style=flat-square&color=12606b" alt="GitHub forks">
  </a>
  <a href="https://github.com/Lean031110/NEMESIS_Cuba/issues">
    <img src="https://img.shields.io/github/issues/Lean031110/NEMESIS_Cuba?style=flat-square" alt="GitHub issues">
  </a>
  <a href="https://github.com/Lean031110/NEMESIS_Cuba/pulls">
    <img src="https://img.shields.io/github/issues-pr/Lean031110/NEMESIS_Cuba?style=flat-square" alt="Pull requests abiertas">
  </a>
</p>

<p align="center">
  <a href="#el-juego">El juego</a> ·
  <a href="#estado-del-proyecto">Estado</a> ·
  <a href="#arquitectura">Arquitectura</a> ·
  <a href="#inicio-rapido">Instalación</a> ·
  <a href="#documentacion">Documentación</a> ·
  <a href="#contribuir">Contribuir</a>
</p>

---

> **NÉMESIS es el mundo que recuerda.**  
> El mundo no se detiene por ti. Pero nunca será el mismo después de ti.

## El juego

NÉMESIS CUBA es un simulador social de vida persistente. Creas un personaje, entras en un barrio, administras tus necesidades y recursos, construyes relaciones y participas en una sociedad virtual que conserva el resultado de las acciones de sus habitantes.

La ambientación toma referencias de la Cuba contemporánea: sus ciudades, barrios, vida cotidiana, cultura y dinámicas económicas. Es una **ficción interactiva**, no una representación oficial del país ni una reproducción cartográfica exacta. Los asentamientos, calles y lugares jugables pueden ser diseñados o generados para el juego, manteniendo una identidad cubana reconocible.

El proyecto está pensado para jugadores de Cuba, de la diáspora y de cualquier parte del mundo.

### Pilares de diseño

- **Una vida propia:** cada personaje tiene identidad, necesidades, recursos, objetivos y decisiones.
- **Un mundo persistente:** el servidor conserva los hechos del juego y valida las acciones importantes.
- **Sociedad y comunidad:** amistades, perfiles, conversaciones, convivencia y participación.
- **Economía simulada:** empleos, producción, mercados, servicios y movimientos contables sujetos a reglas verificables.
- **Territorio modular:** un mundo que puede crecer desde un barrio hasta ciudades y regiones conectadas.
- **NPC con autonomía:** habitantes con rutinas y decisiones propias; la simulación avanzada sigue en desarrollo.
- **Accesibilidad:** experiencia web mobile-first, con una interfaz que también pueda utilizarse en PC.

### Dirección visual

La dirección artística de producción utiliza **pixel art isométrico 2.5D**, tiles en rombo 2:1, edificios modulares con volumen por capas y sprites pequeños, limpios y bien definidos. **TheoTown es una referencia de perspectiva, modularidad y legibilidad, no una fuente de recursos:** los mapas, edificios, vehículos, personajes, iconos e interfaz de NÉMESIS son originales y reflejan la arquitectura y vida cotidiana cubanas.

La nueva dirección está especificada, pero el renderizador jugable aún requiere la migración técnica por etapas. Consulta [VIS-002 — Dirección de arte isométrica](docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md) y la [guía de identidad de marca](brand/BRAND.md).

## Estado del proyecto

<blockquote>
  <strong>Etapa actual: prototipo jugable.</strong> La experiencia disponible se concentra en una zona de prueba y en una selección de sistemas conectados al backend. Todavía no representa el mapa nacional completo ni una versión final abierta al público.
</blockquote>

La tabla siguiente distingue lo que ya está disponible de lo que solo existe parcialmente o continúa planificado. Se basa en el catálogo de capacidades del propio portal: [apps/web/src/content/site.ts](apps/web/src/content/site.ts).

| Sistema | Estado | Alcance real |
|---|---|---|
| Cuentas y sesiones | **Disponible** | Registro, inicio y cierre de sesión, verificación de correo y gestión de identidad. |
| Movimiento del personaje | **Disponible** | El servidor valida el movimiento y la posición dentro de la zona de prueba. |
| Estado del jugador | **Disponible** | Datos de energía, hambre, ánimo y hora consultados desde el servidor. |
| Perfil e inventario | **Disponible** | Perfil con controles de visibilidad e inventario persistido. |
| Configuración inicial | **Disponible** | Apariencia y territorio de origen del personaje guardados en el servidor. |
| Catálogo territorial | **Disponible** | Registro administrativo de Cuba; no equivale a geometría ni a un mapa nacional jugable. |
| Portal público | **Disponible** | Presentación del proyecto, contenidos editoriales, comunidad, ayuda y estado del servicio. |
| Economía y contabilidad | **Parcial** | Existe una base de backend y ledger; la experiencia económica completa aún no está publicada. |
| Relaciones y chat | **Parcial** | Hay capacidades de amistad, bloqueo y chat en el backend; falta completar su experiencia de juego. |
| Misiones, NPC y eventos | **Parcial** | Existen componentes del núcleo; no equivale todavía a una sociedad autónoma completa. |
| Mapa nacional jugable | **Planificado** | La geometría, las ciudades, los barrios y su conexión se amplían por etapas. |
| Vivienda, viajes y servicios urbanos | **Planificado** | Diseñados y en desarrollo; no se presentan como sistemas completos disponibles. |
| Teléfono y aplicaciones del jugador | **Planificado** | El catálogo está definido; la experiencia completa del teléfono aún no está habilitada. |

**Importante:** una función documentada, una rama de trabajo o una pull request abierta no significa que esté integrada en <code>main</code>. El estado final debe comprobarse en el código y en las pruebas de la rama principal.

### Capturas y material visual

Todavía no se incluye una galería de capturas de gameplay: no hay en <code>main</code> una colección aprobada y verificable que represente correctamente el estado jugable actual. La ilustración conceptual que aparece en el portal no debe confundirse con una captura del juego.

Cuando exista una sesión reproducible y capturada desde la versión integrada, esta sección podrá incorporar imágenes del mundo, la interfaz, el movimiento y las vistas móviles. Es preferible publicar menos imágenes y que sean reales a presentar mockups como gameplay.

## Arquitectura

El proyecto separa la presentación visual de la autoridad del mundo. El navegador muestra el estado y envía intenciones; la API valida permisos y reglas; los módulos de dominio calculan cambios; PostgreSQL conserva los datos confirmados.

~~~mermaid
flowchart TD
    A["Jugador · navegador móvil o PC"]
    B["React + Vite · portal e interfaz"]
    C["Phaser 4 · mundo isométrico 2.5D"]
    D["API Fastify · HTTP y WebSocket"]
    E["Módulos de dominio · vida, mundo, social y economía"]
    F["Worker · tareas y ciclos durables"]
    G[("PostgreSQL · persistencia y migraciones")]

    A --> B
    A --> C
    B <--> D
    C <--> D
    D --> E
    F --> E
    E <--> G
    F <--> G
~~~

### Principios técnicos

- **Autoridad del servidor:** el cliente no puede decidir por sí mismo saldos, precios finales, propiedad, permisos ni resultados sensibles.
- **Persistencia:** los cambios importantes se guardan en PostgreSQL y se validan mediante transacciones.
- **Idempotencia:** los reintentos de operaciones sensibles no deben duplicar movimientos o recompensas.
- **Dominio independiente del renderizador:** las reglas del mundo deben poder probarse sin abrir el cliente gráfico.
- **Modularidad:** cada área funcional tiene contratos, pruebas y límites claros.
- **Seguridad y privacidad:** sesiones protegidas, validación del servidor, controles CSRF y separación entre datos públicos y privados.
- **Evolución gradual:** la expansión del mapa, los sistemas y la infraestructura debe ser incremental y verificable.

### Tecnologías

| Área | Tecnología |
|---|---|
| Lenguaje principal | TypeScript |
| Cliente y portal | React 19 + Vite |
| Renderizado del mundo | Phaser 4 |
| Backend | Node.js 22+ + Fastify |
| Base de datos | PostgreSQL |
| Entorno reproducible | Docker Compose |
| Pruebas | Vitest, Node Test Runner y Playwright |
| Comunicación | HTTP y WebSocket |

## Inicio rápido

### Requisitos

- Node.js **22 o superior**.
- npm **10 o superior**.
- PostgreSQL 17/18, o Docker con Docker Compose.
- Git.

No necesitas Neon ni Cloudflare para ejecutar el backend localmente.

### 1. Clonar e instalar

~~~bash
git clone https://github.com/Lean031110/NEMESIS_Cuba.git
cd NEMESIS_Cuba

npm ci
cp .env.example .env
~~~

Utiliza credenciales locales desechables en <code>.env</code>. Nunca subas ese archivo, tokens, contraseñas ni cadenas de conexión al repositorio.

### 2. Iniciar PostgreSQL y aplicar migraciones

Con Docker:

~~~bash
docker compose up -d postgres
npm run migrate
~~~

Si utilizas una instalación local de PostgreSQL, configura <code>DATABASE_URL</code> en <code>.env</code> antes de ejecutar las migraciones.

### 3. Compilar los paquetes

~~~bash
npm run build
~~~

### 4. Iniciar los servicios

Abre terminales independientes desde la raíz del repositorio.

**API:**

~~~bash
npm run start -w @nemesis/api
~~~

**Worker:**

~~~bash
npm run start -w @nemesis/worker
~~~

**Cliente web:**

~~~bash
npm run dev -w @nemesis/web
~~~

La aplicación web de desarrollo utiliza Vite y, por defecto, está disponible en:

<http://localhost:5173>

La API local utiliza:

<http://localhost:3000>

### 5. Comprobar la API

~~~bash
curl -fsS http://localhost:3000/health/live
curl -fsS http://localhost:3000/ready
~~~

<code>/health/live</code> comprueba que el proceso responde. <code>/ready</code> verifica que la API puede atender tráfico con sus dependencias necesarias.

Para la guía de instalación ampliada, configuración, administración, PostgreSQL, pruebas y solución de problemas, consulta [docs/operations/LOCAL_DEVELOPMENT.md](docs/operations/LOCAL_DEVELOPMENT.md).

## Pruebas y validación

El repositorio incluye pruebas unitarias, validaciones de dominio, laboratorios con PostgreSQL, pruebas de integración, recorridos de navegador y comprobaciones del sistema visual.

Comandos principales:

| Comando | Propósito |
|---|---|
| <code>npm run build</code> | Compilar los paquetes y aplicaciones. |
| <code>npm run typecheck</code> | Verificar los tipos de TypeScript. |
| <code>npm run lint</code> | Ejecutar ESLint. |
| <code>npm run design:check</code> | Validar las reglas del sistema de diseño. |
| <code>npm test</code> | Ejecutar las pruebas de los workspaces. |
| <code>npm run test:e2e</code> | Ejecutar recorridos E2E en navegador. |
| <code>npm run test:all</code> | Ejecutar la suite integral definida por el repositorio. |
| <code>npm run demo</code> | Ejecutar el flujo demostrativo reproducible. |

La suite completa puede necesitar Docker/PostgreSQL, dependencias de navegador y más recursos que una prueba unitaria. Ejecuta los requisitos de cada laboratorio antes de interpretar un fallo como un defecto del juego.

## Estructura del repositorio

~~~text
NEMESIS_Cuba/
├── apps/
│   └── web/                 # Portal, cliente web y experiencia del jugador
├── services/
│   ├── api/                 # API HTTP y WebSocket
│   └── worker/              # Procesos y tareas durables
├── packages/                # Dominios, contratos y módulos reutilizables
├── db/
│   └── migrations/          # Esquema y evolución de PostgreSQL
├── tools/                   # Laboratorios, validadores y herramientas de QA
├── infrastructure/          # Configuración de infraestructura
├── brand/                   # Identidad visual y recursos de marca
├── docs/                    # Diseño, arquitectura, operación y auditorías
├── AGENT_GUIDE.md           # Guía de trabajo para agentes
├── CONTRIBUTING.md          # Flujo de contribución
├── SECURITY.md              # Política de reporte de vulnerabilidades
└── README.md
~~~

## Documentación

El repositorio contiene documentación extensa por dominios. Estos son los mejores puntos de entrada:

| Documento | Contenido |
|---|---|
| [Índice documental](docs/README.md) | Organización, fuentes canónicas y rutas de lectura. |
| [Visión y diseño del juego](docs/01_GAME_VISION_AND_GDD.md) | Fantasía central, experiencia y pilares del producto. |
| [Arquitectura técnica](docs/03_TECHNICAL_ARCHITECTURE.md) | Componentes, autoridad del servidor y decisiones de stack. |
| [Mundo y geografía](docs/05_WORLD_MAP_AND_PROVINCES.md) | Territorio, ciudades, regiones y expansión del mundo. |
| [Movimiento, cámara y tiempo continuo](docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md) | Contratos y decisiones del movimiento y el reloj del mundo. |
| [Dirección de arte isométrica (VIS-002)](docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md) | Proyección 2.5D, rombos 2:1, pixel art y pipeline de producción. |
| [Sistema visual del mundo (VIS-001)](docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md) | Reutilización de assets, fachadas y perfiles ambientales. |
| [Interfaz del juego](docs/ux/47_GAME_INTERFACE_AND_VISUAL_SPECIFICATION.md) | Portal, HUD, teléfono, responsive y accesibilidad. |
| [Desarrollo local](docs/operations/LOCAL_DEVELOPMENT.md) | Instalación, servicios, laboratorios y pruebas. |
| [Identidad visual](brand/BRAND.md) | Logotipo, paleta, tipografía y reglas de marca. |
| [Guía de agentes](AGENT_GUIDE.md) | Reglas y contexto para agentes de desarrollo. |

Para consultar el estado de una función concreta, utiliza el catálogo de capacidades del portal y confirma su integración en <code>main</code>. Los snapshots de auditoría y las pull requests describen cortes específicos; no sustituyen la comprobación del código actual.

## Próximos hitos

El desarrollo se organiza por entregas verificables, no por fechas prometidas:

1. **Ampliar el mundo jugable:** pasar de la zona de prueba a barrios y ciudades modulares, con sectores cargados bajo demanda.
2. **Completar la geografía:** conectar asentamientos, calles, rutas y niveles territoriales sin confundir datos ficticios del juego con cartografía oficial.
3. **Profundizar la simulación:** dotar a los NPC de rutinas, necesidades, relaciones, trabajos e interacciones coherentes.
4. **Completar la vida del jugador:** vivienda, transporte, servicios, teléfono, aplicaciones y actividades sociales.
5. **Validar rendimiento y estabilidad:** concurrencia, persistencia, seguridad, accesibilidad y funcionamiento en dispositivos modestos.
6. **Preparar una alpha pública:** solo cuando los criterios de aceptación, las pruebas y la operación estén demostrados.

## Contribuir

Las contribuciones deben seguir el proceso documentado:

1. Lee [CONTRIBUTING.md](CONTRIBUTING.md), [AGENT_GUIDE.md](AGENT_GUIDE.md) y la documentación del área que vas a modificar.
2. Crea una rama de trabajo basada en <code>main</code>; no desarrolles directamente sobre la rama principal.
3. Mantén los cambios acotados y añade pruebas para el comportamiento nuevo o modificado.
4. En la pull request explica el alcance, las decisiones, los comandos ejecutados, los resultados y cualquier limitación.
5. No declares una tarea verificada si las pruebas no se ejecutaron realmente.
6. No fusiones ni despliegues cambios sin la revisión y autorización correspondiente.

Las propuestas y los problemas pueden registrarse en [Issues](https://github.com/Lean031110/NEMESIS_Cuba/issues). Las pull requests se revisan según los criterios del proyecto.

## Seguridad

No publiques vulnerabilidades explotables, credenciales, tokens, datos personales ni cadenas de conexión en Issues.

Consulta [SECURITY.md](SECURITY.md) para utilizar los canales privados de reporte y conocer el alcance de la política de seguridad.

## Economía ficticia y transparencia

Las monedas y los saldos de NÉMESIS CUBA pertenecen exclusivamente al universo del juego. **No son dinero real, no tienen valor externo y no se pueden retirar ni canjear.** El proyecto no debe interpretarse como un banco, un servicio financiero ni una oferta de inversión.

Las funciones de compra real, apuestas o premios con valor monetario no forman parte de la experiencia jugable habilitada.

## Licencia y derechos

El repositorio es visible públicamente en GitHub, pero eso **no significa que sea software open source ni que su contenido pueda reutilizarse libremente**. El archivo [LICENSE](LICENSE) reserva los derechos sobre el código, la documentación, la marca y los activos del proyecto. No copies, modifiques, redistribuyas ni incorpores estos materiales en otro producto sin autorización expresa del titular.

Las dependencias de terceros mantienen sus propias licencias; consulta sus avisos antes de distribuir cualquier compilación.

---

<p align="center">
  <strong>NÉMESIS CUBA</strong><br>
  El mundo que recuerda.
</p>

<p align="center">
  <a href="https://github.com/Lean031110/NEMESIS_Cuba">Repositorio</a> ·
  <a href="https://github.com/Lean031110/NEMESIS_Cuba/issues">Reportar un problema</a> ·
  <a href="https://github.com/Lean031110/NEMESIS_Cuba/pulls">Ver contribuciones</a>
</p>

# 53A — Instalación y entorno local

**Nota de numeración:** este archivo es anexo operativo de `docs/implementation/53` y usa la ruta `docs/operations/` para agrupar manuales de operación (el índice lo registra como INSTALL).

## Requisitos previos

- Node.js LTS 22 (`.nvmrc` lo fija; `nvm use` si usas nvm). La CI usa Node 22.24.0 con npm 10.9.9; también se verificó Node 24.22.1.
- npm 10 o npm 11. `package-lock.json` incluye los binarios opcionales de esbuild, rollup y lightningcss para Linux x64, Windows x64 y macOS ARM64, de modo que `npm ci` funciona con ambas versiones y desde una copia limpia. No uses `--omit=optional` en instalaciones de desarrollo.
- Docker y Docker Compose (solo para el stack local con PostgreSQL; opcional mientras no haya DB conectada).
- Git con acceso al repositorio privado `Lean031110/NEMESIS_Cuba`.

## Puesta en marcha

```bash
git clone https://github.com/Lean031110/NEMESIS_Cuba.git
cd NEMESIS_Cuba
npm install        # instala todos los workspaces
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
```

## Stack local con Docker Compose (PostgreSQL + API)

```bash
cp .env.example .env        # datos sintéticos; nunca secretos reales
docker compose up -d postgres
docker compose up --build api
curl http://localhost:3000/health
```

**Reset completo del entorno local (borra datos):**

```bash
docker compose down -v
```

## Desarrollo por workspace

- `apps/web` y `apps/admin`: `npm run dev -w @nemesis/web` (Vite).
- `services/api`: construir con `npm run build -w @nemesis/api` y arrancar con `npm run start -w @nemesis/api`.
- Pruebas de un workspace: `npm run test -w @nemesis/domain` (o el que toque).

## Reglas del entorno

1. Secretos reales prohibidos en código, tests, logs y contenedores; `.env` está ignorado por git.
2. Los datos de staging/local son sintéticos.
3. Producción y staging no comparten cuentas, datos ni claves (doc 48 §2.5).
4. Falta una variable obligatoria → el servicio falla en el arranque con mensaje exacto (REQ-A-004).

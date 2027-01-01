# Revisión de la integración de assets de la PR #64

**Fecha:** 2026-12-22
**Revisión:** Agente B (geografía, auditoría de assets e interfaz aislada)
**Referencias:** PR #59 (`4593b73`), PR #64 (`37552b4`); base `main`
`30b873128409d2e06f09e01f82d00d047e46337d`.

## Resultado

**No se integró ningún binario ni cambio de runtime de #64.** La rama solo
rescata y endurece la auditoría de #59 y documenta la revisión de #64.

#64 declara 313 recursos visuales + 8 metadatos y mantiene
`distributionReady: false` con el flag `VITE_ASSET_PACK` en `off`. Esa postura es
correcta, pero no basta para integrar la PR:

1. **Propiedad de archivos.** #64 modifica archivos fuera de esta rama
   (`apps/web/src/game/**`, `apps/web/src/phone/HomeApp.tsx`,
   `apps/web/src/phone/PhoneShell.tsx`, `packages/domain/src/scene.ts`,
   `apps/web/vite.config.ts`, `tools/asset-integration/**`) reservados al
   Agente A o a una fase posterior.
2. **Paquete de binarios no acreditado.** #64 añade 321 archivos de
   `apps/web/asset-pack/` y un lock de 7 110 líneas. La auditoría de #59 solo
   acredita calidad técnica: la procedencia, licencia, permiso de redistribución
   y atribución siguen en revisión (gate F0-003) y sin firma del titular.
3. **Metadatos insuficientes.** El lock y el manifiesto de runtime de #64
   declaran hash y categoría por recurso, pero no el expediente de los seis
   campos exigidos por `docs/art/PROVENANCE_AND_DISTRIBUTION_GATE.md`.
4. **Pruebas no reproducidas en esta rama.** Las pruebas de #64 dependen de la
   instalación del monorepo, del plugin de Vite y de Playwright; no se ejecutan
   aquí y no se declaran como verificadas.

## Qué se admite de #64

Solo la recomendación de mantener el pack desactivado
(`VITE_ASSET_PACK=off`) y `distributionReady: false`. Ningún archivo de #64 se
copia a esta rama.

## Condiciones para una fase posterior

Antes de abrir una PR de integración del pack:

1. Acreditar por recurso: titular, fuente original, licencia, permiso de
   redistribución, atribución y `sha256`; firmar el expediente del titular.
2. Añadir `provenanceEvidence` y `distributionReady: false` por recurso al lock
   y al manifiesto de runtime, con el mismo hash verificado.
3. Demostrar con una prueba que un recurso sin evidencia completa o con hash
   distinto no carga ni se copia al build.
4. Coordinar con el Agente A los archivos de `apps/web/src/game/**`,
   `HomeApp.tsx`, `PhoneShell.tsx` y `packages/domain/src/scene.ts`.
5. Evaluar por separado `package.json`, `package-lock.json` y Dependabot.

## Estado de la auditoría rescatada

- `tools/asset-audit/**` y `docs/art/**` se rescatan de #59 con el manifiesto
  de 844 recursos, el CSV de revisión de procedencia y el stub de registro.
- El stub (`docs/art/asset-registry-stub-2026-12-11.json`) mantiene 372 assets
  y 10 metadatos, todos `review`, con `distributionReady: false` y
  `provenanceEvidence: PENDING_SOURCE_VALIDATION`.
- No se modifica `docs/art/asset-audit-2026-12-11.manifest.json` ni
  `docs/art/provenance-review.csv`: la evidencia histórica se conserva.

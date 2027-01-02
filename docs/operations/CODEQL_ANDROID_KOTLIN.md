# CodeQL: análisis real de Kotlin en `android/`

**Estado:** propuesta en la PR #188 (borrador) sobre `main@48c12738`, ejecutada en GitHub Actions
sobre `d5d8bc3e`. Requiere una acción manual del titular en Settings antes de fusionar. Este
documento es el runbook de esa migración.

**Resumen:** el repositorio usa el *default setup* de CodeQL, que para `java-kotlin` arranca con
`build-mode: none`. Ese modo nunca procesa Kotlin, así que el job `Analyze (java-kotlin)` falla y
el contenedor Android queda sin análisis estático real. La solución es pasar a *advanced setup* con
compilación manual del subproyecto `android/`, sin retirar ningún lenguaje ni excluir rutas.

## 1. Síntoma y causa raíz verificada

Run `53168939177` sobre `main@b2ecbed7` (2027-01-01T16:52Z):

| Job                        | Resultado   |
| -------------------------- | ----------- |
| `Analyze (actions)`        | success     |
| `Analyze (javascript-typescript)` | success |
| `Analyze (java-kotlin)`    | **failure** |

El job `java-kotlin` no falla por un alert, sino al cerrar la base. Líneas textuales del log:

```text
codeql database init ... --language=java --build-mode=none
WARNING: Detected 6 Kotlin files in your project that could not be processed without a build.
Using build mode "none", nothing to autobuild.
##[error]... database finalize ... Exit code was 32 and last log line was:
ERROR: CodeQL detected code written in Java/Kotlin but could not process any of it using the
'none' build mode.
```

**Causa.** El repositorio tiene el *default setup* activo (el run se identifica como
`path: dynamic/github-code-scanning/codeql`, no como un workflow del repositorio) y su `build-mode`
para Java/Kotlin es `none`. Ese modo lo fija GitHub cuando el escaneo se habilitó con solo Java; el
Kotlin llegó después, en la PR #118 (`b2ecbed7`). La documentación oficial lo describe así: si el
modo es `none` y aparece Kotlin, el Kotlin no se analiza y solo se emite un aviso.

Kotlin **no admite** `none` en ningún escenario: solo `autobuild` o `manual`. Por eso no existe
forma de arreglarlo manteniendo el modo actual.

Los «6 archivos Kotlin» son los 4 `.kt` versionados más los 2 `.kts` del propio build de Gradle
(`android/build.gradle.kts`, `android/settings.gradle.kts`).

**Lo que no es.** El workflow `Android APK` en verde sobre el mismo SHA no demuestra cobertura de
CodeQL: compila en un job distinto y no alimenta la base de CodeQL.

## 2. Dos caminos válidos (elegir uno)

### Opción A (recomendada): advanced setup con build manual

Workflow versionado en `.github/workflows/codeql.yml`:

- `java-kotlin` con `build-mode: manual` y compilación real del subproyecto `android/`.
- `actions` y `javascript-typescript` con `build-mode: none`, como hasta ahora.
- JDK Temurin 17, Android SDK 35 y caché de Gradle fijados en el workflow.
- Los nombres de check siguen siendo `Analyze (actions)`, `Analyze (javascript-typescript)` y
  `Analyze (java-kotlin)`.

Ventaja: la configuración se revisa en PR, el build es explícito y verificable, y hay una aserción
que impide el análisis vacío. Coste: exige desactivar el default setup (paso manual del titular).

### Opción B: seguir en default setup, desactivarlo y reactivarlo

La documentación oficial indica que, al desactivar y volver a activar el default setup, GitHub
recalcula el modo de build y pasa a `autobuild` en cuanto detecta Kotlin. No requiere ningún
fichero en el repositorio.

Coste: la configuración no es visible ni revisable en PR y el conjunto de tareas Gradle lo elige
`autobuild`, sin `clean` ni aserción de extracción. Si se elige esta opción, **el workflow de este
PR no debe fusionarse**: default setup y advanced setup no pueden coexistir.

## 3. Secuencia exacta para la Opción A

Los pasos 1 y 2 solo puede hacerlos el titular: exigen administración del repositorio. No se
ejecutan desde una PR ni con un token de escritura de código.

1. **Desactivar el default setup.** Settings → *Advanced Security* → fila «CodeQL analysis» → menú `⋯` →
   *Switch to advanced* → en el diálogo, *Disable CodeQL*. La ruta alternativa documentada es
   Settings → Code security → *Code scanning* → menú junto a «CodeQL analysis» → *Disable CodeQL*.
   Si se usa *Switch to advanced*, descartar el `codeql.yml` que genere: el workflow correcto ya
   está en esta PR.
2. **Confirmar el estado por API** (requiere permisos de administración):

   ```bash
   gh api repos/Lean031110/NEMESIS_Cuba/code-scanning/default-setup --jq '{state,languages,updated_at}'
   ```

   Debe responder `state: not-configured`. Con un token sin administración el endpoint responde
   `403 Resource not accessible by integration`, como se observó al preparar este cambio.

3. **Fusionar la PR.**
4. **Verificar el primer run** en el push a `main`: `Analyze (java-kotlin)` en verde y, en
   Security → Code scanning, resultados con rutas `android/src/main/java/cu/nemesis/cuba/*.kt`.

Si se fusiona antes del paso 1, el paso *Analizar y subir resultados* falla: GitHub bloquea las
cargas SARIF de CodeQL mientras el default setup esté activo, con el mensaje
`CodeQL analyses from advanced configurations cannot be processed when the default setup is
enabled`. `main` queda entonces con dos configuraciones en conflicto.

## 4. Qué está verificado en este cambio

Validación local con el mismo toolchain del runner: CodeQL CLI **2.27.7** (la versión del run
fallido), Temurin **17.0.21.1+2** y Android SDK 35 / build-tools 35.0.0.

| Comprobación | Resultado |
| --- | --- |
| `tools/ci/codeql-android-build.sh` | exit 0; las tres tareas Kotlin se ejecutan |
| `codeql database create --language=java-kotlin --build-mode=manual --command=tools/ci/codeql-android-build.sh` | base creada; `src.zip` contiene los 4 `.kt` |
| `actionlint 1.7.12` sobre `.github/workflows/codeql.yml` y el resto de workflows | sin avisos |
| `node --test tools/ci/workflow-consistency.test.mjs` | 11/11 |
| `prettier --check .github/workflows/codeql.yml` | formateado |

Archivos Kotlin efectivamente extraídos en la base local:

```text
android/src/androidTest/java/cu/nemesis/cuba/MainActivityTest.kt
android/src/main/java/cu/nemesis/cuba/AppConfig.kt
android/src/main/java/cu/nemesis/cuba/MainActivity.kt
android/src/test/java/cu/nemesis/cuba/AppConfigTest.kt
```

### Por qué el script hace `clean`

CodeQL extrae Kotlin observando la ejecución real del compilador. Con el árbol de build caliente,
`compileDebugKotlin` queda `UP-TO-DATE` y esos `.kt` **no llegan a la base**, aunque el comando
termine con éxito. Se comprobó en la misma máquina:

| Build | Estado de la tarea | `.kt` en la base |
| --- | --- | --- |
| Incremental | `> Task :compileDebugKotlin UP-TO-DATE` | 2 de 4 |
| Con `clean` | `> Task :compileDebugKotlin` | 4 de 4 |

Ese es exactamente el «éxito falso» que hay que evitar, así que el script fuerza `clean` y además
falla si alguna de las tres tareas de compilación Kotlin no se ejecuta de verdad.

### Ejecución real en GitHub Actions

Run [`53178474409`](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/53178474409) de la PR
#188 sobre `d5d8bc3e`, job `Analyze (java-kotlin)`:

| Paso | Resultado |
| --- | --- |
| JDK 17 (Temurin) | success |
| Android SDK 35 / build-tools 35.0.0 | success |
| Caché de Gradle | success |
| Inicializar CodeQL (`build-mode: manual`) | success |
| Compilar `android/` para extraer Kotlin | **success** — `BUILD SUCCESSFUL in 1m 56s` |
| Analizar y subir resultados | failure: conflicto de default setup, detallado abajo |

En ese run se ejecutaron las tres tareas (`:compileDebugKotlin`, `:compileDebugUnitTestKotlin`,
`:compileDebugAndroidTestKotlin`) y **desaparece** el aviso
`Detected 6 Kotlin files in your project that could not be processed without a build` que sí emitía
el run `53168939177` con `build-mode: none`.

El único fallo restante es el bloqueo de carga mientras el default setup siga activo:

```text
##[error]Code Scanning could not process the submitted SARIF file:
CodeQL analyses from advanced configurations cannot be processed when the default setup is enabled
```

## 5. Qué no está verificado (limitación honesta)

- **La publicación de resultados no se ha podido verificar.** Mientras el default setup siga activo,
  GitHub rechaza el SARIF del advanced setup con el mensaje de arriba. Confirmar que las alertas
  aparecen en Security → Code scanning exige el paso 1 del titular; no se puede demostrar desde una
  PR.
- La Opción B (`autobuild` tras reactivar el default setup) no se ha probado: implica cambiar la
  configuración del repositorio.
- Los PRs desde forks no suben resultados: reciben un `GITHUB_TOKEN` de solo lectura y el SARIF se
  rechazaría con 403. El job se omite en ese caso para no publicar un check rojo que no refleja
  ningún problema del código; esos cambios se analizan al fusionarse en `main`. El workflow no usa
  secretos y no emplea `pull_request_target`.

## 6. Mantenimiento

Versiones fijadas por SHA de commit, con el mismo criterio que el resto de workflows:

| Acción | SHA | Etiqueta |
| --- | --- | --- |
| `github/codeql-action/init` y `/analyze` | `536ab0cf61cdc964bbc218ac93b5274e7c297b2c` | v4.39.7 |
| `actions/checkout` | `11d5960a326750d5838078e36cf38b85af677262` | v4.4.0 |
| `actions/setup-java` | `c5195efecf7bdfc987ee8bae7a71cb8b11521c00` | v4.7.1 |
| `gradle/actions/setup-gradle` | `748248ddd2a24f49513d8f472f81c3a07d4d50e1` | v4.4.4 |

Al actualizar `android/build.gradle.kts` (AGP o Kotlin) hay que revisar que
`tools/ci/codeql-android-build.sh` siga compilando: es la única definición de las tareas Gradle que
usa el análisis.

Endurecimiento pendiente, no incluido aquí para no mezclar alcances: añadir
`distributionSha256Sum` a `android/gradle/wrapper/gradle-wrapper.properties` permitiría activar
`validate-wrappers: true` en `setup-gradle`.

## 7. Reproducción local

Requiere JDK 17, Android SDK 35 y el bundle de CodeQL 2.27.7.

```bash
export JAVA_HOME=/ruta/al/jdk-17
export ANDROID_HOME=/ruta/al/android-sdk

# 1. Solo el build, con la misma aserción que usa la CI.
./tools/ci/codeql-android-build.sh

# 2. Base CodeQL y comprobación de la extracción.
codeql database create /tmp/codeql-android \
  --language=java-kotlin \
  --build-mode=manual \
  --source-root="$PWD" \
  --command=tools/ci/codeql-android-build.sh
python3 -c "
import zipfile
kt = [n for n in zipfile.ZipFile('/tmp/codeql-android/src.zip').namelist() if n.endswith('.kt')]
print(len(kt), 'archivos .kt extraídos')
"
```

## 8. Lo que este cambio no hace

- No añade `paths-ignore` ni excluye `android/**`.
- No retira `java-kotlin`, `javascript-typescript` ni `actions`.
- No suprime consultas, findings ni reglas del query suite.
- No toca Settings, secretos, Render, Neon ni Cloudflare.

## 9. Referencias oficiales

- Modos de build y requisito de compilar Kotlin:
  <https://docs.github.com/en/code-security/reference/code-scanning/codeql/build-options-for-compiled-languages>
- Advertencia «Detected X Kotlin files … could not be processed without a build» y cómo salir del
  `none`:
  <https://docs.github.com/en/code-security/code-scanning/troubleshooting-code-scanning/kotlin-detected-in-no-build>
- Build modes y pasos manuales para lenguajes compilados:
  <https://docs.github.com/en/code-security/how-tos/find-and-fix-code-vulnerabilities/manage-your-configuration/codeql-for-compiled-languages>
- Configuración del advanced setup (incluye *Switch to advanced* → *Disable CodeQL*):
  <https://docs.github.com/en/code-security/code-scanning/creating-an-advanced-setup-for-code-scanning/configuring-advanced-setup-for-code-scanning>
- Motivo oficial del rechazo del SARIF mientras el default setup está activo:
  <https://docs.github.com/en/code-security/reference/code-scanning/sarif-files/troubleshoot-sarif-uploads/default-setup-enabled>
- Configuración del default setup (para la Opción B):
  <https://docs.github.com/en/code-security/code-scanning/enabling-code-scanning/configuring-default-setup-for-code-scanning>

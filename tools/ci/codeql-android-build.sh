#!/usr/bin/env bash
# Compila el contenedor Android para que CodeQL extraiga el Kotlin de android/.
#
# Lo usan .github/workflows/codeql.yml y la validación local descrita en
# docs/operations/CODEQL_ANDROID_KOTLIN.md, de modo que el conjunto de tareas
# Gradle tenga una sola definición.
#
# assembleDebug            -> src/main/java/cu/nemesis/cuba/*.kt
# compileDebugUnitTestKotlin    -> src/test/java/cu/nemesis/cuba/*.kt
# compileDebugAndroidTestKotlin -> src/androidTest/java/cu/nemesis/cuba/*.kt
#
# `clean` no es opcional: CodeQL extrae Kotlin observando la ejecución real del
# compilador. Si una tarea queda UP-TO-DATE (build previo o caché reutilizada),
# esos .kt no llegan a la base y el análisis sale vacío sin fallar.
set -euo pipefail
cd "$(dirname "$0")/../../android"

LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT

./gradlew --no-daemon --console=plain --stacktrace \
  clean \
  assembleDebug \
  compileDebugUnitTestKotlin \
  compileDebugAndroidTestKotlin | tee "$LOG"

for task in compileDebugKotlin compileDebugUnitTestKotlin compileDebugAndroidTestKotlin; do
  if ! grep -qxF "> Task :$task" "$LOG"; then
    echo "ERROR: :$task no se ejecutó (UP-TO-DATE/FROM-CACHE); CodeQL no extraería sus .kt." >&2
    exit 1
  fi
done

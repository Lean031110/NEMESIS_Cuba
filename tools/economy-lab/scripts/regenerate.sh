#!/usr/bin/env bash
# Regenera toda la campaña de evidencia con el motor corregido.
set -u
cd "$(dirname "$0")/.."
OUT="${1:-reports/examples}"
mkdir -p "$OUT"
log() { printf '\n=== %s ===\n' "$1"; }

log "escenarios de ejemplo"
for s in baseline blackouts combined-crisis credit-default cupr-leak fiscal-balanced multi-account treasury-liquidity; do
  node src/cli/main.ts run --scenario "$s" --seed 20261203 --out "$OUT" || echo "FALLO run $s"
done

log "horizontes"
node src/cli/main.ts run --scenario long-1y --seed 20261203 --out "$OUT" || echo "FALLO long-1y"
node src/cli/main.ts run --scenario long-3y --seed 7 --out "$OUT" || echo "FALLO long-3y"
node src/cli/main.ts run --scenario long-5y --seed 99 --out "$OUT" || echo "FALLO long-5y"

log "sensibilidad"
node src/cli/main.ts sensitivity --param market.salesTaxBp --values 0,500,1000,1600 --scenario fiscal-balanced --days 180 --out "$OUT" || echo "FALLO sensitivity"

log "método"
node src/cli/main.ts method --out "$OUT" || echo "FALLO method"

log "benchmark"
node src/cli/main.ts benchmark --agents 1000,10000,100000 --days 5 --out "$OUT" || echo "FALLO benchmark"

log "suite"
node src/cli/main.ts suite --scenarios all --seeds 20261203 --days 90 --out "$OUT" || echo "FALLO suite"

log "fin"

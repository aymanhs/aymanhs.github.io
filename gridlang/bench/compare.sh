#!/usr/bin/env bash
# Side-by-side JS VM vs Go timings for bench/*.grid.  Usage: bench/compare.sh [runs]
set -euo pipefail
cd "$(dirname "$0")/.."
n=${1:-3}
js=$(node js/bench.js -n "$n" | awk 'NR>1 {print $1, $3}')
go=$(cd go && go test -run xxx -bench Grid -benchtime "${n}x" | awk '/^BenchmarkGrid\//{sub(/^BenchmarkGrid\//,"",$1); sub(/-[0-9]+$/,"",$1); printf "%s %.1f\n", $1, $3/1e6}')
printf '%-16s %10s %10s %8s\n' benchmark 'js vm ms' 'go ms' 'go/js'
join <(echo "$js" | sort) <(echo "$go" | sort) | awk '{printf "%-16s %10.1f %10.1f %7.2fx\n", $1, $2, $3, $3/$2}'

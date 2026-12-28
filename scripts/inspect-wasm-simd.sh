#!/usr/bin/env bash
set -euo pipefail

echo '### Static SIMD inspection'
echo
echo 'Counts are instruction occurrences in SDK `wasm-dis` output. The validator enables all other features and disables SIMD.'
echo
echo '| Variant | SIMD instructions | Validates without SIMD |'
echo '| --- | ---: | --- |'
for directory in "$@"; do
  wasm="$directory/gs.wasm"
  count=$(wasm-dis "$wasm" | awk '/^[[:space:]]*\((v128|i8x16|i16x8|i32x4|i64x2|f16x8|f32x4|f64x2)\./ { count++ } END { print count+0 }')
  # First check the same validator accepts the unmodified input with SIMD enabled.
  wasm-opt "$wasm" --all-features -o /dev/null 2>/tmp/wasm-validation.log || {
    cat /tmp/wasm-validation.log >&2
    exit 1
  }
  validates=yes
  if ! wasm-opt "$wasm" --all-features --disable-simd -o /dev/null 2>/tmp/wasm-validation.log; then
    validates=no
  fi
  printf '| %s | %s | %s |\n' "${directory##*/}" "$count" "$validates"
done

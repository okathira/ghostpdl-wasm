#!/usr/bin/env bash
set -euo pipefail

wasm_opt="$(em-config BINARYEN_ROOT)/bin/wasm-opt"
echo '### Static SIMD inspection'
echo
echo 'Counts are instruction occurrences in SDK `wasm-opt --print` output. The validator enables all other features and disables SIMD.'
echo
echo '| Variant | SIMD instructions | Validates without SIMD |'
echo '| --- | ---: | --- |'
for directory in "$@"; do
  wasm="$directory/gs.wasm"
  # Printing first validates the unmodified input with SIMD enabled.
  count=$("$wasm_opt" "$wasm" --all-features --print -o /dev/null |
    awk '/^[[:space:]]*\((v128|i8x16|i16x8|i32x4|i64x2|f16x8|f32x4|f64x2)\./ { count++ } END { print count+0 }')
  validates=yes
  if ! "$wasm_opt" "$wasm" --all-features --disable-simd -o /dev/null 2>/dev/null; then
    validates=no
  fi
  printf '| %s | %s | %s |\n' "${directory##*/}" "$count" "$validates"
done

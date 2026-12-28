#!/usr/bin/env bash
# Build minigit.wasm for the browser demo from the unmodified C sources in src/.
#
#   pip install ziglang==0.17.1      # zig ships a C compiler and the WASI C library; no other toolchain is needed
#   bash web/wasm/build.sh [output]  # default output: web/public/minigit.wasm
#
# compat.h / compat.c supply the three calls WebAssembly's libc lacks (mkstemp, fchmod, fsync). They are only compiled
# into this target; the native Makefile build does not use them.
set -euo pipefail
cd "$(dirname "$0")/../.."
out="${1:-web/public/minigit.wasm}"
"${PYTHON:-python3}" -m ziglang cc -target wasm32-wasi -O2 -std=c11 -Isrc \
  -include web/wasm/compat.h src/*.c web/wasm/compat.c -o "$out"
echo "built $out ($(wc -c < "$out") bytes)"

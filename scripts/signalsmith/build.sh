#!/usr/bin/env bash
# Run with WASI SDK 25.0 on PATH, or set WASI_SDK_PATH.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fetch_headers() {
  local url="https://codeload.github.com/Signalsmith-Audio/$1/tar.gz/$2"
  curl -fsSL "$url" -o "$work/$1.tar.gz"
  echo "$3  $work/$1.tar.gz" | shasum -a 256 -c -
  tar xzf "$work/$1.tar.gz" -C "$work"
}
fetch_headers pitchtrack b7ae42970d32f94097aa9493ae5eb9fa359deed5 ea1c739da0a5af3374c81fc9c9c084619f28153bbf4a164f44fc7ec4fc4842e8
fetch_headers linear 7bb1c8f36794d6980080ce817c91f8da8fe56a66 07dfbe843844f6f15b732e6f7e53c9fcfc9f224b2581e4fc572b7ef922037034
"${WASI_SDK_PATH:+$WASI_SDK_PATH/bin/}clang++" --target=wasm32-wasi -std=c++17 -O3 -fno-exceptions -fno-rtti -mexec-model=reactor \
  -I"$work"/pitchtrack-*/include -I"$work"/linear-*/include \
  -Wl,--strip-all,--export=prepare,--export=reset,--export=tonality,--export=estimate \
  -o public/js/audio/pitchtrack-b7ae4297.wasm scripts/signalsmith/pitchtrack.cpp
(cat "$work"/pitchtrack-*/LICENSE.txt; echo; cat "$work"/linear-*/LICENSE.txt) >public/js/audio/pitchtrack-LICENSE.txt

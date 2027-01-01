#!/bin/bash
set -eu
out="$1"
mkdir -p "$out/assets"
builder=(node node_modules/esbuild-wasm/bin/esbuild)
"${builder[@]}" src/main.jsx --bundle --minify --format=esm --splitting --outdir="$out/assets" --jsx=automatic --define:import.meta.env.MODE='"production"' --loader:.svg=file --loader:.woff=file --loader:.woff2=file --loader:.ttf=file --log-level=warning
cp "$out"/assets/*.svg "$out/"
cp desktop/io.moyu.Canvas.svg "$out/favicon.svg"
cat > "$out/index.html" <<'HTML'
<!doctype html><html lang="zh-CN"><head>
<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'">
<title>frock</title><link rel="stylesheet" href="./assets/main.css">
<script type="module" src="./assets/main.js"></script></head><body><div id="root"></div></body></html>
HTML

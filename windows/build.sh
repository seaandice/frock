#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 3 ]]; then
  echo "用法: bash windows/build.sh  Electron-Windows-x64.zip  Python-embed-amd64.zip  输出目录" >&2
  exit 2
fi

electron_archive=$(realpath "$1")
python_archive=$(realpath "$2")
mkdir -p "$3"
output=$(realpath "$3")/frock-Setup-Windows-x64.exe
cd "$(dirname "${BASH_SOURCE[0]}")/.."
node node_modules/vite/bin/vite.js build

stage=$(mktemp -d)
package=$(mktemp -d "$(dirname "$output")/.frock-package.XXXXXX")
trap 'rm -rf "$stage" "$package"' EXIT
unzip -q "$electron_archive" -d "$stage"
mv "$stage/electron.exe" "$stage/frock.exe"
rm -f "$stage/resources/default_app.asar"
app="$stage/resources/app"
python="$stage/resources/python"
mkdir -p "$app" "$python"
unzip -q "$python_archive" -d "$python"

# The embedded interpreter only imports from directories listed in its ._pth file.
printf '\n../app\n' >> "$python"/python*._pth
cp windows/{package.json,main.cjs,preload.cjs,project-name.html,backend.py} "$app/"
cp desktop/{operations,workspace,web_preview,ai_service,versions}.py "$app/"
cp -R dist "$app/"
convert -density 192 -background none -depth 8 desktop/io.moyu.Canvas.svg \
  -define icon:auto-resize=256,128,64,48,32,16 "$app/frock.ico"

if [[ -n "${FROCK_RCEDIT:-}" ]]; then
  wine "$FROCK_RCEDIT" "$(winepath -w "$stage/frock.exe")" --set-icon "$(winepath -w "$app/frock.ico")" \
    --set-version-string ProductName frock --set-version-string FileDescription frock \
    --set-product-version 1.0.0 --set-file-version 1.0.0
fi

"${FROCK_MAKENSIS:-makensis}" -V3 -DSTAGE="$stage" -DOUTPUT="$package/$(basename "$output")" windows/installer.nsi
mv -f "$package/$(basename "$output")" "$output"

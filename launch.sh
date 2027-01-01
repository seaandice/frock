#!/usr/bin/env bash
set -euo pipefail
if [[ ${0##*/} == clock. && $# == 0 ]]; then
  set -- "$PWD"
fi
folders=()
for folder in "$@"; do
  [[ $folder == /* ]] || folder="$PWD/$folder"
  folders+=("$folder")
done
set -- "${folders[@]}"
cd -- "$(dirname -- "$(readlink -f -- "${BASH_SOURCE[0]}")")"

if ! /usr/bin/python3 -c 'import gi; gi.require_version("Gtk", "3.0"); gi.require_version("WebKit2", "4.1"); from gi.repository import Gtk, WebKit2' 2>/dev/null; then
  echo "缺少 GTK 或 WebKitGTK。Debian / Ubuntu 可安装 python3-gi gir1.2-gtk-3.0 gir1.2-webkit2-4.1。" >&2
  exit 1
fi

if [[ ! -f dist/index.html ]]; then
  if [[ ! -f node_modules/vite/bin/vite.js ]]; then
    if ! command -v npm >/dev/null; then
      echo "首次构建需要 Node.js 22.12+ 或 24 和 npm。" >&2
      exit 1
    fi
    npm ci
  fi
  node node_modules/vite/bin/vite.js build
fi

exec /usr/bin/python3 desktop/main.py "$@"

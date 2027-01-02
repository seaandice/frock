#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
app=${1:-../release/frock.app}
c="$app/Contents"
r=$c/Resources
mkdir -p "$c/MacOS" "$r"
cp desktop/{operations,versions,ai_service,web_preview,workspace}.py mac/host.py mac/photo_tools.py mac/photo_inbox.py mac/mobile_notes.py "$r/"
bash mac/build-ui.sh "$r/dist"
cp mac/mac.css mac/mac.js "$r/dist/"
/usr/bin/python3 - "$r/dist" <<'PYTHON'
from pathlib import Path
import sys
root = Path(sys.argv[1])
page = root/'index.html'
page.write_text(page.read_text().replace('</head>', '<link rel="stylesheet" href="./mac.css"><script defer src="./mac.js"></script></head>'))
for file in (root/'assets').glob('*.js'):
    src = file.read_text()
    if 'Ctrl+' in src:
        file.write_text(src.replace('Ctrl+Shift+', '⇧⌘').replace('Ctrl+', '⌘'))
PYTHON
cat > "$c/Info.plist" <<'EOF'
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>frock</string>
<key>CFBundleName</key><string>frock</string>
<key>CFBundleIdentifier</key><string>io.moyu.frock.mac</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.1</string>
<key>CFBundleVersion</key><string>47</string>
<key>NSMicrophoneUsageDescription</key><string>点击语音输入时使用麦克风采集提问，结束后按所选方式转为文字。</string>
<key>NSSpeechRecognitionUsageDescription</key><string>在你使用语音输入时将语音转成文字，供你编辑并发送。</string>
<key>NSLocalNetworkUsageDescription</key><string>开启手机收件时，在同一局域网接收手机照片。选择项目共享后还可新建笔记或浏览当前项目的 Markdown 与白板。</string>
<key>CFBundleIconFile</key><string>frock.icns</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
EOF
icons=$(mktemp -d)/frock.iconset
mkdir "$icons"
swift -module-cache-path /tmp/frock-swift-cache mac/icon.swift frock "$icons"
/usr/bin/python3 - "$icons" "$r/frock.icns" <<'PYTHON'
import sys,struct,pathlib
def chunk(k,b): return k.encode()+struct.pack(">I",len(b)+8)+b
data=b''
for n,standard,retina in [(16,'icp4','ic11'),(32,'icp5','ic12'),(128,'ic07','ic13'),(256,'ic08','ic14'),(512,'ic09','ic10')]:
    base = pathlib.Path(sys.argv[1])/f"icon_{n}x{n}"
    data+=chunk(standard,pathlib.Path(f"{base}.png").read_bytes())
    data+=chunk(retina,pathlib.Path(f"{base}@2x.png").read_bytes())
pathlib.Path(sys.argv[2]).write_bytes(chunk('icns',data))
PYTHON
swiftc -module-cache-path /tmp/frock-swift-cache mac/main.swift mac/SettingsChord.swift mac/PasteImages.swift mac/NotePaste.swift mac/AndroidLink.swift mac/ModelHub.swift -o "$c/MacOS/frock"
swiftc -module-cache-path /tmp/frock-swift-cache mac/pdf.swift -o "$c/MacOS/PDFRender"
codesign --force --sign - "$c/MacOS/PDFRender"
swiftc -module-cache-path /tmp/frock-swift-cache mac/PhotoTool.swift -o "$c/MacOS/PhotoTool"
codesign --force --sign - "$c/MacOS/PhotoTool"
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"

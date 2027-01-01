#!/bin/bash
# Java 21, Android SDK 34 and ZXing core 3.5.3.
set -euo pipefail
cd "$(dirname "$0")"
BT="${ANDROID_BT:-${ANDROID_HOME:-$HOME/Library/Android/sdk}/build-tools/34.0.0}"
AJ="${ANDROID_JAR:-${ANDROID_HOME:-$HOME/Library/Android/sdk}/platforms/android-34/android.jar}"
ZX="${ZXING_JAR:-$PWD/tools/core-3.5.3.jar}"
if [ ! -f "$ZX" ]; then
  mkdir -p "$(dirname "$ZX")"
  curl -fLSs https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar -o "$ZX"
fi
echo "8d8064c1636fdaef7189dd9055c7d59950a8940a12f2293956446ec3c109fd82  $ZX" | shasum -a 256 -c -
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work"/{classes,dex,assets}
cp ZXING-LICENSE.txt "$work/assets/"
cp -R assets/. "$work/assets/"
javac -parameters -encoding UTF-8 -source 8 -target 8 -Xlint:-options -cp "$AJ:$ZX" -d "$work/classes" src/io/moyu/frock/capture/*.java
java -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --release --lib "$AJ" --output "$work/dex" "$work"/classes/io/moyu/frock/capture/*.class "$ZX"
"$BT/aapt2" compile --dir src/res -o "$work/res.zip"
"$BT/aapt2" link -o "$work/base.apk" -I "$AJ" --manifest src/AndroidManifest.xml -A "$work/assets" "$work/res.zip"
zip -q -j "$work/base.apk" "$work/dex/classes.dex"
"$BT/zipalign" -f 4 "$work/base.apk" "$work/aligned.apk"
umask 077
sign="${FROCK_SIGN_DIR:-$HOME/Library/Application Support/frock/AndroidSigning}"
if [[ ! -e "$sign" && "${1:-}" = --init-signing ]]; then
  mkdir -p "$sign"
  openssl rand -hex 32 > "$sign/password"
  keytool -genkeypair -keystore "$sign/capture.p12" -storetype PKCS12 -alias frock-capture -keyalg RSA -keysize 3072 -validity 10000 -storepass:file "$sign/password" -dname 'CN=frock Capture'
fi
if [ ! -s "$sign/capture.p12" ]; then echo '找不到本机签名。初次打包可传 --init-signing，升级旧版请先恢复原签名。' >&2; exit 1; fi
java -jar "$BT/lib/apksigner.jar" sign --ks "$sign/capture.p12" --ks-pass "file:$sign/password" --out "$work/frock-capture.apk" "$work/aligned.apk"
java -jar "$BT/lib/apksigner.jar" verify "$work/frock-capture.apk"
cp "$work/frock-capture.apk" frock-capture.apk
chmod 644 frock-capture.apk
echo 'frock-capture.apk OK'

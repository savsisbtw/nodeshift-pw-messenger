#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
tools="$ANDROID_HOME/build-tools/35.0.0"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -p out/{res/drawable-nodpi,assets,classes,dex}
cp ../assets/favicon.png out/res/drawable-nodpi/icon.png
cp ../dist/nodeshift.pw.html out/assets/
"$tools/aapt2" compile --dir out/res -o out/resources.zip
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml -A out/assets -o out/app.apk out/resources.zip
javac -encoding UTF-8 -source 8 -target 8 -classpath "$platform" -d out/classes MainActivity.java Radio.java LocalLink.java
"$tools/d8" --min-api 26 --release --lib "$platform" --output out/dex out/classes/pw/nodeshift/messenger/*.class
(cd out/dex && zip -q ../app.apk classes.dex)
"$tools/zipalign" -f 4 out/app.apk out/aligned.apk
apk=../dist/nodeshift.pw.apk
if [[ -n "${NS_ANDROID_P12:-}" ]]; then
  umask 077
  printf '%s' "$NS_ANDROID_P12" | base64 -d > out/messenger.p12
  "$tools/apksigner" sign --ks out/messenger.p12 --ks-type PKCS12 --ks-pass env:NS_ANDROID_PASS --key-pass env:NS_ANDROID_PASS --out "$apk" out/aligned.apk
elif [[ "${GITHUB_REPOSITORY:-}" == savsisbtw/nodeshift-pw-messenger ]]; then
  echo 'Missing release signing key' >&2
  exit 1
else
  keytool -genkeypair -keystore out/demo.jks -storepass android -keypass android -alias debug \
  -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=Android Debug,O=NodeShift,C=US"
apk=../dist/nodeshift.pw.apk
"$tools/apksigner" sign --ks out/demo.jks --ks-pass pass:android --out "$apk" out/aligned.apk
fi
"$tools/apksigner" verify --verbose --print-certs "$apk"
"$tools/aapt" dump badging "$apk" | head -n 16 || true
unzip -tq "$apk"
unzip -p "$apk" assets/nodeshift.pw.html | cmp - ../dist/nodeshift.pw.html



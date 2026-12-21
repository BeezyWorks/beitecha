#!/bin/sh
# Builds kiosk/build/frame.apk with the Android command line tools alone (no Gradle).
set -e
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
TOOLS="$SDK/build-tools/36.0.0"
JAR="$SDK/platforms/android-36/android.jar"
KEY="$HOME/.android/debug.keystore"
[ -f "$KEY" ] || keytool -genkeypair -keystore "$KEY" -storepass android -keypass android \
  -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug"
rm -rf build && mkdir -p build/classes
"$TOOLS/aapt2" compile --dir res -o build/res.zip
"$TOOLS/aapt2" link -I "$JAR" --manifest AndroidManifest.xml -o build/unaligned.apk build/res.zip
javac -nowarn --release 11 -classpath "$JAR" -d build/classes src/app/baderech/frame/*.java
"$TOOLS/d8" --min-api 26 --lib "$JAR" --output build $(find build/classes -name '*.class')
(cd build && zip -q unaligned.apk classes.dex)
"$TOOLS/zipalign" -f 4 build/unaligned.apk build/frame.apk
"$TOOLS/apksigner" sign --ks "$KEY" --ks-pass pass:android build/frame.apk
echo "built kiosk/build/frame.apk"

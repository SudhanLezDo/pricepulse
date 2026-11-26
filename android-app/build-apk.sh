#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"
SDK_DIR="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
BUILD_TOOLS="$SDK_DIR/build-tools/36.1.0"
PLATFORM_JAR="$SDK_DIR/platforms/android-36/android.jar"

if ! java -version >/dev/null 2>&1; then
  echo "❌ Java (JDK 17+) is not installed."
  echo "Install JDK 17 from https://adoptium.net and re-run this script."
  exit 1
fi

if [ ! -f "$PLATFORM_JAR" ]; then
  echo "❌ Android platform jar not found at $PLATFORM_JAR"
  exit 1
fi

echo "📦 Syncing web assets..."
rm -rf "$SCRIPT_DIR/assets/www" "$SCRIPT_DIR/build"
mkdir -p "$SCRIPT_DIR/assets/www" "$SCRIPT_DIR/build/gen" "$SCRIPT_DIR/build/obj" "$SCRIPT_DIR/build/dex"

cp "$ROOT_DIR/index.html" "$ROOT_DIR/styles.css" "$ROOT_DIR/app.js" "$ROOT_DIR/manifest.json" "$ROOT_DIR/icon.svg" "$SCRIPT_DIR/assets/www/"

echo "🔧 Compiling resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$SCRIPT_DIR/res" -o "$SCRIPT_DIR/build/res.zip"
"$BUILD_TOOLS/aapt2" link \
  -I "$PLATFORM_JAR" \
  --manifest "$SCRIPT_DIR/AndroidManifest.xml" \
  --java "$SCRIPT_DIR/build/gen" \
  -A "$SCRIPT_DIR/assets" \
  -o "$SCRIPT_DIR/build/unaligned.apk" \
  "$SCRIPT_DIR/build/res.zip"

echo "☕ Compiling Java sources..."
javac --release 11 \
  -classpath "$PLATFORM_JAR" \
  -d "$SCRIPT_DIR/build/obj" \
  "$SCRIPT_DIR/build/gen/com/pricepulse/app/R.java" \
  "$SCRIPT_DIR/src/com/pricepulse/app/MainActivity.java" \
  "$SCRIPT_DIR/src/com/pricepulse/app/NotificationActionReceiver.java" \
  "$SCRIPT_DIR/src/com/pricepulse/app/PricePickerActivity.java" \
  "$SCRIPT_DIR/src/com/pricepulse/app/PriceCheckJobService.java"

echo "⚙️ Converting bytecode to DEX with d8..."
find "$SCRIPT_DIR/build/obj" -name "*.class" -print0 | xargs -0 \
  "$BUILD_TOOLS/d8" \
  --min-api 26 \
  --lib "$PLATFORM_JAR" \
  --output "$SCRIPT_DIR/build/dex"

cp "$SCRIPT_DIR/build/dex/classes.dex" "$SCRIPT_DIR/build/classes.dex"
(cd "$SCRIPT_DIR/build" && zip -q unaligned.apk classes.dex)

echo "📐 Aligning APK..."
"$BUILD_TOOLS/zipalign" -f 4 "$SCRIPT_DIR/build/unaligned.apk" "$SCRIPT_DIR/build/aligned.apk"

KEYSTORE="$SCRIPT_DIR/debug.keystore"
if [ ! -f "$KEYSTORE" ]; then
  echo "🔑 Generating debug keystore..."
  keytool -genkeypair -v -keystore "$KEYSTORE" -storepass android \
    -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 \
    -validity 10000 -dname "CN=PricePulse,O=Internal,C=IN" >/dev/null 2>&1
fi

echo "✍️ Signing APK..."
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:android \
  --key-pass pass:android \
  --out "$SCRIPT_DIR/PricePulse.apk" \
  "$SCRIPT_DIR/build/aligned.apk"

echo "✅ Built: $SCRIPT_DIR/PricePulse.apk"

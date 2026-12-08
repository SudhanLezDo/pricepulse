#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
DEPLOY_DIR="$ROOT_DIR/vercel-deploy"
MANIFEST_FILE="$ROOT_DIR/android-app/AndroidManifest.xml"
VERSION_JSON="$ROOT_DIR/version.json"
APP_JS="$ROOT_DIR/app.js"
SW_JS="$ROOT_DIR/sw.js"

NOTES="${1:-Bug fixes and performance improvements.}"

# 1. Read & bump versionCode / versionName using built-in macOS Ruby
NEW_VERSION_INFO=$(ruby -rjson -e '
  data = JSON.parse(File.read(ARGV[0]))
  new_code = data["versionCode"].to_i + 1
  parts = data["versionName"].to_s.split(".").map(&:to_i)
  parts[2] = (parts[2] || 0) + 1
  new_name = parts.join(".")
  data["versionCode"] = new_code
  data["versionName"] = new_name
  data["notes"] = ARGV[1]
  File.write(ARGV[0], JSON.pretty_generate(data) + "\n")
  puts "#{new_code}|#{new_name}"
' "$VERSION_JSON" "$NOTES")

NEW_CODE="${NEW_VERSION_INFO%%|*}"
NEW_NAME="${NEW_VERSION_INFO##*|}"

echo "🚀 Releasing PricePulse v$NEW_NAME (build $NEW_CODE)..."

# 2. Sync version into app.js, AndroidManifest.xml, and bump sw.js cache
ruby -e '
  code, name = ARGV[0], ARGV[1]
  app = File.read(ARGV[2])
  app.sub!(/const APP_VERSION_CODE = \d+;/, "const APP_VERSION_CODE = #{code};")
  app.sub!(/const APP_VERSION_NAME = '\''[^'\'']*'\'';/, "const APP_VERSION_NAME = '\''#{name}'\'';")
  File.write(ARGV[2], app)

  manifest = File.read(ARGV[3])
  manifest.sub!(/android:versionCode="\d+"/, "android:versionCode=\"#{code}\"")
  manifest.sub!(/android:versionName="[^"]*"/, "android:versionName=\"#{name}\"")
  File.write(ARGV[3], manifest)

  sw = File.read(ARGV[4])
  sw.sub!(/pricepulse-v\d+/, "pricepulse-v#{code.to_i + 10}")
  File.write(ARGV[4], sw)
' "$NEW_CODE" "$NEW_NAME" "$APP_JS" "$MANIFEST_FILE" "$SW_JS"

# 3. Build signed Android APK
"$ROOT_DIR/android-app/build-apk.sh"

# 4. Sync vercel-deploy folder (preserving .vercel link)
mkdir -p "$DEPLOY_DIR/api"
cp "$ROOT_DIR/index.html" "$ROOT_DIR/styles.css" "$ROOT_DIR/app.js" \
   "$ROOT_DIR/manifest.json" "$ROOT_DIR/sw.js" "$ROOT_DIR/icon.svg" \
   "$ROOT_DIR/package.json" "$ROOT_DIR/package-lock.json" "$ROOT_DIR/vercel.json" "$ROOT_DIR/version.json" \
   "$ROOT_DIR/android-app/PricePulse.apk" "$DEPLOY_DIR/"
cp "$ROOT_DIR/api/"*.js "$DEPLOY_DIR/api/"

echo "📦 Synced vercel-deploy/ (v$NEW_NAME)"

# 5. Deploy automatically if Vercel CLI is available, otherwise open Finder + Vercel
if command -v vercel >/dev/null 2>&1; then
  echo "☁️ Deploying to Vercel..."
  (cd "$DEPLOY_DIR" && vercel --prod --yes)
else
  echo "ℹ️ Vercel CLI not installed — opening Finder & Vercel for 1-drag deploy..."
  open -R "$DEPLOY_DIR"
  open "https://vercel.com/new?teamSlug=me-013e"
fi

echo "✅ Release v$NEW_NAME (build $NEW_CODE) ready!"

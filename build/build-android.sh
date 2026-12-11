#!/usr/bin/env bash
# 构建安卓 APK（不依赖 Gradle / Capacitor，直接用 Android SDK 命令行工具）
#
#   bash build/build-android.sh
#
# 产物：dist/AlbumJacketSeisakusho-<version>-android.apk
# 依赖：ANDROID_HOME 下的 build-tools 与 platforms；JDK 17+
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
# 可通过 ANDROID_BUILD_TOOLS / ANDROID_PLATFORM 固定版本；CI 上固定为 35.0.0 / android-35
BT="${ANDROID_BUILD_TOOLS:-$(ls -d "$SDK"/build-tools/* 2>/dev/null | sort -V | tail -1)}"
PLATFORM="${ANDROID_PLATFORM:-$(ls -d "$SDK"/platforms/android-* 2>/dev/null | sort -V | tail -1)}"
echo "build-tools: $BT"
echo "platform:    $PLATFORM"
JAR="$PLATFORM/android.jar"
AAPT2="$BT/aapt2"
D8="$BT/d8"
APKSIGNER="$BT/apksigner"
ZIPALIGN="$BT/zipalign"

VERSION="$(node -p "require('$ROOT/package.json').version")"
NAME="AlbumJacketSeisakusho-${VERSION}-android"
OUT="$ROOT/dist/$NAME.apk"
WORK="$ROOT/android/.build"

for f in "$AAPT2" "$D8" "$APKSIGNER" "$ZIPALIGN" "$JAR"; do
  [ -e "$f" ] || { echo "✗ 缺少 $f"; exit 1; }
done
command -v javac >/dev/null || { echo "✗ 找不到 javac"; exit 1; }

echo "▸ 生成手机版页面"
node "$ROOT/build/make-mobile.mjs"

rm -rf "$WORK"
mkdir -p "$WORK/gen" "$WORK/classes" "$WORK/dex" "$ROOT/android/assets"

# 版本号写进 manifest 副本：aapt2 的 --version-code/--version-name 会被 manifest 里的属性覆盖
VCODE="$(node -p "const [a,b,c]=require('$ROOT/package.json').version.split('.').map(Number); a*10000+b*100+c")"
sed -e "s/android:versionCode=\"[0-9]*\"/android:versionCode=\"$VCODE\"/" \
    -e "s/android:versionName=\"[^\"]*\"/android:versionName=\"${VERSION}-m\"/" \
    "$ROOT/android/AndroidManifest.xml" > "$WORK/AndroidManifest.xml"
echo "▸ 版本 ${VERSION}-m（versionCode ${VCODE}）"

echo "▸ 同步 assets"
cp "$ROOT/mobile/index.html" "$ROOT/android/assets/index.html"

echo "▸ 生成图标"
SRC_ICON="$ROOT/build/icon.png"
HAVE_ICONS=1
for d in mdpi hdpi xhdpi xxhdpi xxxhdpi; do
  [ -e "$ROOT/android/res/mipmap-$d/ic_launcher.png" ] || HAVE_ICONS=0
done
if [ "$HAVE_ICONS" = "1" ]; then
  echo "  已跟踪的 5 个密度图标齐全，跳过生成"
elif [ -e "$SRC_ICON" ] && command -v sips >/dev/null 2>&1; then
  for d in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
    den="${d%%:*}"; px="${d##*:}"
    mkdir -p "$ROOT/android/res/mipmap-$den"
    sips -z "$px" "$px" "$SRC_ICON" --out "$ROOT/android/res/mipmap-$den/ic_launcher.png" >/dev/null
  done
  echo "  5 个密度已生成（sips）"
else
  echo "  ⚠ 缺图标且无 sips，aapt2 会因缺 mipmap 报错"
fi

echo "▸ aapt2 compile"
"$AAPT2" compile --dir "$ROOT/android/res" -o "$WORK/res.zip"

echo "▸ aapt2 link"
"$AAPT2" link \
  -o "$WORK/base.apk" \
  -I "$JAR" \
  --manifest "$WORK/AndroidManifest.xml" \
  -R "$WORK/res.zip" \
  -A "$ROOT/android/assets" \
  --java "$WORK/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 34 \
  --version-code "$VCODE" \
  --version-name "${VERSION}-m" \
  --auto-add-overlay

echo "▸ javac"
find "$ROOT/android/java" "$WORK/gen" -name '*.java' > "$WORK/sources.txt"
# JDK 12+ 只有在 -source ≤ 8 时才允许 -bootclasspath（安卓编译必须用 android.jar 当引导类路径）；
# lambda 的 LambdaMetafactory 签名不在 android.jar 里，要额外挂 core-lambda-stubs.jar
LAMBDA="$BT/core-lambda-stubs.jar"
[ -e "$LAMBDA" ] || { echo "✗ 缺少 $LAMBDA"; exit 1; }
javac -nowarn -encoding UTF-8 -source 8 -target 8 \
  -bootclasspath "$JAR:$LAMBDA" -classpath "$JAR:$LAMBDA" \
  -d "$WORK/classes" @"$WORK/sources.txt"

echo "▸ d8"
find "$WORK/classes" -name '*.class' > "$WORK/classes.txt"
"$D8" --lib "$JAR" --min-api 26 --output "$WORK/dex" @"$WORK/classes.txt"

echo "▸ 打包 dex"
( cd "$WORK/dex" && zip -q "$WORK/base.apk" classes.dex )

echo "▸ zipalign"
"$ZIPALIGN" -f 4 "$WORK/base.apk" "$WORK/aligned.apk"

echo "▸ 签名"
KS="$ROOT/android/debug.keystore"
if [ ! -e "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -alias androiddebugkey \
    -storepass android -keypass android -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Album Jacket Seisakusho, O=Personal, C=CN" >/dev/null 2>&1
  echo "  已生成 debug keystore"
fi
mkdir -p "$ROOT/dist"
"$APKSIGNER" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android \
  --min-sdk-version 26 --out "$OUT" "$WORK/aligned.apk"

echo "▸ 验签"
"$APKSIGNER" verify --min-sdk-version 26 -v "$OUT" | head -6

rm -rf "$WORK"
echo ""
echo "✓ $OUT"
echo "  $(du -h "$OUT" | cut -f1)  sha256=$(shasum -a 256 "$OUT" | cut -c1-16)…"
"$BT/aapt2" dump badging "$OUT" 2>/dev/null | grep -E "^package|^application-label|^sdkVersion|^targetSdkVersion|launchable-activity" || true

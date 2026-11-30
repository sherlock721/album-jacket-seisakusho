#!/bin/bash
# macOS ad-hoc 逐层签名（顺序不可颠倒：先内层，后外层）
# 用法: bash build/sign-adhoc.sh "dist/mac-arm64/专辑封面工作台.app"
set -euo pipefail

APP="$1"
if [ -z "$APP" ] || [ ! -d "$APP" ]; then
  echo "用法: $0 <path/to/App.app>" >&2
  exit 1
fi

sign() { codesign --force --sign - --timestamp=none "$1"; }

# 1) 最内层 dylib / so —— 签完不能再动
find "$APP/Contents/Frameworks" -type f \( -name "*.dylib" -o -name "*.so" \) -print0 2>/dev/null |
  while IFS= read -r -d '' f; do sign "$f"; done

# 2) 内嵌 Helper .app 与 .framework（-depth 保证先深后浅）
find "$APP/Contents/Frameworks" -depth \( -name "*.app" -o -name "*.framework" \) -print0 2>/dev/null |
  while IFS= read -r -d '' f; do sign "$f"; done

# 3) 主可执行文件
EXEC=$(/usr/libexec/PlistBuddy -c "Print :CFBundleExecutable" "$APP/Contents/Info.plist")
sign "$APP/Contents/MacOS/$EXEC"

# 4) 外层 bundle —— 只有这一步才绑定 Info.plist、封存 Resources
sign "$APP"

codesign --verify --deep --strict --verbose=2 "$APP" 2>&1 | sed 's/^/  /'
echo "签名完成: $APP"

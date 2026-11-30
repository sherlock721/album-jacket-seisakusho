#!/bin/bash
# 把 web/index.html 发布到 GitHub Pages（gh-pages 分支）
# 用法: bash build/deploy-pages.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/web/index.html"
[ -f "$SRC" ] || { echo "缺少 $SRC，先执行 npm run web" >&2; exit 1; }

TMP="$(mktemp -d)"
cp "$SRC" "$TMP/index.html"
touch "$TMP/.nojekyll"          # 关掉 Jekyll，避免静态文件被处理

git -C "$TMP" init -q -b gh-pages
git -C "$TMP" config user.name "sherlock721"
git -C "$TMP" config user.email "38403930+sherlock721@users.noreply.github.com"
git -C "$TMP" add -A
git -C "$TMP" commit -q -m "deploy: 在线试用版 $(date +%F)"
git -C "$TMP" remote add origin git@github.com:sherlock721/album-jacket-seisakusho.git

# 本机 SSH 密钥已在 ssh-agent 中；若提示无身份，前面加：
#   GIT_SSH_COMMAND="ssh -i $HOME/.ssh/id_ed25519_github"
git -C "$TMP" push -f origin gh-pages

rm -rf "$TMP"
echo "已发布: https://sherlock721.github.io/album-jacket-seisakusho/"

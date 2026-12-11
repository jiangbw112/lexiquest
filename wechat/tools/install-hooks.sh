#!/bin/sh
# 把版本化的钩子装进 .git/hooks（.git/hooks 本身不进版本库，所以要装一次）。
# 用法：sh wechat/tools/install-hooks.sh
set -eu
ROOT=$(git rev-parse --show-toplevel)
SRC="$ROOT/wechat/tools/hooks"
DST="$ROOT/.git/hooks"
[ -d "$SRC" ] || { echo "找不到 $SRC"; exit 1; }
[ -d "$DST" ] || { echo "找不到 $DST"; exit 1; }
for hook in pre-commit post-merge post-checkout; do
  chmod +x "$SRC/$hook"
  cp "$SRC/$hook" "$DST/$hook"
  chmod +x "$DST/$hook"
  echo "installed $hook"
done
echo
echo "钩子已装：提交前必跑 check-phone-globals + check-phone-glyph + check-phone-decode + check-phone-nosubpackage + check-phone-scene-start + check-shippable + check-learn-picker + check-hero-background + check-boss-art + check-battle-hud + check-map-nodes + check-loading-anim + check-hold-page + check-name-input。"
echo "改了 wechat/tools/hooks/ 之后要重跑一次这个脚本 —— .git/hooks 里是副本，不是软链。"
echo "临时跳过：SKIP_PHONE_GATE=1 git commit ..."
echo "注意：git reset --hard 不触发任何钩子，reset 之后靠 pre-commit 兜底。"

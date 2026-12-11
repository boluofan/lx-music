#!/usr/bin/env bash
# online 分支发版脚本
#
# 用法：
#   ./scripts/release-online.sh            # 生成 v<版本>-online
#   ./scripts/release-online.sh 1          # 生成 v<版本>-online.1，适合同版本重发
#
# 流程：
#   1. 校验当前分支与工作区；
#   2. 读取 package.json 的版本并生成 tag；
#   3. 推送 online 分支（不会触发构建）；
#   4. 推送 tag，由 Build Online 工作流构建 APK 并发 Release。
#
# 普通推送不会打包；只有推送符合 v*-online* 的 tag 才会构建。

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

log() {
  printf '%s\n' "$*"
}

err() {
  printf '错误：%s\n' "$*" >&2
  exit 1
}

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$BRANCH" = "online" ] || err "当前分支是 $BRANCH，请先切换到 online"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  err "工作区有未提交改动，请先提交后再执行"
fi

VERSION="$(node -p "require('./package.json').version")"
SUFFIX="${1:-}"

if [ -n "$SUFFIX" ]; then
  case "$SUFFIX" in
    *[!0-9.]*) err "自定义后缀只能包含数字和点" ;;
  esac
  TAG="v${VERSION}-online.${SUFFIX}"
else
  TAG="v${VERSION}-online"
fi

if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
  err "本地 tag $TAG 已存在，请换后缀或先删除该 tag"
fi

TAG_CREATED=false
rollback() {
  if [ "$TAG_CREATED" = true ]; then
    git tag -d "$TAG" >/dev/null 2>&1 || true
    log "已回滚本地 tag $TAG，可修正后重试"
  fi
}
trap rollback ERR

log "即将推送 online 分支并打 tag："
log "  版本号：$VERSION"
log "  标签：$TAG"
printf '确认触发构建？(y/N) '
read -r CONFIRM
case "$CONFIRM" in
  y|Y) ;;
  *) log "已取消"; exit 0 ;;
esac

git push origin online
git tag -a "$TAG" -m "online ${VERSION}"
TAG_CREATED=true
git push origin "$TAG"

trap - ERR
log "已推送 tag $TAG，Build Online 即将开始。"
log "APK 版本：$VERSION；Release tag：$TAG"

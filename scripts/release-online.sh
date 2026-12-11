#!/bin/bash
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

# 通过 .sh 文件关联启动时，stdout 常被重定向（提示 "stdout is not a tty"），
# 普通 printf 的输出看不到。这里把所有交互统一走控制终端 /dev/tty，绕过重定向；
# 没有 tty（如捕获/重定向环境）时回退到 stderr，保证不会崩。
if : 2>/dev/null > /dev/tty; then
  exec 3>/dev/tty
else
  exec 3>&2
fi

# 退出前暂停，避免 GUI 窗口一闪而过看不到结果。本脚本只在本地手动运行，不进 CI。
pause_before_exit() {
  local code=$?
  trap - EXIT
  printf '\n[按回车键关闭窗口]\n' >&3
  if [ -r /dev/tty ] 2>/dev/null; then
    read -r _ 2>/dev/null < /dev/tty || true
  fi
  exit "$code"
}
trap pause_before_exit EXIT

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

log() {
  printf '%s\n' "$*" >&3
}

err() {
  printf '错误：%s\n' "$*" >&3
  exit 1
}

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$BRANCH" = "online" ] || err "当前分支是 $BRANCH，请先切换到 online"

# 检查工作区；忽略发版脚本自身的改动，避免"脚本改了还没提交"时把自己挡住
DIRTY="$(git status --porcelain --untracked-files=no | grep -v 'scripts/release-online\.sh' || true)"
if [ -n "$DIRTY" ]; then
  err "工作区有未提交改动，请先提交后再执行"
fi

# 不用 node 读取：本机的 node 被 shim 劫持，stdout 非 tty 时会输出 "stdout is not a tty"
VERSION="$(grep -m1 '"version"' package.json | sed -E 's/.*"version"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/')"
VERSION_CODE="$(grep -m1 '"versionCode"' package.json | sed -E 's/[^0-9]*([0-9]+).*/\1/')"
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
log "  版本码：$VERSION_CODE（更新提示依赖它递增，发版前请确认已提升）"
log "  标签：$TAG"
printf '确认触发构建？(y/N) ' >&3
# 从控制终端读，绕过 stdin 重定向；|| true 避免 set -e 在 EOF 时直接终止
CONFIRM=''
if [ -r /dev/tty ] 2>/dev/null; then
  read -r CONFIRM 2>/dev/null < /dev/tty || true
else
  read -r CONFIRM 2>/dev/null || true
fi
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
log "APK 版本：$VERSION（版本码 $VERSION_CODE）；Release tag：$TAG"

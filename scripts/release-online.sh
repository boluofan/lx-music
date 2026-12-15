#!/bin/bash
# online 分支发版脚本
#
# 用法：
#   ./scripts/release-online.sh            # 生成 v<版本>-online
#   ./scripts/release-online.sh 2          # 生成 v<版本>-online.2，适合同版本重发
#
# 流程：
#   1. 校验当前分支与工作区；
#   2. 读取 package.json 的版本并生成 tag，将 versionCode 自动 +1；
#   3. 提交版本码递增，打 tag，推送 online 分支与 tag（分支推送不触发构建）；
#   4. Build Online 工作流检测到 v*-online* tag 后构建 APK 并发 Release。
#
# 普通推送不会打包；只有推送符合 v*-online* 的 tag 才会构建。
# versionCode 每次发版自动递增（如 81→82），无需手动改 package.json；
# tag 后缀只用于区分同一版本的多次 Release，仍需手动指定。
# 推送失败时自动回滚（删本地 tag + 回退 commit），不留半成品状态。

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
[ -n "$VERSION_CODE" ] || err "无法读取 package.json 的 versionCode"
NEXT_VERSION_CODE=$((VERSION_CODE + 1))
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
COMMIT_CREATED=false
rollback() {
  if [ "$TAG_CREATED" = true ]; then
    git tag -d "$TAG" >/dev/null 2>&1 || true
    log "已删除本地 tag $TAG"
  fi
  if [ "$COMMIT_CREATED" = true ]; then
    git reset --hard HEAD~1 >/dev/null 2>&1 || true
    log "已回退版本码提交，package.json 恢复到发布前状态"
  fi
  log "可修正后重试"
}
# ERR 覆盖命令失败；INT/TERM 覆盖用户中途 Ctrl+C，避免留下改了版本码却没提交的半成品
trap rollback ERR
trap 'rollback; exit 130' INT
trap 'rollback; exit 143' TERM

log "即将递增版本码、推送 online 分支并打 tag："
log "  版本号：$VERSION（保持不变，锁定版本字符串）"
log "  版本码：$VERSION_CODE → $NEXT_VERSION_CODE（自动递增）"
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

# 递增版本码并提交：tag 必须指向含新版本码的 commit，
# CI 才能据此编译 APK 并生成带 versionCode 的 version.json。
# 同时把 Release tag 写入 package.json 的 versionTag，供应用内显示版本后缀（如 v1.9.4-online.7）。
sed -i -E "s/(\"versionCode\"[[:space:]]*:[[:space:]]*)[0-9]+/\1${NEXT_VERSION_CODE}/" package.json
sed -i -E "s/(\"versionTag\"[[:space:]]*:[[:space:]]*\")[^\"]*\"/\1${TAG}\"/" package.json
NEW_CODE="$(grep -m1 '"versionCode"' package.json | sed -E 's/[^0-9]*([0-9]+).*/\1/')"
NEW_TAG="$(grep -m1 '"versionTag"' package.json | sed -E 's/.*"versionTag"[[:space:]]*:[[:space:]]*"([^"]*)".*/\1/')"
if [ "$NEW_CODE" != "$NEXT_VERSION_CODE" ] || [ "$NEW_TAG" != "$TAG" ]; then
  git checkout -- package.json >/dev/null 2>&1 || true
  err "版本码或版本标签更新失败，已中止"
fi
git add package.json
git commit -m "构建: 递增版本码至 ${NEXT_VERSION_CODE}"
COMMIT_CREATED=true

git tag -a "$TAG" -m "online ${VERSION} (版本码 ${NEXT_VERSION_CODE})"
TAG_CREATED=true

# 一次推送分支与 tag，任一失败由 rollback 回滚，
# 避免留下"本地有 tag、远程没有"的半成品状态。
git push --follow-tags origin online

trap - ERR
log "已推送 tag $TAG，Build Online 即将开始。"
log "APK 版本：$VERSION（版本码 $NEXT_VERSION_CODE）；Release tag：$TAG"

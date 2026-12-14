#!/bin/bash
# 根据当前 tag 与上一个 online tag 之间的提交自动生成发布说明
# 只保留面向用户的「新增 / 优化 / 修复」提交，过滤构建、文档、回退等内部提交
# 用法: gen-changelog.sh <当前 tag>，可通过 CHANGELOG_BASE 指定无上一个 tag 时的基线提交

set -euo pipefail

CURRENT_TAG="${1:-}"
if [ -z "$CURRENT_TAG" ]; then
  echo "用法: $0 <当前 tag>" >&2
  exit 1
fi

# 无上一个 online tag 时（首次发版）的基线：上游 v1.9.4 发布提交，本项目定制从它之后开始
BASE="${CHANGELOG_BASE:-c7ea485b7c4009fb708c043b4003269ddbe1b54f}"

# 找上一个 online tag：限定为当前 tag 祖先链上的 tag，按创建时间倒序，跳过当前 tag 取第一个。
# 用 --merged 而非版本排序，可避免手动重发旧 tag 时误取到更新的 tag。
PREV_TAG=""
while IFS= read -r tag; do
  [ "$tag" = "$CURRENT_TAG" ] && continue
  PREV_TAG="$tag"
  break
done < <(git tag --list 'v*-online*' --merged "$CURRENT_TAG" --sort=-creatordate)

if [ -n "$PREV_TAG" ]; then
  RANGE="$PREV_TAG..$CURRENT_TAG"
else
  RANGE="$BASE..$CURRENT_TAG"
fi

# 去掉提交前缀，只留正文。兼容三类前缀：
# 1) 中文（新增/优化/修复）；2) Conventional Commits（feat: / feat(scope):）；
# 3) 本项目惯用的方括号标签（[Feature] / [Fix] / [Optimize] 等）。
strip_prefix() {
  sed -E 's/^(\[新增\]|\[优化\]|\[修复\]|\[Feature\]|\[Fix\]|\[Optimize\]|\[Perf\]|新增|优化|修复|feat|fix|perf|refactor)(\([^)]*\))?[:：]?[[:space:]]*//' <<< "$1"
}

added=()
optimized=()
fixed=()
while IFS= read -r subject; do
  case "$subject" in
    新增*|\[新增\]*|feat:*|feat\(*|feat\ *|\[Feature\]*)                added+=("$(strip_prefix "$subject")") ;;
    优化*|\[优化\]*|perf:*|perf\(*|refactor:*|refactor\(*|refactor\ *|\[Optimize\]*|\[Perf\]*) optimized+=("$(strip_prefix "$subject")") ;;
    修复*|\[修复\]*|fix:*|fix\(*|fix\ *|\[Fix\]*)                      fixed+=("$(strip_prefix "$subject")") ;;
  esac
done < <(git log --format='%s' "$RANGE")

OUT="publish/changeLog.md"

# 本次没有面向用户的变动时保留现有说明，避免发布说明被清空
if [ "${#added[@]}" -eq 0 ] && [ "${#optimized[@]}" -eq 0 ] && [ "${#fixed[@]}" -eq 0 ]; then
  echo "本次无新增/优化/修复提交，沿用现有 $OUT"
  exit 0
fi

: > "$OUT"
write_section() {
  local title="$1"
  shift
  [ "$#" -eq 0 ] && return
  printf '### %s\n\n' "$title" >> "$OUT"
  local item
  for item in "$@"; do
    printf -- '- %s\n' "$item" >> "$OUT"
  done
  printf '\n' >> "$OUT"
}

write_section 新增 "${added[@]}"
write_section 优化 "${optimized[@]}"
write_section 修复 "${fixed[@]}"

echo "已根据 $RANGE 生成 $OUT"

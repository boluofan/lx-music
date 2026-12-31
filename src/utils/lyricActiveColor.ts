// 歌词高亮色计算，横竖屏播放页歌词共用。
// 浅色主题：直接用主题色；
// 深色主题：用主题色的提亮变体（保留主题色调），与普通歌词的灰阶拉开亮度差；
// 主题色为纯灰时（如「黑灯瞎火」）提亮后仍无色彩层次，改用固定高亮绿（与「绿意盎然」主题色一致）。

// 「绿意盎然」主题的 primary 色
const FIXED_HIGHLIGHT_COLOR = 'rgb(77, 175, 124)'
const FIXED_HIGHLIGHT_TRANSLATE_COLOR = 'rgba(77, 175, 124, 0.80)'

const isPureGray = (color: string) => {
  const m = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  if (!m) return false
  const r = Number(m[1])
  const g = Number(m[2])
  const b = Number(m[3])
  return Math.abs(r - g) <= 4 && Math.abs(g - b) <= 4 && Math.abs(r - b) <= 4
}

export const getLyricActiveColors = (theme: LX.ActiveTheme): readonly [string, string, number] => {
  if (!theme.isDark) return [theme['c-primary'], theme['c-primary-alpha-200'], 1] as const
  if (isPureGray(theme['c-primary'])) {
    return [FIXED_HIGHLIGHT_COLOR, FIXED_HIGHLIGHT_TRANSLATE_COLOR, 1] as const
  }
  return [theme['c-primary-dark-300'], theme['c-primary-dark-300-alpha-200'], 1] as const
}

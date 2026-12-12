// 逐字歌词解析与高亮计算
//
// 各音源把逐字歌词统一格式化为：
//   [mm:ss.xxx]<起始偏移ms,持续时长ms>字<起始偏移ms,持续时长ms>字...
// 该字符串已在 SDK 层解析并保存到 playerState.musicInfo.lxlrc，但渲染层一直未使用。
// 本模块把它解析成绝对时间的逐字数组，并提供点亮比例与颜色插值计算。

export interface LyricWord {
  start: number // 绝对起始时间(ms)
  end: number // 绝对结束时间(ms)
  text: string
}

const LINE_TIME_EXP = /^\[([\d:.]+)\]/
const WORD_EXP = /<(\d+),(\d+)>([^<]*)/g
const MS_TIME_EXP = /\[\d{1,3}(:\d{1,3}){0,2}\.\d{3}]/

// 解析行首时间标签为毫秒。换算规则与 lrc-file-parser 保持一致，
// 确保解析出的行时间与 Line.time 精确对齐（两位小数按百分秒 *10，三位小数直接用）。
const parseLineTime = (line: string, isMsTime: boolean): number | null => {
  const result = LINE_TIME_EXP.exec(line)
  if (!result) return null
  const parts = result[1].split(':')
  if (parts.length > 3) return null
  while (parts.length < 3) parts.unshift('0')
  let sec = parts[2]
  let ms = '0'
  const dotIndex = sec.indexOf('.')
  if (dotIndex !== -1) {
    ms = sec.slice(dotIndex + 1)
    sec = sec.slice(0, dotIndex)
  }
  if (!isMsTime) {
    if (ms.length === 1) ms = '0' + ms
    ms = ms + '0'
  }
  return parseInt(parts[0]) * 3600000 + parseInt(parts[1]) * 60000 + parseInt(sec) * 1000 + parseInt(ms)
}

// 逐字歌词的解析结果缓存：所有歌词行共享同一份解析结果，
// 避免 N 行组件各自重复解析整首歌（切歌时尤其明显）。
let cachedSource: string | null | undefined
let cachedMap = new Map<number, LyricWord[]>()

// 解析整段逐字歌词，返回 Map<行起始时间ms, 逐字数组>。
export const parseWordLyric = (lxlrc: string | null | undefined): Map<number, LyricWord[]> => {
  if (lxlrc === cachedSource) return cachedMap
  cachedSource = lxlrc
  const result = new Map<number, LyricWord[]>()
  cachedMap = result
  if (!lxlrc) return result
  const isMsTime = MS_TIME_EXP.test(lxlrc)
  for (const rawLine of lxlrc.split(/\r\n|\n|\r/)) {
    const line = rawLine.trim()
    const lineTime = parseLineTime(line, isMsTime)
    if (lineTime == null) continue
    WORD_EXP.lastIndex = 0
    const words: LyricWord[] = []
    let match: RegExpExecArray | null
    while ((match = WORD_EXP.exec(line))) {
      const text = match[3]
      if (!text) continue
      const start = lineTime + parseInt(match[1])
      const duration = parseInt(match[2])
      // 个别音源的时长缺失时给个最小可视时长，避免该字永远点不亮
      words.push({ start, end: start + (duration > 0 ? duration : 200), text })
    }
    if (words.length) result.set(lineTime, words)
  }
  return result
}

// 按行时间查找逐字数据。普通歌词与逐字歌词来自同一音源的不同字段，
// 行时间偶尔会有偏差，精确匹配失败时取最接近的一行（半秒内），避免误降级。
export const findWords = (map: Map<number, LyricWord[]>, time: number): LyricWord[] | null => {
  const direct = map.get(time)
  if (direct) return direct
  let result: LyricWord[] | null = null
  let minDiff = 500
  for (const [lineTime, words] of map) {
    const diff = Math.abs(lineTime - time)
    if (diff < minDiff) {
      minDiff = diff
      result = words
    }
  }
  return result
}

// 计算当前时间下每个字的点亮比例(0~1)：唱完=1，未开始=0，进行中按时间线性推进。
export const getWordLitRatios = (words: LyricWord[], currentTime: number): number[] => {
  return words.map(word => {
    if (currentTime >= word.end) return 1
    if (currentTime <= word.start) return 0
    return word.end > word.start ? (currentTime - word.start) / (word.end - word.start) : 1
  })
}

const parseColor = (color: string): [number, number, number, number] => {
  const nums = color.match(/[\d.]+/g)
  if (!nums || nums.length < 3) return [255, 255, 255, 1]
  return [
    Math.min(255, parseInt(nums[0])),
    Math.min(255, parseInt(nums[1])),
    Math.min(255, parseInt(nums[2])),
    nums.length > 3 ? Math.min(1, parseFloat(nums[3])) : 1,
  ]
}

// 创建颜色插值器：把两端的 rgb 解析只做一次，返回的函数在每帧只做数值运算，
// 避免逐字高亮刷新时对每个字重复执行正则解析。
export const createColorLerper = (from: string, to: string): ((ratio: number) => string) => {
  const a = parseColor(from)
  const b = parseColor(to)
  const dr = b[0] - a[0]
  const dg = b[1] - a[1]
  const db = b[2] - a[2]
  const da = b[3] - a[3]
  return (ratio: number) => {
    const r = ratio <= 0 ? 0 : ratio >= 1 ? 1 : ratio
    return `rgba(${Math.round(a[0] + dr * r)}, ${Math.round(a[1] + dg * r)}, ${Math.round(a[2] + db * r)}, ${(a[3] + da * r).toFixed(3)})`
  }
}

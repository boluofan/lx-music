import { memo, useMemo } from 'react'
import { Text } from 'react-native'
import { AnimatedColorText, type AnimatedColorTextProps } from '@/components/common/Text'
import { createColorLerper, findWords, parseWordLyric, type LyricWord } from '@/utils/lyricWord'
import { useWordTime } from '@/plugins/lyricWordTime'
import { useSharedWordLyric } from '@/plugins/wordLyricStore'

interface WordHighlightTextProps extends AnimatedColorTextProps {
  // 当前行的时间（ms），用于匹配逐字歌词
  lineTime: number
  // 普通歌词文本，无逐字数据时原样显示
  text: string
  // 是否为当前播放行，只有激活行才挂载逐字时钟
  active: boolean
  // 已唱到的字颜色
  highlightColor: string
  // 未唱到的字颜色
  normalColor: string
}

interface ActiveLineProps extends AnimatedColorTextProps {
  words: LyricWord[]
  highlightColor: string
  normalColor: string
}

interface Segment {
  text: string
  color: string
}

// 当前演唱行相对其他行的字号放大倍率，用于突出当前行。
// 只放大字号、不放大行高，避免切行时行高跳动影响歌词自动居中。
const ACTIVE_LINE_SCALE = 1.15

// 把一行逐字歌词按当前进度压缩为少数几个片段：
// 已唱完的字合并为一个片段、未唱到的合并为一个片段，只有正在过渡的字独占片段。
// 常规情况下 N 个字只需要 3 个 Text 节点，大幅降低逐帧 reconcile 成本。
const buildSegments = (
  words: LyricWord[],
  currentTime: number,
  lerp: (ratio: number) => string,
  normalColor: string,
  highlightColor: string,
): Segment[] => {
  const segments: Segment[] = []
  let buffer = ''
  let bufferColor: string | null = null
  const flush = () => {
    if (buffer) segments.push({ text: buffer, color: bufferColor! })
    buffer = ''
    bufferColor = null
  }
  for (const word of words) {
    let ratio: number
    if (currentTime >= word.end) ratio = 1
    else if (currentTime <= word.start) ratio = 0
    else ratio = word.end > word.start ? (currentTime - word.start) / (word.end - word.start) : 1
    // 正在过渡的字独占一个片段
    if (ratio > 0 && ratio < 1) {
      flush()
      segments.push({ text: word.text, color: lerp(ratio) })
      continue
    }
    const color = ratio === 1 ? highlightColor : normalColor
    if (bufferColor === color) {
      buffer += word.text
    } else {
      flush()
      buffer = word.text
      bufferColor = color
    }
  }
  flush()
  return segments
}

// 激活行的逐字渲染：只有当前播放行会挂载本组件，
// 因此时钟与重渲染只发生在这一行，其他歌词行完全不受影响。
const ActiveWordLine = ({ words, highlightColor, normalColor, ...textProps }: ActiveLineProps) => {
  const currentTime = useWordTime(true)
  // 颜色解析只做一次，每帧仅做数值插值
  const lerp = useMemo(() => createColorLerper(normalColor, highlightColor), [normalColor, highlightColor])
  const segments = buildSegments(words, currentTime, lerp, normalColor, highlightColor)

  return (
    <AnimatedColorText {...textProps} color={normalColor}>
      {segments.map((segment, index) => (
        <Text key={index} style={{ color: segment.color }}>
          {segment.text}
        </Text>
      ))}
    </AnimatedColorText>
  )
}

/**
 * 逐字歌词文本组件。
 * 有逐字数据且为当前播放行时把整行拆成片段分别着色，正在唱的字平滑过渡；
 * 否则完全回退到原有的 AnimatedColorText，且不挂载任何时钟与事件订阅。
 */
const WordHighlightText = ({
  lineTime,
  text,
  active,
  highlightColor,
  normalColor,
  size,
  ...textProps
}: WordHighlightTextProps) => {
  const lxlrc = useSharedWordLyric()
  const wordMap = useMemo(() => parseWordLyric(lxlrc), [lxlrc])
  const words = useMemo(() => findWords(wordMap, lineTime), [wordMap, lineTime])
  // 当前行字号放大以突出显示；行高沿用传入值，保持布局稳定
  const displaySize = size == null ? size : size * (active ? ACTIVE_LINE_SCALE : 1)

  if (!active || !words) {
    return <AnimatedColorText {...textProps} size={displaySize}>{text}</AnimatedColorText>
  }

  return (
    <ActiveWordLine
      {...textProps}
      size={displaySize}
      words={words}
      highlightColor={highlightColor}
      normalColor={normalColor}
    />
  )
}

export default memo(WordHighlightText)

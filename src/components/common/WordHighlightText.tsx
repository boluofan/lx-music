import { memo, useMemo } from 'react'
import { Text } from 'react-native'
import { AnimatedColorText, type AnimatedColorTextProps } from '@/components/common/Text'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { createColorLerper, findWords, getWordLitRatios, parseWordLyric, type LyricWord } from '@/utils/lyricWord'
import { useWordTime } from '@/plugins/lyricWordTime'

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

// 激活行的逐字渲染：只有当前播放行会挂载本组件，
// 因此 80ms 的时钟与重渲染只发生在这一行，其他歌词行完全不受影响。
const ActiveWordLine = ({ words, highlightColor, normalColor, ...textProps }: ActiveLineProps) => {
  const currentTime = useWordTime(true)
  // 颜色解析只做一次，每帧仅做数值插值
  const lerp = useMemo(() => createColorLerper(normalColor, highlightColor), [normalColor, highlightColor])
  const ratios = getWordLitRatios(words, currentTime)

  return (
    <AnimatedColorText {...textProps} color={normalColor}>
      {words.map((word, index) => (
        <Text key={index} style={{ color: lerp(ratios[index]) }}>
          {word.text}
        </Text>
      ))}
    </AnimatedColorText>
  )
}

/**
 * 逐字歌词文本组件。
 * 有逐字数据且为当前播放行时把整行拆成多个字分别着色，正在唱的字平滑过渡；
 * 否则完全回退到原有的 AnimatedColorText，且不挂载任何时钟与事件订阅。
 * 本组件自包含数据订阅，接入时只需替换原来的文本组件调用。
 */
const WordHighlightText = ({
  lineTime,
  text,
  active,
  highlightColor,
  normalColor,
  ...textProps
}: WordHighlightTextProps) => {
  const { lxlrc } = usePlayerMusicInfo()
  const wordMap = useMemo(() => parseWordLyric(lxlrc), [lxlrc])
  const words = useMemo(() => findWords(wordMap, lineTime), [wordMap, lineTime])

  if (!active || !words) {
    return <AnimatedColorText {...textProps}>{text}</AnimatedColorText>
  }

  return (
    <ActiveWordLine
      {...textProps}
      words={words}
      highlightColor={highlightColor}
      normalColor={normalColor}
    />
  )
}

export default memo(WordHighlightText)

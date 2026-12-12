import { memo, useMemo } from 'react'
import { Text } from 'react-native'
import { AnimatedColorText, type AnimatedColorTextProps } from '@/components/common/Text'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { findWords, getWordLitRatios, lerpColor, parseWordLyric } from '@/utils/lyricWord'
import { useWordTime } from '@/plugins/lyricWordTime'

interface WordHighlightTextProps extends AnimatedColorTextProps {
  // 当前行的时间（ms），用于匹配逐字歌词
  lineTime: number
  // 普通歌词文本，无逐字数据时原样显示
  text: string
  // 是否为当前播放行，只有激活行才运行时逐字时钟
  active: boolean
  // 已唱到的字颜色
  highlightColor: string
  // 未唱到的字颜色
  normalColor: string
}

/**
 * 逐字歌词文本组件。
 * 有逐字数据时把整行拆成多个字分别着色，正在唱的字平滑过渡；
 * 没有逐字数据时完全回退到原有的 AnimatedColorText，保持原行为不变。
 * 本组件自包含数据订阅与时钟，接入时只需替换原来的文本组件调用。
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
  const canHighlight = active && !!words
  const currentTime = useWordTime(canHighlight)

  if (!active || !words) {
    return <AnimatedColorText {...textProps}>{text}</AnimatedColorText>
  }

  const ratios = getWordLitRatios(words, currentTime)

  return (
    <AnimatedColorText {...textProps} color={normalColor}>
      {words.map((word, index) => (
        <Text key={index} style={{ color: lerpColor(normalColor, highlightColor, ratios[index]) }}>
          {word.text}
        </Text>
      ))}
    </AnimatedColorText>
  )
}

export default memo(WordHighlightText)

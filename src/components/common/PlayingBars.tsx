import { memo, useEffect, useRef } from 'react'
import { Animated, Easing, StyleSheet } from 'react-native'

import { useIsPlay } from '@/store/player/hook'
import { useTheme } from '@/store/theme/hook'
import { scaleSizeH, scaleSizeW } from '@/utils/pixelRatio'

const BAR_COUNT = 4
const MIN_HEIGHT = scaleSizeH(4)
const MAX_HEIGHT = scaleSizeH(14)
const BAR_WIDTH = scaleSizeW(2.5)
const BAR_GAP = scaleSizeW(2)

/**
 * 正在播放的三/四柱音浪动画，用于列表项左侧替代静态播放图标。
 * 暂停时各柱停在初始高度，播放时循环错落伸缩。
 */
export default memo(({ color }: { color?: string }) => {
  const isPlay = useIsPlay()
  const theme = useTheme()
  const heights = useRef(
    Array.from({ length: BAR_COUNT }, () => new Animated.Value(MIN_HEIGHT)),
  )
  const animations = useRef<Animated.CompositeAnimation[]>([])

  useEffect(() => {
    animations.current.forEach(animation => { animation.stop() })
    animations.current = []

    if (!isPlay) {
      // 暂停：复位到初始高度
      heights.current.forEach(h => { h.setValue(MIN_HEIGHT) })
      return
    }

    // 每根柱子用不同时长与延迟，形成错落的音浪感
    animations.current = heights.current.map((h, i) => Animated.loop(
      Animated.sequence([
        Animated.delay(i * 110),
        Animated.timing(h, {
          toValue: i % 2 === 0 ? MAX_HEIGHT : MIN_HEIGHT + (MAX_HEIGHT - MIN_HEIGHT) * 0.6,
          duration: 420 + i * 90,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
        Animated.timing(h, {
          toValue: i % 2 === 0 ? MIN_HEIGHT + (MAX_HEIGHT - MIN_HEIGHT) * 0.4 : MIN_HEIGHT,
          duration: 420 + i * 90,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
      ]),
    ))
    animations.current.forEach(animation => { animation.start() })

    return () => {
      animations.current.forEach(animation => { animation.stop() })
      animations.current = []
    }
  }, [isPlay])

  return (
    <Animated.View style={styles.container} pointerEvents="none">
      {heights.current.map((height, i) => (
        <Animated.View
          key={i}
          style={[styles.bar, { height, backgroundColor: color ?? theme['c-primary-font'] }]}
        />
      ))}
    </Animated.View>
  )
})

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    height: MAX_HEIGHT,
  },
  bar: {
    width: BAR_WIDTH,
    borderRadius: BAR_WIDTH / 2,
    marginHorizontal: BAR_GAP / 2,
  },
})

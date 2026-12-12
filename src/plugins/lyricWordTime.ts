import { useEffect, useRef, useState } from 'react'
import { useIsPlay, useProgress } from '@/store/player/hook'
import playerState from '@/store/player/state'

// 与歌词解析器构造时的 offset 保持一致，确保逐字高亮与整行高亮同步
const LYRIC_OFFSET = 100
// 逐字进度刷新间隔（ms），兼顾流畅度与渲染开销
const TICK_INTERVAL = 60

/**
 * 逐字歌词专用的平滑时钟。
 * 播放器的进度每秒才更新一次，直接用来驱动逐字高亮会明显卡顿。
 * 这里把每次进度更新作为锚点，按播放倍速在本地插值，每 60ms 刷新一次。
 * 完全独立于歌词解析器，不改动任何上游文件。
 */
export const useWordTime = (enabled: boolean): number => {
  const progress = useProgress(enabled)
  const isPlay = useIsPlay()
  const [time, setTime] = useState(0)
  const anchor = useRef({ time: 0, perf: 0, rate: 1 })

  useEffect(() => {
    // 播放器进度单位为秒，歌词与逐字时间单位为毫秒
    const now = progress.nowPlayTime * 1000 + LYRIC_OFFSET
    anchor.current.time = now
    anchor.current.perf = Date.now()
    anchor.current.rate = playerState.playRate || 1
    setTime(now)

    if (!enabled || !isPlay) return

    const timer = setInterval(() => {
      const a = anchor.current
      setTime(a.time + (Date.now() - a.perf) * a.rate)
    }, TICK_INTERVAL)

    return () => { clearInterval(timer) }
  }, [progress.nowPlayTime, isPlay, enabled])

  return time
}

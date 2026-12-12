import { useEffect, useState } from 'react'
import playerState from '@/store/player/state'

// 逐字歌词共享订阅：所有歌词行只共用一个全局事件监听，
// 避免每行组件各自订阅 playerMusicInfoChanged 造成几十个订阅。
let currentLxlrc: string | null | undefined = playerState.musicInfo.lxlrc
const listeners = new Set<(lxlrc: string | null | undefined) => void>()
let inited = false

const ensureInit = () => {
  if (inited) return
  inited = true
  global.state_event.on('playerMusicInfoChanged', (musicInfo) => {
    const next = musicInfo.lxlrc
    if (next === currentLxlrc) return
    currentLxlrc = next
    for (const listener of listeners) listener(next)
  })
}

// 读取当前歌曲的逐字歌词，所有调用方共享同一份数据与一次订阅
export const useSharedWordLyric = () => {
  const [lxlrc, setLxlrc] = useState(currentLxlrc)
  useEffect(() => {
    ensureInit()
    listeners.add(setLxlrc)
    setLxlrc(currentLxlrc)
    return () => { listeners.delete(setLxlrc) }
  }, [])
  return lxlrc
}

import playerState from '@/store/player/state'
import { playNext, play, pause, togglePlay, playPrev } from '@/core/player/player'
import { addTempPlayList } from '@/core/player/tempPlayList'
import { setProgress } from '@/core/player/progress'
import { setCurrentTime, setVolume as setPlayerVolume } from '@/plugins/player/utils'
import { LIST_IDS } from '@/config/constant'
import type { CastMusicInfo, PeerPlaybackStatus, RemoteCommand } from './types'

/**
 * A 端播放 B 投送来的歌曲。
 * 复用 NFC/深链那套播放管线：把新格式歌曲放到「稍后播放」队首并触发播放，
 * 由应用自身的 setMusicUrl 用本机音源配置重新解析播放地址，不依赖 B 端在线。
 */
export const castMusic = async(musicInfo: CastMusicInfo): Promise<boolean> => {
  if (!musicInfo?.id || !musicInfo.source || !musicInfo.name) return false
  const isPlaying = !!playerState.playMusicInfo?.musicInfo
  addTempPlayList([{ listId: LIST_IDS.PLAY_LATER, musicInfo, isTop: true }])
  if (isPlaying) await playNext(false, true, true)
  return true
}

/** 执行 B 端遥控命令 */
export const runRemoteCommand = async(command: RemoteCommand): Promise<void> => {
  switch (command.action) {
    case 'play':
      play(true, true)
      break
    case 'pause':
      await pause(true, true)
      break
    case 'togglePlay':
      togglePlay(true, true)
      break
    case 'next':
      await playNext(false, true, true)
      break
    case 'prev':
      await playPrev(false, true, true)
      break
    case 'seek':
      if (typeof command.value === 'number') {
        await setCurrentTime(command.value)
        setProgress(command.value, playerState.progress.maxPlayTime)
      }
      break
    case 'volume':
      if (typeof command.value === 'number') {
        await setPlayerVolume(Math.max(0, Math.min(1, command.value)))
      }
      break
  }
}

/** 读取 A 端当前播放状态，供 B 端展示 */
export const getPlaybackStatus = (): PeerPlaybackStatus => {
  const raw = playerState.playMusicInfo.musicInfo
  const musicInfo = raw ? ('progress' in raw ? raw.metadata.musicInfo : raw) : null
  return {
    name: musicInfo?.name ?? '',
    singer: musicInfo?.singer ?? '',
    playing: playerState.isPlay,
    progress: playerState.progress.nowPlayTime,
    duration: playerState.progress.maxPlayTime,
  }
}

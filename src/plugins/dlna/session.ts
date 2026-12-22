import { useSyncExternalStore } from 'react'
import { setIsPlay } from '@/core/player/playStatus'
import { setMaxplayTime, setNowPlayTime } from '@/core/player/progress'
import { setPause } from '@/plugins/player'
import { getCurrentTrack, isTempTrack } from '@/plugins/player/playList'
import { dlnaGetPlaybackState, dlnaPause, dlnaPlay, dlnaSetUrl, dlnaSetVolume, dlnaStop } from './control'
import { resolveAudioMimeType } from './mime'
import { createMediaProxy, stopMediaProxy } from './proxy'
import { setDlnaRemoteActive } from './remoteFlag'
import type { DlnaDevice } from './types'

export interface DlnaSessionState {
  device: DlnaDevice | null
  playing: boolean
  title: string
  artist: string
  volume: number
  transportState: string
  position: number
  duration: number
  proxied: boolean
}

const initialState: DlnaSessionState = {
  device: null,
  playing: false,
  title: '',
  artist: '',
  volume: 50,
  transportState: '',
  position: 0,
  duration: 0,
  proxied: false,
}

let state = initialState
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const getSnapshot = (): DlnaSessionState => state

/** 供遥控层读取当前会话，避免复制状态 */
export const getDlnaSessionState = (): DlnaSessionState => state

const setState = (patch: Partial<DlnaSessionState>) => {
  state = { ...state, ...patch }
  listeners.forEach(listener => { listener() })
}

/** 投屏会话跨页面存活，关闭面板也不会中断设备播放 */
export const useDlnaSession = () => useSyncExternalStore(subscribe, getSnapshot)

/** 控制命令串行执行，避免设备收到乱序请求 */
let commandQueue: Promise<unknown> = Promise.resolve()
const serialized = async <T>(task: () => Promise<T>): Promise<T> => {
  const result = commandQueue.then(task, task)
  commandQueue = result.catch(() => {})
  return result
}

let generation = 0
let currentTrackKey = ''
let sawPlaying = false
let pollTimer: ReturnType<typeof setTimeout> | null = null

const stopPolling = () => {
  if (pollTimer != null) clearTimeout(pollTimer)
  pollTimer = null
}

type CastingTrack = NonNullable<Awaited<ReturnType<typeof getCurrentTrack>>> & { url: string }

/** 读取当前实际播放曲目，跳过用于占位的静音轨 */
const getCastingTrack = async(): Promise<CastingTrack | null> => {
  const track = await getCurrentTrack()
  if (!track || typeof track.id !== 'string' || isTempTrack(track.id)) return null
  if (typeof track.url !== 'string' || !track.url) return null
  return track as CastingTrack
}

/** 推送当前曲目到设备，成功时暂停本地播放；失败时自动回退到原始地址 */
export const castToDevice = async(device: DlnaDevice): Promise<boolean> => {
  return serialized(async() => {
    const track = await getCastingTrack()
    if (!track) return false
    const sourceUrl = track.url
    const title = track.title ? String(track.title) : ''
    const artist = track.artist ? String(track.artist) : ''

    generation++
    stopPolling()
    sawPlaying = false

    const proxyUrl = await createMediaProxy(sourceUrl, {
      userAgent: track.userAgent ? String(track.userAgent) : undefined,
      contentType: track.contentType ? String(track.contentType) : undefined,
      headers: track.headers as Record<string, unknown> | undefined,
    })
    const playUrl = proxyUrl || sourceUrl
    const mimeType = resolveAudioMimeType(sourceUrl, track.contentType ? String(track.contentType) : undefined)

    try {
      await dlnaSetUrl(device, playUrl, title, artist, mimeType)
      await dlnaPlay(device)
    } catch (error) {
      if (proxyUrl) stopMediaProxy()
      setDlnaRemoteActive(false)
      console.warn('投屏推送失败：', error)
      return false
    }

    if (state.device && state.device.id !== device.id) {
      try {
        await dlnaStop(state.device)
      } catch {
        // 旧设备已不可达时不阻断本次投屏
      }
    }
    try {
      await setPause()
    } catch {
      // 本地暂停失败不影响远端播放
    }

    currentTrackKey = sourceUrl
    setDlnaRemoteActive(true)
    setIsPlay(true)
    setNowPlayTime(0)
    setState({
      device,
      playing: true,
      title,
      artist,
      proxied: !!proxyUrl,
      transportState: 'TRANSITIONING',
      position: 0,
      duration: 0,
    })
    startPolling()
    return true
  })
}

export const toggleDlnaPlay = async(): Promise<void> => {
  const device = state.device
  if (!device) return
  const playing = state.playing
  await serialized(async() => {
    try {
      if (playing) await dlnaPause(device)
      else await dlnaPlay(device)
      setState({ playing: !playing })
      setIsPlay(!playing)
    } catch (error) {
      console.warn('投屏播放控制失败：', error)
    }
  })
}

export const stopDlna = async(): Promise<void> => {
  const device = state.device
  if (!device) return
  sawPlaying = false
  await serialized(async() => {
    try {
      await dlnaStop(device)
      setState({ playing: false, transportState: 'STOPPED' })
      setIsPlay(false)
    } catch (error) {
      console.warn('停止投屏失败：', error)
    }
  })
}

export const disconnectDlna = async(): Promise<void> => {
  const device = state.device
  generation++
  stopPolling()
  sawPlaying = false
  currentTrackKey = ''
  if (device) {
    await serialized(async() => {
      try {
        await dlnaStop(device)
      } catch {
        // 断开时设备可能已经离线
      }
    })
  }
  stopMediaProxy()
  setDlnaRemoteActive(false)
  setIsPlay(false)
  setState({ device: null, playing: false, title: '', artist: '', transportState: '', position: 0, duration: 0, proxied: false })
}

export const setDlnaVolume = (volume: number) => {
  const value = Math.max(0, Math.min(100, Math.round(volume)))
  setState({ volume: value })
  if (state.device) {
    void serialized(async() => {
      try {
        await dlnaSetVolume(state.device!, value)
      } catch (error) {
        console.warn('设置投屏音量失败：', error)
      }
    })
  }
}

/** 远端自然播完后推进队列；投屏态下由遥控层自动把新曲目推送回同一设备 */
const handleRemoteCompleted = async() => {
  const device = state.device
  if (!device) return
  generation++
  sawPlaying = false
  stopPolling()
  setState({ playing: false, transportState: 'STOPPED' })
  try {
    const { playNext } = await import('@/core/player/player')
    await playNext(true)
  } catch (error) {
    console.warn('投屏自动续播失败：', error)
  }
  if (state.device?.id === device.id) startPolling()
}

/** 每两秒同步设备播放状态；切歌时自动重新推送，播完后自动续播 */
const pollOnce = async() => {
  const device = state.device
  if (!device) {
    stopPolling()
    return
  }
  const gen = generation
  try {
    const track = await getCastingTrack()
    if (track && currentTrackKey && track.url !== currentTrackKey) {
      void castToDevice(device)
      return
    }

    const status = await serialized(async() => await dlnaGetPlaybackState(device))
    if (gen !== generation || state.device?.id !== device.id) return

    const playing = status.transportState === 'PLAYING'
    const stopped = status.transportState === 'STOPPED' || status.transportState === 'NO_MEDIA_PRESENT'
    const completed = stopped && sawPlaying
    if (playing) sawPlaying = true
    if (stopped) sawPlaying = false

    const position = status.position ?? 0
    const duration = status.duration ?? 0
    setState({
      playing,
      transportState: status.transportState,
      position,
      duration,
    })
    setNowPlayTime(position)
    if (duration > 0) setMaxplayTime(duration)
    setIsPlay(playing)
    if (completed) void handleRemoteCompleted()
  } catch {
    // 轮询失败只丢弃本轮，下一轮继续重试
  } finally {
    if (state.device && gen === generation) startPolling()
  }
}

const startPolling = () => {
  stopPolling()
  pollTimer = setTimeout(() => { void pollOnce() }, 2000)
}

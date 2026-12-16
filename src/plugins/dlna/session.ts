import { useSyncExternalStore } from 'react'
import TrackPlayer from 'react-native-track-player'
import { setPause } from '@/plugins/player'
import { dlnaSetUrl, dlnaPlay, dlnaPause, dlnaStop, dlnaSetVolume } from './control'
import type { DlnaDevice } from './types'

export interface DlnaSessionState {
  device: DlnaDevice | null
  playing: boolean
  title: string
  artist: string
  volume: number
}

const initialState: DlnaSessionState = {
  device: null,
  playing: false,
  title: '',
  artist: '',
  volume: 50,
}

let state = initialState
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const getSnapshot = (): DlnaSessionState => state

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

/** 推送当前曲目到设备，成功时暂停本地播放 */
export const castToDevice = async(device: DlnaDevice): Promise<boolean> => {
  return serialized(async() => {
    const index = await TrackPlayer.getCurrentTrack()
    const track = index >= 0 ? await TrackPlayer.getTrack(index) : null
    const url = track?.url ? String(track.url) : ''
    if (!url) return false

    const title = track?.title ? String(track.title) : ''
    const artist = track?.artist ? String(track.artist) : ''
    const accepted = await dlnaSetUrl(device, url, title, artist)
    if (!accepted) return false
    const started = await dlnaPlay(device)
    if (!started) return false

    if (state.device && state.device.id !== device.id) await dlnaStop(state.device)
    await setPause()
    setState({ device, playing: true, title, artist })
    return true
  })
}

export const toggleDlnaPlay = async(): Promise<void> => {
  const device = state.device
  if (!device) return
  const playing = state.playing
  await serialized(async() => {
    const success = playing ? await dlnaPause(device) : await dlnaPlay(device)
    if (success) setState({ playing: !playing })
  })
}

export const stopDlna = async(): Promise<void> => {
  const device = state.device
  if (!device) return
  await serialized(async() => {
    if (await dlnaStop(device)) setState({ playing: false })
  })
}

export const disconnectDlna = async(): Promise<void> => {
  const device = state.device
  if (!device) return
  await serialized(async() => { await dlnaStop(device) })
  setState({ device: null, playing: false, title: '', artist: '' })
}

export const setDlnaVolume = (volume: number) => {
  const value = Math.max(0, Math.min(100, Math.round(volume)))
  setState({ volume: value })
  if (state.device) void serialized(async() => { await dlnaSetVolume(state.device!, value) })
}

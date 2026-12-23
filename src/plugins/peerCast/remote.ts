import playerState from '@/store/player/state'
import { setIsPlay } from '@/core/player/playStatus'
import { setNowPlayTime, setMaxplayTime } from '@/core/player/progress'
import { setMusicInfo } from '@/core/player/playInfo'
import { setPause } from '@/plugins/player'
import { castToPeer, fetchPeerStatus, sendRemoteCommand } from './client'
import { getActivePeer } from './session'
import { isPeerCastRemoteActive, setPeerCastRemoteActive } from './remoteFlag'
import type { CastMusicInfo, PairedPeer, RemoteCommand } from './types'

const POLL_INTERVAL_MS = 1000
const MAX_FAIL_COUNT = 3

let pollTimer: ReturnType<typeof setInterval> | null = null
let failCount = 0

/** 把 A 端播放状态回写到本地播放页，使进度条、播放按钮与歌名反映 A 的真实状态 */
const applyStatus = (status: { name: string, singer: string, playing: boolean, progress: number, duration: number }) => {
  setIsPlay(status.playing)
  setNowPlayTime(status.progress)
  if (status.duration > 0) setMaxplayTime(status.duration)
  if (status.name) setMusicInfo({ name: status.name, singer: status.singer })
}

const stopPolling = () => {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = null
}

/** 校验 A 端在线且令牌有效，并同步一次状态 */
const checkPeer = async(peer: PairedPeer): Promise<void> => {
  // 遥控心跳用较短超时，被控端失联时能尽快退出遥控模式
  const status = await fetchPeerStatus(peer, 3000)
  applyStatus(status)
}

/** 开启投送遥控：校验目标在线 → 暂停本地 → 推送当前歌曲 → 进入遥控模式并开始轮询状态 */
export const enterPeerCastRemote = async(peer: PairedPeer): Promise<void> => {
  // 先校验令牌与连通性，失败则抛错由调用方提示，不进入遥控模式
  await checkPeer(peer)

  stopPolling()
  failCount = 0
  try {
    await setPause()
  } catch {
    // 本地暂停失败不阻断远端投送
  }

  // 把 B 当前播放的歌曲投送到 A，由 A 用自身音源解析播放
  const raw = playerState.playMusicInfo.musicInfo
  if (raw) {
    const musicInfo: CastMusicInfo = 'progress' in raw ? raw.metadata.musicInfo : raw
    try {
      await castToPeer(peer, musicInfo)
    } catch {
      // 投歌失败仍保留遥控连接，用户可在 A 端自行播放
    }
  }

  setPeerCastRemoteActive(true)
  setIsPlay(true)
  setNowPlayTime(0)

  pollTimer = setInterval(() => {
    const current = getActivePeer()
    if (!current || !isPeerCastRemoteActive()) {
      stopPolling()
      return
    }
    void checkPeer(current).then(() => {
      failCount = 0
    }).catch(() => {
      failCount++
      // A 端关闭总开关或离线时自动退出遥控模式，避免本地播放器卡在遥控态
      if (failCount >= MAX_FAIL_COUNT) exitPeerCastRemote()
    })
  }, POLL_INTERVAL_MS)
}

/** 关闭投送遥控：停止轮询、恢复本地控制 */
export const exitPeerCastRemote = (): void => {
  stopPolling()
  failCount = 0
  setPeerCastRemoteActive(false)
  setIsPlay(false)
}

/** 发送遥控命令并乐观回写本地状态 */
const sendCommand = async(command: RemoteCommand): Promise<void> => {
  const peer = getActivePeer()
  if (!peer) return
  await sendRemoteCommand(peer, command)
  if (command.action === 'seek' && typeof command.value === 'number') setNowPlayTime(command.value)
}

export const remotePlay = async(): Promise<void> => { await sendCommand({ action: 'play' }) }
export const remotePause = async(): Promise<void> => { await sendCommand({ action: 'pause' }) }
export const remoteTogglePlay = async(): Promise<void> => { await sendCommand({ action: 'togglePlay' }) }
export const remotePlayNext = async(): Promise<void> => { await sendCommand({ action: 'next' }) }
export const remotePlayPrev = async(): Promise<void> => { await sendCommand({ action: 'prev' }) }
export const remoteSeek = async(seconds: number): Promise<void> => { await sendCommand({ action: 'seek', value: seconds }) }

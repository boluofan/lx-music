import { setIsPlay } from '@/core/player/playStatus'
import { setMaxplayTime, setNowPlayTime } from '@/core/player/progress'
import { getCurrentTrack } from '@/plugins/player/playList'
import { dlnaSeek } from './control'
import { castToDevice, getDlnaSessionState, toggleDlnaPlay } from './session'

/** 投屏播放：只在远端处于暂停时恢复 */
export const remotePlay = async(): Promise<void> => {
  if (!getDlnaSessionState().playing) await toggleDlnaPlay()
}

/** 投屏暂停：只在远端处于播放时暂停 */
export const remotePause = async(): Promise<void> => {
  if (getDlnaSessionState().playing) await toggleDlnaPlay()
}

/** 投屏播放/暂停切换 */
export const remoteTogglePlay = async(): Promise<void> => {
  await toggleDlnaPlay()
}

/** 等待队列把当前曲目切换到新地址，避免把旧歌推给设备 */
const waitTrackChanged = async(previousUrl: string): Promise<void> => {
  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    const track = await getCurrentTrack()
    if (track && typeof track.url === 'string' && track.url && track.url !== previousUrl) return
    await new Promise(resolve => { setTimeout(resolve, 100) })
  }
}

/** 先推进本地队列但不让本地出声，再把新曲目推给远端设备 */
const advanceQueue = async(type: 'next' | 'prev', isAutoToggle: boolean): Promise<void> => {
  const device = getDlnaSessionState().device
  if (!device) return
  const before = await getCurrentTrack()
  const previousUrl = before && typeof before.url === 'string' ? before.url : ''
  const player = await import('@/core/player/player')
  if (type === 'next') await player.playNext(isAutoToggle, true)
  else await player.playPrev(isAutoToggle, true)
  await waitTrackChanged(previousUrl)
  await castToDevice(device)
}

export const remotePlayNext = async(isAutoToggle = false): Promise<void> => {
  await advanceQueue('next', isAutoToggle)
}

export const remotePlayPrev = async(isAutoToggle = false): Promise<void> => {
  await advanceQueue('prev', isAutoToggle)
}

/** 拖动进度条时把跳转命令发给渲染设备 */
export const remoteSeek = async(seconds: number, maxTime?: number): Promise<void> => {
  const device = getDlnaSessionState().device
  if (!device) return
  setNowPlayTime(seconds)
  if (maxTime != null) setMaxplayTime(maxTime)
  try {
    await dlnaSeek(device, seconds)
  } catch (error) {
    console.warn('投屏进度跳转失败：', error)
  }
}

/** 把设备轮询到的状态同步到播放页 */
export const syncDlnaProgress = (position: number, duration: number, playing: boolean): void => {
  setNowPlayTime(position)
  if (duration > 0) setMaxplayTime(duration)
  setIsPlay(playing)
}

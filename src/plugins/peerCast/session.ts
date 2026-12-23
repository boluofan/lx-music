import { useSyncExternalStore } from 'react'
import { getActivePeerId, getPairedPeers, saveActivePeerId } from './storage'
import type { PairedPeer } from './types'

/** B 端当前选中的被控设备（投送目标），跨页面与重启存活 */
let activePeer: PairedPeer | null = null
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const getSnapshot = (): PairedPeer | null => activePeer

export const useActivePeer = (): PairedPeer | null => useSyncExternalStore(subscribe, getSnapshot)

export const getActivePeer = (): PairedPeer | null => activePeer

export const setActivePeer = (peer: PairedPeer | null): void => {
  activePeer = peer
  void saveActivePeerId(peer?.deviceId ?? null)
  listeners.forEach(listener => { listener() })
}

/** 被控端地址变化后同步更新当前目标（如换网络后经心跳重新找到设备） */
export const updateActivePeer = (peer: PairedPeer): void => {
  if (!activePeer || activePeer.deviceId !== peer.deviceId) return
  activePeer = peer
  listeners.forEach(listener => { listener() })
}

/** 应用启动时从持久化列表恢复选中的目标设备 */
export const restoreActivePeer = async(): Promise<void> => {
  const id = await getActivePeerId()
  if (!id) return
  const peers = await getPairedPeers()
  const found = peers.find(p => p.deviceId === id) ?? null
  activePeer = found
  if (!found) await saveActivePeerId(null)
  listeners.forEach(listener => { listener() })
}

/** 刷新已配对设备列表后，若当前目标已被移除则同步清空 */
export const syncActivePeer = async(): Promise<void> => {
  if (!activePeer) return
  const peers = await getPairedPeers()
  if (!peers.some(p => p.deviceId === activePeer?.deviceId)) setActivePeer(null)
}

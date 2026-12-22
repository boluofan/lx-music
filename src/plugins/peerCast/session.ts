import { useSyncExternalStore } from 'react'
import { getPairedPeers } from './storage'
import type { PairedPeer } from './types'

/** B 端当前选中的被控设备（投送目标），跨页面存活 */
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
  listeners.forEach(listener => { listener() })
}

/** 刷新已配对设备列表后，若当前目标已被移除则同步清空 */
export const syncActivePeer = async(): Promise<void> => {
  if (!activePeer) return
  const peers = await getPairedPeers()
  if (!peers.some(p => p.deviceId === activePeer?.deviceId)) setActivePeer(null)
}

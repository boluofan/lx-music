import { useSyncExternalStore } from 'react'
import { fetchPeerStatus } from './client'
import { exitPeerCastRemote } from './remote'
import { isPeerCastRemoteActive } from './remoteFlag'
import { getActivePeer, updateActivePeer } from './session'
import { getPairedPeers, savePairedPeers } from './storage'
import type { PairedPeer, PeerDevice } from './types'

export type PeerLinkState = 'online' | 'offline'

/** 探测已配对设备的超时时间：要足够短，换网络后能及时显示未连接 */
const PROBE_TIMEOUT_MS = 3000
/** 心跳检测周期 */
const CHECK_INTERVAL_MS = 3000

const linkStates = new Map<string, PeerLinkState>()
let revision = 0
let snapshot: { revision: number, states: Record<string, PeerLinkState> } = { revision, states: {} }
const listeners = new Set<() => void>()

const emit = () => {
  revision += 1
  snapshot = { revision, states: Object.fromEntries(linkStates) }
  listeners.forEach(listener => { listener() })
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const getSnapshot = () => snapshot

/** 订阅已配对设备的在线状态；revision 变化也用于通知配对地址可能已更新 */
export const usePeerLinks = () => useSyncExternalStore(subscribe, getSnapshot)

export const getPeerLinkState = (deviceId: string): PeerLinkState | undefined => linkStates.get(deviceId)

const setPeerLinkState = (deviceId: string, state: PeerLinkState): boolean => {
  if (linkStates.get(deviceId) === state) return false
  linkStates.set(deviceId, state)
  emit()
  return true
}

const probePeer = async(peer: PairedPeer): Promise<boolean> => {
  try {
    await fetchPeerStatus(peer, PROBE_TIMEOUT_MS)
    return true
  } catch {
    return false
  }
}

let probing = false
const setProbing = (value: boolean): void => { probing = value }

/** 检测所有已配对设备是否仍可达：刷新在线状态，不可达时退出指向它的遥控模式 */
export const refreshPairedLinks = async(): Promise<void> => {
  if (probing) return
  setProbing(true)
  try {
    const peers = await getPairedPeers()
    const validIds = new Set(peers.map(p => p.deviceId))
    let removed = false
    for (const id of [...linkStates.keys()]) {
      if (!validIds.has(id)) {
        linkStates.delete(id)
        removed = true
      }
    }
    if (removed) emit()

    await Promise.all(peers.map(async(peer) => {
      let online = await probePeer(peer)
      if (!online) {
        // 探测期间可能已通过心跳更新了地址（换网络），用最新地址再试一次
        const latest = (await getPairedPeers()).find(p => p.deviceId === peer.deviceId)
        if (latest && (latest.ip !== peer.ip || latest.port !== peer.port)) online = await probePeer(latest)
      }
      setPeerLinkState(peer.deviceId, online ? 'online' : 'offline')
      // 被控端不可达时退出遥控模式，避免播放页仍显示已连接
      if (!online && isPeerCastRemoteActive() && getActivePeer()?.deviceId === peer.deviceId) {
        exitPeerCastRemote()
      }
    }))
  } finally {
    setProbing(false)
  }
}

let monitorTimer: ReturnType<typeof setInterval> | null = null
let monitorRefs = 0

/** 启动已配对设备心跳检测（引用计数）；启动时立即检测一次，返回停止函数 */
export const startPeerLinkMonitor = (): (() => void) => {
  monitorRefs += 1
  if (!monitorTimer) {
    monitorTimer = setInterval(() => { void refreshPairedLinks() }, CHECK_INTERVAL_MS)
  }
  void refreshPairedLinks()
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    monitorRefs = Math.max(0, monitorRefs - 1)
    if (monitorRefs === 0 && monitorTimer) {
      clearInterval(monitorTimer)
      monitorTimer = null
    }
  }
}

/** 收到局域网心跳：若属于已配对设备则视为在线，并在其换网络后自动更新保存的地址与当前目标 */
export const handlePeerBeacon = async(device: Omit<PeerDevice, 'lastSeen'>): Promise<void> => {
  const peers = await getPairedPeers()
  const index = peers.findIndex(p => p.deviceId === device.deviceId)
  if (index < 0) return
  const prev = peers[index]
  const next: PairedPeer = {
    ...prev,
    ip: device.ip,
    port: device.port,
    name: device.name || prev.name,
  }
  const addressChanged = prev.ip !== next.ip || prev.port !== next.port || prev.name !== next.name
  if (addressChanged) {
    peers[index] = next
    await savePairedPeers(peers)
    updateActivePeer(next)
  }
  const stateChanged = setPeerLinkState(device.deviceId, 'online')
  // 地址变化但状态未变时也要通知列表刷新，重新读取配对地址
  if (addressChanged && !stateChanged) emit()
}

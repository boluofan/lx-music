import { useSyncExternalStore } from 'react'
import { subscribePeerCast } from './native'
import { handlePeerBeacon } from './connection'
import type { PeerDevice } from './types'

/** 心跳超过此时长未再收到即视为离线（广播周期 3 秒，留 3 个周期余量） */
const BEACON_TIMEOUT_MS = 10000

let devices = new Map<string, PeerDevice>()
// useSyncExternalStore 要求 getSnapshot 在状态未变时返回同一引用，故缓存快照
let snapshot: PeerDevice[] = []
const listeners = new Set<() => void>()
let unsubscribe: (() => void) | null = null
let pruneTimer: ReturnType<typeof setInterval> | null = null

/** 仅在设备列表内容变化时重建快照并通知订阅者 */
const emit = () => {
  snapshot = [...devices.values()]
  listeners.forEach(listener => { listener() })
}

const getSnapshot = (): PeerDevice[] => snapshot

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** 供 UI 订阅附近设备列表 */
export const usePeerDevices = (): PeerDevice[] => useSyncExternalStore(subscribe, getSnapshot)

export const getPeerDevices = (): PeerDevice[] => getSnapshot()

/** 全局安装一次心跳订阅与超时清理，重复调用无副作用 */
export const installPeerDiscovery = (): void => {
  if (unsubscribe) return
  unsubscribe = subscribePeerCast({
    onRequest: () => {},
    onBeacon: (device) => {
      const prev = devices.get(device.deviceId)
      devices.set(device.deviceId, { ...device, lastSeen: Date.now() })
      // 已配对设备的心跳用于判断在线与更新换网络后的地址
      void handlePeerBeacon(device)
      // 仅刷新在线时间、展示字段未变时不通知，避免每次心跳都触发重渲染
      if (prev && prev.name === device.name && prev.ip === device.ip && prev.port === device.port) return
      emit()
    },
  })
  pruneTimer = setInterval(() => {
    const now = Date.now()
    let changed = false
    for (const [id, device] of devices) {
      if (now - device.lastSeen > BEACON_TIMEOUT_MS) {
        devices.delete(id)
        changed = true
      }
    }
    if (changed) emit()
  }, 3000)
}

/** 清空发现列表（关闭发现开关时调用） */
export const clearPeerDevices = (): void => {
  devices = new Map()
  emit()
}

export const disposePeerDiscovery = (): void => {
  unsubscribe?.()
  unsubscribe = null
  if (pruneTimer) clearInterval(pruneTimer)
  pruneTimer = null
  clearPeerDevices()
}

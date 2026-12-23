import { useSyncExternalStore } from 'react'

let active = false
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const getSnapshot = (): boolean => active

/** 订阅 B 端播放器是否处于设备投送遥控模式 */
export const usePeerCastRemoteActive = (): boolean => useSyncExternalStore(subscribe, getSnapshot)

/** 标记 B 端播放器是否处于设备投送遥控模式，供播放器底层跳过本地出声与状态回写 */
export const setPeerCastRemoteActive = (value: boolean): void => {
  if (active === value) return
  active = value
  listeners.forEach(listener => { listener() })
}

export const isPeerCastRemoteActive = (): boolean => active

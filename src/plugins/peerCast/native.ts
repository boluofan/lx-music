import { NativeEventEmitter, NativeModules } from 'react-native'
import type { PeerDevice } from './types'

interface PeerCastNativeModule {
  setIdentity: (deviceId: string, name: string) => void
  startServer: () => Promise<{ ip: string, port: number, address: string }>
  stopServer: () => Promise<void>
  respond: (requestId: string, status: number, json: string) => void
  setBroadcastEnabled: (enabled: boolean) => void
  setDiscoveryEnabled: (enabled: boolean) => void
  getLocalIp: () => Promise<string>
  addListener: (eventName: string) => void
  removeListeners: (count: number) => void
}

const PeerCastModule = NativeModules.PeerCastModule as PeerCastNativeModule | undefined

export interface PeerCastRequest {
  requestId: string
  method: string
  path: string
  body: string
  auth: string
}

/** 订阅原生事件：HTTP 请求与设备心跳 */
export const subscribePeerCast = (handlers: {
  onRequest: (request: PeerCastRequest) => void
  onBeacon: (device: Omit<PeerDevice, 'lastSeen'>) => void
}): (() => void) => {
  if (!PeerCastModule) return () => {}
  // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
  const emitter = new NativeEventEmitter(PeerCastModule)
  const subs = [
    emitter.addListener('peer-cast-request', (e: PeerCastRequest) => { handlers.onRequest(e) }),
    emitter.addListener('peer-cast-beacon', (e: Omit<PeerDevice, 'lastSeen'>) => { handlers.onBeacon(e) }),
  ]
  return () => { for (const sub of subs) sub.remove() }
}

export const setNativeIdentity = (deviceId: string, name: string): void => {
  PeerCastModule?.setIdentity(deviceId, name)
}

export const startNativeServer = async(): Promise<{ ip: string, port: number, address: string } | null> => {
  if (!PeerCastModule) return null
  try {
    return await PeerCastModule.startServer()
  } catch {
    return null
  }
}

export const stopNativeServer = async(): Promise<void> => {
  await PeerCastModule?.stopServer()
}

export const respondNative = (requestId: string, status: number, body: unknown): void => {
  PeerCastModule?.respond(requestId, status, JSON.stringify(body))
}

export const setNativeBroadcast = (enabled: boolean): void => {
  PeerCastModule?.setBroadcastEnabled(enabled)
}

export const setNativeDiscovery = (enabled: boolean): void => {
  PeerCastModule?.setDiscoveryEnabled(enabled)
}

export const getNativeLocalIp = async(): Promise<string | null> => {
  if (!PeerCastModule) return null
  try {
    return await PeerCastModule.getLocalIp()
  } catch {
    return null
  }
}

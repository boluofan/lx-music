import { getIdentity, addPairedPeer, removePairedPeer } from './storage'
import { log } from '@/utils/log'
import type { CastMusicInfo, PairedPeer, PeerConfigPayload, PeerConfigSection, PeerDevice, PeerPlaybackStatus, RemoteCommand } from './types'

const request = async<T>(address: string, path: string, options: {
  method?: string
  body?: unknown
  token?: string
  timeoutMs?: number
} = {}): Promise<T> => {
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, options.timeoutMs ?? 6000)
  try {
    const headers: Record<string, string> = {}
    if (options.body != null) headers['Content-Type'] = 'application/json'
    if (options.token) headers.Authorization = `Bearer ${options.token}`
    const resp = await fetch(`${address}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body != null ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    })
    const json = await resp.json() as T & { ok?: boolean, msg?: string }
    if (!resp.ok || (json && json.ok === false)) throw new Error(json?.msg ?? `请求失败(${resp.status})`)
    return json
  } finally {
    clearTimeout(timer)
  }
}

const addressOf = (device: { ip: string, port: number }) => `http://${device.ip}:${device.port}`

/** 探测某个地址是否运行本应用，返回设备信息 */
export const probePeer = async(address: string): Promise<{ deviceId: string, name: string }> => {
  const result = await request<{ deviceId: string, name: string }>(address.replace(/\/$/, ''), '/')
  if (!result.deviceId) throw new Error('不是本应用设备')
  return result
}

/** 向 A 端发起配对：提交 A 显示的配对码，成功后保存令牌与设备信息 */
export const pairWithDevice = async(device: Pick<PeerDevice, 'ip' | 'port' | 'name'>, code: string): Promise<PairedPeer> => {
  const identity = await getIdentity()
  const result = await request<{ token: string, deviceId: string }>(addressOf(device), '/api/pair', {
    method: 'POST',
    body: { code, deviceId: identity.deviceId, name: identity.name },
  })
  const paired: PairedPeer = {
    deviceId: result.deviceId,
    name: device.name || '未知设备',
    ip: device.ip,
    port: device.port,
    token: result.token,
    pairedAt: Date.now(),
  }
  await addPairedPeer(paired)
  return paired
}

/** 把当前播放歌曲投送到已配对的 A 端 */
export const castToPeer = async(peer: PairedPeer, musicInfo: CastMusicInfo): Promise<void> => {
  await request(addressOf(peer), '/api/cast', {
    method: 'POST',
    token: peer.token,
    body: { musicInfo },
  })
}

/** 向 A 端发送遥控命令 */
export const sendRemoteCommand = async(peer: PairedPeer, command: RemoteCommand): Promise<void> => {
  await request(addressOf(peer), '/api/control', {
    method: 'POST',
    token: peer.token,
    body: { command },
  })
}

/** 把本机应用配置推送到已配对的 A 端 */
export const pushPeerConfig = async(peer: PairedPeer, config: PeerConfigPayload): Promise<{ applied: PeerConfigSection[] }> => {
  const result = await request<{ applied?: PeerConfigSection[] }>(addressOf(peer), '/api/config', {
    method: 'POST',
    token: peer.token,
    body: { config },
    // 服务端应用配置后立即返回，耗时校验在 A 端后台执行；音源脚本较大时多留余量
    timeoutMs: 20000,
  })
  return { applied: result.applied ?? [] }
}

/** 查询 A 端当前播放状态 */
export const fetchPeerStatus = async(peer: PairedPeer, timeoutMs = 6000): Promise<PeerPlaybackStatus> => {
  const result = await request<{ status: PeerPlaybackStatus }>(addressOf(peer), '/api/status', { token: peer.token, timeoutMs })
  return result.status
}

/** 解除与 A 端的配对（先通知 A 端撤销令牌，再删本地记录） */
export const unpairPeer = async(peer: PairedPeer): Promise<void> => {
  try {
    await request(addressOf(peer), '/api/unpair', { method: 'POST', token: peer.token })
  } catch (err: any) {
    log.warn('远端解除配对失败，仅清理本地记录：', err?.message ?? String(err))
  }
  await removePairedPeer(peer.deviceId)
}

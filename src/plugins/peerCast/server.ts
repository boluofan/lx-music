import { subscribePeerCast, respondNative, setNativeBroadcast, setNativeDiscovery, setNativeIdentity, startNativeServer, stopNativeServer } from './native'
import { installPeerDiscovery, clearPeerDevices } from './discovery'
import { addAuthorizedPeer, clearPairCode, getAuthorizedPeers, getIdentity, getPairCode, getSettings, removeAuthorizedPeer, rotatePairCode, saveSettings } from './storage'
import { castMusic, getPlaybackStatus, runRemoteCommand } from './playback'
import { restoreActivePeer } from './session'
import { applyConfigPayload } from './configPush'
import { refreshPairedLinks } from './connection'
import { log } from '@/utils/log'
import { toast } from '@/utils/tools'
import type { CastMusicInfo, PeerCastSettings, PeerConfigPayload, RemoteCommand } from './types'

const ok = (extra: Record<string, unknown> = {}) => ({ ok: true, ...extra })
const fail = (msg: string, status = 400) => ({ ok: false, msg, status })

const parseBody = (body: string): Record<string, any> => {
  try {
    return JSON.parse(body) as Record<string, any>
  } catch {
    return {}
  }
}

/** 校验 Authorization 头中的令牌，返回对应的授权设备 */
const verifyAuth = async(auth: string) => {
  const token = auth.replace(/^Bearer\s+/i, '').trim()
  if (!token) return null
  const peers = await getAuthorizedPeers()
  return peers.find(p => p.token === token) ?? null
}

let installed = false
let currentSettings: PeerCastSettings = { serverEnabled: false, pairingEnabled: true, discoveryEnabled: false }
/** 当前常驻服务的局域网地址（含实际绑定端口），供 A 端展示给 B 端手动输入 */
let serverAddress: string | null = null

/** 处理 A 端收到的 HTTP 请求 */
const handleRequest = async(request: { requestId: string, method: string, path: string, body: string, auth: string }): Promise<void> => {
  const { requestId, method, path, body, auth } = request
  const data = parseBody(body)

  // 总开关关闭时拒绝一切请求，已配对设备也无法再控制 A
  if (!currentSettings.serverEnabled) {
    respondNative(requestId, 403, fail('设备投送未开启', 403))
    return
  }

  try {
    // 探测本机信息：无需授权，用于手动添加设备时确认地址可达
    if (method === 'GET' && path === '/') {
      const identity = await getIdentity()
      respondNative(requestId, 200, ok({ deviceId: identity.deviceId, name: identity.name }))
      return
    }

    // 配对：校验 A 端显示的配对码（一次性使用，60 秒有效期内自动换新），签发令牌并保存授权
    if (method === 'POST' && path === '/api/pair') {
      // 关闭新设备配对后隐藏配对码并拒绝新配对，已配对设备的令牌继续有效
      if (!currentSettings.pairingEnabled) {
        respondNative(requestId, 403, fail('已关闭新设备配对', 403))
        return
      }
      const code = typeof data.code === 'string' ? data.code.trim() : ''
      const deviceId = typeof data.deviceId === 'string' ? data.deviceId.trim() : ''
      const name = typeof data.name === 'string' ? data.name.trim() : ''
      const expected = await getPairCode()
      if (!code || code !== expected) {
        respondNative(requestId, 403, fail('配对码不正确', 403))
        return
      }
      if (!deviceId) {
        respondNative(requestId, 400, fail('缺少设备标识'))
        return
      }
      // 禁止本机与自己配对
      const identity = await getIdentity()
      if (deviceId === identity.deviceId) {
        respondNative(requestId, 400, fail('不能与本设备配对', 400))
        return
      }
      const token = `tk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`
      await addAuthorizedPeer({ deviceId, name: name || '未知设备', token, pairedAt: Date.now() })
      // 配对码一次性使用：任一台设备配对成功后立即清空旧码并换新，其他设备需用 A 端显示的新配对码
      await rotatePairCode()
      respondNative(requestId, 200, ok({ token, deviceId }))
      return
    }

    // 以下接口均需配对令牌
    const authorized = await verifyAuth(auth)
    if (!authorized) {
      respondNative(requestId, 401, fail('未配对或令牌失效', 401))
      return
    }

    if (method === 'POST' && path === '/api/cast') {
      const musicInfo = data.musicInfo as CastMusicInfo | undefined
      if (!musicInfo) {
        respondNative(requestId, 400, fail('缺少歌曲信息'))
        return
      }
      const success = await castMusic(musicInfo)
      respondNative(requestId, success ? 200 : 400, success ? ok() : fail('歌曲信息不完整'))
      return
    }

    if (method === 'POST' && path === '/api/control') {
      const command = data.command as RemoteCommand | undefined
      if (!command?.action) {
        respondNative(requestId, 400, fail('缺少控制命令'))
        return
      }
      await runRemoteCommand(command)
      respondNative(requestId, 200, ok())
      return
    }

    // 接收 B 端推送的应用配置（在线音源、lxserver 接口配置、同步配置）
    if (method === 'POST' && path === '/api/config') {
      const config = data.config as PeerConfigPayload | undefined
      if (!config || typeof config !== 'object') {
        respondNative(requestId, 400, fail('缺少配置内容'))
        return
      }
      const { applied } = await applyConfigPayload(config)
      respondNative(requestId, 200, ok({ applied }))
      toast(global.i18n.t('peer_cast_config_received', { name: authorized.name }))
      return
    }

    if (method === 'GET' && path === '/api/status') {
      respondNative(requestId, 200, ok({ status: getPlaybackStatus() }))
      return
    }

    if (method === 'POST' && path === '/api/unpair') {
      await removeAuthorizedPeer(authorized.deviceId)
      respondNative(requestId, 200, ok())
      return
    }

    respondNative(requestId, 404, fail('not found', 404))
  } catch (err: any) {
    const message: string = typeof err?.message === 'string' ? String(err.message) : '处理失败'
    log.error('设备投送请求处理失败：', message)
    respondNative(requestId, 500, fail(message, 500))
  }
}

/** 全局安装一次请求订阅（心跳订阅由 discovery 模块负责） */
export const installPeerCastServer = (): void => {
  if (installed) return
  installed = true
  installPeerDiscovery()
  subscribePeerCast({
    onRequest: (request) => { void handleRequest(request) },
    onBeacon: () => {},
  })
}

export const getCurrentPeerCastSettings = (): PeerCastSettings => currentSettings

/** 更新内存中的当前设置：统一经此写入，避免异步流程中直接重赋值触发竞态告警 */
const setCurrentSettings = (settings: PeerCastSettings): void => {
  currentSettings = settings
}

/** 应用当前设置：启停常驻服务、广播心跳、设备发现，并持久化 */
export const applyPeerCastSettings = async(settings: PeerCastSettings): Promise<void> => {
  installPeerCastServer()
  const identity = await getIdentity()
  setNativeIdentity(identity.deviceId, identity.name)

  const prev = getCurrentPeerCastSettings()
  const wasServerEnabled = prev.serverEnabled
  const wasPairingEnabled = prev.pairingEnabled
  if (settings.serverEnabled) {
    const info = await startNativeServer()
    if (!info) {
      const safe = { ...settings, serverEnabled: false }
      setCurrentSettings(safe)
      await saveSettings(safe)
      throw new Error('无法启动局域网服务')
    }
    // 端口确定后重新设置身份，让心跳携带正确端口
    setNativeIdentity(identity.deviceId, identity.name)
    serverAddress = info.address
    // 先更新内存开关再处理配对码与广播，避免请求先到却被旧状态拦下或用到旧码
    setCurrentSettings(settings)
    if (settings.pairingEnabled) {
      // 首次开启服务或从「关闭配对」恢复时生成新配对码；仅修改其他设置时不轮换
      if (!wasServerEnabled || !wasPairingEnabled) await rotatePairCode()
      setNativeBroadcast(true)
    } else {
      // 关闭新设备配对：隐藏并清空配对码、停止广播，但保留常驻服务供已配对设备控制
      await clearPairCode()
      setNativeBroadcast(false)
    }
  } else {
    // 先关总开关与广播，再停服务，确保已配对设备立即失联
    setCurrentSettings(settings)
    setNativeBroadcast(false)
    await stopNativeServer()
    serverAddress = null
    // 关闭总开关时清空配对码，禁止继续配对
    await clearPairCode()
  }

  if (settings.discoveryEnabled) {
    setNativeDiscovery(true)
  } else {
    setNativeDiscovery(false)
    clearPeerDevices()
  }

  await saveSettings(settings)
}

/** 应用启动时按持久化设置恢复服务 */
export const initPeerCast = async(): Promise<void> => {
  const settings = await getSettings()
  await applyPeerCastSettings(settings)
  await restoreActivePeer()
  // 应用启动首次检测已配对设备是否仍可连接，避免换网络后仍显示已连接
  void refreshPairedLinks()
}

/** 获取当前常驻服务的局域网地址（含实际端口），未开启时为 null */
export const getServerAddress = (): string | null => serverAddress

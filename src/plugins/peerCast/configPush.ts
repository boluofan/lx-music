import { storageDataPrefix } from '@/config/constant'
import { getData } from '@/plugins/storage'
import { updateSetting } from '@/core/common'
import { setApiSource } from '@/core/apiSource'
import { verifyLxServer, setVerifiedUsername, getLxServerVerifiedKey } from '@/core/lxserver'
import { connectServer, disconnectServer } from '@/plugins/sync'
import { addSyncHostHistory, getSyncHost, getSyncHostHistory, setSyncAuthKey, setSyncHost } from '@/plugins/sync/data'
import { importUserApi, removeUserApi } from '@/core/userApi'
import { getUserApiList, getUserApiScript } from '@/utils/data'
import settingState from '@/store/setting/state'
import { log } from '@/utils/log'
import type { PeerConfigPayload, PeerConfigSection, PeerConfigSectionState, PeerConfigSelection, PeerConfigSnapshot, PeerCustomSource, PeerCustomSourceMeta } from './types'

/** 单个音源脚本大小上限（与自定义源导入限制一致） */
const MAX_SOURCE_SCRIPT_SIZE = 9_000_000
/** 单次推送所有音源脚本总大小上限（按字符计，给原生请求体 40MB 留足 UTF-8 余量） */
const MAX_PUSH_SOURCES_SIZE = 12_000_000

/** 生成非音源配置项的展示文案 key */
export const getConfigSectionLabelKey = (key: 'lxserver' | 'sync'): 'peer_cast_config_lxserver' | 'peer_cast_config_sync' => {
  return key === 'lxserver' ? 'peer_cast_config_lxserver' : 'peer_cast_config_sync'
}

/** 读取当前应用可推送的配置快照（用于 B 端弹窗展示与组装推送内容） */
export const getConfigSnapshot = async(): Promise<PeerConfigSnapshot> => {
  const setting = settingState.setting
  const activeApiSource = setting['common.apiSource'] ?? ''
  const syncHost = await getSyncHost()
  const hostHistory = await getSyncHostHistory()
  const authKeys = await getData<Record<string, LX.Sync.KeyInfo>>(storageDataPrefix.syncAuthKey) ?? {}
  const userApiList = await getUserApiList()
  const sources: PeerCustomSourceMeta[] = userApiList.map(api => ({
    id: api.id,
    name: api.name || api.id,
    version: api.version || '',
    importUrl: api.importUrl,
    active: api.id === activeApiSource,
  }))
  return {
    sources,
    lxserver: {
      address: (setting['lxserver.address'] ?? '').trim().replace(/\/+$/, ''),
      token: (setting['lxserver.token'] ?? '').trim(),
      active: activeApiSource === 'lxserver',
    },
    sync: {
      enable: !!setting['sync.enable'],
      host: syncHost,
      hostHistory: [...hostHistory],
      authKeys: { ...authKeys },
    },
  }
}

/** 非音源配置项的可用性与摘要 */
export const getConfigSections = (snapshot: PeerConfigSnapshot): PeerConfigSectionState[] => {
  const lxserver = snapshot.lxserver
  const sync = snapshot.sync
  return [
    {
      key: 'lxserver',
      available: !!lxserver.address && !!lxserver.token,
      detail: lxserver.address,
    },
    {
      key: 'sync',
      available: !!sync.host,
      detail: sync.host,
    },
  ]
}

/** 按勾选结果组装推送内容；只包含勾选且有效的项 */
export const buildConfigPayload = async(selection: PeerConfigSelection): Promise<PeerConfigPayload> => {
  const snapshot = await getConfigSnapshot()
  const setting = settingState.setting
  const payload: PeerConfigPayload = {}

  if (selection.sourceIds.length) {
    const selectedIds = new Set(selection.sourceIds)
    const sources: PeerCustomSource[] = []
    let totalSize = 0
    for (const meta of snapshot.sources) {
      if (!selectedIds.has(meta.id)) continue
      const script = await getUserApiScript(meta.id)
      if (!script) continue
      totalSize += script.length
      if (script.length > MAX_SOURCE_SCRIPT_SIZE) throw new Error(global.i18n.t('peer_cast_config_source_too_large', { name: meta.name }))
      if (totalSize > MAX_PUSH_SOURCES_SIZE) throw new Error(global.i18n.t('peer_cast_config_too_large'))
      sources.push({
        name: meta.name,
        script,
        active: setting['common.apiSource'] === meta.id,
        ...(meta.importUrl ? { importUrl: meta.importUrl } : {}),
      })
    }
    if (sources.length) payload.sources = sources
  }

  if (selection.lxserver && snapshot.lxserver.address && snapshot.lxserver.token) {
    payload.lxserver = {
      address: snapshot.lxserver.address,
      token: snapshot.lxserver.token,
      active: setting['common.apiSource'] === 'lxserver',
    }
  }

  if (selection.sync && snapshot.sync.host) {
    payload.sync = {
      enable: snapshot.sync.enable,
      host: snapshot.sync.host,
      hostHistory: [...snapshot.sync.hostHistory],
      authKeys: { ...snapshot.sync.authKeys },
    }
  }

  if (!payload.sources && !payload.lxserver && !payload.sync) {
    throw new Error(global.i18n.t('peer_cast_config_empty_selected'))
  }
  if (JSON.stringify(payload).length > MAX_PUSH_SOURCES_SIZE) {
    throw new Error(global.i18n.t('peer_cast_config_too_large'))
  }
  return payload
}

/** 校验推送内容，返回清理后的配置；不合法时抛出错误 */
const validatePayload = (payload: PeerConfigPayload): PeerConfigPayload => {
  if (!payload || typeof payload !== 'object') throw new Error('配置内容无效')
  const result: PeerConfigPayload = {}

  if (payload.sources !== undefined) {
    if (!Array.isArray(payload.sources) || !payload.sources.length) throw new Error('音源配置无效')
    const sources: PeerCustomSource[] = []
    let totalSize = 0
    for (const raw of payload.sources) {
      const script = typeof raw?.script === 'string' ? raw.script : ''
      if (!script) throw new Error('音源脚本内容为空')
      if (script.length > MAX_SOURCE_SCRIPT_SIZE) throw new Error('音源脚本过大')
      if (!/^\/\*[\S|\s]+?\*\//.test(script)) throw new Error('音源脚本格式不正确')
      totalSize += script.length
      if (totalSize > MAX_PUSH_SOURCES_SIZE) throw new Error('推送的音源脚本总大小超出限制')
      const name = typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim() : '未知音源'
      const importUrl = typeof raw?.importUrl === 'string' && /^https?:\/\//i.test(raw.importUrl.trim())
        ? raw.importUrl.trim()
        : undefined
      sources.push({
        name,
        script,
        active: !!raw?.active,
        ...(importUrl ? { importUrl } : {}),
      })
    }
    result.sources = sources
  }

  if (payload.lxserver !== undefined) {
    const address = typeof payload.lxserver?.address === 'string' ? payload.lxserver.address.trim().replace(/\/+$/, '') : ''
    const token = typeof payload.lxserver?.token === 'string' ? payload.lxserver.token.trim() : ''
    if (!address || !token) throw new Error('lxserver 配置不完整')
    if (!/^https?:\/\//i.test(address)) throw new Error('lxserver 地址格式不正确')
    result.lxserver = { address, token, active: !!payload.lxserver.active }
  }

  if (payload.sync !== undefined) {
    const raw = payload.sync ?? {}
    const host = typeof raw.host === 'string' ? raw.host.trim() : ''
    if (!host) throw new Error('同步配置缺少服务器地址')
    if (!/^https?:\/\//i.test(host)) throw new Error('同步服务器地址格式不正确')
    const authKeys: Record<string, LX.Sync.KeyInfo> = {}
    if (raw.authKeys && typeof raw.authKeys === 'object') {
      for (const [serverId, info] of Object.entries(raw.authKeys)) {
        if (!info || typeof info !== 'object') continue
        if (typeof info.clientId !== 'string' || typeof info.key !== 'string') continue
        if (!info.clientId || !info.key) continue
        authKeys[serverId] = {
          clientId: info.clientId,
          key: info.key,
          serverName: typeof info.serverName === 'string' ? info.serverName : '',
        }
      }
    }
    const hostHistory = Array.isArray(raw.hostHistory)
      ? raw.hostHistory.filter((item): item is string => typeof item === 'string' && /^https?:\/\//i.test(item))
      : []
    result.sync = {
      enable: !!raw.enable,
      host,
      hostHistory,
      authKeys,
    }
  }

  if (!result.sources && !result.lxserver && !result.sync) throw new Error('没有可应用的配置')
  return result
}

/** 找到 A 端已存在的同名/同地址音源，便于覆盖更新而不是重复添加 */
const findExistingSource = (list: LX.UserApi.UserApiInfo[], source: PeerCustomSource) => {
  if (source.importUrl) {
    const byUrl = list.find(api => api.importUrl === source.importUrl)
    if (byUrl) return byUrl
    return list.find(api => api.name === source.name && !api.importUrl)
  }
  return list.find(api => api.name === source.name)
}

/** A 端应用 B 端推送过来的配置；耗时的网络校验与同步重连放到后台执行，避免阻塞推送响应 */
export const applyConfigPayload = async(payload: PeerConfigPayload): Promise<{ applied: PeerConfigSection[] }> => {
  const config = validatePayload(payload)
  const applied: PeerConfigSection[] = []

  // 先应用 lxserver 配置，再切换音源，保证切到 lxserver 时有可用配置
  if (config.lxserver) {
    const { address, token, active } = config.lxserver
    updateSetting({
      'lxserver.address': address,
      'lxserver.token': token,
      // 校验标识等 A 端自行校验通过后再写入
      'lxserver.verifiedKey': '',
    })
    setVerifiedUsername(null)
    // 后台校验：默认超时 10 秒，不能阻塞投送服务的响应
    void verifyLxServer(address, token).then(result => {
      // 配置在等待校验期间被再次推送修改时丢弃旧结果
      if (settingState.setting['lxserver.address'] !== address || settingState.setting['lxserver.token'] !== token) return
      setVerifiedUsername(result.username, address, token)
      updateSetting({ 'lxserver.verifiedKey': getLxServerVerifiedKey(address, token) })
    }).catch((err: any) => {
      log.warn('推送的 lxserver 配置校验失败：', err?.message ?? String(err))
    })
    if (active) setApiSource('lxserver')
    applied.push('lxserver')
  }

  if (config.sync) {
    const { enable, host, hostHistory, authKeys } = config.sync
    updateSetting({ 'sync.enable': enable })
    await setSyncHost(host)
    if (hostHistory.length) {
      for (const item of hostHistory) await addSyncHostHistory(item)
    }
    await addSyncHostHistory(host)
    for (const [serverId, info] of Object.entries(authKeys)) {
      await setSyncAuthKey(serverId, info)
    }
    // 后台重连，避免网络握手阻塞推送响应
    if (enable) {
      void connectServer(host).catch((err: any) => {
        log.warn('按推送的同步配置连接失败：', err?.message ?? String(err))
      })
    } else {
      void disconnectServer().catch((err: any) => {
        log.warn('断开同步连接失败：', err?.message ?? String(err))
      })
    }
    applied.push('sync')
  }

  if (config.sources) {
    for (const source of config.sources) {
      const list = await getUserApiList()
      const existing = findExistingSource(list, source)
      const wasActive = !!existing && settingState.setting['common.apiSource'] === existing.id
      if (existing) await removeUserApi([existing.id])
      const info = await importUserApi(source.script, source.importUrl)
      // B 端当前使用该音源，或 A 端原本正在使用被覆盖的同款音源时，切换到新导入的 id
      if (source.active === true || wasActive) setApiSource(info.id)
    }
    applied.push('sources')
  }

  return { applied }
}

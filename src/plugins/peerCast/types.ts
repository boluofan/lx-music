/** 设备投送模块类型定义 */

/** 局域网发现到的设备（广播心跳携带，仅表示在线，未建立配对） */
export interface PeerDevice {
  deviceId: string
  name: string
  ip: string
  port: number
  lastSeen: number
}

/** 已配对设备（B 端保存的被控端 A 信息） */
export interface PairedPeer {
  deviceId: string
  name: string
  ip: string
  port: number
  /** 配对时 A 端签发的令牌，后续请求带在 Authorization 头 */
  token: string
  pairedAt: number
}

/** A 端授权列表中的控制端 B */
export interface AuthorizedPeer {
  deviceId: string
  name: string
  token: string
  pairedAt: number
}

/** 本机持久身份 */
export interface PeerIdentity {
  deviceId: string
  name: string
}

/** A 端开关配置 */
export interface PeerCastSettings {
  /** 允许被控制总开关：开启后常驻 HTTP 服务，已配对设备可控制本机 */
  serverEnabled: boolean
  /** 允许新设备配对：开启后显示配对码并广播心跳；关闭后隐藏配对码且不再被发现，已配对设备仍可控制 */
  pairingEnabled: boolean
  /** 是否主动发现局域网内其他设备 */
  discoveryEnabled: boolean
}

/** 投送的歌曲信息：复用应用内部新格式音乐信息，交给 A 端自主解析播放 */
export type CastMusicInfo = LX.Music.MusicInfo

/** 遥控命令 */
export type RemoteAction = 'play' | 'pause' | 'togglePlay' | 'next' | 'prev' | 'seek' | 'volume'

export interface RemoteCommand {
  action: RemoteAction
  /** seek 为秒数，volume 为 0~1 */
  value?: number
}

/** A 端当前播放状态（供 B 端展示） */
export interface PeerPlaybackStatus {
  name: string
  singer: string
  playing: boolean
  progress: number
  duration: number
}

/** 可推送的配置项标识 */
export type PeerConfigSection = 'sources' | 'lxserver' | 'sync'

/** 自定义音源（含在线导入地址与脚本内容） */
export interface PeerCustomSource {
  name: string
  /** 在线导入时的来源地址；本地 JS 导入没有地址 */
  importUrl?: string
  /** 音源脚本内容，A 端直接导入，避免二次下载超时 */
  script: string
  /** B 端当前是否正在使用该音源 */
  active?: boolean
}

/** lxserver 接口配置 */
export interface PeerLxServerConfig {
  address: string
  token: string
  /** B 端当前是否正在使用 lxserver 音源 */
  active?: boolean
}

/** 数据同步配置 */
export interface PeerSyncConfig {
  /** 同步总开关 */
  enable: boolean
  /** 当前同步服务地址 */
  host: string
  /** 同步历史地址 */
  hostHistory: string[]
  /** 已保存的同步鉴权信息（按服务端标识索引） */
  authKeys: Record<string, LX.Sync.KeyInfo>
}

/** B 端推送到 A 端的应用配置（只包含勾选的项） */
export interface PeerConfigPayload {
  /** 勾选推送的自定义音源 */
  sources?: PeerCustomSource[]
  lxserver?: PeerLxServerConfig
  sync?: PeerSyncConfig
}

/** 弹窗展示的自定义音源摘要 */
export interface PeerCustomSourceMeta {
  id: string
  name: string
  version: string
  importUrl?: string
  active: boolean
}

/** 非音源配置项的展示状态 */
export interface PeerConfigSectionState {
  key: 'lxserver' | 'sync'
  available: boolean
  /** 当前配置的简要描述 */
  detail: string
}

/** 当前应用可推送的配置汇总 */
export interface PeerConfigSnapshot {
  sources: PeerCustomSourceMeta[]
  lxserver: {
    address: string
    token: string
    active: boolean
  }
  sync: PeerSyncConfig
}

/** 配置推送弹窗的勾选结果 */
export interface PeerConfigSelection {
  sourceIds: string[]
  lxserver: boolean
  sync: boolean
}

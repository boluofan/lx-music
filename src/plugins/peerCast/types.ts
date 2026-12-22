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
  /** 是否允许被局域网内其他设备发现并投送（开启后会常驻 HTTP 服务并广播心跳） */
  serverEnabled: boolean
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

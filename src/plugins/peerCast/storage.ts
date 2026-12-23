import AsyncStorage from '@react-native-async-storage/async-storage'
import type { AuthorizedPeer, PairedPeer, PeerCastSettings, PeerIdentity } from './types'

const KEY_IDENTITY = '@peer_cast_identity'
const KEY_PAIRED = '@peer_cast_paired'
const KEY_ACTIVE_PEER = '@peer_cast_active_peer'
const KEY_AUTHORIZED = '@peer_cast_authorized'
const KEY_SETTINGS = '@peer_cast_settings'
const KEY_PAIR_CODE = '@peer_cast_pair_code'

const defaultSettings: PeerCastSettings = {
  serverEnabled: false,
  pairingEnabled: true,
  discoveryEnabled: false,
}

const readJson = async<T>(key: string, fallback: T): Promise<T> => {
  try {
    const raw = await AsyncStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

const writeJson = async(key: string, value: unknown): Promise<void> => {
  await AsyncStorage.setItem(key, JSON.stringify(value))
}

const randomHex = (len: number): string => {
  const chars = '0123456789abcdef'
  let out = ''
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * 16)]
  return out
}

/** 生成 6 位数字配对码 */
const generatePairCode = (): string => {
  return String(Math.floor(100000 + Math.random() * 900000))
}

/** 配对码有效期（毫秒），超时自动换新 */
const PAIR_CODE_TTL_MS = 60_000

interface PairCodeRecord {
  code: string
  updatedAt: number
}

/** 读取本机身份，不存在时生成并持久化；默认名带设备短码便于区分多台设备 */
export const getIdentity = async(): Promise<PeerIdentity> => {
  let identity = await readJson<PeerIdentity | null>(KEY_IDENTITY, null)
  if (!identity?.deviceId) {
    const deviceId = `lx_${randomHex(8)}_${randomHex(8)}`
    identity = {
      deviceId,
      name: `LX Music ${deviceId.slice(3, 7).toUpperCase()}`,
    }
    await writeJson(KEY_IDENTITY, identity)
  } else if (identity.name === 'LX Music') {
    // 兼容旧版本生成的无后缀默认名，补上短码以便区分
    identity = { ...identity, name: `LX Music ${identity.deviceId.slice(3, 7).toUpperCase()}` }
    await writeJson(KEY_IDENTITY, identity)
  }
  return identity
}

export const setIdentityName = async(name: string): Promise<void> => {
  const identity = await getIdentity()
  await writeJson(KEY_IDENTITY, { ...identity, name })
}

/** 读取/保存 A 端开关配置 */
export const getSettings = async(): Promise<PeerCastSettings> => {
  return { ...defaultSettings, ...(await readJson<Partial<PeerCastSettings>>(KEY_SETTINGS, {})) }
}

export const saveSettings = async(settings: PeerCastSettings): Promise<void> => {
  await writeJson(KEY_SETTINGS, settings)
}

/** B 端已配对设备列表 */
export const getPairedPeers = async(): Promise<PairedPeer[]> => {
  return readJson<PairedPeer[]>(KEY_PAIRED, [])
}

export const savePairedPeers = async(peers: PairedPeer[]): Promise<void> => {
  await writeJson(KEY_PAIRED, peers)
}

export const addPairedPeer = async(peer: PairedPeer): Promise<void> => {
  const peers = await getPairedPeers()
  const next = peers.filter(p => p.deviceId !== peer.deviceId)
  next.push(peer)
  await savePairedPeers(next)
}

export const removePairedPeer = async(deviceId: string): Promise<void> => {
  await savePairedPeers((await getPairedPeers()).filter(p => p.deviceId !== deviceId))
}

/** B 端当前选中的控制目标 deviceId（跨启动持久化） */
export const getActivePeerId = async(): Promise<string | null> => {
  return AsyncStorage.getItem(KEY_ACTIVE_PEER)
}

export const saveActivePeerId = async(deviceId: string | null): Promise<void> => {
  if (deviceId) await AsyncStorage.setItem(KEY_ACTIVE_PEER, deviceId)
  else await AsyncStorage.removeItem(KEY_ACTIVE_PEER)
}

/** A 端已授权的控制端列表 */
export const getAuthorizedPeers = async(): Promise<AuthorizedPeer[]> => {
  return readJson<AuthorizedPeer[]>(KEY_AUTHORIZED, [])
}

export const saveAuthorizedPeers = async(peers: AuthorizedPeer[]): Promise<void> => {
  await writeJson(KEY_AUTHORIZED, peers)
}

export const addAuthorizedPeer = async(peer: AuthorizedPeer): Promise<void> => {
  const peers = await getAuthorizedPeers()
  const next = peers.filter(p => p.deviceId !== peer.deviceId)
  next.push(peer)
  await saveAuthorizedPeers(next)
}

export const removeAuthorizedPeer = async(deviceId: string): Promise<void> => {
  await saveAuthorizedPeers((await getAuthorizedPeers()).filter(p => p.deviceId !== deviceId))
}

/** 读取配对码记录，兼容旧版纯字符串存储 */
const readPairCodeRecord = async(): Promise<PairCodeRecord | null> => {
  const raw = await AsyncStorage.getItem(KEY_PAIR_CODE)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<PairCodeRecord>
    if (typeof parsed.code === 'string' && typeof parsed.updatedAt === 'number') {
      return { code: parsed.code, updatedAt: parsed.updatedAt }
    }
  } catch {
    // 旧版直接存 6 位字符串，按刚生成处理
  }
  if (/^\d{6}$/.test(raw)) return { code: raw, updatedAt: Date.now() }
  return null
}

/** 配对码及其剩余有效秒数 */
export interface PairCodeState {
  code: string
  /** 距离自动换新的剩余秒数 */
  remaining: number
}

/** 读取当前配对码与剩余秒数；未设置或超过 60 秒自动换新 */
export const getPairCodeState = async(): Promise<PairCodeState> => {
  const record = await readPairCodeRecord()
  if (record && Date.now() - record.updatedAt < PAIR_CODE_TTL_MS) {
    const remaining = Math.max(1, Math.ceil((PAIR_CODE_TTL_MS - (Date.now() - record.updatedAt)) / 1000))
    return { code: record.code, remaining }
  }
  const code = await rotatePairCode()
  return { code, remaining: PAIR_CODE_TTL_MS / 1000 }
}

/** A 端当前配对码：未设置或超过 60 秒自动换新，配对成功后也会轮换 */
export const getPairCode = async(): Promise<string> => (await getPairCodeState()).code

export const rotatePairCode = async(): Promise<string> => {
  const code = generatePairCode()
  const record: PairCodeRecord = { code, updatedAt: Date.now() }
  await AsyncStorage.setItem(KEY_PAIR_CODE, JSON.stringify(record))
  return code
}

/** 清空配对码：关闭总开关时调用，禁止继续配对 */
export const clearPairCode = async(): Promise<void> => {
  await AsyncStorage.removeItem(KEY_PAIR_CODE)
}

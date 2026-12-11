import { fetchData } from '@/utils/request'
import settingState from '@/store/setting/state'

export interface LxServerVerifyResult {
  valid: boolean
  username: string | null
}

interface RequestOptions {
  method?: 'GET' | 'POST'
  params?: Record<string, string | number | null | undefined>
  body?: Record<string, any>
  timeout?: number
  withUser?: boolean
}

let verifiedUsername: string | null = null
let verifiedKey = ''

export const normalizeAddress = (address: string): string => (address ?? '').trim().replace(/\/+$/, '')

export const getLxServerConfig = () => ({
  address: normalizeAddress(settingState.setting['lxserver.address'] ?? ''),
  token: (settingState.setting['lxserver.token'] ?? '').trim(),
})

const getKey = (address: string, token: string) => `${address}\n${token}`

/**
 * 生成当前配置对应的验证标识，地址或 token 变更后与已保存值不匹配
 */
export const getLxServerVerifiedKey = (address: string, token: string) => getKey(normalizeAddress(address), token.trim())

/**
 * 配置是否已通过测试：地址、token 均非空且与测试通过时保存的标识一致
 */
export const isLxServerVerified = () => {
  const { address, token } = getLxServerConfig()
  if (!address || !token) return false
  const saved = (settingState.setting['lxserver.verifiedKey'] ?? '').trim()
  return !!saved && saved === getLxServerVerifiedKey(address, token)
}

export const setVerifiedUsername = (username: string | null, address?: string, token?: string) => {
  const config = getLxServerConfig()
  verifiedUsername = username
  verifiedKey = getKey(address ?? config.address, token ?? config.token)
}

export const getVerifiedUsername = () => verifiedUsername

const buildUrl = (address: string, path: string, params?: RequestOptions['params']) => {
  let url = `${address}/api/${path.replace(/^\/+/, '')}`
  if (!params) return url
  const query = Object.entries(params)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&')
  if (query) url += `?${query}`
  return url
}

const parseError = (body: any, statusCode: number): string => {
  if (typeof body == 'string' && body.trim()) return body.trim()
  if (body && typeof body == 'object') {
    const message = body.message ?? body.error ?? body.errorMessage
    if (message) return String(message)
  }
  return `HTTP ${statusCode}`
}

/**
 * 调用 lxserver 的 REST 接口
 */
export const requestLxServer = async<T>(path: string, options: RequestOptions = {}): Promise<T> => {
  const { address, token } = getLxServerConfig()
  if (!address) throw new Error('请先配置 lxserver 地址')

  const headers: Record<string, string> = {}
  if (token) headers['x-user-token'] = token
  // 播放地址接口需要具名用户；用户名由 token 通过 /api/user/auth/verify 反查得到
  if (options.withUser !== false && verifiedUsername && verifiedKey == getKey(address, token)) headers['x-user-name'] = verifiedUsername

  const url = buildUrl(address, path, options.params)
  const resp = await fetchData(url, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body ? { body: options.body } : {}),
    timeout: options.timeout ?? 15000,
  }).request

  if (!resp.ok) throw new Error(parseError(resp.body, resp.statusCode))
  return resp.body as T
}

/**
 * 用 token 校验连接，并从服务端反查该 token 对应的用户名
 */
export const verifyLxServer = async(address: string, token: string, timeout = 10000): Promise<LxServerVerifyResult> => {
  const base = normalizeAddress(address)
  if (!base) throw new Error('请先填写 lxserver 地址')
  if (!token.trim()) throw new Error('请先填写 token')

  const resp = await fetchData(`${base}/api/user/auth/verify`, {
    method: 'GET',
    headers: { 'x-user-token': token.trim() },
    timeout,
  }).request

  if (!resp.ok) throw new Error(parseError(resp.body, resp.statusCode))
  const result = resp.body as unknown as LxServerVerifyResult
  if (!result?.valid) throw new Error('token 无效或已过期')
  return result
}

/**
 * 播放地址：使用服务端自定义音源解析
 */
export const getMusicUrlFromLxServer = async(songInfo: any, quality: LX.Quality): Promise<{ url: string, type: LX.Quality }> => {
  const data = await requestLxServer<{ url?: string, type?: string }>('music/url', {
    method: 'POST',
    body: {
      songInfo,
      quality,
      enableAutoSwitchApiSource: true,
    },
    timeout: 30000,
  })
  if (!data?.url) throw new Error('lxserver 未返回播放地址')
  return { url: data.url, type: (data.type as LX.Quality) ?? quality }
}

/**
 * 歌词：GET 接口支持本地缓存与内置解析，失败时回退 POST 接口
 */
export const getLyricFromLxServer = async(songInfo: any): Promise<LX.Music.LyricInfo> => {
  const params: Record<string, string> = {
    source: songInfo.source,
    songmid: songInfo.songmid,
    name: songInfo.name,
    singer: songInfo.singer,
    hash: songInfo.hash,
    interval: songInfo.interval,
    copyrightId: songInfo.copyrightId,
    albumId: songInfo.albumId,
    lrcUrl: songInfo.lrcUrl,
    mrcUrl: songInfo.mrcUrl,
    trcUrl: songInfo.trcUrl,
  }
  let data: LX.Music.LyricInfo
  try {
    data = await requestLxServer<LX.Music.LyricInfo>('music/lyric', { params, timeout: 20000 })
  } catch {
    data = await requestLxServer<LX.Music.LyricInfo>('music/lyric', {
      method: 'POST',
      body: { songInfo },
      timeout: 20000,
    })
  }
  return {
    lyric: data?.lyric ?? '',
    tlyric: data?.tlyric ?? null,
    rlyric: data?.rlyric ?? null,
    lxlyric: data?.lxlyric ?? null,
  }
}

/**
 * 封面：搜索结果已带封面，直接复用，避免额外请求
 */
export const getPicFromLxServer = async(songInfo: any): Promise<string> => {
  if (songInfo.img) return songInfo.img
  throw new Error('lxserver 未返回封面')
}

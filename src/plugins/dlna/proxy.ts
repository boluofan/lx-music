import { NativeModules } from 'react-native'

const { DlnaProxyModule } = NativeModules

export interface DlnaProxyOptions {
  userAgent?: string
  contentType?: string
  headers?: Record<string, unknown>
}

/** 把请求头整理成原生模块可接收的字符串字典 */
const normalizeHeaders = (headers?: Record<string, unknown>): Record<string, string> => {
  const result: Record<string, string> = {}
  if (!headers) return result
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value === 'string' && value) result[key] = value
    else if (typeof value === 'number' || typeof value === 'boolean') result[key] = String(value)
  }
  return result
}

/** 启动本地媒体中转，失败时返回空字符串，由调用方回退到原始地址 */
export const createMediaProxy = async(url: string, options: DlnaProxyOptions): Promise<string> => {
  if (!DlnaProxyModule || !url) return ''
  try {
    const proxyUrl = await DlnaProxyModule.start(url, {
      userAgent: options.userAgent ?? '',
      contentType: options.contentType ?? '',
      headers: normalizeHeaders(options.headers),
    }) as string
    return typeof proxyUrl === 'string' ? proxyUrl : ''
  } catch {
    return ''
  }
}

/** 断开投屏时停止中转服务 */
export const stopMediaProxy = (): void => {
  if (!DlnaProxyModule) return
  try {
    DlnaProxyModule.stop()
  } catch {
    // 原生模块已释放时忽略
  }
}

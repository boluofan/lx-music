import { NativeModules } from 'react-native'
import type { SsdpResponse } from './types'

const { DlnaModule } = NativeModules

/** 调用原生 SSDP 搜索，返回去重后的响应头列表；原生不可用时返回空列表 */
export const discoverSsdp = async(timeoutMs = 4000): Promise<SsdpResponse[]> => {
  if (!DlnaModule) return []
  try {
    const result = await DlnaModule.discover(timeoutMs) as SsdpResponse[]
    return Array.isArray(result) ? result : []
  } catch {
    return []
  }
}

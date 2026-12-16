import { discoverSsdp } from './native'
import { parseDeviceDescription } from './parser'
import type { DlnaDevice } from './types'

/** 拉取单个设备描述文档并解析 */
const fetchDevice = async(location: string): Promise<DlnaDevice | null> => {
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, 1500)
  try {
    const response = await fetch(location, { signal: controller.signal })
    if (!response.ok) return null
    return parseDeviceDescription(await response.text(), location)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** 搜索局域网内的 DLNA 媒体渲染器 */
export const discoverDevices = async(timeoutMs = 4000): Promise<DlnaDevice[]> => {
  const responses = await discoverSsdp(timeoutMs)
  const locations = [...new Set(responses.map(response => response.location))].slice(0, 20)
  const devices = await Promise.all(locations.map(fetchDevice))
  const unique = new Map<string, DlnaDevice>()
  for (const device of devices) {
    if (device) unique.set(device.id, device)
  }
  return [...unique.values()]
}

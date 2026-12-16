import { XMLParser } from 'fast-xml-parser'
import type { DlnaDevice } from './types'

const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  trimValues: true,
})

type XmlNode = Record<string, unknown>

const asNode = (value: unknown): XmlNode => (value != null && typeof value === 'object' ? value as XmlNode : {})

const asText = (value: unknown): string => {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number') return String(value)
  return ''
}

const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : value == null ? [] : [value])

/** 把描述文档里的相对控制地址补全为绝对地址 */
const resolveUrl = (base: string, url: string): string => {
  if (!url) return ''
  if (/^https?:\/\//i.test(url)) return url
  const match = /^(https?:\/\/[^/]+)/i.exec(base)
  const origin = match ? match[1] : base.replace(/\/+$/, '')
  return url.startsWith('/') ? origin + url : `${origin}/${url}`
}

/** 递归查找 MediaRenderer 设备节点，兼容内嵌设备写法 */
const findRenderer = (node: XmlNode, base: string, location: string): DlnaDevice | null => {
  const services = asList(asNode(node.serviceList).service).map(asNode)
  const avTransport = services.find(service => asText(service.serviceType).includes('AVTransport:1'))
  if (asText(node.deviceType).includes('MediaRenderer') && avTransport) {
    const renderingControl = services.find(service => asText(service.serviceType).includes('RenderingControl:1'))
    const name = asText(node.friendlyName) || asText(node.modelName) || location
    return {
      id: asText(node.UDN) || location,
      name,
      model: asText(node.modelName) || asText(node.modelDescription),
      location,
      controlUrl: resolveUrl(base, asText(avTransport.controlURL)),
      renderingControlUrl: resolveUrl(base, asText(renderingControl?.controlURL)),
    }
  }

  for (const child of asList(asNode(node.deviceList).device)) {
    const found = findRenderer(asNode(child), base, location)
    if (found) return found
  }
  return null
}

/** 解析设备描述文档，只保留带 AVTransport 服务的媒体渲染器 */
export const parseDeviceDescription = (xml: string, location: string): DlnaDevice | null => {
  try {
    const parsed = asNode(parser.parse(xml))
    const root = asNode(parsed.root ?? parsed)
    const urlBase = asText(root.URLBase) || location
    return findRenderer(asNode(root.device), urlBase, location)
  } catch {
    return null
  }
}

import { XMLParser } from 'fast-xml-parser'
import { buildProtocolInfo } from './mime'
import type { DlnaDevice, DlnaPlaybackState } from './types'

const AV_TRANSPORT = 'urn:schemas-upnp-org:service:AVTransport:1'
const RENDERING_CONTROL = 'urn:schemas-upnp-org:service:RenderingControl:1'
const MAX_SOAP_RESPONSE = 65536

const xmlParser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  trimValues: true,
  processEntities: false,
  removeNSPrefix: true,
})

type XmlNode = Record<string, unknown>

const asNode = (value: unknown): XmlNode => (value != null && typeof value === 'object' && !Array.isArray(value) ? value as XmlNode : {})

const asText = (value: unknown): string => {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number') return String(value)
  return ''
}

const hasOwn = (node: XmlNode, key: string): boolean => Object.prototype.hasOwnProperty.call(node, key)

const escapeXml = (value: string): string => value.replace(/[<>&"']/g, char => ({
  '<': '&lt;',
  '>': '&gt;',
  '&': '&amp;',
  '"': '&quot;',
  "'": '&apos;',
}[char] ?? char))

/** 递归查找 SOAP 响应字段 */
const findText = (node: unknown, key: string): string => {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findText(item, key)
      if (found) return found
    }
    return ''
  }
  const item = asNode(node)
  if (hasOwn(item, key)) return asText(item[key])
  for (const value of Object.values(item)) {
    const found = findText(value, key)
    if (found) return found
  }
  return ''
}

/** 提取 UPnP 错误码，HTTP 500 也可能携带 SOAP Fault */
const extractUpnpError = (text: string): string => {
  const code = /<(?:[A-Za-z0-9_-]+:)?errorCode>\s*(\d{1,5})\s*<\/(?:[A-Za-z0-9_-]+:)?errorCode>/i.exec(text)?.[1]
  const description = /<(?:[A-Za-z0-9_-]+:)?errorDescription>\s*([^<]*)\s*<\/(?:[A-Za-z0-9_-]+:)?errorDescription>/i.exec(text)?.[1]
  if (!code && !description) return ''
  return `：UPnP ${code ?? '未知'}${description ? ` ${description.trim()}` : ''}`
}

/** 校验 SOAP 响应结构，避免 HTML 错误页被当成成功 */
const parseSoapResponse = (text: string, action: string): XmlNode => {
  if (!text) throw new Error(`SOAP ${action} 响应为空`)
  if (text.length > MAX_SOAP_RESPONSE) throw new Error(`SOAP ${action} 响应过大`)
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error(`SOAP ${action} 响应包含非法实体`)

  let parsed: XmlNode
  try {
    parsed = asNode(xmlParser.parse(text))
  } catch {
    throw new Error(`SOAP ${action} 响应不是合法 XML`)
  }
  const envelope = asNode(parsed.Envelope ?? parsed['s:Envelope'])
  const body = asNode(envelope.Body ?? envelope['s:Body'])
  const responseKey = `${action}Response`
  if (!hasOwn(body, responseKey)) throw new Error(`SOAP ${action} 响应格式无效`)
  return asNode(body[responseKey])
}

/** 生成带 MIME 信息的曲目元数据 */
const buildMetadata = (title: string, artist: string, url: string, mimeType?: string): string => {
  const protocolInfo = buildProtocolInfo(mimeType)
  const protocolAttr = protocolInfo ? ` protocolInfo="${escapeXml(protocolInfo)}"` : ''
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"' +
    ' xmlns:dc="http://purl.org/dc/elements/1.1/"' +
    ' xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">' +
    '<item id="0" parentID="-1" restricted="1">' +
    `<dc:title>${escapeXml(title)}</dc:title>` +
    `<dc:creator>${escapeXml(artist)}</dc:creator>` +
    '<upnp:class>object.item.audioItem.musicTrack</upnp:class>' +
    `<res${protocolAttr}>${escapeXml(url)}</res>` +
    '</item></DIDL-Lite>'
}

interface SoapArg {
  name: string
  value: string
}

/** 发送 SOAP 控制请求并严格校验错误码与响应结构 */
const soapRequest = async(service: string, url: string, action: string, args: SoapArg[]): Promise<XmlNode> => {
  if (!url) throw new Error(`${action} 缺少控制地址`)
  const bodyArgs = args.map(arg => `<${arg.name}>${escapeXml(arg.value)}</${arg.name}>`).join('')
  const body = '<?xml version="1.0" encoding="utf-8"?>' +
    '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
    '<s:Body>' +
    `<u:${action} xmlns:u="${service}">${bodyArgs}</u:${action}>` +
    '</s:Body></s:Envelope>'

  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, 5000)
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset="utf-8"',
        SOAPACTION: `"${service}#${action}"`,
      },
      body,
      signal: controller.signal,
    })
    const text = await response.text()
    const detail = extractUpnpError(text)
    if (!response.ok) throw new Error(`SOAP ${action} 失败：HTTP ${response.status}${detail}`)
    if (/<(?:[A-Za-z0-9_-]+:)?Fault(?:\s|>)/i.test(text) || detail) {
      throw new Error(`SOAP ${action} 失败${detail || '：设备返回 Fault'}`)
    }
    return parseSoapResponse(text, action)
  } finally {
    clearTimeout(timer)
  }
}

/** 把设备返回的 H:MM:SS 时间转换为秒 */
const parseClock = (value: string): number | null => {
  const parts = value.split(':')
  if (parts.length !== 3) return null
  const numbers = parts.map(part => Number(part))
  if (numbers.some(number => !Number.isFinite(number))) return null
  return numbers[0] * 3600 + numbers[1] * 60 + numbers[2]
}

/** 把当前曲目地址推送给渲染器 */
export const dlnaSetUrl = async(device: DlnaDevice, url: string, title: string, artist: string, mimeType?: string): Promise<void> => {
  await soapRequest(AV_TRANSPORT, device.controlUrl, 'SetAVTransportURI', [
    { name: 'InstanceID', value: '0' },
    { name: 'CurrentURI', value: url },
    { name: 'CurrentURIMetaData', value: buildMetadata(title, artist, url, mimeType) },
  ])
}

export const dlnaPlay = async(device: DlnaDevice): Promise<void> => {
  await soapRequest(AV_TRANSPORT, device.controlUrl, 'Play', [
    { name: 'InstanceID', value: '0' },
    { name: 'Speed', value: '1' },
  ])
}

export const dlnaPause = async(device: DlnaDevice): Promise<void> => {
  await soapRequest(AV_TRANSPORT, device.controlUrl, 'Pause', [{ name: 'InstanceID', value: '0' }])
}

export const dlnaStop = async(device: DlnaDevice): Promise<void> => {
  await soapRequest(AV_TRANSPORT, device.controlUrl, 'Stop', [{ name: 'InstanceID', value: '0' }])
}

/** 把播放进度跳转到指定秒数 */
export const dlnaSeek = async(device: DlnaDevice, seconds: number): Promise<void> => {
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const target = [hours, minutes, secs].map(value => String(value).padStart(2, '0')).join(':')
  await soapRequest(AV_TRANSPORT, device.controlUrl, 'Seek', [
    { name: 'InstanceID', value: '0' },
    { name: 'Unit', value: 'REL_TIME' },
    { name: 'Target', value: target },
  ])
}

export const dlnaSetVolume = async(device: DlnaDevice, volume: number): Promise<void> => {
  if (!device.renderingControlUrl) return
  await soapRequest(RENDERING_CONTROL, device.renderingControlUrl, 'SetVolume', [
    { name: 'InstanceID', value: '0' },
    { name: 'Channel', value: 'Master' },
    { name: 'DesiredVolume', value: String(Math.max(0, Math.min(100, Math.round(volume)))) },
  ])
}

/** 查询渲染器传输状态、播放进度和总时长 */
export const dlnaGetPlaybackState = async(device: DlnaDevice): Promise<DlnaPlaybackState> => {
  const transport = await soapRequest(AV_TRANSPORT, device.controlUrl, 'GetTransportInfo', [
    { name: 'InstanceID', value: '0' },
  ])
  const transportState = findText(transport, 'CurrentTransportState').toUpperCase()
  if (!transportState) throw new Error('GetTransportInfo 响应缺少播放状态')

  let position: number | null = null
  let duration: number | null = null
  try {
    const info = await soapRequest(AV_TRANSPORT, device.controlUrl, 'GetPositionInfo', [
      { name: 'InstanceID', value: '0' },
    ])
    position = parseClock(findText(info, 'RelTime'))
    duration = parseClock(findText(info, 'TrackDuration'))
  } catch {
    // 部分渲染器不支持进度查询，不影响播放状态轮询
  }
  return { transportState, position, duration }
}

/** 查询渲染器音量，供后续状态同步使用 */
export const dlnaGetVolume = async(device: DlnaDevice): Promise<number | null> => {
  if (!device.renderingControlUrl) return null
  const response = await soapRequest(RENDERING_CONTROL, device.renderingControlUrl, 'GetVolume', [
    { name: 'InstanceID', value: '0' },
    { name: 'Channel', value: 'Master' },
  ])
  const value = Number(findText(response, 'CurrentVolume'))
  return Number.isFinite(value) ? value : null
}

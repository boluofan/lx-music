import type { DlnaDevice } from './types'

const AV_TRANSPORT = 'urn:schemas-upnp-org:service:AVTransport:1'
const RENDERING_CONTROL = 'urn:schemas-upnp-org:service:RenderingControl:1'

const escapeXml = (value: string): string => value.replace(/[<>&"']/g, char => ({
  '<': '&lt;',
  '>': '&gt;',
  '&': '&amp;',
  '"': '&quot;',
  "'": '&apos;',
}[char] ?? char))

/** 生成曲目元数据，部分渲染器在设置播放地址时必须同时提供 */
const buildMetadata = (title: string, artist: string, url: string): string => {
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"' +
    ' xmlns:dc="http://purl.org/dc/elements/1.1/"' +
    ' xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">' +
    '<item id="0" parentID="-1" restricted="1">' +
    `<dc:title>${escapeXml(title)}</dc:title>` +
    `<dc:creator>${escapeXml(artist)}</dc:creator>` +
    '<upnp:class>object.item.audioItem.musicTrack</upnp:class>' +
    `<res protocolInfo="http-get:*:*:*">${escapeXml(url)}</res>` +
    '</item></DIDL-Lite>'
}

interface SoapArg {
  name: string
  value: string
}

/** 发送 SOAP 控制请求，返回设备是否接受 */
const soapRequest = async(service: string, url: string, action: string, args: SoapArg[]): Promise<boolean> => {
  if (!url) return false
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
    if (!response.ok) return false
    const text = await response.text()
    return !/<s?:?Fault[\s>]/.test(text)
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** 把当前曲目地址推送给渲染器 */
export const dlnaSetUrl = async(device: DlnaDevice, url: string, title: string, artist: string): Promise<boolean> => {
  return soapRequest(AV_TRANSPORT, device.controlUrl, 'SetAVTransportURI', [
    { name: 'InstanceID', value: '0' },
    { name: 'CurrentURI', value: url },
    { name: 'CurrentURIMetaData', value: buildMetadata(title, artist, url) },
  ])
}

export const dlnaPlay = async(device: DlnaDevice): Promise<boolean> => {
  return soapRequest(AV_TRANSPORT, device.controlUrl, 'Play', [{ name: 'InstanceID', value: '0' }, { name: 'Speed', value: '1' }])
}

export const dlnaPause = async(device: DlnaDevice): Promise<boolean> => {
  return soapRequest(AV_TRANSPORT, device.controlUrl, 'Pause', [{ name: 'InstanceID', value: '0' }])
}

export const dlnaStop = async(device: DlnaDevice): Promise<boolean> => {
  return soapRequest(AV_TRANSPORT, device.controlUrl, 'Stop', [{ name: 'InstanceID', value: '0' }])
}

export const dlnaSetVolume = async(device: DlnaDevice, volume: number): Promise<boolean> => {
  return soapRequest(RENDERING_CONTROL, device.renderingControlUrl, 'SetVolume', [
    { name: 'InstanceID', value: '0' },
    { name: 'Channel', value: 'Master' },
    { name: 'DesiredVolume', value: String(Math.max(0, Math.min(100, Math.round(volume)))) },
  ])
}

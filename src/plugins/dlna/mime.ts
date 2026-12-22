const AUDIO_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  aiff: 'audio/aiff',
  aac: 'audio/aac',
  amr: 'audio/amr',
  wma: 'audio/x-ms-wma',
}

const MIME_PATTERN = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i

/** 从音频地址中取扩展名，忽略查询参数和锚点 */
const getExtension = (url: string): string => {
  try {
    const path = new URL(url).pathname
    const name = path.slice(path.lastIndexOf('/') + 1)
    const index = name.lastIndexOf('.')
    return index < 0 ? '' : name.slice(index + 1).toLowerCase()
  } catch {
    const cleaned = url.split(/[?#]/)[0]
    const name = cleaned.slice(cleaned.lastIndexOf('/') + 1)
    const index = name.lastIndexOf('.')
    return index < 0 ? '' : name.slice(index + 1).toLowerCase()
  }
}

/** 解析渲染器可识别的 MIME 类型，未知格式不猜测 */
export const resolveAudioMimeType = (url: string, contentType?: string): string | undefined => {
  const declared = contentType?.trim().toLowerCase()
  if (declared) {
    const mime = declared.split(';')[0].trim()
    if (MIME_PATTERN.test(mime)) return mime
  }
  return AUDIO_MIME[getExtension(url)]
}

/** 生成 DIDL-Lite 的 protocolInfo，未知 MIME 时不谎报能力 */
export const buildProtocolInfo = (mimeType?: string): string | undefined => {
  return mimeType ? `http-get:*:${mimeType}:*` : undefined
}

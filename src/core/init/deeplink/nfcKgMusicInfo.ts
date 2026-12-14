import { httpFetch } from '@/utils/request'
import { getMusicInfo } from '@/utils/musicSdk/kg/musicInfo'
import { signatureParams } from '@/utils/musicSdk/kg/util'


const HASH_PATTERN = /^[0-9a-f]{32}$/i

/**
 * 把数字形式的歌曲 id 换成标准 hash。
 * 接口需要客户端签名，参数与请求体都按上游约定构造。
 * @param songId 卡片里的数字歌曲 id
 */
const getHashByMixId = async(songId: string): Promise<string | null> => {
  const body = {
    data: [{ entity_id: Number(songId) }],
    fields: 'audio_info',
  }
  const bodyStr = JSON.stringify(body)
  const clienttime = Math.floor(Date.now() / 1000)
  const params = `appid=1005&clienttime=${clienttime}&clientver=20489&dfid=-&mid=0&uuid=-`
  const sign = signatureParams(params, 'android', bodyStr)
  const url = `https://gateway.kugou.com/kmr/v2/audio?${params}&signature=${sign}`

  const { body: responseBody } = await httpFetch(url, {
    method: 'POST',
    body,
    headers: {
      'x-router': 'openapi.kugou.com',
      'KG-TID': '238',
      dfid: '-',
      mid: '0',
      clienttime: `${clienttime}`,
      'User-Agent': 'Android15-1070-11083-46-0-DiscoveryDRADProtocol-wifi',
    },
  }).promise
  // httpFetch 声明的响应体类型偏窄，实际会把 JSON 解析成对象
  const result = responseBody as any
  if (!result || result.error_code !== 0) return null
  return result.data?.[0]?.audio_info?.hash ?? null
}

/**
 * 短分享 id 没有对应的查询接口，从分享页里提取标准 hash。
 * @param songId 卡片里的短分享 id
 */
const getHashByShareId = async(songId: string): Promise<string | null> => {
  const url = `https://t3.kugou.com/song.html?id=${encodeURIComponent(songId)}`
  const { body } = await httpFetch(url, {
    headers: { Accept: 'text/html' },
  }).promise
  if (typeof body !== 'string') return null

  // 页面里的歌曲数据块优先，避免误取统计脚本中的无关 hash
  const dataMatch = body.match(/var dataFromSmarty\s*=\s*\[\{"hash"\s*:\s*"([0-9a-f]{32})"/i)
  if (dataMatch) return dataMatch[1]
  const hashMatch = body.match(/"hash"\s*:\s*"([0-9a-f]{32})"/i)
  return hashMatch?.[1] ?? null
}

/**
 * 按卡片里的歌曲 id 反查 kg 歌曲信息。
 * 卡片里的 id 可能是标准 hash、数字歌曲 id 或短分享 id，先统一换成 hash，
 * 再复用已有的单曲信息接口生成规范化的歌曲信息。
 * @param songId NFC 卡片里提取的歌曲 id
 */
export const getKgMusicInfoForNfc = async(songId: string) => {
  let hash: string | null = songId
  if (!HASH_PATTERN.test(hash)) {
    hash = /^\d+$/.test(hash)
      ? await getHashByMixId(hash)
      : await getHashByShareId(hash)
  }
  if (!hash) throw new Error('未找到歌曲信息')

  return (await getMusicInfo(hash)) ?? null
}

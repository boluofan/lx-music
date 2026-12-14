import { httpFetch } from '@/utils/request'
import { decodeName, formatPlayTime, toNewMusicInfo } from '@/utils'
import { formatSinger } from '@/utils/musicSdk/kw/util'
import type { ArtistDetail } from './types'

const WAPI_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  Referer: 'http://www.kuwo.cn/',
}

/**
 * 请求 wapi 接口并取出业务数据
 * @param url 请求地址
 */
const fetchWapi = async(url: string): Promise<any> => {
  const response = await httpFetch(url, { headers: WAPI_HEADERS }).promise
  const body = response.body as any
  if (!body || body.code !== 200) throw new Error('获取歌手数据失败')
  return body.data || {}
}

/**
 * 按较大尺寸格式化图片地址
 * @param url 原始地址
 */
const formatPic = (url: string): string => {
  if (!url) return ''
  return String(url)
    .replace(/(starheads\/)\d+\//, '$1300/')
    .replace(/(\/star\/albumcover\/)\d+/, '$11000')
    .replace(/(pictype=)\d+/, '$11000')
    .replace(/(size=)\d+/, '$11000')
}

/**
 * 转换歌曲列表项为标准格式
 * @param item 接口返回的歌曲
 */
const filterSong = (item: any) => {
  const types: Array<{ type: string, size: null }> = [
    { type: '128k', size: null },
    { type: '320k', size: null },
  ]
  const _types: Record<string, { size: null }> = {
    '128k': { size: null },
    '320k': { size: null },
  }
  if (item.hasLossless) {
    types.push({ type: 'flac', size: null })
    _types.flac = { size: null }
  }
  return toNewMusicInfo({
    singer: formatSinger(decodeName(String(item.artist || ''))),
    name: decodeName(String(item.name || '')),
    albumName: decodeName(String(item.album || '')),
    albumId: String(item.albumid || ''),
    songmid: String(item.rid || ''),
    source: 'kw',
    interval: Number(item.duration || 0) > 0 ? formatPlayTime(Number(item.duration)) : 0,
    img: formatPic(String(item.albumpic || item.pic || item.pic120 || '')),
    types,
    _types,
    typeUrl: {},
  })
}

/**
 * 获取歌手详情与热门歌曲
 * @param id 歌手 id
 */
export const getArtistDetail = async(id: string): Promise<ArtistDetail> => {
  const [info, songs] = await Promise.all([
    fetchWapi(`http://wapi.kuwo.cn/api/www/artist/artist?artistid=${encodeURIComponent(id)}`),
    fetchWapi(`http://wapi.kuwo.cn/api/www/artist/artistMusic?artistid=${encodeURIComponent(id)}&pn=1&rn=100`),
  ])
  return {
    source: 'kw',
    id,
    name: decodeName(String(info.name || '')) || '未知歌手',
    desc: decodeName(String(info.info || '')),
    avatar: formatPic(String(info.pic300 || info.pic || '')),
    musicSize: Number(info.musicNum || 0) || 0,
    albumSize: Number(info.albumNum || 0) || 0,
    list: (songs.list || []).map(filterSong) as LX.Music.MusicInfoOnline[],
    total: Number(songs.total || 0) || 0,
  }
}

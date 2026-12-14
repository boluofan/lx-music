import { httpFetch } from '@/utils/request'
import { filterMusicInfoListV5 } from '@/utils/musicSdk/mg/musicInfo'
import { toNewMusicInfo } from '@/utils'
import type { ArtistDetail } from './types'

const MG_HEADERS = {
  Referer: 'https://music.migu.cn/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
}

/**
 * 请求咪咕接口
 * @param url 请求地址
 */
const fetchMg = async(url: string): Promise<any> => {
  const { body } = await httpFetch(url, { headers: MG_HEADERS }).promise
  if (!body) throw new Error('获取歌手数据失败')
  return body
}

/**
 * 获取歌手详情与热门歌曲
 * @param id 歌手 id
 */
export const getArtistDetail = async(id: string): Promise<ArtistDetail> => {
  const [resBody, infoBody] = await Promise.all([
    fetchMg(`https://c.musicapp.migu.cn/MIGUM2.0/v1.0/content/resourceinfo.do?resourceType=2002&resourceId=${encodeURIComponent(id)}`),
    fetchMg(`https://app.c.nf.migu.cn/pc/bmw/singer/info/v1.0?singerId=${encodeURIComponent(id)}`),
  ])
  const resource = resBody.resource?.[0] ?? {}
  const infoContents: any[] = infoBody?.data?.contents ?? []
  const detailSection = infoContents.find(c => c?.view === 'ZJ-SingerDetail-Scroll') || infoContents[0]
  const detailItem = detailSection?.contents?.[0] || {}
  const tabSection = infoContents.find(c => c?.view === 'ZJ-Tab-Scroll')
  const tabs: any[] = Array.isArray(tabSection?.contents) ? tabSection.contents : []
  const songTab = tabs.find(t => t?.action === 'song')
  const albumTab = tabs.find(t => t?.action === 'album')

  // 歌曲接口每页 50 首，取两页作为热门歌曲列表
  const rawItems: any[] = []
  for (let page = 1; page <= 2; page++) {
    const songBody = await fetchMg(`https://app.c.nf.migu.cn/pc/bmw/singer/song/v1.0?singerId=${encodeURIComponent(id)}&pageNo=${page}&type=1`).catch(() => null)
    const contents: any[] = songBody?.data?.contents ?? []
    const section = contents.find(c => c?.view === 'ZJ-Singer-Song-Scroll') ||
      contents.find(c => Array.isArray(c?.contents) && c.contents.some((i: any) => i?.songItem?.songId)) ||
      contents.find(c => Array.isArray(c?.contents)) ||
      contents[0]
    const items: any[] = Array.isArray(section?.contents) ? section.contents : []
    if (!items.length) break
    for (const item of items) rawItems.push(item)
    if (!songBody?.data?.header?.nextPageUrl || items.length < 50) break
  }
  const songItems = rawItems
    .map(item => item?.songItem)
    .filter(s => s?.songId)
    .map((s: any) => ({
      ...s,
      audioFormats: Array.isArray(s.audioFormats)
        ? s.audioFormats.map((format: any) => ({
          ...format,
          formatType: format.formatType === 'ZQ24' ? 'ZQ' : format.formatType,
          size: format.size ?? format.androidSize ?? (format.isize != null ? Number(format.isize) : null) ?? (format.asize != null ? Number(format.asize) : null),
        }))
        : [],
    }))
  const list = filterMusicInfoListV5(songItems)
  const total = Number(songTab?.txt2 || list.length) || 0

  return {
    source: 'mg',
    id,
    name: resource.singer || detailItem.txt || '未知歌手',
    desc: resource.summary || '',
    avatar: resource.imgs?.[0]?.img || detailItem.img || detailItem.img2 || detailItem.img3 || '',
    musicSize: total,
    albumSize: Number(albumTab?.txt2 || 0) || 0,
    list: list.map(item => toNewMusicInfo(item)) as LX.Music.MusicInfoOnline[],
    total,
  }
}

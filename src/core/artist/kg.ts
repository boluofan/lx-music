import { createHttpFetch } from '@/utils/musicSdk/kg/util'
import { getMusicInfosByList } from '@/utils/musicSdk/kg/musicInfo'
import { toNewMusicInfo } from '@/utils'
import type { ArtistDetail } from './types'

/**
 * 获取歌手详情与热门歌曲。
 * 歌曲列表接口只给基础信息，音质信息由项目已有的音乐信息接口批量补全。
 * @param id 歌手 id
 */
export const getArtistDetail = async(id: string): Promise<ArtistDetail> => {
  const [info, songData] = await Promise.all([
    createHttpFetch(`http://mobiles.kugou.com/api/v5/singer/info?singerid=${encodeURIComponent(id)}`, {}),
    createHttpFetch(`http://mobiles.kugou.com/api/v5/singer/song?singerid=${encodeURIComponent(id)}&page=1&pagesize=100`, {}),
  ])
  const list = await getMusicInfosByList(songData.info || [])
  return {
    source: 'kg',
    id,
    name: info.singername || '未知歌手',
    desc: info.profile || info.intro || '',
    avatar: String(info.imgurl || '').replace('{size}', '1000'),
    musicSize: Number(info.songcount || 0) || 0,
    albumSize: Number(info.albumcount || 0) || 0,
    list: list.map((item: any) => toNewMusicInfo(item)) as LX.Music.MusicInfoOnline[],
    total: Number(songData.total || list.length) || 0,
  }
}

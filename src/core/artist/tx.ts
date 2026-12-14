import { httpFetch } from '@/utils/request'
import musicSearch from '@/utils/musicSdk/tx/musicSearch'
import { toNewMusicInfo } from '@/utils'
import type { ArtistDetail } from './types'

/**
 * 请求音乐信息接口，失败时重试
 * @param data 请求模块
 * @param retryNum 重试次数
 */
const createMusicuFetch = async(data: any, retryNum = 0): Promise<any> => {
  if (retryNum > 2) throw new Error('获取歌手数据失败')
  const response = await httpFetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
    method: 'post',
    body: {
      comm: {
        cv: 4747474,
        ct: 24,
        format: 'json',
        inCharset: 'utf-8',
        outCharset: 'utf-8',
        uin: 0,
      },
      ...data,
    },
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1; WOW64; Trident/5.0)',
    },
  }).promise
  const body = response.body as any
  if (!body || body.code != 0) return createMusicuFetch(data, retryNum + 1)
  return body
}

/**
 * 获取歌手详情与热门歌曲
 * @param id 歌手 mid
 */
export const getArtistDetail = async(id: string): Promise<ArtistDetail> => {
  const body = await createMusicuFetch({
    req_1: {
      module: 'music.musichallSinger.SingerInfoInter',
      method: 'GetSingerDetail',
      param: {
        singer_mids: [id],
        ex_singer: 1,
        wiki_singer: 1,
        group_singer: 0,
        pic: 1,
        photos: 0,
      },
    },
    req_2: {
      module: 'music.musichallAlbum.AlbumListServer',
      method: 'GetAlbumList',
      param: {
        singerMid: id,
        order: 0,
        begin: 0,
        num: 1,
        songNumTag: 0,
        singerID: 0,
      },
    },
    req_3: {
      module: 'musichall.song_list_server',
      method: 'GetSingerSongList',
      param: {
        singerMid: id,
        order: 1,
        begin: 0,
        num: 100,
      },
    },
  })

  const info = body.req_1?.code == 0 ? body.req_1.data?.singer_list?.[0] : null
  const albumData = body.req_2?.code == 0 ? body.req_2.data : null
  const songData = body.req_3?.code == 0 ? body.req_3.data : null
  const basic = info?.basic_info ?? {}
  const rawList = (songData?.songList ?? []).map((item: any) => item.songInfo).filter(Boolean)
  const list = musicSearch.handleResult(rawList)

  return {
    source: 'tx',
    id,
    name: basic.name || '未知歌手',
    desc: info?.ex_info?.desc || '',
    avatar: String(info?.pic?.pic || '').replace(/^http:/, 'https:'),
    musicSize: Number(songData?.totalNum || list.length) || 0,
    albumSize: Number(albumData?.total || 0) || 0,
    list: list.map((item: any) => toNewMusicInfo(item)) as LX.Music.MusicInfoOnline[],
    total: Number(songData?.totalNum || list.length) || 0,
  }
}

import { httpFetch } from '@/utils/request'
import { weapi } from '@/utils/musicSdk/wy/utils/crypto'
import musicDetail from '@/utils/musicSdk/wy/musicDetail'
import { toNewMusicInfo } from '@/utils'


/**
 * 歌手详情数据（供 NFC 歌手卡片详情页使用）。
 * 移植自服务端 extendDetail 的实现，统一在独立文件内，避免改动上游音源码。
 */
export interface ArtistDetailForNfc {
  source: 'wy'
  id: string
  name: string
  desc: string
  avatar: string
  musicSize: number
  albumSize: number
  list: LX.Music.MusicInfoOnline[]
  total: number
}

const requestHeaders = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/60.0.3112.90 Safari/537.36',
  origin: 'https://music.163.com',
  Referer: 'https://music.163.com/',
}

/**
 * 获取歌手基本信息。
 * 接口 /weapi/artist/head/info/get 返回歌手名、简介、头像、歌曲/专辑数量。
 */
const getArtistInfo = async(id: string, retryNum = 0): Promise<{
  name: string
  desc: string
  avatar: string
  musicSize: number
  albumSize: number
}> => {
  if (retryNum > 2) throw new Error('获取歌手信息失败')
  const { body: rawBody, statusCode } = await httpFetch('https://music.163.com/weapi/artist/head/info/get', {
    method: 'post',
    headers: requestHeaders,
    form: weapi({ id }),
  }).promise
  const body = rawBody as any
  if (statusCode !== 200 || !body || body.code !== 200) return getArtistInfo(id, retryNum + 1)
  const data = body.data ?? {}
  const artist = data.artist ?? {}
  return {
    name: artist.name || '未知歌手',
    desc: artist.briefDesc || '',
    avatar: data.user?.avatarUrl || artist.avatar || artist.cover || artist.picUrl || '',
    musicSize: artist.musicSize || 0,
    albumSize: artist.albumSize || 0,
  }
}

/**
 * 获取歌手热门歌曲。
 * 接口 /weapi/v1/artist/songs 返回带权限的歌曲列表，用音乐详情里的 filterList 生成完整音质信息。
 */
const getArtistSongs = async(id: string, retryNum = 0): Promise<{ list: LX.Music.MusicInfoOnline[], total: number }> => {
  if (retryNum > 2) throw new Error('获取歌手歌曲失败')
  const { body: rawBody, statusCode } = await httpFetch('https://music.163.com/weapi/v1/artist/songs', {
    method: 'post',
    headers: requestHeaders,
    form: weapi({
      id,
      limit: 100,
      offset: 0,
      order: 'hot',
      private_cloud: 'true',
      work_type: 1,
    }),
  }).promise
  const body = rawBody as any
  if (statusCode !== 200 || !body || body.code !== 200) return getArtistSongs(id, retryNum + 1)
  const songs = body.songs ?? []
  // filterList 返回旧格式，必须转成带 meta._qualitys 的新格式，否则列表渲染会崩溃
  const list = musicDetail.filterList({ songs, privileges: songs.map((s: any) => s.privilege ?? {}) })
    .map((m: any) => toNewMusicInfo(m)) as LX.Music.MusicInfoOnline[]
  return {
    list,
    total: body.total ?? songs.length,
  }
}

/**
 * 按歌手 id 拉取详情页所需的全部数据：基本信息 + 热门歌曲。
 * @param artistId 卡片里的数字歌手 id
 */
export const getArtistDetailForNfc = async(artistId: string): Promise<ArtistDetailForNfc> => {
  const [info, songs] = await Promise.all([
    getArtistInfo(artistId),
    getArtistSongs(artistId),
  ])
  return {
    source: 'wy',
    id: artistId,
    name: info.name,
    desc: info.desc,
    avatar: info.avatar,
    musicSize: info.musicSize,
    albumSize: info.albumSize,
    list: songs.list,
    total: songs.total,
  }
}

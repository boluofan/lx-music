/**
 * 歌手详情页统一数据结构。
 * 各音源按自己的接口取数后都转换成这个结构，页面不再关心具体来源。
 */
export interface ArtistDetail {
  source: LX.OnlineSource
  id: string
  name: string
  desc: string
  avatar: string
  musicSize: number
  albumSize: number
  list: LX.Music.MusicInfoOnline[]
  total: number
}

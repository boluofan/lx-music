import { getArtistDetail as getWyDetail } from './wy'
import { getArtistDetail as getKwDetail } from './kw'
import { getArtistDetail as getKgDetail } from './kg'
import { getArtistDetail as getTxDetail } from './tx'
import { getArtistDetail as getMgDetail } from './mg'
import { withRetry } from './retry'
import type { ArtistDetail } from './types'

export type { ArtistDetail } from './types'

const fetchArtistDetail = async(source: LX.OnlineSource, id: string): Promise<ArtistDetail> => {
  switch (source) {
    case 'wy':
      return getWyDetail(id)
    case 'kw':
      return getKwDetail(id)
    case 'kg':
      return getKgDetail(id)
    case 'tx':
      return getTxDetail(id)
    case 'mg':
      return getMgDetail(id)
    default:
      throw new Error('不支持的音源')
  }
}

/**
 * 按音源获取歌手详情：基本信息 + 热门歌曲。
 * 页面只依赖这个入口，不关心各音源的接口差异。
 * 各音源接口偶发失败时按间隔重试，避免详情页间歇性显示加载失败。
 * @param source 音源
 * @param id 歌手 id 或 mid
 */
export const getArtistDetail = async(source: LX.OnlineSource, id: string): Promise<ArtistDetail> => {
  return withRetry(async() => await fetchArtistDetail(source, id))
}

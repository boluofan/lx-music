import { state } from './state'
import { event } from './event'


/** 收藏项唯一键：区分音源，同一 id 不同 source 视为不同歌手 */
export const favoriteKey = (id: string, source: LX.OnlineSource) => `${source}::${String(id)}`

/** 是否已收藏指定歌手 */
export const hasFavorite = (id: string, source: LX.OnlineSource) => {
  const key = favoriteKey(id, source)
  return state.list.some(item => favoriteKey(item.id, item.source) == key)
}

/** 整体替换收藏列表 */
export const setList = (list: LX.ArtistFavorite.ArtistFavoriteInfo[]) => {
  state.list = list
  event.artist_favorite_changed()
}

import { action, state } from '@/store/artistFavorite'
import { getArtistFavorites, saveArtistFavorites } from '@/utils/data'
import type { ArtistDetail } from './artist'


/** 加载收藏歌手列表到内存 */
export const initArtistFavorites = async() => {
  action.setList(await getArtistFavorites())
}

/** 是否已收藏指定歌手 */
export const hasArtistFavorite = (id: string, source: LX.OnlineSource) => {
  return action.hasFavorite(id, source)
}

/**
 * 切换歌手收藏状态
 * @param detail 歌手详情
 * @returns 切换后是否已收藏
 */
export const toggleArtistFavorite = async(detail: ArtistDetail): Promise<boolean> => {
  const { id, source, name, avatar } = detail
  const list = [...state.list]
  const key = action.favoriteKey(id, source)
  const index = list.findIndex(item => action.favoriteKey(item.id, item.source) == key)
  let favorited: boolean
  if (index >= 0) {
    list.splice(index, 1)
    favorited = false
  } else {
    list.push({ id, source, name, avatar })
    favorited = true
  }
  await saveArtistFavorites(list)
  action.setList(list)
  return favorited
}

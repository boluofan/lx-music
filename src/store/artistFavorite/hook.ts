import { useEffect, useState } from 'react'
import { state } from './state'
import { event } from './event'
import { hasFavorite } from './action'


/** 订阅收藏列表变化，返回列表引用 */
export const useArtistFavoriteList = () => {
  const [list, setList] = useState(state.list)

  useEffect(() => {
    const handleUpdate = () => { setList(state.list) }
    event.on('artist_favorite_changed', handleUpdate)
    return () => {
      event.off('artist_favorite_changed', handleUpdate)
    }
  }, [])

  return list
}

/** 判断指定歌手是否已收藏，收藏状态变化时自动刷新 */
export const useIsArtistFavorite = (id: string, source: LX.OnlineSource) => {
  const [isFavorite, setIsFavorite] = useState(() => hasFavorite(id, source))

  useEffect(() => {
    setIsFavorite(hasFavorite(id, source))
    const handleUpdate = () => { setIsFavorite(hasFavorite(id, source)) }
    event.on('artist_favorite_changed', handleUpdate)
    return () => {
      event.off('artist_favorite_changed', handleUpdate)
    }
  }, [id, source])

  return isFavorite
}

import { setTempList } from '@/core/list'
import { playList } from '@/core/player/player'
import { LIST_IDS } from '@/config/constant'
import type { ArtistDetail } from '@/core/artist'


/**
 * 播放歌手详情页歌曲：把当前列表放入临时列表并从指定下标开始播放。
 * 与歌单详情页的播放行为保持一致。
 */
export const handlePlayArtist = async(detail: ArtistDetail, index = 0) => {
  if (!detail.list.length) return
  const listId = `${detail.source}__artist__${detail.id}`
  await setTempList(listId, [...detail.list])
  void playList(LIST_IDS.TEMP, index)
}

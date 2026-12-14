import getMusicInfo from '@/utils/musicSdk/tx/musicInfo'
import { handleMusicAction } from './musicAction'


/**
 * 处理外部音源 NFC 音乐卡深链。
 * 卡片里只带歌曲 id，先用 id 反查完整歌曲信息，再复用现有播放逻辑加入稍后播放并播放。
 * 冷启动时的补播由 addTempPlayList 内部处理，这里不要重复调用 playNext。
 * @param paths 深链路径，paths[0] 为歌曲 id
 */
export const handleNfcCardAction = async(paths: string[]) => {
  const songId = paths[0]
  if (!songId) throw new Error('NFC 卡片缺少歌曲信息')

  const info = await getMusicInfo(songId)
  if (!info) throw new Error('未找到歌曲信息')

  await handleMusicAction('play', { data: info })
}

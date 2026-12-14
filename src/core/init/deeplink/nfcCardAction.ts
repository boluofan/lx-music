import getTxMusicInfo from '@/utils/musicSdk/tx/musicInfo'
import { getWyMusicInfoForNfc } from './nfcWyMusicInfo'
import { getKgMusicInfoForNfc } from './nfcKgMusicInfo'
import { handleMusicAction } from './musicAction'
import { playSonglist } from './playSonglist'


/**
 * 处理外部音源 NFC 音乐卡深链。
 * 单曲卡片先用 id 反查完整歌曲信息，再复用现有播放逻辑加入稍后播放并播放；
 * 歌单卡片直接按来源与歌单 id 复用现有歌单播放管线。
 * 冷启动时的补播由 addTempPlayList 内部处理，这里不要重复调用 playNext。
 * 深链格式：单曲 lxmusic://nfc/card/<source>/<songId>，
 * 歌单 lxmusic://nfc/card/<source>/playlist/<listId>；旧格式（只有歌曲 id）默认按 tx 处理。
 * @param paths 深链路径
 */
export const handleNfcCardAction = async(paths: string[]) => {
  let source = 'tx'
  let songId = paths[0]
  if (paths.length > 1) {
    source = paths[0]
    songId = paths[1]
  }
  if (!songId) throw new Error('NFC 卡片缺少歌曲信息')

  // 歌单卡片：paths 为 [source, 'playlist', listId]，复用现有歌单播放管线
  if (paths.length > 2 && paths[1] === 'playlist') {
    const listId = paths[2]
    if (!listId) throw new Error('NFC 卡片缺少歌单信息')
    await playSonglist(source as LX.OnlineSource, listId)
    return
  }

  let info
  switch (source) {
    case 'wy':
      info = await getWyMusicInfoForNfc(songId)
      break
    case 'kg':
      info = await getKgMusicInfoForNfc(songId)
      break
    case 'tx':
    default:
      info = await getTxMusicInfo(songId)
      break
  }
  if (!info) throw new Error('未找到歌曲信息')

  await handleMusicAction('play', { data: info })
}

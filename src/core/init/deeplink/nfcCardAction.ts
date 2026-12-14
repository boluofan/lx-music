import getTxMusicInfo from '@/utils/musicSdk/tx/musicInfo'
import { getWyMusicInfoForNfc } from './nfcWyMusicInfo'
import { getKgMusicInfoForNfc } from './nfcKgMusicInfo'
import { handleMusicAction } from './musicAction'


/**
 * 处理外部音源 NFC 音乐卡深链。
 * 卡片里只带歌曲 id，先用 id 反查完整歌曲信息，再复用现有播放逻辑加入稍后播放并播放。
 * 冷启动时的补播由 addTempPlayList 内部处理，这里不要重复调用 playNext。
 * 深链格式：lxmusic://nfc/card/<source>/<songId>；旧格式（只有歌曲 id）默认按 tx 处理。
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

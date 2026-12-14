import getTxMusicInfo from '@/utils/musicSdk/tx/musicInfo'
import { getWyMusicInfoForNfc } from './nfcWyMusicInfo'
import { getKgMusicInfoForNfc } from './nfcKgMusicInfo'
import { handleMusicAction } from './musicAction'
import commonState from '@/store/common/state'
import { type ListInfoItem } from '@/store/songlist/state'
import { getListDetail } from '@/core/songlist'
import { pushArtistDetailScreen, pushSonglistDetailScreen } from '@/navigation/navigation'


/**
 * 处理外部音源 NFC 音乐卡深链。
 * 单曲卡片先用 id 反查完整歌曲信息，再复用现有播放逻辑加入稍后播放并播放；
 * 歌单卡片按来源与歌单 id 拉取歌单信息后打开歌单详情页（不再直接播放）；
 * 歌手卡片打开歌手详情页，由页面自行加载歌手信息与歌曲列表。
 * 冷启动时的补播由 addTempPlayList 内部处理，这里不要重复调用 playNext。
 * 深链格式：单曲 lxmusic://nfc/card/<source>/<songId>，
 * 歌单 lxmusic://nfc/card/<source>/playlist/<listId>，
 * 歌手 lxmusic://nfc/card/<source>/artist/<artistId>；旧格式（只有歌曲 id）默认按 tx 处理。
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

  // 歌单卡片：paths 为 [source, 'playlist', listId]，拉取歌单信息后打开详情页
  if (paths.length > 2 && paths[1] === 'playlist') {
    const listId = paths[2]
    if (!listId) throw new Error('NFC 卡片缺少歌单信息')
    const listSource = source as LX.OnlineSource
    // 详情页头部需要歌单名称/封面等信息，这里先用现有管线取第一页数据，
    // 页面挂载后会命中同一份缓存，不会重复请求。
    const detail = await getListDetail(listId, listSource, 1)
    const info: ListInfoItem = {
      id: listId,
      source: listSource,
      name: detail.info?.name ?? '',
      author: detail.info?.author ?? '',
      img: detail.info?.img,
      desc: detail.info?.desc,
      play_count: detail.info?.play_count,
    }
    // 冷启动时等主页就绪后再导航（复用歌手的等待逻辑）
    const homeComponentId = await waitForHomeComponentId()
    pushSonglistDetailScreen(homeComponentId, info)
    return
  }

  // 歌手卡片：paths 为 [source, 'artist', artistId]，打开歌手详情页
  if (paths.length > 2 && paths[1] === 'artist') {
    const artistId = paths[2]
    if (!artistId) throw new Error('NFC 卡片缺少歌手信息')
    // 冷启动时 deeplink 可能早于主页挂载，等待 home componentId 就绪后再导航
    const homeComponentId = await waitForHomeComponentId()
    pushArtistDetailScreen(homeComponentId, artistId, source as LX.OnlineSource)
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

/**
 * 等待主页 componentId 就绪。冷启动贴卡时 deeplink 处理可能早于主页挂载，
 * 这里轮询等待，超时后抛出错误由上层统一提示。
 */
const waitForHomeComponentId = async(): Promise<string> => {
  for (let i = 0; i < 50; i++) {
    const id = commonState.componentIds.home
    if (id) return id
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('主页尚未就绪')
}

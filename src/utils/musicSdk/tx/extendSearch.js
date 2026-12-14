import { signRequest } from './utils'

const MAX_RETRY = 5

/**
 * 生成搜索请求标识
 */
const getSearchId = () => {
  let guid = ''
  for (let i = 0; i < 32; i++) guid += Math.floor(Math.random() * 16).toString(16)
  return guid.toUpperCase() + String(Math.floor(Math.random() * 100000)).padStart(5, '0')
}

/**
 * 使用带签名的接口发起搜索，避免无签名接口触发风控返回空列表
 * @param {*} str 搜索关键词
 * @param {*} searchType 1 为歌手、2 为专辑
 * @param {*} resultNum 每页数量
 * @param {*} pageNum 页码
 * @param {*} retryNum 重试次数
 */
const searchWithSign = async(str, searchType, resultNum, pageNum, retryNum = 0) => {
  if (retryNum > MAX_RETRY) throw new Error(`TX extend search failed (type=${searchType}): max retries exceeded`)

  const { body } = await signRequest({
    comm: {
      _channelid: '0',
      _os_version: '6.2.9200-2',
      ct: '19',
      cv: '2151',
      guid: '1F70E520B2EAA7D25E11760783C53CA9',
      patch: '118',
      psrf_access_token_expiresAt: 0,
      psrf_qqaccess_token: '',
      psrf_qqopenid: '',
      psrf_qqunionid: '',
      tmeAppID: 'qqmusic',
      tmeLoginType: 0,
      uin: '0',
      wid: '7223299733393904640',
    },
    'music.search.SearchCgiService': {
      module: 'music.search.SearchCgiService',
      method: 'DoSearchForQQMusicDesktop',
      param: {
        grp: 1,
        num_per_page: resultNum,
        page_num: pageNum,
        query: str,
        remoteplace: 'txt.newclient.top',
        search_type: searchType,
        searchid: getSearchId(),
      },
    },
  })

  const req = body?.['music.search.SearchCgiService'] ?? body?.req
  if (!req || body?.code !== 0 || req.code !== 0) {
    return searchWithSign(str, searchType, resultNum, pageNum, retryNum + 1)
  }

  return req.data
}

export default {
  /**
   * 搜索歌手
   * @param {*} str 搜索关键词
   * @param {*} page 页码
   * @param {*} limit 每页数量
   */
  async searchSinger(str, page = 1, limit = 20) {
    const data = await searchWithSign(str, 1, limit, page)
    const singerData = data?.body?.singer
    const rawList = (singerData && singerData.list) || []
    const list = this.handleSingerResult(rawList)
    const total = data?.meta?.sum ?? singerData?.total ?? list.length
    return {
      list,
      total,
      allPage: Math.ceil(total / limit),
      limit,
      source: 'tx',
    }
  },

  /**
   * 搜索专辑
   * @param {*} str 搜索关键词
   * @param {*} page 页码
   * @param {*} limit 每页数量
   */
  async searchAlbum(str, page = 1, limit = 20) {
    const data = await searchWithSign(str, 2, limit, page)
    const albumData = data?.body?.album
    const rawList = (albumData && albumData.list) || []
    const list = this.handleAlbumResult(rawList)
    const total = data?.meta?.sum ?? albumData?.total ?? list.length
    return {
      list,
      total,
      allPage: Math.ceil(total / limit),
      limit,
      source: 'tx',
    }
  },

  /**
   * 处理搜索歌手结果格式
   * @param {*} rawList 原始结果列表
   */
  handleSingerResult(rawList) {
    if (!rawList || !rawList.length) return []
    return rawList.map((item) => {
      const mid = item.singerMID || item.mid || ''
      return {
        id: mid,
        mid,
        name: item.singerName || item.name || '',
        picUrl: mid ? `https://y.gtimg.cn/music/photo_new/T001R300x300M000${mid}.jpg` : '',
        albumSize: item.albumNum || 0,
        source: 'tx',
      }
    })
  },

  /**
   * 处理搜索专辑结果格式
   * @param {*} rawList 原始结果列表
   */
  handleAlbumResult(rawList) {
    if (!rawList || !rawList.length) return []
    return rawList.map((item) => {
      const mid = item.albumMID || item.mid || ''
      const singerName = item.singerName || (item.singer_list && item.singer_list[0] && item.singer_list[0].name) || (item.singer && item.singer[0] && item.singer[0].name) || ''
      const singerId = item.singerMID || (item.singer_list && item.singer_list[0] && item.singer_list[0].mid) || (item.singer && item.singer[0] && item.singer[0].mid) || (item.singerID ? String(item.singerID) : '')
      return {
        id: mid,
        mid,
        name: item.albumName || item.name || '',
        picUrl: mid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${mid}.jpg` : '',
        artistName: singerName,
        artistId: singerId,
        size: item.song_count || item.songNum || 0,
        publishTime: item.publicTime || item.pubTime || '',
        source: 'tx',
      }
    })
  },
}

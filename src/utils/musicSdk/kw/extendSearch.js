import { httpFetch } from '../../request'
import { decodeName } from '../../index'
import { formatSinger } from './util'

const WAPI_BASE = 'http://wapi.kuwo.cn/api/www'
const WAPI_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  Referer: 'http://www.kuwo.cn/',
}

/**
 * 按指定尺寸格式化图片地址
 * @param {*} url 图片地址
 * @param {*} size 图片尺寸
 */
const formatPic = (url, size = 1000) => {
  if (!url) return url
  return String(url).replace(/(\/star\/albumcover\/)\d+/, `$1${size}`)
    .replace(/(pictype=)\d+/, `$1${size}`)
    .replace(/(size=)\d+/, `$1${size}`)
}

/**
 * 请求需要校验业务状态的 wapi 接口
 * @param {*} url 请求地址
 */
const fetchWapi = (url) =>
  httpFetch(url, { headers: WAPI_HEADERS }).promise.then(({ body }) => {
    if (!body || body.code !== 200) {
      throw new Error(`KW wapi error: ${body?.code ?? 'empty'}`)
    }
    return body.data || {}
  })

export default {
  /**
   * 搜索歌手
   * @param {*} str 搜索关键词
   * @param {*} page 页码
   * @param {*} limit 每页数量
   */
  searchSinger(str, page = 1, limit = 20) {
    const url = `http://search.kuwo.cn/r.s?client=kt&all=${encodeURIComponent(str)}&pn=${Math.max(0, page - 1)}&rn=${limit}&uid=794762570&ver=kwplayer_ar_9.2.2.1&vipver=1&show_copyright_off=1&newver=1&ft=artist&cluster=0&strategy=2012&encoding=utf8&rformat=json&vermerge=1&mobi=1`
    return httpFetch(url, { headers: WAPI_HEADERS }).promise.then(({ body }) => {
      const rawList = body?.abslist || []
      const list = this.handleSingerResult(rawList)
      const total = Number(body?.TOTAL || list.length) || 0
      return {
        list,
        total,
        allPage: Math.ceil(total / limit) || 1,
        limit,
        source: 'kw',
      }
    })
  },

  /**
   * 搜索专辑
   * @param {*} str 搜索关键词
   * @param {*} page 页码
   * @param {*} limit 每页数量
   */
  searchAlbum(str, page = 1, limit = 20) {
    const url = `${WAPI_BASE}/search/searchAlbumBykeyWord?key=${encodeURIComponent(str)}&pn=${page}&rn=${limit}`
    return fetchWapi(url).then((data) => {
      const rawList = data.albumList || []
      const list = this.handleAlbumResult(rawList)
      const total = Number(data.total || list.length) || 0
      return {
        list,
        total,
        allPage: Math.ceil(total / limit) || 1,
        limit,
        source: 'kw',
      }
    })
  },

  /**
   * 处理搜索歌手结果格式
   * @param {*} rawList 原始结果列表
   */
  handleSingerResult(rawList) {
    if (!Array.isArray(rawList)) return []
    return rawList.map((item) => {
      let picUrl = ''
      const rawPic = item.hts_PICPATH || item.PICPATH || item.pic || item.pic300 || ''
      if (rawPic) {
        if (/^https?:\/\//i.test(rawPic)) {
          picUrl = formatPic(rawPic)
        } else {
          const normalizedPath = String(rawPic).replace(/^120\//, '300/')
          picUrl = `https://img1.kuwo.cn/star/starheads/${normalizedPath}`
        }
      }
      return {
        id: String(item.ARTISTID || item.id || item.artistid || ''),
        name: decodeName(item.ARTIST || item.name || item.artist || ''),
        picUrl,
        albumSize: Number(item.ALBUMNUM || item.albumNum || 0) || 0,
        musicSize: Number(item.SONGNUM || item.musicNum || 0) || 0,
        source: 'kw',
      }
    })
  },

  /**
   * 处理搜索专辑结果格式
   * @param {*} rawList 原始结果列表
   */
  handleAlbumResult(rawList) {
    if (!Array.isArray(rawList)) return []
    return rawList.map((item) => ({
      id: String(item.albumid || item.id || ''),
      name: decodeName(item.album || item.name || ''),
      picUrl: formatPic(item.pic || ''),
      artistName: formatSinger(decodeName(item.artist || '')),
      artistId: item.artistid ? String(item.artistid) : '',
      size: Number(item.songNum || item.total || 0) || 0,
      publishTime: item.releaseDate || '',
      source: 'kw',
    }))
  },
}

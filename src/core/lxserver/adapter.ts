import musicSdk from '@/utils/musicSdk'
import { getLyricFromLxServer } from './client'
import { SOURCES } from './constants'

const restoreFns: Array<() => void> = []

// 与 core/music/utils.ts 中的判断保持一致：歌词需包含时间轴才算有效
const existTimeExp = /\[\d{1,2}:.*\d{1,4}\]/

/**
 * 替换原方法并保存还原闭包
 */
const patch = (target: any, key: string, wrap: (original: any) => any) => {
  if (!target || typeof target[key] != 'function') return
  const original = target[key]
  restoreFns.push(() => { target[key] = original })
  target[key] = wrap(original)
}

/**
 * 歌词包装：内置 SDK 优先，仅当内置失败或返回无效歌词时才回退 lxserver
 */
const wrapGetLyric = (source: LX.OnlineSource) => (original: any) => (songInfo: any, isGetLyricx?: boolean) => {
  const sdk = (musicSdk as any)[source]
  let requestObj: any
  try {
    requestObj = original.call(sdk, songInfo, isGetLyricx)
  } catch (err) {
    requestObj = { promise: Promise.reject(err), cancelHttp() {} }
  }

  const fallback = async(): Promise<LX.Music.LyricInfo> => getLyricFromLxServer(songInfo)
  const promise: Promise<LX.Music.LyricInfo> = requestObj.promise.then(
    async(info: LX.Music.LyricInfo): Promise<LX.Music.LyricInfo> => existTimeExp.test(info?.lyric ?? '') ? info : fallback(),
    fallback,
  )

  return {
    promise,
    cancelHttp() { (requestObj.cancelHttp as () => void)?.() },
    canceleFn() { (requestObj.cancelHttp as () => void)?.() },
  }
}

/**
 * 仅在 lxserver 模式启用期间挂载歌词兜底；切换回 JS 插件时原样恢复。
 * 搜索、歌单、排行榜、热搜、评论等数据能力继续走内置 SDK，不做替换。
 */
export const patchMusicSdk = () => {
  restoreMusicSdk()
  for (const source of SOURCES) {
    patch((musicSdk as any)[source], 'getLyric', wrapGetLyric(source))
  }
}

export const restoreMusicSdk = () => {
  while (restoreFns.length) restoreFns.pop()!()
}

import settingState from '@/store/setting/state'
import {
  getLxServerConfig,
  getLxServerVerifiedKey,
  isLxServerVerified,
  getMusicUrlFromLxServer,
  setVerifiedUsername,
  verifyLxServer,
} from './client'
import { patchMusicSdk, restoreMusicSdk } from './adapter'
import { LXSERVER_API_ID, QUALITYS, SOURCES } from './constants'

export { LXSERVER_API_ID }

export type LxServerStatus = 'idle' | 'connecting' | 'connected' | 'failed'

let status: LxServerStatus = 'idle'
let statusMessage = ''

export const getLxServerStatus = () => ({ status, message: statusMessage })

export const setLxServerStatus = (target: LxServerStatus, message = '') => {
  status = target
  statusMessage = message
}

const buildApis = () => {
  const apis: Record<string, any> = {}
  const qualityList: Record<string, LX.Quality[]> = {}

  for (const source of SOURCES) {
    qualityList[source] = QUALITYS
    // 仅播放地址走 lxserver；数据类能力（搜索/歌单/排行榜等）与歌词均保持内置 SDK
    apis[source] = {
      getMusicUrl(songInfo: any, type: LX.Quality) {
        return {
          canceleFn() {},
          promise: getMusicUrlFromLxServer(songInfo, type).then(({ url, type: targetType }) => ({ type: targetType, url })),
        }
      },
    }
  }

  return { apis, qualityList }
}

/**
 * 初始化 lxserver 在线接口，注册到全局音源 API 表
 */
export const initLxServerApi = async() => {
  const { address, token } = getLxServerConfig()
  if (!address || !token) throw new Error('请先配置 lxserver 地址和 token')

  setLxServerStatus('connecting')
  const result = await verifyLxServer(address, token)
  setVerifiedUsername(result.username, address, token)

  const { apis, qualityList } = buildApis()
  global.lx.apis = apis as any
  global.lx.qualityList = qualityList as LX.QualityList
  patchMusicSdk()
  setLxServerStatus('connected')
  global.state_event.apiSourceUpdated(LXSERVER_API_ID)
}

/**
 * 退出 lxserver 模式，清空鉴权缓存
 */
export const resetLxServerApi = () => {
  restoreMusicSdk()
  setVerifiedUsername(null)
  setLxServerStatus('idle')
}

// 地址或 token 变更时，若当前正在使用 lxserver 模式则重新校验并刷新鉴权信息
global.state_event.on('configUpdated', (keys) => {
  if (settingState.setting['common.apiSource'] != LXSERVER_API_ID) return
  if (!keys.includes('lxserver.address') && !keys.includes('lxserver.token')) return
  void initLxServerApi().catch((err: any) => {
    resetLxServerApi()
    setLxServerStatus('failed', String(err?.message ?? err))
    console.log(err)
  })
})

export { verifyLxServer, setVerifiedUsername, getMusicUrlFromLxServer, isLxServerVerified, getLxServerVerifiedKey }

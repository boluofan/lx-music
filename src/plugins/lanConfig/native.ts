import { NativeEventEmitter, NativeModules } from 'react-native'

const { LanConfigModule } = NativeModules

let cachedAddress: string | null = null
// 弹窗是否正在占用服务：预热停止时若弹窗已打开，不能把服务停掉，否则手机端提交会连接失败
let serverInUse = false

/** 读取预热缓存的地址（供弹窗首帧秒显二维码） */
export const getCachedLanConfigAddress = () => cachedAddress

/** 标记服务是否被弹窗占用，预热停止时据此避让 */
export const setLanConfigInUse = (inUse: boolean) => { serverInUse = inUse }

/** 启动局域网配置服务，返回二维码地址（http://IP:端口），失败时返回 null */
export const startLanConfigServer = async(): Promise<string | null> => {
  if (!LanConfigModule) return null
  try {
    const address = await LanConfigModule.startServer() as string
    if (address) cachedAddress = address
    return address
  } catch {
    return null
  }
}

/** 停止局域网配置服务（保留地址缓存，供下次秒显） */
export const stopLanConfigServer = () => {
  LanConfigModule?.stopServer?.()
}

/** 预热地址：临时启动一次拿到地址后立即停止，不常驻。弹窗已打开时不停止 */
export const prewarmLanConfigAddress = async() => {
  await startLanConfigServer()
  if (!serverInUse) stopLanConfigServer()
}

type SourceScriptHandler = (script: string) => void
type SourceUrlHandler = (url: string) => void
type LxserverHandler = (address: string, token: string) => void
type SearchHandler = (keyword: string) => void
type SyncHandler = (host: string, code: string) => void
type DislikeRulesHandler = (rules: string) => void

/**
 * 订阅手机端提交的六类配置。
 * 返回取消订阅函数，重复调用会先移除旧监听，避免多次注册。
 */
export const subscribeLanConfig = (handlers: {
  onSourceScript: SourceScriptHandler
  onSourceUrl: SourceUrlHandler
  onLxserver: LxserverHandler
  onSearch: SearchHandler
  onSync: SyncHandler
  onDislikeRules: DislikeRulesHandler
}): (() => void) => {
  if (!LanConfigModule) return () => {}
  // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
  const emitter = new NativeEventEmitter(LanConfigModule)
  const subs = [
    emitter.addListener('lan-config-source-script', (e: { script: string }) => { handlers.onSourceScript(e.script) }),
    emitter.addListener('lan-config-source', (e: { url: string }) => { handlers.onSourceUrl(e.url) }),
    emitter.addListener('lan-config-lxserver', (e: { address: string, token: string }) => { handlers.onLxserver(e.address, e.token) }),
    emitter.addListener('lan-config-search', (e: { keyword: string }) => { handlers.onSearch(e.keyword) }),
    emitter.addListener('lan-config-sync', (e: { host: string, code: string }) => { handlers.onSync(e.host, e.code) }),
    emitter.addListener('lan-config-dislike-rules', (e: { rules: string }) => { handlers.onDislikeRules(e.rules) }),
  ]
  return () => { for (const sub of subs) sub.remove() }
}

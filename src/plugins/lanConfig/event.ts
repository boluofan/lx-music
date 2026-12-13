/**
 * 局域网配置的独立事件总线，不依赖上游 app_event，避免改动核心事件类型定义。
 * 仅用于「手机端提交搜索关键字」时通知搜索页执行搜索。
 */
type Handler = (keyword: string) => void

const listeners = new Set<Handler>()
// 切到搜索页时组件可能尚未挂载，先缓存关键字，挂载订阅后补发
let pendingKeyword: string | null = null

export const onLanConfigSearch = (handler: Handler): (() => void) => {
  listeners.add(handler)
  if (pendingKeyword !== null) {
    const keyword = pendingKeyword
    pendingKeyword = null
    handler(keyword)
  }
  return () => { listeners.delete(handler) }
}

export const emitLanConfigSearch = (keyword: string) => {
  if (listeners.size === 0) {
    pendingKeyword = keyword
    return
  }
  for (const handler of listeners) handler(keyword)
}

type SubmittedHandler = () => void

const submittedListeners = new Set<SubmittedHandler>()

/** 订阅「手机端提交完成」事件，用于提交后自动关闭二维码弹窗 */
export const onLanConfigSubmitted = (handler: SubmittedHandler): (() => void) => {
  submittedListeners.add(handler)
  return () => { submittedListeners.delete(handler) }
}

export const emitLanConfigSubmitted = () => {
  // 稍作延迟，让服务先把响应写回手机端，再关闭弹窗停止服务
  setTimeout(() => {
    for (const handler of submittedListeners) handler()
  }, 300)
}

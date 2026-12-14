/**
 * 带重试的异步取数包装。
 * 各音源接口偶发失败（网络抖动或接口限流，如 kw 返回 429 超过阈值），
 * 失败时按较长间隔重试可显著提升成功率，避免详情页间歇性显示加载失败。
 * 限流恢复通常需要秒级时间，因此默认退避间隔偏大。
 * @param task 取数任务
 * @param retryCount 额外重试次数
 * @param baseDelay 首次重试的间隔（毫秒），后续按倍数递增
 */
export const withRetry = async<T>(
  task: () => Promise<T>,
  retryCount = 2,
  baseDelay = 1200,
): Promise<T> => {
  let lastError: unknown
  for (let attempt = 0; attempt <= retryCount; attempt++) {
    try {
      return await task()
    } catch (error) {
      lastError = error
      if (attempt < retryCount) {
        await new Promise(resolve => setTimeout(resolve, baseDelay * (attempt + 1)))
      }
    }
  }
  throw lastError
}

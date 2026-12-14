import { similar } from '@/utils/common'

/** 可参与音源轮转的搜索结果项 */
interface SortableItem {
  source: LX.OnlineSource
}

/**
 * 计算关键词与单段文本的匹配度（0~1）：
 * 完全相等记 1 分，包含关系至少 0.9 分，其余用编辑距离相似度。
 * @param keyword 搜索关键词
 * @param text 待匹配文本
 */
const textMatchScore = (keyword: string, text: string): number => {
  if (!text) return 0
  const k = keyword.trim().toLowerCase()
  if (!k) return 0
  const t = text.toLowerCase()
  if (t === k) return 1
  let score = similar(k, t)
  if (t.includes(k) || k.includes(t)) score = Math.max(score, 0.9)
  return score
}

/**
 * 计算候选项与关键词的综合匹配度：多个文本维度（歌名、歌手、别名等）取最高分。
 * @param keyword 搜索关键词
 * @param texts 参与匹配的文本维度
 */
export const getMatchScore = (keyword: string, texts: string[]): number => {
  let score = 0
  for (const text of texts) score = Math.max(score, textMatchScore(keyword, text))
  return score
}

/**
 * 将匹配度相同的候选按音源轮转交错，避免同一音源连排成大块。
 * 轮转顺序只用于遍历，不代表音源优先级。
 * @param items 同分候选
 * @param sourceOrder 音源轮转顺序
 */
export const interleaveBySource = <T extends SortableItem>(
  items: T[],
  sourceOrder: (LX.OnlineSource | 'all')[],
): T[] => {
  const groups = new Map<LX.OnlineSource, T[]>()
  for (const item of items) {
    const group = groups.get(item.source) ?? []
    group.push(item)
    groups.set(item.source, group)
  }
  // 优先按已配置的音源顺序轮转，未纳入配置的音源追加在末尾
  const orderedSources = sourceOrder.filter((s): s is LX.OnlineSource => s !== 'all' && groups.has(s))
  for (const source of groups.keys()) {
    if (!orderedSources.includes(source)) orderedSources.push(source)
  }
  const result: T[] = []
  let remaining = items.length
  while (remaining > 0) {
    let picked = false
    for (const source of orderedSources) {
      const group = groups.get(source)
      if (group?.length) {
        result.push(group.shift()!)
        remaining--
        picked = true
      }
    }
    if (!picked) break
  }
  return result
}

/**
 * 聚合搜索结果通用排序：先按综合匹配度降序，同分候选再按音源轮转交错。
 * @param list 待排序列表
 * @param keyword 搜索关键词
 * @param getTexts 取候选项参与匹配的文本维度
 * @param sourceOrder 音源轮转顺序
 */
export const sortSearchList = <T extends SortableItem>(
  list: T[],
  keyword: string,
  getTexts: (item: T) => string[],
  sourceOrder: (LX.OnlineSource | 'all')[],
): T[] => {
  const buckets = new Map<number, T[]>()
  for (const item of list) {
    const score = getMatchScore(keyword, getTexts(item))
    const bucket = buckets.get(score) ?? []
    bucket.push(item)
    buckets.set(score, bucket)
  }
  const scores = [...buckets.keys()].sort((a, b) => b - a)
  const result: T[] = []
  for (const score of scores) result.push(...interleaveBySource(buckets.get(score)!, sourceOrder))
  return result
}

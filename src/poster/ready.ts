import type { YearData } from '../types'

/**
 * 海报可生成的条件：GOTY 存在，且所有奖项（含特别奖）都有获奖作品和获奖理由。
 * 2027 这种还没定下来的年份返回 false。
 */
export function isPosterReady(data: YearData): boolean {
  const goty = data.awards.find(award => award.id === 'goty')
  if (!goty || !goty.winner?.name || !goty.reason?.trim()) return false
  const all = [...data.awards, ...(data.specialAward ? [data.specialAward] : [])]
  return all.every(award => Boolean(award.winner?.name) && Boolean(award.reason?.trim()))
}

/** MOST ANTICIPATED：每年年末留下的下一年期待清单。状态和内容都在 /anticipated 页面里改。 */

export const ANTICIPATED_STATUSES = ['planned', 'playing', 'watching', 'completed', 'unrealized'] as const
export type AnticipatedStatus = typeof ANTICIPATED_STATUSES[number]

export const ANTICIPATED_STATUS_LABEL: Record<AnticipatedStatus, string> = {
  planned: '计划游玩',
  playing: '游玩中',
  watching: '观察中',
  completed: '已完成',
  unrealized: '暂未实现',
}

export interface AnticipatedGame {
  id: string
  name: string
  image?: string | null
  note: string
  category?: string | null
  status: AnticipatedStatus
}

export interface AnticipatedYear {
  year: number
  games: AnticipatedGame[]
}

/** API 不可用时的本地兜底，和 migration 0010 的初始名单一致 */
export const ANTICIPATED_FALLBACK: AnticipatedYear[] = [
  {
    year: 2027,
    games: [
      {
        id: 'mass-effect-le',
        name: 'Mass Effect Legendary Edition',
        image: null,
        note: '开启一段完整的科幻 RPG 旅程。',
        category: '系列体验 / RPG',
        status: 'planned',
      },
      {
        id: 'trails',
        name: '轨迹系列',
        image: null,
        note: '继续探索法尔科姆的世界。',
        category: 'JRPG / 系列体验',
        status: 'planned',
      },
      {
        id: 'ys',
        name: '伊苏系列',
        image: null,
        note: '接着亚特鲁的冒险：伊苏 IX、伊苏 X、伊苏：树海，一段一段补上。',
        category: '动作 RPG / 系列体验',
        status: 'planned',
      },
      {
        id: 'cyberpunk-2077',
        name: 'Cyberpunk 2077',
        image: null,
        note: '终于进入夜之城。',
        category: '开放世界 / RPG',
        status: 'planned',
      },
      {
        id: 'the-expanse-osiris-reborn',
        name: 'The Expanse: Osiris Reborn',
        image: null,
        note: '期待这段新的太空冒险。',
        category: '太空 RPG',
        status: 'planned',
      },
      {
        id: 'exodus',
        name: 'EXODUS',
        image: null,
        note: '如果最终评价不错，就准备体验。',
        category: '太空 RPG',
        status: 'watching',
      },
    ],
  },
]

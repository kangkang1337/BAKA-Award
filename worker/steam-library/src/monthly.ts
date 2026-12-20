/**
 * 月报聚合。输入是按日期的采样，输出是「能公开、且不撒谎」的月度统计。
 *
 * 原则：
 * - 时长只认累计时长的差值，不拿 playtime_2weeks 推断月度总时长
 * - 月初、月末两端都有采样的游戏照常比较；中途加入的按月内从 0 起算，移出的单独列出
 * - 累计时长倒退（Steam 侧异常）的游戏跳过，不当成 0 或负数
 * - 成就只统计 ready 的游戏，unavailable / unsupported 不计入分母；
 *   月内新入库的游戏从 0 起算（买来就玩的成就不会被漏掉）
 */

export interface DailyTotal {
  date: string
  minutes: number
  games: number
}

export interface GameSample {
  appId: number
  name: string
  minutes: number
  achievementUnlocked: number | null
  achievementTotal: number | null
  achievementStatus: string
}

export interface MonthlyInput {
  month: string
  daily: DailyTotal[]
  first: { date: string; games: Map<number, GameSample> } | null
  last: { date: string; games: Map<number, GameSample> } | null
  /** 每个采样日玩得最多的那款（Date 无游戏数据时 appId 为 null） */
  calendar?: CalendarDay[]
}

/** 日历里的一款游戏：当天相对上一个采样日增长了多少分钟。 */
export interface CalendarGame {
  appId: number
  name: string
  minutes: number
}

/**
 * 日历格子：这一天玩得最多的游戏，以及点开后的当天详情。
 *
 * `appId` 为 null 表示这一天有采样但算不出增量（缺前一天基准），
 * 和「没有采样」是两回事，页面上要分开表达。
 */
export interface CalendarDay {
  date: string
  appId: number | null
  name: string | null
  minutes: number | null
  /** 当天累计增长的分钟数（所有游戏之和） */
  totalMinutes: number
  /** 当天有时长增长的游戏，按时长降序 */
  games: CalendarGame[]
  /** 当天新增的成就数；两端任意一端不是 ready 时为 null（未知，不是 0） */
  achievements: number | null
}

/** 月度里程碑：本月值得一提的几件事，没触发就不出现。 */
export interface Milestone {
  kind: 'new-game' | 'perfect' | 'achievement'
  appId: number
  name: string
  detail: string
}

/** 一款游戏在某个区间里的合计（游戏名 + 时长）。 */
export interface GameSlice {
  appId: number
  name: string
  minutes: number
}

export interface MonthlyReport {
  month: string
  status: 'ready' | 'insufficient' | 'empty'
  coverage: { start: string; end: string; sampledDays: number } | null
  totals: {
    playtimeMinutes: number | null
    comparedGames: number
    addedGames: number
    removedGames: number
    skippedRegressions: number
  }
  active: { appId: number; name: string; minutes: number }[]
  achievements: { unlocked: number | null; comparedGames: number } | null
  daily: DailyTotal[]
  calendar: CalendarDay[]
  milestones: Milestone[]
  /** 月末有、月初没有的游戏（入手） */
  acquired: { appId: number; name: string }[]
  /** 这段时间里有时长增长的每款游戏，按时长降序 */
  played: GameSlice[]
  activeDays: number
  notes: string[]
}

const sumMinutes = (games: Map<number, GameSample>) => {
  let total = 0
  for (const game of games.values()) total += game.minutes
  return total
}

export function buildMonthlyReport(input: MonthlyInput): MonthlyReport {
  const notes: string[] = []
  const daily = [...input.daily].sort((left, right) => left.date.localeCompare(right.date))
  const calendar = input.calendar ?? []

  if (!daily.length) {
    return {
      month: input.month,
      status: 'empty',
      coverage: null,
      totals: { playtimeMinutes: null, comparedGames: 0, addedGames: 0, removedGames: 0, skippedRegressions: 0 },
      active: [],
      achievements: null,
      daily: [],
      calendar,
      milestones: [],
      acquired: [],
      played: [],
      activeDays: 0,
      notes: ['这个月还没有记录'],
    }
  }

  const coverage = { start: daily[0]!.date, end: daily[daily.length - 1]!.date, sampledDays: daily.length }

  // 只有一天采样时，任何「月度增量」都算不出来
  if (!input.first || !input.last || input.first.date === input.last.date) {
    return {
      month: input.month,
      status: 'insufficient',
      coverage,
      totals: { playtimeMinutes: null, comparedGames: 0, addedGames: 0, removedGames: 0, skippedRegressions: 0 },
      active: [],
      achievements: null,
      daily,
      calendar,
      milestones: [],
      acquired: [],
      played: [],
      activeDays: 0,
      notes: ['记录还太少，暂时算不出这一个月的变化'],
    }
  }

  let compared = 0
  let regressions = 0
  let unlockedDelta = 0
  let achievementCompared = 0
  const gaps: { appId: number; name: string; minutes: number }[] = []

  for (const [appId, end] of input.last.games) {
    const start = input.first.games.get(appId)
    // 月内新买的游戏没有月初基线，但月初时长等价于 0，
    // 所以本月玩了多少增量就是多少，可以照常参与排名。
    const startMinutes = start ? start.minutes : 0
    const delta = end.minutes - startMinutes
    if (delta < 0) { regressions += 1; continue }
    if (start) compared += 1
    if (delta > 0) gaps.push({ appId, name: end.name, minutes: delta })
    // 成就只在两端都拿到 ready 时才算；月内新入库的游戏月初视为 0
    if (start) {
      if (start.achievementStatus === 'ready' && end.achievementStatus === 'ready'
        && start.achievementUnlocked !== null && end.achievementUnlocked !== null) {
        achievementCompared += 1
        unlockedDelta += Math.max(0, end.achievementUnlocked - start.achievementUnlocked)
      }
    } else if (end.achievementStatus === 'ready' && end.achievementUnlocked !== null) {
      achievementCompared += 1
      unlockedDelta += Math.max(0, end.achievementUnlocked)
    }
  }

  let addedGames = 0
  for (const appId of input.last.games.keys()) if (!input.first.games.has(appId)) addedGames += 1
  let removedGames = 0
  for (const appId of input.first.games.keys()) if (!input.last.games.has(appId)) removedGames += 1

  // 里程碑：只在两端对比能说清的前提下挑几件值得记的事
  const milestones: Milestone[] = []
  const newcomers: { appId: number; name: string }[] = []
  let hunter: { appId: number; name: string; gained: number } | null = null

  for (const [appId, end] of input.last.games) {
    const start = input.first.games.get(appId)
    if (!start) {
      newcomers.push({ appId, name: end.name })
      // 月内新买且已经玩出成就的，也要能参与「本月新解锁最多」
      if (end.achievementStatus === 'ready' && end.achievementUnlocked !== null && end.achievementUnlocked > 0
        && (!hunter || end.achievementUnlocked > hunter.gained)) {
        hunter = { appId, name: end.name, gained: end.achievementUnlocked }
      }
      continue
    }
    // 本月达成全成就：月末解锁数等于总数，而月初还不是
    if (end.achievementStatus === 'ready' && end.achievementUnlocked !== null
      && end.achievementTotal !== null && end.achievementTotal > 0
      && end.achievementUnlocked >= end.achievementTotal
      && !(start.achievementStatus === 'ready' && start.achievementUnlocked !== null
        && start.achievementTotal !== null && start.achievementUnlocked >= start.achievementTotal)) {
      milestones.push({ kind: 'perfect', appId, name: end.name, detail: `本月达成 ${end.achievementTotal} 个成就全收集` })
    }
    // 本月新增成就最多的那款
    if (start.achievementStatus === 'ready' && end.achievementStatus === 'ready'
      && start.achievementUnlocked !== null && end.achievementUnlocked !== null) {
      const gained = end.achievementUnlocked - start.achievementUnlocked
      if (gained > 0 && (!hunter || gained > hunter.gained)) hunter = { appId, name: end.name, gained }
    }
  }

  for (const game of newcomers.slice(0, 3)) {
    milestones.push({ kind: 'new-game', appId: game.appId, name: game.name, detail: '本月第一次出现在库里' })
  }
  if (hunter) milestones.push({ kind: 'achievement', appId: hunter.appId, name: hunter.name, detail: `本月新解锁 ${hunter.gained} 个成就` })

  // 这段时间里玩过的每一款：从日历按 AppID 汇总，比只取 Top 5 更完整
  const playedMap = new Map<number, GameSlice>()
  for (const day of calendar) {
    for (const game of day.games) {
      const entry = playedMap.get(game.appId) ?? { appId: game.appId, name: game.name, minutes: 0 }
      entry.minutes += game.minutes
      playedMap.set(game.appId, entry)
    }
  }
  const played = [...playedMap.values()].sort((left, right) => right.minutes - left.minutes)
  const acquired = newcomers

  const playtimeMinutes = sumMinutes(input.last.games) - sumMinutes(input.first.games)
  if (addedGames || removedGames) notes.push('月初到月末有游戏新增或移出；新增的按本月实际游玩计入排名，成就从 0 起算')
  if (regressions) notes.push(`${regressions} 款游戏的累计时长出现倒退，已跳过`)
  if (daily.length < 2) notes.push('记录天数太少，趋势仅供参考')

  // 活跃天数：相邻采样之间总时长增加的次数（首日有时长也算一天）
  let activeDays = daily[0]!.minutes > 0 ? 1 : 0
  for (let index = 1; index < daily.length; index += 1) {
    if (daily[index]!.minutes > daily[index - 1]!.minutes) activeDays += 1
  }

  gaps.sort((left, right) => right.minutes - left.minutes)

  return {
    month: input.month,
    status: 'ready',
    coverage,
    totals: {
      playtimeMinutes: playtimeMinutes >= 0 ? playtimeMinutes : null,
      comparedGames: compared,
      addedGames,
      removedGames,
      skippedRegressions: regressions,
    },
    active: gaps.slice(0, 5),
    achievements: achievementCompared > 0 ? { unlocked: unlockedDelta, comparedGames: achievementCompared } : null,
    daily,
    calendar,
    milestones,
    acquired,
    played,
    activeDays,
    notes,
  }
}

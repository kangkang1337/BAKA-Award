import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildMonthlyReport, type GameSample } from '../worker/steam-library/src/monthly.ts'

const game = (appId: number, name: string, minutes: number, unlocked: number | null = null, status = 'ready', total: number | null = null): GameSample =>
  ({ appId, name, minutes, achievementUnlocked: unlocked, achievementTotal: total, achievementStatus: status })

const day = (date: string, minutes: number, games: number) => ({ date, minutes, games })

test('an empty month is reported as empty, not as zero', () => {
  const report = buildMonthlyReport({ month: '2026-12', daily: [], first: null, last: null })
  assert.equal(report.status, 'empty')
  assert.equal(report.totals.playtimeMinutes, null)
  assert.equal(report.coverage, null)
})

test('a single sample cannot produce a monthly delta', () => {
  const games = new Map([[1, game(1, 'A', 100)]])
  const report = buildMonthlyReport({
    month: '2026-12',
    daily: [day('2026-12-06', 100, 1)],
    first: { date: '2026-12-06', games },
    last: { date: '2026-12-06', games },
  })
  assert.equal(report.status, 'insufficient')
  assert.equal(report.totals.playtimeMinutes, null)
  assert.equal(report.coverage?.sampledDays, 1)
})

test('two boundaries produce playtime deltas and a ranking', () => {
  const first = new Map([
    [1, game(1, 'Portal 2', 100, 10)],
    [2, game(2, 'Hades', 200, 5)],
  ])
  const last = new Map([
    [1, game(1, 'Portal 2', 400, 18)],
    [2, game(2, 'Hades', 260, 5)],
  ])
  const report = buildMonthlyReport({
    month: '2026-12',
    daily: [day('2026-12-06', 300, 2), day('2026-12-20', 400, 2), day('2026-12-31', 660, 2)],
    first: { date: '2026-12-06', games: first },
    last: { date: '2026-12-31', games: last },
  })
  assert.equal(report.status, 'ready')
  assert.equal(report.totals.playtimeMinutes, 360)
  assert.equal(report.totals.comparedGames, 2)
  assert.deepEqual(report.active.map((entry) => entry.appId), [1, 2])
  assert.equal(report.active[0]!.minutes, 300)
  assert.equal(report.achievements?.unlocked, 8)
  assert.equal(report.achievements?.comparedGames, 2)
  // 三个采样日都出现正增长：300 → 400 → 660
  assert.equal(report.activeDays, 3)
})

test('games added mid-month are ranked by what was played since they arrived', () => {
  const first = new Map([[1, game(1, 'Portal 2', 100)]])
  const last = new Map([
    [1, game(1, 'Portal 2', 150)],
    [9, game(9, 'Brand New', 40)],
  ])
  const report = buildMonthlyReport({
    month: '2026-12',
    daily: [day('2026-12-06', 100, 1), day('2026-12-31', 190, 2)],
    first: { date: '2026-12-06', games: first },
    last: { date: '2026-12-31', games: last },
  })
  assert.equal(report.totals.addedGames, 1)
  assert.equal(report.totals.removedGames, 0)
  // 月初没有这款游戏，等同于月初时长 0，本月玩的 40 分钟就是它的增量
  assert.deepEqual(report.active.map((entry) => entry.appId), [1, 9], '新买的游戏也参与排名')
  assert.equal(report.active.find((entry) => entry.appId === 9)?.minutes, 40)
  assert.equal(report.totals.comparedGames, 1, '对比数仍然只算两端都在库里的游戏')
  assert.ok(report.notes.some((note) => note.includes('移出')))
})

test('a game bought and played this month can top the ranking', () => {
  const first = new Map([[1, game(1, 'Old Favorite', 100)]])
  const last = new Map([
    [1, game(1, 'Old Favorite', 110)],
    [9, game(9, 'Impulse Buy', 600)],
  ])
  const report = buildMonthlyReport({
    month: '2026-12',
    daily: [day('2026-12-06', 100, 1), day('2026-12-31', 710, 2)],
    first: { date: '2026-12-06', games: first },
    last: { date: '2026-12-31', games: last },
  })
  assert.equal(report.active[0]?.appId, 9, '月内新买且玩得最多，应当成为本月之最')
  assert.equal(report.active[0]?.minutes, 600)
})

test('a regression in cumulative playtime is skipped, not counted as zero', () => {
  const first = new Map([
    [1, game(1, 'Portal 2', 500)],
    [2, game(2, 'Hades', 200)],
  ])
  const last = new Map([
    [1, game(1, 'Portal 2', 480)],
    [2, game(2, 'Hades', 230)],
  ])
  const report = buildMonthlyReport({
    month: '2026-12',
    daily: [day('2026-12-06', 700, 2), day('2026-12-31', 710, 2)],
    first: { date: '2026-12-06', games: first },
    last: { date: '2026-12-31', games: last },
  })
  assert.equal(report.totals.skippedRegressions, 1)
  assert.equal(report.totals.comparedGames, 1, '倒退的那款不参与比较')
  assert.deepEqual(report.active.map((entry) => entry.appId), [2])
})

test('achievements are only compared when both sides are ready', () => {
  const first = new Map([
    [1, game(1, 'Ready', 100, 3, 'ready')],
    [2, game(2, 'Unavailable', 100, null, 'unavailable')],
  ])
  const last = new Map([
    [1, game(1, 'Ready', 120, 9, 'ready')],
    [2, game(2, 'Unavailable', 120, null, 'unavailable')],
  ])
  const report = buildMonthlyReport({
    month: '2026-12',
    daily: [day('2026-12-06', 200, 2), day('2026-12-31', 240, 2)],
    first: { date: '2026-12-06', games: first },
    last: { date: '2026-12-31', games: last },
  })
  assert.equal(report.achievements?.comparedGames, 1)
  assert.equal(report.achievements?.unlocked, 6)
})

test('milestones pick a full clear and the biggest achievement gain', () => {
  const first = new Map([
    [1, game(1, 'Portal 2', 100, 5, 'ready', 50)],
    [2, game(2, 'Hades', 200, 40, 'ready', 40)],
    [3, game(3, 'Old Timer', 300, 10, 'ready', 10)],
  ])
  const last = new Map([
    [1, game(1, 'Portal 2', 400, 50, 'ready', 50)],   // 本月全成就
    [2, game(2, 'Hades', 260, 43, 'ready', 40)],      // 本月 +3
    [3, game(3, 'Old Timer', 300, 10, 'ready', 10)],
    [9, game(9, 'Brand New', 40, 0, 'ready', 12)],    // 本月新游戏
  ])
  const report = buildMonthlyReport({
    month: '2026-12',
    daily: [day('2026-12-06', 600, 3), day('2026-12-31', 650, 4)],
    first: { date: '2026-12-06', games: first },
    last: { date: '2026-12-31', games: last },
  })
  const kinds = report.milestones.map((item) => item.kind)
  assert.ok(kinds.includes('perfect'))
  assert.ok(kinds.includes('new-game'))
  assert.ok(kinds.includes('achievement'))
  const perfect = report.milestones.find((item) => item.kind === 'perfect')
  assert.equal(perfect?.appId, 1, '只有本月从 5/50 变成 50/50 的才是「本月达成」')
  const hunter = report.milestones.find((item) => item.kind === 'achievement')
  assert.equal(hunter?.appId, 1, 'Portal 2 +45 应该胜过 Hades +3')
})

test('no milestones when nothing notable happened', () => {
  const games = new Map([[1, game(1, 'Steady', 100, 5)]])
  const report = buildMonthlyReport({
    month: '2026-12',
    daily: [day('2026-12-06', 100, 1), day('2026-12-31', 150, 1)],
    first: { date: '2026-12-06', games },
    last: { date: '2026-12-31', games: new Map([[1, game(1, 'Steady', 150, 5)]]) },
  })
  assert.deepEqual(report.milestones, [])
})

test('acquired lists new arrivals and played lists everything with a gain', () => {
  const first = new Map([[1, game(1, 'Old Timer', 100)]])
  const last = new Map([
    [1, game(1, 'Old Timer', 160)],
    [9, game(9, 'Brand New', 40)],
  ])
  const report = buildMonthlyReport({
    month: '2026-12',
    daily: [day('2026-12-06', 100, 1), day('2026-12-31', 200, 2)],
    calendar: [
      { date: '2026-12-06', appId: 1, name: 'Old Timer', minutes: 60, totalMinutes: 60, games: [{ appId: 1, name: 'Old Timer', minutes: 60 }], achievements: null },
      { date: '2026-12-07', appId: 9, name: 'Brand New', minutes: 40, totalMinutes: 40, games: [{ appId: 9, name: 'Brand New', minutes: 40 }], achievements: null },
    ],
    first: { date: '2026-12-06', games: first },
    last: { date: '2026-12-31', games: last },
  })
  assert.deepEqual(report.acquired.map((item) => item.appId), [9], '只有月末新出现的那款算入手')
  assert.deepEqual(report.played.map((item) => `${item.appId}:${item.minutes}`), ['1:60', '9:40'], '按累计时长降序')
})

test('calendar entries survive every report state', () => {
  const calendar = [
    { date: '2026-12-06', appId: null, name: null, minutes: null, totalMinutes: 0, games: [], achievements: null },
    {
      date: '2026-12-07',
      appId: 730,
      name: 'Counter-Strike 2',
      minutes: 42,
      totalMinutes: 55,
      games: [
        { appId: 730, name: 'Counter-Strike 2', minutes: 42 },
        { appId: 620, name: 'Portal 2', minutes: 13 },
      ],
      achievements: 3,
    },
  ]
  // 只有一天采样：仍然要把日历带出来，页面才能画出「这天在休息」
  const single = buildMonthlyReport({
    month: '2026-12',
    daily: [day('2026-12-06', 100, 1)],
    first: { date: '2026-12-06', games: new Map([[1, game(1, 'A', 100)]]) },
    last: { date: '2026-12-06', games: new Map([[1, game(1, 'A', 100)]]) },
    calendar,
  })
  assert.equal(single.status, 'insufficient')
  assert.deepEqual(single.calendar, calendar)

  const empty = buildMonthlyReport({ month: '2026-12', daily: [], first: null, last: null, calendar })
  assert.equal(empty.status, 'empty')
  assert.deepEqual(empty.calendar, calendar)
})

test('a game bought mid-month contributes its achievements from zero', () => {
  const first = new Map([
    [1, game(1, 'Old Favorite', 100, 10, 'ready', 50)],
  ])
  const last = new Map([
    [1, game(1, 'Old Favorite', 120, 12, 'ready', 50)],
    [9, game(9, '这是谐音梗', 96, 45, 'ready', 1000)],
    [10, game(10, 'No Data', 5, null, 'unavailable')],
  ])
  const report = buildMonthlyReport({
    month: '2026-12',
    daily: [day('2026-12-06', 100, 1), day('2026-12-20', 221, 3)],
    first: { date: '2026-12-06', games: first },
    last: { date: '2026-12-20', games: last },
  })
  assert.equal(report.achievements?.unlocked, 2 + 45)
  assert.equal(report.achievements?.comparedGames, 2, '月内新买的 ready 游戏计入；unavailable 不计')
  const hunter = report.milestones.find((item) => item.kind === 'achievement')
  assert.equal(hunter?.appId, 9, '月内新买的 45 个成就应该成为本月新解锁最多')
  assert.match(hunter?.detail ?? '', /45/)
})

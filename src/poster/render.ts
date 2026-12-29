import type { Award, YearData } from '../types'
import { isPosterReady } from './ready'
import { DECORATION_KINDS, drawDecoration, type DecorationKind } from './decorations'

export interface PosterSegment {
  id: string
  label: string
  filename: string
  width: number
  height: number
  blob: Blob
}

type ProgressCallback = (label: string, current: number, total: number) => void

const POSTER_WIDTH = 2400
const SIDE = 140
const CONTENT_WIDTH = POSTER_WIDTH - SIDE * 2
const TOP_PAD = 140
const BOTTOM_PAD = 240
const BLOCK_GAP = 100
const MAX_SEGMENT_HEIGHT = 6800

const SERIF = 'Georgia, "Noto Serif SC", "Songti SC", "SimSun", serif'
const MONO = '"Cascadia Code", ui-monospace, Consolas, "Microsoft YaHei", monospace'

interface Palette {
  bg: string
  fg: string
  accent: string
  accentSoft: string
  muted: string
  grid: string
  sans: string
}

function paletteOf(data: YearData): Palette {
  const theme = data.theme
  return {
    bg: theme.background,
    fg: theme.foreground,
    accent: theme.accent,
    accentSoft: theme.accentSecondary ?? theme.accent,
    muted: theme.secondary,
    grid: theme.grid,
    sans: theme.typography,
  }
}

interface FlowItem {
  height: number
  paint(ctx: CanvasRenderingContext2D, top: number): void
}

interface Block {
  height: number
  draw(ctx: CanvasRenderingContext2D, top: number): void
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    if (!paragraph) { lines.push(''); continue }
    let line = ''
    for (const char of paragraph) {
      if (!line) { line = char; continue }
      if (ctx.measureText(line + char).width > maxWidth) {
        lines.push(line)
        line = char
      } else {
        line += char
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

function textItem(measure: CanvasRenderingContext2D, text: string, opts: {
  font: string
  color: string
  lineHeight: number
  gapBefore?: number
  gapAfter?: number
  maxWidth?: number
  align?: 'left' | 'center'
  wrap?: boolean
}): FlowItem {
  measure.font = opts.font
  const lines = opts.wrap === false
    ? text.split('\n')
    : wrapLines(measure, text, opts.maxWidth ?? CONTENT_WIDTH)
  const gapBefore = opts.gapBefore ?? 0
  const gapAfter = opts.gapAfter ?? 0
  return {
    height: gapBefore + lines.length * opts.lineHeight + gapAfter,
    paint(ctx, top) {
      ctx.font = opts.font
      ctx.fillStyle = opts.color
      ctx.textBaseline = 'top'
      let y = top + gapBefore
      for (const line of lines) {
        const x = opts.align === 'center'
          ? Math.max(0, (CONTENT_WIDTH - ctx.measureText(line).width) / 2)
          : 0
        ctx.fillText(line, x, y)
        y += opts.lineHeight
      }
    },
  }
}

function imageItem(img: HTMLImageElement, opts: {
  maxWidth: number
  maxHeight?: number
  gapBefore?: number
  gapAfter?: number
  align?: 'left' | 'center'
}): FlowItem {
  const ratio = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1.6
  let width = opts.maxWidth
  let height = width / ratio
  if (opts.maxHeight && height > opts.maxHeight) {
    height = opts.maxHeight
    width = height * ratio
  }
  const gapBefore = opts.gapBefore ?? 0
  const gapAfter = opts.gapAfter ?? 0
  return {
    height: gapBefore + height + gapAfter,
    paint(ctx, top) {
      const x = opts.align === 'center' ? Math.max(0, (CONTENT_WIDTH - width) / 2) : 0
      ctx.drawImage(img, x, top + gapBefore, width, height)
    },
  }
}

function ruleItem(color: string, opts: { gapBefore?: number; gapAfter?: number; thickness?: number } = {}): FlowItem {
  const thickness = opts.thickness ?? 2
  const gapBefore = opts.gapBefore ?? 0
  const gapAfter = opts.gapAfter ?? 0
  return {
    height: gapBefore + thickness + gapAfter,
    paint(ctx, top) {
      ctx.fillStyle = color
      ctx.fillRect(0, top + gapBefore, CONTENT_WIDTH, thickness)
    },
  }
}

function blockFromItems(items: FlowItem[]): Block {
  const height = items.reduce((sum, item) => sum + item.height, 0)
  return {
    height,
    draw(ctx, top) {
      let y = top
      for (const item of items) {
        item.paint(ctx, y)
        y += item.height
      }
    },
  }
}

/** 左侧文字 + 右侧倾斜的嘉宾立绘；没有立绘时就是普通的一行文字。 */
function headerWithGuest(leftItems: FlowItem[], guest: HTMLImageElement | null, opts: { boxWidth: number; boxHeight: number; rotate: number }): FlowItem {
  const leftHeight = leftItems.reduce((sum, item) => sum + item.height, 0)
  const paintLeft = (ctx: CanvasRenderingContext2D, top: number) => {
    let y = top
    for (const item of leftItems) {
      item.paint(ctx, y)
      y += item.height
    }
  }
  if (!guest) return { height: leftHeight, paint: paintLeft }

  const ratio = guest.naturalWidth > 0 && guest.naturalHeight > 0 ? guest.naturalWidth / guest.naturalHeight : 1
  let width = opts.boxWidth
  let height = width / ratio
  if (height > opts.boxHeight) {
    height = opts.boxHeight
    width = height * ratio
  }
  const rowHeight = Math.max(leftHeight, height + 36)
  const centerX = CONTENT_WIDTH - opts.boxWidth / 2 - 4
  return {
    height: rowHeight,
    paint(ctx, top) {
      paintLeft(ctx, top)
      ctx.save()
      ctx.translate(centerX, top + rowHeight / 2)
      ctx.rotate(opts.rotate)
      ctx.drawImage(guest, -width / 2, -height / 2, width, height)
      ctx.restore()
    },
  }
}

function buildCoverBlock(measure: CanvasRenderingContext2D, data: YearData, portrait: HTMLImageElement | null, p: Palette): Block {
  const items: FlowItem[] = []
  items.push(textItem(measure, 'BAKA AWARD · YEAR IN GAMES', {
    font: `600 36px ${MONO}`, color: p.accent, lineHeight: 50, wrap: false,
  }))
  items.push(textItem(measure, String(data.year), {
    font: `800 420px ${p.sans}`, color: p.fg, lineHeight: 440, gapBefore: 10, wrap: false,
  }))
  if (data.guest.theme.trim()) {
    items.push(textItem(measure, data.guest.theme, {
      font: `500 54px ${p.sans}`, color: p.accentSoft, lineHeight: 76, gapBefore: 6,
    }))
  }
  if (portrait) {
    items.push(imageItem(portrait, { maxWidth: 1400, maxHeight: 1500, gapBefore: 60, gapAfter: 40, align: 'center' }))
  }
  items.push(textItem(measure, data.guest.displayName, {
    font: `700 96px ${SERIF}`, color: p.fg, lineHeight: 110,
  }))
  items.push(textItem(measure, 'GUEST OF THE YEAR', {
    font: `600 30px ${MONO}`, color: p.accent, lineHeight: 42, gapBefore: 4,
  }))
  if (data.guest.quote?.trim()) {
    items.push(textItem(measure, `「${data.guest.quote.trim()}」`, {
      font: `500 60px ${SERIF}`, color: p.fg, lineHeight: 104, gapBefore: 52,
    }))
  }
  return blockFromItems(items)
}

function buildAwardBlock(measure: CanvasRenderingContext2D, award: Award, shot: HTMLImageElement | null, guest: HTMLImageElement | null, p: Palette): Block {
  const items: FlowItem[] = []
  items.push(ruleItem(p.muted, { gapAfter: 26, thickness: 2 }))

  const boxWidth = 580
  const boxHeight = 660
  const textWidth = guest ? CONTENT_WIDTH - boxWidth - 46 : CONTENT_WIDTH
  const header: FlowItem[] = []
  header.push(textItem(measure, award.english, {
    font: `600 32px ${MONO}`, color: p.accent, lineHeight: 46, maxWidth: textWidth,
  }))
  header.push(textItem(measure, award.title, {
    font: `700 104px ${SERIF}`, color: p.fg, lineHeight: 124, gapBefore: 6, maxWidth: textWidth,
  }))
  if (award.winner?.name) {
    header.push(textItem(measure, award.winner.name, {
      font: `600 70px ${p.sans}`, color: p.fg, lineHeight: 92, gapBefore: 20, maxWidth: textWidth,
    }))
  }
  items.push(headerWithGuest(header, guest, { boxWidth, boxHeight, rotate: -0.11 }))

  if (shot) {
    items.push(imageItem(shot, {
      maxWidth: CONTENT_WIDTH, maxHeight: 1000, gapBefore: 44, gapAfter: 36, align: 'center',
    }))
  }
  if (award.reason?.trim()) {
    items.push(textItem(measure, 'WHY IT WON', {
      font: `600 28px ${MONO}`, color: p.accent, lineHeight: 40, gapBefore: 12,
    }))
    items.push(textItem(measure, award.reason.trim(), {
      font: `400 44px ${p.sans}`, color: p.fg, lineHeight: 76, gapBefore: 8,
    }))
  }
  if (award.guestComment?.trim()) {
    items.push(textItem(measure, 'GUEST NOTE', {
      font: `600 28px ${MONO}`, color: p.accentSoft, lineHeight: 40, gapBefore: 30,
    }))
    items.push(textItem(measure, award.guestComment.trim(), {
      font: `400 44px ${p.sans}`, color: p.fg, lineHeight: 76, gapBefore: 8,
    }))
  }
  return blockFromItems(items)
}

function buildGotyBlock(measure: CanvasRenderingContext2D, goty: Award, shot: HTMLImageElement | null, guest: HTMLImageElement | null, p: Palette, year: number): Block {
  const items: FlowItem[] = []
  items.push(ruleItem(p.accent, { gapAfter: 30, thickness: 4 }))

  const boxWidth = 620
  const boxHeight = 760
  const textWidth = guest ? CONTENT_WIDTH - boxWidth - 46 : CONTENT_WIDTH
  const header: FlowItem[] = []
  header.push(textItem(measure, `GAME OF THE YEAR · ${year}`, {
    font: `600 40px ${MONO}`, color: p.accent, lineHeight: 56, maxWidth: textWidth,
  }))
  header.push(textItem(measure, '年度游戏', {
    font: `700 150px ${SERIF}`, color: p.fg, lineHeight: 170, gapBefore: 10, maxWidth: textWidth,
  }))
  if (goty.winner?.name) {
    header.push(textItem(measure, goty.winner.name, {
      font: `700 110px ${SERIF}`, color: p.fg, lineHeight: 132, gapBefore: 16, maxWidth: textWidth,
    }))
  }
  items.push(headerWithGuest(header, guest, { boxWidth, boxHeight, rotate: -0.1 }))

  if (shot) {
    items.push(imageItem(shot, {
      maxWidth: CONTENT_WIDTH, maxHeight: 1400, gapBefore: 50, gapAfter: 40, align: 'center',
    }))
  }
  if (goty.reason?.trim()) {
    items.push(textItem(measure, 'WHY IT WON', {
      font: `600 28px ${MONO}`, color: p.accent, lineHeight: 40,
    }))
    items.push(textItem(measure, goty.reason.trim(), {
      font: `400 46px ${p.sans}`, color: p.fg, lineHeight: 80, gapBefore: 8,
    }))
  }
  if (goty.guestComment?.trim()) {
    items.push(textItem(measure, 'GUEST NOTE', {
      font: `600 28px ${MONO}`, color: p.accentSoft, lineHeight: 40, gapBefore: 30,
    }))
    items.push(textItem(measure, goty.guestComment.trim(), {
      font: `400 46px ${p.sans}`, color: p.fg, lineHeight: 80, gapBefore: 8,
    }))
  }
  return blockFromItems(items)
}

interface DecorationPlacement {
  kind: DecorationKind
  color: string
  x: number
  y: number
  size: number
  rotation: number
}

interface DecorationSlot {
  kind: DecorationKind
  colorIndex: number
}

interface DecorationPool {
  queue: DecorationSlot[]
  cursor: number
  rng: () => number
}

/** 固定的种子随机：每次生成同一届海报时装饰完全一致。 */
function createRng(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function shuffle<T>(list: readonly T[], rng: () => number): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const temp = copy[i]
    copy[i] = copy[j]
    copy[j] = temp
  }
  return copy
}

/** 形状 × 3 种主题色组成一个池子，每段取 2–3 个；每一轮里形状不重复，用完再开下一轮换颜色。 */
function createDecorationPool(rng: () => number): DecorationPool {
  const queue: DecorationSlot[] = []
  for (let round = 0; round < 4; round += 1) {
    for (const kind of shuffle(DECORATION_KINDS, rng)) {
      queue.push({ kind, colorIndex: Math.floor(rng() * 3) })
    }
  }
  return { queue, cursor: 0, rng }
}

function nextDecorationSlot(pool: DecorationPool): DecorationSlot {
  if (pool.cursor >= pool.queue.length) {
    pool.queue = shuffle(pool.queue, pool.rng)
    pool.cursor = 0
  }
  const slot = pool.queue[pool.cursor]
  pool.cursor += 1
  return slot
}

function placeDecorations(height: number, pool: DecorationPool, p: Palette): DecorationPlacement[] {
  const rng = pool.rng
  const count = rng() < 0.45 ? 2 : 3
  const zones = shuffle(['left', 'right', 'band'] as const, rng).slice(0, count)
  const colors = [p.accent, p.accentSoft, p.muted]
  return zones.map(zone => {
    const slot = nextDecorationSlot(pool)
    const size = 24 + rng() * 24
    let x: number
    let y: number
    if (zone === 'left') {
      x = 46 + rng() * 32
      y = height * (0.12 + rng() * 0.72)
    } else if (zone === 'right') {
      x = POSTER_WIDTH - 46 - rng() * 32
      y = height * (0.15 + rng() * 0.7)
    } else {
      // 上下留白带：不压内容，也不碰页脚文字
      const top = rng() < 0.5
      x = 240 + rng() * (POSTER_WIDTH - 480)
      y = top ? 42 + rng() * 26 : height - 176 - rng() * 28
    }
    return {
      kind: slot.kind,
      color: colors[slot.colorIndex] ?? p.accent,
      x,
      y,
      size,
      rotation: (rng() - 0.5) * 1.4,
    }
  })
}

function paginate(blocks: Block[], maxHeight: number): Block[][] {
  const pages: Block[][] = []
  let current: Block[] = []
  let used = 0
  for (const block of blocks) {
    if (current.length && used + BLOCK_GAP + block.height > maxHeight) {
      pages.push(current)
      current = []
      used = 0
    }
    used += (current.length ? BLOCK_GAP : 0) + block.height
    current.push(block)
  }
  if (current.length) pages.push(current)
  return pages
}

function makeSegmentCanvas(blocks: Block[], p: Palette, footerLeft: string, footerRight: string, decorationPool: DecorationPool): HTMLCanvasElement {
  const contentHeight = blocks.reduce((sum, block, index) => sum + block.height + (index ? BLOCK_GAP : 0), 0)
  const height = Math.ceil(TOP_PAD + contentHeight + BOTTOM_PAD)
  const canvas = document.createElement('canvas')
  canvas.width = POSTER_WIDTH
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas_unavailable')

  ctx.fillStyle = p.bg
  ctx.fillRect(0, 0, POSTER_WIDTH, height)

  // 很淡的网格，和网页的年度主题同源
  if (p.grid) {
    ctx.strokeStyle = p.grid
    ctx.lineWidth = 2
    for (let x = 0; x <= POSTER_WIDTH; x += 120) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke()
    }
    for (let y = 0; y <= height; y += 120) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(POSTER_WIDTH, y); ctx.stroke()
    }
  }

  // 小装饰：只落在左右边距和上下留白里，不压内容
  for (const decoration of placeDecorations(height, decorationPool, p)) {
    drawDecoration(ctx, decoration.kind, decoration.x, decoration.y, decoration.size, decoration.color, decoration.rotation)
  }

  ctx.save()
  ctx.translate(SIDE, 0)
  let y = TOP_PAD
  blocks.forEach((block, index) => {
    if (index) y += BLOCK_GAP
    block.draw(ctx, y)
    y += block.height
  })
  ctx.restore()

  ctx.textBaseline = 'bottom'
  ctx.fillStyle = p.muted
  ctx.font = `500 30px ${MONO}`
  ctx.fillText(footerLeft, SIDE, height - 70)
  const rightWidth = ctx.measureText(footerRight).width
  ctx.fillText(footerRight, POSTER_WIDTH - SIDE - rightWidth, height - 70)
  return canvas
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('jpeg_failed')), 'image/jpeg', 0.93)
  })
}

async function loadImage(src: string | undefined | null, cache: Map<string, HTMLImageElement | null>): Promise<HTMLImageElement | null> {
  if (!src) return null
  if (cache.has(src)) return cache.get(src) ?? null
  const image = await new Promise<HTMLImageElement | null>(resolve => {
    const el = new Image()
    el.decoding = 'async'
    el.onload = () => resolve(el)
    el.onerror = () => resolve(null)
    el.src = src
  })
  cache.set(src, image)
  return image
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0))

/**
 * 渲染一整届的年度海报：封面 → 奖项（常设 + 特别奖）→ 年度游戏。
 * 只读取现有 YearData 与同源图片，不依赖典礼页面的 DOM。
 */
export async function renderYearPoster(data: YearData, onProgress?: ProgressCallback): Promise<PosterSegment[]> {
  if (!isPosterReady(data)) throw new Error('poster_not_ready')
  const goty = data.awards.find(award => award.id === 'goty')
  if (!goty) throw new Error('poster_not_ready')
  const p = paletteOf(data)
  const year = data.year
  const mainAwards = [
    ...data.awards.filter(award => award.id !== 'goty'),
    ...(data.specialAward ? [data.specialAward] : []),
  ]

  const shotOf = (award: Award) => award.winner?.screenshots?.[0] ?? award.winner?.cover
  const cache = new Map<string, HTMLImageElement | null>()
  const totalSteps = mainAwards.length + 2
  let loaded = 0
  onProgress?.('载入素材', loaded, totalSteps)
  const portrait = await loadImage(data.guest.image, cache)
  const shots = new Map<string, HTMLImageElement | null>()
  const guests = new Map<string, HTMLImageElement | null>()
  const awardsToLoad = [...mainAwards, goty]
  // 素材并行加载（原来是逐张串行），全部到位后再排版
  await Promise.all(awardsToLoad.map(async award => {
    const src = shotOf(award)
    if (src) shots.set(award.id, await loadImage(src, cache))
    if (award.guestImage) guests.set(award.id, await loadImage(award.guestImage, cache))
    loaded += 1
    onProgress?.(`载入素材 ${loaded}/${awardsToLoad.length}`, loaded, totalSteps)
  }))

  const measureCanvas = document.createElement('canvas')
  measureCanvas.width = 8
  measureCanvas.height = 8
  const measure = measureCanvas.getContext('2d')
  if (!measure) throw new Error('canvas_unavailable')

  onProgress?.('排版', 0, totalSteps)
  const coverBlock = buildCoverBlock(measure, data, portrait, p)
  const awardBlocks = mainAwards.map(award => buildAwardBlock(measure, award, shots.get(award.id) ?? null, guests.get(award.id) ?? null, p))
  const gotyBlock = buildGotyBlock(measure, goty, shots.get(goty.id) ?? null, guests.get(goty.id) ?? null, p, year)

  const pages = paginate(awardBlocks, MAX_SEGMENT_HEIGHT - TOP_PAD - BOTTOM_PAD)
  const segmentCount = 1 + pages.length + 1
  const segments: PosterSegment[] = []
  const decorationPool = createDecorationPool(createRng(year * 7919 + 17))
  const pad = (value: number) => String(value).padStart(2, '0')

  const push = async (blocks: Block[], id: string, label: string, slug: string) => {
    const index = segments.length + 1
    const canvas = makeSegmentCanvas(blocks, p, `BAKA AWARD ${year} · YEAR POSTER`, `${pad(index)} / ${pad(segmentCount)}`, decorationPool)
    const blob = await toJpeg(canvas)
    segments.push({
      id,
      label,
      filename: `BAKA-AWARD-${year}-${pad(index)}-${slug}.jpg`,
      width: canvas.width,
      height: canvas.height,
      blob,
    })
    canvas.width = 0
    canvas.height = 0
    onProgress?.(`导出 JPG ${index}/${segmentCount}`, index, segmentCount)
    await tick()
  }

  await push([coverBlock], 'cover', '封面与嘉宾', 'cover')
  for (let i = 0; i < pages.length; i += 1) {
    await push(pages[i], `awards-${i + 1}`, `奖项 ${i + 1} / ${pages.length}`, `awards-${i + 1}`)
  }
  await push([gotyBlock], 'goty', '年度游戏', 'goty')
  onProgress?.('完成', segmentCount, segmentCount)
  return segments
}

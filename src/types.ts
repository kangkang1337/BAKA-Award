export type AwardLayout = 'hero' | 'split' | 'editorial' | 'image' | 'minimal' | 'gallery' | 'chaos' | 'time' | 'reveal' | 'warm' | 'special'

export interface Game {
  name: string
  steamId?: string
  cover?: string
  screenshots: string[]
}

export interface Guest {
  name: string
  displayName: string
  image?: string
  theme: string
  introduction: string
  /** 年度印记里嘉宾的一句话 */
  quote?: string
}

export interface Award {
  id: string
  number: string
  title: string
  english: string
  description: string
  layout: AwardLayout
  winner: Game | null
  /** 获奖理由：由本人写的那段判断，区别于嘉宾短评的情感表达 */
  reason?: string
  guestComment?: string
  guestImage?: string
}

export interface YearTheme {
  background: string
  foreground: string
  accent: string
  accentSecondary?: string
  secondary: string
  typography: string
  grid: string
}

/** 下一届嘉宾揭晓：只有年份、姓名和立绘，故意不带 theme / introduction，避免提前剧透 */
export interface NextGuestReveal {
  year: number
  displayName: string
  image: string
}

export interface YearData {
  year: number
  edition: string
  finaleNote?: string
  /** 本届嘉宾的年度总结（可选，未写时典礼跳过该环节） */
  closingSummary?: string
  /** 下一届嘉宾揭晓（可选，未配置时跳过该环节） */
  nextGuest?: NextGuestReveal
  guest: Guest
  theme: YearTheme
  awards: Award[]
  specialAward: Award | null
}

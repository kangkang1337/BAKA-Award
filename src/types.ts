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

export interface YearData {
  year: number
  edition: string
  finaleNote?: string
  guest: Guest
  theme: YearTheme
  awards: Award[]
  specialAward: Award | null
}

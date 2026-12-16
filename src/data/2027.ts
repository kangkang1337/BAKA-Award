import type { Award, YearData } from '../types'
import { theme2027 } from '../themes/2027'

/**
 * 2027 的奖项先占位：常驻 01–10，获奖作品与内容待揭晓。
 * winner 为 null 时典礼会显示「待揭晓」的封套占位。
 */
const pendingAward = (
  id: string,
  number: string,
  title: string,
  english: string,
  layout: Award['layout'],
): Award => ({
  id,
  number,
  title,
  english,
  description: '',
  layout,
  winner: null,
})

export const year2027: YearData = {
  year: 2027,
  edition: 'THE THIRD CEREMONY',
  theme: theme2027,
  guest: {
    name: '山田凉',
    displayName: '山田凉 / Ryo Yamada',
    image: '/images/2027/guest/00.png',
    theme: '低频共振 · 独行节拍 · 意外的共鸣',
    introduction: '深夜、蓝色灯光、低音，还有一个人的节奏。这一夜，先把音量调低一点。',
  },
  awards: [
    pendingAward('gameplay', '01', '最佳游戏性', 'BEST GAMEPLAY', 'split'),
    pendingAward('narrative', '02', '最佳叙事', 'BEST NARRATIVE', 'editorial'),
    pendingAward('art', '03', '最佳艺术设计', 'BEST ART DIRECTION', 'image'),
    pendingAward('music', '04', '最佳音乐', 'BEST SOUNDTRACK', 'minimal'),
    pendingAward('indie', '05', '最佳独立游戏', 'BEST INDIE GAME', 'gallery'),
    pendingAward('performance', '06', '最佳演出', 'BEST PERFORMANCE', 'reveal'),
    pendingAward('guide', '07', '我们需要攻略奖', 'WE NEED A GUIDE AWARD', 'chaos'),
    pendingAward('one-more-turn', '08', '再玩五分钟奖', 'ONE MORE TURN AWARD', 'time'),
    pendingAward('surprise', '09', '意外之喜奖', 'UNEXPECTED GEM AWARD', 'warm'),
    pendingAward('just-like-it', '10', '我就是喜欢奖', 'I JUST LIKE IT AWARD', 'split'),
  ],
  specialAward: null,
}

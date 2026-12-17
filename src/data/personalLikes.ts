/**
 * NO MATTER WHAT, I LIKE IT —— 个人收藏。
 * 收录当年玩过、没拿到当届正式奖项、但自己确实想留下来的游戏。
 * 不排名、不分类、不参与评选；每年手动追加，年份只是一条归档线索。
 */
export interface PersonalLikeEntry {
  id: string
  /** 归属的 BAKA AWARD 年度（不是发行年份） */
  year: number
  /** 作品名 */
  name: string
  /** 截图或封面路径；优先自己的游戏截图 */
  image?: string
  /** 一段自己想说的话，不是评奖理由 */
  note: string
}

export const personalLikes: PersonalLikeEntry[] = [
  {
    id: 'unbeatable',
    year: 2026,
    name: 'UNBEATABLE',
    image: '/images/likes/2026/01unbeatable/063d39491b719e4aaa4f76bfa0cb435d.jpeg',
    note: '我竟然也会玩这么有反抗意识的游戏呢，令人流连忘返的故事',
  },
  {
    id: 'ys-viii',
    year: 2026,
    name: '伊苏 VIII：达娜的安魂曲',
    image: '/images/likes/2026/02ys8/微信图片_20261213110904_170_107.jpg',
    note: '虽然是老游戏，但立绘依旧权威啊',
  },
  {
    id: 'dragonsword',
    year: 2026,
    name: 'Dragonsword',
    image: '/images/likes/2026/03dragonsword/9fb48b542fb05012c829dfef54a074ba.jpeg',
    note: '没怎么认真玩过二游，单机化还挺好玩的',
  },
  {
    id: 'ai-limit',
    year: 2026,
    name: '无限机兵',
    image: '/images/likes/2026/04ailimit/96f656e84f4d9eba71abb97000a25a4c.jpeg',
    note: '国产类魂，还挺有意思的，呆呆兽呆呆的',
  },
  {
    id: 'arc-raiders',
    year: 2026,
    name: 'ARC Raiders',
    image: '/images/likes/2026/05arcraiders/2zwd4s5net0f1.jpg',
    note: '第一款单排上头的网游，对于一个cs2玩一会就累的人来说，喜欢上一个网游并不容易，但这个游戏的吸引力仅存在于刚开服，eb的运营嘛......懂得都懂，上一款游戏叫做the finals......',
  },
  {
    id: 'ghost-of-tsushima',
    year: 2026,
    name: '对马岛之魂',
    image: '/images/likes/2026/06tsushima/微信图片_20261217123236_181_107.jpg',
    note: '画质真的很惊艳，故事非常不错，动作也很丝滑，属于是没有明显短板的游戏',
  },
  {
    id: 'dq-xi-s',
    year: 2026,
    name: '勇者斗恶龙 XI S',
    image: '/images/likes/2026/07dq11s/微信图片_20261213110904_169_107.jpg',
    note: '王道，没了',
  },
]

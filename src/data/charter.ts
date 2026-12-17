/**
 * BAKA AWARD 评选章程。
 * 首页的 #charter 区块只放摘要与入口，完整内容在 /charter 子页面。
 */

export interface CharterAwardEntry {
  id: string
  number: string
  title: string
  english: string
  note: string
  /** 第二段（仅年度游戏有） */
  note2?: string
}

export const charterIntro = [
  'BAKA AWARD 是个人年度游戏评选，所有奖项均来自个人实际游玩体验和主观判断。',
  '评选不采用统一评分、量化权重或评委投票。每个奖项都有自己的关注方向，评选时根据这些方向考察作品的表现。',
  '这里的标准不是计算分数的公式，而是说明每个奖项究竟在看什么。最终选择始终来自个人判断。',
]

export const charterPrinciples = [
  '只评价自己实际游玩过的作品，以个人体验作为评选依据。',
  '各奖项关注的维度不同，同一款游戏可以获得多个奖项。',
  '获奖不代表作品没有缺点，未获奖也不代表作品不够优秀。',
  '各奖项之间没有固定权重，获得多个奖项也不意味着自动成为年度游戏。',
  '最终决定由个人作出，章程负责明确评选方向，而不是取代主观判断。',
]

export const charterAwards: CharterAwardEntry[] = [
  {
    id: 'gameplay', number: '01', title: '最佳游戏性', english: 'BEST GAMEPLAY',
    note: '操作手感、玩法机制、系统设计、战斗与探索体验，以及各个游戏系统之间的配合。重点考察实际游玩时的乐趣，以及游戏能否持续带来有意思的体验。',
  },
  {
    id: 'narrative', number: '02', title: '最佳叙事', english: 'BEST NARRATIVE',
    note: '故事结构、人物塑造、剧情推进、世界观、主题表达和情感体验。考察故事是否令人投入，人物是否鲜活，以及作品想要表达的内容能否真正传达给玩家。',
  },
  {
    id: 'art', number: '03', title: '最佳艺术设计', english: 'BEST ART DIRECTION',
    note: '整体美术风格、色彩运用、场景构成、角色设计和视觉表现。考察游戏是否形成鲜明的视觉风格，以及画面和世界观之间是否具有良好的统一性。',
  },
  {
    id: 'music', number: '04', title: '最佳音乐', english: 'BEST SOUNDTRACK',
    note: '音乐本身的表现力、旋律记忆点、编曲、场景适配，以及音乐对游戏氛围和情绪的塑造。也关注离开游戏之后，音乐是否仍然令人回味。',
  },
  {
    id: 'indie', number: '05', title: '最佳独立游戏', english: 'BEST INDIE GAME',
    note: '独立游戏的创意表达、玩法设计、作品完成度和风格辨识度，以及开发者在作品中展现出的独特想法。',
  },
  {
    id: 'performance', number: '06', title: '最佳演出', english: 'BEST PERFORMANCE',
    note: '配音、角色动作、面部表情、动画、镜头调度、过场演出，以及角色在关键场景中的表现力。考察这些视听表现如何让角色和故事变得鲜活。',
  },
  {
    id: 'guide', number: '07', title: '我们需要攻略奖', english: 'WE NEED A GUIDE AWARD',
    note: '游戏中需要查阅攻略、资料、地图或外部信息的程度，以及复杂机制、隐藏条件和谜题带来的研究需求。记录攻略在整个游玩经历中所占据的位置。',
  },
  {
    id: 'one-more-turn', number: '08', title: '再玩五分钟奖', english: 'ONE MORE TURN AWARD',
    note: '游戏持续吸引玩家投入时间的能力，包括玩法循环、目标驱动、系统反馈和持续游玩的动力。考察游戏是否总能让人找到继续玩下去的理由。',
  },
  {
    id: 'surprise', number: '09', title: '意外之喜奖', english: 'UNEXPECTED GEM AWARD',
    note: '实际体验与最初预期之间的落差，以及作品在游玩过程中带来的惊喜。记录那些原本没有抱太大期待，却在体验之后留下深刻印象的作品。',
  },
  {
    id: 'just-like-it', number: '10', title: '我就是喜欢奖', english: 'I JUST LIKE IT AWARD',
    note: '纯粹的个人偏爱。可能来自某种氛围、某个角色、一段体验，也可能只是说不清楚的喜欢。喜欢本身就是理由。',
  },
  {
    id: 'goty', number: '11', title: 'BAKA 年度游戏', english: 'BAKA GAME OF THE YEAR',
    note: '作品的整体表现、实际游玩体验、个人投入、记忆与情感影响，以及它对这一整年留下的意义。',
    note2: '年度游戏是对全年游戏经历进行回顾之后，最想放在最后的一款作品，也是自己心目中最能代表这一年的游戏。',
  },
]

export const charterSpecialIntro = '特别奖根据当年的游戏经历和个人感受设置，可以增加、调整或取消，不要求每年保持相同。以下以 2026 年为例：'

export const charterSpecialAwards: Array<{ id: string; title: string; english: string; note: string; resident?: boolean }> = [
  {
    id: 'most-loss', title: '亏钱最多奖', english: 'MOST EXPENSIVE DETOUR',
    note: '游戏购入价格与后来出现的价格之间的差距，以及这次购买经历带来的感受。',
  },
  {
    id: 'elder', title: '惊人的老人奖', english: 'REMARKABLE ELDER AWARD',
    note: '较早发行的游戏在今天实际游玩时展现出的表现，以及作品经过时间之后仍然能够带来的惊喜。',
  },
  {
    id: 'touhou-intro', title: '东方启蒙奖', english: 'TOUHOU AWAKENING AWARD',
    note: '哪款作品打开了自己接触东方 Project 的大门，以及它对之后探索东方作品产生的影响。',
  },
  {
    id: 'more-than-game', title: '不只是一款游戏奖', english: 'MORE THAN A GAME AWARD',
    note: '游戏对个人感受、思想、记忆或生活产生的影响，以及作品在通关之后留下的东西。',
  },
  {
    id: 'guest-special', title: '嘉宾特别奖', english: "GUEST'S SPECIAL AWARD", resident: true,
    note: '由当届嘉宾的性格、主题和年度经历出发，选择一款最能获得嘉宾认可的作品。具体主题和评选理由可以随每届嘉宾而变化。',
  },
]

export const charterSpecialOutro = '其他特别奖也可以根据当年的实际经历设立，并在当届典礼中单独说明。'

export const charterRelations = [
  '奖项是观察游戏的不同角度，而不是对游戏进行排他性分类。',
  '同一款作品可以在多个方面表现突出，因此获得多个奖项。各奖项之间也不存在固定的分值关系。',
  '获得多个奖项，不代表自动成为年度游戏；没有获得其他奖项，也不影响一款作品成为年度游戏。',
]

export const charterEmphasis = 'BAKA AWARD 记录的是个人如何看待这些游戏，以及它们如何构成这一年的游戏经历。'

export const charterClosing = [
  '没有标准答案，也没有客观排名。最终结果，就是这一年自己想留下的答案。',
]

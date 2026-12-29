# BAKA AWARD

BAKA AWARD 是一个人给自己办的游戏年度颁奖与回顾网站：每届挑出年度最佳、写下获奖理由和嘉宾短评，再把真实玩过的游戏整理成可以翻阅的档案。它不只是一个网站，也是一份可以带走的年度刊物。

线上网站：[bakaaward.com](https://bakaaward.com)

功能已经全部就位，之后进入内容维护阶段：每年只更新游戏、截图、文案、嘉宾和名单，不再为了加功能而加功能。规划见 [roadmap.md](roadmap.md)。

## 功能一览

| 功能 | 入口 | 一句话 |
| --- | --- | --- |
| 首页 | `/` | 年度档案入口、章程摘要、明年期待 |
| 颁奖典礼 | `/2025`、`/2026`、`/2027` | 逐幕推进的年度颁奖页，hash 可直达每一幕 |
| 节目单 | `/{year}/lineup` | 一页看完当届全部奖项 |
| 年度印记 | `/yearbook` | 历届嘉宾与年度游戏 |
| 评选章程 | `/charter` | 完整章程（原则、奖项、关系） |
| NO MATTER WHAT, I LIKE IT | `/likes` | 没拿奖也依然喜欢的游戏（2026 起） |
| MOST ANTICIPATED | `/anticipated` | 明年期待清单，网页里直接改 |
| POSTER GENERATOR | `/2025/poster`、`/2026/poster` | 一键生成年度海报（分段 JPG） |
| 2026 特别页 | `/2026/ex/mobile` | 手机里的小日子 |
| First Play Timeline | `/steam-film` | 个人首次游玩时间轴 |
| Steam 游戏库 | `/steam-film/me` | 全库、成就与估值 |
| 月报 | `/steam-film/monthly` | 月度统计与日历 |
| 全成就长廊 | `/hall` | 按达成时间排列的全成就游戏 |
| 时长全景 | `/panorama` | 全部游戏铺成一整面镶嵌墙 |
| 徽章陈列 | `/badges` | Steam 等级与徽章展柜 |

## 技术栈

- **前端**：React 19 + TypeScript + Vite，构建为静态站点；`src/App.tsx` 里是手写的单页路由（`pushState` / `popstate`，`appHref` / `appPathFromLocation`），没有引入路由库。
- **样式**：一个功能一份 CSS（`src/styles/`），年度主题独立为 `theme-2025.css`、`theme-2026.css`、`theme-2027.css`；图标用 `lucide-react`。
- **后端**：`worker/steam-library/` 是 Cloudflare Worker，绑定 D1、Workflow 和每小时一次的 cron；`/v1/*` 由它接管，其余路径走 Cloudflare Pages 的静态资源。
- **本地工具**：`server/` 下的 Node 脚本（`node:sqlite`、`--experimental-strip-types`）负责 Steam 同步、首次游玩时间轴管理与静态 JSON 导出；测试用 `node:test`。
- **发布**：`npm run ship`（`scripts/publish.mjs`）构建并发布前端；Worker 单独部署。

## 首页

`/` 分三块编号档案，`id` 分别是 `archive`、`charter`、`anticipated`。

- **hero**：BAKA AWARD 大标题 + 九张入口卡（3 列网格）：FIRST PLAY TIMELINE、HALL OF COMPLETION、PLAYTIME PANORAMA、BADGE CABINET、YEARBOOK、NO MATTER WHAT, I LIKE IT、CUTEKK'S PROFILE、MONTHLY REPORT、YEARLY REPORT（占位，COMING SOON，不可点）。Steam Film Archive 各页顶栏不再放跨页 tab，入口统一走首页。
- **01 / THE ARCHIVE**：2025、2026、2027 三张年份卡（2026 下方另有「手机里的小日子」入口），点击进入对应典礼。
- **02 / THE CHARTER**：章程摘要——短引言、五条原则（`charterPrinciples`）、「阅读完整章程」。
- **03 / LOOKING AHEAD**：最新一期的年份、前四款名字、`VIEW EXPECTATIONS`，跳到 `/anticipated`。数据来自 `GET /v1/anticipated`，接口不通时用内置备用数据。

## 颁奖典礼

每届一个地址，逐幕推进。数据在 `src/data/{year}.ts`（`YearData`，类型见 `src/types.ts`），主题在 `src/themes/{year}.ts`（`YearTheme`），页面在 `src/pages/Ceremony.tsx`。

### 幕次

`opening → guest → 各奖项 →（年度总结）→（下一届嘉宾揭晓）→ finale`。总结和揭晓都是可选的：`closingSummary` / `nextGuest` 没写就直接跳过，进度条和阶段圆点按实际存在的幕计算。

- **奖项**：数据字段 `id / number / title / english / layout / winner / reason / guestComment / guestImage` 等。`Award.layout` 有 11 种（split、editorial、image、minimal、gallery、reveal、chaos、time、warm、hero、special），由 `src/layouts/AwardStage.tsx` 按 layout 渲染，样式在 `award-layouts.css` 与 `award-compositions-2026.css`（后者的选择器同时匹配 2026 和 2027）。
- **年度游戏**：`id === 'goty'` 的奖项，另有一段最终短评。
- **独立链接**：`/2026#narrative`、`/2026#goty`、`#summary`、`#nextGuest`、`#finale` 可直达对应幕；翻页用 `replaceState` 同步地址，刷新和分享都能回到原处。
- **结尾**：年度游戏 → 嘉宾年度总结 → 下一届嘉宾揭晓（立绘和名字先模糊，点击后变清晰，年份始终清晰）→ 谢幕。幕布由 `src/components/CeremonyCurtain.tsx` + `ceremony-curtain.css` 实现，关闭后停留、不自动返回；`prefers-reduced-motion` 下直接跳过动画。幕布落下后出现「点击任意位置返回年度档案馆」，可生成海报的年份还会出现 `GENERATE YEAR POSTER`。
- **2027**：视觉方向 LOW FREQUENCY（山田凉 / 冷蓝地下 Live House），主题色 `#101522 / #DCE2F2 / #829BFF / #71D6D0 / #7E88AA`；10 个常驻奖项目前是占位（`winner: null`，显示「待揭晓」封套），特别奖与 GOTY 待定。`theme-2027.css` 复用 2026 的布局骨架并替换配色与开场（`frequency-cover`）。
- **2026 特别页**：`/2026/ex/mobile`（手机里的小日子）是 `src/pages/MobileEx2026.tsx` 的彩蛋页面，数据在 `src/data/2026-mobile-ex.ts`。

### 节目单

`/{year}/lineup` 把当届全部奖项列成一页，点任意一行跳到对应颁奖幕（带 hash）。组件 `src/pages/CeremonyLineup.tsx`，样式 `ceremony-lineup.css`。

## 年度档案

### 年度印记

`/yearbook` 是逐年累积的纪念册：每年一块，左边是当年嘉宾、右边是年度游戏（取自 `awards` 里 `id === 'goty'` 的奖项），配色用该届自己的年度主题。最新一届排在最前，手机端上下堆叠。每块有 `WATCH CEREMONY`（进典礼）和 `VIEW WINNER`（`/<year>#goty`）。嘉宾立绘按原始比例显示、限高 460px，名字下方是 `guest.quote`。目前收录 2025、2026（入口传 `[year2025, year2026]`），2027 待补。

### 评选章程

`/charter` 是完整的评选章程，分四节：评选原则（3 段引言 + 5 条原则）、常设奖项（01–11，带编号 / 英文名 / 说明，年度游戏另有第二段）、当届特别奖（4 个以 2026 为例 + 常驻的嘉宾特别奖）、关于奖项之间的关系。数据在 `src/data/charter.ts`（`charterIntro` / `charterPrinciples` / `charterAwards` / `charterSpecialAwards` / `charterRelations` / `charterClosing`），奖项带锚点 id（`/charter#gameplay`、`/charter#goty` 等）。样式 `charter.css`。

### NO MATTER WHAT, I LIKE IT

`/likes` 是独立于典礼和年度印记的个人收藏：收录当年玩过、没拿到当届正式奖项、但自己确实想留下来的游戏，不排名、不评奖。

- 每条只有四样：年份、作品名、一张自己的游戏截图、一小段感想（`note`）。数据在 `src/data/personalLikes.ts`，字段 `{ id, year, name, image?, note }`——没有 `awardId` / `rank` / `score`。
- 页面按年份倒序分组，年内顺序就是数组顺序（手动排，不暗示名次）；没有图时显示占位。2025 暂无条目，2026 收录 7 条。
- 截图放 `public/images/likes/<year>/<文件夹>/`（`public/images/**` 不进 git，由 `npm run ship` 发布）。
- 入口是首页 hero 的第 6 张档案卡；不进典礼流程、不进节目单、不进 Yearbook。

### MOST ANTICIPATED

`/anticipated` 是「明年期待」：每年年末列出的下一年想玩的游戏清单（不是预测，也不是待办，不排名）。按年份倒序保存。

- **数据**：D1 两张表——`anticipated_years`（年份，空年份也能留）与 `anticipated_games`（`id / year / position / name / image / note / category / status`）。迁移 `0010_anticipated.sql` 建游戏表并写入 2027 初始名单（伊苏 IX / X / 树海合并为「伊苏系列」一条，EXODUS 初始为 `watching`）；`0011_anticipated_years.sql` 独立出年份表并回填。
- **接口**：`GET /v1/anticipated` 公开读；`PUT /v1/anticipated` 整份保存，需管理员会话 + CSRF、来源校验，服务端 `normalizeAnticipated` 校验字段（名字非空、状态合法、id 不重复、年范围）后在 D1 里整份重写两张表。
- **页面**：按年份倒序，卡片显示编号占位（无图时）/ 名字 / 分类 / 一句理由 / 状态标签；状态 5 个：计划游玩、游玩中、观察中、已完成、暂未实现——「暂未实现」指这一年原本期待游玩、最终却没能玩到。页脚有这行说明。
- **网页内编辑**：点「编辑名单」→ 输入管理密码（`POST /v1/auth/login` 拿 `csrfToken`，Cookie 同源）→ 每张卡变表单（名字 / 分类 / 理由 / 状态，可删条目、加游戏、加年份）→ 保存。会话过期或 CSRF 失效时清 token、退出编辑并重新弹登录，草稿保留。
- **兜底**：`src/data/anticipated.ts` 里有与初始名单一致的内置备用数据；接口不通时显示它，同时**禁用编辑**并给出「重新读取」——备用数据永远不会被当作服务器数据提交（接口读取使用 `src/lib/anticipated-api.ts`）。
- **首页**：`#anticipated` 是 03 号档案，显示年份、前四个名字、`VIEW EXPECTATIONS`。

## POSTER GENERATOR

每届典礼结束（幕布落下）后出现 `GENERATE YEAR POSTER`，进入 `/2025/poster` 或 `/2026/poster` 自动生成该届的完整年度海报。2027 等奖项与理由补齐后才有按钮（`isPosterReady` 判定：GOTY 存在，且所有奖项含特别奖都有 `winner` + `reason`）。

- **渲染器**：`src/poster/render.ts`，独立的纯前端 canvas 排版（**不截取典礼页面**，不依赖 `Ceremony.tsx` 的 DOM）。固定 2400 px 宽、左右 140 px 边距；配色、字体全部取自该届的 `YearTheme`，因此 2025 浅色与 2026 深色共用同一套模板。
- **结构**：封面（年度主题句、嘉宾立绘、名字、`GUEST OF THE YEAR`、「嘉宾短评」）→ 奖项（常设奖 + 特别奖：英文名、中文名、游戏名、**主图**、完整获奖理由 `WHY IT WON`、完整嘉宾短评 `GUEST NOTE`）→ 年度游戏（`GAME OF THE YEAR` + 独立终章，字号更大）。主图取 `winner.screenshots[0]`，没有则用 `winner.cover`；按原比例绘制、不裁切。特别奖排在奖项章节最后、GOTY 之前。每个奖项块的右上方放该奖的 `guestImage`（略微倾斜），文字列自动让出宽度；封面用 `guest.image`。
- **装饰**：每段从 16 种矢量小装饰（菱形、圆环、波浪、四角星、引号、点阵、轨道等）里取 2–3 个，放在左右边距和上下留白里，颜色取自该届主题的 accent / accentSecondary / secondary；固定种子随机，每一轮里形状不重复。
- **分段**：按奖项边界自动分页（每段 ≤ 6800 px），不会从文字或截图中间切开；每段页脚有 `BAKA AWARD <year> · YEAR POSTER` 与 `01 / 11` 这样的页码。封面、各奖项页、年度游戏各成一段。
- **导出**：`toBlob('image/jpeg', 0.93)`；文件名 `BAKA-AWARD-2026-01-cover.jpg`、`02-awards-1.jpg` … `13-goty.jpg`。`src/pages/PosterPage.tsx` 显示生成进度，每段一张缩略预览和**单独的下载按钮**，用 Photoshop 按序号拼成一张长图。（2026 生成 13 段：1 封面 + 11 奖项页 + 1 GOTY；2025 生成 10 段：1 封面 + 8 奖项页 + 1 GOTY。）
- **说明**：只出 JPG 分段，不生成 TGA；手机也能触发生成，但 2400 宽的画布在移动端更吃内存。

## Steam 档案

Steam 档案分两类数据源：**首次游玩时间轴**是本地 SQLite + 手动确认 + 静态 JSON；**游戏库、月报、全成就、徽章**走 Cloudflare Worker + D1。页面都不会直接连接 Steam。

### First Play Timeline `/steam-film`

- 展示个人确认过的首次游玩日期时间轴，数据是 `public/data/steam-film/first-play-timeline.v1.json`，由本机 `var/steam-film-static.sqlite` 导出。
- 日期只取个人确认或导入的历史记录，不从 Steam 累计时长、成就、最后游玩时间或网站首次记录推断；加入时间轴的游戏和评语会在网站上公开。
- 本地管理器：`npm run timeline:manage`（`server/first-play-manager.ts`，只监听 `127.0.0.1`，自带一个本地网页界面），添加或确认记录后自动生成静态 JSON。导入模板、字段和冲突处理见 [时间轴指南](docs/first-play-timeline.md)。
- 另有本地 Steam 同步工具：`npm run dev:steam-film`（`server/index.ts`，只监听 `127.0.0.1`，走 Steam OpenID 登录与 `GetOwnedGames`，会话 Cookie `baka_steam_film`）；CLI 分支为 `npm run steam:sync | export | update | manifest | network-check`。详见 [Steam Film Archive 指南](docs/steam-film-archive.md)。

### Steam 游戏库 `/steam-film/me`

- 展示 Steam API 当前可读取的完整游戏库：游戏名、AppID、封面、时长、成就和估值。
- Worker 通过 `SteamLibrarySyncWorkflow` 同步（cron 每小时 `0 * * * *`），写进 D1 的 `steam_games`；站点读 `GET /v1/library`。封面经 Worker 的 `GET /v1/cover/{appid}` 转发（`STEAM_COVER_OVERRIDES` 处理个别封面修正）。
- 同步日志在 `sync_runs`，并发锁在 `sync_lock`；`GET /v1/sync/status` 返回最近一次同步状态。
- 需要 `STEAM_API_KEY`、`STEAM_ID64` 等 Cloudflare Secrets；部署与开发步骤见 [Steam 收藏页说明](docs/steam-library.md)。

### 月报 `/steam-film/monthly`

- 与游戏库同一份数据：每日采样（`game_daily_snapshots`、`library_daily_snapshots`、`library_snapshot_games`）、每月快照、日历与上月对比。页面读 `GET /v1/monthly`；静态版本在 `public/data/steam-film/monthly-reel.v1.json`。
- 相关表还有 `game_playtime_snapshots`、`game_achievement_snapshots`、`exchange_rates`（估值汇率）。

### 全成就长廊 `/hall`

- 按**全成就达成时间从近到远**排列「成就全部解锁」的游戏，视觉是深黑 + 荧光酸绿 + 网格，四周叠低对比度的漂浮玻璃碎片。
- 达成时间取自 `GetPlayerAchievements` 里最后一个解锁成就的 `unlocktime`，存在 `steam_games.achievement_completed_at`（migration `0009_achievement_completed_at.sql`）；历史数据由 Workflow 的维护步骤每轮补 8 款。
- 数据直接读 `/v1/library`，不需要专门接口；统计卡第三格是「平均 X 天 / 一个全成就」（首尾达成跨度 ÷ 间隔数）。

### 时长全景 `/panorama`

- 纯前端，把每款玩过的游戏铺成一整面镶嵌墙。每个网格单元本身是头图比例（460:215），卡片占 `n×n` 格时比例仍然精确，所以「大小差异」和「不变形」可以同时成立。
- 占几格由时长决定：100 小时以上 `3×3`，20–100 小时 `2×2`，其余 `1×1`；`grid-auto-flow: dense` 补空隙，列数由总格数反推，保证装进一屏。桌面端整页不滚动，窄屏退回按√时长定宽的流式排布并允许滚动。全成就的格子用酸绿内描边，悬停显示游戏名和时长。

### 徽章陈列 `/badges`

- 顶部等级卡（Steam 等级、经验、距下一级还差多少、徽章总数）+ 下面的展柜墙（每个徽章一个玻璃罩）。页面读 `GET /v1/badges`。
- **等级、经验、徽章列表**：Worker 每 24 小时调一次 `IPlayerService/GetBadges`，写入 `steam_badge_state` 和 `steam_badges`（版本化发布：`steam_badges_v2` / `v3`）。
- **徽章图标**：Steam 社区页对 Cloudflare 出口 IP 有保护，Worker 抓不到，所以改成本地手动抓取并生成静态 JSON：`node var/tmp/sync-badges-local.mjs` 抓 `steamcommunity.com` 的徽章页，生成 `public/data/steam-film/badges.v1.json`，随 `npm run ship` 发布。图标以 `app:<appid>` / `badge:<badgeid>` 为键（游戏徽章的 `badgeid` 固定是 1，靠 `appid` 区分）；抓到的图标走 Worker 的 `GET /v1/badge-icon?src=` 转发，避免访客直连 Steam CDN；没匹配上的显示等级数字占位。

### 公开数据范围

游戏库页面会向访客公开 Steam API 可读取的游戏名、AppID、封面、时长、成就和估值。Worker 的 `STEAM_API_KEY`、`STEAM_ID64`、`ADMIN_PASSWORD_HASH`、`SESSION_SECRET` 只存为 Cloudflare Secrets，不进仓库。`ADMIN_PASSWORD_HASH` 与 `SESSION_SECRET`（至少 32 位）用于管理登录（`/v1/auth/login`，HttpOnly Cookie `baka_admin`、有效期 1 小时、按 IP 限流 `login_attempts`）。

## Worker 接口与数据

`worker/steam-library/src/index.ts` 的路由一览：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/library` | 游戏库（含成就、估值；`/hall`、`/panorama` 也用它） |
| GET | `/v1/badges` | 等级、经验、徽章列表 |
| GET | `/v1/badge-icon?src=` | 徽章图标代理（主机/路径白名单、超时、大小、MIME、重定向复检） |
| GET | `/v1/monthly` | 月报 |
| GET | `/v1/cover/{appid}` | 封面代理 |
| GET | `/v1/sync/status` | 最近一次同步状态 |
| GET | `/v1/diagnose` | 仅开发环境 |
| POST | `/v1/auth/login` | 管理密码登录，返回 `csrfToken` 并写会话 Cookie |
| POST | `/v1/auth/logout` | 退出 |
| POST | `/v1/sync` | 触发一次 Steam 同步（管理员 + CSRF） |
| GET | `/v1/anticipated` | 明年期待清单（公开） |
| PUT | `/v1/anticipated` | 整份保存期待清单（管理员 + CSRF，来源校验） |

管理接口要求会话 Cookie、`X-CSRF-Token` 和受信任的 `Origin`（生产只允许 `https://bakaaward.com`，开发环境用 `DEV_ORIGIN`）。

### D1 迁移

`worker/steam-library/migrations/` 到 `0011`：

- `0001_library`：`steam_games`、`library_state`、`library_snapshots`、`library_snapshot_games`
- `0002_daily_snapshots`：`game_daily_snapshots`、`game_playtime_snapshots`、`game_achievement_snapshots`、`game_achievement_schema_cache`、`exchange_rates`
- `0003_retention_indexes`：保留期相关索引
- `0004`–`0008`：徽章（`steam_badge_state`、`steam_badges`、版本化的 `steam_badges_v2` / `v3`、图标与错误字段）
- `0009_achievement_completed_at`：`steam_games.achievement_completed_at`
- `0010_anticipated`：`anticipated_games` + 2027 初始名单
- `0011_anticipated_years`：`anticipated_years`（年份独立保存）

另有 `admin_sessions`、`login_attempts`、`sync_runs`、`sync_lock` 等同步与登录相关表。

## 本地开发

需要 Node.js `22.13+`。Vite 本身只要求 `22.12+`，但 `server/` 下的本地工具链使用 `node:sqlite`，测试与 `steam:*` 脚本依赖类型剥离，Node 20 无法运行这些命令。

```bash
npm ci
npm run dev        # Vite 开发服务器
npm run build      # tsc -b + Worker tsc + vite build
npm run preview    # 预览构建结果
npm run typecheck  # tsc -b && tsc -p worker/steam-library/tsconfig.json
npm test           # server 侧 13 个 node:test 测试文件
```

Local Steam 相关：

```bash
npm run timeline:manage   # 首次游玩时间轴管理器（127.0.0.1）
npm run dev:steam-film    # 本地 Steam 同步/登录工具（127.0.0.1）
```

Steam 同步工具读取 `.env.steam-film.local`（`--env-file-if-exists`），本地界面读取 `.env`；这两个文件不进仓库。Worker 的本地调试命令见 [Steam 收藏页说明](docs/steam-library.md)。

### 图片资源

`public/images/**` 不进 Git，只留本地，`npm run ship` 时随 `dist` 发布。大图放进对应目录后运行：

```bash
npm run images:optimize
```

`scripts/optimize-images.mjs`（依赖 sharp，环境里由 wrangler 的开发依赖提供）会把 `2026/games`、`2026/guest` 重新编码成真正的 WebP（截图限最长边 2560、立绘 1000），把 `2026/ex-mobile`、`likes` 按原格式压到最长边 1600 以内；改名转换（`2027/guest/00.webp`、`branding/home-character.webp`）的引用已经同步好。原图备份在 `var/images-originals/`（不进 Git），已备份过的文件会跳过，可重复运行。`2025/games` 本来就是压缩过的 WebP，脚本不动它。

`public/_headers` 另外给 `/images/*` 30 天缓存、`/data/*` 5 分钟缓存。

### 常用脚本

| 脚本 | 作用 |
| --- | --- |
| `npm run ship` | 构建并发布前端（`scripts/publish.mjs`） |
| `npm run ship:sync` | 先跑本地 Steam 同步导出，再发布 |
| `npm run ship:worker` | 先部署 Worker（改了 Worker 代码时） |
| `npm run ship -- --dry` | 只打印将要执行的命令 |
| `npm run images:optimize` | 压缩 `public/images` 里的大图（原图备份到 `var/images-originals/`） |
| `npm run steam:sync / export / update / manifest / network-check` | 本地 Steam Film 工具链（读取 `.env.steam-film.local`） |

## 项目结构

```text
src/                  React 页面、组件、年度内容与样式
  App.tsx             手写路由（pushState / popstate）
  pages/              首页、典礼、节目单、年度印记、章程、收藏、期待清单、海报页、Steam 档案页
  layouts/            AwardStage（按 Award.layout 渲染奖项舞台）
  components/         Brand、CeremonyCurtain、GuestCard、Starfall、RibbonBurst、SteamFilmNav
  data/               2025/2026/2027 年度内容、2026-mobile-ex、charter、personalLikes、anticipated（含备用数据）
  themes/             年度主题（YearTheme）
  poster/             海报渲染器（ready.ts 可生成判定、render.ts canvas 排版）
  lib/                anticipated-api.ts（期待清单的读写与登录）
  styles/             全局 + 各功能 + 各年度主题 CSS
  types.ts            YearData / Award / Guest / YearTheme 等
server/               Steam 本地同步、SQLite 快照、首次游玩管理与导出工具 + 测试
worker/steam-library/ Cloudflare Worker：index.ts（路由）、steam.ts、monthly.ts、anticipated.ts、
                      security.ts、workflow.ts、steam-cover-overrides.ts、migrations/
scripts/              发布脚本（npm run ship）
public/data/          静态站点读取的数据文件（steam-film/*.v1.json）
public/images/        本地图片资源（由 .gitignore 排除，随 ship 发布）
docs/                 开发、Steam Film 与部署说明
```

年度内容位于 `src/data/`，主题位于 `src/themes/`，样式位于 `src/styles/`。图片文件不包含在 Git 仓库中；添加方式见各年度图片目录中的 README。

## 部署

构建 `dist/` 并发布到 Cloudflare Pages。前端是手写路由的单页应用，`public/_redirects` 已写入 `/* /index.html 200`，直接打开 `/2025`、`/steam-film` 等路径不会 404；`public/_headers` 让 `index.html` 不缓存、`/assets/*` 长期缓存、`/images/*` 30 天、`/data/*` 5 分钟，避免发版后浏览器拿着旧 HTML 去请求已经换名的 chunk。换成 Nginx 等其他静态托管时需要配上同样的回退与缓存规则，见[部署指南](docs/deployment.md)。

Steam 档案 API 需单独部署 Worker 并绑定 D1 与 Workflow（`worker/steam-library/wrangler.jsonc`：路由 `bakaaward.com/v1/*`、D1 `baka-award-steam-library`、Workflow `SteamLibrarySyncWorkflow`、cron `0 * * * *`）；配置说明见[Steam 收藏页说明](docs/steam-library.md)。

GitHub Actions（`.github/workflows/ci.yml`）在每次 push 和 PR 上跑 `npm ci` → `npm run typecheck` → `npm test` → `npm run build`。

### 日常发版

```bash
npm run ship           # 构建并发布前端
npm run ship:sync      # 先跑本地 Steam 同步导出，再发布
npm run ship:worker    # 先部署 Worker（改了 worker 代码时）
npm run ship -- --dry  # 只打印将要执行的命令
```

Worker 的 Steam 数据由定时任务每小时自行更新，**不需要**每次发版都部署 Worker。

下面这些不属于日常流程，按需单独执行：

| 动作 | 命令 | 时机 |
| --- | --- | --- |
| 建表 / 加索引 | `cd worker/steam-library && npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc` | 表结构变更时一次性执行（如 0010 / 0011 的期待清单） |
| 部署 Worker | `cd worker/steam-library && npx wrangler deploy --config wrangler.jsonc` | 改了 `worker/` 代码时 |
| 补充历史首玩日期 | `4_steam_first_played_fetcher` 的 probe / fetch / report / export，再 `npm run timeline:manage` 确认导入 | 新增游戏且想补日期时 |
| 单独同步静态数据 | `npm run steam:update` | 只想更新 `public/data` 而不发版时 |
| 抓徽章图标 | `node var/tmp/sync-badges-local.mjs` 后 `npm run ship` | Steam 徽章有变化时 |

> 2026-12 调整：cron 从每 10 分钟改成每小时。每轮同步会对全库约 514 款游戏做一次 UPDATE，10 分钟一轮就是 74k 行写入/天，撞到 D1 免费额度（10 万行/天）导致同步卡在 playtime 阶段。每小时约 12k 行，留足余量。

## 文档

- [部署指南](docs/deployment.md)（自建 Ubuntu + Nginx 备选）
- [日常维护手册](docs/maintenance.md)
- [Steam 收藏页说明](docs/steam-library.md)
- [Steam Film Archive 指南](docs/steam-film-archive.md)
- [时间轴指南](docs/first-play-timeline.md)
- [典礼排版踩坑记录](docs/ceremony-layout-notes.md)
- [Roadmap](roadmap.md)

## 许可

项目目前没有附带开源许可证。公开仓库本身不授予复制、修改或再发布代码的许可；图片素材的使用权需由使用者自行确认。

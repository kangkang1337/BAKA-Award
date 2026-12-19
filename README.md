# BAKA AWARD

BAKA AWARD 是个人游戏年度颁奖与回顾网站，不代表任何媒体、组织或行业机构。网站使用 React、TypeScript 和 Vite 构建，可发布为静态站点。

线上网站：[bakaaward.com](https://bakaaward.com)

## 本地开发

需要 Node.js `22.13+`。Vite 本身只要求 `22.12+`，但 `server/` 下的本地工具链使用 `node:sqlite`，测试与 `steam:*` 脚本依赖类型剥离，Node 20 无法运行这些命令。

```bash
npm ci
npm run dev
```

构建和预览：

```bash
npm run build
npm run preview
```

## First Play Timeline

`/steam-film` 现在展示个人首次游玩时间轴。运行本地管理器：

```bash
npm run timeline:manage
```

它只监听 `127.0.0.1`，使用已有的 `var/steam-film-static.sqlite`，添加或确认记录后自动生成静态时间轴 JSON。小黑盒历史文件、导入原件与 SQLite 都留在被 Git 忽略的 `var/` 下。导入模板、字段和冲突处理见[时间轴指南](docs/first-play-timeline.md)。

首次游玩日期只取个人确认或导入的历史记录，不从 Steam 累计时长、成就、最后游玩时间或网站首次记录推断。加入时间轴的游戏和评语会在网站上公开。

## Steam Film Archive

Steam Film Archive 分为三个页面：`/steam-film` 是个人首次游玩时间轴，`/steam-film/me` 是当前 Steam 游戏库，`/steam-film/monthly` 是同一份数据的月度统计（每日采样、日历、里程碑、上月对比）。时间轴继续使用本机 SQLite、手动记录和静态导出；「我的」和「月报」通过 Cloudflare Worker 与 D1 获取全库、成就、估值和每日采样。页面不会直接连接 Steam。

游戏库页面会向访客公开 Steam API 可读取的游戏名、AppID、封面、时长、成就和估值。Worker 的 Steam API Key、SteamID64、管理密码哈希与会话密钥必须只存为 Cloudflare Secrets。部署和开发步骤见[Steam 收藏页说明](docs/steam-library.md)。本机时间轴同步配置与导出方法见[Steam Film Archive 指南](docs/steam-film-archive.md)。

## 全成就长廊

`/hall` 按**全成就达成时间从近到远**排列所有「成就全部解锁」的游戏，视觉沿用主页的深黑 + 荧光酸绿 + 网格语言，四周叠低对比度的漂浮玻璃碎片，内容区不受干扰。

达成时间取自 `GetPlayerAchievements` 里最后一个解锁成就的 `unlocktime`，存在 `steam_games.achievement_completed_at`（migration 0009）。历史数据靠 Workflow 的维护步骤每轮补 8 款，约一小时补完 59 款。碑文同时显示成就数、达成日期和游玩时长。

数据直接读 `/v1/library`，不需要新增接口。入口在主页 hero 区。

统计卡第三格是「平均 X 天 / 一个全成就」——首尾达成时间跨度 ÷ 间隔数。

## 典礼档案

每届典礼在 `/2025`、`/2026` 逐页推进，2026 还有 `/2026/lineup` 节目单视图（全部奖项一页看完，点任意一行跳对应颁奖幕）。

- **结尾四个环节**：年度游戏 → 嘉宾的年度总结（`closingSummary`）→ 下一届嘉宾揭晓（`nextGuest`）→ 谢幕。后两个都可选：没写总结或还没定下一届嘉宾时直接跳过，进度条和阶段圆点会按实际存在的阶段算。揭晓只显示年份、立绘和姓名（`NextGuestReveal` 类型本身不带 theme / introduction）；进入时立绘和名字是模糊的，点击任意位置才变清晰（年份一直清晰）。总结的文字颜色跟随该届的 `--fg`，浅色届也能看清。
- **独立链接**：`/2026#narrative`、`/2026#goty`、`#summary`、`#nextGuest` 这类 hash 直达对应阶段；翻页时用 `replaceState` 同步地址，刷新/分享都能回到原处。
- **获奖理由**：`Award.reason` 可选字段，颁奖页在嘉宾短评之上渲染（`WHY IT WON` 左侧酸绿竖线）。内容按届放在 `src/data/{year}.ts` 的 `reasonsByAward` 映射里。
- **评选章程**：完整四节（评选原则 5 条、常设奖 01–11、当届特别奖、奖项之间的关系）在 `/charter` 子页面，数据在 `src/data/charter.ts`。首页 `#charter` 区块只放摘要（引言 + 五条原则 + 「阅读完整章程」入口）。
- **谢幕**：幕布关闭后停留，不自动跳回首页，访客自己点任意位置返回。

内容位于 `src/data/2025.ts`、`2026.ts`、`2027.ts`；样式在 `theme-2025.css`、`theme-2026.css`、`theme-2027.css`、`responsive-ceremony.css`。排版踩坑记录见 [docs/ceremony-layout-notes.md](docs/ceremony-layout-notes.md)。未来计划见 [roadmap.md](roadmap.md)。

## 2027 · LOW FREQUENCY

2027 的视觉方向：山田凉（Ryo Yamada）担任嘉宾，深夜地下 Live House 的冷蓝配色（深夜黑蓝 `#101522`、靛蓝 `#536BC0`、电子蓝 `#829BFF`、信号青 `#71D6D0`、雾白 `#DCE2F2`）。主题在 `src/themes/2027.ts`，复用现有 `YearTheme`；数据在 `src/data/2027.ts`。

- 奖项先放常驻 01–10 的占位（`winner: null`，典礼显示「待揭晓」封套）；特殊奖、GOTY 与内容待揭晓。
- 主题样式在 `theme-2027.css`：冷蓝灯光、均衡器 / 波形小装饰、`frequency-cover` 开场；布局骨架复用 2026 的 compositions（选择器已同时匹配 `--2027`）。
- 典礼入口 `/2027`，节目单 `/2027/lineup`；首页有第三张年份卡；2026 的 `nextGuest` 已指向 2027。
- 年度印记暂不包含 2027（等之后再补）。

## 年度印记

`/yearbook` 是逐年累积的纪念册：每年一块，左边是当年的嘉宾，右边是年度游戏（取自 `awards` 里 `id === 'goty'` 的奖项），配色用该届自己的年度主题。

每块有两个动作：`WATCH CEREMONY` 进当年典礼、`VIEW WINNER` 用 `/<year>#goty` 直达年度游戏那一幕。最新一届排在最前，手机端上下堆叠。

嘉宾立绘按原始比例显示（不裁切、限高 460px），名字下方是 `guest.quote` 那句「…」（可选字段）。`closingSummary`（年度总结）和 `nextGuest`（下一届揭晓）在 `src/data/{year}.ts` 里按届填写。

入口在首页 hero 的 YEARBOOK 链接和典礼结束页的「查看历年年度印记」按钮。

## NO MATTER WHAT, I LIKE IT

`/likes` 是独立于典礼和年度印记的个人收藏：收录当年玩过、没拿到当届正式奖项、但自己确实想留下来的游戏。不排名、不评奖，也不参与任何评选。

每条记录只有四样：年份、作品名、一张自己的游戏截图、一小段感想（`note`，第一人称，不写成评奖理由）。数据在 `src/data/personalLikes.ts`，字段 `{ id, year, name, image?, note }`——没有 `awardId` / `rank` / `score`，因为它不和奖项产生关联。页面按年份倒序分组，年内顺序就是数组顺序（手动排，不暗示名次）。

截图放 `public/images/likes/<year>/<文件夹>/`（`public/images/**` 不进 git，跟立绘一样由 `npm run ship` 发布）；没有图时卡片显示占位。2025 年暂时没有条目，2026 年收了 7 条。

入口是首页 hero 的第 6 张档案卡；它不进典礼流程、不加进节目单、不动奖项数量，也不塞进 Yearbook。

## 评选章程

`/charter` 是完整的 BAKA AWARD 评选章程，分四节：评选原则（3 段引言 + 5 条原则）、常设奖项（01–11，带编号 / 英文名 / 说明，年度游戏另有第二段）、当届特别奖（4 个以 2026 为例 + 常驻的嘉宾特别奖）、关于奖项之间的关系。

数据在 `src/data/charter.ts`，奖项带锚点 id（`/charter#gameplay`、`/charter#goty` 等）。首页 `#charter` 区块只放摘要：标题、短引言、五条原则和一个「阅读完整章程」的链接。

## MOST ANTICIPATED

`/anticipated` 是「明年期待」：每年年末列出的下一年想玩的游戏清单（不是预测，也不是待办，不排名）。按年份倒序永久保存。数据在 D1：`anticipated_years`（年份，空年份也能留）和 `anticipated_games`（游戏）。`GET /v1/anticipated` 公开读，`PUT /v1/anticipated` 整份保存（需要管理密码登录 + CSRF，复用 Worker 的 `/v1/auth/login`）。

页面上登录后可以直接改：名字、分类、一句理由、状态（计划游玩 / 游玩中 / 观察中 / 已完成 / 暂未实现——「暂未实现」指这一年原本期待游玩、最终却没能玩到），并可增删条目、加年份。没有封面图时用编号占位。`src/data/anticipated.ts` 里有一份内置备用数据（API 不通时显示，此时禁用编辑并提供「重新读取」——备用数据不会被当作服务器数据提交）。

首页 `#anticipated` 是 03 号档案（在 `#charter` 之后）：年份、前四款名字、`VIEW EXPECTATIONS` 入口。

## POSTER GENERATOR

典礼结束页（幕布落下后）出现 `GENERATE YEAR POSTER`，进入 `/2025/poster` 或 `/2026/poster` 自动生成该届的年度海报（2027 等奖项和理由补齐后才有按钮）。

- 渲染器 `src/poster/render.ts`（纯前端 canvas，2400 px 宽）：封面（年度主题、嘉宾立绘、嘉宾短评）→ 奖项（常设 + 特别奖，主图、完整获奖理由、完整嘉宾短评）→ 年度游戏单独收尾。只取 `winner.screenshots[0]`（没有就用 `cover`），按原比例绘制不裁切。
- 段落按奖项之间自然切开（每段 ≤ 6800 px），文件名 `BAKA-AWARD-2026-01-cover.jpg`、`02-awards-1.jpg`…；页面上每段单独预览和下载，用 Photoshop 按序号拼接。
- `src/poster/ready.ts` 的 `isPosterReady` 判断能否生成（GOTY 存在、所有奖项都有 winner + reason）。
- 不依赖 Ceremony 的 DOM，改典礼页面不影响海报。

## 时长全景

`/panorama` 把每款玩过的游戏铺成一整面镶嵌墙。每个网格单元本身就是一张头图的比例（460:215），卡片占 `n×n` 格时比例仍然精确，所以大小差异和不变形可以同时成立。

占几格由时长决定：100 小时以上 `3×3`，20–100 小时 `2×2`，其余 `1×1`；`grid-auto-flow: dense` 负责把空隙补齐，列数由总格数需求反推，保证装进一屏。桌面端整页不滚动，窄屏退回按√时长定宽的流式排布并允许滚动。

全成就的格子用酸绿内描边，悬停显示游戏名和时长。

## 徽章陈列

`/badges` 分两块：顶部的等级卡（Steam 等级、经验、距下一级还差多少、徽章总数）和下面的展柜墙。每个徽章一个玻璃罩，悬停时罩子整体升到展品上方，徽章放大并发光。

数据分两条路：

- **等级、经验、徽章列表**：Worker 每 24 小时调一次 `IPlayerService/GetBadges`，写入 `steam_badge_state` 和 `steam_badges`。
- **徽章图标**：Steam 社区页对 Cloudflare 出口 IP 有保护，Worker 抓不到，所以改成本地手动抓取并生成静态 JSON：

```bash
node var/tmp/sync-badges-local.mjs    # 抓 steamcommunity.com 的徽章页
npm run ship                          # 连同 public/data/steam-film/badges.v1.json 一起发布
```

游戏徽章的 `badgeid` 固定是 1，靠响应里的 `appid` 区分；活动与年限徽章没有 appid。图标在 JSON 里以 `app:<appid>` / `badge:<badgeid>` 为键。抓到的图标走 `/v1/badge-icon?src=` 由 Worker 转发，避免访客直连 Steam CDN；没匹配上的徽章显示等级数字占位。

导航里有四个 tab：时间轴 / 我的 / 月报 / 全景。主页 hero 另有四个入口：时间轴、全成就长廊、时长全景、徽章陈列。

## 项目结构

```text
src/                 React 页面、组件、年度内容与样式
server/              Steam 本地同步、SQLite 快照、首次游玩管理与导出工具
worker/              Cloudflare Worker、D1 迁移与 Steam 收藏同步流程
scripts/             发布脚本（npm run ship）
public/data/          静态网站读取的数据文件
public/images/       本地图片资源（由 .gitignore 排除）
docs/                开发、Steam Film 与部署说明
```

年度内容位于 `src/data/`。图片文件不包含在 Git 仓库中；添加方式见各年度图片目录中的 README。

## 部署

构建 `dist/` 并发布到 Cloudflare Pages。前端是手写路由的单页应用，`public/_redirects` 已写入 `/* /index.html 200`，直接打开 `/2025`、`/steam-film` 等路径不会 404；`public/_headers` 让 `index.html` 不缓存、`/assets/*` 长期缓存，避免发版后浏览器拿着旧 HTML 去请求已经换名的 chunk；换成 Nginx 等其他静态托管时需要配上同样的回退与缓存规则，见[部署指南](docs/deployment.md)。Steam 收藏 API 需单独部署 Worker 并绑定 D1 与 Workflow；配置说明见[Steam 收藏页说明](docs/steam-library.md)。

GitHub Actions（`.github/workflows/ci.yml`）在每次 push 和 PR 上跑 `npm ci` → `npm run typecheck` → `npm test` → `npm run build`。

### 日常发版

```bash
npm run ship           # 构建并发布前端
npm run ship:sync      # 先跑本地 Steam 同步导出，再发布
npm run ship:worker    # 先部署 Worker（改了 worker 代码时）
npm run ship -- --dry  # 只打印将要执行的命令
```

Worker 的 Steam 数据由定时任务每小时自行更新，**不需要**每次发版都部署 Worker。

> 2026-12 调整：cron 从每 10 分钟改成每小时。每轮同步会对全库约 514 款游戏做一次 UPDATE，10 分钟一轮就是 74k 行写入/天，撞到 D1 免费额度（10 万行/天）导致同步卡在 playtime 阶段。每小时约 12k 行，留足余量。

下面这些不属于日常流程，按需单独执行：

| 动作 | 命令 | 时机 |
| --- | --- | --- |
| 建表 / 加索引 | `cd worker/steam-library && npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc` | 表结构变更时一次性执行 |
| 补充历史首玩日期 | `4_steam_first_played_fetcher` 的 probe/fetch/report/export，再 `npm run timeline:manage` 确认导入 | 新增游戏且想补日期时 |
| 单独同步静态数据 | `npm run steam:update` | 只想更新 `public/data` 而不发版时 |

## 许可

项目目前没有附带开源许可证。公开仓库本身不授予复制、修改或再发布代码的许可；图片素材的使用权需由使用者自行确认。


# Roadmap

BAKA AWARD 的功能已经到齐（见 [README](README.md)）。这份文档记录两件事：**还没做的内容与想法**，以及**已经完成的（留作回看）**。想到什么写什么，不一定做。

## 当前阶段（2026-12）

- 2025、2026 两届典礼已完成并归档；2026 的 `closingSummary`、`guest.quote`、`nextGuest` 都填好了。
- 2027 的视觉方向已定：LOW FREQUENCY（山田凉 / 冷蓝地下 Live House），10 个常驻奖项是占位，内容待揭晓。
- 全部计划功能已上线：颁奖典礼、节目单、年度印记、评选章程、个人收藏、MOST ANTICIPATED、POSTER GENERATOR、Steam 档案（时间轴 / 游戏库 / 月报 / 全成就长廊 / 时长全景 / 徽章陈列）。
- **进入内容维护阶段**：往后每年只更新游戏、截图、文案、嘉宾和名单，不再为了加功能而加功能。

## 接下来

按顺序：

1. **2027 的内容**（当前最大的待办）——等年度结束时填上，详见下面「2027 待写内容」。
2. **MOST ANTICIPATED 年末更新**——每年年末（登录 `/anticipated` 直接改）把下一年的期待名单写好，补上前一年的「暂未实现」。
3. **难忘瞬间（THE AFTERIMAGE）**——等有素材后先在首页做一个区块：每年挑几个真正留在记忆里的瞬间（剧情转折 / 一场战斗 / 一句对话 / 一个停下来发呆的地方），不按奖项分类；之后可跨年累积成独立页。

### 2027 待写内容

- 奖项内容（获奖作品、描述、理由、短评）——现在只有 10 个常驻奖项占位（`winner: null`）。
- 每个奖的嘉宾立绘（`guestImage`）——素材找好后填；不填时典礼统一用嘉宾主立绘 `/images/2027/guest/00.webp`。
- `closingSummary` / `guest.quote`（届时再写），以及特别奖、年度游戏。
- 年度印记加 2027（`App.tsx` 里 Yearbook 的数组目前是 `[year2025, year2026]`）。
- 2027 的海报：`/2027/poster` 路由已经在了，数据齐全后 `isPosterReady` 自动放行。
- 2025 / 2026 的个人收藏里 2025 暂时空缺，2026 已录 7 条；以后每年继续补（`/likes`）。

### 新增一届的清单（备忘）

1. `src/data/{year}.ts`：奖项、嘉宾、`closingSummary`、`nextGuest`、图片路径；`src/themes/{year}.ts` 与 `src/styles/theme-{year}.css`。
2. `App.tsx` 加 `/{year}`、`/{year}/lineup`、`/{year}/poster` 路由；`Home.tsx` 加年份卡（首页年份卡目前是写死的 2025 / 2026 / 2027）。
3. 上一届的 `nextGuest` 指向新一届；`Yearbook` 的年份数组加进新一届。
4. 材料放 `public/images/{year}/`（不进 git，随 `npm run ship` 发布）。
5. 年末更新 `/anticipated` 名单。
6. `npm run typecheck` → `npm test` → `npm run build`；发布走 `npm run ship`。

## 以后想做

### 内容

- **跨年度回顾（`THROUGH THE YEARS`）**：历届年度游戏、嘉宾、偏好的变化、历届提名/获奖对照。等第三、四届积累够再做。
- **历届年度游戏陈列室**：一个页面展示所有年份的 GOTY，年份多了再单独做。
- **年度总结独立页**：目前用 `closingSummary` 放在典礼结尾（已做）；要不要再单独做页面，等届数多了再说。

### 体验

- **分享信息**：每届专属的 `<title>` / description / OG 图（社交分享封面）；每个奖项的分享卡片。
- **页面内隐私说明**：把 README 里「公开数据范围」那段搬到站内，访客能直接看到范围。

### 数据

- **购入日期**：Steam 不通过 API 提供。做的话需要用浏览器 cookie 抓一次消费历史页，生成静态 JSON（像徽章图标那样）。
- **徽章图标补齐**：`badgeId` 66 / 69 在社区页上没有图标，继续用数字占位。
- **BAKA AWARD × Steam Archive 联动**：游戏库卡片挂上获奖标识（`2026 BEST NARRATIVE`，点击跳颁奖页）；奖项页反过来显示该游戏累计时长 / 成就 / 达成日期。最有特色的一条，需要把两届的「游戏 → 奖项」映射过一遍。
- **首玩时间轴的「购入 N 天后第一次打开」**：依赖购入日期，数据到手后才能做。

### 想过的小内容（2026-12 聊过，先放着）

一次性聊过一批「让首页 / 档案更有个人味道」的想法，想做时再挑：

- **随机存档点**：首页按钮随机抽一条现有游戏（获奖作品 / 个人收藏里那些有文字的），零维护，最划算。
- **正在游玩 / CURRENTLY PLAYING**：首页小条（封面、一句话、开始日期），要带更新时间免得过期。
- **年度数字、起点与终点、年度一帧、玩家手记**：更适合并入 `/yearbook` 每届单元，不新增入口。
- **尚未完成的旅程 / 未完之作**：未来待办已经落地成 MOST ANTICIPATED（`/anticipated`）；剩下的「正在走 / 停在某处」以后还可以合成一个「旅程」页（不写进度）。
- **年度声音、年度群像、再访旧作、片尾之后、跨年回声**：内容驱动，等有素材或届数多了再说。

### 工程

- **图片资源备份**：`public/images` 被 `.gitignore` 排除，仓库不能重建整套视觉档案。建议单独一份备份 + 清单（路径、尺寸、来源）。
- **图片来源记录**：截图/角色图/徽章图的来源和授权，方便多年后确认。
- **Playwright E2E**：目前只有 server 侧测试（`npm test` 13 个文件），精细的 CSS 和响应式布局还没有浏览器级回归。
- **海报渲染的更多选项**：现在的海报每段 2400 px 宽，2026 是 11 段；以后可以按需提供更少段数或更低分辨率。手机上大画布较吃内存，也可以加提示。

## 已完成

按主题整理，留作回看。

### 典礼与年度档案

- 2025、2026 两届完整典礼；2027 LOW FREQUENCY 框架（视觉方向、主题色、开场、10 个常驻占位奖项）
- 手写 SPA 路由（`pushState` / `popstate`）；奖项 hash 独立链接，刷新 / 分享回到原幕
- 奖项 11 种布局（`AwardStage`）；2026 的 compositions 样式共享给 2027
- 节目单视图 `/2025|2026|2027/lineup`
- 获奖理由（2025 十一项、2026 十六项）
- 典礼结尾四环节：年度游戏 → 嘉宾年度总结 → 下一届嘉宾揭晓 → 谢幕（总结 / 揭晓缺省自动跳过）
- `closingSummary` / `nextGuest` 数据字段，两届已填；2025 的 `nextGuest` 指向 2026，2026 指向 2027
- 年度印记嘉宾立绘保持原比例、名字放大、下方一句话；总结文字色跟随该届前景色
- 下一届嘉宾揭晓：先模糊，点击后清晰（年份始终清晰）
- 典礼结束不自动返回首页；幕布关闭后停留
- 2026 特别页 `/2026/ex/mobile`（手机里的小日子）
- 年度印记 `/yearbook`：每届的嘉宾和 GOTY 一页看完，带 WATCH CEREMONY / VIEW WINNER
- 评选章程：完整版独立成 `/charter`（`src/data/charter.ts`），首页 `#charter` 换成摘要 + 入口
- `NO MATTER WHAT, I LIKE IT` `/likes`（独立于奖项与 Yearbook，2026 七条）
- MOST ANTICIPATED `/anticipated`：D1 存储（`anticipated_games` + `anticipated_years`，migration 0010 / 0011）+ 首页 03 区块；网页内可改状态 / 名称 / 理由、增删条目、加年份（状态含 `watching` 观察中）；读取失败禁用编辑，会话过期可重新登录且保留草稿
- POSTER GENERATOR：典礼结束页入口 + `/2025/poster` `/2026/poster` 分段 JPG（canvas，2400 宽，封面 / 奖项 / 年度游戏，主图 + 完整理由与短评、每奖右侧倾斜嘉宾立绘、每段 2–3 个不重复小装饰、奖项之间自动分页）

### Steam 档案

- First Play Timeline `/steam-film`：本地 SQLite + `timeline:manage` 管理器 + 静态 JSON
- Steam 游戏库 `/steam-film/me`：Worker + D1 + Workflow 同步（cron 每小时），含成就与估值
- 月报 `/steam-film/monthly`：每日采样、日历、里程碑、上月对比
- 全成就长廊 `/hall`：按达成时间排序（`achievement_completed_at`，migration 0009）+ 平均间隔统计
- 时长全景 `/panorama`：网格镶嵌（460:215 单元、3×3 / 2×2 / 1×1、dense）
- 徽章陈列 `/badges`：等级卡 + 玻璃罩展柜 + 本地图标抓取（`badges.v1.json`）+ Worker 图标代理（白名单、超时、大小、MIME、重定向复检）
- 徽章同步版本化发布（写完整新版本再切指针：`steam_badges_v2` / `v3`）

### 网站与工程

- 首页：hero 六张入口卡、01 THE ARCHIVE（三张年份卡 + 2026 EX 入口）、02 THE CHARTER 摘要、03 LOOKING AHEAD
- 统一品牌与样式：`Brand`、全局 `global.css`、各功能独立 CSS、年度主题 CSS
- `public/_redirects`（SPA 回退）与 `public/_headers`（`index.html` 不缓存、带 hash 资源长期缓存）
- GitHub Actions：`npm ci` → `typecheck` → `test` → `build`
- 测试：`server/` 13 个 `node:test` 文件（含海报 ready 判定）
- cron 从 10 分钟降到 1 小时，避开 D1 每日写入配额
- 管理登录与安全：`ADMIN_PASSWORD_HASH` / `SESSION_SECRET`、HttpOnly 会话 Cookie（1 小时）、`X-CSRF-Token`、来源校验、登录限流
- 发布脚本 `scripts/publish.mjs`（`ship` / `ship:sync` / `ship:worker` / `--dry`）
- 图片体积优化：84 MB → 18.5 MB（`2026/games` 64 MB → 8 MB；伪 WebP 转真 WebP、按展示尺寸限宽；`scripts/optimize-images.mjs` + `npm run images:optimize`；`/images/*` 30 天缓存、`/data/*` 5 分钟）
- 文档：README、部署指南、Steam 收藏页说明、Steam Film Archive 指南、时间轴指南、典礼排版踩坑记录

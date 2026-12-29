# 日常维护手册

什么时候需要跑这些命令：

- **平时**（玩游戏、解锁成就、买游戏）→ Worker 的 cron 每小时自动同步游戏库 / 成就 / 价格 / 每日快照，**不用跑任何本地命令**；页面上的库、月报、全成就长廊自动更新。
- **账号有很大变化**（买了很多游戏、徽章有变化、要补/改首次游玩日期）→ 跑下面的全流程。
- **改了 `worker/` 代码** → 部署 Worker（见「Worker 与迁移」）。
- **表结构变更** → 先应用 D1 迁移，再部署 Worker。

## A. 账号有大变化：完整流程

```powershell
# ① 本地 Steam 同步 + 导出时间轴 / 档案 / 月报 JSON（会请求 Steam API）
cd "C:\Users\18500\Desktop\program\personal\2_baka_award"
npm run steam:update

# ② 导出游戏库清单（给首次游玩日期的 fetcher 用）
npm run steam:manifest

# ③ 首次游玩日期补全（另一个项目：4_steam_first_played_fetcher）
cd "C:\Users\18500\Desktop\program\personal\4_steam_first_played_fetcher"
npm run probe
npm run fetch
npm run report -- --library "C:\Users\18500\Desktop\program\personal\2_baka_award\var\exports\steam-library-manifest.json"
npm run export -- --library "C:\Users\18500\Desktop\program\personal\2_baka_award\var\exports\steam-library-manifest.json"

# ④ 导入 + 核对 + 本地确认
cd "C:\Users\18500\Desktop\program\personal\2_baka_award"
node .\var\tools\steam-first-play-import.mjs
node .\var\tools\verify-import.mjs
npm run timeline:manage
#    导入结果可看：var\imports\steam-first-play\matched-import.json

# ⑤ 再导出（把新确认的首玩日期写进公开 JSON）
npm run steam:export

# ⑥ 徽章图标（Steam 徽章有变化时）
node var\tmp\sync-badges-local.mjs
#    产物：public/data/steam-film/badge-icons/*、public/data/steam-film/badges.v1.json

# ⑦ 检查 + 发布前端
npm test
npm run ship
```

`npm run ship` 等价于：

```powershell
npm run build -- --configLoader native
npx wrangler pages deploy dist --project-name=baka-award --branch=main
```

## B. 只补首次游玩日期（不需要跑整条 A）

```powershell
cd "C:\Users\18500\Desktop\program\personal\2_baka_award"
npm run steam:update          # 已有最新数据的话可以跳过，只跑 steam:manifest
npm run steam:manifest
# …③ fetcher 四步…
node .\var\tools\steam-first-play-import.mjs
node .\var\tools\verify-import.mjs
npm run timeline:manage       # 确认无误
npm run steam:export
npm run ship
```

## C. 只徽章有变化

```powershell
cd "C:\Users\18500\Desktop\program\personal\2_baka_award"
node var\tmp\sync-badges-local.mjs
npm run ship
```

徽章的**等级 / 经验 / 徽章列表**由 Worker 每 24 小时自动调 `IPlayerService/GetBadges` 写入 D1，不用手动；本地抓的是**图标**（Steam 社区页对 Cloudflare 出口有限制）。

## D. Worker 与迁移

平时**不需要**部署 Worker（cron 每小时自动同步）。只有改了 `worker/` 代码或表结构时：

```powershell
# 改了 Worker 代码：部署 Worker + 发布前端
cd "C:\Users\18500\Desktop\program\personal\2_baka_award"
npm run ship:worker

# 或分开做：只部署 Worker
cd "C:\Users\18500\Desktop\program\personal\2_baka_award\worker\steam-library"
npm run deploy        # = npx wrangler deploy --config wrangler.jsonc

# 表结构变更（一次性）：先迁移，再部署
cd "C:\Users\18500\Desktop\program\personal\2_baka_award\worker\steam-library"
npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc
npm run deploy
```

需要立刻同步而不是等下一轮 cron：在站点上登录后点「更新」（`POST /v1/sync`）。

## 命令对照

| 命令 | 作用 | 联网 |
| --- | --- | --- |
| `npm run steam:sync` | 只同步本地 Steam 数据 → 本地 SQLite | 是（Steam API） |
| `npm run steam:export` | 只把本地 SQLite 导出到 `public/data/steam-film/*.json` | 否 |
| `npm run steam:update` | `steam:sync` + `steam:export` | 是 |
| `npm run steam:manifest` | 导出 `var/exports/steam-library-manifest.json`（给 fetcher 用） | 否 |
| `npm run timeline:manage` | 本地时间轴管理器（只监听 127.0.0.1） | 否 |
| `npm run ship` | `build` + `wrangler pages deploy dist` | 是（Cloudflare） |
| `npm run ship:worker` | `wrangler deploy`（Worker）+ `ship` | 是 |
| `node var\tmp\sync-badges-local.mjs` | 抓徽章图标写进 `public/data/steam-film/` | 是（Steam 社区） |

## 注意

- `var/` 不进 git：`var/tmp/sync-badges-local.mjs`、`var/tools/*`、本地 SQLite 都是本机文件，记得单独备份。
- `public/images/**` 不进 git，随 `npm run ship` 一起发布；新加的大图先跑 `npm run images:optimize`。
- 工作区出现 `public/data/steam-film/badge-icons/` 新文件或 `badges.v1.json` 修改，是徽章图标脚本的产物，按需一起提交/发布。
- 首玩日期只认人工确认或导入的历史，不从 Steam 时长/成就推断。

## 部署后全站没样式（CSS 被回成 HTML）

症状：页面变成裸 HTML（全站黑白纯文字）；DevTools 里能看到
`Refused to apply style ... because its MIME type ('text/html') is not a supported stylesheet MIME type`。

原因：Cloudflare Pages 的边缘缓存里，某个带 hash 的 CSS 地址被 SPA fallback 的 `index.html`
（200）占住了，而 `/assets/*` 又是 `immutable` 缓存，于是那个节点一直把 HTML 当 CSS 回。
源站（回源）拿到的仍是 `text/css`，所以直接 curl 可能是好的。

处理（任选其一，马上生效）：

- Cloudflare 控制台 → Caching → Purge Cache，按 URL 清掉那个 CSS（或 Purge Everything）；
- 改一行 CSS 内容重新 `npm run ship`，CSS 文件名 hash 会变，浏览器和边缘都会取新的。

排查：Chrome 打开线上，控制台里 `document.styleSheets[0].cssRules.length` 正常应是几千（不是报错），
`fetch(location.origin + document.querySelector('link[rel=stylesheet]').getAttribute('href'), { cache: 'reload' })`
的 `content-type` 应是 `text/css`。

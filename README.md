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

`/hall` 按游玩时长从长到短排列所有「成就全部解锁」的游戏，视觉沿用主页的深黑 + 荧光酸绿 + 网格语言，四周叠低对比度的漂浮玻璃碎片，内容区不受干扰。

数据直接读 `/v1/library` 并在浏览器里筛出 `achievementUnlocked === achievementTotal`，不需要新增接口。入口在主页 hero 区，与 FIRST PLAY TIMELINE 并排。

## 时长全景

`/panorama` 把每款玩过的游戏画成一块矩形，面积正比于游玩时长（treemap，二分切割实现，`src/data/treemap.ts`），全成就的块用酸绿描边。只统计游玩时长大于 0 的游戏，零时长不占面积。窄屏切换到竖版画布并隐藏块内文字，避免整体缩放后文字小到不可读。

导航里有四个 tab：时间轴 / 我的 / 月报 / 全景。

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

构建 `dist/` 并发布到 Cloudflare Pages。前端是手写路由的单页应用，`public/_redirects` 已写入 `/* /index.html 200`，直接打开 `/2025`、`/steam-film` 等路径不会 404；换成 Nginx 等其他静态托管时需要配上同样的回退规则，见[部署指南](docs/deployment.md)。Steam 收藏 API 需单独部署 Worker 并绑定 D1 与 Workflow；配置说明见[Steam 收藏页说明](docs/steam-library.md)。

### 日常发版

```bash
npm run ship           # 构建并发布前端
npm run ship:sync      # 先跑本地 Steam 同步导出，再发布
npm run ship:worker    # 先部署 Worker（改了 worker 代码时）
npm run ship -- --dry  # 只打印将要执行的命令
```

Worker 的 Steam 数据由定时任务每 10 分钟自行更新，**不需要**每次发版都部署 Worker。

下面这些不属于日常流程，按需单独执行：

| 动作 | 命令 | 时机 |
| --- | --- | --- |
| 建表 / 加索引 | `cd worker/steam-library && npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc` | 表结构变更时一次性执行 |
| 补充历史首玩日期 | `4_steam_first_played_fetcher` 的 probe/fetch/report/export，再 `npm run timeline:manage` 确认导入 | 新增游戏且想补日期时 |
| 单独同步静态数据 | `npm run steam:update` | 只想更新 `public/data` 而不发版时 |

## 许可

项目目前没有附带开源许可证。公开仓库本身不授予复制、修改或再发布代码的许可；图片素材的使用权需由使用者自行确认。

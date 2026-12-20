# Steam 收藏页

`/steam-film/me` 展示 Steam API 当前可读取的完整游戏库，`/steam-film/monthly` 是同一份数据的月度统计，`/hall` 是按时长排列的全成就长廊。`/steam-film` 仍是独立的首次游玩时间轴，继续使用原有本地数据库和手动记录工具。

页面调用同域 `/v1/*` API。生产 API 由单独的 Cloudflare Worker 提供，游戏库版本、同步进度与历史快照写入 D1；Steam 密钥、玩家 SteamID64、管理密码哈希和会话密钥只配置为 Worker Secret。Pages 构建产物、浏览器代码和公开静态 JSON 不包含这些值。

## 数据与失败处理

- 每次同步先建立一个独立版本，完整验证 `GetOwnedGames` 后暂存游戏、游玩时长快照和库成员快照。
- `library_state` 只在完整游戏库和必要快照写入后切换。库请求、校验或数据库写入失败时，公开页面仍读取上一次完整版本。
- 月报按每日采样取数：采样只在完整库成功发布后写入，`queued` / `failed` 的批次不会产生采样。局部暂存行不会被当作有效的新版本。
- 成就与价格逐游戏标记 `ready`、`unsupported`、`unavailable`、`unknown`、`failed` 或缓存状态；成就快照只记录成功验证的进度。
- 完整库版本中部分成就或价格请求失败时，同步状态为 `partial`；明确状态后仍可展示完整游戏列表。失败字段不会伪装成 `0 / 0`。
- 商店价格走 `store.steampowered.com/api/appdetails`，逐款获取：先中国区，没有有效标价时再取美国区。估值使用原价；美元按同步时汇率换算，无法刷新时保留已有估价并标成旧值。30 天内成功取过价的记录直接沿用，不再请求。
- 曾经尝试用 `IStoreBrowseService/GetItems` 批量取价，但该接口返回的条目里 appid 与请求对不上，会把整库判成 `failed`，现已从主流程移除（解析器保留，`/v1/diagnose` 仍会探测它）。
- 所有 Steam 请求间隔 700 ms 且串行执行。
- 单轮同步有请求预算：价格约 30 款、成就约 10 款。Steam 对同一出口 IP 的突发限额实测在 40–50 次请求（一次跑完 488 款会在第 44 款之后整段被拒），因此整库靠多轮补齐。实测 `appdetails` 只接受单个 appid，传多个直接返回 400，价格无法再合并请求。
- Worker 每 10 分钟由 Cron Trigger 自动推进一批，两次同步之间至少间隔 9 分钟；也可以手动点「更新」提前触发。已完成的项目（价格 30 天内、成就 7 天内）不会再次入选，所以每轮都在推进而不是重复劳动。
- 本轮未入选的游戏会把上一版的成就与价格原样写进新版本行，不会退回 `pending` / `unknown`；`sync_runs.error_code` 为 `batch_pending` 表示还有剩余批次待处理。
- 游戏按累计游玩时长降序处理：万一中途被限流，先补上的也是玩得最多、最关心的那些。
- 库里游戏没有变化时（数量与 AppID 集合都一致）只做原地更新，不再复制整库快照行。免费版 D1 每天只有 10 万行写入，而每轮复制 488×3 行约 2500 行，一天就会耗尽额度并让后续 run 卡在 `queued`。原地更新时 `library_state` 指针不切换，所以 `/v1/library` 的「最近一次成功同步」改取最近一次完成的 run。
- 原地更新同样要跟着 Steam 刷新 `name`、`last_played_at`、`playtime_minutes`、`playtime_recent_minutes`：只写真正变化的行（通常个位数），否则页面的累计时长、近两周时长和排序会一直停在上一次增删游戏时的数字。
- 失败项按 4 小时退避重新排队，并在失败时把 `price_checked_at` / `achievement_updated_at` 记成本次尝试时间。没有退避时，一批高时长的失败记录会每轮重新占满按游玩时长排序的队列名额，低时长游戏永远排不上。判断逻辑在 `worker/steam-library/src/queue-policy.ts`，有独立回归测试。
- `unknown` 价格不等于「请求失败」：下架、合集包、未发售的游戏在 Steam 商店本来就没有标价（实测 23 款，含 Command & Conquer 合集、GTA V Legacy、Deadlock、Outer Worlds）。这类记录按 30 天复查，不按 4 小时退避来回空转，因此估值覆盖数会稳定在 465 / 488 左右，而不是 488。
- 没有任何游玩记录的游戏（`playtime_minutes = 0` 且 `playtime_recent_minutes = 0`）不参与成就队列：Steam 不会给出玩家成就数据，请求它只是白占名额（488 款里有 331 款属于这种情况）。这些记录在一轮里被统一标成 `unavailable`（玩家数据不可用），页面不再把它们显示成「本次获取失败」。
- `sync_runs.error_code` 里 `enrichment_throttled` 优先于其他取值：熔断发生后剩余批次会被跳过，失败计数为 0，若不优先判断就会被误报成 `batch_pending`，把限流问题藏起来。
- 所有对 `steam_games` 的写入都带 `EXISTS (SELECT 1 FROM sync_lock ...)` 条件：锁被新任务接管后，旧任务即使还在跑也写不进公开数据。
- 原地更新不是原子发布：一轮中途失败时，页面可能是新旧数据混合状态，前端提示按这个事实措辞，不声称「仍展示上一次完整数据」。
- `/v1/diagnose` 只在 `ENVIRONMENT=development` 下可用，生产环境返回 404：一次调用会用自己的 Steam 凭据打十几个外部请求，不能给访客当免费外呼入口。
- 月报改由每日采样表驱动（见下方「月报」），不再依赖 `game_playtime_snapshots`；后者只服务历史兼容与旧导出。
- 每轮写入约 55 行（enrichment 加 run 记录），按每 10 分钟一轮估算每天约 8,000 行，远低于免费版额度。
- 熔断阈值放在 80 次连续失败：20 次只有约 10 款游戏，一次网络抖动就会让整库被判死。
- 所有 Steam 请求共用一个 700 ms 节流闸门；429 与 5xx 最多重试 3 次并指数退避。连续 80 次失败后熔断，本阶段剩余游戏直接沿用上一轮数据，避免把整库刷成 `failed`。
- 成就进度按 7 天增量刷新：上一轮成功取过且未过期的记录不再请求 Steam，只有新记录或过期记录才会访问 API。`unsupported` / `unavailable` 同样计入 7 天窗口，避免对无成就游戏反复重试。
- 封面地址优先写旧路径 `cdn.cloudflare.steamstatic.com/steam/apps/{appid}/header.jpg`（对大多数游戏有效）；较新应用只有带 40 位内容哈希的 `store_item_assets` 地址，由商店接口回写，`worker/steam-library/src/steam-cover-overrides.ts` 另存一份实测哈希表兜底（与 `server/steam-cover-overrides.ts` 同步维护）。
- `playtime_2weeks` 只作为页面近两周字段，不参与月报计算。月报按 `Asia/Shanghai` 的每日采样取数。
- `/v1/library` 是公开读取接口。游戏名、AppID、封面、游玩时长、成就和估值会提供给访客；管理密码只保护同步操作，不让游戏库变成私有。

## Cloudflare 初次设置

在仓库根目录运行以下命令。先在 Cloudflare 中创建 D1，再把命令输出的数据库 ID 填入 `worker/steam-library/wrangler.jsonc` 的 `database_id`，替换本地开发用的全零 ID；不要把本地私密配置或游戏数据复制进仓库。

```powershell
cd "C:\Users\18500\Desktop\program\personal\2_baka_award"
npx wrangler d1 create baka-award-steam-library
cd .\worker\steam-library
npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc
```

为 Worker 配置 Secrets。`ADMIN_PASSWORD_HASH` 在本地交互式生成，输入密码时不会显示；请选择至少 16 位且专用于此网站的密码。Cloudflare Workers 的 WebCrypto PBKDF2 上限为 100,000 次，辅助脚本会生成兼容此限制的哈希。`SESSION_SECRET` 可以用辅助脚本生成。将这些值直接输入 Wrangler 提示，不要放进命令参数、聊天记录或 Git。

```powershell
node .\tools\create-admin-password-hash.mjs
node .\tools\generate-session-secret.mjs
npx wrangler secret put STEAM_API_KEY --config wrangler.jsonc
npx wrangler secret put STEAM_ID64 --config wrangler.jsonc
npx wrangler secret put ADMIN_PASSWORD_HASH --config wrangler.jsonc
npx wrangler secret put SESSION_SECRET --config wrangler.jsonc
```

每条 `secret put` 命令会等待输入对应值。`STEAM_API_KEY` 与 `STEAM_ID64` 只填 Cloudflare Secret；本地配置无需提交。更换管理员密码时重新生成哈希并更新 `ADMIN_PASSWORD_HASH`。

## 部署关系

Cloudflare Pages 继续发布主站静态文件。新增 Worker 使用 `bakaaward.com/v1/*` 路由，并通过 Workflow 分阶段运行整库同步。配置 `wrangler.jsonc` 中的 D1 ID 和 Worker Secrets 后，在 Worker 目录执行：

```powershell
npm run deploy
```

Worker 部署并确认 `/v1/library` 可访问后，再从项目根目录构建和发布 Pages。现有年度页面和首次游玩时间轴路由不变。部署 Worker 不会触发 Steam 同步。

## 本地开发

需要在 Worker 本地配置文件中放置自己的开发凭据。复制 `.dev.vars.example` 为 `.dev.vars` 并填写本地值；该文件已被 Git 忽略。不要复用生产管理密码，也不要把 `.dev.vars` 发到聊天或仓库。

```powershell
cd "C:\Users\18500\Desktop\program\personal\2_baka_award\worker\steam-library"
Copy-Item .dev.vars.example .dev.vars
npx wrangler d1 migrations apply DB --local --config wrangler.jsonc
npx wrangler dev --config wrangler.jsonc --port 8787 --var "ENVIRONMENT:development" --var "DEV_ORIGIN:http://localhost:5173"
```

另开终端启动前端：

```powershell
cd "C:\Users\18500\Desktop\program\personal\2_baka_award"
npm run dev
```

Vite 将 `/v1/*` 转发到本地 Worker。首次本地同步会真实请求 Steam，因此只有准备好使用本地凭据时再点击页面的「更新」。本地 Wrangler D1 与原有 `var/steam-film.sqlite`、`var/steam-film-static.sqlite` 完全分开。

## 月报

`/steam-film/monthly` 展示月度统计，数据来自 D1 的每日采样，不从 `playtime_2weeks` 反推。

- **采样规则**：每天第一次成功发布完整游戏库之后记录一次，日期（`Asia/Shanghai`，UTC+8）为主键，当天重复同步不会新增记录；`captured_at` 保留实际采样时间，不伪装成午夜。
- **明细**：`library_daily_snapshots` 存当天汇总，`game_daily_snapshots` 每款一行，含累计时长、近两周时长、最近游玩、成就进度与状态（`unavailable` 不能被当成 0）。汇总与明细写在同一个 D1 batch（单事务）里，不会留下半边数据；如果某天汇总存在但明细行数不足，下一轮会补写明细而不是直接跳过。
- **月度时长**：只比较当月第一个和最后一个采样点的累计时长差值。两端缺任何一端、或只有一天采样时，报告返回 `insufficient`，不补零也不插值。
- **排名**：月初已有的游戏比较两端时长差；月内新入库的游戏按时长从 0 起算，也可以进 Top；累计时长倒退的记录跳过并计入 `skippedRegressions`。
- **库变化是月末相对月初**：`addedGames` / `removedGames` 比较的是当月末与当月初的成员集合。如果某款游戏在月中加入又在月底前移出，两端都没有它，这次变化不会被统计——所以页面上写的是「月末相对月初的新增 / 移出」，而不是「本月内发生的变化」。
- **日历**：每个采样日取当天时长增量最大的那款游戏铺格子（增量由相邻两个采样日的累计时长做差，用窗口函数在 SQL 里算，不把整月明细读进 Worker）。**归属规则**：`snap[7] - snap[6]` 是 6 号那次记录之后到 7 号记录之间的游玩量，记到区间的**开始日**（6 号）——玩家 6 号玩的时长出现在 6 号那格；最后一次记录之后的增量要等下次同步才能算出来，所以最新一天不会立刻有数字。点击格子展开当天详情：总时长、当天有时长增长的每款游戏、以及两端都是 `ready` 时算出的新增成就数。算不出增量的日子明确标注「无法计算」，和「没有记录」分开表达，都不会被当成 0 游玩。月内新买的游戏第一次出现的那一行没有前一天可比，它的首次时长会从 0 起算并归到**上一个采样日**（和普通增量同一条规则；找不到上一个采样日就归到出现当天）；成就则取它在该窗口里**第一条 `ready` 的记录**从 0 起算（第一次出现可能还在排队抓成就），同样归到上一个采样日。头图走同域代理 `/v1/cover/{appid}`。
- **里程碑**：从两端采样里挑最多三件值得记的事——本月首次出现在库里的游戏、本月达成全成就的游戏（月初还不是）、本月新增成就最多的游戏（月内新买的从 0 起算）。没有一条成立时整块不渲染。
- **和上个月比**：页面同时拉取上月数据，只有两个月的报告都是 `ready` 时才出现对比块（时长变化百分比、游玩游戏数差、新增成就差、最常玩的是否换人），否则整块隐藏。游玩游戏数按日历里有正增量的游戏去重统计，不是「库里有几款」。
- **成就增量**：月初已有的游戏只在两端都是 `ready` 时相加，`unavailable` / `unsupported` 不计入分母；月内新入库的只要求月末是 `ready`，月初按 0 起算。
- **活跃天数**：只统计「有采样且累计时长出现增长」的日子，无采样的日子算缺口，不算没玩。
- **覆盖区间**：页面标题下直接写出实际覆盖范围（例如 12/06–12/31），首月数据不足时不冒充整月。

## 数据保留

每 10 分钟一轮同步，`sync_runs` 与 `exchange_rates` 每天各增长 144 行，不做清理会一直变大。每轮发布之后会顺带执行一次清理：

- 保留最近 **30 天**的 `sync_runs` 及其关联的 `steam_games`、`library_snapshots`、`game_playtime_snapshots`、`game_achievement_snapshots`
- `library_state` 指向的那一版**永不删除**，即使它超过保留期
- `exchange_rates`、`admin_sessions` 同样按 30 天 / 过期时间清理
- `game_daily_snapshots`、`library_daily_snapshots` **不清理**：它们是月报唯一的历史依据，按日期主键做范围查询即可

`sync_runs(started_at DESC)` 有独立索引（migration 0003）：`/v1/library`、`/v1/sync/status` 和启动同步的冷却检查都要按它取最新一条，没有索引会随行数退化成全表扫描，并消耗 D1 的每日行读取配额。

增量估算：清理后 `sync_runs` 稳定在 30 天左右（约 4,300 行），长期数据只有每日采样（约 488 行/天、27 MB/年），距免费版 5 GB 上限很远。

新增环境需要一个迁移：

```powershell
cd worker/steam-library
npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc
```

## API

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/v1/library` | 公开读取最近一个完整游戏库版本 |
| GET | `/v1/monthly?month=YYYY-MM` | 该月的采样聚合（覆盖区间、时长、Top 游戏、成就、活跃天数）；省略 `month` 取当前月 |
| GET | `/v1/diagnose` | **仅开发环境**（`ENVIRONMENT=development`）可用，生产环境返回 404；用于探测价格与成就接口 |
| GET | `/v1/cover/:appid` | 通过同域 Worker 读取并缓存 Steam 游戏头图 |
| GET | `/v1/sync/status` | 查看最近同步状态 |
| GET | `/v1/sync/:id` | 查看同步任务进度 |
| POST | `/v1/auth/login` | 验证管理员密码并签发短期会话 |
| POST | `/v1/auth/logout` | 注销管理会话 |
| POST | `/v1/sync` | 使用会话与 CSRF Token 创建同步任务 |

写接口要求 `Origin: https://bakaaward.com`、HttpOnly/Secure/SameSite=Lax 会话 Cookie 与 CSRF Token。开发环境仅允许显式设置的 `DEV_ORIGIN`。响应和错误日志不包含 Steam Key、SteamID64、密码、会话 Token 或未经清理的外部响应。

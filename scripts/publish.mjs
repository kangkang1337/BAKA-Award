#!/usr/bin/env node
/**
 * 站点发布流程。把「构建 + 发布 Pages」这条日常路径收成一条命令，
 * 需要时再按开关把上游步骤带上。
 *
 *   node scripts/publish.mjs                 构建并发布前端
 *   node scripts/publish.mjs --sync          先跑本地 Steam 同步导出，再发布
 *   node scripts/publish.mjs --worker        先部署 Worker（改了 worker 代码时）
 *   node scripts/publish.mjs --sync --worker 全都要
 *   node scripts/publish.mjs --dry           只打印将要执行的命令
 *
 * 明确不在脚本里做的事：
 * - `d1 migrations apply`：表结构变更是一次性动作，混进日常流程容易被误跑
 * - 时间轴导入（fetcher / import / verify / timeline:manage）：只在补充历史首玩日期时手动执行
 */
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WORKER = join(ROOT, 'worker', 'steam-library')
const argv = process.argv.slice(2)
const has = (flag) => argv.includes(flag)
const dry = has('--dry')
const isWindows = process.platform === 'win32'

function run(command, args, cwd) {
  const line = `${command} ${args.join(' ')}`
  console.log(`\n\u001b[36m$ ${line}\u001b[0m`)
  if (dry) return
  const result = spawnSync(command, args, { stdio: 'inherit', cwd, shell: isWindows })
  if (result.status !== 0) {
    console.error(`\n\u001b[31m失败：${line}\u001b[0m`)
    process.exit(result.status ?? 1)
  }
}

if (has('--sync')) {
  // 本地抓 Steam 并重新导出 public/data 下的静态 JSON（时间轴用）
  run('npm', ['run', 'steam:update'], ROOT)
}

if (has('--worker')) {
  run('npx', ['wrangler', 'deploy', '--config', 'wrangler.jsonc'], WORKER)
}

run('npm', ['run', 'build', '--', '--configLoader', 'native'], ROOT)
run('npx', ['wrangler', 'pages', 'deploy', 'dist', '--project-name=baka-award', '--branch=main'], ROOT)

console.log('\n\u001b[32m完成。\u001b[0m')

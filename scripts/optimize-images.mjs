#!/usr/bin/env node
/**
 * 图片压缩（手动运行，可反复执行）：
 *
 *   node scripts/optimize-images.mjs --dry   只打印统计，不改文件
 *   node scripts/optimize-images.mjs         压缩 public/images 里的大图
 *   node scripts/optimize-images.mjs --only 2026/games
 *
 * 大原则：绝大多数文件保持路径/文件名不变，只把内容重新编码：
 * - 2026/games、2026/guest：统一输出真正的 WebP（原来不少是改了 .webp 后缀的 JPG/PNG），
 *   截图限最长边 2560、立绘限 1000。
 * - 2026/ex-mobile、likes：按原格式压缩（JPG 用 mozjpeg，PNG 用调色板），限最长边 1600。
 * - 少数改名转换：2027 嘉宾主立绘、手机里的小日子里的超大 PNG、首页角色图 -> .webp，
 *   这些需要同步改代码里的引用（脚本结束时会列出）。
 * - 2025/games 本来已是压缩过的 WebP，不动。
 *
 * 被替换/删除的原文件备份到 var/images-originals/（被 .gitignore 排除）。
 * 依赖 sharp（目前随 wrangler -> miniflare 的 dev 依赖装好）。
 */
import sharp from 'sharp'
import { chmod, copyFile, mkdir, open, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const IMAGES = join(ROOT, 'public', 'images')
const BACKUP = join(ROOT, 'var', 'images-originals')
const dry = process.argv.includes('--dry')
const onlyArg = process.argv.indexOf('--only')
const onlyValue = onlyArg >= 0 ? process.argv[onlyArg + 1] : null
if (onlyArg >= 0 && (!onlyValue || onlyValue.startsWith('--'))) {
  console.error('--only 需要一个目录前缀，例如：--only 2026/games')
  process.exit(1)
}
const only = onlyValue

const RENAME_NOTES = [
  '2027/guest/00.png -> .webp（引用：src/data/2027.ts、src/data/2026.ts）',
  'branding/home-character.png -> .webp（引用：src/pages/Home.tsx）',
]

const MIN_BYTES = 40 * 1024

/** 返回处理规则；null 表示不动这个文件。 */
function ruleFor(rel) {
  if (rel.startsWith('2026/games/')) return { out: 'webp', max: 2560, quality: 82 }
  if (rel.startsWith('2026/guest/')) return { out: 'webp', max: 1000, quality: 85 }
  if (rel.startsWith('2026/ex-mobile/')) return { out: 'auto', max: 1600, quality: 80 }
  if (rel.startsWith('likes/')) return { out: 'auto', max: 1600, quality: 80 }
  if (rel === 'branding/favicon-plush.png' || rel === 'branding/calendar-rest.png') return { out: 'auto', quality: 80 }
  if (rel === 'branding/home-character.png') return { out: 'webp', rename: true, max: 1400, quality: 85 }
  if (rel === '2027/guest/00.png') return { out: 'webp', rename: true, max: 1200, quality: 85 }
  return null
}

async function walk(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(full)))
    else out.push(full)
  }
  return out
}

async function magic(file) {
  const handle = await open(file, 'r')
  try {
    const buf = Buffer.alloc(12)
    await handle.read(buf, 0, 12, 0)
    const hex = buf.toString('hex')
    if (hex.startsWith('89504e47')) return 'png'
    if (hex.startsWith('ffd8')) return 'jpeg'
    if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp'
    if (buf.toString('latin1', 0, 4) === 'GIF8') return 'gif'
    return 'other'
  } finally {
    await handle.close()
  }
}

async function backup(rel, file) {
  const target = join(BACKUP, ...rel.split('/'))
  await mkdir(dirname(target), { recursive: true })
  try {
    await stat(target)
  } catch {
    await copyFile(file, target)
  }
}

async function hasBackup(rel) {
  try {
    await stat(join(BACKUP, ...rel.split('/')))
    return true
  } catch {
    return false
  }
}

function kb(bytes) {
  return `${Math.round(bytes / 1024)} KB`
}

const stats = { files: 0, before: 0, after: 0, skipped: 0, errors: 0 }
const renamed = []

/** Windows 上带只读属性的文件不能覆盖/删除，先去掉只读位。 */
async function makeWritable(file) {
  try {
    await chmod(file, 0o666)
  } catch {
    // 路径不存在等情况留给后面的读写报错
  }
}

for (const file of await walk(IMAGES)) {
  if (!/\.(webp|png|jpg|jpeg|gif|avif)$/i.test(file)) continue
  const rel = relative(IMAGES, file).split(sep).join('/')
  if (only && !rel.startsWith(only)) continue
  const rule = ruleFor(rel)
  if (!rule) continue
  try {
    // 幂等：备份过就说明处理过了，不再重复压缩（避免二次有损编码）
    if (await hasBackup(rel)) continue
    const before = (await stat(file)).size
    if (before < MIN_BYTES) continue

    const real = await magic(file)
    if (real === 'gif' || real === 'other') continue

    const format = rule.out === 'webp' ? 'webp' : real === 'jpeg' ? 'jpeg' : real === 'webp' ? 'webp' : real === 'png' ? 'png' : null
    if (!format) continue

    const newRel = rule.rename ? rel.replace(/\.(png|jpg|jpeg|webp)$/i, '.webp') : rel
    const renamedToWebp = newRel !== rel

    // 先把源文件读进内存：Windows 下 sharp 持有文件句柄时覆盖同名文件会报 UNKNOWN
    const input = await readFile(file)
    let pipeline = sharp(input).rotate()
    if (rule.max) pipeline = pipeline.resize({ width: rule.max, height: rule.max, fit: 'inside', withoutEnlargement: true })
    if (format === 'webp') pipeline = pipeline.webp({ quality: rule.quality, effort: 5 })
    else if (format === 'jpeg') pipeline = pipeline.jpeg({ quality: rule.quality, mozjpeg: true })
    else if (format === 'png') pipeline = pipeline.png({ palette: true, quality: rule.quality, compressionLevel: 9 })

    const out = await pipeline.toBuffer()
    if (!renamedToWebp && out.length >= before) {
      stats.skipped += 1
      continue
    }

    stats.files += 1
    stats.before += before
    stats.after += out.length
    console.log(`${String(kb(before)).padStart(9)} -> ${String(kb(out.length)).padStart(8)}  ${newRel}`)

    if (dry) continue
    await backup(rel, file)
    const target = join(IMAGES, ...newRel.split('/'))
    await makeWritable(target)
    // 先写临时文件再改名，避免中途失败留下写了一半的图片
    const temp = `${target}.opt-${process.pid}.tmp`
    await writeFile(temp, out)
    await rename(temp, target)
    if (renamedToWebp) {
      await makeWritable(file)
      await unlink(file)
      renamed.push(`${rel} -> ${newRel}`)
    }
  } catch (error) {
    stats.errors += 1
    console.error(`跳过（出错）：${rel} — ${error.code ?? ''} ${error.message}`)
  }
}

console.log(
  `\n处理 ${stats.files} 个文件：${kb(stats.before)} -> ${kb(stats.after)}` +
  `（跳过 ${stats.skipped} 个，压不小的不动；出错 ${stats.errors} 个）${dry ? '（--dry，没有写文件）' : ''}`,
)
if (renamed.length > 0) {
  console.log('改名的文件（请确认代码里的引用已更新）：')
  for (const note of RENAME_NOTES) console.log(`  - ${note}`)
}

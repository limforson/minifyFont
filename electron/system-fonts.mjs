import { randomUUID } from 'node:crypto'
import { open, readdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { MAX_FONT_BYTES } from './font-engine.mjs'

/** 调用 fontDirectories() 获取本机标准字体目录；测试时可传入平台、主目录与环境变量。 */
export function fontDirectories(platform = process.platform, home = os.homedir(), env = process.env) {
  if (platform === 'darwin') return [
    path.posix.join(home, 'Library/Fonts'),
    '/Library/Fonts', '/System/Library/Fonts', '/System/Library/Fonts/Supplemental',
  ]
  if (platform === 'win32') return [
    path.win32.join(env.LOCALAPPDATA || path.win32.join(home, 'AppData/Local'), 'Microsoft/Windows/Fonts'),
    path.win32.join(env.SystemRoot || env.WINDIR || 'C:\\Windows', 'Fonts'),
  ]
  return []
}

/** 调用 readBlock(file, offset, length) 仅读取指定的字体元数据，截断文件直接跳过。 */
async function readBlock(file, offset, length) {
  const buffer = Buffer.alloc(length)
  const { bytesRead } = await file.read(buffer, 0, length, offset)
  if (bytesRead !== length) throw new Error('字体数据不完整。')
  return buffer
}

/** 调用 inspectFile(filename) 检查独立字体的格式及轮廓表，读取字款全名供搜索，实际导入时再解析字形。 */
async function inspectFile(filename) {
  const file = await open(filename, 'r')
  try {
    const info = await file.stat()
    if (!info.isFile() || info.size > MAX_FONT_BYTES) return
    const header = await readBlock(file, 0, 12)
    const otf = filename.toLowerCase().endsWith('.otf')
    if (header.readUInt32BE() !== (otf ? 0x4f54544f : 0x00010000)) return
    const count = header.readUInt16BE(4)
    if (!count || count > 256) return
    const directory = await readBlock(file, 12, count * 16)
    const tables = new Map()
    for (let i = 0; i < directory.length; i += 16) {
      const offset = directory.readUInt32BE(i + 8)
      const length = directory.readUInt32BE(i + 12)
      if (offset + length > info.size) return
      if (length) tables.set(directory.toString('ascii', i, i + 4), { offset, length })
    }
    if (!['head', 'maxp', 'cmap', 'hmtx', ...(otf ? ['CFF '] : ['glyf', 'loca'])].every(tag => tables.has(tag))) return
    const name = tables.get('name')
    if (!name || name.length > 1024 * 1024) return
    const data = await readBlock(file, name.offset, name.length)
    const strings = data.readUInt16BE(4)
    const names = new Set()
    // 只取名称表中的 Unicode 全名，兼顾中文、英文和 Windows 短文件名搜索。
    for (let i = 6; i < 6 + data.readUInt16BE(2) * 12; i += 12) {
      if (![0, 3].includes(data.readUInt16BE(i)) || data.readUInt16BE(i + 6) !== 4) continue
      const start = strings + data.readUInt16BE(i + 10)
      const end = start + data.readUInt16BE(i + 8)
      if (end > data.length || end - start > 512) continue
      const label = new TextDecoder('utf-16be').decode(data.subarray(start, end)).trim()
      if (label && names.size < 8) names.add(label)
    }
    return { names: [...names], filename: path.basename(filename) }
  } finally {
    await file.close()
  }
}

/** 调用 scanSystemFonts() 建立仅主进程持有的路径表；目录缺失、文件损坏或无权读取均不影响其他字体。 */
export async function scanSystemFonts(directories = fontDirectories()) {
  const fonts = new Map()
  for (const dir of directories) {
    const files = await readdir(dir, { withFileTypes: true }).catch(() => [])
    const candidates = files.filter(entry => entry.isFile() && !entry.name.startsWith('.') && /\.(ttf|otf)$/i.test(entry.name))
    // 分批打开文件，避免字体较多时耗尽文件描述符。
    for (let i = 0; i < candidates.length; i += 8) {
      await Promise.all(candidates.slice(i, i + 8).map(async entry => {
        const filename = path.join(dir, entry.name)
        const meta = await inspectFile(filename).catch(() => null)
        if (meta) fonts.set(randomUUID(), { ...meta, path: filename })
      }))
    }
  }
  return fonts
}

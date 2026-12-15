import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import path from 'node:path'

/** 首次启动使用系统外观与中文，不依赖字体任务状态。 */
export const DEFAULT_PREFERENCES = Object.freeze({ theme: 'system', language: 'zh-CN' })

/** 调用 validatePreferences(patch) 校验可写设置，禁止写入任意键或派生 dark 值。 */
export function validatePreferences(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('设置参数无效。')
  if (Object.keys(patch).some(key => !['theme', 'language'].includes(key))) throw new Error('不支持的设置项。')
  if (patch.theme !== undefined && !['light', 'dark', 'system'].includes(patch.theme)) throw new Error('主题设置无效。')
  if (patch.language !== undefined && !['zh-CN', 'en'].includes(patch.language)) throw new Error('语言设置无效。')
  return {
    ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
    ...(patch.language !== undefined ? { language: patch.language } : {}),
  }
}

/** 调用 readPreferences(file) 恢复设置；文件不存在或损坏时安全回到默认值。 */
export async function readPreferences(file) {
  try { return { ...DEFAULT_PREFERENCES, ...validatePreferences(JSON.parse(await readFile(file, 'utf8'))) } }
  catch { return { ...DEFAULT_PREFERENCES } }
}

/** 调用 writePreferences(file, preferences) 原子替换设置文件，调用方负责串行化并发更新。 */
export async function writePreferences(file, preferences) {
  const validated = validatePreferences(preferences)
  await mkdir(path.dirname(file), { recursive: true })
  const temporary = `${file}.tmp`
  await writeFile(temporary, JSON.stringify(validated, null, 2), { mode: 0o600 })
  await rename(temporary, file)
}

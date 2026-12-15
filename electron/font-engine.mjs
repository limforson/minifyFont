import { readFile, writeFile, stat, rm, mkdtemp } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { inflateSync, deflateSync } from 'node:zlib'
import { Font, woff2 } from 'fonteditor-core'
import { minifyFont } from 'minify-font'
import { TOP_USED_500_CHARS, TOP_USED_2500_CHARS, COMMONLY_USED_CHARS } from 'top-used-chars'

/** 底层库能读取的格式，与能写出的格式分别声明，避免误承诺 OTF 导出。 */
export const INPUT_FORMATS = ['ttf', 'otf', 'woff', 'woff2', 'eot', 'svg']
/** fonteditor-core 2.6.3 没有 OTF 写入器。 */
export const OUTPUT_FORMATS = ['ttf', 'woff', 'woff2', 'eot', 'svg']
/** 最大字体大小为 100 MiB，防止意外导入超大文件。 */
export const MAX_FONT_BYTES = 100 * 1024 * 1024
/** 文本内容上限为 5 MiB，与界面导入限制一致。 */
export const MAX_TEXT_BYTES = 5 * 1024 * 1024
/** 内置字符集沿用 minify-font 的依赖，包含对应汉字及英文、数字、标点。 */
const COLLECTIONS = { top500: TOP_USED_500_CHARS, top2500: TOP_USED_2500_CHARS, commonlyUsed: COMMONLY_USED_CHARS }

/** 调用 getCollection('top2500') 取得完整字符集；不接受任意对象属性。 */
export function getCollection(name) {
  if (!Object.hasOwn(COLLECTIONS, name)) throw new Error('未知的字符集。')
  return COLLECTIONS[name]
}

/** 调用 normalizeRequest(IPC参数) 校验并生成独立快照，不信任渲染进程输入。 */
export function normalizeRequest(value) {
  if (!value || typeof value !== 'object') throw new Error('任务参数无效。')
  const { sourceId, mode, collection, text, basename, formats } = value
  if (typeof sourceId !== 'string' || !sourceId) throw new Error('请先导入字体。')
  if (!['custom', 'preset', 'all'].includes(mode)) throw new Error('字符模式无效。')
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_TEXT_BYTES) throw new Error('文本过大，请限制在 5 MB 以内。')
  if (mode === 'preset') getCollection(collection)
  if (typeof basename !== 'string' || !basename.trim() || basename.length > 120 || /[\\/:*?"<>|\x00-\x1f]/.test(basename) || /[. ]$/.test(basename) || /^\.+$/.test(basename) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(basename)) {
    throw new Error('文件名称无效：请避开路径符号、末尾空格和系统保留名称。')
  }
  if (!Array.isArray(formats) || !formats.length || formats.some(format => !OUTPUT_FORMATS.includes(format))) throw new Error('请选择支持的导出格式。')
  const options = value.options ?? {}
  /** 允许的选项按白名单逐个读取，函数和任意对象不会穿过 IPC。 */
  const normalizedOptions = {}
  for (const [key, fallback] of Object.entries({ hinting: false, kerning: false, compound2simple: true, combinePath: true, writeZeroContoursGlyfData: false })) {
    if (options[key] !== undefined && typeof options[key] !== 'boolean') throw new Error('高级设置的开关值无效。')
    normalizedOptions[key] = options[key] ?? fallback
  }
  if (options.metadata !== undefined && (typeof options.metadata !== 'string' || options.metadata.length > 10000)) throw new Error('SVG 元数据不能超过 10000 字符。')
  normalizedOptions.metadata = options.metadata ?? ''
  const characters = mode === 'all' ? null : [...new Set((mode === 'preset' ? getCollection(collection) : '') + text)]
  if (characters && !characters.length) throw new Error('请填写需要保留的字符，或选择“仅转换格式”。')
  if (characters?.some(char => { const point = char.codePointAt(0); return point >= 0xd800 && point <= 0xdfff })) throw new Error('文字包含无效的 Unicode 字符，请重新粘贴。')
  return { sourceId, mode, collection, text, basename: basename.trim(), formats: [...new Set(formats)], options: normalizedOptions, characters }
}

/** 调用 inputOptions(options) 构建引擎读取参数，并提供 WOFF 解压函数。 */
function inputOptions(options = {}) {
  return {
    hinting: options.hinting ?? false,
    kerning: options.kerning ?? false,
    compound2simple: options.compound2simple ?? true,
    combinePath: options.combinePath ?? true,
    inflate: data => inflateSync(Buffer.from(data)),
  }
}

/** 调用 outputOptions(options) 构建输出参数，并使用真正的 WOFF 压缩。 */
function outputOptions(options = {}) {
  return {
    hinting: options.hinting ?? false,
    kerning: options.kerning ?? false,
    writeZeroContoursGlyfData: options.writeZeroContoursGlyfData ?? false,
    metadata: options.metadata || undefined,
    deflate: data => deflateSync(Buffer.from(data)),
  }
}

/** 调用 readFont(path, options) 读取真实字体，必要时初始化本地 WOFF2 WASM。 */
async function readFont(input, options) {
  const type = path.extname(input).slice(1).toLowerCase()
  if (!INPUT_FORMATS.includes(type)) throw new Error('不支持此字体格式；TTC 字体集合需要先拆分。')
  const info = await stat(input)
  if (!info.isFile() || info.size === 0 || info.size > MAX_FONT_BYTES) throw new Error('请选择有效且不超过 100 MB 的字体文件。')
  if (type === 'woff2') await woff2.init()
  const buffer = await readFile(input)
  // SVG 读取器要求 XML 字符串，二进制格式才传入 Buffer。
  return { font: Font.create(type === 'svg' ? buffer.toString('utf8') : buffer, { ...inputOptions(options), type }), size: info.size }
}

/** 后台调用 inspectFont(path) 验证字体，并转换出可安全加载的本地 TTF 预览。 */
export async function inspectFont(input) {
  const { font } = await readFont(input, { hinting: true, kerning: true })
  // 仅返回实际有字形映射的可见字符；跳过 .notdef、控制符、代理项与空白。
  // 按码点而非 UTF-16 单元处理，避免把扩展汉字和 emoji 拆为代理项。
  const characters = [...new Set(font.get().glyf.flatMap(glyph => glyph.name === '.notdef' ? [] : glyph.unicode ?? []))]
    .filter(point => Number.isInteger(point) && point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff))
    .sort((left, right) => left - right)
    .map(point => String.fromCodePoint(point))
    .filter(character => !/[\p{Cc}\p{Cf}\p{Cs}\p{Z}\s]/u.test(character))
    .join('')
  try {
    return { characters, preview: new Uint8Array(font.write({ type: 'ttf', hinting: true, kerning: true })) }
  } catch (error) {
    return { characters, preview: null, previewError: `此字体暂时无法预览：${error.message}` }
  }
}

/**
 * 调用 executeJob({ input, outputDir, request }, onProgress) 生成一次任务的文件。
 * 流程：校验参数 → 读取与缺字检查 → 转为 TTF 中间文件 → 按 Unicode 码点裁剪
 * → minify-font 逐格式写出 → 回读验证字符覆盖 → 返回体积及每个格式的结果。
 * 预裁剪修复上游 split('') 丢失补充平面字符及 SVG 输入忽略 subset 的问题；
 * 核心导出始终通过 minify-font，且失败格式不影响其他格式。中间文件不会留在导出目录。
 */
export async function executeJob({ input, outputDir, request, scratchDir }, onProgress = () => {}) {
  const job = normalizeRequest(request)
  const workDir = scratchDir ?? await mkdtemp(path.join(os.tmpdir(), 'minify-font-job-'))
  try {
    onProgress({ completed: 0, total: job.formats.length, message: '正在检查字体与保留字符…' })
    const { font, size } = await readFont(input, job.options)
    const coverage = new Set(font.get().glyf.flatMap(glyph => glyph.unicode ?? []))
    const missingCharacters = job.characters?.filter(char => !coverage.has(char.codePointAt(0))) ?? []
    const availableCharacters = job.characters?.filter(char => coverage.has(char.codePointAt(0)))
    if (availableCharacters && availableCharacters.length === 0) throw new Error('字体中不包含任何所选字符，请更换字体或保留文字。')
    const normalized = font.write({ ...outputOptions(job.options), type: 'ttf' })
    const prepared = availableCharacters ? Font.create(normalized, {
      ...inputOptions(job.options), type: 'ttf', subset: availableCharacters.map(char => char.codePointAt(0)),
    }).write({ ...outputOptions(job.options), type: 'ttf' }) : normalized
    const intermediate = path.join(workDir, 'prepared.ttf')
    await writeFile(intermediate, prepared, { flag: 'wx' })
    const files = []
    for (const [index, format] of job.formats.entries()) {
      onProgress({ completed: index, total: job.formats.length, message: `正在生成 ${format.toUpperCase()}…` })
      const output = path.join(outputDir, `${job.basename}.${format}`)
      try {
        // outputDir 必须由调用者以 mkdtemp 创建，保证不会覆盖任何已有文件。
        await minifyFont({ input: intermediate, output, inputOptions: inputOptions(job.options), outputOptions: outputOptions(job.options) })
        if ((await stat(output)).size === 0) throw new Error(`字体引擎无法编码此字体为 ${format.toUpperCase()}。请尝试关闭“保留字体微调”和“保留字距调整”后重试。`)
        const generated = await readFont(output, job.options)
        const actual = new Set(generated.font.get().glyf.flatMap(glyph => glyph.unicode ?? []))
        const required = availableCharacters?.map(char => char.codePointAt(0)) ?? [...coverage]
        if (required.some(point => !actual.has(point))) throw new Error('生成后的字体缺少原本存在的字符，该格式未通过校验。')
        files.push({ format, success: true, path: output, size: generated.size })
      } catch (error) {
        await rm(output, { force: true })
        files.push({ format, success: false, error: error.message || '字体转换失败。' })
      }
      onProgress({ completed: index + 1, total: job.formats.length, message: `${format.toUpperCase()} 处理完成` })
    }
    return { files, characterCount: job.characters?.length ?? null, missingCharacters, originalSize: size, outputDir }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

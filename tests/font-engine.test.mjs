import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, readFile, mkdir, rm, readdir } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { inflateSync } from 'node:zlib'
import { Font, woff2 } from 'fonteditor-core'
import { executeJob, inspectFont, normalizeRequest, getCollection } from '../electron/font-engine.mjs'

/** 构建包含 BMP 与补充平面汉字的最小真实字体，不依赖用户字体或系统安装。 */
function fixture() {
  const font = Font.create()
  const data = font.get()
  for (const [index, character] of [...'AB字𠮷'].entries()) {
    const glyph = structuredClone(data.glyf[0])
    glyph.name = `test${index}`
    glyph.unicode = [character.codePointAt(0)]
    data.glyf.push(glyph)
  }
  return font.write({ type: 'ttf' })
}

/** 调用 request(overrides) 为集成测试构建与界面一致的任务参数。 */
function request(overrides = {}) {
  return { sourceId: 'fixture', mode: 'custom', text: 'A字', collection: 'top2500', formats: ['ttf'], basename: 'subset', options: {}, ...overrides }
}

/** 调用 withFiles(callback) 创建隔离字体和导出目录，结束后清理所有测试文件。 */
async function withFiles(callback) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'font-engine-test-'))
  const input = path.join(directory, 'source.ttf')
  const outputDir = path.join(directory, 'export')
  await mkdir(outputDir)
  await writeFile(input, fixture())
  try { return await callback({ directory, input, outputDir }) } finally { await rm(directory, { recursive: true, force: true }) }
}

/** 读取输出字体的 Unicode 映射，验证真实文件内容而非只验证成功状态。 */
async function coverage(file, format) {
  if (format === 'woff2') await woff2.init()
  const bytes = await readFile(file)
  const font = Font.create(format === 'svg' ? bytes.toString('utf8') : bytes, { type: format, inflate: data => inflateSync(Buffer.from(data)) })
  return new Set(font.get().glyf.flatMap(glyph => glyph.unicode ?? []))
}

test('五种输出格式都可回读，保留选择字符并删除其余字符', () => withFiles(async ({ input, outputDir }) => {
  const before = await readFile(input)
  const progress = []
  const result = await executeJob({ input, outputDir, request: request({ formats: ['ttf', 'woff', 'woff2', 'eot', 'svg'] }) }, value => progress.push(value))
  assert.equal(result.files.length, 5)
  for (const file of result.files) {
    assert.equal(file.success, true, `${file.format}: ${file.error}`)
    const points = await coverage(file.path, file.format)
    assert.equal(points.has(65), true)
    assert.equal(points.has('字'.codePointAt(0)), true)
    assert.equal(points.has(66), false)
    assert.ok(file.size > 0)
  }
  assert.equal(progress.at(-1).completed, 5)
  assert.deepEqual(await readFile(input), before)
}))

test('生僻字按完整 Unicode 码点裁剪，不会拆成代理项', () => withFiles(async ({ input, outputDir }) => {
  const result = await executeJob({ input, outputDir, request: request({ text: '𠮷𠮷A', formats: ['ttf', 'woff2'] }) })
  assert.equal(result.characterCount, 2)
  assert.deepEqual(result.missingCharacters, [])
  for (const file of result.files) {
    assert.equal(file.success, true, file.error)
    assert.equal((await coverage(file.path, file.format)).has(0x20bb7), true)
  }
}))

test('仅转换格式保留全部字符', () => withFiles(async ({ input, outputDir }) => {
  const result = await executeJob({ input, outputDir, request: request({ mode: 'all', text: '', formats: ['ttf', 'woff2'] }) })
  assert.equal(result.characterCount, null)
  for (const file of result.files) assert.deepEqual(await coverage(file.path, file.format), await coverage(input, 'ttf'))
}))

test('报告缺字；没有任何匹配字符时禁止空文件导出', () => withFiles(async ({ input, outputDir }) => {
  const result = await executeJob({ input, outputDir, request: request({ text: 'A缺' }) })
  assert.deepEqual(result.missingCharacters, ['缺'])
  assert.equal(result.files[0].success, true)
  await assert.rejects(executeJob({ input, outputDir, request: request({ text: '缺', basename: 'empty' }) }), /不包含任何/)
  assert.deepEqual(await readdir(outputDir), ['subset.ttf'])
}))

test('SVG 输入也真正裁剪字符，不沿用上游忽略 subset 的行为', () => withFiles(async ({ directory, input, outputDir }) => {
  const svg = path.join(directory, 'source.svg')
  await writeFile(svg, Font.create(await readFile(input), { type: 'ttf' }).write({ type: 'svg' }))
  const result = await executeJob({ input: svg, outputDir, request: request({ text: 'A' }) })
  assert.equal(result.files[0].success, true)
  assert.deepEqual(await coverage(result.files[0].path, 'ttf'), new Set([65]))
}))

test('压缩后的 WOFF 可以再次导入与裁剪', () => withFiles(async ({ input, outputDir }) => {
  const result = await executeJob({ input, outputDir, request: request({ formats: ['woff'] }) })
  const inspected = await inspectFont(result.files[0].path)
  assert.ok(inspected.preview.byteLength > 0)
  const second = await executeJob({ input: result.files[0].path, outputDir, request: request({ text: '字', basename: 'second' }) })
  assert.deepEqual(await coverage(second.files[0].path, 'ttf'), new Set(['字'.codePointAt(0)]))
}))

test('预设字符集组合去重并附带额外字符', () => {
  const normalized = normalizeRequest(request({ mode: 'preset', collection: 'top500', text: '𠮷AA' }))
  assert.ok(normalized.characters.includes('𠮷'))
  assert.equal(normalized.characters.filter(char => char === 'A').length, 1)
  assert.ok(getCollection('top2500').includes('中'))
  assert.throws(() => getCollection('__proto__'))
})

test('拒绝路径穿越、空子集、保留文件名、伪造格式和无效选项', () => {
  for (const basename of ['../source', 'a/b', 'a\\b', 'CON', 'nul.txt', '..', 'bad.']) assert.throws(() => normalizeRequest(request({ basename })))
  assert.throws(() => normalizeRequest(request({ text: '' })), /填写/)
  assert.throws(() => normalizeRequest(request({ formats: ['otf'] })), /格式/)
  assert.throws(() => normalizeRequest(request({ options: { hinting: 'yes' } })), /开关/)
  assert.throws(() => normalizeRequest(request({ text: '\ud800' })), /Unicode/)
})

test('损坏字体会拒绝导入且不伪造预览', () => withFiles(async ({ input }) => {
  await writeFile(input, 'not a font')
  await assert.rejects(inspectFont(input))
}))

test('预览字库来自实际映射，保留补充平面及私用区字符并过滤不可见符号', () => withFiles(async ({ input }) => {
  const font = Font.create(await readFile(input), { type: 'ttf' })
  const data = font.get()
  for (const point of [0x20, 0xa, 0xe001, 0x200b]) {
    const glyph = structuredClone(data.glyf[1])
    glyph.name = `coverage${point}`
    glyph.unicode = [point]
    data.glyf.push(glyph)
  }
  await writeFile(input, font.write({ type: 'ttf' }))
  const inspected = await inspectFont(input)
  assert.equal(inspected.characters, 'AB字\ue001𠮷')
  assert.equal([...inspected.characters].length, 5)
  assert.ok(inspected.preview.byteLength > 0)
}))

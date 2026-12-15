import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fontDirectories, scanSystemFonts } from '../electron/system-fonts.mjs'

/** 在任意宿主机验证 Windows 盘符和用户目录不会被拼成 macOS 路径。 */
test('系统与个人字体目录按平台隔离', () => {
  assert.deepEqual(fontDirectories('win32', 'C:/Users/test', { SystemRoot: 'D:/Windows', LOCALAPPDATA: 'E:/Local' }),
    [String.raw`E:\Local\Microsoft\Windows\Fonts`, String.raw`D:\Windows\Fonts`])
  assert.ok(fontDirectories('darwin', '/Users/test').includes('/Users/test/Library/Fonts'))
  assert.deepEqual(fontDirectories('linux'), [])
})

/** 单个损坏文件或缺失目录均不产生可选项。 */
test('跳过集合、伪造字体、损坏数据和不存在的目录', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'font-scan-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const file of ['broken.TTF', 'invalid.otf', 'collection.ttc']) {
    await writeFile(path.join(dir, file), 'ttcf0000000000000')
  }
  assert.equal((await scanSystemFonts([dir, path.join(dir, 'missing')])).size, 0)
})

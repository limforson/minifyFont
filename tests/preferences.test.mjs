import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_PREFERENCES, readPreferences, writePreferences, validatePreferences } from '../electron/preferences.mjs'

/** 调用 withPreferences(callback) 创建隔离设置文件，测试不触碰用户真实偏好。 */
async function withPreferences(callback) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'font-preferences-test-'))
  try { await callback(path.join(directory, 'preferences.json')) }
  finally { await rm(directory, { recursive: true, force: true }) }
}

test('首次启动与损坏设置安全回到跟随系统/中文', () => withPreferences(async file => {
  assert.deepEqual(await readPreferences(file), DEFAULT_PREFERENCES)
  await writeFile(file, '{invalid')
  assert.deepEqual(await readPreferences(file), DEFAULT_PREFERENCES)
  await writeFile(file, JSON.stringify({ theme: 'unsupported' }))
  assert.deepEqual(await readPreferences(file), DEFAULT_PREFERENCES)
}))

test('主题与语言可持久化恢复，不将有效dark状态写入磁盘', () => withPreferences(async file => {
  const selected = { theme: 'dark', language: 'en' }
  await writePreferences(file, selected)
  assert.deepEqual(await readPreferences(file), selected)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), selected)
  await writePreferences(file, { theme: 'system', language: 'zh-CN' })
  assert.deepEqual(await readPreferences(file), DEFAULT_PREFERENCES)
}))

test('部分设置保留默认值，非法设置键和语言被拒绝', () => withPreferences(async file => {
  await writeFile(file, JSON.stringify({ theme: 'light' }))
  assert.deepEqual(await readPreferences(file), { theme: 'light', language: 'zh-CN' })
  assert.deepEqual(validatePreferences({ language: 'en' }), { language: 'en' })
  for (const invalid of [null, [], 'dark', { dark: true }, { theme: 'auto' }, { language: 'fr' }, { output: '/tmp' }]) {
    assert.throws(() => validatePreferences(invalid))
  }
}))

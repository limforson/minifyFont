import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

/** 已构建应用与报告路径；测试只启动现有产物，不重新打包。 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const executable = path.join(root, 'release/mac-arm64/字简.app/Contents/MacOS/字简')
const reportPath = path.join(root, 'docs/packaged-smoke-results.json')
/** 调试端口仅对本机开放，结束后关闭测试创建的应用及连接。 */
const endpoint = 'http://127.0.0.1:9225'
/** 真实测试证据与错误收集，不修改产品接口、不模拟字体处理。 */
const report = {
  startedAt: new Date().toISOString(),
  executable,
  checks: [],
  runtimeErrors: [],
  browserErrors: [],
  processOutput: '',
  success: false,
}
/** 测试进程、调试连接、请求编号与响应等待表。 */
let child
let socket
let sequence = 0
const pending = new Map()

/** 调用 delay(ms) 等待短暂事件周期，单次不超过一秒。 */
function delay(milliseconds = 100) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}
/** 调用 readTargets() 查询本机测试进程公开的页面列表。 */
async function readTargets() {
  const response = await fetch(`${endpoint}/json/list`, { signal: AbortSignal.timeout(800) })
  if (!response.ok) throw new Error(`调试端口返回 ${response.status}`)
  return response.json()
}
/** 调用 record(name, evidence) 记录已通过的真实检查。 */
function record(name, evidence) {
  report.checks.push({ name, passed: true, evidence })
  console.log(`[packaged-smoke] 通过：${name}`)
}
/** 发送一条 CDP 命令并等待其响应，超时后释放请求引用。 */
function command(method, params = {}) {
  if (!socket || socket.readyState !== WebSocket.OPEN)
    return Promise.reject(new Error('调试连接尚未建立或已关闭'))
  return new Promise((resolve, reject) => {
    const id = ++sequence
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error(`CDP 请求超时：${method}`))
    }, 15000)
    pending.set(id, { resolve, reject, timer })
    socket.send(JSON.stringify({ id, method, params }))
  })
}
/** 在产品页面读取状态或触发现有 DOM 事件；不注入产品功能。 */
async function evaluate(expression) {
  const response = await command('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (response.exceptionDetails)
    throw new Error(
      response.exceptionDetails.exception?.description || response.exceptionDetails.text,
    )
  return response.result?.value
}
/** 等待真实页面状态满足条件，失败时提供状态名称。 */
async function waitFor(expression, label, timeout = 45000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (await evaluate(expression)) return
    await delay(150)
  }
  throw new Error(`等待超时：${label}`)
}
/** 关闭自己启动的进程；优先关闭窗口以触发产品会话清理。 */
async function stopOwnedProcess() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  try {
    await evaluate('window.close(); true')
  } catch {
    /* 窗口关闭会同时关闭 CDP 连接。 */
  }
  for (
    let attempt = 0;
    attempt < 30 && child.exitCode === null && child.signalCode === null;
    attempt++
  )
    await delay(100)
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
  for (
    let attempt = 0;
    attempt < 30 && child.exitCode === null && child.signalCode === null;
    attempt++
  )
    await delay(100)
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
}

try {
  await access(executable)
  /** 端口已被占用时直接停止，避免连接或终止用户已有的其他进程。 */
  let occupied = false
  try {
    await readTargets()
    occupied = true
  } catch {
    /* 无监听者时才启动本次测试进程。 */
  }
  assert.equal(occupied, false, '9225 端口已被占用，未启动测试应用')
  const desktopReport = JSON.parse(
    await readFile(path.join(root, 'docs/desktop-smoke-results.json'), 'utf8'),
  )
  assert.equal(desktopReport.success, true, '基础桌面测试尚未成功')
  const sourceFont = desktopReport.outputs[0].files.find((file) =>
    file.file.endsWith('.woff2'),
  )?.file
  assert.ok(sourceFont, '找不到此前真实导出的 WOFF2 文件')
  await access(sourceFont)
  report.sourceFont = sourceFont
  const userData = await mkdtemp(path.join(os.tmpdir(), 'minify-font-packaged-prefs-'))
  report.userData = userData
  child = spawn(
    executable,
    [
      '--remote-debugging-address=127.0.0.1',
      '--remote-debugging-port=9225',
      `--user-data-dir=${userData}`,
    ],
    {
      cwd: root,
      env: { ...process.env, VITE_DEV_SERVER_URL: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  child.stdout.on('data', (chunk) => {
    report.processOutput = (report.processOutput + chunk.toString()).slice(-12000)
  })
  child.stderr.on('data', (chunk) => {
    report.processOutput = (report.processOutput + chunk.toString()).slice(-12000)
  })
  child.on('error', (error) => {
    report.spawnError = error.message
  })
  /** 等待打包应用的真实页面调试目标出现。 */
  let target
  for (let attempt = 0; attempt < 150; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null || report.spawnError)
      throw new Error(`打包应用提前退出：${report.processOutput || report.spawnError}`)
    try {
      target = (await readTargets()).find(
        (item) => item.type === 'page' && item.webSocketDebuggerUrl,
      )
    } catch {
      /* 应用刚启动时端口尚未就绪。 */
    }
    if (target) break
    await delay(200)
  }
  assert.ok(target, '打包应用未创建可调试页面')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id) {
      const request = pending.get(message.id)
      if (!request) return
      clearTimeout(request.timer)
      pending.delete(message.id)
      if (message.error) request.reject(new Error(message.error.message))
      else request.resolve(message.result)
    } else if (message.method === 'Runtime.exceptionThrown') {
      report.runtimeErrors.push(message.params.exceptionDetails)
    } else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      report.browserErrors.push(message.params.entry)
    }
  })
  socket.addEventListener('close', () => {
    for (const request of pending.values()) {
      clearTimeout(request.timer)
      request.reject(new Error('测试页面已关闭'))
    }
    pending.clear()
  })
  await command('Runtime.enable')
  await command('Log.enable')
  await command('Page.enable')
  await waitFor(
    "!!window.fontDesktop && !!document.querySelector('.source-empty')",
    '真实打包页面初始化',
  )
  const context = await evaluate(
    '({url:location.href,platform:window.fontDesktop.platform,nodeRequire:typeof require,nodeProcess:typeof process})',
  )
  assert.ok(
    context.url.includes('/Resources/app.asar/dist/index.html'),
    `页面不是 ASAR 构建产物：${context.url}`,
  )
  assert.equal(context.nodeRequire, 'undefined')
  assert.equal(context.nodeProcess, 'undefined')
  record('打包应用真实启动与隔离桥接', context)
  const collection = await evaluate(
    "window.fontDesktop.getCollection('top500').then(text => ({length:[...new Set(text)].length,hasLatin:/[A-Z]/.test(text),hasDigits:/[0-9]/.test(text)}))",
  )
  assert.ok(collection.length >= 500)
  assert.equal(collection.hasLatin, true)
  assert.equal(collection.hasDigits, true)
  record('ASAR 内字符集读取', collection)
  /** 通过真实隐藏文件控件选入 WOFF2，触发原有 importDroppedFont 路径。 */
  const document = await command('DOM.getDocument')
  const input = await command('DOM.querySelector', {
    nodeId: document.root.nodeId,
    selector: 'input[type="file"][accept*=".woff2"]',
  })
  assert.ok(input.nodeId, '页面没有字体文件输入控件')
  await command('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [sourceFont] })
  await evaluate(
    "document.querySelector('input[type=file][accept*=\".woff2\"]').dispatchEvent(new Event('change',{bubbles:true})); true",
  )
  await waitFor(
    "!document.querySelector('.source-empty') && document.querySelector('.source-name')?.textContent.endsWith('.woff2') && !!document.querySelector('[data-testid=preview-characters]') && getComputedStyle(document.querySelector('[data-testid=preview-characters]')).fontFamily.includes('imported-')",
    '包内 WOFF2 解析、工作线程和 WASM 加载',
  )
  const loaded = await evaluate(`({
    filename:document.querySelector('.source-name').textContent,
    format:document.querySelector('.file-format').textContent,
    previewFamily:getComputedStyle(document.querySelector('.specimen-content')).fontFamily,
    note:document.querySelector('.preview-message').textContent,
    language:document.documentElement.lang,
    theme:document.documentElement.dataset.theme,
    errors:[...document.querySelectorAll('.error-alert')].map(node=>node.textContent)
  })`)
  assert.equal(loaded.filename, path.basename(sourceFont))
  assert.equal(loaded.format, 'WOFF2')
  assert.ok(loaded.previewFamily.includes('imported-'))
  assert.deepEqual(loaded.errors, [])
  record('真实 WOFF2 导入、WASM 解码与字体预览', loaded)
  await evaluate(
    "document.querySelector('[data-testid=characters-input] textarea').value = 'A 字'; document.querySelector('[data-testid=characters-input] textarea').dispatchEvent(new Event('input',{bubbles:true})); true",
  )
  await evaluate('document.fonts.ready.then(() => true)')
  await delay(300)
  const screenshot = await command('Page.captureScreenshot', { format: 'png' })
  const screenshotPath = path.join(root, 'docs/qa-packaged.png')
  await writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'))
  report.screenshot = screenshotPath
  assert.deepEqual(report.runtimeErrors, [], '打包页面存在运行时异常')
  assert.deepEqual(report.browserErrors, [], '打包页面存在浏览器错误')
  report.success = true
} catch (error) {
  report.failure = { message: error.message, stack: error.stack }
  console.error(error)
} finally {
  await stopOwnedProcess()
  socket?.close()
  if (child) {
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        await readTargets()
        await delay(100)
      } catch {
        report.debugPortClosed = true
        break
      }
    }
    report.processStopped = child.exitCode !== null || child.signalCode !== null
    if (!report.processStopped || !report.debugPortClosed) {
      report.success = false
      report.cleanupFailure = '测试进程或本机调试端口未完全关闭'
    }
  }
  report.finishedAt = new Date().toISOString()
  await writeFile(reportPath, JSON.stringify(report, null, 2))
  console.log(
    JSON.stringify({
      success: report.success,
      checks: report.checks.length,
      reportPath,
      failure: report.failure?.message,
      processStopped: report.processStopped,
      debugPortClosed: report.debugPortClosed,
    }),
  )
  process.exitCode = report.success ? 0 : 1
}

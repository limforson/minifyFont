import { app, BrowserWindow, dialog, ipcMain, shell, Menu, nativeTheme } from 'electron'
import { Worker } from 'node:worker_threads'
import { randomUUID } from 'node:crypto'
import { copyFile, mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { INPUT_FORMATS, MAX_FONT_BYTES, MAX_TEXT_BYTES, getCollection, normalizeRequest } from './font-engine.mjs'
import { scanSystemFonts } from './system-fonts.mjs'
import { DEFAULT_PREFERENCES, readPreferences, writePreferences, validatePreferences } from './preferences.mjs'

/** 应用根目录，开发与打包后均使用同一套相对资源路径。 */
const root = path.dirname(fileURLToPath(import.meta.url))
/** 当前唯一窗口。 */
let window
/** 本次会话的临时源文件快照目录。 */
let sessionDir
/** 已导入文件的元数据与可信内部路径。 */
const sources = new Map()
/** 通过原生对话框授权的输出根目录。 */
let outputRoot = null
/** 已完成导出可打开的目录/文件，避免任意路径被页面打开。 */
const revealable = new Set()
/** 当前独立线程任务，导入和导出共用互斥状态。 */
let activeTask = null
/** 文件选择和读取快照期间的互斥锁。 */
let importing = false
/** 退出清理过程只执行一次。 */
let quitting = false
/** 已保存的设置，不持久化操作系统计算出来的深色状态。 */
let preferences = { ...DEFAULT_PREFERENCES }
/** 设置文件位于 Electron 应用自己的用户目录。 */
let preferencesFile
/** 串行保存，避免快速连续切换语言与主题时旧写入覆盖新值。 */
let preferenceWrites = Promise.resolve()

/** 获取可安全传给页面的设置快照。 */
function preferencesSnapshot() {
  return { ...preferences, dark: nativeTheme.shouldUseDarkColors }
}

/** 更新原生窗口材质并通知页面；系统外观改变时也复用本方法。 */
function publishPreferences() {
  if (!window || window.isDestroyed()) return
  window.setBackgroundColor(process.platform === 'darwin' ? '#00000000' : nativeTheme.shouldUseDarkColors ? '#171e28' : '#c5d0dd')
  window.setTitle(preferences.language === 'en' ? 'Minify Font' : '字简 · Minify Font')
  window.webContents.send('preferences:changed', preferencesSnapshot())
}

/** 本地系统对话框的文案随当前语言变化。 */
function nativeText(chinese, english) { return preferences.language === 'en' ? english : chinese }

/** 构建可切换语言的应用菜单；系统标准动作使用 Electron role。 */
function updateMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ label: nativeText('字简', 'Minify Font'), submenu: [
      { role: 'about', label: nativeText('关于字简', 'About Minify Font') }, { type: 'separator' },
      { role: 'hide', label: nativeText('隐藏字简', 'Hide Minify Font') }, { role: 'quit', label: nativeText('退出字简', 'Quit Minify Font') },
    ] }] : []),
    { label: nativeText('编辑', 'Edit'), submenu: [
      { role: 'undo', label: nativeText('撤销', 'Undo') }, { role: 'redo', label: nativeText('重做', 'Redo') }, { type: 'separator' },
      { role: 'cut', label: nativeText('剪切', 'Cut') }, { role: 'copy', label: nativeText('复制', 'Copy') },
      { role: 'paste', label: nativeText('粘贴', 'Paste') }, { role: 'selectAll', label: nativeText('全选', 'Select All') },
    ] },
    { label: nativeText('窗口', 'Window'), submenu: [
      { role: 'minimize', label: nativeText('最小化', 'Minimize') }, { role: 'togglefullscreen', label: nativeText('切换全屏', 'Toggle Full Screen') },
      ...(!app.isPackaged ? [{ role: 'toggleDevTools', label: nativeText('开发者工具', 'Developer Tools') }] : []),
    ] },
  ]))
}

/** 调用 guard(event) 确认 IPC 来自主窗口顶层文档。 */
function guard(event) {
  if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) throw new Error('拒绝未授权的页面请求。')
}

/** 调用 register(channel, handler) 为每个业务方法统一添加 IPC 来源验证。 */
function register(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    guard(event)
    return handler(...args)
  })
}

/**
 * 调用 runWorker(data) 执行后台解析/导出，结果、异常与退出统一收口。
 * 取消时标记 cancelled 后终止线程；Promise 的最终状态不会伪装成成功。
 */
function runWorker(data) {
  if (activeTask) throw new Error('当前任务尚未结束。')
  const worker = new Worker(new URL('./font-worker.mjs', import.meta.url), { workerData: data, resourceLimits: { maxOldGenerationSizeMb: 1024 } })
  const task = { worker, cancelled: false, outputDir: data.outputDir }
  activeTask = task
  return new Promise((resolve, reject) => {
    /** 一次任务只允许完成一次，解除互斥锁后才允许新的任务。 */
    let settled = false
    /** 结束任务并清理事件；保留 cancelled 标志供退出处理判断。 */
    const finish = (error, result) => {
      if (settled) return
      settled = true
      if (activeTask === task) activeTask = null
      if (error) reject(error)
      else resolve(result)
    }
    worker.on('message', message => {
      if (task.cancelled) return
      if (message.type === 'progress') {
        if (window && !window.isDestroyed()) window.webContents.send('font:progress', message.progress)
      } else if (message.type === 'result') finish(null, message.result)
      else if (message.type === 'error') finish(new Error(message.message))
    })
    worker.on('error', error => finish(error))
    worker.on('exit', () => finish(new Error(task.cancelled ? '任务已取消。' : '字体处理线程意外结束，请重试或更换字体。')))
  })
}

/** 调用 importFont(path) 建立小写扩展名的隔离快照，再让工作线程验证及生成预览。 */
async function importFont(input) {
  if (typeof input !== 'string' || !input) throw new Error('请拖入本地字体文件。')
  const type = path.extname(input).slice(1).toLowerCase()
  if (!INPUT_FORMATS.includes(type)) throw new Error('支持 TTF、OTF、WOFF、WOFF2、EOT、SVG；不支持 TTC 集合。')
  const info = await stat(input)
  if (!info.isFile() || !info.size || info.size > MAX_FONT_BYTES) throw new Error('请选择不超过 100 MB 的字体文件。')
  const id = randomUUID()
  const snapshot = path.join(sessionDir, `${id}.${type}`)
  await copyFile(input, snapshot)
  try {
    const inspected = await runWorker({ operation: 'inspect', input: snapshot })
    // 只保留当前字体快照，避免反复导入时占用磁盘。
    for (const source of sources.values()) await rm(source.path, { force: true })
    sources.clear()
    sources.set(id, { path: snapshot, name: path.basename(input), size: info.size })
    return { id, name: path.basename(input), size: info.size, format: type, ...inspected }
  } catch (error) {
    await rm(snapshot, { force: true })
    throw error
  }
}

/** 调用 withImport(action) 使选择文件、建立快照及读取期间与导出互斥。 */
async function withImport(action) {
  if (activeTask || importing) throw new Error('请等待当前任务完成。')
  importing = true
  try { return await action() } finally { importing = false }
}

/** 注册字体选择、文本读取、导出和取消等必要系统操作。 */
function setupIPC() {
  register('preferences:get', () => preferencesSnapshot())
  register('preferences:set', patch => {
    const update = validatePreferences(patch)
    const operation = preferenceWrites.then(async () => {
      const next = { ...preferences, ...update }
      await writePreferences(preferencesFile, next)
      preferences = next
      nativeTheme.themeSource = preferences.theme
      updateMenu()
      publishPreferences()
      return preferencesSnapshot()
    })
    preferenceWrites = operation.catch(() => {})
    return operation
  })
  /** 每次启动只扫描一次，页面仅可用本次会话的不透明标识选择字体。 */
  let catalog
  register('font:system-list', async () => {
    catalog ??= scanSystemFonts()
    return Array.from(await catalog, ([id, { names, filename }]) => ({ id, names, filename }))
  })
  register('font:system-import', id => withImport(async () => {
    const fonts = await catalog
    const font = fonts?.get(id)
    if (!font) throw new Error('字体已失效，请重新导入。')
    try {
      return await importFont(font.path)
    } catch (error) {
      if (!activeTask?.cancelled) fonts.delete(id)
      throw error
    }
  }))
  register('font:select', () => withImport(async () => {
    const choice = await dialog.showOpenDialog(window, { title: nativeText('导入字体', 'Import font'), buttonLabel: nativeText('导入', 'Import'), properties: ['openFile'], filters: [{ name: nativeText('字体文件', 'Font files'), extensions: INPUT_FORMATS }] })
    return choice.canceled ? null : importFont(choice.filePaths[0])
  }))
  register('font:drop', input => withImport(() => importFont(input)))
  register('text:select', async () => {
    const choice = await dialog.showOpenDialog(window, { title: nativeText('导入保留文字', 'Import characters'), buttonLabel: nativeText('导入', 'Import'), properties: ['openFile'], filters: [{ name: nativeText('UTF-8 文本', 'UTF-8 text'), extensions: ['txt', 'md', 'csv', 'json', 'html', 'css'] }] })
    if (choice.canceled) return null
    const info = await stat(choice.filePaths[0])
    if (!info.isFile() || info.size > MAX_TEXT_BYTES) throw new Error('文本文件不能超过 5 MB。')
    const bytes = await readFile(choice.filePaths[0])
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { throw new Error('文本不是有效的 UTF-8 编码，请先转换编码。') }
  })
  register('output:select', async () => {
    if (activeTask) throw new Error('处理期间不能更改输出目录。')
    const choice = await dialog.showOpenDialog(window, { title: nativeText('选择输出目录', 'Choose output folder'), buttonLabel: nativeText('选择', 'Choose'), properties: ['openDirectory', 'createDirectory'] })
    if (choice.canceled) return null
    outputRoot = choice.filePaths[0]
    return outputRoot
  })
  register('font:collection', getCollection)
  register('font:run', async value => {
    if (activeTask || importing) throw new Error('请等待当前任务完成。')
    const request = normalizeRequest(value)
    const source = sources.get(request.sourceId)
    if (!source) throw new Error('字体已失效，请重新导入。')
    if (!outputRoot) throw new Error('请先选择输出目录。')
    // 每次导出创建唯一子目录，原字体与历史结果永不覆盖。
    importing = true
    let outputDir
    /** 主进程掌握中间目录，即使强制取消线程也能完整清理。 */
    let scratchDir
    try {
      outputDir = await mkdtemp(path.join(outputRoot, `${request.basename}-`))
      scratchDir = await mkdtemp(path.join(sessionDir, 'job-'))
      const result = await runWorker({ operation: 'export', input: source.path, outputDir, scratchDir, request })
      revealable.add(outputDir)
      for (const file of result.files) if (file.success) revealable.add(file.path)
      return result
    } catch (error) {
      if (outputDir) await rm(outputDir, { recursive: true, force: true })
      throw error
    } finally {
      if (scratchDir) await rm(scratchDir, { recursive: true, force: true })
      importing = false
    }
  })
  register('font:cancel', async () => {
    const task = activeTask
    if (task) {
      task.cancelled = true
      await task.worker.terminate()
      if (task.outputDir) await rm(task.outputDir, { recursive: true, force: true })
    }
  })
  register('output:reveal', async target => {
    if (!revealable.has(target)) throw new Error('只能打开本次会话已生成的文件。')
    const info = await stat(target)
    if (info.isDirectory()) {
      const message = await shell.openPath(target)
      if (message) throw new Error(message)
    } else shell.showItemInFolder(target)
  })
}

/** 创建带原生 macOS 交通灯与磨砂材质的隔离窗口；Windows 使用系统标题栏。 */
function createWindow() {
  window = new BrowserWindow({
    width: 1440, height: 1024, minWidth: 1000, minHeight: 760,
    title: nativeText('字简 · Minify Font', 'Minify Font'),
    backgroundColor: process.platform === 'darwin' ? '#00000000' : nativeTheme.shouldUseDarkColors ? '#171e28' : '#c5d0dd',
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 22, y: 20 }, vibrancy: 'under-window', visualEffectState: 'active' } : {}),
    webPreferences: { preload: path.join(root, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  const devUrl = !app.isPackaged && process.env.VITE_DEV_SERVER_URL
  if (devUrl) {
    if (new URL(devUrl).origin !== 'http://127.0.0.1:5173') throw new Error('开发服务器地址无效。')
    window.loadURL(devUrl)
  } else window.loadFile(path.join(root, '../dist/index.html'))
  window.on('closed', () => { window = null })
}

/**
 * 异步启动但不阻塞 ESM 模块求值。Electron 要在入口求值完成后才派发 ready；
 * 因此不能在模块顶层 await app.whenReady()，否则正式应用会启动死锁。
 */
async function bootstrap() {
  await app.whenReady()
  preferencesFile = path.join(app.getPath('userData'), 'preferences.json')
  preferences = await readPreferences(preferencesFile)
  nativeTheme.themeSource = preferences.theme
  nativeTheme.on('updated', publishPreferences)
  sessionDir = await mkdtemp(path.join(os.tmpdir(), 'minify-font-session-'))
  setupIPC()
  updateMenu()
  createWindow()
  app.on('activate', () => { if (!window) createWindow() })
  app.on('window-all-closed', () => app.quit())
/** 退出前先停止线程，再清理会话临时文件，保留已经完成的用户导出。 */
  app.on('before-quit', event => {
  if (quitting) return
  event.preventDefault()
  quitting = true
  const task = activeTask
  if (task) task.cancelled = true
  Promise.resolve(task?.worker.terminate()).then(async () => {
    await preferenceWrites
    if (task?.outputDir) await rm(task.outputDir, { recursive: true, force: true })
    await rm(sessionDir, { recursive: true, force: true })
  }).finally(() => app.quit())
  })
}

// 不能改成顶层 await，详见 bootstrap 的 Electron 启动顺序说明。
void bootstrap().catch(error => {
  console.error('应用启动失败：', error)
  dialog.showErrorBox('字简启动失败', error.message || String(error))
  app.exit(1)
})

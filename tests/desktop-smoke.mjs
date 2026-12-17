import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync, mkdtempSync } from 'node:fs'

/** 首次异步让出执行权前隔离用户目录，避免Chromium初始化缓存后再切换路径。 */
const userData = mkdtempSync(path.join(os.tmpdir(), 'minify-font-desktop-prefs-'))
mkdirSync(path.join(userData, 'Shared Dictionary', 'cache'), { recursive: true })
app.setPath('userData', userData)

/** 异步入口不阻塞 Electron 的模块装载完成，确保 app.ready 正常触发。 */
async function runSmoke() {
  /** 项目根目录与截图/报告目录，测试不向正式产品注入入口。 */
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const docs = path.join(root, 'docs')
  console.log('[desktop-smoke] 正在准备独立测试环境')
  /** 优先使用真实中文测试字体，不存在时回退系统 Georgia。 */
  const chineseFont = '/tmp/minify-font-qa/SourceHanSerifCN-Regular.ttf'
  const latinFont = '/System/Library/Fonts/Supplemental/Georgia.ttf'
  let fontPath = latinFont
  for (const candidate of [chineseFont, '/tmp/minify-font-qa/Songti-Regular.ttf']) {
    try {
      await access(candidate)
      fontPath = candidate
      break
    } catch {
      /* 中文资源可选，回退系统真实字体。 */
    }
  }
  /** 每次测试独立输出目录，避免覆盖人工文件和上次测试结果。 */
  const outputRoot = await mkdtemp(path.join(os.tmpdir(), 'minify-font-desktop-qa-'))
  // 偏好测试只使用隔离目录，避免改写用户正在使用的主题和语言。
  await mkdir(docs, { recursive: true })
  /** 报告记录真实交互结果、导出文件及浏览器错误。 */
  const report = {
    startedAt: new Date().toISOString(),
    fontPath,
    outputRoot,
    userData,
    findings: [],
    contrast: [],
    checks: [],
    screenshots: [],
    consoleErrors: [],
    loadErrors: [],
    outputs: [],
    success: false,
  }
  /** 字体输入与目录选择只替换对话框返回值，业务 IPC 和字体引擎全部真实运行。 */
  dialog.showOpenDialog = async (_window, options) => {
    if (['导入字体', 'Import font'].includes(options.title))
      return { canceled: false, filePaths: [fontPath] }
    if (['选择输出目录', 'Choose output folder'].includes(options.title))
      return { canceled: false, filePaths: [outputRoot] }
    throw new Error(`测试没有配置此对话框：${options.title}`)
  }

  /** 等待短暂的界面布局/事件周期，单次等待不超过一秒。 */
  function delay(milliseconds = 100) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds))
  }
  /** 主窗口创建时立即捕获控制台与加载错误，不漏掉早期错误。 */
  let win
  app.on('browser-window-created', (_event, created) => {
    if (win) return
    win = created
    console.log('[desktop-smoke] 主窗口已创建')
    created.webContents.on('console-message', (event) => {
      if (event.level === 'error' || event.level === 3)
        report.consoleErrors.push({
          message: event.message,
          sourceId: event.sourceId,
          line: event.lineNumber,
          afterCheck: report.checks.at(-1)?.name || '初始化',
        })
    })
    created.webContents.on('did-fail-load', (_event, code, description, url) =>
      report.loadErrors.push({ code, description, url }),
    )
  })
  /** 调用 evaluate(source) 在真实渲染进程执行 DOM 操作与只读检查。 */
  async function evaluate(source) {
    return win.webContents.executeJavaScript(source, true)
  }
  /** 调用 waitFor(expression, label) 等待页面真实状态，不伪造任务完成。 */
  async function waitFor(expression, label, timeout = 120000) {
    const started = Date.now()
    while (Date.now() - started < timeout) {
      if (await evaluate(expression)) return
      await delay(120)
    }
    throw new Error(`等待超时：${label}`)
  }
  /** 点击真实按钮/标签；选择器必须对应产品界面中的现有控件。 */
  async function click(selector) {
    await evaluate(
      `(() => { const element = document.querySelector(${JSON.stringify(selector)}); if (!element) throw new Error('找不到控件: ' + ${JSON.stringify(selector)}); element.click(); })()`,
    )
    await delay(80)
  }
  /** 根据可见文字点击 Naive UI 控件，保持与用户的操作路径一致。 */
  async function clickText(selector, text) {
    await evaluate(
      `(() => { const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find(node => node.textContent.replace(/\\s/g, '') === ${JSON.stringify(text.replace(/\s/g, ''))}); if (!element) throw new Error('找不到文字控件: ' + ${JSON.stringify(text)}); element.click(); })()`,
    )
    await delay(80)
  }
  /** 调用 setInput(selector, value) 触发原生输入事件，由 Vue 更新实际表单状态。 */
  async function setInput(selector, value) {
    await evaluate(
      `(() => { const wrapper = document.querySelector(${JSON.stringify(selector)}); const element = wrapper?.matches('input,textarea') ? wrapper : wrapper?.querySelector('input,textarea'); if (!element) throw new Error('找不到输入框'); const setter = Object.getOwnPropertyDescriptor(element.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set; setter.call(element, ${JSON.stringify(value)}); element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); })()`,
    )
    await delay(80)
  }
  /** 保存真实窗口截图，待布局与字体完成后捕获，不拼接或重绘截图。 */
  async function capture(name) {
    await evaluate('document.fonts.ready.then(() => true)')
    // 弹出菜单的离场动画长于240ms，等待结束后避免截图包含半透明残影。
    await delay(420)
    const image = await win.webContents.capturePage()
    const file = path.join(docs, name)
    await writeFile(file, image.toPNG())
    // 记录每次截图时的实际折射状态，区分显卡渲染与磨砂降级。
    const glass = await evaluate(`({
      ready: document.querySelector('.lg-scene')?.dataset.glassReady,
      filter: !!document.querySelector('.lg-content')?.style.filter,
      surfaces: document.querySelectorAll('.lg-surface').length,
    })`)
    assert.equal(glass.surfaces, 3)
    console.log('[glass]', name, glass)
    report.screenshots.push(file)
  }
  /** 记录一项已验证的检查及其证据。 */
  function passed(name, evidence) {
    report.checks.push({ name, passed: true, evidence })
    console.log(`[desktop-smoke] 通过：${name}`)
  }
  /** 检查当前导出根目录中的真实文件，成功文件必须非空。 */
  async function collectOutputs(stage) {
    const directories = await readdir(outputRoot)
    const outputs = []
    for (const directory of directories) {
      const full = path.join(outputRoot, directory)
      if (!(await stat(full)).isDirectory()) continue
      for (const filename of await readdir(full)) {
        const file = path.join(full, filename)
        const size = (await stat(file)).size
        assert.ok(size > 0, `导出字体为空：${file}`)
        outputs.push({ file, size })
      }
    }
    report.outputs.push({ stage, files: outputs })
    return outputs
  }
  /** 执行真实导出，并等待渲染进程展示最终结果。 */
  async function runExport(label) {
    assert.equal(
      await evaluate("document.querySelector('.run-button').disabled"),
      false,
      `${label}主按钮不可用`,
    )
    await click('.run-button')
    await waitFor(
      "!!document.querySelector('.results-panel') && !document.querySelector('.task-progress')",
      label,
    )
    const failures = await evaluate(
      "[...document.querySelectorAll('.result-failed')].map(node => node.textContent)",
    )
    assert.deepEqual(failures, [], `${label}存在失败格式`)
    passed(label, await evaluate("document.querySelector('.results-panel').innerText"))
  }

  /** 通过测试标记驱动真实设置界面，适用于两种语言。 */
  async function openSettings() {
    if (!(await evaluate("!!document.querySelector('[data-testid=settings-close]')")))
      await click('[data-testid="settings-open"]')
    await waitFor("!!document.querySelector('[data-testid=settings-close]')", '设置抽屉')
    await delay(350)
  }
  async function closeSettings() {
    await click('[data-testid="settings-close"]')
    await waitFor("!document.querySelector('[data-testid=settings-close]')", '设置抽屉关闭')
  }

  /** 采集单选按钮与文字边界，验证Naive分隔节点不会占列导致换行或重叠。 */
  async function radioLayout(group, context) {
    const evidence = await evaluate(`(() => {
      const group=document.querySelector(${JSON.stringify(group)});
      const buttons=[...group.querySelectorAll('.n-radio-button')].map(element=>{
        const rect=element.getBoundingClientRect();const label=element.querySelector('.n-radio__label')?.getBoundingClientRect();
        const offsets=[...element.querySelectorAll('.mode-label > *')].map(child=>{
          const box=child.getBoundingClientRect();return (box.top+box.bottom-rect.top-rect.bottom)/2;
        });
        return {offsets,text:element.textContent.trim(),top:rect.top,bottom:rect.bottom,left:rect.left,right:rect.right,labelLeft:label?.left,labelRight:label?.right};
      });
      const help=group.nextElementSibling?.getBoundingClientRect();
      return {buttons,helpTop:help?.top,width:innerWidth,language:document.documentElement.lang};
    })()`)
    const buttons = evidence.buttons
    const sameRow =
      buttons.length === 3 &&
      Math.max(...buttons.map((item) => item.top)) - Math.min(...buttons.map((item) => item.top)) <
        2
    const labelsFit = buttons.every(
      (item) => item.labelLeft >= item.left - 1 && item.labelRight <= item.right + 1,
    )
    const noOverlap =
      group !== '.mode-switch' ||
      (buttons.every(item => item.offsets.length === 2 && item.offsets.every(offset => Math.abs(offset) < 1)) &&
        Math.max(...buttons.map((item) => item.bottom)) <= evidence.helpTop + 1)
    if (!sameRow || !labelsFit || !noOverlap)
      report.findings.push({
        name: `单选布局异常 ${context}`,
        sameRow,
        labelsFit,
        noOverlap,
        evidence,
      })
    passed(`单选同排与文字边界 ${context}`, evidence)
  }
  async function selectTheme(theme) {
    await openSettings()
    await click(`[data-testid="theme-${theme}"]`)
    await waitFor(
      `window.fontDesktop.getPreferences().then(value => value.theme === ${JSON.stringify(theme)})`,
      '主题写入',
    )
    const expected = theme === 'system' ? nativeTheme.shouldUseDarkColors : theme === 'dark'
    await waitFor(
      `document.documentElement.dataset.theme === '${expected ? 'dark' : 'light'}'`,
      '主题界面更新',
    )
    await radioLayout('.appearance-options', `主题-${theme}`)
    assert.equal(nativeTheme.themeSource, theme)
    assert.equal(nativeTheme.shouldUseDarkColors, expected)
    const overlay = await evaluate(
      "({background:getComputedStyle(document.querySelector('.n-drawer')).backgroundColor,color:getComputedStyle(document.querySelector('.n-drawer')).color})",
    )
    passed(`主题 ${theme} 与原生/抽屉同步`, { theme, effectiveDark: expected, overlay })
  }
  async function selectLanguage(language) {
    await openSettings()
    await waitFor(
      "(() => {const element=document.querySelector('[data-testid=language-select] .n-base-selection');const rect=element.getBoundingClientRect();return rect.right<=innerWidth&&element.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));})()",
      '语言控件动画结束且命中',
      10000,
    )
    const point = await evaluate(
      "(() => {const element=document.querySelector('[data-testid=language-select] .n-base-selection');const rect=element.getBoundingClientRect();return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)};})()",
    )
    win.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point })
    win.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point })
    await waitFor(
      `!!document.querySelector('[data-testid="language-${language}"]')`,
      '语言菜单',
      10000,
    )
    await click(`[data-testid="language-${language}"]`)
    await waitFor(`document.documentElement.lang === ${JSON.stringify(language)}`, '语言切换')
  }
  /** 从真实CSS层计算对比度；原生透明背景另以黑/白桌面极值作保守检查。 */
  async function contrast(theme) {
    const values = await evaluate(`(() => {
      const parse = value => {
        if(value.startsWith('#')) { const hex=value.slice(1); return [parseInt(hex.slice(0,2),16),parseInt(hex.slice(2,4),16),parseInt(hex.slice(4,6),16),1] }
        const numbers = value.match(/[\\d.]+/g)?.map(Number) || [0,0,0,0]; return [numbers[0],numbers[1],numbers[2],numbers[3] ?? 1]
      };
      const blend=(front,back)=>[0,1,2].map(i=>front[i]*front[3]+back[i]*(1-front[3]));
      const luminance=color=>color.slice(0,3).map(value=>{const n=value/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4}).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
      const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
      const base=parse(getComputedStyle(document.documentElement).getPropertyValue('--page').trim());
      return ['.source-name','.field-help','.section-index','.character-input textarea','.status-engine'].map(selector=>{
        const element=document.querySelector(selector); const foreground=parse(getComputedStyle(element).color); const layers=[];
        for(let node=element;node;node=node.parentElement)layers.unshift(parse(getComputedStyle(node).backgroundColor));
        const background=layers.reduce((back,front)=>blend(front,back),base);
        const black=layers.reduce((back,front)=>blend(front,back),[0,0,0]);
        const white=layers.reduce((back,front)=>blend(front,back),[255,255,255]);
        return {selector,foreground,layers,background,ratio:ratio(blend(foreground,background),background),blackBackdropRatio:ratio(blend(foreground,black),black),whiteBackdropRatio:ratio(blend(foreground,white),white)}
      })
    })()`)
    report.contrast.push({
      theme,
      method: '实际CSS颜色逐层alpha合成；基底取主题--page，另测原生透明窗口下黑白桌面极值',
      values,
    })
    for (const value of values) {
      if (value.ratio < 4.5) report.findings.push({ name: `${theme}正文对比不足`, evidence: value })
      if (Math.min(value.blackBackdropRatio, value.whiteBackdropRatio) < 4.5)
        report.findings.push({ name: `${theme}透明桌面极值对比不足`, evidence: value })
    }
    passed(
      `${theme}真实CSS对比度已采集`,
      values.map((value) => ({
        selector: value.selector,
        ratio: value.ratio,
        worst: Math.min(value.blackBackdropRatio, value.whiteBackdropRatio),
      })),
    )
  }
  /** 只检查可见界面文字；字库、用户输入、文件名与明确标记的示例不属于界面译文。 */
  async function untranslatedChinese(context) {
    const leaks = await evaluate(`(() => {
      const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);const found=[];
      while(walker.nextNode()) { const node=walker.currentNode, parent=node.parentElement; if(!parent || parent.closest('.specimen-content,.example-block,.source-name,.missing-characters,script,style'))continue;
        if(!parent.getClientRects().length || getComputedStyle(parent).visibility==='hidden')continue;
        const value=node.textContent.trim(); if(/[\\u3400-\\u9fff]/.test(value)&&value!=='简体中文'&&value!=='字简')found.push(value)
      } return [...new Set(found)];
    })()`)
    if (leaks.length) report.findings.push({ name: `英文漏翻译：${context}`, evidence: leaks })
    passed(`英文可见文字检查：${context}`, leaks)
  }
  /** 检查单选状态只从实际控件读取，不依赖Vue内部实例。 */
  async function selectedMode() {
    return evaluate(
      "document.querySelector('.mode-switch .n-radio-button--checked')?.getAttribute('data-testid')",
    )
  }
  /** 调用 explain(mode, language) 分别验证鼠标悬停和输入控件聚焦，不触发切换。 */
  async function explain(mode, language, screenshot = false) {
    await evaluate('document.activeElement.blur();true')
    const before = await selectedMode()
    const selector = '[data-testid=mode-' + mode + ']'
    const visible = `!!document.querySelector('[data-testid=mode-tip-${mode}]')?.getClientRects().length`
    win.show()
    win.focus()
    win.webContents.focus()
    const point = await evaluate(`(() => {
      const el=document.querySelector('${selector}'); el.scrollIntoView({block:'nearest'});
      const box=el.getBoundingClientRect();return {x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)}
    })()`)
    win.webContents.sendInputEvent({ type:'mouseMove', ...point })
    await waitFor(visible, '悬停显示说明', 6000)
    if (screenshot) await capture('qa-mode-help-v2.png')
    if (language === 'en') await untranslatedChinese('模式说明 ' + mode)
    win.webContents.sendInputEvent({ type:'mouseMove', x:200, y:120 })
    await waitFor('!' + visible, '移出隐藏说明', 6000)
    await evaluate(`document.querySelector('${selector} input').focus();true`)
    await waitFor(visible, '聚焦显示说明', 6000)
    await evaluate('document.activeElement.blur();true')
    await waitFor('!' + visible, '失焦隐藏说明', 6000)
    assert.equal(await selectedMode(), before)
    passed(language + '悬停与聚焦提示 ' + mode, point)
  }
  /** 无论当前语言如何，按格式标识点击真实复选框。 */
  async function toggleFormat(format) {
    await evaluate(
      `(() => { const label=[...document.querySelectorAll('.format-name')].find(node=>node.textContent===${JSON.stringify(format)}); if(!label) throw new Error('找不到格式'); label.closest('.n-checkbox').click(); })()`,
    )
    await delay(80)
  }
  try {
    delete process.env.VITE_DEV_SERVER_URL
    console.log('[desktop-smoke] 正在加载实际应用主进程')
    await import('../electron/main.mjs')
    for (let attempt = 0; attempt < 150 && !win; attempt++) await delay(100)
    assert.ok(win, '应用没有创建主窗口')
    if (win.webContents.isLoading())
      await new Promise((resolve) => win.webContents.once('did-finish-load', resolve))
    await waitFor("!!document.querySelector('.source-empty') && !!window.fontDesktop", '应用初始化')
    const initialPreferences = await evaluate('window.fontDesktop.getPreferences()')
    assert.equal(initialPreferences.theme, 'system')
    assert.equal(initialPreferences.language, 'zh-CN')
    assert.equal(
      await evaluate("document.querySelector('[data-testid=characters-input] textarea').value"),
      '',
    )
    assert.equal(
      await evaluate("document.querySelectorAll('.font-glyph,.missing-glyph').length"),
      0,
    )
    assert.equal(await evaluate("document.querySelector('.run-button').disabled"), true)
    await capture('qa-empty.png')
    passed('首次启动真空态与默认设置', initialPreferences)
    assert.equal(await evaluate('typeof require'), 'undefined')
    assert.equal(await evaluate('typeof process'), 'undefined')
    passed('渲染进程Node隔离', 'require/process均不可访问')
    const { inspectFont } = await import('../electron/font-engine.mjs')
    const actual = await inspectFont(fontPath)
    const library = Array.from(actual.characters)
    await click('.import-button')
    await waitFor(
      "!!document.querySelector('[data-testid=preview-characters]') && getComputedStyle(document.querySelector('[data-testid=preview-characters]')).fontFamily.includes('imported-')",
      '字体真实预览',
    )
    const firstPage = await evaluate(
      "document.querySelector('[data-testid=preview-characters]').textContent",
    )
    assert.equal(firstPage, library.slice(0, 60).join(''))
    assert.equal(
      await evaluate("document.querySelectorAll('.font-glyph,.missing-glyph').length"),
      Math.min(60, library.length),
    )
    passed('空输入自动展示实际字库首页', { actualCharacters: library.length, firstPage })
    await click('[data-testid="preview-next"]')
    assert.equal(
      await evaluate("document.querySelector('[data-testid=preview-characters]').textContent"),
      library.slice(60, 120).join(''),
    )
    passed('实际字库每页60码点与下一页', '第二页匹配实际字体字符61—120')
    const input = 'A字𠮷\u{10FFFF}AA'
    await setInput('[data-testid="characters-input"]', input)
    const tokens = await evaluate(
      "[...document.querySelector('[data-testid=preview-characters]').children].map(node=>({text:node.textContent,missing:node.classList.contains('missing-glyph')}))",
    )
    const coverage = new Set(library)
    const expectedTokens = Array.from(input).map((char) => ({
      text: coverage.has(char)
        ? char
        : `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`,
      missing: !coverage.has(char),
    }))
    assert.deepEqual(tokens, expectedTokens)
    assert.ok(
      (
        await evaluate("document.querySelector('[data-testid=preview-pagination]').textContent")
      ).includes('1 / 1'),
    )
    assert.ok(
      (await evaluate("document.querySelector('.character-meta').textContent")).includes(
        '4 个字符',
      ),
    )
    passed('输入联动、原顺序重复字符与缺字编码', tokens)
    await setInput('[data-testid="characters-input"]', 'A'.repeat(61) + '字')
    assert.equal(
      await evaluate("document.querySelectorAll('.font-glyph,.missing-glyph').length"),
      60,
    )
    await click('[data-testid="preview-next"]')
    assert.equal(
      await evaluate("document.querySelector('[data-testid=preview-characters]').textContent"),
      // 回退到 Georgia 时，第二页的汉字应显示为缺字编码。
      expectedTokens.slice(0, 2).map(token => token.text).join(''),
    )
    await setInput('[data-testid="characters-input"]', ' \n\t ')
    assert.equal(
      await evaluate("document.querySelector('[data-testid=preview-characters]').textContent"),
      firstPage,
    )
    assert.equal(await evaluate("document.querySelectorAll('.preview-missing').length"), 0)
    await setInput('[data-testid="characters-input"]', 'A字')
    await click('[data-testid="mode-all"]')
    assert.equal(
      await evaluate("document.querySelector('[data-testid=preview-characters]').textContent"),
      firstPage,
    )
    await click('[data-testid="mode-custom"]')
    passed('长输入分页、空白与全量回字库并重置页码', '61 A + 字分页正确；空白不误报缺字')
    for (const helpMode of ['custom', 'preset', 'all']) await explain(helpMode, 'zh-CN')

    // 选择当前测试字体能展示的样文，缺字另由专门用例验证。
    const phrase = coverage.has('字') ? '字少一点，表达不减。' : 'Less type, more voice.'
    await setInput('[data-testid="characters-input"]', phrase)
    await click('[aria-label="选择输出目录"]')
    await selectTheme('light')
    await closeSettings()
    await radioLayout('.mode-switch', '1440中文')
    await capture('qa-light-v2.png')
    await capture('qa-ready.png')
    await contrast('light')
    await selectTheme('dark')
    await closeSettings()
    await capture('qa-dark-v2.png')
    await contrast('dark')
    await selectLanguage('en')
    await radioLayout('.appearance-options', '英文主题')
    await capture('qa-settings-v2.png')
    await untranslatedChinese('设置抽屉')
    await closeSettings()
    await untranslatedChinese('主工作台')
    await radioLayout('.mode-switch', '1440英文')
    await capture('qa-english-v2.png')
    for (const helpMode of ['custom', 'preset', 'all'])
      await explain(helpMode, 'en', helpMode === 'preset')
    await click('.advanced-link button')
    await waitFor("!!document.querySelector('.option-row')", '高级设置')
    assert.equal(await evaluate("document.querySelectorAll('.option-row').length"), 5)
    await untranslatedChinese('高级设置')
    await clickText('.n-drawer button', 'Done')
    await waitFor("!document.querySelector('.n-drawer-content')", '关闭高级设置')
    const originalSize = await evaluate(
      "getComputedStyle(document.querySelector('[data-testid=preview-characters]')).fontSize",
    )
    await click('[aria-label="Increase preview size"]')
    const enlarged = await evaluate(
      "getComputedStyle(document.querySelector('[data-testid=preview-characters]')).fontSize",
    )
    assert.ok(parseFloat(enlarged) > parseFloat(originalSize))
    await click('[aria-label="Decrease preview size"]')
    passed('字号真实调整', { originalSize, enlarged })

    // 设置重载读取的是独立userData，绝不改写用户的真实偏好。
    const stored = JSON.parse(await readFile(path.join(userData, 'preferences.json'), 'utf8'))
    assert.deepEqual(stored, { theme: 'dark', language: 'en' })
    const reloaded = new Promise((resolve) => win.webContents.once('did-finish-load', resolve))
    win.webContents.reload()
    await reloaded
    await waitFor(
      "document.documentElement.lang==='en' && document.documentElement.dataset.theme==='dark'",
      '偏好重新载入',
    )
    assert.ok(await evaluate("!!document.querySelector('.source-empty')"))
    assert.equal(await evaluate('document.title'), 'Minify Font')
    passed('重载后偏好持久化与字体状态清空', stored)
    await click('.import-button')
    await waitFor("!!document.querySelector('[data-testid=preview-characters]')", '重载后重新导入')
    await setInput('[data-testid="characters-input"]', phrase)
    await selectTheme('system')
    // 此处仅模拟应用内nativeTheme信号；不修改macOS主题。恢复原描述符后再次发布真实状态。
    const descriptor = Object.getOwnPropertyDescriptor(nativeTheme, 'shouldUseDarkColors')
    const realDark = nativeTheme.shouldUseDarkColors
    try {
      Object.defineProperty(nativeTheme, 'shouldUseDarkColors', {
        configurable: true,
        get: () => !realDark,
      })
      nativeTheme.emit('updated')
      await waitFor(
        `document.documentElement.dataset.theme==='${realDark ? 'light' : 'dark'}'`,
        '模拟系统主题事件',
      )
      const propagated = await evaluate('window.fontDesktop.getPreferences()')
      assert.equal(propagated.theme, 'system')
      assert.equal(propagated.dark, !realDark)
      passed('模拟nativeTheme updated事件', {
        simulation: true,
        changedOperatingSystem: false,
        initial: realDark,
        propagated,
      })
    } finally {
      if (descriptor) Object.defineProperty(nativeTheme, 'shouldUseDarkColors', descriptor)
      else delete nativeTheme.shouldUseDarkColors
      nativeTheme.emit('updated')
    }
    await waitFor(
      `document.documentElement.dataset.theme==='${realDark ? 'dark' : 'light'}'`,
      '恢复真实系统外观',
    )
    await closeSettings()
    await evaluate(
      "Promise.all([window.fontDesktop.setPreferences({theme:'light'}),window.fontDesktop.setPreferences({language:'zh-CN'})]).then(()=>true)",
    )
    const concurrent = await evaluate('window.fontDesktop.getPreferences()')
    assert.equal(concurrent.theme, 'light')
    assert.equal(concurrent.language, 'zh-CN')
    const invalidPreference = await evaluate(
      'window.fontDesktop.setPreferences({dark:true}).then(()=>({denied:false}),error=>({denied:true,message:error.message}))',
    )
    assert.equal(invalidPreference.denied, true)
    assert.ok(invalidPreference.message.includes('不支持的设置项'))
    passed('并发偏好更新不丢失与非法键拒绝', { concurrent, invalidPreference })
    await waitFor("document.documentElement.lang==='zh-CN'", '中文恢复')
    const chineseChrome = await evaluate('document.body.innerText')
    assert.ok(
      !/Font preview|Keep characters|Export formats|Output folder|Settings/.test(chineseChrome),
    )
    passed('中文界面恢复', '英文核心控件文案未遗留')
    win.setSize(1000, 760)
    await delay(250)
    const dimensions = await evaluate(
      '({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,height:innerHeight,columns:getComputedStyle(document.querySelector(".settings-panel")).gridTemplateColumns})',
    )
    assert.ok(dimensions.scrollWidth <= dimensions.width)
    assert.ok(dimensions.scrollHeight > dimensions.height)
    await radioLayout('.mode-switch', '1000中文')
    await selectLanguage('en')
    await closeSettings()
    await radioLayout('.mode-switch', '1000英文')
    await capture('qa-compact-v2.png')
    await capture('qa-compact.png')
    passed('1000×760三列与无横向页面溢出', dimensions)
    await selectLanguage('zh-CN')
    await closeSettings()
    win.setSize(1440, 1024)
    await delay(160)

    // 从真实系统目录搜索不同字款，后续裁剪和转换均使用此选择结果。
    const installed = await evaluate('window.fontDesktop.listSystemFonts()')
    if (installed.length) {
      assert.ok(installed.every(item => !('path' in item)))
      assert.equal(await evaluate("window.fontDesktop.importSystemFont('/tmp/fake.ttf').then(()=>false,()=>true)"), true)
      const candidate = installed.find(item => /^(Verdana|Arial)\.ttf$/i.test(item.filename)) ?? installed[0]
      const point = await evaluate(`(() => {
        const el=document.querySelector('.system-fonts .n-base-selection')
        const box=el.getBoundingClientRect();return {x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)}
      })()`)
      for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, button:'left',clickCount:1,...point })
      await waitFor("!!document.querySelector('.n-base-select-option')", '系统字体菜单', 6000)
      // 保持菜单展开，检查常规和紧凑窗口内的定位，以及悬停时的完整名称。
      for (const [width, height] of [[1440, 1024], [1000, 760]]) {
        win.setSize(width, height)
        await delay(420)
        const menu = await evaluate(`(() => {
          const panel = document.querySelector('.system-font-menu')
          const box = panel.getBoundingClientRect()
          const anchor = document.querySelector('.system-fonts').getBoundingClientRect()
          const labels = [...panel.querySelectorAll('.n-base-select-option__content')]
          const long = labels.find(label => label.scrollWidth > label.clientWidth)
          if (long) long.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
          return {
            width: box.width, left: box.left, right: box.right, viewport: innerWidth,
            offset: Math.abs(box.right - anchor.right),
            gap: box.top - anchor.bottom,
            titleMatches: !long || long.closest('.n-base-select-option').title === long.innerText,
            truncated: !!long
          }
        })()`)
        assert.ok(menu.width > 0 && menu.width <= 360 && menu.left >= 0 && menu.right <= menu.viewport)
        assert.ok(menu.offset <= 1 && menu.gap >= 0 && menu.gap <= 10)
        assert.ok(menu.titleMatches)
        passed(`系统字体菜单定位与长名称提示（${width}）`, menu)
      }
      win.setSize(1440, 1024)
      await delay(160)
      await setInput('.system-fonts input', candidate.filename)
      await waitFor(`document.querySelector('.n-base-select-option')?.textContent.includes(${JSON.stringify(candidate.filename)})`, '搜索系统字体', 6000)
      await click('.n-base-select-option')
      await waitFor(`document.querySelector('.source-name').textContent === ${JSON.stringify(candidate.filename)} && !!document.querySelector('[data-testid=preview-characters]')`, '系统字体预览', 6000)
      passed('系统字体搜索、导入与预览', candidate.filename)
    } else {
      assert.equal(await evaluate("document.querySelector('.system-fonts') === null"), true)
    }
    // 继续保留原有真实导出、取消、部分缺字及IPC权限边界回归。
    await click('[aria-label="选择输出目录"]')
    await setInput('[data-testid="characters-input"]', input)
    await toggleFormat('WOFF')
    await toggleFormat('TTF')
    await evaluate(
      'window.__qaProgress=[];window.__qaRemoveProgress=window.fontDesktop.onProgress(value=>window.__qaProgress.push(value));true',
    )
    await runExport('三种格式真实导出')
    const subsetOutputs = await collectOutputs('subset')
    assert.equal(subsetOutputs.length, 3)
    assert.deepEqual(subsetOutputs.map((item) => path.extname(item.file)).sort(), [
      '.ttf',
      '.woff',
      '.woff2',
    ])
    assert.ok(await evaluate("!!document.querySelector('.missing-alert')"))
    passed('结果缺字提示', await evaluate("document.querySelector('.missing-alert').innerText"))
    const progress = await evaluate('window.__qaProgress')
    assert.ok(progress.some((item) => item.completed > 0 && item.total === 3))
    passed('真实后台阶段进度', progress)
    await evaluate('window.scrollTo(0,document.body.scrollHeight)')
    await capture('qa-results.png')
    await evaluate('window.scrollTo(0,0)')
    await toggleFormat('WOFF2')
    await toggleFormat('WOFF')
    await click('[data-testid="mode-preset"]')
    await waitFor(
      "!!document.querySelector('.collection-select')&&!document.querySelector('.run-button').disabled",
      '预设加载',
    )
    await runExport('常用字符集真实导出')
    await collectOutputs('preset')
    await click('[data-testid="mode-all"]')
    await runExport('全部字形真实转换')
    await collectOutputs('all-glyphs')
    await toggleFormat('WOFF2')
    await toggleFormat('TTF')
    const beforeCancellation = (await readdir(outputRoot)).sort()
    await click('.run-button')
    await waitFor("!!document.querySelector('.task-progress button')", '取消按钮出现', 10000)
    await click('.task-progress button')
    await waitFor(
      "!document.querySelector('.task-progress')&&document.querySelector('.status-copy').textContent.includes('任务已取消')",
      '真实任务取消',
    )
    assert.deepEqual((await readdir(outputRoot)).sort(), beforeCancellation)
    assert.equal(await evaluate("document.querySelector('.run-button').disabled"), false)
    passed('取消线程并清理未完成目录', '文件夹清理且主按钮重新启用')
    await click('[data-testid="mode-custom"]')
    await runExport('取消后重新导出')
    await collectOutputs('after-cancellation')
    const deniedPath = await evaluate(
      "window.fontDesktop.revealOutput('/etc/passwd').then(()=>({denied:false}),error=>({denied:true,message:error.message}))",
    )
    assert.equal(deniedPath.denied, true)
    passed('会话外路径拒绝', deniedPath.message)
    const invalidSource = await evaluate(
      "window.fontDesktop.runJob({sourceId:'not-authorized',mode:'custom',text:'A',collection:'top500',formats:['ttf'],basename:'qa',options:{hinting:false,kerning:false,compound2simple:true,combinePath:true,writeZeroContoursGlyfData:false,metadata:''}}).then(()=>({denied:false}),error=>({denied:true,message:error.message}))",
    )
    assert.equal(invalidSource.denied, true)
    passed('伪造字体标识拒绝', invalidSource.message)
    const untrusted = new BrowserWindow({
      show: false,
      webPreferences: {
        preload: path.join(root, 'electron/preload.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    })
    await untrusted.loadURL('data:text/html,<title>IPC isolation test</title>')
    const deniedSender = await untrusted.webContents.executeJavaScript(
      "window.fontDesktop.getCollection('top500').then(()=>({denied:false}),error=>({denied:true,message:error.message}))",
    )
    assert.equal(deniedSender.denied, true)
    untrusted.destroy()
    passed('非主窗口IPC拒绝', deniedSender.message)
    await evaluate('window.__qaRemoveProgress();true')
    // 最后模拟无可用系统字体的设备，验证入口隐藏且普通文件入口可用。
    ipcMain.removeHandler('font:system-list')
    let queried = false
    ipcMain.handle('font:system-list', () => {
      queried = true
      return []
    })
    await new Promise(resolve => {
      win.webContents.once('did-finish-load', resolve)
      win.reload()
    })
    await waitFor("!!document.querySelector('.source-empty .import-button:not(:disabled)')", '无系统字体时保留导入', 6000)
    await delay(300)
    assert.ok(queried)
    assert.equal(await evaluate("document.querySelector('.system-fonts') === null"), true)
    passed('模拟系统字体为空时自动隐藏入口', true)
    assert.deepEqual(report.loadErrors, [], '页面加载错误')
    assert.deepEqual(report.consoleErrors, [], '渲染控制台错误')
    assert.deepEqual(report.findings, [], '界面检查发现问题')
    report.success = true
  } catch (error) {
    report.failure = { message: error.message, stack: error.stack }
    console.error(error)
    if (win && !win.isDestroyed()) {
      try {
        await capture('qa-failure.png')
        report.failure.pageText = await evaluate('document.body.innerText')
      } catch {
        /* 保留原始失败原因。 */
      }
    }
  } finally {
    report.finishedAt = new Date().toISOString()
    await writeFile(path.join(docs, 'desktop-smoke-results.json'), JSON.stringify(report, null, 2))
    console.log(
      JSON.stringify({
        success: report.success,
        checks: report.checks.length,
        outputRoot,
        report: path.join(docs, 'desktop-smoke-results.json'),
        failure: report.failure?.message,
      }),
    )
    process.exitCode = report.success ? 0 : 1
    if (!report.success) app.once('will-quit', () => app.exit(1))
    app.quit()
  }
}

runSmoke().catch((error) => {
  console.error(error)
  app.exit(1)
})

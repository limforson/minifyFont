import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import type {
  AdvancedOptions,
  CharacterMode,
  FontFormat,
  FontSource,
  JobProgress,
  JobResult,
} from './bridge'
import { translateProgress, type Language, type Translator } from './i18n'

/** 调用 useFontJob(t, language)，统一管理字体导入、任务快照与真实后台状态。 */
export function useFontJob(t: Translator, language: Ref<Language>) {
  /** 桌面能力只能由隔离桥接提供；浏览器不能执行真实导出。 */
  const desktop = window.fontDesktop
  /** 扫描成功后才展示入口，主进程不可用时仍允许手动导入。 */
  const systemFonts = ref<{ label: string; value: string }[]>([])
  desktop?.listSystemFonts().then(fonts => {
    systemFonts.value = fonts.map(({ id, names, filename }) => ({
      label: names.length ? names.join(' / ') + ' · ' + filename : filename,
      value: id,
    })).sort((a, b) => a.label.localeCompare(b.label))
  }).catch(() => { systemFonts.value = [] })
  /** 当前字体元信息与真实处理结果。 */
  const source = ref<FontSource | null>(null)
  const result = ref<JobResult | null>(null)
  /** 导入与处理互斥，防止参数和任务输出错配。 */
  const importing = ref(false)
  const running = ref(false)
  const cancelling = ref(false)
  const locked = computed(() => importing.value || running.value)
  /** 全局错误和字体预览说明均直接呈现在界面。 */
  const error = ref('')
  const previewNote = ref('')
  /** 字符配置，默认仅保留用户明确输入的内容。 */
  const mode = ref<CharacterMode>('custom')
  const text = ref('')
  const collection = ref<'top500' | 'top2500' | 'commonlyUsed'>('top2500')
  const collectionText = ref('')
  const collectionLoading = ref(false)
  /** 格式选择、输出目录和不含扩展名的文件名称。 */
  const formats = ref<FontFormat[]>(['woff2'])
  const outputDir = ref('')
  const basename = ref('')
  const moreFormats = ref(false)
  /** 真实字体预览族与已加载对象；预览文字由保留文本和字库决定。 */
  const previewFamily = ref('')
  let activeFont: FontFace | null = null
  /** 高级选项集中映射引擎支持的布尔值和元数据。 */
  const showAdvanced = ref(false)
  const options = ref<AdvancedOptions>({
    hinting: false,
    kerning: false,
    compound2simple: true,
    combinePath: true,
    writeZeroContoursGlyfData: false,
    metadata: '',
  })
  /** 后台事件驱动真实阶段信息，不生成定时器伪进度。 */
  const progress = ref<JobProgress>({ completed: 0, total: 0, message: '' })
  const cancelled = ref(false)
  /** 拖入高亮与浏览器预览的原生文件输入引用。 */
  const dragging = ref(false)
  const browserFontInput = ref<HTMLInputElement | null>(null)
  const browserTextInput = ref<HTMLInputElement | null>(null)
  /** 计数使用 Unicode 码点去重，与后台字符提取方式保持一致。 */
  const characterCount = computed(
    () =>
      new Set(Array.from((mode.value === 'preset' ? collectionText.value : '') + text.value)).size,
  )
  /** 导出前必须具备已授权目录、合法文件名和至少一种格式。 */
  const canRun = computed(() =>
    Boolean(
      desktop &&
      source.value &&
      outputDir.value &&
      formats.value.length &&
      basename.value.trim() &&
      !/[\\/:*?"<>|]/.test(basename.value) &&
      (mode.value === 'all' || characterCount.value > 0) &&
      (mode.value !== 'preset' || collectionText.value.length > 0) &&
      !locked.value &&
      !collectionLoading.value,
    ),
  )
  /** 主按钮的待办提示，明确缺少哪个必要步骤。 */
  const runHint = computed(() => {
    if (!desktop) return t('desktopRequired')
    if (!source.value) return t('fontRequired')
    if (!outputDir.value) return t('outputRequired')
    if (!formats.value.length) return t('formatsRequired')
    if (mode.value === 'preset' && !collectionText.value.length) return t('collectionLoading')
    if (!basename.value.trim() || /[\\/:*?"<>|]/.test(basename.value)) return t('nameRequired')
    if (mode.value !== 'all' && !characterCount.value) return t('textRequired')
    return mode.value === 'all' ? t('allHint') : t('subsetHint')
  })
  /** 成功数量用于区分全部成功、部分失败及全部失败。 */
  const successCount = computed(
    () => result.value?.files.filter((file) => file.success).length ?? 0,
  )
  const statusText = computed(() => {
    if (importing.value) return t('reading')
    if (cancelling.value) return t('cancelling')
    if (running.value) return translateProgress(progress.value.message, language.value)
    if (cancelled.value) return t('cancelled')
    if (result.value)
      return t('resultStatus', { success: successCount.value, total: result.value.files.length })
    if (!source.value) return t('waiting')
    return mode.value === 'all' ? t('readyAll') : t('readySubset')
  })
  /** 调用 formatBytes(bytes) 获得适合阅读的真实文件体积。 */
  function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  }
  /** 调用 reduction(size) 比较实际导出文件和原文件，允许显示体积增加。 */
  function reduction(size: number): string {
    if (!result.value?.originalSize) return ''
    const percentage = (1 - size / result.value.originalSize) * 100
    return percentage >= 0
      ? t('smallerBy', { value: percentage.toFixed(1) })
      : t('largerBy', { value: Math.abs(percentage).toFixed(1) })
  }
  /** 将任意异常转换为可见消息，避免失败被吞掉。 */
  function reportError(cause: unknown): void {
    error.value = cause instanceof Error ? cause.message : String(cause)
  }
  /** 字体导入后清除过期结果，加载预览；预览失败不阻止实际格式转换。 */
  async function acceptFont(font: FontSource): Promise<void> {
    source.value = font
    basename.value = font.name.replace(/\.[^.]+$/, '') + '.min'
    result.value = null
    cancelled.value = false
    previewFamily.value = ''
    previewNote.value = font.previewError || ''
    if (activeFont) document.fonts.delete(activeFont)
    activeFont = null
    if (!font.preview) return
    try {
      const face = new FontFace(`imported-${Date.now()}`, new Uint8Array(font.preview).buffer)
      await face.load()
      document.fonts.add(face)
      activeFont = face
      previewFamily.value = `"${face.family}"`
    } catch {
      previewNote.value = '此字体无法在页面中预览；仍可尝试导出。'
    }
  }
  /** 调用 chooseFont() 打开文件对话框，传入系统字款标识时共用导入锁与预览逻辑。 */
  async function chooseFont(systemId?: string): Promise<void> {
    if (locked.value) return
    if (!desktop) {
      browserFontInput.value?.click()
      return
    }
    importing.value = true
    error.value = ''
    try {
      const font = systemId ? await desktop.importSystemFont(systemId) : await desktop.selectFont()
      if (font) await acceptFont(font)
    } catch (cause) {
      // 系统字体可能在扫描后被卸载或无法完整解析，仅移除失败项。
      if (systemId) systemFonts.value = systemFonts.value.filter(item => item.value !== systemId)
      reportError(cause)
    } finally {
      importing.value = false
    }
  }
  /** 处理拖入或浏览器选择的文件，桌面端由 preload 获取安全路径。 */
  async function importFile(file?: File): Promise<void> {
    if (!file || locked.value) return
    importing.value = true
    error.value = ''
    try {
      if (!/\.(ttf|otf|woff2?|eot|svg)$/i.test(file.name))
        throw new Error('请选择 TTF、OTF、WOFF、WOFF2、EOT 或 SVG 字体文件。')
      if (file.size > 100 * 1024 * 1024) throw new Error('字体文件超过 100 MB，请选择更小的文件。')
      const font = desktop
        ? await desktop.importDroppedFont(file)
        : {
            id: 'browser-preview',
            characters: '',
            name: file.name,
            size: file.size,
            format: file.name.split('.').pop() || '',
            preview: new Uint8Array(await file.arrayBuffer()),
          }
      await acceptFont(font)
    } catch (cause) {
      reportError(cause)
    } finally {
      importing.value = false
    }
  }
  /** 拖放事件只接收首个字体文件，避免同时加载多个来源。 */
  function onDrop(event: DragEvent): void {
    dragging.value = false
    void importFile(event.dataTransfer?.files[0])
  }
  /** 文件输入的值在读取后复位，允许再次选择同一文件。 */
  function onBrowserFont(event: Event): void {
    const input = event.target as HTMLInputElement
    void importFile(input.files?.[0])
    input.value = ''
  }
  /** 导入 UTF-8 文本替换当前自定义内容，字符集模式下作为追加内容。 */
  async function chooseText(): Promise<void> {
    if (locked.value) return
    if (!desktop) {
      browserTextInput.value?.click()
      return
    }
    error.value = ''
    try {
      const content = await desktop.selectText()
      if (content !== null) text.value = content
    } catch (cause) {
      reportError(cause)
    }
  }
  /** 浏览器模式读取文本文件仅用于界面预览。 */
  async function onBrowserText(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('文本文件超过 5 MB，请精简后导入。')
      text.value = await file.text()
    } catch (cause) {
      reportError(cause)
    }
  }
  /** 输出目录必须由系统对话框授权，禁止页面随意写入路径。 */
  async function chooseOutput(): Promise<void> {
    if (!desktop || locked.value) return
    try {
      const directory = await desktop.selectOutput()
      if (directory) outputDir.value = directory
    } catch (cause) {
      reportError(cause)
    }
  }
  /** 预设读取序号保证快速切换时不会被旧请求覆盖新选项。 */
  let collectionRequest = 0
  watch(
    collection,
    async (name) => {
      const request = ++collectionRequest
      collectionText.value = ''
      if (!desktop) return
      collectionLoading.value = true
      try {
        const value = await desktop.getCollection(name)
        if (request === collectionRequest) collectionText.value = value
      } catch (cause) {
        if (request === collectionRequest) reportError(cause)
      } finally {
        if (request === collectionRequest) collectionLoading.value = false
      }
    },
    { immediate: true },
  )
  /** 运行时冻结全部导出参数；后台按格式报告真实进度和独立失败。 */
  async function runJob(): Promise<void> {
    if (!canRun.value || !desktop || !source.value) return
    running.value = true
    cancelled.value = false
    error.value = ''
    result.value = null
    progress.value = { completed: 0, total: formats.value.length, message: '正在准备字体处理…' }
    try {
      result.value = await desktop.runJob({
        sourceId: source.value.id,
        mode: mode.value,
        text: text.value,
        collection: collection.value,
        formats: [...formats.value],
        basename: basename.value.trim(),
        options: { ...options.value },
      })
    } catch (cause) {
      if (cancelling.value) cancelled.value = true
      else reportError(cause)
    } finally {
      running.value = false
      cancelling.value = false
    }
  }
  /** 取消由后台确认；成功返回前保持参数锁定。 */
  async function cancelJob(): Promise<void> {
    if (!desktop || !running.value || cancelling.value) return
    cancelling.value = true
    try {
      await desktop.cancelJob()
    } catch (cause) {
      // 任务可能已在取消请求返回前完成，此时保留真实完成结果。
      if (running.value) {
        cancelling.value = false
        reportError(cause)
      }
    }
  }
  /** 仅打开后台已登记的实际输出目录。 */
  async function revealOutput(): Promise<void> {
    if (!desktop || !result.value) return
    try {
      await desktop.revealOutput(result.value.outputDir)
    } catch (cause) {
      reportError(cause)
    }
  }
  /** 页面卸载时移除 IPC 监听和动态字体，防止热更新重复订阅。 */
  const removeProgressListener = desktop?.onProgress((value) => {
    if (running.value) progress.value = value
  })
  onBeforeUnmount(() => {
    removeProgressListener?.()
    if (activeFont) document.fonts.delete(activeFont)
  })

  return {
    desktop,
    source,
    result,
    importing,
    running,
    cancelling,
    locked,
    error,
    previewNote,
    mode,
    text,
    collection,
    collectionText,
    collectionLoading,
    formats,
    outputDir,
    basename,
    moreFormats,
    previewFamily,
    showAdvanced,
    options,
    progress,
    cancelled,
    dragging,
    browserFontInput,
    browserTextInput,
    characterCount,
    canRun,
    runHint,
    successCount,
    statusText,
    formatBytes,
    reduction,
    reportError,
    systemFonts,
    chooseFont,
    onDrop,
    onBrowserFont,
    chooseText,
    onBrowserText,
    chooseOutput,
    runJob,
    cancelJob,
    revealOutput,
  }
}

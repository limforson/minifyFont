import type { Ref } from 'vue'

/** 所有界面文本使用同一词典；参数通过 {name} 占位，切换语言时立即重新求值。 */
const messages = {
  appName: ['字简', 'Minify Font'],
  local: ['本地处理', 'On-device'],
  settings: ['设置', 'Settings'],
  browserNotice: [
    '浏览器界面预览 · 字体分析与导出请使用桌面应用。',
    'Browser preview · Use the desktop app to inspect and export fonts.',
  ],
  source: ['字体文件', 'Font file'],
  startFont: ['从一个字体开始', 'Start with a font'],
  dragFont: ['拖入字体文件，或点击右侧导入', 'Drop a font here, or import a file'],
  importFont: ['导入字体', 'Import font'],
  replaceFont: ['更换字体', 'Replace font'],
  preview: ['字体预览', 'Font preview'],
  previewInput: ['跟随保留文字', 'Your selected text'],
  previewLibrary: ['实际字库', 'Font character set'],
  fontSize: ['字号', 'Size'],
  smaller: ['缩小预览字号', 'Decrease preview size'],
  larger: ['放大预览字号', 'Increase preview size'],
  emptyPreview: ['导入字体，查看真实字形', 'Import a font to see its glyphs'],
  emptyPreviewHelp: [
    '输入保留文字后，预览会即时跟随；留空则浏览字体字库。',
    'Your selected text appears here. Leave it empty to browse the font’s characters.',
  ],
  previewUnavailable: [
    '此字体暂时无法预览；不会使用系统字体冒充原字体。',
    'This font cannot be previewed. A system font will not be shown in its place.',
  ],
  coverageUnavailable: [
    '浏览器无法验证此字体的实际字库，请在桌面应用中预览。',
    'Character coverage cannot be verified in the browser. Preview this font in the desktop app.',
  ],
  noCharacters: [
    '该字体没有可显示的编码字符。',
    'This font has no displayable encoded characters.',
  ],
  libraryCount: ['实际字库 · {count} 个字符', 'Font character set · {count} characters'],
  inputCount: ['输入内容 · {count} 个码点', 'Input text · {count} code points'],
  page: ['第 {page} / {total} 页', 'Page {page} of {total}'],
  previous: ['上一页字符', 'Previous characters'],
  next: ['下一页字符', 'Next characters'],
  previewNote: [
    '仅显示此字体拥有的字形；缺字以编码占位标明。',
    'Only glyphs in this font are shown; missing characters use code-point placeholders.',
  ],
  missingPreview: [
    '输入中有 {count} 个字符不在此字体中，不能导出这些字形。',
    '{count} characters in your input are missing from this font and cannot be exported.',
  ],
  missingGlyph: ['缺字 {code}', 'Missing {code}'],
  whitespace: ['空白字符', 'Whitespace'],
  processingSettings: ['字体处理设置', 'Font processing settings'],
  characters: ['保留字符', 'Keep characters'],
  mode: ['字符保留模式', 'Character mode'],
  custom: ['自定义', 'Custom'],
  preset: ['常用字符集', 'Preset'],
  all: ['全部字形', 'All glyphs'],
  systemFonts: ['系统字体', 'System fonts'],
  customHint: [
    '仅保留你输入的字符，自动去重。',
    'Keep only the characters you enter, with duplicates removed.',
  ],
  presetHint: [
    '保留所选字符集，并追加输入的文字。',
    'Keep the selected preset plus any additional text.',
  ],
  allHint: ['保留完整字库，仅转换文件格式。', 'Keep every glyph and convert the file format.'],
  inputPlaceholder: ['输入需要保留的文字…', 'Enter the characters you want to keep…'],
  extraPlaceholder: ['追加需要保留的字符…', 'Add extra characters…'],
  inputLabel: ['需要保留的文字', 'Characters to keep'],
  deduplicated: ['去重后 {count} 个字符', '{count} unique characters'],
  importText: ['导入文本', 'Import text'],
  collectionDesktop: ['字符集计数需桌面应用', 'Preset counts require the desktop app'],
  top500: [
    '常用 500 汉字（另含英文、数字与标点）',
    '500 common Chinese characters + Latin, digits & punctuation',
  ],
  top2500: [
    '常用 2500 汉字（另含英文、数字与标点）',
    '2,500 common Chinese characters + Latin, digits & punctuation',
  ],
  commonlyUsed: [
    '常用汉字集（另含英文、数字与标点）',
    'Common Chinese set + Latin, digits & punctuation',
  ],
  allTitle: ['完整保留，轻松转换', 'Keep it all. Change the format.'],
  formats: ['导出格式', 'Export formats'],
  webFirst: ['Web 首选', 'Best for web'],
  webFont: ['Web 字体', 'Web font'],
  desktopFont: ['桌面通用', 'Desktop font'],
  legacyIE: ['旧版 IE', 'Legacy IE'],
  svgFont: ['SVG 字体', 'SVG font'],
  recommended: ['推荐', 'Recommended'],
  moreFormats: ['更多格式', 'More formats'],
  lessFormats: ['收起更多格式', 'Fewer formats'],
  otfReadOnly: [
    'OTF 支持导入；当前引擎不支持 OTF 导出。',
    'OTF can be imported; the current engine cannot export OTF.',
  ],
  advanced: ['高级设置', 'Advanced settings'],
  output: ['输出目录', 'Output folder'],
  selectOutput: ['选择输出目录', 'Choose output folder'],
  locationPlaceholder: ['选择一个保存位置', 'Choose a save location'],
  filename: ['文件名', 'Filename'],
  extension: ['.格式', '.format'],
  run: ['开始精简', 'Minify font'],
  convert: ['开始转换', 'Convert font'],
  working: ['正在处理', 'Processing'],
  outputHelp: ['生成独立文件夹，保留原始字体', 'Creates a new folder; keeps your original font'],
  desktopRequired: ['请在 Electron 桌面应用中执行导出', 'Export from the Electron desktop app'],
  fontRequired: ['先导入一个字体文件', 'Import a font first'],
  outputRequired: ['请选择输出目录', 'Choose an output folder'],
  formatsRequired: ['至少选择一种导出格式', 'Select at least one export format'],
  collectionLoading: ['常用字符集尚未加载完成', 'The character preset is still loading'],
  nameRequired: ['请填写有效的文件名称', 'Enter a valid filename'],
  textRequired: ['请输入需要保留的字符', 'Enter the characters to keep'],
  subsetHint: [
    '仅保留所选字符，原始字体保持不变',
    'Keep selected characters; leave the original font unchanged',
  ],
  results: ['导出结果', 'Export results'],
  completed: ['导出完成', 'Export complete'],
  partial: ['部分格式导出成功', 'Some formats exported'],
  failed: ['导出失败', 'Export failed'],
  keptAll: ['保留全部字形', 'All glyphs retained'],
  requested: ['请求保留 {count} 个字符', '{count} characters requested'],
  original: ['原始文件', 'Original'],
  openOutput: ['打开输出目录', 'Open output folder'],
  smallerBy: ['减少 {value}%', '{value}% smaller'],
  largerBy: ['增加 {value}%', '{value}% larger'],
  missingResult: [
    '原始字体缺少 {count} 个字符',
    '{count} characters are missing from the original font',
  ],
  missingResultHelp: [
    '这些字符无法出现在导出字体中，请更换包含它们的字体。',
    'These characters cannot be exported. Choose a font that includes them.',
  ],
  reading: ['正在读取字体…', 'Reading font…'],
  cancelling: ['正在取消并清理未完成文件…', 'Cancelling and removing unfinished files…'],
  cancelled: ['任务已取消', 'Task cancelled'],
  readyAll: ['就绪 · 保留全部字形', 'Ready · Keep all glyphs'],
  readySubset: ['就绪 · 仅保留所选字符', 'Ready · Keep selected characters'],
  waiting: [
    '等待导入 · 字体文件仅在本机处理',
    'Waiting for a font · All processing stays on this device',
  ],
  resultStatus: [
    '已完成 · {success} / {total} 个格式导出成功',
    'Finished · {success} of {total} formats exported',
  ],
  cancel: ['取消任务', 'Cancel task'],
  cancellingShort: ['正在取消', 'Cancelling'],
  powered: ['基于 minify-font', 'Powered by minify-font'],
  drop: ['松开以导入字体', 'Drop to import font'],
  supported: [
    '支持 TTF、OTF、WOFF、WOFF2、EOT、SVG',
    'Supports TTF, OTF, WOFF, WOFF2, EOT and SVG',
  ],
  advancedIntro: [
    '在文件体积与排版细节之间取得平衡。设置会应用到本次所有导出格式。',
    'Balance file size and typography. These settings apply to every selected export format.',
  ],
  hinting: ['保留字体微调', 'Preserve hinting'],
  hintingHelp: [
    '改善小字号显示，可能增大文件。',
    'Improves small text rendering; may increase file size.',
  ],
  kerning: ['保留字距调整', 'Preserve kerning'],
  kerningHelp: ['保留字符对之间的间距信息。', 'Keeps spacing adjustments between character pairs.'],
  compound: ['简化复合字形', 'Simplify compound glyphs'],
  compoundHelp: [
    '将复合字形转为独立轮廓，提高兼容性。',
    'Converts compound glyphs into standalone outlines for compatibility.',
  ],
  combine: ['合并 SVG 路径', 'Combine SVG paths'],
  combineHelp: ['仅对 SVG 输入生效。', 'Applies only to SVG input.'],
  contours: ['写入空轮廓字形', 'Write empty contours'],
  contoursHelp: ['为没有轮廓的字形写入数据。', 'Writes data for glyphs without outlines.'],
  metadata: ['SVG 元数据', 'SVG metadata'],
  metadataPlaceholder: ['可选，仅对 SVG 输出生效', 'Optional; applies only to SVG output'],
  advancedFootnote: [
    '不同字体格式支持的特性可能不同，请检查导出文件的实际显示效果。',
    'Feature support varies by format. Check how the exported font renders.',
  ],
  done: ['完成', 'Done'],
  appearance: ['外观', 'Appearance'],
  light: ['亮色', 'Light'],
  dark: ['夜色', 'Dark'],
  system: ['随系统', 'System'],
  appearanceHelp: [
    '随系统会自动跟随电脑的深浅色设置。',
    'System mode follows your computer’s appearance.',
  ],
  language: ['语言', 'Language'],
  preferencesHelp: [
    '设置保存在本机，下次启动继续使用。',
    'Preferences are saved on this device for your next session.',
  ],
  saving: ['正在保存…', 'Saving…'],
  customExample: ['你好，世界！你好', 'Hello, world! Hello'],
  customResult: ['你 好 ， 世 界 ！', 'H e l o , ␠ w r d !'],
  presetExample: ['常用 500 汉字 +「霁𠮷」', '500-character preset + “éß”'],
  presetResult: [
    '预设完整字符集 ∪ 追加文字（自动去重）',
    'Complete preset ∪ extra text (deduplicated)',
  ],
  allExample: ['完整字体 TTF → WOFF2', 'Full TTF font → WOFF2'],
  allResult: ['全部原始字形保持不变', 'Every original glyph is retained'],
  unknownError: ['操作失败，详情：{detail}', 'Operation failed. Details: {detail}'],
  unknownProgress: ['处理状态：{detail}', 'Processing status: {detail}'],
} as const

/** 可用语言、文案键与插值参数类型。 */
export type Language = 'zh-CN' | 'en'
export type MessageKey = keyof typeof messages
export type Translator = (key: MessageKey, values?: Record<string, string | number>) => string
/** 调用 createTranslator(languageRef)，获得始终读取当前语言的翻译函数。 */
export function createTranslator(language: Ref<Language>): Translator {
  return (key, values = {}) =>
    messages[key][language.value === 'en' ? 1 : 0].replace(/\{(\w+)\}/g, (_, name: string) =>
      String(values[name] ?? `{${name}}`),
    )
}
/** 后台保留规范中文错误；在展示时映射，避免切换语言后遗留旧语言消息。 */
const errors: Record<string, string> = {
  '设置参数无效。': 'Invalid preference parameters.',
  '不支持的设置项。': 'Unsupported preference.',
  '主题设置无效。': 'Invalid appearance setting.',
  '语言设置无效。': 'Invalid language setting.',
  '未知的字符集。': 'Unknown character preset.',
  '任务参数无效。': 'Invalid task parameters.',
  '请先导入字体。': 'Import a font first.',
  '字符模式无效。': 'Invalid character mode.',
  '文本过大，请限制在 5 MB 以内。': 'Text is too large. Keep it within 5 MB.',
  '文件名称无效：请避开路径符号、末尾空格和系统保留名称。':
    'Invalid filename. Avoid path separators, trailing spaces and reserved system names.',
  '请选择支持的导出格式。': 'Choose a supported export format.',
  '高级设置的开关值无效。': 'An advanced setting has an invalid value.',
  'SVG 元数据不能超过 10000 字符。': 'SVG metadata must not exceed 10,000 characters.',
  '请填写需要保留的字符，或选择“仅转换格式”。': 'Enter characters to keep, or select All glyphs.',
  '文字包含无效的 Unicode 字符，请重新粘贴。':
    'The text contains invalid Unicode characters. Paste it again.',
  '不支持此字体格式；TTC 字体集合需要先拆分。':
    'Unsupported font format. Split TTC collections into individual fonts first.',
  '请选择有效且不超过 100 MB 的字体文件。': 'Choose a valid font file of no more than 100 MB.',
  '字体中不包含任何所选字符，请更换字体或保留文字。':
    'This font contains none of the selected characters. Change the font or text.',
  '生成后的字体缺少原本存在的字符，该格式未通过校验。':
    'The generated font lost existing characters and failed validation.',
  '字体转换失败。': 'Font conversion failed.',
  '无法处理此字体文件。': 'Unable to process this font file.',
  '拒绝未授权的页面请求。': 'An unauthorized page request was rejected.',
  '当前任务尚未结束。': 'The current task has not finished.',
  '任务已取消。': 'The task was cancelled.',
  '字体处理线程意外结束，请重试或更换字体。':
    'The font worker stopped unexpectedly. Retry or choose another font.',
  '请拖入本地字体文件。': 'Drop a local font file.',
  '支持 TTF、OTF、WOFF、WOFF2、EOT、SVG；不支持 TTC 集合。':
    'Supported: TTF, OTF, WOFF, WOFF2, EOT and SVG. TTC collections are not supported.',
  '请选择不超过 100 MB 的字体文件。': 'Choose a font file no larger than 100 MB.',
  '请等待当前任务完成。': 'Wait for the current task to finish.',
  '文本文件不能超过 5 MB。': 'Text files must not exceed 5 MB.',
  '文本不是有效的 UTF-8 编码，请先转换编码。':
    'The text is not valid UTF-8. Convert its encoding first.',
  '处理期间不能更改输出目录。': 'The output folder cannot be changed during processing.',
  '字体已失效，请重新导入。': 'The font is no longer available. Import it again.',
  '请先选择输出目录。': 'Choose an output folder first.',
  '只能打开本次会话已生成的文件。': 'Only files generated in this session can be opened.',
  '开发服务器地址无效。': 'Invalid development server address.',
  '请选择 TTF、OTF、WOFF、WOFF2、EOT 或 SVG 字体文件。':
    'Choose a TTF, OTF, WOFF, WOFF2, EOT or SVG font file.',
  '字体文件超过 100 MB，请选择更小的文件。': 'The font exceeds 100 MB. Choose a smaller file.',
  '文本文件超过 5 MB，请精简后导入。':
    'The text file exceeds 5 MB. Reduce its size before importing.',
  '此字体无法在页面中预览；仍可尝试导出。':
    'This font cannot be previewed. You can still try exporting it.',
  '导出失败，请重试': 'Export failed. Try again.',
  '无法保存本机界面设置。': 'Unable to save local appearance settings.',
}
/** 调用 translateError(raw, language) 翻译已知错误；未知错误完整保留详情。 */
export function translateError(raw: string, language: Language): string {
  if (!raw) return ''
  const message = raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '')
  if (errors[message]) return language === 'zh-CN' ? message : errors[message]
  const preview = message.match(/^此字体暂时无法预览：(.*)$/s)
  if (preview)
    return language === 'zh-CN' ? message : `This font cannot be previewed. Details: ${preview[1]}`
  const encoding = message.match(
    /^字体引擎无法编码此字体为 (\w+)。请尝试关闭“保留字体微调”和“保留字距调整”后重试。$/,
  )
  if (encoding)
    return language === 'zh-CN'
      ? message
      : `The engine cannot encode this font as ${encoding[1]}. Disable hinting and kerning, then try again.`
  return language === 'zh-CN'
    ? `操作失败，详情：${message}`
    : `Operation failed. Details: ${message}`
}
/** 调用 translateProgress(raw, language) 按当前语言显示真实后台阶段，不改变原始状态。 */
export function translateProgress(raw: string, language: Language): string {
  if (language === 'zh-CN') return raw
  if (raw === '正在准备字体处理…') return 'Preparing font processing…'
  if (raw === '正在检查字体与保留字符…') return 'Checking the font and selected characters…'
  const generating = raw.match(/^正在生成 (\w+)…$/)
  if (generating) return `Generating ${generating[1]}…`
  const done = raw.match(/^(\w+) 处理完成$/)
  if (done) return `${done[1]} completed`
  return raw ? `Processing status: ${raw}` : 'Preparing font processing…'
}

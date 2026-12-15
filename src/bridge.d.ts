/** 支持的字体文件格式；OTF 导出是否支持由实际引擎检测决定。 */
export type FontFormat = 'ttf' | 'woff' | 'woff2' | 'eot' | 'svg'
/** 字符来源模式，转换模式保留所有字形。 */
export type CharacterMode = 'custom' | 'preset' | 'all'
/** 已导入字体的安全元数据，实际路径只保存在主进程。 */
export interface FontSource {
  /** 主进程签发的文件标识。 */
  id: string
  /** 原始文件名。 */
  name: string
  /** 原始字节数。 */
  size: number
  /** 原始格式。 */
  format: string
  /** 浏览器可预览的字体数据，无法转换时为空。 */
  preview: Uint8Array | null
  /** 字体中可映射且可见的真实 Unicode 字符，按码点去重供分页预览。 */
  characters: string
  /** 预览不可用的原因。 */
  previewError?: string
}
/** 常用输入/输出选项。 */
export interface AdvancedOptions {
  /** 保留微调信息。 */
  hinting: boolean
  /** 保留字距调整。 */
  kerning: boolean
  /** 将复合字形转换为简单字形。 */
  compound2simple: boolean
  /** 合并 SVG 路径。 */
  combinePath: boolean
  /** 输出空轮廓字形数据。 */
  writeZeroContoursGlyfData: boolean
  /** SVG 元数据。 */
  metadata: string
}
/** 发往后台线程的任务参数。 */
export interface JobRequest {
  /** 已导入文件标识。 */
  sourceId: string
  /** 字符来源。 */
  mode: CharacterMode
  /** 用户输入或追加的文字。 */
  text: string
  /** 内置字符集名称。 */
  collection: 'top500' | 'top2500' | 'commonlyUsed'
  /** 需要输出的格式。 */
  formats: FontFormat[]
  /** 文件名称，不包含扩展名。 */
  basename: string
  /** 高级设置。 */
  options: AdvancedOptions
}
/** 每一种导出格式的独立结果。 */
export interface OutputFile {
  /** 导出格式。 */
  format: FontFormat
  /** 是否成功。 */
  success: boolean
  /** 成功文件的绝对路径。 */
  path?: string
  /** 成功文件的字节数。 */
  size?: number
  /** 失败原因。 */
  error?: string
}
/** 一次任务的最终结果。 */
export interface JobResult {
  /** 成功/失败的各格式明细。 */
  files: OutputFile[]
  /** 用户请求的去重字符数；全量转换时为空。 */
  characterCount: number | null
  /** 字体缺少的字符。 */
  missingCharacters: string[]
  /** 原始文件体积。 */
  originalSize: number
  /** 实际输出子目录。 */
  outputDir: string
}
/** 后台的真实阶段进度。 */
export interface JobProgress {
  /** 已处理格式数。 */
  completed: number
  /** 总格式数。 */
  total: number
  /** 当前阶段描述。 */
  message: string
}
/** 应用偏好，dark 为主题与操作系统共同决定的当前有效配色。 */
export interface AppPreferences {
  /** 用户选择的主题策略。 */
  theme: 'light' | 'dark' | 'system'
  /** 用户选择的界面语言。 */
  language: 'zh-CN' | 'en'
  /** 当前是否应显示深色界面。 */
  dark: boolean
}
/** 由 preload 暴露的最小权限桌面接口。 */
export interface DesktopBridge {
  /** 读取主进程持久化的外观与语言设置。 */
  getPreferences(): Promise<AppPreferences>
  /** 保存通过白名单验证的外观/语言；返回实际生效的完整设置。 */
  setPreferences(patch: Partial<Pick<AppPreferences, 'theme' | 'language'>>): Promise<AppPreferences>
  /** 订阅设置或系统外观变化；返回监听清理方法。 */
  onPreferences(callback: (preferences: AppPreferences) => void): () => void
  /** 当前操作系统。 */
  platform: string
  /** 系统字体仅返回会话标识、字款全名与文件名，不暴露绝对路径。 */
  listSystemFonts(): Promise<Array<{ id: string; names: string[]; filename: string }>>
  /** 通过本次扫描得到的标识导入字体。 */
  importSystemFont(id: string): Promise<FontSource>
  /** 调用原生对话框导入字体；取消时返回空。 */
  selectFont(): Promise<FontSource | null>
  /** 接收操作系统拖入的字体文件。 */
  importDroppedFont(file: File): Promise<FontSource>
  /** 选择 UTF-8 文本；取消时返回空。 */
  selectText(): Promise<string | null>
  /** 选择导出根目录；取消时返回空。 */
  selectOutput(): Promise<string | null>
  /** 获取内置字符集供计数与预览使用。 */
  getCollection(name: string): Promise<string>
  /** 在后台执行任务；输出目录须先通过对话框授权。 */
  runJob(request: JobRequest): Promise<JobResult>
  /** 取消当前任务并清理未完成文件。 */
  cancelJob(): Promise<void>
  /** 打开本次会话创建过的输出目录或文件。 */
  revealOutput(path: string): Promise<void>
  /** 注册后台阶段监听，返回清理函数。 */
  onProgress(callback: (progress: JobProgress) => void): () => void
}
declare global {
  interface Window {
    /** 浏览器预览中此接口不存在。 */
    fontDesktop?: DesktopBridge
  }
}

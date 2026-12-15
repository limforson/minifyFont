const { contextBridge, ipcRenderer, webUtils } = require('electron')

/** 仅暴露业务方法；调用方不能任意访问文件系统或发送自定义 IPC 消息。 */
contextBridge.exposeInMainWorld('fontDesktop', {
  /** 调用 getPreferences() 读取持久化的主题与语言。 */
  getPreferences: () => ipcRenderer.invoke('preferences:get'),
  /** 调用 setPreferences(patch) 更新有效设置；保存成功后才生效。 */
  setPreferences: patch => ipcRenderer.invoke('preferences:set', patch),
  /** 订阅系统主题与偏好变更，返回清理函数，不暴露 Electron 事件对象。 */
  onPreferences: callback => {
    const listener = (_event, preferences) => callback(preferences)
    ipcRenderer.on('preferences:changed', listener)
    return () => { ipcRenderer.removeListener('preferences:changed', listener) }
  },
  /** 供界面为 macOS 原生交通灯保留位置。 */
  platform: process.platform,
  /** 调用 listSystemFonts() 列出可选择的本地字款。 */
  listSystemFonts: () => ipcRenderer.invoke('font:system-list'),
  /** 调用 importSystemFont(id) 通过会话标识导入字款。 */
  importSystemFont: id => ipcRenderer.invoke('font:system-import', id),
  /** 调用 selectFont() 打开系统字体选择器。 */
  selectFont: () => ipcRenderer.invoke('font:select'),
  /** 调用 importDroppedFont(file) 导入拖入的真实文件，路径由 Electron 提取。 */
  importDroppedFont: file => ipcRenderer.invoke('font:drop', webUtils.getPathForFile(file)),
  /** 调用 selectText() 读取经用户选择的 UTF-8 文本。 */
  selectText: () => ipcRenderer.invoke('text:select'),
  /** 调用 selectOutput() 授权一个输出根目录。 */
  selectOutput: () => ipcRenderer.invoke('output:select'),
  /** 调用 getCollection(name) 获取指定内置字符集。 */
  getCollection: name => ipcRenderer.invoke('font:collection', name),
  /** 调用 runJob(request) 执行真实导出。 */
  runJob: request => ipcRenderer.invoke('font:run', request),
  /** 调用 cancelJob() 终止当前工作线程并清理本次输出。 */
  cancelJob: () => ipcRenderer.invoke('font:cancel'),
  /** 调用 revealOutput(path) 仅打开当前会话已生成的文件或文件夹。 */
  revealOutput: target => ipcRenderer.invoke('output:reveal', target),
  /** 调用 onProgress(callback) 订阅进度；返回的函数用于组件卸载时移除监听。 */
  onProgress: callback => {
    /** 过滤 Electron 事件对象，页面只收到可序列化的业务信息。 */
    const listener = (_event, progress) => callback(progress)
    ipcRenderer.on('font:progress', listener)
    return () => ipcRenderer.removeListener('font:progress', listener)
  },
})

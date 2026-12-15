import '@glass-sdk/liquid-glass/styles.css'
import { createApp } from 'vue'
import App from './App.vue'
import './style.css'

/** 仅原生 macOS 窗口透出系统磨砂材质；浏览器预览和其他平台使用不透明背景。 */
document.documentElement.classList.toggle('is-macos', window.fontDesktop?.platform === 'darwin')

/** 挂载字体工作台；桌面能力由预加载桥接提供，页面不直接访问文件系统。 */
createApp(App).mount('#app')

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

/** 构建相对资源路径，使 Electron 的本地文件协议也能加载页面。 */
export default defineConfig({
  plugins: [vue()],
  base: './',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
})

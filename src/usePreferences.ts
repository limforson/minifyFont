import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { AppPreferences } from './bridge'

/** 调用 usePreferences(onError) 管理持久化设置；桌面由主进程负责，浏览器使用本地回退。 */
export function usePreferences(onError: (error: unknown) => void) {
  /** 默认跟随系统，浏览器安全回退为中文。 */
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const preferences = ref<AppPreferences>({
    theme: 'system',
    language: 'zh-CN',
    dark: media.matches,
  })
  const saving = ref(false)
  const desktop = window.fontDesktop
  let unsubscribe: (() => void) | undefined
  let revision = 0
  let disposed = false
  /** 待保存请求计数用于保持整个队列期间的真实保存状态。 */
  let pendingSaves = 0
  /** 顺序提交设置，避免快速切换造成旧请求覆盖新状态。 */
  let queue = Promise.resolve()
  const language = computed(() => preferences.value.language)
  /** 将设置同步到根节点，确保传送到body的弹窗也遵循相同主题。 */
  watch(
    preferences,
    (value) => {
      document.documentElement.dataset.theme = value.dark ? 'dark' : 'light'
      document.documentElement.lang = value.language
      document.title = value.language === 'en' ? 'Minify Font' : '字简 · Minify Font'
      document.documentElement.style.colorScheme = value.dark ? 'dark' : 'light'
    },
    { immediate: true, deep: true },
  )
  /** 系统改变仅影响跟随系统模式，强制亮色或夜色不受其影响。 */
  function systemChanged(event: MediaQueryListEvent) {
    if (!desktop && preferences.value.theme === 'system')
      preferences.value = { ...preferences.value, dark: event.matches }
  }
  /** 浏览器端校验持久化数据，不让损坏的存储值进入界面。 */
  function readBrowser() {
    try {
      const value = JSON.parse(localStorage.getItem('minify-font-preferences') || '{}')
      const theme = ['light', 'dark', 'system'].includes(value.theme) ? value.theme : 'system'
      const language = value.language === 'en' ? 'en' : 'zh-CN'
      preferences.value = {
        theme,
        language,
        dark: theme === 'system' ? media.matches : theme === 'dark',
      }
    } catch {
      /* 无效浏览器存储使用默认值，仍可正常操作。 */
    }
  }
  onMounted(async () => {
    media.addEventListener('change', systemChanged)
    if (!desktop) {
      readBrowser()
      return
    }
    unsubscribe = desktop.onPreferences((value) => {
      revision++
      preferences.value = value
    })
    const current = revision
    try {
      const value = await desktop.getPreferences()
      if (!disposed && current === revision) preferences.value = value
    } catch (error) {
      onError(error)
    }
  })
  /** 调用 save({theme}) 或 save({language})，由主进程返回真实有效dark状态。 */
  function save(patch: Partial<Pick<AppPreferences, 'theme' | 'language'>>) {
    pendingSaves++
    saving.value = true
    queue = queue
      .then(async () => {
        if (desktop) preferences.value = await desktop.setPreferences(patch)
        else {
          const value = { ...preferences.value, ...patch }
          value.dark = value.theme === 'system' ? media.matches : value.theme === 'dark'
          preferences.value = value
          try {
            localStorage.setItem(
              'minify-font-preferences',
              JSON.stringify({ theme: value.theme, language: value.language }),
            )
          } catch {
            throw new Error('无法保存本机界面设置。')
          }
        }
      })
      .catch(onError)
      .finally(() => {
        pendingSaves--
        saving.value = pendingSaves > 0
      })
    return queue
  }
  onBeforeUnmount(() => {
    disposed = true
    unsubscribe?.()
    media.removeEventListener('change', systemChanged)
  })
  return { preferences, language, saving, save }
}

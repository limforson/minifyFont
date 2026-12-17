<script setup lang="ts">
import { computed, defineAsyncComponent, ref, useTemplateRef, watchEffect } from 'vue'
import { createGlassScene } from '@glass-sdk/liquid-glass/dom'
import {
  NAlert,
  NButton,
  NCheckbox,
  NCheckboxGroup,
  NConfigProvider,
  NDrawer,
  NDrawerContent,
  NIcon,
  NInput,
  NProgress,
  NRadioButton,
  NRadioGroup,
  NSelect,
  NSwitch,
  NTooltip,
  darkTheme,
  enUS,
  zhCN,
} from 'naive-ui'
import {
  AddOutline,
  ArrowForwardOutline,
  CheckmarkCircleOutline,
  ChevronDownOutline,
  CloseOutline,
  CloudUploadOutline,
  DocumentTextOutline,
  FolderOpenOutline,
  GridOutline,
  LanguageOutline,
  LibraryOutline,
  LockClosedOutline,
  MoonOutline,
  OptionsOutline,
  PlayOutline,
  RefreshOutline,
  SettingsOutline,
  SunnyOutline,
  DesktopOutline,
  TextOutline,
} from '@vicons/ionicons5'
import type { AppPreferences, CharacterMode } from './bridge'
import { createTranslator, translateError, type MessageKey } from './i18n'
import { usePreferences } from './usePreferences'
import { useFontJob } from './useFontJob'
import { createThemeOverrides } from './theme'
import FontPreview from './components/FontPreview.vue'
/** 模式说明按需加载，不增加首次打开工作台的解析负担。 */
const ModeExplanation = defineAsyncComponent(() => import('./components/ModeExplanation.vue'))

/** 偏好读写错误保留原文，和任务错误一样在展示时翻译。 */
const preferenceError = ref('')
const { preferences, language, saving, save } = usePreferences((cause) => {
  preferenceError.value = cause instanceof Error ? cause.message : String(cause)
})
const t = createTranslator(language)
/** 任务状态与界面分离，所有导出参数由任务组合函数冻结。 */
const {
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
  collectionLoading,
  formats,
  outputDir,
  basename,
  moreFormats,
  previewFamily,
  showAdvanced,
  options,
  progress,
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
} = useFontJob(t, language)

/** 系统字体菜单委托处理悬停，仅在名称实际省略时显示完整字款和文件名。 */
function showFontTitle(event: MouseEvent) {
  if (!(event.target instanceof Element)) return
  const option = event.target.closest<HTMLElement>('.n-base-select-option')
  const label = option?.querySelector<HTMLElement>('.n-base-select-option__content')
  if (option && label) {
    option.title = label.scrollWidth > label.clientWidth ? label.innerText : ''
  }
}

/** 弹层独立挂载，限制多语言字款的宽度，避免最长名称撑开整个菜单。 */
const fontMenuProps = {
  class: 'system-font-menu',
  style: { width: 'min(360px, calc(100vw - 32px))' },
  onMouseover: showFontTitle,
}
/** 控件主题和Naive自身语言跟随当前偏好，覆盖抽屉、弹窗和提示层。 */
const theme = computed(() => createThemeOverrides(preferences.value.dark))
const visibleError = computed(() =>
  translateError(error.value || preferenceError.value, language.value),
)
const showSettings = ref(false)
/** 记录悬停与键盘焦点，避免多个说明同时出现。 */
const tipMode = ref<CharacterMode | null>(null)
/** 各模式共用同一提示交互。 */
const modes = [
  { value: 'custom' as const, icon: TextOutline },
  { value: 'preset' as const, icon: LibraryOutline },
  { value: 'all' as const, icon: GridOutline },
]
/** 字符集标签实时翻译，明确汉字数量之外包含英文、数字与标点。 */
const collectionOptions = computed(() => [
  { label: t('top500'), value: 'top500' },
  { label: t('top2500'), value: 'top2500' },
  { label: t('commonlyUsed'), value: 'commonlyUsed' },
])
/** 格式和高级选项使用结构化配置，避免双语界面复制业务逻辑。 */
const formatOptions = [
  { value: 'woff2', description: 'webFirst' as const },
  { value: 'woff', description: 'webFont' as const },
  { value: 'ttf', description: 'desktopFont' as const },
  { value: 'eot', description: 'legacyIE' as const },
  { value: 'svg', description: 'svgFont' as const },
]
const advancedOptions = [
  { key: 'hinting' as const, title: 'hinting' as const, help: 'hintingHelp' as const },
  { key: 'kerning' as const, title: 'kerning' as const, help: 'kerningHelp' as const },
  { key: 'compound2simple' as const, title: 'compound' as const, help: 'compoundHelp' as const },
  { key: 'combinePath' as const, title: 'combine' as const, help: 'combineHelp' as const },
  {
    key: 'writeZeroContoursGlyfData' as const,
    title: 'contours' as const,
    help: 'contoursHelp' as const,
  },
]
const appearances = [
  { value: 'light', icon: SunnyOutline },
  { value: 'dark', icon: MoonOutline },
  { value: 'system', icon: DesktopOutline },
] as const
/** 显示已保存的真实设置，更新失败时保留错误而不是伪装保存成功。 */
function changeTheme(value: string) {
  preferenceError.value = ''
  void save({ theme: value as AppPreferences['theme'] })
}
/** 切换中英文并持久化，任务数据和当前字符选择保持原值。 */
function changeLanguage(value: string) {
  preferenceError.value = ''
  void save({ language: value as AppPreferences['language'] })
}
/** 用户关闭错误时同时清除任务与设置来源的消息。 */
function clearError() {
  error.value = ''
  preferenceError.value = ''
}
/** 当前字符模式对应的说明文案键。 */
const currentModeHint = computed<MessageKey>(() =>
  mode.value === 'custom' ? 'customHint' : mode.value === 'preset' ? 'presetHint' : 'allHint',
)
/** 工作台只折射独立的水纹背景，让字形与控件保持原始清晰度。 */
const workspace = useTemplateRef('workspace')
/** 主题切换前销毁上一场景，卸载时同步清理监听器和滤镜。 */
watchEffect((onCleanup) => {
  const root = workspace.value
  const backdrop = root?.querySelector<HTMLElement>('.lg-content')
  if (!root || !backdrop || !navigator.gpu) return

  const appearance = preferences.value.dark ? 'dark' : 'light'
  try {
    const scene = createGlassScene(root)
    onCleanup(() => {
      scene.dispose()
      delete root.dataset.glassReady
    })
    scene.setContent(backdrop)
    root.querySelectorAll<HTMLElement>('.lg-surface').forEach((panel) => {
      scene.addSurface(panel, {
        appearance,
        material: 'regular',
        radius: parseFloat(getComputedStyle(panel).borderTopLeftRadius),
        refraction: 18,
      })
    })
  } catch (error) {
    console.warn('玻璃材质初始化失败，已保留磨砂背景。', error)
  }
}, { flush: 'post' })
</script>

<template>
  <NConfigProvider
    :theme="preferences.dark ? darkTheme : null"
    :theme-overrides="theme"
    :locale="language === 'en' ? enUS : zhCN"
  >
    <div
      ref="workspace"
      class="workspace lg-scene"
      :class="{ 'is-dragging': dragging, 'is-browser': !desktop }"
      @dragover.prevent="dragging = !locked"
      @dragleave.self="dragging = false"
      @drop.prevent="onDrop"
    >
      <div class="lg-content" aria-hidden="true" />
      <header class="titlebar">
        <div class="titlebar-spacer" />
        <h1>
          {{ t('appName')
          }}<template v-if="language === 'zh-CN'"
            ><span>/</span><span class="wordmark">MINIFY FONT</span></template
          >
        </h1>
        <div class="titlebar-actions">
          <span class="privacy"
            ><NIcon :component="LockClosedOutline" :size="13" />{{ t('local') }}</span
          ><NTooltip
            ><template #trigger
              ><NButton
                quaternary
                circle
                size="small"
                class="settings-button"
                data-testid="settings-open"
                :aria-label="t('settings')"
                @click="showSettings = true"
                ><template #icon
                  ><NIcon :component="SettingsOutline" :size="18" /></template></NButton></template
            >{{ t('settings') }}</NTooltip
          >
        </div>
      </header>
      <main>
        <div v-if="!desktop" class="browser-notice">
          <span class="notice-dot" />{{ t('browserNotice') }}
        </div>
        <NAlert v-if="visibleError" type="error" closable class="error-alert" @close="clearError">{{
          visibleError
        }}</NAlert>
        <section
          class="source-bar glass lg-surface"
          :class="{ 'source-empty': !source }"
          :aria-label="t('source')"
        >
          <div class="source-icon">
            <NIcon :component="source ? DocumentTextOutline : CloudUploadOutline" :size="25" />
          </div>
          <div class="source-description">
            <strong class="source-name">{{ source?.name || t('startFont') }}</strong
            ><span v-if="!source" class="source-caption">{{ t('dragFont') }}</span>
          </div>
          <span v-if="source" class="file-size"
            >{{ formatBytes(source.size)
            }}<span class="file-format">{{ source.format.toUpperCase() }}</span></span
          >
          <NSelect
            v-if="systemFonts.length"
            class="system-fonts"
            filterable
            placement="bottom-end"
            :menu-props="fontMenuProps"
            :consistent-menu-width="false"
            :options="systemFonts"
            :value="null"
            :disabled="locked"
            :placeholder="t('systemFonts')"
            :aria-label="t('systemFonts')"
            @update:value="chooseFont"
          />
          <NButton
            :type="source ? 'default' : 'primary'"
            :secondary="!!source"
            :loading="importing"
            :disabled="running"
            class="import-button"
            @click="chooseFont()"
            ><template #icon><NIcon :component="source ? RefreshOutline : AddOutline" /></template
            >{{ t(source ? 'replaceFont' : 'importFont') }}</NButton
          ><span class="supported-formats">TTF / OTF / WOFF / WOFF2 / EOT / SVG</span>
        </section>
        <FontPreview
          :source="source"
          :can-inspect="!!desktop"
          :text="text"
          :mode="mode"
          :family="previewFamily"
          :note="previewNote"
          :importing="importing"
          :language="language"
          :t="t"
        />
        <section class="settings-panel glass lg-surface" :aria-label="t('processingSettings')">
          <div class="settings-column characters-column">
            <div class="section-heading">
              <h2>{{ t('characters') }}</h2>
              <span class="section-index">01</span>
            </div>
            <NRadioGroup
              v-model:value="mode"
              name="character-mode"
              :disabled="locked"
              size="small"
              class="mode-switch"
              :aria-label="t('mode')"
              ><NRadioButton
                v-for="item in modes"
                :key="item.value"
                :value="item.value"
                :data-testid="`mode-${item.value}`"
                @mouseenter="tipMode = item.value"
                @mouseleave="tipMode = null"
                @focusin="tipMode = item.value"
                @focusout="tipMode = null"
                @keydown.esc="tipMode = null"
              >
                <NTooltip
                  trigger="manual"
                  :show="!locked && tipMode === item.value"
                  :keep-alive-on-hover="false"
                >
                  <template #trigger>
                    <span class="mode-label">
                      <NIcon :component="item.icon" :size="15" /><span>{{ t(item.value) }}</span>
                    </span>
                  </template>
                  <ModeExplanation :mode="item.value" :t="t" />
                </NTooltip>
              </NRadioButton>
            </NRadioGroup>
            <template v-if="mode !== 'all'"
              ><NSelect
                v-if="mode === 'preset'"
                v-model:value="collection"
                :options="collectionOptions"
                :disabled="locked || !desktop"
                :loading="collectionLoading"
                size="small"
                :aria-label="t('preset')"
                class="collection-select"
              />
              <!-- 固定行数和内部滚动避免autosize引起ResizeObserver循环。 -->
              <NInput
                v-model:value="text"
                type="textarea"
                :disabled="locked"
                :placeholder="t(mode === 'preset' ? 'extraPlaceholder' : 'inputPlaceholder')"
                :rows="mode === 'preset' ? 2 : 3"
                :resizable="false"
                :aria-label="t('inputLabel')"
                class="character-input"
                data-testid="characters-input"
              />
              <div class="character-meta">
                <span>{{
                  mode === 'preset' && !desktop
                    ? t('collectionDesktop')
                    : t('deduplicated', { count: characterCount.toLocaleString(language) })
                }}</span
                ><NButton text type="primary" size="tiny" :disabled="locked" @click="chooseText"
                  ><template #icon><NIcon :component="DocumentTextOutline" /></template
                  >{{ t('importText') }}</NButton
                >
              </div>
              <p class="field-help">{{ t(currentModeHint) }}</p>
            </template>
            <div v-else class="all-glyphs-note">
              <NIcon :component="GridOutline" :size="26" /><strong>{{ t('allTitle') }}</strong>
              <p>{{ t('allHint') }}</p>
            </div>
          </div>
          <div class="settings-column formats-column">
            <div class="section-heading">
              <h2>{{ t('formats') }}</h2>
              <span class="section-index">02</span>
            </div>
            <NCheckboxGroup
              v-model:value="formats"
              :disabled="locked"
              class="format-list"
              :aria-label="t('formats')"
              ><NCheckbox
                v-for="item in formatOptions.slice(0, moreFormats ? 5 : 3)"
                :key="item.value"
                :value="item.value"
                ><span class="format-name">{{ item.value.toUpperCase() }}</span
                ><span class="format-description">{{ t(item.description) }}</span
                ><span v-if="item.value === 'woff2'" class="recommended">{{
                  t('recommended')
                }}</span></NCheckbox
              ></NCheckboxGroup
            ><NButton text size="tiny" class="more-formats" @click="moreFormats = !moreFormats"
              ><template #icon
                ><NIcon
                  :component="ChevronDownOutline"
                  :class="{ rotated: moreFormats }" /></template
              >{{ t(moreFormats ? 'lessFormats' : 'moreFormats') }}</NButton
            >
            <p v-if="moreFormats" class="field-help">{{ t('otfReadOnly') }}</p>
            <div class="advanced-link">
              <NButton text :disabled="locked" @click="showAdvanced = true"
                ><template #icon><NIcon :component="OptionsOutline" /></template>{{ t('advanced')
                }}<NIcon :component="ArrowForwardOutline" class="advanced-arrow"
              /></NButton>
            </div>
          </div>
          <div class="settings-column output-column">
            <div class="section-heading">
              <h2>{{ t('output') }}</h2>
              <span class="section-index">03</span>
            </div>
            <div class="directory-picker">
              <NInput
                :value="outputDir"
                readonly
                :placeholder="t('locationPlaceholder')"
                :aria-label="t('output')"
                :title="outputDir"
                :disabled="locked || !desktop"
              /><NButton
                :disabled="locked || !desktop"
                :aria-label="t('selectOutput')"
                :title="t('selectOutput')"
                @click="chooseOutput"
                ><template #icon><NIcon :component="FolderOpenOutline" :size="19" /></template
              ></NButton>
            </div>
            <div class="filename-row">
              <label for="output-basename">{{ t('filename') }}</label
              ><NInput
                v-model:value="basename"
                :disabled="locked"
                placeholder="font.min"
                :input-props="{ id: 'output-basename' }"
                size="small"
              /><span class="extension-label">{{ t('extension') }}</span>
            </div>
            <NTooltip trigger="hover"
              ><template #trigger
                ><div class="run-button-wrapper">
                  <NButton
                    type="primary"
                    size="large"
                    class="run-button"
                    :disabled="!canRun && !running"
                    :loading="running"
                    @click="runJob"
                    ><template #icon><NIcon :component="PlayOutline" /></template
                    >{{ t(running ? 'working' : mode === 'all' ? 'convert' : 'run') }}</NButton
                  >
                </div></template
              >{{ runHint }}</NTooltip
            >
            <div class="output-help">
              <NIcon :component="LockClosedOutline" :size="12" /><span>{{ t('outputHelp') }}</span>
            </div>
          </div>
        </section>
        <section v-if="result" class="results-panel glass" :aria-label="t('results')">
          <div class="results-heading">
            <div>
              <h2>
                {{
                  t(
                    successCount === result.files.length
                      ? 'completed'
                      : successCount
                        ? 'partial'
                        : 'failed',
                  )
                }}
              </h2>
              <p>
                {{
                  result.characterCount === null
                    ? t('keptAll')
                    : t('requested', { count: result.characterCount.toLocaleString(language) })
                }}
                · {{ t('original') }} {{ formatBytes(result.originalSize) }}
              </p>
            </div>
            <NButton v-if="successCount" @click="revealOutput"
              ><template #icon><NIcon :component="FolderOpenOutline" /></template
              >{{ t('openOutput') }}</NButton
            >
          </div>
          <div class="result-files">
            <div
              v-for="file in result.files"
              :key="file.format"
              class="result-file"
              :class="{ 'result-failed': !file.success }"
            >
              <NIcon
                :component="file.success ? CheckmarkCircleOutline : CloseOutline"
                :size="19"
              /><strong>{{ file.format.toUpperCase() }}</strong
              ><template v-if="file.success && file.size !== undefined"
                ><span>{{ formatBytes(file.size) }}</span
                ><span class="reduction">{{ reduction(file.size) }}</span></template
              ><span v-else class="file-error">{{
                translateError(file.error || '导出失败，请重试', language)
              }}</span>
            </div>
          </div>
          <NAlert v-if="result.missingCharacters.length" type="warning" class="missing-alert"
            ><strong>{{ t('missingResult', { count: result.missingCharacters.length }) }}</strong>
            <p class="missing-characters">{{ result.missingCharacters.join(' ') }}</p>
            {{ t('missingResultHelp') }}</NAlert
          >
        </section>
      </main>
      <footer class="statusbar glass lg-surface" aria-live="polite">
        <div class="status-copy">
          <span
            class="status-dot"
            :class="{ processing: locked, failed: !!visibleError }"
          /><span>{{ statusText }}</span>
        </div>
        <div v-if="running" class="task-progress">
          <NProgress
            type="line"
            :percentage="
              progress.total ? Math.round((progress.completed / progress.total) * 100) : 0
            "
            :show-indicator="false"
            :height="4"
          /><span>{{ progress.completed }} / {{ progress.total }}</span
          ><NButton size="tiny" :disabled="cancelling" @click="cancelJob">{{
            t(cancelling ? 'cancellingShort' : 'cancel')
          }}</NButton>
        </div>
        <span v-else class="status-engine">{{ t('powered') }}</span>
      </footer>
      <div v-if="dragging" class="drop-overlay">
        <NIcon :component="CloudUploadOutline" :size="52" /><strong>{{ t('drop') }}</strong
        ><span>{{ t('supported') }}</span>
      </div>
      <input
        ref="browserFontInput"
        class="visually-hidden"
        type="file"
        accept=".ttf,.otf,.woff,.woff2,.eot,.svg"
        tabindex="-1"
        aria-hidden="true"
        @change="onBrowserFont"
      /><input
        ref="browserTextInput"
        class="visually-hidden"
        type="file"
        accept=".txt,.md,.csv,.json,.html,.css,.js,.ts,.vue"
        tabindex="-1"
        aria-hidden="true"
        @change="onBrowserText"
      />
      <NDrawer v-model:show="showAdvanced" :width="430" placement="right"
        ><NDrawerContent :title="t('advanced')" closable
          ><p class="drawer-intro">{{ t('advancedIntro') }}</p>
          <div v-for="item in advancedOptions" :key="item.key" class="option-row">
            <div>
              <strong>{{ t(item.title) }}</strong>
              <p>{{ t(item.help) }}</p>
            </div>
            <NSwitch
              v-model:value="options[item.key]"
              :disabled="locked"
              :aria-label="t(item.title)"
            />
          </div>
          <label class="metadata-label">{{ t('metadata') }}</label
          ><NInput
            v-model:value="options.metadata"
            type="textarea"
            :disabled="locked"
            :placeholder="t('metadataPlaceholder')"
            :rows="3"
            :resizable="false"
            :aria-label="t('metadata')"
          />
          <p class="drawer-footnote">{{ t('advancedFootnote') }}</p>
          <template #footer
            ><NButton type="primary" @click="showAdvanced = false">{{
              t('done')
            }}</NButton></template
          ></NDrawerContent
        ></NDrawer
      >
      <NDrawer v-model:show="showSettings" :width="420" placement="right"
        ><NDrawerContent :title="t('settings')" closable
          ><section class="preference-section">
            <h3>{{ t('appearance') }}</h3>
            <NRadioGroup
              :value="preferences.theme"
              class="appearance-options"
              :aria-label="t('appearance')"
              @update:value="changeTheme"
              ><NRadioButton
                v-for="item in appearances"
                :key="item.value"
                :value="item.value"
                :data-testid="`theme-${item.value}`"
                ><NIcon :component="item.icon" :size="17" /><span>{{
                  t(item.value)
                }}</span></NRadioButton
              ></NRadioGroup
            >
            <p>{{ t('appearanceHelp') }}</p>
          </section>
          <section class="preference-section">
            <h3><NIcon :component="LanguageOutline" :size="17" />{{ t('language') }}</h3>
            <NSelect
              :value="preferences.language"
              :options="[
                { label: '简体中文', value: 'zh-CN' },
                { label: 'English', value: 'en' },
              ]"
              :aria-label="t('language')"
              data-testid="language-select"
              :node-props="(option) => ({ 'data-testid': `language-${option.value}` })"
              @update:value="changeLanguage"
            />
          </section>
          <p class="drawer-footnote">{{ t('preferencesHelp') }}</p>
          <p v-if="saving" class="preference-saving" role="status">{{ t('saving') }}</p>
          <template #footer
            ><NButton type="primary" data-testid="settings-close" @click="showSettings = false">{{
              t('done')
            }}</NButton></template
          ></NDrawerContent
        ></NDrawer
      >
    </div>
  </NConfigProvider>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NButton, NIcon, NInputNumber } from 'naive-ui'
import {
  AddOutline,
  ChevronBackOutline,
  ChevronForwardOutline,
  DocumentTextOutline,
  RemoveOutline,
} from '@vicons/ionicons5'
import type { CharacterMode, FontSource } from '../bridge'
import { translateError, type Language, type Translator } from '../i18n'

/** 预览只消费真实字体覆盖信息，不修改导出参数。 */
const props = defineProps<{
  /** 导入字体及实际字库。 */ source: FontSource | null
  /** 用户保留或追加的原始文本。 */ text: string
  /** 全量模式始终浏览真实字库。 */ mode: CharacterMode
  /** 真实FontFace的唯一字体族。 */ family: string
  /** 规范原始预览失败信息。 */ note: string
  /** 导入过程避免闪烁失败状态。 */ importing: boolean
  /** 当前语言用于即时翻译失败原因。 */ language: Language
  /** 桌面端可提供真实字库，浏览器回退不可验证字形。 */ canInspect: boolean
  /** 统一界面翻译函数。 */ t: Translator
}>()
/** 每页最多60个码点，既保留输入顺序和重复字，又限制大字库DOM数量。 */
const pageSize = 60
const page = ref(1)
const fontSize = ref<number | null>(120)
const specimen = ref<HTMLElement | null>(null)
/** 有文字时跟随输入；空白或全量模式浏览字体提供的真实字符。 */
const followsInput = computed(() => props.mode !== 'all' && props.text.trim().length > 0)
const characters = computed(() =>
  Array.from(followsInput.value ? props.text : props.source?.characters || '').filter(
    (character) => !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(character) || /[\n\r\t]/.test(character),
  ),
)
const coverage = computed(() => new Set(Array.from(props.source?.characters || '')))
const pageCount = computed(() => Math.max(1, Math.ceil(characters.value.length / pageSize)))
const currentCharacters = computed(() =>
  characters.value.slice((page.value - 1) * pageSize, page.value * pageSize),
)
/** 换行和制表符仅影响布局；其他缺字以U+编码占位，绝不显示系统回退字形。 */
const missing = computed(() =>
  followsInput.value && props.source
    ? [
        ...new Set(
          characters.value.filter(
            (char) => !/[\s\p{Cc}\p{Cf}\p{Cs}]/u.test(char) && !coverage.value.has(char),
          ),
        ),
      ]
    : [],
)
const verified = computed(() => !!props.source?.characters && !!props.family)
/** 文字、模式或字体变化重置分页，翻页后将预览内部滚动回起点。 */
watch([() => props.text, () => props.mode, () => props.source?.id], () => {
  page.value = 1
})
watch(page, () => {
  specimen.value?.scrollTo({ top: 0, left: 0 })
})
/** 调用 codePoint(character) 显示可访问的Unicode码点标识，支持补充平面。 */
function codePoint(character: string) {
  return `U+${character.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0')}`
}
/** 调用 isMissing(character) 判断可显示字符是否确实存在于原字体。 */
function isMissing(character: string) {
  return !/[\s\p{Cc}\p{Cf}\p{Cs}]/u.test(character) && !coverage.value.has(character)
}
/** 字号控制在24—180px之间，长文本通过自然换行和局部滚动阅读。 */
function changeSize(delta: number) {
  fontSize.value = Math.max(24, Math.min(180, (fontSize.value || 120) + delta))
}
</script>

<template>
  <section class="preview-panel glass" data-testid="font-preview" :aria-label="t('preview')">
    <div class="panel-toolbar">
      <div class="section-heading">
        <h2>{{ t('preview') }}</h2>
        <span v-if="source" class="eyebrow">{{
          t(followsInput ? 'previewInput' : 'previewLibrary')
        }}</span>
      </div>
      <div class="size-control">
        <span class="control-caption">{{ t('fontSize') }}</span
        ><NButton
          quaternary
          circle
          size="small"
          :aria-label="t('smaller')"
          :disabled="!source || (fontSize || 120) <= 24"
          @click="changeSize(-8)"
          ><template #icon><NIcon :component="RemoveOutline" /></template></NButton
        ><NInputNumber
          v-model:value="fontSize"
          :min="24"
          :max="180"
          :show-button="false"
          :disabled="!source"
          :aria-label="t('fontSize')"
          size="small"
        /><NButton
          quaternary
          circle
          size="small"
          :aria-label="t('larger')"
          :disabled="!source || (fontSize || 120) >= 180"
          @click="changeSize(8)"
          ><template #icon><NIcon :component="AddOutline" /></template
        ></NButton>
      </div>
    </div>
    <div
      ref="specimen"
      class="specimen"
      :class="{ 'specimen-empty': !source || !verified }"
      :tabindex="source && verified ? 0 : undefined"
      :aria-label="t('preview')"
    >
      <div v-if="source && verified" class="specimen-guides" aria-hidden="true" />
      <div v-if="!source" class="preview-empty-state">
        <svg class="glyph-mark" viewBox="0 0 160 94" aria-hidden="true">
          <path d="M0 14H160M0 78H160M48 4V90M112 4V90" stroke="currentColor" stroke-opacity=".24" stroke-dasharray="3 3" />
          <path fill="currentColor" fill-rule="evenodd" d="M48 78v-3q7 0 10-8l21-53h5l23 55q2 6 9 6v3H87v-3q10 0 7-7l-4-10H67l-4 11q-2 6 8 6v3ZM69 54h19L78 29Z"/>
          <g stroke="currentColor" fill="var(--surface-solid)">
            <path d="M33 78H127M55 14H108" />
            <circle cx="33" cy="78" r="2"/><circle cx="127" cy="78" r="2"/>
            <rect x="45" y="75" width="6" height="6"/><rect x="109" y="75" width="6" height="6"/>
            <rect x="78" y="11" width="6" height="6"/>
          </g>
        </svg><strong>{{
          t('emptyPreview')
        }}</strong>
        <p>{{ t('supported') }}</p>
      </div>
      <div v-else-if="importing" class="preview-empty-state">
        <p>{{ t('reading') }}</p>
      </div>
      <div v-else-if="!verified" class="preview-empty-state">
        <NIcon :component="DocumentTextOutline" :size="34" /><strong>{{
          t(
            note || !family
              ? 'previewUnavailable'
              : canInspect
                ? 'noCharacters'
                : 'coverageUnavailable',
          )
        }}</strong>
        <p v-if="note">{{ translateError(note, language) }}</p>
      </div>
      <div v-else-if="!characters.length" class="preview-empty-state">
        <p>{{ t('noCharacters') }}</p>
      </div>
      <div
        v-else
        class="specimen-content"
        data-testid="preview-characters"
        :style="{ fontFamily: family, fontSize: `${fontSize || 120}px` }"
      >
        <span
          v-for="(character, index) in currentCharacters"
          :key="`${page}-${index}`"
          :class="isMissing(character) ? 'missing-glyph' : 'font-glyph'"
          :title="
            isMissing(character)
              ? t('missingGlyph', { code: codePoint(character) })
              : codePoint(character)
          "
          :aria-label="
            isMissing(character) ? t('missingGlyph', { code: codePoint(character) }) : undefined
          "
          >{{ isMissing(character) ? codePoint(character) : character }}</span
        >
      </div>
    </div>
    <div v-if="source && verified && missing.length" class="preview-missing" role="status">
      {{ t('missingPreview', { count: missing.length }) }}
    </div>
    <div class="preview-footer">
      <div class="preview-message">
        <template v-if="source && verified"
          ><strong>{{
            t(followsInput ? 'inputCount' : 'libraryCount', {
              count: characters.length.toLocaleString(language),
            })
          }}</strong
          ><span>{{ t('previewNote') }}</span></template
        ><span v-else>{{ t('emptyPreviewHelp') }}</span>
      </div>
      <nav
        v-if="source && verified"
        class="preview-pagination"
        data-testid="preview-pagination"
        :aria-label="t('previewLibrary')"
      >
        <NButton
          quaternary
          circle
          size="small"
          :disabled="page === 1"
          :aria-label="t('previous')"
          data-testid="preview-previous"
          @click="page--"
          ><template #icon><NIcon :component="ChevronBackOutline" /></template></NButton
        ><span>{{ t('page', { page, total: pageCount }) }}</span
        ><NButton
          quaternary
          circle
          size="small"
          :disabled="page === pageCount"
          :aria-label="t('next')"
          data-testid="preview-next"
          @click="page++"
          ><template #icon><NIcon :component="ChevronForwardOutline" /></template
        ></NButton>
      </nav>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { CharacterMode } from '../bridge'
import type { Translator } from '../i18n'

/** 浮层只读当前按钮的说明和示例，不改变选中状态。 */
defineProps<{
  /** 触发提示的模式。 */
  mode: CharacterMode
  /** 当前语言的翻译函数。 */
  t: Translator
}>()
</script>

<template>
  <div class="mode-tip" role="tooltip" :data-testid="`mode-tip-${mode}`">
    <strong>{{ t(`${mode}Hint`) }}</strong>
    <p>{{ t(`${mode}Example`) }} → {{ t(`${mode}Result`) }}</p>
  </div>
</template>

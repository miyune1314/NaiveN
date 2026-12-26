<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { NAlert } from 'naive-ui/es/alert'
import { NButton } from 'naive-ui/es/button'
import { useThemeVars } from 'naive-ui/es/composables'
import { NDrawer, NDrawerContent } from 'naive-ui/es/drawer'
import { NIcon } from 'naive-ui/es/icon'
import { NSpin } from 'naive-ui/es/spin'
import {
  CheckmarkOutline,
  CloseOutline,
  CopyOutline,
  DownloadOutline,
} from '@vicons/ionicons5'

import { generateVueSfc } from './vue'
import { collectGeneratorHooks } from '../core/plugin'
import { componentRegistry } from '../core/registry'
import type { PageSchema } from '../core/types'

const themeVars = useThemeVars()

const props = defineProps<{
  page: PageSchema
  show: boolean
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
}>()

const code = ref('')
const errorMessage = ref<string | null>(null)
const isGenerating = ref(false)
const copyState = ref<'idle' | 'copied' | 'error'>('idle')
let generationRequestId = 0
let copyResetTimer: ReturnType<typeof setTimeout> | undefined

const copyTitle = computed(() => {
  if (copyState.value === 'copied') {
    return 'Code copied'
  }

  if (copyState.value === 'error') {
    return 'Copy failed'
  }

  return 'Copy Vue SFC'
})

async function refreshCode(): Promise<void> {
  const requestId = ++generationRequestId
  isGenerating.value = true
  errorMessage.value = null

  try {
    const generatedCode = await generateVueSfc(props.page, {
      plugins: collectGeneratorHooks(),
      componentImport: (name) => {
        const metadata = componentRegistry.getComponent(name)
        return metadata?.importSource
          ? { source: metadata.importSource, kind: metadata.importKind }
          : undefined
      },
      componentTagName: (name) => componentRegistry.getComponent(name)?.tagName ?? '',
    })

    if (requestId === generationRequestId) {
      code.value = generatedCode
    }
  } catch (error) {
    if (requestId === generationRequestId) {
      errorMessage.value =
        error instanceof Error ? error.message : 'Unable to generate Vue SFC code.'
      code.value = ''
    }
  } finally {
    if (requestId === generationRequestId) {
      isGenerating.value = false
    }
  }
}

function resetCopyState(): void {
  copyState.value = 'idle'
  copyResetTimer = undefined
}

function scheduleCopyStateReset(): void {
  if (copyResetTimer) {
    clearTimeout(copyResetTimer)
  }

  copyResetTimer = setTimeout(resetCopyState, 1800)
}

async function copyCode(): Promise<void> {
  if (!code.value || !navigator.clipboard) {
    copyState.value = 'error'
    scheduleCopyStateReset()
    return
  }

  try {
    await navigator.clipboard.writeText(code.value)
    copyState.value = 'copied'
  } catch {
    copyState.value = 'error'
  }

  scheduleCopyStateReset()
}

function downloadCode(): void {
  if (!code.value) {
    return
  }

  const fileName =
    props.page.name
      .trim()
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'naiven-page'
  const blob = new Blob([code.value], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = `${fileName}.vue`
  link.click()
  URL.revokeObjectURL(url)
}

watch(
  () => props.page,
  () => {
    if (props.show) {
      void refreshCode()
    }
  },
  { deep: true },
)

watch(
  () => props.show,
  (show) => {
    if (show) {
      void refreshCode()
    }
  },
  // The drawer is mounted lazily with show already true, so the first
  // generation must run immediately instead of waiting for a change.
  { immediate: true },
)

onBeforeUnmount(() => {
  if (copyResetTimer) {
    clearTimeout(copyResetTimer)
  }
})
</script>

<template>
  <NDrawer
    :show="show"
    placement="right"
    width="min(760px, 92vw)"
    resizable
    :auto-focus="false"
    @update:show="emit('update:show', $event)"
  >
    <NDrawerContent :native-scrollbar="false" title="Vue SFC">
      <div class="code-preview">
        <div class="code-toolbar">
          <span class="code-status" :style="{ color: themeVars.textColor3 }">
            {{ isGenerating ? 'Generating…' : 'Generated from the current page schema' }}
          </span>
          <div class="code-actions">
            <NButton
              size="small"
              :disabled="!code || isGenerating"
              :aria-label="copyTitle"
              :title="copyTitle"
              @click="copyCode"
            >
              <template #icon>
                <NIcon aria-hidden="true">
                  <CheckmarkOutline v-if="copyState === 'copied'" />
                  <CloseOutline v-else-if="copyState === 'error'" />
                  <CopyOutline v-else />
                </NIcon>
              </template>
              {{ copyState === 'copied' ? 'Copied' : 'Copy' }}
            </NButton>
            <NButton
              size="small"
              :disabled="!code || isGenerating"
              aria-label="Download Vue SFC"
              title="Download Vue SFC"
              @click="downloadCode"
            >
              <template #icon>
                <NIcon aria-hidden="true"><DownloadOutline /></NIcon>
              </template>
              Download
            </NButton>
          </div>
        </div>

        <NAlert v-if="errorMessage" type="error" :show-icon="false">
          {{ errorMessage }}
        </NAlert>

        <div
          v-else
          class="code-block"
          :style="{
            backgroundColor: themeVars.codeColor,
            borderColor: themeVars.dividerColor,
            borderRadius: themeVars.borderRadius,
            color: themeVars.textColor1,
            fontFamily: themeVars.fontFamilyMono,
          }"
        >
          <div v-if="isGenerating && !code" class="code-loading">
            <NSpin size="small" />
          </div>
          <pre v-else class="code-text"><code>{{ code }}</code></pre>
        </div>
      </div>
    </NDrawerContent>
  </NDrawer>
</template>

<style scoped>
.code-preview {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: calc(100dvh - 132px);
}

.code-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.code-status {
  font-size: 13px;
}

.code-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

@media (max-width: 640px) {
  .code-status {
    display: none;
  }

  .code-toolbar {
    justify-content: flex-end;
  }
}

.code-block {
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid;
}

.code-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
}

.code-text {
  margin: 0;
  min-height: 100%;
  padding: 16px;
  font: inherit;
  font-size: 12px;
  line-height: 1.7;
  white-space: pre;
}
</style>

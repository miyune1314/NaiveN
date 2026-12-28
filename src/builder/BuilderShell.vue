<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type CSSProperties,
} from 'vue'
import { useMediaQuery, useWindowSize } from '@vueuse/core'
import { NButton } from 'naive-ui/es/button'
import { useThemeVars } from 'naive-ui/es/composables'
import { NDivider } from 'naive-ui/es/divider'
import { NIcon } from 'naive-ui/es/icon'
import { NLayout, NLayoutContent, NLayoutHeader, NLayoutSider } from 'naive-ui/es/layout'
import { NSpace } from 'naive-ui/es/space'
import {
  ArrowRedo,
  ArrowUndo,
  CodeSlashOutline,
  CopyOutline,
  LayersOutline,
  MoonOutline,
  OptionsOutline,
  SunnyOutline,
  TrashOutline,
} from '@vicons/ionicons5'

import ComponentPanel from './ComponentPanel.vue'
import Canvas from './Canvas.vue'
import PropertyPanel from '../property/PropertyPanel.vue'
import { useBuilderStore } from '../stores/builder'

const CodePreview = defineAsyncComponent(() => import('../generator/CodePreview.vue'))

const props = defineProps<{
  isDark: boolean
}>()

const emit = defineEmits<{
  'toggle-theme': []
}>()

const store = useBuilderStore()
const themeVars = useThemeVars()

/*
 * Expose the Naive theme as CSS variables so the hand-written chrome
 * (palette rows, canvas sheet, selection outline) uses the same tokens
 * as the Naive components instead of its own palette.
 */
const shellStyle = computed<CSSProperties>(() => {
  const vars = themeVars.value

  return {
    '--naiven-body': vars.bodyColor,
    '--naiven-card': vars.cardColor,
    '--naiven-border': vars.borderColor,
    '--naiven-divider': vars.dividerColor,
    '--naiven-text-1': vars.textColor1,
    '--naiven-text-2': vars.textColor2,
    '--naiven-text-3': vars.textColor3,
    '--naiven-primary': vars.primaryColor,
    '--naiven-primary-hover': vars.primaryColorHover,
    '--naiven-hover': vars.hoverColor,
    '--naiven-pressed': vars.pressedColor,
    '--naiven-action': vars.actionColor,
    '--naiven-code': vars.codeColor,
    '--naiven-error': vars.errorColor,
    '--naiven-radius': vars.borderRadius,
    '--naiven-radius-small': vars.borderRadiusSmall,
    '--naiven-font-mono': vars.fontFamilyMono,
  } as CSSProperties
})

const showCodePreview = ref(false)
const hasOpenedCodePreview = ref(false)
const isDesktopLayout = useMediaQuery('(min-width: 1024px)')
const isLibraryOpen = ref(true)
const isInspectorOpen = ref(isDesktopLayout.value)
const isPanelOverlayVisible = computed(
  () => !isDesktopLayout.value && (isLibraryOpen.value || isInspectorOpen.value),
)
const siderPosition = computed(() => (isDesktopLayout.value ? 'static' : 'absolute'))
const { width: windowWidth } = useWindowSize()
// On narrow screens the floating siders keep a strip of canvas visible
// so the overlay close target stays reachable.
const libraryWidth = computed(() =>
  isDesktopLayout.value ? 272 : Math.min(272, windowWidth.value - 56),
)
const inspectorWidth = computed(() =>
  isDesktopLayout.value ? 304 : Math.min(304, windowWidth.value - 56),
)

function openCodePreview(): void {
  hasOpenedCodePreview.value = true
  showCodePreview.value = true
}

function selectNode(id: string): void {
  store.selectNode(id)
}

function addComponent(type: string): void {
  store.addComponent(type)

  if (!isDesktopLayout.value) {
    isLibraryOpen.value = false
    isInspectorOpen.value = true
  }
}

function toggleLibrary(): void {
  isLibraryOpen.value = !isLibraryOpen.value

  if (isLibraryOpen.value && !isDesktopLayout.value) {
    isInspectorOpen.value = false
  }
}

function toggleInspector(): void {
  isInspectorOpen.value = !isInspectorOpen.value

  if (isInspectorOpen.value && !isDesktopLayout.value) {
    isLibraryOpen.value = false
  }
}

function closePanelOverlay(): void {
  if (!isDesktopLayout.value) {
    isLibraryOpen.value = false
    isInspectorOpen.value = false
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.closest('.monaco-editor') !== null
  )
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    closePanelOverlay()
    return
  }

  // Leave typing (inspector fields, Monaco) and its own undo alone.
  if (isEditableTarget(event.target)) {
    return
  }

  const mod = event.metaKey || event.ctrlKey
  const key = event.key.toLowerCase()

  if (mod && key === 'z' && !event.shiftKey) {
    event.preventDefault()
    store.undo()
  } else if (mod && (key === 'y' || (key === 'z' && event.shiftKey))) {
    event.preventDefault()
    store.redo()
  } else if (mod && key === 'd') {
    event.preventDefault()
    store.duplicateSelectedNode()
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    store.removeSelectedNode()
  }
}

onMounted(() => {
  if (!isDesktopLayout.value) {
    isInspectorOpen.value = false
  }

  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})

watch(isDesktopLayout, (isDesktop) => {
  if (!isDesktop) {
    isInspectorOpen.value = false
  }
})
</script>

<template>
  <NLayout
    class="shell"
    :style="shellStyle"
    content-style="display: flex; flex-direction: column; height: 100%;"
  >
    <NLayoutHeader bordered class="topbar">
      <div class="brand">
        <svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="1" y="2" width="5.5" height="20" />
          <polygon points="6.5,2 17.5,22 12,22 1,2" opacity="0.55" />
          <rect x="17.5" y="2" width="5.5" height="20" />
        </svg>
        <span class="brand-name">NaiveN</span>
        <NDivider vertical class="brand-divider" />
        <span class="page-name" :title="store.page.value.name">
          {{ store.page.value.name }}
        </span>
      </div>

      <NSpace class="actions" :size="4" align="center" :wrap-item="false">
        <NButton
          quaternary
          :aria-label="props.isDark ? 'Switch to light theme' : 'Switch to dark theme'"
          :title="props.isDark ? 'Switch to light theme' : 'Switch to dark theme'"
          @click="emit('toggle-theme')"
        >
          <template #icon>
            <NIcon size="18" aria-hidden="true">
              <SunnyOutline v-if="props.isDark" />
              <MoonOutline v-else />
            </NIcon>
          </template>
        </NButton>
        <NDivider vertical />
        <NButton
          quaternary
          :aria-label="isLibraryOpen ? 'Hide component library' : 'Show component library'"
          :title="isLibraryOpen ? 'Hide component library' : 'Show component library'"
          @click="toggleLibrary"
        >
          <template #icon>
            <NIcon size="18" aria-hidden="true"><LayersOutline /></NIcon>
          </template>
        </NButton>
        <NButton
          quaternary
          :aria-label="isInspectorOpen ? 'Hide inspector' : 'Show inspector'"
          :title="isInspectorOpen ? 'Hide inspector' : 'Show inspector'"
          @click="toggleInspector"
        >
          <template #icon>
            <NIcon size="18" aria-hidden="true"><OptionsOutline /></NIcon>
          </template>
        </NButton>
        <template v-if="isDesktopLayout">
          <NDivider vertical />
          <NButton
            quaternary
            :disabled="!store.canUndo.value"
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            @click="store.undo"
          >
            <template #icon>
              <NIcon size="18" aria-hidden="true"><ArrowUndo /></NIcon>
            </template>
          </NButton>
          <NButton
            quaternary
            :disabled="!store.canRedo.value"
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
            @click="store.redo"
          >
            <template #icon>
              <NIcon size="18" aria-hidden="true"><ArrowRedo /></NIcon>
            </template>
          </NButton>
        </template>
        <NDivider vertical />
        <NButton
          quaternary
          :disabled="!store.selectedNode.value"
          aria-label="Duplicate selected component"
          title="Duplicate selected component (Ctrl+D)"
          @click="store.duplicateSelectedNode"
        >
          <template #icon>
            <NIcon size="18" aria-hidden="true"><CopyOutline /></NIcon>
          </template>
        </NButton>
        <NButton
          quaternary
          :disabled="!store.selectedNode.value"
          aria-label="Delete selected component"
          title="Delete selected component (Delete)"
          @click="store.removeSelectedNode"
        >
          <template #icon>
            <NIcon size="18" aria-hidden="true"><TrashOutline /></NIcon>
          </template>
        </NButton>
        <NButton type="primary" @click="openCodePreview">
          <template #icon>
            <NIcon aria-hidden="true"><CodeSlashOutline /></NIcon>
          </template>
          <span class="code-button-label">Code</span>
        </NButton>
      </NSpace>
    </NLayoutHeader>

    <div class="body">
      <NLayout has-sider class="body-layout">
        <NLayoutSider
          bordered
          class="sider"
          :position="siderPosition"
          :width="libraryWidth"
          :collapsed="!isLibraryOpen"
          :collapsed-width="0"
          collapse-mode="width"
          content-style="height: 100%; overflow: hidden;"
        >
          <ComponentPanel @add="addComponent" @close="isLibraryOpen = false" />
        </NLayoutSider>

        <NLayout has-sider sider-placement="right" class="body-layout">
          <NLayoutContent class="canvas-area">
            <Canvas
              @select="selectNode"
              @toggle-library="toggleLibrary"
              @toggle-inspector="toggleInspector"
            />
          </NLayoutContent>

          <NLayoutSider
            bordered
            class="sider sider-right"
            :position="siderPosition"
            :width="inspectorWidth"
            :collapsed="!isInspectorOpen"
            :collapsed-width="0"
            collapse-mode="width"
            :native-scrollbar="false"
            content-style="height: 100%;"
          >
            <PropertyPanel @close="isInspectorOpen = false" />
          </NLayoutSider>
        </NLayout>
      </NLayout>

      <button
        v-if="isPanelOverlayVisible"
        class="panel-overlay"
        type="button"
        aria-label="Close side panel"
        @click="closePanelOverlay"
      />
    </div>

    <CodePreview
      v-if="hasOpenedCodePreview"
      v-model:show="showCodePreview"
      :page="store.page.value"
    />
  </NLayout>
</template>

<style scoped>
.shell {
  height: 100dvh;
  overflow: hidden;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 64px;
  padding: 0 20px;
  flex-shrink: 0;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.brand-mark {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  fill: var(--naiven-primary);
}

.brand-name {
  font-size: 18px;
  font-weight: 500;
  color: var(--naiven-text-1);
  white-space: nowrap;
}

.page-name {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  color: var(--naiven-text-2);
}

.actions {
  flex-shrink: 0;
}

.body {
  position: relative;
  flex: 1;
  min-height: 0;
}

.body-layout {
  height: 100%;
}

.canvas-area {
  min-width: 0;
}

.sider {
  height: 100%;
}

.panel-overlay {
  position: absolute;
  inset: 0;
  z-index: 20;
  border: 0;
  padding: 0;
  background: rgb(0 0 0 / 0.3);
}

@media (max-width: 1023px) {
  .topbar {
    padding: 0 max(12px, env(safe-area-inset-right)) 0 max(12px, env(safe-area-inset-left));
  }

  .brand-divider,
  .page-name {
    display: none;
  }

  /* Siders float over the canvas instead of squeezing it. */
  .sider {
    z-index: 30;
  }

  /* Naive anchors absolute siders to the left; the inspector goes right. */
  .sider-right {
    left: auto;
    right: 0;
  }
}

@media (max-width: 640px) {
  .topbar {
    gap: 8px;
  }

  .brand {
    gap: 8px;
  }

  /* Mark only on phones, like the Naive docs header, so the action
     buttons never overlap the brand. */
  .brand-name {
    display: none;
  }

  .topbar :deep(.n-button) {
    padding-left: 8px;
    padding-right: 8px;
  }

  .code-button-label {
    display: none;
  }
}
</style>

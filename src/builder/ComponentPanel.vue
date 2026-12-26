<script setup lang="ts">
import { computed, h, onBeforeUnmount, ref } from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import { ChevronBackOutline, SearchOutline } from '@vicons/ionicons5'
import { NButton } from 'naive-ui/es/button'
import { NEmpty } from 'naive-ui/es/empty'
import { NIcon } from 'naive-ui/es/icon'
import { NInput } from 'naive-ui/es/input'
import { NMenu, type MenuOption } from 'naive-ui/es/menu'
import { NScrollbar } from 'naive-ui/es/scrollbar'
import { NTag } from 'naive-ui/es/tag'

import { componentRegistry } from '../core/registry'
import type { ComponentPaletteItem, SchemaNode } from '../core/types'

const emit = defineEmits<{
  add: [type: string]
  close: []
}>()

const searchQuery = ref('')
const showAllComponents = ref(false)
const suppressNextClick = ref(false)
let clickResetTimer: ReturnType<typeof setTimeout> | undefined
const paletteItems = computed<ComponentPaletteItem[]>(() => {
  const query = searchQuery.value.trim().toLowerCase()
  const items = componentRegistry.listPaletteItems()

  if (!query) {
    return items
  }

  return items.filter((item) =>
    [item.type, item.label, item.description].some((value) =>
      value.toLowerCase().includes(query),
    ),
  )
})
const componentCount = computed(() => componentRegistry.listComponents().length)
const hasSearchQuery = computed(() => Boolean(searchQuery.value.trim()))
const featuredItems = computed(() => paletteItems.value.filter((item) => item.configured))
const featuredCount = computed(
  () => componentRegistry.listPaletteItems().filter((item) => item.configured).length,
)
const visiblePaletteItems = computed<ComponentPaletteItem[]>({
  get: () => {
    if (hasSearchQuery.value || showAllComponents.value) {
      return paletteItems.value
    }

    return featuredItems.value
  },
  set: () => {},
})
const paletteSectionTitle = computed(() =>
  hasSearchQuery.value
    ? `Search results (${visiblePaletteItems.value.length})`
    : showAllComponents.value
      ? `All components (${componentCount.value})`
      : `Starter blocks (${featuredItems.value.length})`,
)

const menuValue = computed(() =>
  hasSearchQuery.value ? null : showAllComponents.value ? 'all' : 'starter',
)
const menuOptions = computed<MenuOption[]>(() => [
  {
    key: 'starter',
    label: 'Starter blocks',
    extra: () => h('span', { class: 'menu-count' }, String(featuredCount.value)),
  },
  {
    key: 'all',
    label: 'All components',
    extra: () => h('span', { class: 'menu-count' }, String(componentCount.value)),
  },
])

function handleMenuUpdate(key: string): void {
  showAllComponents.value = key === 'all'
}

function clonePaletteItem(item: ComponentPaletteItem): SchemaNode {
  return componentRegistry.createNode(item.type)
}

function handleDragStart(): void {
  suppressNextClick.value = true

  if (clickResetTimer) {
    clearTimeout(clickResetTimer)
    clickResetTimer = undefined
  }
}

function handleDragEnd(): void {
  clickResetTimer = setTimeout(() => {
    suppressNextClick.value = false
    clickResetTimer = undefined
  })
}

function handleItemClick(type: string): void {
  if (suppressNextClick.value) {
    return
  }

  emit('add', type)
}

onBeforeUnmount(() => {
  if (clickResetTimer) {
    clearTimeout(clickResetTimer)
  }
})
</script>

<template>
  <aside class="panel">
    <header class="panel-header">
      <div class="panel-title-row">
        <h2 class="panel-title">Components</h2>
        <NButton
          quaternary
          size="small"
          aria-label="Hide component library"
          title="Hide component library"
          @click="emit('close')"
        >
          <template #icon>
            <NIcon aria-hidden="true"><ChevronBackOutline /></NIcon>
          </template>
        </NButton>
      </div>
      <p class="panel-description">
        {{ componentCount }} Naive UI components. Click to add, or drag onto the canvas.
      </p>
      <NInput
        v-model:value="searchQuery"
        clearable
        placeholder="Search components"
        aria-label="Search components"
      >
        <template #prefix>
          <NIcon aria-hidden="true"><SearchOutline /></NIcon>
        </template>
      </NInput>
    </header>

    <NMenu
      class="panel-menu"
      :value="menuValue"
      :options="menuOptions"
      :root-indent="20"
      :indent="20"
      @update:value="handleMenuUpdate"
    />

    <NScrollbar class="panel-scroll">
      <div class="panel-list">
        <p class="section-title">{{ paletteSectionTitle }}</p>

        <VueDraggable
          v-model="visiblePaletteItems"
          class="palette"
          :group="{ name: 'naiven-components', pull: 'clone', put: false }"
          :sort="false"
          :clone="clonePaletteItem"
          item-key="type"
          ghost-class="sortable-ghost"
          :delay="120"
          :delay-on-touch-only="true"
          :touch-start-threshold="4"
          @start="handleDragStart"
          @end="handleDragEnd"
        >
          <button
            v-for="item in visiblePaletteItems"
            :key="item.type"
            type="button"
            class="palette-item"
            :title="item.description"
            @click="handleItemClick(item.type)"
          >
            <span class="palette-item-main">
              <span class="palette-item-label">{{ item.label }}</span>
              <span class="palette-item-type">{{ item.type }}</span>
            </span>
            <NTag v-if="item.source === 'plugin'" size="small" :bordered="false" type="info">plugin</NTag>
            <NTag v-else-if="item.configured" size="small" :bordered="false">preset</NTag>
          </button>
        </VueDraggable>

        <NEmpty
          v-if="visiblePaletteItems.length === 0"
          class="palette-empty"
          description="No components match that search."
        />
      </div>
    </NScrollbar>
  </aside>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--naiven-card);
}

.panel-header {
  padding: 20px 20px 12px;
}

.panel-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.panel-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  color: var(--naiven-text-1);
}

.panel-description {
  margin: 6px 0 14px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--naiven-text-3);
}

.panel-menu {
  flex-shrink: 0;
}

:deep(.menu-count) {
  font-size: 12px;
  color: var(--naiven-text-3);
}

.panel-scroll {
  flex: 1;
  min-height: 0;
}

.panel-list {
  padding: 8px 12px 20px;
}

.section-title {
  margin: 0;
  padding: 8px;
  font-size: 12px;
  color: var(--naiven-text-3);
}

.palette {
  display: flex;
  flex-direction: column;
}

.palette-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px;
  border: 0;
  border-radius: var(--naiven-radius);
  background: transparent;
  text-align: left;
  transition: background-color 0.2s;
}

.palette-item:hover {
  background: var(--naiven-hover);
}

.palette-item-main {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.palette-item-label {
  font-size: 14px;
  line-height: 1.5;
  color: var(--naiven-text-1);
}

.palette-item-type {
  font-family: var(--naiven-font-mono);
  font-size: 12px;
  line-height: 1.5;
  color: var(--naiven-text-3);
}

.palette-empty {
  padding: 32px 0;
}

@media (pointer: coarse) {
  .palette-item {
    padding-top: 12px;
    padding-bottom: 12px;
  }
}
</style>

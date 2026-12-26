<script setup lang="ts">
import { computed } from 'vue'
import { VueDraggable, type DraggableEvent } from 'vue-draggable-plus'
import { LayersOutline, OptionsOutline } from '@vicons/ionicons5'
import { NBreadcrumb, NBreadcrumbItem } from 'naive-ui/es/breadcrumb'
import { NButton } from 'naive-ui/es/button'
import { NCard } from 'naive-ui/es/card'
import { NEmpty } from 'naive-ui/es/empty'
import { NIcon } from 'naive-ui/es/icon'
import { NScrollbar } from 'naive-ui/es/scrollbar'

import type { SchemaNode, SchemaStyle } from '../core/types'
import ComponentRenderer from '../renderer/ComponentRenderer.vue'
import { useBuilderStore } from '../stores/builder'

const emit = defineEmits<{
  select: [id: string]
  'toggle-library': []
  'toggle-inspector': []
}>()

const store = useBuilderStore()
const rootNodes = computed<SchemaNode[]>({
  get: () => store.rootNodes.value,
  set: (nodes) => store.replaceRootNodes(nodes),
})

function handleSelect(id: string): void {
  emit('select', id)
}

function handleAdd(event: DraggableEvent<SchemaNode>): void {
  const node =
    event.clonedData ??
    (event.newIndex === undefined ? undefined : rootNodes.value[event.newIndex])
  if (node) {
    emit('select', node.id)
  }
}

function handleResize(id: string, style: SchemaStyle): void {
  store.updateNodeStyle(id, style)
}
</script>

<template>
  <section class="canvas">
    <header class="canvas-toolbar">
      <div class="canvas-toolbar-group">
        <NButton
          quaternary
          size="small"
          aria-label="Toggle component library"
          title="Toggle component library"
          @click="emit('toggle-library')"
        >
          <template #icon>
            <NIcon aria-hidden="true"><LayersOutline /></NIcon>
          </template>
        </NButton>
        <NBreadcrumb>
          <NBreadcrumbItem>Workspace</NBreadcrumbItem>
          <NBreadcrumbItem>{{ store.page.value.name }}</NBreadcrumbItem>
        </NBreadcrumb>
        <span class="root-count">
          {{ rootNodes.length }} root{{ rootNodes.length === 1 ? '' : 's' }}
        </span>
      </div>

      <div class="canvas-toolbar-group">
        <span class="canvas-size">1280 × 720</span>
        <NButton
          quaternary
          size="small"
          aria-label="Toggle inspector"
          title="Toggle inspector"
          @click="emit('toggle-inspector')"
        >
          <template #icon>
            <NIcon aria-hidden="true"><OptionsOutline /></NIcon>
          </template>
        </NButton>
      </div>
    </header>

    <NScrollbar class="canvas-scroll">
      <div class="canvas-inner">
        <div class="canvas-meta">
          <span>Page</span>
          <span class="canvas-hint">Drag to arrange</span>
        </div>

        <NCard class="sheet" content-style="padding: 0;">
          <VueDraggable
            v-model="rootNodes"
            class="sheet-body"
            :group="{ name: 'naiven-components', pull: true, put: true }"
            :animation="160"
            :delay="120"
            :delay-on-touch-only="true"
            :touch-start-threshold="4"
            ghost-class="sortable-ghost"
            @add="handleAdd"
          >
            <div
              v-for="node in rootNodes"
              :key="node.id"
              class="sheet-node"
              @click.stop="handleSelect(node.id)"
            >
              <ComponentRenderer
                :node="node"
                :selected-id="store.selectedNodeId.value"
                @select="handleSelect"
                @resize="handleResize"
              />
            </div>

            <div v-if="rootNodes.length === 0" class="sheet-empty">
              <NEmpty description="Drag a component from the library, then shape it in the inspector." />
            </div>
          </VueDraggable>
        </NCard>
      </div>
    </NScrollbar>
  </section>
</template>

<style scoped>
.canvas {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--naiven-body);
}

.canvas-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: 48px;
  padding: 0 12px;
  flex-shrink: 0;
  border-bottom: 1px solid var(--naiven-divider);
  background: var(--naiven-card);
}

.canvas-toolbar-group {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.root-count,
.canvas-size {
  font-size: 12px;
  color: var(--naiven-text-3);
  white-space: nowrap;
}

.canvas-scroll {
  flex: 1;
  min-height: 0;
}

.canvas-inner {
  max-width: 1152px;
  margin: 0 auto;
  padding: 24px 24px 48px;
}

.canvas-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 2px 10px;
  font-size: 13px;
  color: var(--naiven-text-2);
}

.canvas-hint {
  font-size: 12px;
  color: var(--naiven-text-3);
}

.sheet-body {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-height: 620px;
  padding: 32px;
}

.sheet-node {
  min-height: 32px;
}

.sheet-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 520px;
  padding: 24px;
  border: 1px dashed var(--naiven-border);
  border-radius: var(--naiven-radius);
}

@media (max-width: 640px) {
  .canvas-inner {
    padding: 16px 12px 32px;
  }

  .sheet-body {
    padding: 20px;
  }

  .canvas-size,
  .canvas-hint,
  .root-count {
    display: none;
  }

  .canvas-toolbar {
    padding: 0 8px;
  }
}
</style>

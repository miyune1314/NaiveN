<script setup lang="ts">
import { computed, ref } from 'vue'
import { VueDraggable, type DraggableEvent } from 'vue-draggable-plus'
import { DesktopOutline, GridOutline, LayersOutline, OptionsOutline, PhonePortraitOutline, TabletPortraitOutline } from '@vicons/ionicons5'
import { NIcon } from 'naive-ui/es/icon'

import type { SchemaNode, SchemaStyle } from '../core/types'
import ComponentRenderer from '../renderer/ComponentRenderer.vue'
import { useBuilderStore } from '../stores/builder'

const emit = defineEmits<{
  select: [id: string]
  'toggle-library': []
  'toggle-inspector': []
}>()

const store = useBuilderStore()
const device = ref<'desktop' | 'tablet' | 'mobile'>('desktop')
const deviceWidths = { desktop: '72rem', tablet: '48rem', mobile: '24.375rem' } as const
const deviceLabels = { desktop: '1280 × 720', tablet: '768 × 1024', mobile: '390 × 844' } as const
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

function toggleLibrary(): void {
  emit('toggle-library')
}

function toggleInspector(): void {
  emit('toggle-inspector')
}
</script>

<template>
  <section class="flex min-h-0 min-w-0 flex-1 flex-col">
    <header class="glass-bar flex h-12 shrink-0 items-center justify-between gap-3 border-b px-3 sm:px-4">
      <div class="flex min-w-0 items-center gap-2 sm:gap-3">
        <button
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-emerald-300"
          type="button"
          aria-label="Toggle component library"
          title="Toggle component library"
          @click="toggleLibrary"
        >
          <NIcon aria-hidden="true" size="17"><LayersOutline /></NIcon>
        </button>
        <div class="min-w-0">
          <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-600 dark:text-emerald-400">Workspace</p>
          <div class="flex items-center gap-2">
            <h2 class="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">Page canvas</h2>
            <span class="chip hidden sm:inline-flex">
              {{ rootNodes.length }} root{{ rootNodes.length === 1 ? '' : 's' }}
            </span>
          </div>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <div class="hidden items-center gap-0.5 rounded-full border border-slate-200 bg-white/70 p-0.5 sm:flex dark:border-slate-700 dark:bg-slate-900/70" role="group" aria-label="Preview device">
          <button class="icon-btn !h-7 !w-7 !rounded-full" type="button" :aria-pressed="device === 'desktop'" title="Desktop" @click="device = 'desktop'">
            <NIcon aria-hidden="true" size="15"><DesktopOutline /></NIcon>
          </button>
          <button class="icon-btn !h-7 !w-7 !rounded-full" type="button" :aria-pressed="device === 'tablet'" title="Tablet" @click="device = 'tablet'">
            <NIcon aria-hidden="true" size="15"><TabletPortraitOutline /></NIcon>
          </button>
          <button class="icon-btn !h-7 !w-7 !rounded-full" type="button" :aria-pressed="device === 'mobile'" title="Mobile" @click="device = 'mobile'">
            <NIcon aria-hidden="true" size="15"><PhonePortraitOutline /></NIcon>
          </button>
        </div>
        <span class="chip hidden md:inline-flex">{{ deviceLabels[device] }}</span>
        <button
          class="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-emerald-300"
          type="button"
          aria-label="Toggle inspector"
          title="Toggle inspector"
          @click="toggleInspector"
        >
          <NIcon aria-hidden="true" size="17"><OptionsOutline /></NIcon>
        </button>
      </div>
    </header>

    <div class="canvas-grid min-h-0 flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
      <div class="mx-auto flex min-h-full w-full flex-col" :style="{ maxWidth: deviceWidths[device] }">
        <div class="mb-3 flex items-center justify-between gap-3 px-1 text-[10px] font-medium uppercase tracking-[0.13em] text-slate-400 dark:text-slate-500">
          <span>Design surface</span>
          <span class="hidden sm:inline">Drag to arrange</span>
        </div>
        <div class="device-frame rise relative min-h-[620px] w-full bg-white dark:bg-slate-900">
          <div class="flex h-9 items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-4 dark:border-slate-800 dark:bg-slate-950/60" aria-hidden="true">
            <span class="h-2.5 w-2.5 rounded-full bg-rose-400" />
            <span class="h-2.5 w-2.5 rounded-full bg-amber-400" />
            <span class="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            <span class="ml-3 hidden truncate rounded-md bg-white px-2.5 py-0.5 text-[11px] text-slate-400 sm:block dark:bg-slate-900 dark:text-slate-500">{{ store.page.value.name }}</span>
          </div>
        <VueDraggable
          v-model="rootNodes"
          class="flex min-h-[580px] flex-col gap-5 p-5 sm:p-8 lg:p-10"
          :group="{ name: 'naiven-components', pull: true, put: true }"
          :animation="160"
          ghost-class="sortable-ghost"
          @add="handleAdd"
        >
          <div
            v-for="node in rootNodes"
            :key="node.id"
            class="min-h-8"
            @click.stop="handleSelect(node.id)"
          >
            <ComponentRenderer
              :node="node"
              :selected-id="store.selectedNodeId.value"
              @select="handleSelect"
              @resize="handleResize"
            />
          </div>

          <div
            v-if="rootNodes.length === 0"
            class="flex min-h-[480px] items-center justify-center rounded-2xl border border-dashed border-emerald-300/70 bg-emerald-50/50 p-6 text-center dark:border-emerald-900 dark:bg-emerald-950/30"
          >
            <div class="max-w-64">
              <div class="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
                <NIcon aria-hidden="true" size="20"><GridOutline /></NIcon>
              </div>
              <p class="mt-4 text-sm font-semibold text-slate-700 dark:text-slate-200">Start with a page block</p>
              <p class="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">Drag a component from the library, then shape it in the inspector.</p>
            </div>
          </div>
        </VueDraggable>
        </div>
      </div>
    </div>
  </section>
</template>

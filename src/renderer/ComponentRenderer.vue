<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import { NAlert } from 'naive-ui/es/alert'

import { componentRegistry } from '../core/registry'
import {
  isComponentSchemaNode,
  isTextSchemaNode,
  type ComponentSchemaNode,
  type SchemaNode,
  type SchemaStyle,
} from '../core/types'

defineOptions({
  name: 'ComponentRenderer',
})

const props = defineProps<{
  node: SchemaNode
  selected?: boolean
  selectedId?: string | null
}>()

const emit = defineEmits<{
  select: [id: string]
  resize: [id: string, style: SchemaStyle]
}>()

const metadata = computed(() =>
  isComponentSchemaNode(props.node)
    ? componentRegistry.getComponent(props.node.type)
    : undefined,
)
const textNode = computed(() =>
  isTextSchemaNode(props.node) ? props.node : undefined,
)
const componentNode = computed(() =>
  isComponentSchemaNode(props.node) ? props.node : undefined,
)
const isSelected = computed(() => props.selected || props.selectedId === props.node.id)
const resizeHandles = [
  'nw',
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
] as const
type ResizeHandle = (typeof resizeHandles)[number]
let stopResize: (() => void) | undefined

function inlineStyle(style?: SchemaStyle): Record<string, string | number> {
  if (!style) {
    return {}
  }

  return Object.entries(style).reduce<Record<string, string | number>>(
    (result, [property, value]) => {
      if (property !== 'class' && value !== undefined) {
        result[property] = value
      }

      return result
    },
    {},
  )
}

function componentFillStyle(style?: SchemaStyle): Record<string, string> | undefined {
  const fillStyle: Record<string, string> = {}

  if (style?.width || style?.['--naiven-base-width']) {
    fillStyle.width = '100%'
  }

  if (style?.height || style?.['--naiven-base-height']) {
    fillStyle.height = '100%'
  }

  return Object.keys(fillStyle).length ? fillStyle : undefined
}

function componentContentStyle(style?: SchemaStyle): Record<string, string> | undefined {
  const baseWidth = style?.['--naiven-base-width']
  const baseHeight = style?.['--naiven-base-height']
  const scaleX = style?.['--naiven-scale-x']
  const scaleY = style?.['--naiven-scale-y']

  if (
    typeof baseWidth !== 'string' ||
    typeof baseHeight !== 'string' ||
    typeof scaleX !== 'string' ||
    typeof scaleY !== 'string'
  ) {
    return undefined
  }

  return {
    width: baseWidth,
    height: baseHeight,
    transform: `scale(${scaleX}, ${scaleY})`,
    transformOrigin: 'top left',
  }
}

function handleSelect(): void {
  emit('select', props.node.id)
}

/*
 * Canvas nodes are click-to-select, which leaves keyboard-only users with
 * no way to pick a component for the inspector. Make each node focusable
 * and selectable with Enter/Space, with a label naming what will be
 * selected. Keys pressed on interactive controls rendered inside the node
 * (buttons, inputs in the preview) are left alone.
 */
const nodeAriaLabel = computed(() => {
  const name = textNode.value
    ? `text: ${textNode.value.value.trim().slice(0, 40) || '(empty)'}`
    : `${metadata.value?.label ?? props.node.type} component`

  return isSelected.value ? `Select ${name} (selected)` : `Select ${name}`
})

function handleKeydown(event: KeyboardEvent): void {
  if (event.target !== event.currentTarget) {
    return
  }

  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    handleSelect()
  }
}

function handleChildSelect(id: string): void {
  emit('select', id)
}

function handleChildResize(id: string, style: SchemaStyle): void {
  emit('resize', id, style)
}

function parseScale(style?: SchemaStyle): number {
  const transform = style?.transform

  if (typeof transform !== 'string') {
    return 1
  }

  const match = transform.match(/scale\(([\d.]+)\)/)
  const scale = match ? Number(match[1]) : 1

  return Number.isFinite(scale) ? scale : 1
}

function handleClass(handle: ResizeHandle): string {
  return `resize-handle resize-handle-${handle}`
}

function cursorForHandle(handle: ResizeHandle): string {
  if (handle === 'n' || handle === 's') {
    return 'ns-resize'
  }

  if (handle === 'e' || handle === 'w') {
    return 'ew-resize'
  }

  return handle === 'ne' || handle === 'sw' ? 'nesw-resize' : 'nwse-resize'
}

function startResize(event: PointerEvent, handle: ResizeHandle): void {
  if (!componentNode.value) {
    return
  }

  const frame = (event.currentTarget as HTMLElement).closest<HTMLElement>('[data-schema-id]')

  if (!frame) {
    return
  }

  event.preventDefault()
  event.stopPropagation()
  stopResize?.()

  const node = componentNode.value
  const rect = frame.getBoundingClientRect()
  const scale = parseScale(node.style)
  const startX = event.clientX
  const startY = event.clientY
  const startWidth = rect.width / scale
  const startHeight = rect.height / scale
  const baseWidthValue = Number.parseFloat(String(node.style?.['--naiven-base-width'] ?? ''))
  const baseHeightValue = Number.parseFloat(String(node.style?.['--naiven-base-height'] ?? ''))
  const baseWidth = Number.isFinite(baseWidthValue) && baseWidthValue > 0 ? baseWidthValue : startWidth
  const baseHeight =
    Number.isFinite(baseHeightValue) && baseHeightValue > 0 ? baseHeightValue : startHeight
  const previousCursor = document.body.style.cursor
  const previousUserSelect = document.body.style.userSelect

  document.body.style.cursor = cursorForHandle(handle)
  document.body.style.userSelect = 'none'

  const handleMove = (moveEvent: PointerEvent): void => {
    const deltaX = (moveEvent.clientX - startX) / scale
    const deltaY = (moveEvent.clientY - startY) / scale
    let nextWidth = startWidth
    let nextHeight = startHeight

    if (handle.includes('e')) {
      nextWidth = startWidth + deltaX
    }

    if (handle.includes('w')) {
      nextWidth = startWidth - deltaX
    }

    if (handle.includes('s')) {
      nextHeight = startHeight + deltaY
    }

    if (handle.includes('n')) {
      nextHeight = startHeight - deltaY
    }

    nextWidth = Math.max(32, Math.round(nextWidth))
    nextHeight = Math.max(32, Math.round(nextHeight))

    emit('resize', node.id, {
      width: `${nextWidth}px`,
      height: `${nextHeight}px`,
      '--naiven-base-width': `${baseWidth}px`,
      '--naiven-base-height': `${baseHeight}px`,
      '--naiven-scale-x': String(nextWidth / baseWidth),
      '--naiven-scale-y': String(nextHeight / baseHeight),
    })
  }

  const handleUp = (): void => {
    window.removeEventListener('pointermove', handleMove)
    window.removeEventListener('pointerup', handleUp)
    document.body.style.cursor = previousCursor
    document.body.style.userSelect = previousUserSelect
    stopResize = undefined
  }

  window.addEventListener('pointermove', handleMove)
  window.addEventListener('pointerup', handleUp)
  stopResize = handleUp
}

onBeforeUnmount(() => {
  stopResize?.()
})
</script>

<template>
  <span
    v-if="textNode"
    class="text-node"
    :class="textNode.style?.class"
    :style="inlineStyle(textNode.style)"
    :data-schema-id="textNode.id"
    tabindex="0"
    :aria-label="nodeAriaLabel"
    @click.stop="handleSelect"
    @keydown="handleKeydown"
  >
    {{ textNode.value }}
  </span>

  <div
    v-else-if="componentNode && metadata"
    class="node-frame"
    :class="[componentNode.style?.class, { 'is-selected': isSelected }]"
    :style="inlineStyle(componentNode.style)"
    :data-schema-id="componentNode.id"
    tabindex="0"
    :aria-label="nodeAriaLabel"
    @click.stop="handleSelect"
    @keydown="handleKeydown"
  >
    <div :style="componentContentStyle(componentNode.style)">
      <component
        :is="metadata.component"
        v-bind="componentNode.props as ComponentSchemaNode['props']"
        :style="componentFillStyle(componentNode.style)"
      >
        <ComponentRenderer
          v-for="child in componentNode.children"
          :key="child.id"
          :node="child"
          :selected-id="selectedId"
          @select="handleChildSelect"
          @resize="handleChildResize"
        />
      </component>
    </div>

    <div v-if="isSelected" class="resize-overlay" aria-hidden="true">
      <button
        v-for="handle in resizeHandles"
        :key="handle"
        type="button"
        :class="handleClass(handle)"
        :aria-label="`Resize ${handle}`"
        @pointerdown="startResize($event, handle)"
      />
    </div>
  </div>

  <NAlert v-else type="error" :show-icon="false">
    Unknown component: {{ node.type }}
  </NAlert>
</template>

<style scoped>
.text-node {
  display: block;
  min-height: 24px;
  white-space: pre-wrap;
  text-align: left;
  font-size: 14px;
  line-height: 1.6;
  color: var(--naiven-text-1);
}

.node-frame {
  position: relative;
  min-width: 0;
  outline: 1px solid transparent;
  outline-offset: 2px;
}

.node-frame:hover {
  outline-color: var(--naiven-border);
}

.node-frame.is-selected,
.node-frame.is-selected:hover {
  outline: 1px solid var(--naiven-primary);
}

/* Scoped rules outrank the global [tabindex] focus ring, so restate it. */
.node-frame:focus-visible,
.text-node:focus-visible {
  outline: 2px solid var(--naiven-primary);
  outline-offset: 1px;
}

.resize-overlay {
  position: absolute;
  inset: 0;
  z-index: 10;
  pointer-events: none;
}

.resize-handle {
  position: absolute;
  width: 10px;
  height: 10px;
  padding: 0;
  border: 1px solid var(--naiven-primary);
  border-radius: 1px;
  background: var(--naiven-card);
  pointer-events: auto;
}

.resize-handle-nw {
  left: -7px;
  top: -7px;
  cursor: nwse-resize;
}

.resize-handle-n {
  left: 50%;
  top: -7px;
  transform: translateX(-50%);
  cursor: ns-resize;
}

.resize-handle-ne {
  right: -7px;
  top: -7px;
  cursor: nesw-resize;
}

.resize-handle-e {
  right: -7px;
  top: 50%;
  transform: translateY(-50%);
  cursor: ew-resize;
}

.resize-handle-se {
  right: -7px;
  bottom: -7px;
  cursor: nwse-resize;
}

.resize-handle-s {
  left: 50%;
  bottom: -7px;
  transform: translateX(-50%);
  cursor: ns-resize;
}

.resize-handle-sw {
  left: -7px;
  bottom: -7px;
  cursor: nesw-resize;
}

.resize-handle-w {
  left: -7px;
  top: 50%;
  transform: translateY(-50%);
  cursor: ew-resize;
}

@media (pointer: coarse) {
  .resize-handle {
    width: 16px;
    height: 16px;
  }

  .resize-handle-nw,
  .resize-handle-w,
  .resize-handle-sw {
    left: -10px;
  }

  .resize-handle-ne,
  .resize-handle-e,
  .resize-handle-se {
    right: -10px;
  }

  .resize-handle-nw,
  .resize-handle-n,
  .resize-handle-ne {
    top: -10px;
  }

  .resize-handle-sw,
  .resize-handle-s,
  .resize-handle-se {
    bottom: -10px;
  }
}
</style>

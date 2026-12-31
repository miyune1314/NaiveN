import { useRefHistory } from '@vueuse/core'
import { computed, ref, watch } from 'vue'

import { componentRegistry } from '../core/registry'
import {
  cloneSchemaValue,
  createPageSchema,
  duplicateSchemaNode,
  findSchemaNode,
  isPageSchema,
  removeSchemaNode,
  updateSchemaNode,
} from '../core/schema'
import {
  isComponentSchemaNode,
  isTextSchemaNode,
  type PageSchema,
  type SchemaNode,
  type SchemaProps,
  type SchemaStyle,
} from '../core/types'

const STORAGE_KEY = 'naiven:page:v1'

function loadPersistedPage(): PageSchema {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (isPageSchema(parsed)) {
        return parsed
      }
    }
  } catch {
    // Corrupt or unavailable storage: fall through to a fresh page.
  }

  return createPageSchema('Untitled page')
}

const page = ref<PageSchema>(loadPersistedPage())

// Autosave so a refresh (or a crashed tab) does not lose the page.
let saveTimer: ReturnType<typeof setTimeout> | undefined

function persistPage(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(page.value))
  } catch {
    // Storage full/blocked: editing continues without persistence.
  }
}

function flushAutosave(): void {
  clearTimeout(saveTimer)
  saveTimer = undefined
  persistPage()
}

watch(
  page,
  () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = undefined
      persistPage()
    }, 300)
  },
  { deep: true },
)

// The debounce above leaves a window where the latest edit exists only
// in memory: refreshing or closing the tab within 300ms of an edit
// would lose it. Flush synchronously when the page goes away or is
// hidden (mobile browsers may discard a hidden tab without pagehide).
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushAutosave)
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushAutosave()
    }
  })
}
const selectedNodeId = ref<string | null>(null)
const { undo, redo, canUndo, canRedo, clear } = useRefHistory(page, {
  deep: true,
  clone: true,
  capacity: 50,
})

const selectedNode = computed(() =>
  selectedNodeId.value
    ? findSchemaNode(page.value.children, selectedNodeId.value)
    : undefined,
)

const rootNodes = computed<SchemaNode[]>({
  get: () => page.value.children,
  set: (nodes) => {
    page.value.children = nodes
  },
})

function selectNode(id: string | null): void {
  selectedNodeId.value = id
}

function addComponent(type: string): SchemaNode {
  const node = componentRegistry.createNode(type)
  page.value.children.push(node)
  selectedNodeId.value = node.id
  return node
}

function removeSelectedNode(): void {
  if (!selectedNodeId.value) {
    return
  }

  const removed = removeSchemaNode(page.value.children, selectedNodeId.value)
  if (removed) {
    selectedNodeId.value = null
  }
}

function duplicateSelectedNode(): void {
  if (!selectedNodeId.value) {
    return
  }

  const copy = duplicateSchemaNode(page.value.children, selectedNodeId.value)
  if (copy) {
    selectedNodeId.value = copy.id
  }
}

function updateNodeProps(id: string, props: SchemaProps): void {
  updateSchemaNode(page.value.children, id, (node) => {
    if (isComponentSchemaNode(node)) {
      node.props = {
        ...node.props,
        ...cloneSchemaValue(props),
      }
    }
  })
}

function updateTextNode(id: string, value: string): void {
  updateSchemaNode(page.value.children, id, (node) => {
    if (isTextSchemaNode(node)) {
      node.value = value
    }
  })
}

function updateNodeStyle(id: string, style: SchemaStyle): void {
  updateSchemaNode(page.value.children, id, (node) => {
    node.style = {
      ...node.style,
      ...cloneSchemaValue(style),
    }
  })
}

function replaceRootNodes(nodes: SchemaNode[]): void {
  page.value.children = nodes
}

function renamePage(name: string): void {
  const trimmed = name.trim()
  if (trimmed) page.value.name = trimmed
}

function reset(): void {
  page.value = createPageSchema('Untitled page')
  selectedNodeId.value = null
  clear()
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to clean up when storage is unavailable.
  }
}

export function useBuilderStore() {
  return {
    page,
    rootNodes,
    selectedNodeId,
    selectedNode,
    canUndo,
    canRedo,
    selectNode,
    addComponent,
    removeSelectedNode,
    duplicateSelectedNode,
    updateNodeProps,
    updateTextNode,
    updateNodeStyle,
    replaceRootNodes,
    renamePage,
    undo,
    redo,
    reset,
  }
}

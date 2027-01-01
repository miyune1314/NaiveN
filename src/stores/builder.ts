import { useManualRefHistory } from '@vueuse/core'
import { computed, ref, watch } from 'vue'

import { componentRegistry } from '../core/registry'
import {
  cloneSchemaValue,
  createPageSchema,
  duplicateSchemaNode,
  findSchemaNode,
  isPageSchema,
  isSchemaStyleEntry,
  isSchemaValue,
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

/*
 * Undo history with burst coalescing. Continuous edits emit a stream of
 * mutations — resize drags fire on every pointermove, text and number
 * fields on every keystroke — so committing each mutation would flood
 * the 50-entry history (one drag can evict everything before it) and
 * make undo step through intermediate values pixel by pixel. Instead a
 * burst commits once, after a short quiet period. Undo/redo flush a
 * pending burst first, so a discrete edit followed immediately by
 * Ctrl+Z still undoes in one step, and an edit made after undoing
 * invalidates redo even before it commits.
 */
const HISTORY_COALESCE_MS = 500
const history = useManualRefHistory(page, {
  clone: true,
  capacity: 50,
})
const hasPendingCommit = ref(false)
let commitTimer: ReturnType<typeof setTimeout> | undefined
let applyingHistory = false

function commitPendingHistory(): void {
  clearTimeout(commitTimer)
  commitTimer = undefined
  if (!hasPendingCommit.value) {
    return
  }
  hasPendingCommit.value = false
  history.commit()
}

watch(
  page,
  () => {
    if (applyingHistory) {
      return
    }
    hasPendingCommit.value = true
    clearTimeout(commitTimer)
    commitTimer = setTimeout(commitPendingHistory, HISTORY_COALESCE_MS)
  },
  // Sync flush so the applyingHistory guard covers the assignment made
  // by undo/redo/reset themselves.
  { deep: true, flush: 'sync' },
)

const canUndo = computed(() => hasPendingCommit.value || history.canUndo.value)
const canRedo = computed(() => !hasPendingCommit.value && history.canRedo.value)

function undo(): void {
  commitPendingHistory()
  applyingHistory = true
  try {
    history.undo()
  } finally {
    applyingHistory = false
  }
}

function redo(): void {
  // Flushing first clears the redo stack when a new edit is pending,
  // which is exactly the state where redo must not jump to the old
  // future and discard that edit.
  commitPendingHistory()
  applyingHistory = true
  try {
    history.redo()
  } finally {
    applyingHistory = false
  }
}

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

/*
 * Prop/style updates are the store's mutation boundary, and callers are
 * not all guarded: plugin editors and future import/clipboard paths can
 * hand over values the schema cannot hold. Cloning them blindly would
 * throw on cyclic values, silently persist non-finite numbers as null,
 * or store entries (e.g. a numeric `class`) that fail validation on the
 * next load and discard the whole page. Validate per entry instead:
 * invalid entries keep the previous value, valid siblings still apply,
 * and `undefined` clears a key (a JSON clone would just drop it from
 * the update and leave the old value in place). An update with nothing
 * applicable does not touch the node, so it cannot create a spurious
 * history step or autosave.
 */
function updateNodeProps(id: string, props: SchemaProps): void {
  updateSchemaNode(page.value.children, id, (node) => {
    if (!isComponentSchemaNode(node)) {
      return
    }
    const next: SchemaProps = { ...node.props }
    let changed = false
    for (const [name, value] of Object.entries(props)) {
      if (value === undefined) {
        if (name in next) {
          delete next[name]
          changed = true
        }
      } else if (name !== '__proto__' && isSchemaValue(value)) {
        // `__proto__` is rejected by schema validation; assigning it
        // here would invoke the prototype setter and lose the entry
        // (or worse, swap the props object's prototype). Clearing it
        // via undefined above stays allowed.
        next[name] = cloneSchemaValue(value)
        changed = true
      }
    }
    if (changed) {
      node.props = next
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
    const next: SchemaStyle = { ...node.style }
    let changed = false
    for (const [name, value] of Object.entries(style)) {
      if (!isSchemaStyleEntry(name, value)) {
        continue
      }
      if (value === undefined) {
        if (name in next) {
          delete next[name]
          changed = true
        }
      } else {
        next[name] = value
        changed = true
      }
    }
    if (changed) {
      node.style = next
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
  clearTimeout(commitTimer)
  commitTimer = undefined
  hasPendingCommit.value = false
  applyingHistory = true
  try {
    page.value = createPageSchema('Untitled page')
  } finally {
    applyingHistory = false
  }
  selectedNodeId.value = null
  // clear() alone keeps the pre-reset snapshot as the history baseline,
  // so the next commit would make the old page undoable again. Commit
  // first to re-baseline on the fresh page, then drop both stacks.
  history.commit()
  history.clear()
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

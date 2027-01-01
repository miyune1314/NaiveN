import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { isPageSchema } from '../core/schema'
import {
  isComponentSchemaNode,
  type SchemaNode,
  type SchemaProps,
  type SchemaStyle,
} from '../core/types'

const STORAGE_KEY = 'naiven:page:v1'

type Listener = () => void

interface Harness {
  storage: Map<string, string>
  setItemCalls: () => number
  fireWindow: (type: string) => void
  fireDocument: (type: string) => void
  setVisibility: (state: string) => void
  renamePage: (name: string) => void
  store: ReturnType<typeof import('./builder').useBuilderStore>
}

async function loadStore(): Promise<Harness> {
  vi.resetModules()

  const storage = new Map<string, string>()
  let setItemCount = 0
  const windowListeners = new Map<string, Listener[]>()
  const documentListeners = new Map<string, Listener[]>()
  const documentStub = {
    visibilityState: 'visible',
    addEventListener(type: string, listener: Listener) {
      documentListeners.set(type, [...(documentListeners.get(type) ?? []), listener])
    },
  }

  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      setItemCount += 1
      storage.set(key, value)
    },
    removeItem: (key: string) => storage.delete(key),
  })
  vi.stubGlobal('window', {
    addEventListener(type: string, listener: Listener) {
      windowListeners.set(type, [...(windowListeners.get(type) ?? []), listener])
    },
  })
  vi.stubGlobal('document', documentStub)

  const { useBuilderStore } = await import('./builder')
  const store = useBuilderStore()

  return {
    storage,
    setItemCalls: () => setItemCount,
    fireWindow: (type) => windowListeners.get(type)?.forEach((listener) => listener()),
    fireDocument: (type) => documentListeners.get(type)?.forEach((listener) => listener()),
    setVisibility: (state) => {
      documentStub.visibilityState = state
    },
    renamePage: (name) => store.renamePage(name),
    store,
  }
}

function storedName(harness: Harness): string | undefined {
  const raw = harness.storage.get(STORAGE_KEY)
  return raw ? (JSON.parse(raw) as { name: string }).name : undefined
}

describe('builder autosave', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('flushes a pending debounced save on pagehide', async () => {
    vi.useFakeTimers()
    const harness = await loadStore()

    harness.renamePage('Saved on hide')
    await nextTick()
    // Still inside the 300ms debounce window: nothing persisted yet.
    expect(harness.storage.has(STORAGE_KEY)).toBe(false)

    harness.fireWindow('pagehide')
    expect(storedName(harness)).toBe('Saved on hide')

    // The pending timer was cleared, so it does not write again later.
    const calls = harness.setItemCalls()
    vi.advanceTimersByTime(1000)
    expect(harness.setItemCalls()).toBe(calls)
  })

  it('flushes when the tab becomes hidden, not when it becomes visible', async () => {
    vi.useFakeTimers()
    const harness = await loadStore()

    harness.renamePage('Saved when hidden')
    await nextTick()

    harness.setVisibility('visible')
    harness.fireDocument('visibilitychange')
    expect(harness.storage.has(STORAGE_KEY)).toBe(false)

    harness.setVisibility('hidden')
    harness.fireDocument('visibilitychange')
    expect(storedName(harness)).toBe('Saved when hidden')
  })

  it('still saves through the debounce when the page stays open', async () => {
    vi.useFakeTimers()
    const harness = await loadStore()

    harness.renamePage('Saved by debounce')
    await nextTick()
    expect(harness.storage.has(STORAGE_KEY)).toBe(false)

    vi.advanceTimersByTime(300)
    expect(storedName(harness)).toBe('Saved by debounce')
  })
})

describe('builder undo history', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('coalesces a burst of rapid edits into one undo step', async () => {
    vi.useFakeTimers()
    const { store } = await loadStore()

    // A resize drag or typing burst: many mutations in quick succession.
    for (let step = 1; step <= 60; step += 1) {
      store.renamePage(`Draft ${step}`)
      vi.advanceTimersByTime(16)
    }
    vi.advanceTimersByTime(500)

    expect(store.canUndo.value).toBe(true)
    store.undo()
    expect(store.page.value.name).toBe('Untitled page')
    expect(store.canUndo.value).toBe(false)

    store.redo()
    expect(store.page.value.name).toBe('Draft 60')
  })

  it('undoes a discrete edit immediately, before the burst commits', async () => {
    vi.useFakeTimers()
    const { store } = await loadStore()

    store.renamePage('Just renamed')
    expect(store.canUndo.value).toBe(true)

    store.undo()
    expect(store.page.value.name).toBe('Untitled page')
    expect(store.canRedo.value).toBe(true)

    store.redo()
    expect(store.page.value.name).toBe('Just renamed')
  })

  it('keeps separate undo steps for edits separated by a quiet period', async () => {
    vi.useFakeTimers()
    const { store } = await loadStore()

    store.renamePage('First')
    vi.advanceTimersByTime(500)
    store.renamePage('Second')
    vi.advanceTimersByTime(500)

    store.undo()
    expect(store.page.value.name).toBe('First')
    store.undo()
    expect(store.page.value.name).toBe('Untitled page')
    expect(store.canUndo.value).toBe(false)
  })

  it('invalidates redo as soon as a new edit starts after undo', async () => {
    vi.useFakeTimers()
    const { store } = await loadStore()

    store.renamePage('Original')
    vi.advanceTimersByTime(500)
    store.undo()
    expect(store.canRedo.value).toBe(true)

    store.renamePage('Replacement')
    expect(store.canRedo.value).toBe(false)

    // Redo must not discard the pending edit by jumping to the old future.
    store.redo()
    expect(store.page.value.name).toBe('Replacement')
  })

  it('does not resurrect the pre-reset page through undo', async () => {
    vi.useFakeTimers()
    const { store } = await loadStore()

    store.renamePage('Before reset')
    vi.advanceTimersByTime(500)
    store.reset()
    expect(store.page.value.name).toBe('Untitled page')
    expect(store.canUndo.value).toBe(false)
    expect(store.canRedo.value).toBe(false)

    store.renamePage('After reset')
    vi.advanceTimersByTime(500)
    store.undo()
    expect(store.page.value.name).toBe('Untitled page')
    expect(store.canUndo.value).toBe(false)
  })
})

describe('builder prop/style updates', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  function seedNode(store: Harness['store']): void {
    const node: SchemaNode = {
      id: 'node-1',
      type: 'NButton',
      props: { label: 'Hi', count: 1 },
      children: [],
      style: { width: '10px', class: 'keep-me' },
    }
    store.replaceRootNodes([node])
  }

  function seededNode(store: Harness['store']) {
    const node = store.page.value.children[0]
    if (!node || !isComponentSchemaNode(node)) throw new Error('seed node missing')
    return node
  }

  it('rejects non-JSON-safe prop values instead of throwing or mangling them', async () => {
    const { store } = await loadStore()
    seedNode(store)

    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    const invalid = {
      count: Number.POSITIVE_INFINITY,
      when: new Date(0),
      loop: cyclic,
      label: 'Updated',
    } as unknown as SchemaProps

    expect(() => store.updateNodeProps('node-1', invalid)).not.toThrow()
    // Valid siblings still apply; invalid entries keep the previous value
    // (Infinity would otherwise persist as null, a Date as a string).
    expect(seededNode(store).props).toEqual({ label: 'Updated', count: 1 })
  })

  it('clears a prop when its update value is undefined', async () => {
    const { store } = await loadStore()
    seedNode(store)

    store.updateNodeProps('node-1', { label: undefined })
    expect(seededNode(store).props).toEqual({ count: 1 })
  })

  it('rejects invalid style entries and clears style values set to undefined', async () => {
    const { store } = await loadStore()
    seedNode(store)

    const invalid = {
      // A numeric class would persist, then fail schema validation on the
      // next load and discard the whole page.
      class: 123,
      opacity: Number.NaN,
      width: undefined,
      height: '5px',
    } as unknown as SchemaStyle

    expect(() => store.updateNodeStyle('node-1', invalid)).not.toThrow()
    expect(seededNode(store).style).toEqual({ class: 'keep-me', height: '5px' })
  })

  it('skips __proto__ prop/style entries without polluting prototypes', async () => {
    const harness = await loadStore()
    const { store } = harness
    seedNode(store)

    // JSON.parse produces an own `__proto__` key; assigning it would
    // swap the props object's prototype and drop the entry on persist.
    const props = JSON.parse('{"__proto__":{"polluted":true},"label":"Updated"}') as SchemaProps
    const style = JSON.parse('{"__proto__":"red","height":"5px"}') as SchemaStyle
    store.updateNodeProps('node-1', props)
    store.updateNodeStyle('node-1', style)

    const node = seededNode(store)
    expect(node.props).toEqual({ label: 'Updated', count: 1 })
    expect(Object.hasOwn(node.props, '__proto__')).toBe(false)
    expect(Object.getPrototypeOf(node.props)).toBe(Object.prototype)
    expect(node.style).toEqual({ width: '10px', class: 'keep-me', height: '5px' })
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()

    harness.fireWindow('pagehide')
    const raw = harness.storage.get(STORAGE_KEY)
    expect(raw).toBeDefined()
    expect(isPageSchema(JSON.parse(raw as string))).toBe(true)
  })

  it('keeps the persisted page loadable after invalid updates', async () => {
    const harness = await loadStore()
    const { store } = harness
    seedNode(store)

    store.updateNodeProps('node-1', { count: Number.POSITIVE_INFINITY })
    store.updateNodeStyle('node-1', { class: 123 } as unknown as SchemaStyle)
    harness.fireWindow('pagehide')

    const raw = harness.storage.get(STORAGE_KEY)
    expect(raw).toBeDefined()
    expect(isPageSchema(JSON.parse(raw as string))).toBe(true)
  })
})

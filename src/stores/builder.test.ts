import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

const STORAGE_KEY = 'naiven:page:v1'

type Listener = () => void

interface Harness {
  storage: Map<string, string>
  setItemCalls: () => number
  fireWindow: (type: string) => void
  fireDocument: (type: string) => void
  setVisibility: (state: string) => void
  renamePage: (name: string) => void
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

import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { definePlugin, installPlugin, uninstallPlugin } from '../core/plugin'
import type { PropertySchema } from '../core/types'
import CustomPropertyEditor from './CustomPropertyEditor.vue'

/*
 * No DOM test environment is installed, and the full inspector pulls in
 * Naive UI (which needs `document`), so render the wrapper to a string
 * instead: the editor's setup still runs, which lets the test observe
 * the props it receives and drive its emits afterwards.
 */

const field: PropertySchema = {
  name: 'accent',
  label: 'Accent',
  type: 'custom',
  editor: 'accent-swatches',
  defaultValue: '#18a058',
}

interface CapturedEditor {
  props: { modelValue?: unknown; field?: PropertySchema }
  emit: (event: 'update:modelValue', value: unknown) => void
}

async function mountEditor() {
  let captured: CapturedEditor | undefined
  const Editor = defineComponent({
    props: {
      modelValue: { type: String, default: '#18a058' },
      field: { type: Object, default: undefined },
    },
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      captured = {
        props: props as CapturedEditor['props'],
        emit: emit as CapturedEditor['emit'],
      }
      return () => h('div')
    },
  })

  installPlugin(
    definePlugin({
      name: 'custom-editor-test',
      version: '1.0.0',
      propertyEditors: [{ id: 'accent-swatches', label: 'Accent', component: Editor }],
    }),
  )

  const onUpdate = vi.fn()
  const onInvalid = vi.fn()
  const Root = defineComponent({
    setup: () => () =>
      h(CustomPropertyEditor, {
        field,
        modelValue: '#d03050',
        'onUpdate:modelValue': onUpdate,
        onInvalid,
      }),
  })
  await renderToString(createSSRApp(Root))

  if (!captured) {
    throw new Error('Custom editor was not rendered.')
  }
  return { captured, onUpdate, onInvalid }
}

afterEach(() => {
  uninstallPlugin('custom-editor-test')
})

describe('CustomPropertyEditor', () => {
  it('passes modelValue and field to the plugin editor', async () => {
    const { captured } = await mountEditor()

    // The documented contract is modelValue/field; passing `value`
    // instead left editors stuck on their own default.
    expect(captured.props.modelValue).toBe('#d03050')
    expect(captured.props.field).toEqual(field)
  })

  it('forwards update:modelValue from the editor', async () => {
    const { captured, onUpdate, onInvalid } = await mountEditor()

    captured.emit('update:modelValue', '#2080f0')

    expect(onUpdate).toHaveBeenCalledWith('#2080f0')
    expect(onInvalid).not.toHaveBeenCalled()
  })

  it('rejects non-JSON-safe values instead of forwarding them', async () => {
    const { captured, onUpdate, onInvalid } = await mountEditor()
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic

    captured.emit('update:modelValue', Number.POSITIVE_INFINITY)
    captured.emit('update:modelValue', cyclic)
    captured.emit('update:modelValue', new Date(0))

    expect(onUpdate).not.toHaveBeenCalled()
    expect(onInvalid).toHaveBeenCalledTimes(3)
  })
})

import { defineComponent, h } from 'vue'
import { describe, expect, it } from 'vitest'

import {
  ComponentRegistry,
  componentRegistry,
  registerNaiveUIComponents,
} from './registry'
import { createTextNode } from './schema'
import { isComponentSchemaNode, type ComponentMetadata } from './types'

const Stub = defineComponent({ setup: () => () => h('div') })

function metadata(overrides: Partial<ComponentMetadata> = {}): ComponentMetadata {
  return {
    name: 'AcmeWidget',
    label: 'Widget',
    description: 'A widget',
    component: Stub,
    propsSchema: [],
    defaultProps: {},
    configured: true,
    source: 'custom',
    ...overrides,
  }
}

describe('ComponentRegistry', () => {
  it('rejects duplicate registration and unknown lookups', () => {
    const registry = new ComponentRegistry()
    registry.registerComponent(metadata())

    expect(() => registry.registerComponent(metadata())).toThrow(/already registered/)
    expect(() => registry.mergeMetadata('Missing', {})).toThrow(/not registered/)
    expect(() => registry.createNode('Missing')).toThrow(/not registered/)
    expect(registry.hasComponent('AcmeWidget')).toBe(true)
    expect(registry.unregisterComponent('AcmeWidget')).toBe(true)
    expect(registry.unregisterComponent('AcmeWidget')).toBe(false)
  })

  it('merges metadata overrides and marks the component configured', () => {
    const registry = new ComponentRegistry()
    registry.registerComponent(metadata({ configured: false, label: 'Raw' }))

    registry.mergeMetadata('AcmeWidget', {
      label: 'Polished',
      defaultProps: { title: 'Hi' },
    })

    const merged = registry.getComponent('AcmeWidget')
    expect(merged?.label).toBe('Polished')
    expect(merged?.configured).toBe(true)
    expect(merged?.component).toBe(Stub)
  })

  it('lists configured components first, then by label', () => {
    const registry = new ComponentRegistry()
    registry.registerComponent(metadata({ name: 'ZRaw', label: 'Alpha', configured: false }))
    registry.registerComponent(metadata({ name: 'BConf', label: 'Beta' }))
    registry.registerComponent(metadata({ name: 'AConf', label: 'Alpha' }))
    registry.registerComponent(metadata({ name: 'YRaw', label: 'Zeta', configured: false }))

    expect(registry.listComponents().map((item) => item.name)).toEqual([
      'AConf',
      'BConf',
      'ZRaw',
      'YRaw',
    ])
  })

  it('derives palette categories from the component source', () => {
    const registry = new ComponentRegistry()
    registry.registerComponent(metadata({ name: 'NThing', source: 'naive-ui' }))
    registry.registerComponent(metadata({ name: 'CustomThing', source: 'custom' }))
    registry.registerComponent(metadata({ name: 'PluginThing', source: 'plugin' }))
    registry.registerComponent(
      metadata({ name: 'GroupedThing', source: 'custom', category: 'Layout' }),
    )

    const categories = new Map(
      registry.listPaletteItems().map((item) => [item.type, item.category]),
    )
    expect(categories.get('NThing')).toBe('Naive UI')
    expect(categories.get('CustomThing')).toBe('Custom')
    expect(categories.get('PluginThing')).toBe('Plugin')
    expect(categories.get('GroupedThing')).toBe('Layout')
  })

  it('creates nodes with cloned defaults and fresh ids', () => {
    const registry = new ComponentRegistry()
    registry.registerComponent(
      metadata({
        defaultProps: { options: [{ label: 'Home', key: 'home' }] },
        createChildren: () => [createTextNode('Hello')],
      }),
    )

    const first = registry.createNode('AcmeWidget')
    const second = registry.createNode('AcmeWidget')
    if (!isComponentSchemaNode(first) || !isComponentSchemaNode(second)) {
      throw new Error('expected component nodes')
    }

    expect(first.id).not.toBe(second.id)
    expect(first.children[0]?.id).not.toBe(second.children[0]?.id)

    const options = first.props.options as Array<{ label: string }>
    options[0].label = 'Mutated'
    expect(second.props.options).toEqual([{ label: 'Home', key: 'home' }])
    expect(registry.getComponent('AcmeWidget')?.defaultProps.options).toEqual([
      { label: 'Home', key: 'home' },
    ])
  })
})

describe('Naive UI registration', () => {
  it('is idempotent and preserves configured metadata overrides', () => {
    const before = componentRegistry.getComponent('NButton')
    expect(before?.configured).toBe(true)
    expect(before?.defaultProps).toMatchObject({ type: 'primary' })

    registerNaiveUIComponents()
    registerNaiveUIComponents()

    const after = componentRegistry.getComponent('NButton')
    expect(after).toBe(before)
    expect(after?.configured).toBe(true)
    expect(after?.propsSchema.length).toBeGreaterThan(0)

    const node = componentRegistry.createNode('NButton')
    if (!isComponentSchemaNode(node)) {
      throw new Error('expected a component node')
    }
    expect(node.props).toMatchObject({ type: 'primary', size: 'medium' })
    expect(node.children).toHaveLength(1)
  })
})

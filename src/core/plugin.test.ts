import { defineComponent, h } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'

import { createComponentNode, createPageSchema } from './schema'
import {
  collectGeneratorHooks,
  definePlugin,
  getPropertyEditor,
  installPlugin,
  listInstalledPlugins,
  uninstallPlugin,
} from './plugin'
import { ComponentRegistry } from './registry'
import { createVueSfcSource } from '../generator/vue'

const Widget = defineComponent({ setup: () => () => h('div', 'widget') })

function makePlugin(name = 'test-plugin') {
  return definePlugin({
    name,
    version: '1.0.0',
    components: [
      {
        name: 'AcmeWidget',
        label: 'Widget',
        description: 'Third-party widget',
        component: Widget,
        importSource: '@acme/widgets',
        propsSchema: [{ name: 'title', label: 'Title', type: 'text' }],
        defaultProps: { title: 'Hi' },
      },
    ],
    propertyEditors: [{ id: 'acme-editor', label: 'Editor', component: Widget }],
    generator: {
      tagName: (name) => (name === 'AcmeWidget' ? 'acme-widget' : undefined),
      transformSource: (source) => `<!-- generated -->\n${source}`,
    },
  })
}

afterEach(() => {
  for (const { plugin } of listInstalledPlugins()) uninstallPlugin(plugin.name)
})

describe('plugin API', () => {
  it('registers components and editors, then uninstalls cleanly', () => {
    const registry = new ComponentRegistry()
    installPlugin(makePlugin(), registry)

    const metadata = registry.getComponent('AcmeWidget')
    expect(metadata?.source).toBe('plugin')
    expect(metadata?.pluginName).toBe('test-plugin')
    expect(registry.listPaletteItems()[0]?.category).toBe('Plugin')
    expect(getPropertyEditor('acme-editor')).toBeDefined()
    expect(registry.createNode('AcmeWidget').type).toBe('AcmeWidget')

    expect(uninstallPlugin('test-plugin', registry)).toBe(true)
    expect(registry.hasComponent('AcmeWidget')).toBe(false)
    expect(getPropertyEditor('acme-editor')).toBeUndefined()
  })

  it('rejects duplicate installs and rolls back partial registration', () => {
    const registry = new ComponentRegistry()
    installPlugin(makePlugin(), registry)
    expect(() => installPlugin(makePlugin(), registry)).toThrow('already installed')

    const conflicting = definePlugin({
      name: 'conflicting',
      version: '1.0.0',
      components: [
        {
          name: 'OtherWidget',
          label: 'Other',
          description: 'x',
          component: Widget,
          propsSchema: [],
          defaultProps: {},
        },
        {
          name: 'AcmeWidget',
          label: 'Dup',
          description: 'x',
          component: Widget,
          propsSchema: [],
          defaultProps: {},
        },
      ],
    })
    expect(() => installPlugin(conflicting, registry)).toThrow('already registered')
    expect(registry.hasComponent('OtherWidget')).toBe(false)
  })

  it('feeds generator hooks and plugin import sources into SFC output', () => {
    const registry = new ComponentRegistry()
    installPlugin(makePlugin(), registry)

    const page = createPageSchema('Demo', [
      createComponentNode('AcmeWidget', { title: 'Hi' }),
      createComponentNode('NButton', { type: 'primary' }),
    ])
    const source = createVueSfcSource(page, {
      plugins: collectGeneratorHooks(),
      componentImport: (name) => {
        const metadata = registry.getComponent(name)
        return metadata?.importSource
          ? { source: metadata.importSource, kind: metadata.importKind }
          : undefined
      },
    })

    expect(source).toContain("import { AcmeWidget } from '@acme/widgets'")
    expect(source).toContain("import { NButton } from 'naive-ui'")
    expect(source).toContain('<acme-widget title="Hi" />')
    expect(source.startsWith('<!-- generated -->')).toBe(true)
  })

  it('supports default imports for plugin components', () => {
    const page = createPageSchema('Demo', [createComponentNode('StatCard', {})])
    const source = createVueSfcSource(page, {
      componentImport: () => ({ source: './components/StatCard.vue', kind: 'default' }),
    })
    expect(source).toContain("import StatCard from './components/StatCard.vue'")
    expect(source).toContain('<stat-card />')
  })
})

import type { Component } from 'vue'

import { componentRegistry, type ComponentRegistry } from './registry'
import type {
  ComponentMetadata,
  ComponentSchemaNode,
  PageSchema,
  SchemaNode,
} from './types'

/**
 * NaiveN plugin API (v0.4).
 *
 * A plugin packages third-party components, custom property editors and
 * generator hooks behind one installable unit:
 *
 * ```ts
 * import { definePlugin, installPlugin } from './core/plugin'
 *
 * installPlugin(definePlugin({
 *   name: 'acme-widgets',
 *   version: '1.0.0',
 *   components: [{
 *     name: 'AcmeStat',
 *     label: 'Stat',
 *     description: 'KPI stat card',
 *     component: AcmeStat,
 *     importSource: '@acme/widgets',
 *     propsSchema: [{ name: 'label', label: 'Label', type: 'text' }],
 *     defaultProps: { label: 'Users' },
 *   }],
 * }))
 * ```
 */

export interface PluginComponent extends Omit<
  ComponentMetadata,
  'configured' | 'source' | 'pluginName'
> {
  configured?: boolean
}

export interface PropertyEditorDefinition {
  /** Id referenced by PropertySchema.editor when type is 'custom'. */
  id: string
  label: string
  /**
   * Editor component. Receives `modelValue` and `field` props and emits
   * `update:modelValue` with a schema-compatible value.
   */
  component: Component
}

export interface GeneratorHooks {
  /** Override the import module for a component type. */
  importSource?: (componentName: string) => string | undefined
  /** Override the generated tag name for a component type. */
  tagName?: (componentName: string) => string | undefined
  /** Transform a node before it is rendered (return undefined to drop it). */
  transformNode?: (node: ComponentSchemaNode) => ComponentSchemaNode | undefined
  /** Post-process the generated SFC source. */
  transformSource?: (source: string, page: PageSchema) => string
}

export interface NaiveNPlugin {
  name: string
  version: string
  description?: string
  components?: readonly PluginComponent[]
  propertyEditors?: readonly PropertyEditorDefinition[]
  generator?: GeneratorHooks
  /** Called after components/editors are registered. */
  install?: (context: PluginContext) => void
  /** Called when the plugin is uninstalled, before deregistration. */
  uninstall?: (context: PluginContext) => void
}

export interface PluginContext {
  registry: ComponentRegistry
  plugin: NaiveNPlugin
}

export interface InstalledPlugin {
  plugin: NaiveNPlugin
  componentNames: string[]
  editorIds: string[]
}

const installedPlugins = new Map<string, InstalledPlugin>()
const propertyEditors = new Map<string, PropertyEditorDefinition & { pluginName: string }>()

export function definePlugin(plugin: NaiveNPlugin): NaiveNPlugin {
  if (!plugin.name.trim()) {
    throw new Error('Plugin name must not be empty.')
  }
  if (!plugin.version.trim()) {
    throw new Error(`Plugin "${plugin.name}" must declare a version.`)
  }
  return plugin
}

export function installPlugin(
  plugin: NaiveNPlugin,
  registry: ComponentRegistry = componentRegistry,
): InstalledPlugin {
  definePlugin(plugin)

  if (installedPlugins.has(plugin.name)) {
    throw new Error(`Plugin "${plugin.name}" is already installed.`)
  }

  const componentNames: string[] = []
  const editorIds: string[] = []

  try {
    for (const editor of plugin.propertyEditors ?? []) {
      if (propertyEditors.has(editor.id)) {
        throw new Error(`Property editor "${editor.id}" is already registered.`)
      }
      propertyEditors.set(editor.id, { ...editor, pluginName: plugin.name })
      editorIds.push(editor.id)
    }

    for (const component of plugin.components ?? []) {
      registry.registerComponent({
        ...component,
        configured: component.configured ?? true,
        source: 'plugin',
        pluginName: plugin.name,
        category: component.category ?? 'Plugin',
      })
      componentNames.push(component.name)
    }

    plugin.install?.({ registry, plugin })
  } catch (error) {
    // Roll back partial registration so a failed install leaves no trace.
    for (const name of componentNames) registry.unregisterComponent(name)
    for (const id of editorIds) propertyEditors.delete(id)
    throw error
  }

  const installed: InstalledPlugin = { plugin, componentNames, editorIds }
  installedPlugins.set(plugin.name, installed)
  return installed
}

export function uninstallPlugin(
  name: string,
  registry: ComponentRegistry = componentRegistry,
): boolean {
  const installed = installedPlugins.get(name)
  if (!installed) return false

  installed.plugin.uninstall?.({ registry, plugin: installed.plugin })
  for (const componentName of installed.componentNames) {
    registry.unregisterComponent(componentName)
  }
  for (const id of installed.editorIds) propertyEditors.delete(id)
  installedPlugins.delete(name)
  return true
}

export function listInstalledPlugins(): InstalledPlugin[] {
  return [...installedPlugins.values()]
}

export function getPropertyEditor(id: string): PropertyEditorDefinition | undefined {
  return propertyEditors.get(id)
}

export function listPropertyEditors(): PropertyEditorDefinition[] {
  return [...propertyEditors.values()]
}

/** Generator hooks from every installed plugin, in install order. */
export function collectGeneratorHooks(): GeneratorHooks[] {
  return listInstalledPlugins()
    .map(({ plugin }) => plugin.generator)
    .filter((hooks): hooks is GeneratorHooks => Boolean(hooks))
}

export type { SchemaNode }

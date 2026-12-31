# Plugin API

NaiveN v0.4 adds a plugin API so third-party component packages can extend
the builder without forking it. A plugin bundles components, custom property
editors, and generator hooks behind one installable unit.

## Installing a plugin

```ts
import { definePlugin, installPlugin } from './core/plugin'

installPlugin(
  definePlugin({
    name: 'acme-widgets',
    version: '1.0.0',
    components: [
      {
        name: 'AcmeStat',
        label: 'Stat',
        description: 'KPI stat card',
        component: AcmeStat,
        category: 'Data',
        importSource: '@acme/widgets',
        importKind: 'named', // or 'default'
        propsSchema: [
          { name: 'label', label: 'Label', type: 'text', defaultValue: 'Users' },
          { name: 'accent', label: 'Accent', type: 'color', defaultValue: '#18a058' },
        ],
        defaultProps: { label: 'Users', accent: '#18a058' },
      },
    ],
  }),
)
```

Installed components appear in the palette (grouped by `category`, default
`Plugin`), render on the canvas, edit in the inspector, and generate imports
from `importSource` in exported SFC code.

`uninstallPlugin(name)` deregisters everything the plugin added. Installing
the same plugin twice, or a component/editor that conflicts with an existing
registration, throws and rolls back partial registration.

## Custom property editors

Declare an editor in the plugin and reference it from a prop schema with
`type: 'custom'`:

```ts
propertyEditors: [{ id: 'accent-swatches', label: 'Accent', component: AccentEditor }]
// in propsSchema:
{ name: 'accent', label: 'Accent', type: 'custom', editor: 'accent-swatches' }
```

The editor component receives `modelValue` and `field` props and emits
`update:modelValue` with a schema-compatible value (string, number, boolean,
null, array, or plain object). Built-in editor types are `text`, `number`,
`boolean`, `select`, `json`, and `color`.

## Generator hooks

```ts
generator: {
  importSource: (name) => (name.startsWith('Acme') ? '@acme/widgets' : undefined),
  tagName: (name) => (name === 'AcmeStat' ? 'acme-stat' : undefined),
  transformNode: (node) => node, // return undefined to drop the node
  transformSource: (source, page) => source,
}
```

Hooks from all installed plugins run in install order during SFC generation.
They can also be passed directly to `generateVueSfc(page, { plugins: [...] })`.
`transformNode` runs on every component node in the tree, not just top-level
ones; returning `undefined` drops that node and its subtree, and dropped or
rewritten nodes are reflected in the generated imports and event-handler
stubs as well as the template.

## Lifecycle

Optional `install` / `uninstall` callbacks receive `{ registry, plugin }` for
setup and teardown beyond declarative registration.

## Example

`src/plugins/example-stat.ts` is a bundled example: a `StatCard` component
with a custom accent-swatch editor, installed in `src/main.ts`.

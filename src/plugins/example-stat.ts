import { defineComponent, h } from 'vue'

import { definePlugin } from '../core/plugin'

/**
 * Bundled example plugin: proves the v0.4 plugin API end to end.
 * Registers a third-party style StatCard component plus a custom
 * property editor, and tells the generator where to import it from.
 */

export const StatCard = defineComponent({
  name: 'StatCard',
  props: {
    label: { type: String, default: 'Active users' },
    value: { type: String, default: '12,480' },
    delta: { type: String, default: '+8.2%' },
    accent: { type: String, default: '#18a058' },
  },
  setup(props) {
    return () =>
      h(
        'div',
        {
          style: {
            border: '1px solid rgb(148 163 184 / 0.35)',
            borderRadius: '14px',
            padding: '18px 20px',
            background: 'linear-gradient(135deg, rgb(24 160 88 / 0.08), transparent 55%)',
          },
        },
        [
          h('p', { style: { margin: 0, fontSize: '12px', opacity: 0.65 } }, props.label),
          h(
            'p',
            { style: { margin: '6px 0 2px', fontSize: '28px', fontWeight: 700 } },
            props.value,
          ),
          h('p', { style: { margin: 0, fontSize: '13px', color: props.accent, fontWeight: 600 } }, props.delta),
        ],
      )
  },
})

const AccentEditor = defineComponent({
  name: 'AccentEditor',
  props: {
    modelValue: { type: String, default: '#18a058' },
  },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const swatches = ['#18a058', '#2080f0', '#f0a020', '#d03050', '#7c3aed']
    return () =>
      h(
        'div',
        { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
        swatches.map((color) =>
          h('button', {
            type: 'button',
            'aria-label': `Accent ${color}`,
            style: {
              width: '26px',
              height: '26px',
              borderRadius: '999px',
              background: color,
              border: props.modelValue === color ? '2px solid currentColor' : '2px solid transparent',
              cursor: 'pointer',
            },
            onClick: () => emit('update:modelValue', color),
          }),
        ),
      )
  },
})

export const exampleStatPlugin = definePlugin({
  name: 'naiven-example-stat',
  version: '0.4.0',
  description: 'Example third-party component package',
  components: [
    {
      name: 'StatCard',
      label: 'Stat Card',
      description: 'KPI metric card (example plugin)',
      component: StatCard,
      category: 'Plugin',
      importSource: './components/StatCard.vue',
      importKind: 'default',
      propsSchema: [
        { name: 'label', label: 'Label', type: 'text', defaultValue: 'Active users' },
        { name: 'value', label: 'Value', type: 'text', defaultValue: '12,480' },
        { name: 'delta', label: 'Delta', type: 'text', defaultValue: '+8.2%' },
        {
          name: 'accent',
          label: 'Accent',
          type: 'custom',
          editor: 'accent-swatches',
          defaultValue: '#18a058',
        },
      ],
      defaultProps: {
        label: 'Active users',
        value: '12,480',
        delta: '+8.2%',
        accent: '#18a058',
      },
    },
  ],
  propertyEditors: [
    { id: 'accent-swatches', label: 'Accent swatches', component: AccentEditor },
  ],
})

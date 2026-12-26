import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

import {
  createComponentNode,
  createPageSchema,
  createTextNode,
  findSchemaNode,
  removeSchemaNode,
  updateSchemaNode,
} from '../src/core/schema'

test('page schema stays JSON-serializable', () => {
  const page = createPageSchema('Demo', [
    createComponentNode('NButton', { type: 'primary' }, [createTextNode('Save')]),
  ])

  assert.deepEqual(JSON.parse(JSON.stringify(page)), page)
  assert.equal(page.version, 1)
  assert.equal(page.children[0]?.type, 'NButton')
})

test('schema nodes can be found, updated and removed', () => {
  const text = createTextNode('Before')
  const page = createPageSchema('Demo', [
    createComponentNode('NCard', {}, [text]),
  ])

  assert.equal(findSchemaNode(page.children, text.id)?.id, text.id)
  assert.equal(
    updateSchemaNode(page.children, text.id, (node) => {
      if ('value' in node) {
        node.value = 'After'
      }
    }),
    true,
  )
  assert.equal(removeSchemaNode(page.children, text.id), true)
  assert.equal(findSchemaNode(page.children, text.id), undefined)
})

test('builder chrome uses Naive theme tokens, not hand-written palettes', () => {
  const root = path.resolve(__dirname, '../..')
  const files = [
    'src/style.css',
    ...readdirSync(path.join(root, 'src/builder')).map((name) => `src/builder/${name}`),
    'src/property/PropertyPanel.vue',
    'src/renderer/ComponentRenderer.vue',
    'src/generator/CodePreview.vue',
  ]
  const forbidden = /linear-gradient|radial-gradient|backdrop-filter|slate-|emerald-/

  for (const file of files) {
    assert.doesNotMatch(readFileSync(path.join(root, file), 'utf8'), forbidden, file)
  }
})

test('vue SFC generator emits the page markup', async () => {
  const { generateVueSfc } = await import('../src/generator/vue')
  const page = createPageSchema('Demo', [
    createComponentNode('NButton', { type: 'primary' }, [createTextNode('Save')]),
  ])
  const code = await generateVueSfc(page)

  assert.match(code, /<template>/)
  assert.match(code, /naive-ui/)
  assert.match(code, /Save/)
})

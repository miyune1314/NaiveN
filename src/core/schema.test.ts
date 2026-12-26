import { describe, expect, it } from 'vitest'

import { isTextSchemaNode } from './types'
import {
  cloneSchemaValue,
  createComponentNode,
  createPageSchema,
  createSchemaId,
  createTextNode,
  findSchemaNode,
  removeSchemaNode,
  updateSchemaNode,
} from './schema'

describe('schema helpers', () => {
  it('creates unique prefixed ids', () => {
    const a = createSchemaId('node')
    const b = createSchemaId('node')
    expect(a).toMatch(/^node-/)
    expect(a).not.toBe(b)
  })

  it('creates text and component nodes with cloned inputs', () => {
    const props = { type: 'primary' }
    const child = createTextNode('Hello')
    const node = createComponentNode('NButton', props, [child])
    props.type = 'error'
    if (child.type === 'text') child.value = 'Changed'
    expect(node.type).toBe('NButton')
    expect(node.props).toEqual({ type: 'primary' })
    expect(node.children[0]).toMatchObject({ type: 'text', value: 'Hello' })
  })

  it('creates a versioned page schema', () => {
    const page = createPageSchema('Home', [createTextNode('Hi')])
    expect(page.version).toBe(1)
    expect(page.name).toBe('Home')
    expect(page.children).toHaveLength(1)
  })

  it('finds, updates, and removes nested nodes', () => {
    const leaf = createTextNode('Leaf')
    const tree = [createComponentNode('NCard', {}, [leaf])]
    expect(findSchemaNode(tree, leaf.id)).toMatchObject({ value: 'Leaf' })
    expect(
      updateSchemaNode(tree, leaf.id, (node) => {
        if (isTextSchemaNode(node)) node.value = 'Updated'
      }),
    ).toBe(true)
    expect(findSchemaNode(tree, leaf.id)).toMatchObject({ value: 'Updated' })
    expect(removeSchemaNode(tree, leaf.id)).toBe(true)
    expect(findSchemaNode(tree, leaf.id)).toBeUndefined()
    expect(removeSchemaNode(tree, 'missing')).toBe(false)
  })

  it('deep-clones schema values', () => {
    const source = { nested: { list: [1, 2] } }
    const copy = cloneSchemaValue(source)
    copy.nested.list.push(3)
    expect(source.nested.list).toEqual([1, 2])
  })
})

import { describe, expect, it } from 'vitest'

import { createComponentNode, createPageSchema, createTextNode } from '../core/schema'
import { createVueSfcSource, generateVueSfc } from './vue'

describe('Vue SFC generator', () => {
  it('imports Naive UI components and renders kebab-case tags', () => {
    const page = createPageSchema('Demo', [
      createComponentNode('NButton', { type: 'primary' }, [createTextNode('Save')]),
    ])
    const source = createVueSfcSource(page)
    expect(source).toContain("import { NButton } from 'naive-ui'")
    expect(source).toContain('<n-button type="primary">')
    expect(source).toContain('Save')
  })

  it('escapes text and attribute values', () => {
    const page = createPageSchema('Demo', [
      createComponentNode('NAlert', { title: 'a "b" <c>' }, [createTextNode('<script>')]),
    ])
    const source = createVueSfcSource(page)
    expect(source).toContain('&lt;script&gt;')
    expect(source).toContain('&quot;b&quot;')
    expect(source).not.toContain('<script>\n')
  })

  it('renders boolean and bound props', () => {
    const page = createPageSchema('Demo', [
      createComponentNode('NButton', { disabled: true, loading: false, count: 3 }),
    ])
    const source = createVueSfcSource(page)
    expect(source).toContain('disabled')
    expect(source).toContain(":loading='false'")
    expect(source).toContain(":count='3'")
  })

  it('stubs event handlers and rejects invalid references', () => {
    const node = createComponentNode('NButton', {}, [createTextNode('Go')])
    node.events = { click: 'handleClick' }
    const source = createVueSfcSource(createPageSchema('Demo', [node]))
    expect(source).toContain('@click="handleClick"')
    expect(source).toContain('function handleClick(): void {}')

    const bad = createComponentNode('NButton')
    bad.events = { click: 'alert(1)' }
    expect(() => createVueSfcSource(createPageSchema('Demo', [bad]))).toThrow(
      /Invalid event handler/,
    )
  })

  it('applies plugin transformNode to nested nodes, imports, and stubs', () => {
    const secret = createComponentNode('NTag', {}, [createTextNode('Secret')])
    secret.events = { click: 'handleSecret' }
    const card = createComponentNode('NCard', {}, [
      createComponentNode('NButton', { type: 'primary' }, [createTextNode('Save')]),
      secret,
    ])
    const page = createPageSchema('Demo', [card])

    const source = createVueSfcSource(page, {
      plugins: [
        {
          transformNode: (node) => {
            if (node.type === 'NTag') return undefined
            if (node.type === 'NButton') {
              return { ...node, props: { ...node.props, type: 'error' } }
            }
            return node
          },
        },
      ],
    })

    expect(source).toContain('<n-button type="error">')
    expect(source).not.toContain('n-tag')
    expect(source).not.toContain('NTag')
    expect(source).not.toContain('handleSecret')
    // The input page is left untouched.
    expect(card.children).toHaveLength(2)
  })

  it('renders an empty page and formats with Prettier', async () => {
    const source = await generateVueSfc(createPageSchema('Empty'))
    expect(source).toContain('<template>')
    expect(source).toContain('<div />')
  })
})

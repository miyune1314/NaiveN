import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

import { createComponentNode, createPageSchema, createTextNode } from '../core/schema'
import { createVueSfcSource, generateVueSfc } from './vue'

function expectCompiles(source: string): void {
  const parsed = parse(source)
  expect(parsed.errors).toEqual([])
  expect(parsed.descriptor.template).toBeTruthy()
  expect(parsed.descriptor.script || parsed.descriptor.scriptSetup).toBeTruthy()
  expect(() => compileScript(parsed.descriptor, { id: 'generator-test' })).not.toThrow()
  const template = compileTemplate({
    source: parsed.descriptor.template!.content,
    filename: 'generated.vue',
    id: 'generator-test',
    compilerOptions: { bindingMetadata: {} },
  })
  expect(template.errors).toEqual([])
}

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
    expect(() => createVueSfcSource(createPageSchema('Demo', [bad]))).toThrow(/Invalid event handler/)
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
      plugins: [{
        transformNode: (node) => {
          if (node.type === 'NTag') return undefined
          if (node.type === 'NButton') return { ...node, props: { ...node.props, type: 'error' } }
          return node
        },
      }],
    })

    expect(source).toContain('<n-button type="error">')
    expect(source).not.toContain('n-tag')
    expect(source).not.toContain('NTag')
    expect(source).not.toContain('handleSecret')
    expect(card.children).toHaveLength(2)
  })

  it('renders an empty page and formats with Prettier', async () => {
    const source = await generateVueSfc(createPageSchema('Empty'))
    expect(source).toContain('<template>')
    expect(source).toContain('<div />')
  })

  it('escapes mustache pairs in plain and styled text and compiles literally', async () => {
    const page = createPageSchema('Mustache', [
      createComponentNode('NThing', {}, [
        createTextNode('{{ foo }}'),
        createTextNode('literal }} and {{ text', { color: 'red' }),
      ]),
    ])
    const source = createVueSfcSource(page)
    expect(source).toContain('&#123;&#123; foo &#125;&#125;')
    expect(source).toContain('literal &#125;&#125; and &#123;&#123; text')
    expectCompiles(source)
    const parsed = parse(source).descriptor
    const compiled = compileTemplate({ source: parsed.template!.content, filename: 'mustache.vue', id: 'm' })
    expect(compiled.code).toContain('{{ foo }}')
    expect(compiled.code).not.toContain('_ctx.foo')

    const formatted = await generateVueSfc(page)
    expect(formatted).toContain('&#123;&#123; foo &#125;&#125;')
    expectCompiles(formatted)
    const formattedTemplate = compileTemplate({
      source: parse(formatted).descriptor.template!.content,
      filename: 'formatted-mustache.vue',
      id: 'fm',
    })
    expect(formattedTemplate.code).toContain('{{ foo }}')
    expect(formattedTemplate.code).not.toContain('_ctx.foo')
  })

  it('wraps class-only text and compiles it', () => {
    const source = createVueSfcSource(createPageSchema('Class', [
      createComponentNode('NThing', {}, [createTextNode('word', { class: 'x' })]),
    ]))
    expect(source).toContain('<span class="x">word</span>')
    expectCompiles(source)
    // An empty class alone does not need a wrapper.
    const bare = createVueSfcSource(createPageSchema('Class', [
      createComponentNode('NThing', {}, [createTextNode('word', { class: '  ' })]),
    ]))
    expect(bare).not.toContain('<span')
  })

  it('merges string and record props.style after node style', () => {
    const stringNode = createComponentNode('NThing', { style: ' color: blue; width: 2px; ' })
    stringNode.style = { color: 'red', marginTop: 2 }
    const recordNode = createComponentNode('NThing', { style: { color: 'blue', '--x': 3 } })
    recordNode.style = { color: 'red', marginTop: 2 }
    const source = createVueSfcSource(createPageSchema('Style', [stringNode, recordNode]))
    expect(source).toContain('style="color: red; margin-top: 2; color: blue; width: 2px"')
    expect(source).toContain('style="color: red; margin-top: 2; color: blue; --x: 3"')
    expectCompiles(source)
  })

  it('rejects directive and reserved prop names', () => {
    for (const name of ['v-html', 'vIf', ':foo', '@click', '#default']) {
      expect(() => createVueSfcSource(createPageSchema('Bad', [createComponentNode('NThing', { [name]: 'x' })])))
        .toThrow(/Reserved Vue prop name/)
    }
    for (const name of ['ref', 'key', 'is']) {
      expect(() => createVueSfcSource(createPageSchema('Bad', [createComponentNode('NThing', { [name]: 'x' })])))
        .toThrow(/Reserved Vue prop name/)
    }
  })

  it('rejects duplicate rendered attributes including events', () => {
    expect(() => createVueSfcSource(createPageSchema('Bad', [createComponentNode('NThing', { fooBar: 'a', 'foo-bar': 'b' })])))
      .toThrow(/Duplicate rendered attribute "foo-bar"/)
    expect(() => createVueSfcSource(createPageSchema('Bad', [createComponentNode('NThing', { class: 'b', Class: 'a' })])))
      .toThrow(/Duplicate rendered attribute "class"/)
    const eventNode = createComponentNode('NThing')
    eventNode.events = { click: 'one', Click: 'two' }
    expect(() => createVueSfcSource(createPageSchema('Bad', [eventNode])))
      .toThrow(/Duplicate rendered attribute/)
  })

  it('rejects reserved handler identifiers and imported name collisions', () => {
    const reserved = createComponentNode('NThing')
    reserved.events = { click: 'delete' }
    expect(() => createVueSfcSource(createPageSchema('Bad', [reserved]))).toThrow(/reserved word/)

    const collision = createComponentNode('NButton')
    collision.events = { click: 'NButton' }
    expect(() => createVueSfcSource(createPageSchema('Bad', [collision]))).toThrow(/conflicts with an imported component/)
    // Member references do not create script stubs.
    const member = createComponentNode('foo-bar')
    member.events = { click: 'form.submit' }
    expect(createVueSfcSource(createPageSchema('Good', [member]))).not.toContain('function form.submit')
    // But a member reference rooted at a reserved word is not a valid expression.
    const reservedRoot = createComponentNode('foo-bar')
    reservedRoot.events = { click: 'delete.foo' }
    expect(() => createVueSfcSource(createPageSchema('Bad', [reservedRoot]))).toThrow(/reserved word/)
  })

  it('rejects invalid imported component names and escapes import sources', () => {
    expect(() => createVueSfcSource(createPageSchema('Bad', [createComponentNode('not-valid')] ), {
      componentImport: () => ({ source: 'pkg', kind: 'named' }),
    })).toThrow(/Invalid imported component identifier/)

    const page = createPageSchema('Quote', [createComponentNode('NThing')])
    const source = createVueSfcSource(page, { componentImport: () => "some'package\\folder" })
    expect(source).toContain("from 'some\\'package\\\\folder'")
    expectCompiles(source)
  })

  it('rejects non-finite prop and style numbers', () => {
    const nonFinite = createComponentNode('NThing')
    const nonFinitePage = createPageSchema('Bad', [nonFinite])
    if ('props' in nonFinitePage.children[0]) {
      nonFinitePage.children[0].props.nested = [1, { value: Number.NaN }]
    }
    expect(() => createVueSfcSource(nonFinitePage)).toThrow(/Non-finite number/)
    const infinity = createComponentNode('NThing')
    const infinityPage = createPageSchema('Bad', [infinity])
    if ('props' in infinityPage.children[0]) infinityPage.children[0].style = { width: Number.POSITIVE_INFINITY }
    expect(() => createVueSfcSource(infinityPage)).toThrow(/Non-finite style number/)
    const badProp = createComponentNode('NThing')
    const badPropPage = createPageSchema('Bad', [badProp])
    if ('props' in badPropPage.children[0]) badPropPage.children[0].props.count = Number.NEGATIVE_INFINITY
    expect(() => createVueSfcSource(badPropPage)).toThrow(/Non-finite number/)
  })

  it('rejects invalid style prop types and nested values', () => {
    for (const style of [3, false, [], { color: false }, { color: null }, { nested: [] }]) {
      const node = createComponentNode('NThing', { style: style as never })
      expect(() => createVueSfcSource(createPageSchema('Bad', [node]))).toThrow(/Invalid style prop/)
    }
  })

  it('rejects style entries that break out of a single declaration', () => {
    // The canvas applies a style record entry as one declaration, so a
    // name or value carrying extra declarations must not reach the
    // exported `style="..."` attribute, where they would take effect.
    const badStyles: Record<string, string>[] = [
      { 'color: blue; position': 'fixed' },
      { color: 'red; position: fixed; inset: 0' },
      { color: 'red } body { display: none' },
      // Unterminated constructs would swallow later declarations.
      { content: '"unterminated' },
      { color: 'red /* unterminated' },
      { width: 'calc(100% - 2px' },
      { color: 'red\\' },
    ]
    for (const style of badStyles) {
      const node = createComponentNode('NThing')
      node.style = style
      expect(() => createVueSfcSource(createPageSchema('Bad', [node])))
        .toThrow(/Invalid node (property name|value for style property)/)
      const recordNode = createComponentNode('NThing', { style })
      expect(() => createVueSfcSource(createPageSchema('Bad', [recordNode])))
        .toThrow(/Invalid style prop (property name|value for style property)/)
    }
  })

  it('keeps legitimate style values with quoted or parenthesized semicolons', () => {
    const node = createComponentNode('NThing')
    node.style = {
      content: '";"',
      backgroundImage: 'url(data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)',
      fontFamily: "'Segoe UI', sans-serif",
      width: 'calc(100% - 2px)',
      '--accent': 'red /* brand */',
    }
    const source = createVueSfcSource(createPageSchema('Good', [node]))
    expect(source).toContain('content: &quot;;&quot;')
    expect(source).toContain('background-image: url(data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)')
    expect(source).toContain('--accent: red /* brand */')
    expectCompiles(source)
  })

  it('keeps the normal page output shape', () => {
    const source = createVueSfcSource(createPageSchema('Demo', [
      createComponentNode('NButton', { type: 'primary' }, [createTextNode('Save')]),
    ]))
    expect(source).toBe([
      '<script setup lang="ts">',
      "import { NButton } from 'naive-ui'",
      '</script>',
      '',
      '<template>',
      '  <n-button type="primary">',
      '    Save',
      '  </n-button>',
      '</template>',
    ].join('\n'))
  })
})

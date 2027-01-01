import type { Options } from 'prettier'
import { format } from 'prettier/standalone'
import * as babelPlugin from 'prettier/plugins/babel'
import * as estreePlugin from 'prettier/plugins/estree'
import * as htmlPlugin from 'prettier/plugins/html'
import * as typescriptPlugin from 'prettier/plugins/typescript'

import {
  isComponentSchemaNode,
  isTextSchemaNode,
  type ComponentSchemaNode,
  type PageSchema,
  type SchemaNode,
  type SchemaProps,
  type SchemaStyle,
  type SchemaValue,
} from '../core/types'

export type ComponentImportSourceResolver = (componentName: string) => string | undefined
export type ComponentTagNameResolver = (componentName: string) => string
export type VueSfcPrettierOptions = Omit<Options, 'parser' | 'plugins'>

export interface ComponentImport {
  source: string
  kind?: 'named' | 'default'
}

export type ComponentImportResolver = (
  componentName: string,
) => ComponentImport | string | undefined

/** Structural subset of the plugin generator hooks (see core/plugin). */
export interface GeneratorPluginHooks {
  importSource?: (componentName: string) => string | undefined
  tagName?: (componentName: string) => string | undefined
  transformNode?: (node: ComponentSchemaNode) => ComponentSchemaNode | undefined
  transformSource?: (source: string, page: PageSchema) => string
}

export interface GenerateVueSfcOptions {
  componentImportSource?: ComponentImportSourceResolver
  /** Richer resolver that can also declare default imports (plugin components). */
  componentImport?: ComponentImportResolver
  componentTagName?: ComponentTagNameResolver
  /** Generator hooks contributed by installed plugins. */
  plugins?: readonly GeneratorPluginHooks[]
  format?: boolean
  prettierOptions?: VueSfcPrettierOptions
}

type ImportGroups = Map<string, { named: Set<string>; defaults: Set<string> }>

const defaultPrettierOptions: VueSfcPrettierOptions = {
  semi: false,
  singleQuote: true,
}

const validAttributeNamePattern = /^[A-Za-z_:][A-Za-z0-9:._-]*$/
const validHandlerReferencePattern = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/
const validHandlerIdentifierPattern = /^[A-Za-z_$][\w$]*$/
const reservedJavaScriptIdentifiers = new Set([
  'arguments', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
  'default', 'delete', 'do', 'else', 'enum', 'eval', 'export', 'extends', 'false', 'finally',
  'for', 'function', 'if', 'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'new',
  'null', 'package', 'private', 'protected', 'public', 'return', 'static', 'super', 'switch',
  'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield',
])

function isBuilderStyleProperty(name: string): boolean {
  return name.startsWith('--naiven-')
}

function defaultComponentImportSource(componentName: string): string | undefined {
  return /^N[A-Z0-9]/.test(componentName) ? 'naive-ui' : undefined
}

function toKebabCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
}

function defaultComponentTagName(componentName: string): string {
  return toKebabCase(componentName)
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeText(value: string): string {
  return escapeHtmlText(value)
    .replace(/\{\{/g, '&#123;&#123;')
    .replace(/\}\}/g, '&#125;&#125;')
}

function escapeDoubleQuotedAttribute(value: string): string {
  return escapeHtmlText(value).replace(/"/g, '&quot;')
}

function escapeSingleQuotedAttribute(value: string): string {
  return escapeHtmlText(value).replace(/'/g, '&#39;')
}

function assertAttributeName(name: string): void {
  if (!validAttributeNamePattern.test(name)) {
    throw new Error(`Invalid Vue template attribute name: "${name}".`)
  }
}

function assertEventHandler(eventName: string, handler: string): void {
  assertAttributeName(eventName)

  if (!validHandlerReferencePattern.test(handler)) {
    throw new Error(`Invalid event handler reference for "${eventName}": "${handler}".`)
  }

  // A member reference rooted at a reserved word (delete.foo, this.foo)
  // is not a valid template expression either.
  if (reservedJavaScriptIdentifiers.has(handler.split('.')[0])) {
    throw new Error(
      `Invalid event handler reference for "${eventName}": "${handler}" starts with a reserved word.`,
    )
  }
}

function assertImportIdentifier(name: string): void {
  if (!validHandlerIdentifierPattern.test(name) || reservedJavaScriptIdentifiers.has(name)) {
    throw new Error(`Invalid imported component identifier: "${name}".`)
  }
}

function assertStubIdentifier(name: string): void {
  if (reservedJavaScriptIdentifiers.has(name)) {
    throw new Error(`Invalid event handler stub identifier: "${name}" is a reserved word.`)
  }
}

function assertSafePropName(name: string, attributeName: string): void {
  if (
    name.startsWith(':') || name.startsWith('@') || name.startsWith('#') ||
    attributeName.startsWith('v-') || attributeName === 'ref' ||
    attributeName === 'key' || attributeName === 'is'
  ) {
    throw new Error(`Reserved Vue prop name: "${name}".`)
  }
}

function isEmptyStyle(style?: SchemaStyle): boolean {
  if (!style) {
    return true
  }

  return Object.entries(style).every(
    ([name, value]) => name === 'class' || isBuilderStyleProperty(name) || value === undefined,
  )
}

function toCssPropertyName(name: string): string {
  if (name.startsWith('--')) {
    return name
  }

  return name.replace(/[A-Z]/g, (character) => `-${character.toLowerCase()}`)
}

function renderClassAttribute(style?: SchemaStyle, props?: SchemaProps): string | undefined {
  const classNames = [
    typeof props?.class === 'string' ? props.class : undefined,
    typeof style?.class === 'string' ? style.class : undefined,
  ].filter((value): value is string => Boolean(value?.trim()))

  if (classNames.length === 0) {
    return undefined
  }

  return `class="${escapeDoubleQuotedAttribute(classNames.join(' '))}"`
}

const validCssPropertyNamePattern = /^(?:--[A-Za-z_][A-Za-z0-9_-]*|-?[A-Za-z][A-Za-z0-9-]*)$/

/*
 * A style record entry is one declaration, and the canvas applies it
 * that way (object style binding), but the generator joins entries
 * into a single `style="..."` attribute. Without checks, a name like
 * `color: blue; position` or a value like `red; position: fixed`
 * smuggles extra declarations into the exported page that the canvas
 * never showed, and an unterminated quote, comment, or parenthesis
 * swallows every declaration joined after it. Reject those instead.
 * Semicolons inside quotes or parentheses stay legal, so values such
 * as `content: ";"` and `url(data:image/svg+xml;base64,...)` work.
 * (A string `props.style` is raw CSS text by design and is exempt.)
 */
function assertStyleDeclaration(name: string, value: string, context: string): void {
  if (!validCssPropertyNamePattern.test(toCssPropertyName(name))) {
    throw new Error(`Invalid ${context} property name "${name}".`)
  }

  let quote: string | undefined
  let depth = 0
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index]
    if (character === '\\') {
      // A trailing escape would escape the `;` joining the next
      // declaration and swallow it into this value.
      if (index + 1 >= value.length) {
        throw new Error(`Invalid ${context} value for style property "${name}".`)
      }
      index += 1
      continue
    }
    if (quote) {
      if (character === quote) {
        quote = undefined
      }
      continue
    }
    if (character === '"' || character === "'") {
      quote = character
    } else if (character === '/' && value[index + 1] === '*') {
      const commentEnd = value.indexOf('*/', index + 2)
      if (commentEnd === -1) {
        throw new Error(`Invalid ${context} value for style property "${name}".`)
      }
      index = commentEnd + 1
    } else if (character === '(' || character === '[') {
      depth += 1
    } else if (character === ')' || character === ']') {
      depth -= 1
      if (depth < 0) {
        throw new Error(`Invalid ${context} value for style property "${name}".`)
      }
    } else if (depth === 0 && (character === ';' || character === '{' || character === '}')) {
      throw new Error(`Invalid ${context} value for style property "${name}".`)
    }
  }
  if (quote || depth !== 0) {
    throw new Error(`Invalid ${context} value for style property "${name}".`)
  }
}

function styleDeclarations(style: Record<string, unknown>, context: string): string[] {
  const declarations: string[] = []

  for (const [name, value] of Object.entries(style)) {
    if (name === 'class' || isBuilderStyleProperty(name) || value === undefined) {
      continue
    }
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new Error(`Invalid ${context} value for style property "${name}".`)
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new Error(`Non-finite style number for property "${name}".`)
    }
    assertStyleDeclaration(name, String(value), context)
    declarations.push(`${toCssPropertyName(name)}: ${String(value)}`)
  }

  return declarations
}

function renderStyleAttribute(style: SchemaStyle | undefined, propsStyle: SchemaValue | undefined): string | undefined {
  const declarations = styleDeclarations(style ?? {}, 'node')

  if (propsStyle === null || propsStyle === undefined) {
    // Nothing to append.
  } else if (typeof propsStyle === 'string') {
    const appended = propsStyle.trim().replace(/;+$/, '').trim()
    if (appended) declarations.push(appended)
  } else if (typeof propsStyle === 'object' && !Array.isArray(propsStyle)) {
    for (const [name, value] of Object.entries(propsStyle)) {
      if (typeof value !== 'string' && typeof value !== 'number') {
        throw new Error(`Invalid style prop value for property "${name}".`)
      }
      if (typeof value === 'number' && !Number.isFinite(value)) {
        throw new Error(`Non-finite style number for property "${name}".`)
      }
    }
    declarations.push(...styleDeclarations(propsStyle, 'style prop'))
  } else {
    throw new Error('Invalid style prop: expected a string, record, null, or undefined.')
  }

  if (declarations.length === 0) {
    return undefined
  }

  return `style="${escapeDoubleQuotedAttribute(declarations.join('; '))}"`
}

function renderStaticAttribute(name: string, value: string): string {
  assertAttributeName(name)
  return `${name}="${escapeDoubleQuotedAttribute(value)}"`
}

function renderBoundAttribute(name: string, value: Exclude<SchemaValue, string>): string {
  assertAttributeName(name)

  return `:${name}='${escapeSingleQuotedAttribute(toJavaScriptExpression(value))}'`
}

interface RenderedAttribute {
  name: string
  source: string
}

function renderPropAttribute(name: string, value: SchemaValue | undefined): RenderedAttribute | undefined {
  if (value === undefined) {
    return undefined
  }

  const attributeName = toKebabCase(name)
  assertSafePropName(name, attributeName)

  if (typeof value === 'string') {
    return { name: attributeName, source: renderStaticAttribute(attributeName, value) }
  }

  if (value === true) {
    assertAttributeName(attributeName)
    return { name: attributeName, source: attributeName }
  }

  return { name: attributeName, source: renderBoundAttribute(attributeName, value) }
}

function renderEventAttribute(eventName: string, handler: string): string {
  assertEventHandler(eventName, handler)

  return `@${eventName}="${escapeDoubleQuotedAttribute(handler)}"`
}

function normalizedEventAttributeName(eventName: string): string {
  const camelized = eventName.replace(/-(\w)/g, (_match, character: string) => character.toUpperCase())
  return `@${camelized.charAt(0).toUpperCase()}${camelized.slice(1)}`
}

function toJavaScriptExpression(value: Exclude<SchemaValue, string>): string {
  assertFiniteNumbers(value, 'prop value')
  const expression = JSON.stringify(value)

  if (expression === undefined) {
    throw new Error('Unable to serialize schema value.')
  }

  return expression
}

function assertFiniteNumbers(value: SchemaValue, context: string): void {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error(`Non-finite number in ${context}.`)
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => assertFiniteNumbers(entry, context))
  } else if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach((entry) => assertFiniteNumbers(entry, context))
  }
}

function renderAttributes(node: ComponentSchemaNode | Extract<SchemaNode, { type: 'text' }>): string {
  const props = isComponentSchemaNode(node) ? node.props : undefined
  const events = isComponentSchemaNode(node) ? node.events : undefined
  const attributes: string[] = []
  const classAttribute = renderClassAttribute(node.style, props)
  const styleAttribute = renderStyleAttribute(node.style, props?.style)
  const renderedNames = new Set<string>()
  const addAttribute = (name: string, source: string): void => {
    if (renderedNames.has(name)) {
      throw new Error(`Duplicate rendered attribute "${name}".`)
    }
    renderedNames.add(name)
    attributes.push(source)
  }

  if (props) {
    for (const [name, value] of Object.entries(props)) {
      if (name === 'class' || name === 'style') {
        continue
      }

      const attribute = renderPropAttribute(name, value)

      if (attribute) {
        addAttribute(attribute.name, attribute.source)
      }
    }
  }

  if (classAttribute) {
    addAttribute('class', classAttribute)
  }

  if (styleAttribute) {
    addAttribute('style', styleAttribute)
  }

  if (events) {
    for (const [eventName, handler] of Object.entries(events)) {
      addAttribute(normalizedEventAttributeName(eventName), renderEventAttribute(eventName, handler))
    }
  }

  return attributes.length > 0 ? ` ${attributes.join(' ')}` : ''
}

function renderTextNode(node: SchemaNode, depth: number): string {
  if (!isTextSchemaNode(node)) {
    throw new Error(`Expected text node, received "${node.type}".`)
  }

  if (
    !node.style ||
    (isEmptyStyle(node.style) && !node.style.class?.trim())
  ) {
    return `${indent(depth)}${escapeText(node.value)}`
  }

  const attributes = renderAttributes(node)

  return `${indent(depth)}<span${attributes}>${escapeText(node.value)}</span>`
}

/**
 * Applies plugin `transformNode` hooks to the whole tree before imports,
 * event stubs, and markup are derived from it, so a transformed or dropped
 * node is reflected consistently in all three. Returning `undefined` from a
 * hook drops the node (and its subtree). The input page is not mutated.
 */
function transformNodes(
  nodes: readonly SchemaNode[],
  plugins: readonly GeneratorPluginHooks[],
): SchemaNode[] {
  if (plugins.length === 0) {
    return [...nodes]
  }

  const transformed: SchemaNode[] = []
  for (const rawNode of nodes) {
    if (!isComponentSchemaNode(rawNode)) {
      transformed.push(rawNode)
      continue
    }

    let node: ComponentSchemaNode | undefined = rawNode
    for (const hooks of plugins) {
      node = node && hooks.transformNode ? hooks.transformNode(node) : node
    }
    if (!node) {
      continue
    }

    transformed.push({ ...node, children: transformNodes(node.children, plugins) })
  }
  return transformed
}

function renderComponentNode(
  node: ComponentSchemaNode,
  depth: number,
  resolveTagName: ComponentTagNameResolver,
): string {
  const tagName = resolveTagName(node.type)
  assertAttributeName(tagName)

  const attributes = renderAttributes(node)
  const prefix = indent(depth)

  if (node.children.length === 0) {
    return `${prefix}<${tagName}${attributes} />`
  }

  const children = node.children
    .map((child) => renderSchemaNode(child, depth + 1, resolveTagName))
    .join('\n')

  return `${prefix}<${tagName}${attributes}>\n${children}\n${prefix}</${tagName}>`
}

function renderSchemaNode(
  node: SchemaNode,
  depth: number,
  resolveTagName: ComponentTagNameResolver,
): string {
  if (isTextSchemaNode(node)) {
    return renderTextNode(node, depth)
  }

  return renderComponentNode(node, depth, resolveTagName)
}

function indent(depth: number): string {
  return '  '.repeat(depth)
}

function collectImports(
  nodes: readonly SchemaNode[],
  resolveImport: (componentName: string) => ComponentImport | undefined,
  imports: ImportGroups,
): void {
  for (const node of nodes) {
    if (!isComponentSchemaNode(node)) {
      continue
    }

    const resolved = resolveImport(node.type)

    if (resolved) {
      assertImportIdentifier(node.type)
      const group = imports.get(resolved.source) ?? {
        named: new Set<string>(),
        defaults: new Set<string>(),
      }
      if (resolved.kind === 'default') group.defaults.add(node.type)
      else group.named.add(node.type)
      imports.set(resolved.source, group)
    }

    collectImports(node.children, resolveImport, imports)
  }
}

function collectEventHandlerIdentifiers(
  nodes: readonly SchemaNode[],
  identifiers: Set<string>,
): void {
  for (const node of nodes) {
    if (!isComponentSchemaNode(node)) {
      continue
    }

    for (const [eventName, handler] of Object.entries(node.events ?? {})) {
      assertEventHandler(eventName, handler)

      if (validHandlerIdentifierPattern.test(handler)) {
        assertStubIdentifier(handler)
        identifiers.add(handler)
      }
    }

    collectEventHandlerIdentifiers(node.children, identifiers)
  }
}

function renderImports(imports: ImportGroups): string {
  return [...imports.entries()]
    .sort(([leftSource], [rightSource]) => leftSource.localeCompare(rightSource))
    .flatMap(([source, group]) => {
      const lines: string[] = []
      for (const name of [...group.defaults].sort()) {
        lines.push(`import ${name} from '${escapeJavaScriptStringLiteral(source)}'`)
      }
      if (group.named.size > 0) {
        const names = [...group.named].sort((left, right) => left.localeCompare(right))
        lines.push(`import { ${names.join(', ')} } from '${escapeJavaScriptStringLiteral(source)}'`)
      }
      return lines
    })
    .join('\n')
}

function escapeJavaScriptStringLiteral(value: string): string {
  return value.replace(/[\\'\p{Cc}\u2028\u2029]/gu, (character) => {
    if (character === '\\') return '\\\\'
    if (character === "'") return "\\'"
    if (character === '\n') return '\\n'
    if (character === '\r') return '\\r'
    if (character === '\t') return '\\t'
    if (character === '\b') return '\\b'
    if (character === '\f') return '\\f'
    const code = character.charCodeAt(0).toString(16).padStart(4, '0')
    return `\\u${code}`
  })
}

function renderEventHandlerStubs(identifiers: ReadonlySet<string>): string {
  return [...identifiers]
    .sort((left, right) => left.localeCompare(right))
    .map((identifier) => `function ${identifier}(): void {}`)
    .join('\n\n')
}

function renderScriptSetup(imports: ImportGroups, eventHandlers: ReadonlySet<string>): string {
  const blocks = [
    renderImports(imports),
    renderEventHandlerStubs(eventHandlers),
  ].filter(Boolean)

  return `<script setup lang="ts">\n${blocks.join('\n\n')}\n</script>`
}

function renderTemplate(
  children: readonly SchemaNode[],
  resolveTagName: ComponentTagNameResolver,
): string {
  const rendered = children
    .map((node) => renderSchemaNode(node, 1, resolveTagName))
    .filter(Boolean)
  const body = rendered.length > 0 ? rendered.join('\n') : `${indent(1)}<div />`

  return `<template>\n${body}\n</template>`
}

interface NormalizedOptions {
  resolveImport: (componentName: string) => ComponentImport | undefined
  componentTagName: ComponentTagNameResolver
  plugins: readonly GeneratorPluginHooks[]
  format: boolean
  prettierOptions: VueSfcPrettierOptions
}

function normalizeOptions(options: GenerateVueSfcOptions): NormalizedOptions {
  const plugins = options.plugins ?? []
  const resolveImport = (componentName: string): ComponentImport | undefined => {
    const rich = options.componentImport?.(componentName)
    if (rich) return typeof rich === 'string' ? { source: rich } : rich
    const explicit = options.componentImportSource?.(componentName)
    if (explicit) return { source: explicit }
    for (const hooks of plugins) {
      const source = hooks.importSource?.(componentName)
      if (source) return { source }
    }
    const fallback = defaultComponentImportSource(componentName)
    return fallback ? { source: fallback } : undefined
  }
  const componentTagName = (componentName: string): string => {
    const explicit = options.componentTagName?.(componentName)
    if (explicit) return explicit
    for (const hooks of plugins) {
      const tag = hooks.tagName?.(componentName)
      if (tag) return tag
    }
    return defaultComponentTagName(componentName)
  }
  return {
    resolveImport,
    componentTagName,
    plugins,
    format: options.format ?? true,
    prettierOptions: {
      ...defaultPrettierOptions,
      ...options.prettierOptions,
    },
  }
}

export function createVueSfcSource(
  page: PageSchema,
  options: GenerateVueSfcOptions = {},
): string {
  const normalizedOptions = normalizeOptions(options)
  const imports: ImportGroups = new Map()
  const eventHandlers = new Set<string>()

  const children = transformNodes(page.children, normalizedOptions.plugins)
  collectImports(children, normalizedOptions.resolveImport, imports)
  collectEventHandlerIdentifiers(children, eventHandlers)

  const importedNames = new Set(
    [...imports.values()].flatMap((group) => [...group.named, ...group.defaults]),
  )
  for (const identifier of eventHandlers) {
    if (importedNames.has(identifier)) {
      throw new Error(`Event handler stub "${identifier}" conflicts with an imported component name.`)
    }
  }

  let source = [
    renderScriptSetup(imports, eventHandlers),
    renderTemplate(children, normalizedOptions.componentTagName),
  ].join('\n\n')

  for (const hooks of normalizedOptions.plugins) {
    if (hooks.transformSource) source = hooks.transformSource(source, page)
  }

  return source
}

export async function generateVueSfc(
  page: PageSchema,
  options: GenerateVueSfcOptions = {},
): Promise<string> {
  const normalizedOptions = normalizeOptions(options)
  const source = createVueSfcSource(page, options)

  if (!normalizedOptions.format) {
    return source
  }

  return format(source, {
    ...normalizedOptions.prettierOptions,
    parser: 'vue',
    plugins: [htmlPlugin, babelPlugin, typescriptPlugin, estreePlugin],
  })
}

export const generateVueSFC = generateVueSfc

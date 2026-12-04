// SPDX-License-Identifier: CECILL-C
// The registry (ADR 0003, section 3): checks the definitions given to `createEditor` and builds
// the schema, the commands and the node views from them, before any DOM is touched.
import { redo, undo } from 'prosemirror-history'
import { type Mark, type MarkSpec, type Node, type NodeSpec, Schema } from 'prosemirror-model'
import { baseDefinitions, RESERVED, type SchemaOptions } from './builtins.ts'
import {
  COMMONMARK_NAMES,
  type CommandFactory,
  type Definition,
  META,
  type Meta,
  type NodeViewFactory,
  type Validator,
} from './definitions.ts'
import { ConfigurationError } from './errors.ts'
import { type ImageCheck, imageCheck, type LinkCheck, linkCheck } from './urls.ts'

export type Registry = {
  readonly schema: Schema
  readonly commands: ReadonlyMap<string, CommandFactory>
  readonly nodeViews: Readonly<Record<string, NodeViewFactory>>
  /** Every definition, built-ins first, in registration order. */
  readonly definitions: readonly Definition[]
}

/** The commands of the frame: the history. */
const FRAME_COMMANDS: ReadonlyArray<[string, CommandFactory]> = [
  ['undo', () => undo],
  ['redo', () => redo],
]

const COMMONMARK_MARKS = ['em', 'strong', 'link', 'code']
/**
 * Elements that run code, style the page, load resources on their own (AGENTS.md principle 4), hold
 * raw text or start foreign content.
 */
const DENIED_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'link',
  'meta',
  'base',
  // Raw text: an attribute value inside them could close them once a browser parses the HTML.
  'textarea',
  'title',
  'noscript',
  'xmp',
  'noembed',
  'noframes',
  'plaintext',
  'template',
  // Foreign content, with its own URL-bearing attributes and animations.
  'svg',
  'math',
  'animate',
  'set',
])
/**
 * Attributes that load a resource (ADR 0003, sections 2 and 7). Only `src` on `img` is allowed,
 * and only to a definition that declares resource attributes (ADR 0004, section 2).
 */
const RESOURCE_ATTRIBUTES = new Set([
  'src',
  'srcset',
  'srcdoc',
  'poster',
  'action',
  'formaction',
  'background',
  'data',
  'ping',
])
const NAME = /^[A-Za-z][A-Za-z0-9_]*$/
const TAG = /^[A-Za-z][A-Za-z0-9-]*$/
const ATTRIBUTE = /^[A-Za-z_][A-Za-z0-9_.-]*$/

const refuse = (name: string, reason: string) => new ConfigurationError(`${name}: ${reason}`)

/** Slash-entry ids become part of DOM ids (ADR 0003, section 6). */
const SLASH_ID = /^[A-Za-z][A-Za-z0-9_-]*$/

function checkSlash(definition: Definition, ids: Set<string>): void {
  const { name } = definition
  const slash: unknown = (definition as { slash?: unknown }).slash
  if (slash === undefined) return
  if (definition.kind === 'mark') throw refuse(name, 'a mark has no slash entries')
  if (!Array.isArray(slash)) throw refuse(name, 'slash must be a list of entries')
  for (const entry of slash as Record<string, unknown>[]) {
    const id = entry?.id
    if (typeof id !== 'string' || !SLASH_ID.test(id)) {
      throw refuse(
        name,
        'a slash entry needs an id of letters, digits, "-" and "_", such as "heading-1"',
      )
    }
    const keywords = entry.keywords
    if (
      (typeof entry.label !== 'string' && typeof entry.label !== 'function') ||
      typeof entry.command !== 'function' ||
      (entry.when !== undefined && typeof entry.when !== 'function') ||
      (keywords !== undefined &&
        !(Array.isArray(keywords) && keywords.every((k) => typeof k === 'string'))) ||
      (entry.icon !== undefined && typeof entry.icon !== 'string')
    ) {
      throw refuse(
        name,
        `the slash entry "${id}" needs a label, a command, keywords and an icon made of strings, and a function as when`,
      )
    }
    if (ids.has(id)) throw refuse(name, `the slash entry "${id}" is declared twice`)
    ids.add(id)
  }
}

/** Checks the definitions and builds what the editor needs; throws a `ConfigurationError`. */
export function register(
  extensions: readonly Definition[],
  nodeViews: Readonly<Record<string, NodeViewFactory>> = {},
  options: SchemaOptions = {},
): Registry {
  const builtins = baseDefinitions(options)
  const definitions = [...builtins, ...extensions]
  const builtinNames = new Set<string>([...RESERVED, ...builtins.map((d) => d.name)])
  const names = new Set<string>(RESERVED)
  const commands = new Map<string, CommandFactory>(FRAME_COMMANDS)
  const slashIds = new Set<string>()
  for (const definition of definitions) {
    const { name } = definition
    if (!NAME.test(name)) {
      throw refuse(name, 'a name holds letters, digits and underscores, starting with a letter')
    }
    if (definition.kind !== 'node' && definition.kind !== 'mark') {
      throw refuse(name, 'its kind is neither node nor mark: make it with defineNode or defineMark')
    }
    if (typeof definition.spec !== 'object' || definition.spec === null) {
      throw refuse(name, 'a definition needs a spec object')
    }
    if (extensions.includes(definition) && builtinNames.has(name)) {
      throw refuse(name, 'this is the name of a built-in node')
    }
    if (names.has(name)) throw refuse(name, 'this name is defined twice')
    names.add(name)
    checkMarkdown(definition)
    checkSlash(definition, slashIds)
    checkResources(definition)
    const { check } = definition as { check?: unknown }
    if (check !== undefined && (definition.kind === 'mark' || typeof check !== 'function')) {
      throw refuse(name, 'check must be a function of a node definition')
    }
    for (const [command, factory] of Object.entries(definition.commands ?? {})) {
      if (commands.has(command)) throw refuse(name, `the command "${command}" is declared twice`)
      commands.set(command, factory)
    }
  }
  const views: Record<string, NodeViewFactory> = {}
  for (const definition of definitions) {
    if (definition.kind === 'node' && definition.nodeView)
      views[definition.name] = definition.nodeView
  }
  for (const [name, factory] of Object.entries(nodeViews)) {
    if (!definitions.some((d) => d.kind === 'node' && d.name === name)) {
      throw refuse(name, 'a node view is given for a node that is not registered')
    }
    views[name] = factory
  }
  const image = imageCheck(options.imageProtocols)
  const link = linkCheck(options.linkProtocols)
  const metas = definitions.map((definition) => metaFor(definition, image, link))
  const schema = buildSchema(definitions, metas, image)
  definitions.forEach((definition, index) => {
    const sample = sampleOf(schema, definition)
    if (sample) metas[index]?.checkRender(sample)
  })
  return { schema, commands, nodeViews: views, definitions }
}

/** The kinds of URL a resource attribute holds (ADR 0004, section 2). */
const RESOURCE_KINDS = new Set(['image', 'link'])

/**
 * `resources` names attributes of the node that hold a URL: an image the node shows, or a link
 * target such as an embed's address or a quote's source (ADR 0004, section 2).
 */
function checkResources(definition: Definition): void {
  const resources = (definition as { resources?: unknown }).resources
  if (resources === undefined) return
  const attrs = (definition.spec as NodeSpec).attrs ?? {}
  if (
    definition.kind !== 'node' ||
    typeof resources !== 'object' ||
    resources === null ||
    Object.keys(resources).length === 0
  ) {
    throw refuse(definition.name, 'resources must map node attributes to "image" or "link"')
  }
  for (const [attribute, kind] of Object.entries(resources)) {
    if (typeof kind !== 'string' || !RESOURCE_KINDS.has(kind)) {
      throw refuse(definition.name, `resources: "${attribute}" must be "image" or "link"`)
    }
    if (!(attribute in attrs)) {
      throw refuse(definition.name, `resources: "${attribute}" is not an attribute of the node`)
    }
  }
}

function checkMarkdown(definition: Definition) {
  const { markdown, name } = definition
  const blockNode = definition.kind === 'node' && definition.spec.inline !== true
  if (markdown === 'fenced') {
    if (!blockNode)
      throw refuse(name, 'a mark or an inline node cannot use the fenced Markdown mapping')
    return
  }
  if (typeof markdown === 'object' && markdown !== null) {
    if ('parse' in markdown && 'serialize' in markdown) {
      const { rewrite, enable } = markdown as { rewrite?: unknown; enable?: unknown }
      if (rewrite !== undefined && typeof rewrite !== 'function') {
        throw refuse(name, 'the rewrite of a custom Markdown mapping must be a function')
      }
      const known = (rule: unknown) => rule === 'table' || rule === 'strikethrough'
      if (enable !== undefined && !(Array.isArray(enable) && enable.every(known)))
        throw refuse(name, 'a custom Markdown mapping may enable only "table" and "strikethrough"')
      return
    }
    if ('commonmark' in markdown) {
      const mark = (COMMONMARK_MARKS as readonly string[]).includes(markdown.commonmark)
      if (
        (COMMONMARK_NAMES as readonly string[]).includes(markdown.commonmark) &&
        mark === (definition.kind === 'mark')
      )
        return
      throw refuse(
        name,
        `${JSON.stringify(markdown.commonmark)} is not a CommonMark Markdown mapping for a ${definition.kind}`,
      )
    }
    if ('loss' in markdown && markdown.loss === 'text') {
      if (!blockNode) return
      throw refuse(
        name,
        "a block node maps to Markdown with 'fenced' or a custom mapping, not a loss",
      )
    }
  }
  throw refuse(
    name,
    "no valid Markdown mapping: give 'fenced', { loss: 'text' } or a custom mapping",
  )
}

type Render = (subject: Node | Mark, inline: boolean) => unknown

/** Renders with the definition's `toDOM` and checks the output; errors name the definition. */
function renderChecked(
  name: string,
  toDOM: Render,
  subject: Node | Mark,
  inline: boolean,
  image: ImageCheck | undefined,
): unknown {
  let output: unknown
  try {
    output = toDOM(subject, inline)
  } catch (error) {
    throw refuse(name, `toDOM failed: ${(error as Error).message}`)
  }
  checkOutput(name, output, image)
  return output
}

const resourcesOf = (definition: Definition): Array<[string, unknown]> =>
  Object.entries((definition as { resources?: object }).resources ?? {})

/** The image check of a definition that declares an image resource, else `undefined`. */
const imageOf = (definition: Definition, image: ImageCheck): ImageCheck | undefined =>
  resourcesOf(definition).some(([, kind]) => kind === 'image') ? image : undefined

function metaFor(definition: Definition, image: ImageCheck, link: LinkCheck): Meta {
  const toDOM = definition.spec.toDOM as Render | undefined
  const resources = resourcesOf(definition)
  const own = definition.validate
  // Resource attributes are checked first, then the definition's own validator. A link attribute
  // may be null (no target); the definition's validator requires one when it must.
  const validate: Validator | undefined =
    resources.length === 0
      ? own
      : (attrs) => {
          for (const [attribute, kind] of resources) {
            const value = attrs[attribute]
            if (kind === 'image' && !image(value)) {
              return `${attribute} is not an allowed image source`
            }
            if (kind === 'link' && value !== null && !link(value)) {
              return `${attribute} is not an allowed link`
            }
          }
          return own ? own(attrs) : null
        }
  return {
    markdown: definition.markdown,
    validate,
    check: definition.kind === 'node' ? definition.check : undefined,
    checkRender(subject) {
      if (toDOM) renderChecked(definition.name, toDOM, subject, true, imageOf(definition, image))
    },
  }
}

function buildSchema(
  definitions: readonly Definition[],
  metas: readonly Meta[],
  image: ImageCheck,
): Schema {
  try {
    return schemaOf(definitions, metas, image)
  } catch (error) {
    if (error instanceof ConfigurationError) throw error
    // Name the first definition that fails alone, the others reduced to their name and group.
    const culprit = definitions.find((_, index) => {
      try {
        schemaOf(
          definitions.map((d, other) => (other === index ? d : stub(d))),
          metas,
          image,
        )
        return false
      } catch {
        return true
      }
    })
    throw new ConfigurationError(
      `${culprit?.name ?? definitions.map((d) => d.name).join(', ')}: ProseMirror refuses the specification: ${(error as Error).message}`,
      { cause: error },
    )
  }
}

/** A definition reduced to what other specs may refer to: its name, kind, group and inlineness. */
function stub(definition: Definition): Definition {
  const { group, inline } = definition.spec as NodeSpec
  const spec = definition.kind === 'node' ? { group, inline } : {}
  return { ...definition, spec } as Definition
}

function schemaOf(
  definitions: readonly Definition[],
  metas: readonly Meta[],
  image: ImageCheck,
): Schema {
  const nodes: Record<string, NodeSpec> = { doc: { content: 'block+' } }
  const marks: Record<string, MarkSpec> = {}
  definitions.forEach((definition, index) => {
    const toDOM = definition.spec.toDOM as Render | undefined
    // Every render is checked: data must not reach an output that registration would refuse.
    const checked = toDOM && {
      toDOM: (subject: Node | Mark, inline: boolean) =>
        renderChecked(definition.name, toDOM, subject, inline, imageOf(definition, image)),
    }
    const extra = { [META]: metas[index], ...checked }
    if (definition.kind === 'node')
      nodes[definition.name] = { ...definition.spec, ...extra } as NodeSpec
    else marks[definition.name] = { ...definition.spec, ...extra } as MarkSpec
  })
  nodes.text = { group: 'inline' }
  return new Schema({ nodes, marks })
}

/**
 * A node or mark with default attributes, or `null` when an attribute has no default: called
 * without attributes, ProseMirror would fill a required one with `null` (prosemirror-model 1.25).
 */
function sampleOf(schema: Schema, definition: Definition): Node | Mark | null {
  const attributes = Object.values(definition.spec.attrs ?? {})
  if (attributes.some((attribute) => !('default' in attribute))) return null
  return definition.kind === 'node'
    ? (schema.nodes[definition.name]?.createAndFill() ?? null)
    : (schema.marks[definition.name]?.create() ?? null)
}

/** The array form of `DOMOutputSpec`, without style, event handler or namespace (ADR 0003, section 3). */
function checkOutput(name: string, output: unknown, image: ImageCheck | undefined) {
  if (!Array.isArray(output)) {
    throw refuse(name, 'toDOM must return an array such as ["div", { class: "x" }, 0]')
  }
  const [tag, ...rest] = output as unknown[]
  if (typeof tag !== 'string' || !TAG.test(tag)) {
    throw refuse(name, `toDOM gives the tag ${JSON.stringify(tag)}; use a plain element name`)
  }
  if (DENIED_TAGS.has(tag.toLowerCase())) {
    throw refuse(
      name,
      `toDOM gives the tag "${tag}", which is refused: it runs code, styles, loads resources, holds raw text or foreign content`,
    )
  }
  const [first] = rest
  const attributes = isAttributes(first) ? first : undefined
  for (const attribute of Object.keys(attributes ?? {})) {
    if (attribute === 'src' && tag === 'img' && image) {
      if (!image(attributes?.[attribute])) {
        throw refuse(name, 'toDOM writes a src that the image check refuses')
      }
    } else if (RESOURCE_ATTRIBUTES.has(attribute.toLowerCase())) {
      throw refuse(name, `toDOM may not set the attribute "${attribute}", which loads a resource`)
    }
    if (attribute.toLowerCase() === 'style') {
      throw refuse(name, 'toDOM may not set a style attribute; use a class')
    }
    if (/^on/i.test(attribute)) {
      throw refuse(name, `toDOM may not set the event-handler attribute "${attribute}"`)
    }
    if (!ATTRIBUTE.test(attribute)) {
      throw refuse(
        name,
        `toDOM gives the attribute "${attribute}"; use a plain name, without namespace`,
      )
    }
  }
  for (const child of attributes ? rest.slice(1) : rest) {
    if (child !== 0 && typeof child !== 'string') checkOutput(name, child, image)
  }
}

const isAttributes = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  typeof (value as { nodeType?: unknown }).nodeType !== 'number'

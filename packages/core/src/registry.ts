// SPDX-License-Identifier: CECILL-C
// The registry (ADR 0003, section 3): checks the definitions given to `createEditor` and builds
// the schema, the commands and the node views from them, before any DOM is touched.
import { baseKeymap, chainCommands } from 'prosemirror-commands'
import { gapCursor } from 'prosemirror-gapcursor'
import { history, redo, undo } from 'prosemirror-history'
import { type InputRule, inputRules, undoInputRule } from 'prosemirror-inputrules'
import { keydownHandler } from 'prosemirror-keymap'
import { type Mark, type MarkSpec, type Node, type NodeSpec, Schema } from 'prosemirror-model'
import { type Command, Plugin } from 'prosemirror-state'
import { baseDefinitions, RESERVED, type SchemaOptions } from './builtins.ts'
import {
  COMMONMARK_NAMES,
  type CommandFactory,
  type Definition,
  META,
  type Meta,
  type NodeViewFactory,
} from './definitions.ts'
import { ConfigurationError } from './errors.ts'
import { cleanPaste } from './paste.ts'

export type Registry = {
  readonly schema: Schema
  readonly commands: ReadonlyMap<string, CommandFactory>
  readonly nodeViews: Readonly<Record<string, NodeViewFactory>>
  /** Input rules, keymaps, history and gap cursor, in precedence order. */
  readonly plugins: readonly Plugin[]
}

/** The commands of the frame: the history. */
const FRAME_COMMANDS: ReadonlyArray<[string, CommandFactory]> = [
  ['undo', () => undo],
  ['redo', () => redo],
]
const FRAME_KEYS: Readonly<Record<string, Command>> = {
  'Mod-z': undo,
  'Shift-Mod-z': redo,
  'Mod-y': redo,
  Backspace: undoInputRule,
}

const COMMONMARK_MARKS = ['em', 'strong', 'link', 'code']
/** Elements that run code, style the page or load resources on their own (AGENTS.md principle 4). */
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
])
/** Attributes that load a resource; refused in M1 (ADR 0003, sections 2 and 7). */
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
  const metas = definitions.map(metaFor)
  const schema = buildSchema(definitions, metas)
  definitions.forEach((definition, index) => {
    const sample = sampleOf(schema, definition)
    if (sample) metas[index]?.checkRender(sample)
  })
  return { schema, commands, nodeViews: views, plugins: pluginsOf(schema, definitions) }
}

/** Input rules first, then the frame's keys, the definitions' keys and ProseMirror's base keys. */
function pluginsOf(schema: Schema, definitions: readonly Definition[]): Plugin[] {
  const rules: InputRule[] = []
  const bindings = new Map<string, Command[]>()
  for (const definition of definitions) {
    if (definition.kind === 'node') {
      const type = schema.nodes[definition.name]
      if (type && definition.inputRules) rules.push(...definition.inputRules(type))
    } else {
      const type = schema.marks[definition.name]
      if (type && definition.inputRules) rules.push(...definition.inputRules(type))
    }
    for (const [key, command] of Object.entries(definition.keymap ?? {})) {
      bindings.set(key, [...(bindings.get(key) ?? []), command])
    }
  }
  const keys = Object.fromEntries([...bindings].map(([key, list]) => [key, chainCommands(...list)]))
  const handlers = [FRAME_KEYS, keys, baseKeymap].map((map) => keydownHandler(map))
  // Keys that belong to a composition are left to the input method (FR-I2): prosemirror-view only
  // filters them once it has seen compositionstart.
  const keyboard = new Plugin({
    props: {
      handleKeyDown: (view, event) =>
        !(event.isComposing || event.keyCode === 229 || view.composing) &&
        handlers.some((handler) => handler(view, event)),
    },
  })
  return [inputRules({ rules }), keyboard, cleanPaste(schema), history(), gapCursor()]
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
    if ('parse' in markdown && 'serialize' in markdown) return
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
): unknown {
  let output: unknown
  try {
    output = toDOM(subject, inline)
  } catch (error) {
    throw refuse(name, `toDOM failed: ${(error as Error).message}`)
  }
  checkOutput(name, output)
  return output
}

function metaFor(definition: Definition): Meta {
  const toDOM = definition.spec.toDOM as Render | undefined
  return {
    markdown: definition.markdown,
    validate: definition.validate,
    checkRender(subject) {
      if (toDOM) renderChecked(definition.name, toDOM, subject, true)
    },
  }
}

function buildSchema(definitions: readonly Definition[], metas: readonly Meta[]): Schema {
  try {
    return schemaOf(definitions, metas)
  } catch (error) {
    if (error instanceof ConfigurationError) throw error
    // Name the first definition that fails alone, the others reduced to their name and group.
    const culprit = definitions.find((_, index) => {
      try {
        schemaOf(
          definitions.map((d, other) => (other === index ? d : stub(d))),
          metas,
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

function schemaOf(definitions: readonly Definition[], metas: readonly Meta[]): Schema {
  const nodes: Record<string, NodeSpec> = { doc: { content: 'block+' } }
  const marks: Record<string, MarkSpec> = {}
  definitions.forEach((definition, index) => {
    const toDOM = definition.spec.toDOM as Render | undefined
    // Every render is checked: data must not reach an output that registration would refuse.
    const checked = toDOM && {
      toDOM: (subject: Node | Mark, inline: boolean) =>
        renderChecked(definition.name, toDOM, subject, inline),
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
function checkOutput(name: string, output: unknown) {
  if (!Array.isArray(output)) {
    throw refuse(name, 'toDOM must return an array such as ["div", { class: "x" }, 0]')
  }
  const [tag, ...rest] = output as unknown[]
  if (typeof tag !== 'string' || !TAG.test(tag)) {
    throw refuse(name, `toDOM gives the tag ${JSON.stringify(tag)}; use a plain element name`)
  }
  if (DENIED_TAGS.has(tag.toLowerCase())) {
    throw refuse(name, `toDOM gives the tag "${tag}", which runs code, styles or loads resources`)
  }
  const [first] = rest
  const attributes = isAttributes(first) ? first : undefined
  for (const attribute of Object.keys(attributes ?? {})) {
    if (RESOURCE_ATTRIBUTES.has(attribute.toLowerCase())) {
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
    if (child !== 0 && typeof child !== 'string') checkOutput(name, child)
  }
}

const isAttributes = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  typeof (value as { nodeType?: unknown }).nodeType !== 'number'

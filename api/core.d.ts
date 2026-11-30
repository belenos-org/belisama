// SPDX-License-Identifier: CECILL-C
// builtins.d.ts
import { type NodeDefinition } from './definitions.ts';
export declare const paragraph: NodeDefinition;
/** The names that no extension may take: the frame and the built-in definitions. */
export declare const RESERVED: string[];
export declare const builtins: readonly NodeDefinition[];
// composition.d.ts
import type { EditorView } from 'prosemirror-view';
/** What a programmatic change did: applied, waiting for a composition to end, or refused. */
export type Outcome = 'done' | 'queued' | 'refused';
export type Settled = {
    name: string;
    outcome: Outcome;
};
export type CompositionGuard = {
    /**
     * Runs `change` now, or queues it until the composition ends. `change` returns whether it
     * applied; it re-checks its own preconditions, since a queued change runs on a later state.
     */
    run(name: string, change: () => boolean): Outcome;
    /** Drops the queue and stops listening. */
    destroy(): void;
};
export declare function guardComposition(view: EditorView, onSettled?: (settled: Settled) => void): CompositionGuard;
// definitions.d.ts
import type { Mark, MarkSpec, Node, NodeSpec } from 'prosemirror-model';
import type { Command } from 'prosemirror-state';
import type { EditorView, NodeView } from 'prosemirror-view';
import type { Strings } from './strings.ts';
/** The attributes a validator receives: the node's or mark's, defaults included. */
export type Attrs = Readonly<Record<string, unknown>>;
/** Returns `null` when the attributes are valid, else a short reason. */
export type Validator = (attrs: Attrs) => string | null;
/**
 * A mapping onto tokens that CommonMark already produces: prosemirror-markdown's parse
 * specification and serializer. Their exact types are fixed by the Markdown entry (M1-T8).
 */
export type CustomMarkdown = {
    readonly parse: Readonly<Record<string, unknown>>;
    readonly serialize: unknown;
};
/**
 * How a definition maps to Markdown (ADR 0003, section 4): `'fenced'` for a block node, a
 * documented loss for a mark or an inline node, or a custom mapping.
 */
export type MarkdownMapping = 'fenced' | {
    readonly loss: 'text';
} | CustomMarkdown;
/** Makes a ProseMirror command from the arguments given to `editor.run`. */
export type CommandFactory = (...args: never[]) => Command;
/** What a node view receives: plain DOM, no framework. */
export type NodeViewContext = {
    readonly node: Node;
    /** The node's position in the document, or `undefined` once it is gone. */
    readonly getPos: () => number | undefined;
    readonly view: EditorView;
    readonly strings: Readonly<Strings>;
    /** The editor's id prefix, for the ids the view creates. */
    readonly idPrefix: string;
};
/** Creates the DOM of a node; a host or an adapter may replace it by node name. */
export type NodeViewFactory = (context: NodeViewContext) => NodeView;
type Common = {
    /** Letters, digits and underscores, starting with a letter; unique in the editor. */
    readonly name: string;
    /** Mandatory (FR-M4). */
    readonly markdown: MarkdownMapping;
    readonly validate?: Validator;
    /** Commands that `editor.run(name, ...args)` runs; names are unique in the editor. */
    readonly commands?: Readonly<Record<string, CommandFactory>>;
};
/** A node type. `spec.toDOM` must return the array form, without style, handler or namespace. */
export type NodeDefinition = Common & {
    readonly kind: 'node';
    readonly spec: NodeSpec;
    readonly nodeView?: NodeViewFactory;
};
/** A mark type, with the same `toDOM` restriction as a node. */
export type MarkDefinition = Common & {
    readonly kind: 'mark';
    readonly spec: MarkSpec;
};
export type Definition = NodeDefinition | MarkDefinition;
/** Defines a node type; the definition is checked when an editor registers it. */
export declare function defineNode(definition: Omit<NodeDefinition, 'kind'>): NodeDefinition;
/** Defines a mark type; the definition is checked when an editor registers it. */
export declare function defineMark(definition: Omit<MarkDefinition, 'kind'>): MarkDefinition;
/** What the registry attaches to each node or mark spec it builds. */
export type Meta = {
    readonly validate: Validator | undefined;
    /** Checks the render rule on the first node or mark that reaches it; throws a configuration error. */
    readonly checkRender: (subject: Node | Mark) => void;
};
export declare const META: unique symbol;
export declare const metaOf: (spec: NodeSpec | MarkSpec) => Meta | undefined;
/** The first reason why `node` or one of its marks fails its validator, named; else `null`. */
export declare function refusalOf(node: Node): string | null;
/** A command that inserts a `name` node with `attrs` at the selection, refused if they are invalid. */
export declare function insertNode(name: string, attrs?: Attrs): Command;
export {};
// editor.d.ts
import { EditorView } from 'prosemirror-view';
import { type Outcome } from './composition.ts';
import type { Definition, NodeViewFactory } from './definitions.ts';
import { type NodeJSON } from './json.ts';
import { type Strings } from './strings.ts';
export type EditorOptions = {
    /** The element that receives the editable area. */
    mount: HTMLElement;
    /** Canonical JSON to start from; one empty paragraph when absent. */
    content?: unknown;
    /** User-facing texts; English defaults for the missing ones. */
    strings?: Partial<Strings>;
    /** Prefix of every id the editor creates; defaults to the mount element's `id`. */
    idPrefix?: string;
    /** Called after each transaction that changes the document (not after `setJSON`). */
    onChange?: (editor: Editor) => void;
    /** Called with the final outcome of each change that was queued during a composition. */
    onSettled?: (settled: {
        name: string;
        outcome: Outcome;
    }) => void;
    /** Node and mark definitions to add after the built-ins, in this order. */
    extensions?: readonly Definition[];
    /** Node views that replace the definitions' own, by node name. */
    nodeViews?: Readonly<Record<string, NodeViewFactory>>;
};
export type Editor = {
    /** The ProseMirror view, for advanced hosts. */
    readonly view: EditorView;
    readonly idPrefix: string;
    /** A deep copy of the document as canonical JSON. */
    getJSON(): NodeJSON;
    /** Replaces the document; not an undoable step. Throws a `DocumentError` for invalid input. */
    setJSON(json: unknown): Outcome;
    /**
     * Runs a definition's command with `args`. Refused at once when it does not apply now; queued
     * during a composition. Throws a `ConfigurationError` for an unknown command.
     */
    run(name: string, ...args: unknown[]): Outcome;
    /** Removes everything the editor added to the mount element. */
    destroy(): void;
};
export declare function createEditor(options: EditorOptions): Editor;
// errors.d.ts
/** A document that the schema or a validator refuses: invalid JSON, or a non-document. */
export declare class DocumentError extends Error {
    name: string;
}
/** Invalid options or definitions given to `createEditor`; no DOM was touched. */
export declare class ConfigurationError extends Error {
    name: string;
}
// index.d.ts
export type { Outcome, Settled } from './composition.ts';
export { type Attrs, type CommandFactory, type CustomMarkdown, type Definition, defineMark, defineNode, insertNode, type MarkDefinition, type MarkdownMapping, type NodeDefinition, type NodeViewContext, type NodeViewFactory, type Validator, } from './definitions.ts';
export { createEditor, type Editor, type EditorOptions } from './editor.ts';
export { ConfigurationError, DocumentError } from './errors.ts';
export type { NodeJSON } from './json.ts';
export { defaultStrings, type Strings } from './strings.ts';
/** The npm name of this package. */
export declare const packageName = "@belisama/core";
// json.d.ts
import type { Node, Schema } from 'prosemirror-model';
/** The JSON form of a node, as `getJSON` returns it and `setJSON` accepts it. */
export type NodeJSON = {
    type: string;
    attrs?: Record<string, unknown>;
    content?: NodeJSON[];
    marks?: Array<{
        type: string;
        attrs?: Record<string, unknown>;
    }>;
    text?: string;
};
/** Builds a checked document from JSON, or throws a `DocumentError`; unknown nodes and
 * attributes that fail a validator are refused. */
export declare function documentFromJSON(schema: Schema, json: unknown): Node;
/** A deep copy: ProseMirror's `toJSON` shares the attribute objects of the live document. */
export declare const documentToJSON: (doc: Node) => NodeJSON;
// registry.d.ts
import { Schema } from 'prosemirror-model';
import { type CommandFactory, type Definition, type NodeViewFactory } from './definitions.ts';
export type Registry = {
    readonly schema: Schema;
    readonly commands: ReadonlyMap<string, CommandFactory>;
    readonly nodeViews: Readonly<Record<string, NodeViewFactory>>;
};
/** Checks the definitions and builds what the editor needs; throws a `ConfigurationError`. */
export declare function register(extensions: readonly Definition[], nodeViews?: Readonly<Record<string, NodeViewFactory>>): Registry;
// strings.d.ts
export type Strings = {
    /** Accessible name of the editable area. */
    editorLabel: string;
};
/** English defaults; the host supplies its own language. */
export declare const defaultStrings: Readonly<Strings>;

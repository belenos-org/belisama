// SPDX-License-Identifier: CECILL-C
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
// editor.d.ts
import { EditorView } from 'prosemirror-view';
import { type Outcome } from './composition.ts';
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
};
export type Editor = {
    /** The ProseMirror view, for advanced hosts. */
    readonly view: EditorView;
    readonly idPrefix: string;
    /** A deep copy of the document as canonical JSON. */
    getJSON(): NodeJSON;
    /** Replaces the document; not an undoable step. Throws a `DocumentError` for invalid input. */
    setJSON(json: unknown): Outcome;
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
/** Builds a checked document from JSON, or throws a `DocumentError`; unknown nodes are refused. */
export declare function documentFromJSON(schema: Schema, json: unknown): Node;
/** A deep copy: ProseMirror's `toJSON` shares the attribute objects of the live document. */
export declare const documentToJSON: (doc: Node) => NodeJSON;
// schema.d.ts
import { Schema } from 'prosemirror-model';
export declare const schema: Schema<"doc" | "paragraph" | "text", any>;
// strings.d.ts
export type Strings = {
    /** Accessible name of the editable area. */
    editorLabel: string;
};
/** English defaults; the host supplies its own language. */
export declare const defaultStrings: Readonly<Strings>;

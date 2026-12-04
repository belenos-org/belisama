// SPDX-License-Identifier: CECILL-C
// block-actions.d.ts
import type { Node } from 'prosemirror-model';
import { type DragController, type HandleOptions } from './block-handle.ts';
import { type BlockMenuController, type BlockMenuOptions } from './block-menu.ts';
import type { Editor, Feature } from './editor.ts';
export { type DragController, dropBoundary, type HandleOptions, type HandleState, } from './block-handle.ts';
export type { BlockMenuController, BlockMenuItem, BlockMenuItemState, BlockMenuOptions, BlockMenuState, } from './block-menu.ts';
export type BlockActionsOptions = HandleOptions & BlockMenuOptions & {
    /** Whether a block may be moved, duplicated or deleted; every block by default. */
    readonly movable?: (node: Node) => boolean;
    /** `false` binds none of the default block keys (ADR 0009, section 3); the commands stay. */
    readonly keys?: false;
};
/** What `blockActions(editor)` returns: the handle's drag and the actions menu (ADR 0009). */
export type BlockActionsController = DragController & BlockMenuController;
/**
 * The block-actions feature for `createEditor({ features })`: block mode, the block commands, the
 * actions menu and their default keys. Throws a `ConfigurationError` for an item id given twice.
 */
export declare function blockActionsFeature(options?: BlockActionsOptions): Feature;
/**
 * The block actions of an editor created with `blockActionsFeature()`. Throws a
 * `ConfigurationError` without the feature.
 */
export declare function blockActions(editor: Editor): BlockActionsController;
// block-handle.d.ts
import { type Node } from 'prosemirror-model';
import { type Command, type EditorState, Plugin } from 'prosemirror-state';
import { type EditorView } from 'prosemirror-view';
import { type Target } from './drop.ts';
import type { FeatureContext } from './editor.ts';
import type { SelectionRect } from './selection-info.ts';
export { dropBoundary } from './drop.ts';
/** What `onHandle` receives: the block a host's handle stands for, while editable. */
export type HandleState = {
    /** The block's index among the top-level nodes, from 0, and their count. */
    readonly index: number;
    readonly count: number;
    /** The block's box in the viewport. */
    readonly rect: SelectionRect;
    readonly canMoveUp: boolean;
    readonly canMoveDown: boolean;
    /** The handle's `id`, name, `draggable` and menu-button attributes, for the host to set. */
    readonly attributes: Readonly<Record<string, string>>;
};
export type HandleOptions = {
    /** Called with the handle state when it changes, and with `null` when there is none. */
    readonly onHandle?: (state: HandleState | null) => void;
    /** CSS pixels on the inline-start side of the editor where the pointer still counts; 48. */
    readonly gutter?: number;
    /** Runs a state update later; `requestAnimationFrame` by default. */
    readonly schedule?: (run: () => void) => void;
    /** Runs `run` after `ms` milliseconds, for `endDrag`; `setTimeout` by default. */
    readonly delay?: (run: () => void, ms: number) => void;
};
/** What `blockActions(editor)` gives the host's handle. */
export type DragController = {
    /** From the handle's `dragstart`: drags its block, as ProseMirror drags content. */
    startDrag(event: DragEvent): void;
    /** From the handle's `dragend`. */
    endDrag(): void;
    /**
     * From the handle's `pointerenter` and `focus` (`true`), `pointerleave` and `blur` (`false`):
     * marks the handle's block with the class `belisama-block-targeted` while it is on. View state
     * only; it follows the handle and ends with the handle state, in read-only and on destroy.
     */
    preview(on: boolean): void;
};
/** What the block commands give the handle. */
export type HandleDeps = {
    readonly blockIndex: (state: EditorState) => number;
    readonly movable: (node: Node) => boolean;
    readonly select: (index: number) => Command;
    readonly move: (boundary: number) => Command;
    readonly copy: (boundary: number) => Command;
    /** Whether the actions menu is open: the handle's `aria-expanded`. */
    readonly expanded: (state: EditorState) => boolean;
};
/** The drop indicator's target and the previewed block: its position and its node. */
type Shown = {
    readonly target: Target;
    readonly preview: Previewed | null;
};
type Previewed = {
    readonly pos: number;
    readonly node: Node;
};
/** The handle's plugin: its state, the indicator's and the preview's decorations and the drop. */
export declare function handlePlugin(context: FeatureContext, options: HandleOptions, deps: HandleDeps): Plugin<Shown>;
/** `startDrag` and `endDrag` for the view of an editor with the handle's plugin. */
export declare function dragController(view: EditorView): DragController;
// block-menu.d.ts
import { type Command, type EditorState, Plugin } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type { FeatureContext } from './editor.ts';
/** A host's item: its label, and a command that the menu runs as `editor.run(command, ...args)`. */
export type BlockMenuItem = {
    readonly id: string;
    readonly label: string;
    readonly command: string;
    readonly args?: readonly unknown[];
};
export type BlockMenuItemState = {
    readonly id: string;
    readonly label: string;
    /** `!editor.can(command, ...args)`: the item stays focusable and does nothing. */
    readonly disabled: boolean;
    /** Its default key for the platform, in `aria-keyshortcuts` notation, or `null`. */
    readonly shortcut: string | null;
    /** `role`, `id`, `tabindex`, `aria-disabled` and `aria-keyshortcuts`, for the host to set. */
    readonly attributes: Readonly<Record<string, string>>;
};
/** What `onMenu` receives and `state()` returns. */
export type BlockMenuState = {
    readonly open: boolean;
    /** The block's index among the top-level nodes, from 0, and their count. */
    readonly index: number;
    readonly count: number;
    /** The index of the active item, the one the host focuses. */
    readonly active: number;
    readonly items: readonly BlockMenuItemState[];
    /** `role`, `id`, `aria-labelledby` (the handle's id, with a handle) and `aria-label`. */
    readonly attributes: Readonly<Record<string, string>>;
};
export type BlockMenuOptions = {
    /** Called with the menu state on every change while it is open, and when it closes. */
    readonly onMenu?: (state: BlockMenuState) => void;
    /** The host's items, after Move up, Move down, Duplicate, Delete and Select block. */
    readonly items?: readonly BlockMenuItem[];
};
/** What `blockActions(editor)` gives the host's menu. */
export type BlockMenuController = {
    /** Enters block mode on the block at `index`, or the current block, and opens the menu. */
    open(index?: number): boolean;
    state(): BlockMenuState;
    /** Moves the active item, wrapping. */
    move(to: 'next' | 'prev' | 'first' | 'last'): void;
    /** Closes the menu, runs the item `id` or the active one, and focuses the editor. */
    select(id?: string): boolean;
    /** Closes the menu and focuses the editor, block mode kept. */
    close(): void;
    /** The menu's keys, forwarded by the host; `true` when the key was handled. */
    keydown(event: KeyboardEvent): boolean;
};
/** What the block commands give the menu. */
export type MenuDeps = {
    readonly blockIndex: (state: EditorState) => number;
    /** Whether block mode is on: the menu stays open only while it is. */
    readonly mode: (state: EditorState) => boolean;
    readonly select: (index?: unknown) => Command;
    /** Whether the default keys are bound, so that the items show them. */
    readonly keys: boolean;
    /** Whether the host renders a handle, which then names the menu. */
    readonly handle: boolean;
};
type Menu = {
    readonly open: boolean;
    readonly active: number;
};
/** Whether the actions menu is open: the handle's `aria-expanded`. */
export declare const menuOpen: (state: EditorState) => boolean;
/** Throws a `ConfigurationError` when a host item's id is a default item's or given twice. */
export declare function checkItems(items?: readonly BlockMenuItem[]): void;
/** Shift-F10 and ContextMenu, the keys of a focused item's context menu, open the menu. */
export declare const menuKeys: (select: MenuDeps['select']) => Record<string, Command>;
/** The menu's state, pushed to `onMenu`; the browser's context menu is prevented while it is open. */
export declare function menuPlugin(context: FeatureContext, options: BlockMenuOptions, deps: MenuDeps): Plugin<Menu>;
/** The menu controller of a view whose state has `menuPlugin`. */
export declare function menuController(view: EditorView): BlockMenuController;
export {};
// block-mode.d.ts
import { type Command, type EditorState, Plugin, PluginKey } from 'prosemirror-state';
import type { FeatureContext } from './editor.ts';
/** The key of block mode's state: its block's position, or `null` when off. */
type ModeKey = PluginKey<number | null>;
type BlockCommands = {
    readonly selectBlock: () => Command;
    readonly moveBy: (direction: 'up' | 'down') => Command;
    readonly duplicateBlock: () => Command;
    readonly deleteBlock: () => Command;
};
/**
 * Block mode's decoration, its ends and their announcement. A blur does not end it while `kept`
 * holds, as while the actions menu, outside the editor, has the focus.
 */
export declare function blockModePlugin(key: ModeKey, context: FeatureContext, kept?: (state: EditorState) => boolean): Plugin<boolean>;
/**
 * The default block keys: Escape enters or ends block mode; Mod-Shift-ArrowUp and -ArrowDown move
 * and Delete and Backspace delete the block in block mode only, where they stay the block's even
 * when refused; Mod-Shift-d duplicates the block always. Shift-F10 and ContextMenu, which open the
 * actions menu, are bound by `block-menu.ts`.
 */
export declare function blockKeys(key: ModeKey, commands: BlockCommands): Record<string, Command>;
export {};
// builtins.d.ts
import { type Definition } from './definitions.ts';
/** The schema options of `createEditor` that shape the built-in definitions. */
export type SchemaOptions = {
    /** Allowed heading levels: strictly increasing whole numbers from 1 to 6; default `[1, 2, 3]`. */
    readonly headingLevels?: readonly number[];
    /** Schemes that links may use besides http, https and mailto, for example `['tel']`. */
    readonly linkProtocols?: readonly string[];
    /** Schemes that images may use besides http, https and raster `data:`, for example `['blob']`. */
    readonly imageProtocols?: readonly string[];
};
/** The names that no extension may take besides the built-in definitions: the frame. */
export declare const RESERVED: string[];
/**
 * The built-in definitions for these schema options, in registration order. Mark order sets how
 * marks nest: a link holds emphasis, which holds strong, which holds code.
 */
export declare function baseDefinitions(options?: SchemaOptions): readonly Definition[];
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
/**
 * Events after which ProseMirror may have left a composition: `compositionend`, and the events
 * on which prosemirror-view ends one without it (a key, an input or a pointer outside of it).
 */
export declare const COMPOSITION_EXITS: string[];
export declare function guardComposition(view: EditorView, onSettled?: (settled: Settled) => void): CompositionGuard;
// count.d.ts
import type { Node } from 'prosemirror-model';
/** What `countText` returns. */
export type TextCount = {
    /** Runs between white space that hold a letter or a digit; each Han, Hiragana or Katakana character is one. */
    readonly words: number;
    /** Extended grapheme clusters (Unicode UAX #29), spaces included; block boundaries and line breaks are not counted. */
    readonly characters: number;
};
/** Counts the words and characters of a document's text (see `TextCount`). */
export declare function countText(doc: Node): TextCount;
// definitions.d.ts
import type { InputRule } from 'prosemirror-inputrules';
import type { Mark, MarkSpec, MarkType, Node, NodeSpec, NodeType, Schema } from 'prosemirror-model';
import type { EditorState } from 'prosemirror-state';
import { type Command } from 'prosemirror-state';
import type { EditorView, NodeView } from 'prosemirror-view';
import type { Outcome } from './composition.ts';
import type { Strings } from './strings.ts';
/** The attributes a validator receives: the node's or mark's, defaults included. */
export type Attrs = Readonly<Record<string, unknown>>;
/** Returns `null` when the attributes are valid, else a short reason. */
export type Validator = (attrs: Attrs) => string | null;
/**
 * What a custom node writer may use of prosemirror-markdown's serializer state (ADR 0010, section
 * 5), so that an entry that may not import prosemirror-markdown can still write: `out` is the
 * Markdown written so far, which a writer may read back and shorten after `renderInline`.
 */
export type MarkdownWriterState = {
    out: string;
    write(content?: string): void;
    ensureNewLine(): void;
    closeBlock(node: Node): void;
    renderInline(parent: Node, fromBlockStart?: boolean): void;
};
/**
 * A mapping onto tokens that CommonMark already produces. `parse` maps token names to
 * prosemirror-markdown parse specifications and `serialize` is its node writer, called with a
 * `MarkdownWriterState`, or its mark writer. They are typed loosely so that the main entry needs
 * no Markdown type; the Markdown entry reads them with prosemirror-markdown's types.
 */
export type CustomMarkdown = {
    readonly parse: Readonly<Record<string, unknown>>;
    readonly serialize: ((state: MarkdownWriterState, node: Node, parent: Node, index: number) => void) | object;
    /**
     * Rewrites markdown-it's block tokens before they are parsed, for example to turn a paragraph
     * holding one image into the tokens of a figure (ADR 0004, section 4). Rewrites run in
     * registration order, before core's own; tokens may be plain objects.
     */
    readonly rewrite?: (tokens: unknown[], context: {
        readonly schema: Schema;
    }) => unknown[];
    /**
     * GFM rules that markdown-it should run for this editor's codec, which then has its own
     * tokenizer (ADR 0010, section 5); raw HTML stays off.
     */
    readonly enable?: readonly ('table' | 'strikethrough')[];
};
/** The node and mark names of prosemirror-markdown's default CommonMark mapping. */
export declare const COMMONMARK_NAMES: readonly ['paragraph', 'heading', 'blockquote', 'bullet_list', 'ordered_list', 'list_item', 'horizontal_rule', 'hard_break', 'em', 'strong', 'link', 'code'];
/**
 * How a definition maps to Markdown (ADR 0003, section 4): `'fenced'` for a block node, a
 * documented loss for a mark or an inline node, one of prosemirror-markdown's default CommonMark
 * mappings by name, or a custom mapping.
 */
export type MarkdownMapping = 'fenced' | {
    readonly loss: 'text';
} | {
    readonly commonmark: (typeof COMMONMARK_NAMES)[number];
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
    /** Runs a command through the composition guard, as `runCommand(view, name, command)`. */
    readonly run: (name: string, command: Command) => Outcome;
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
    /**
     * Key bindings in prosemirror-keymap's notation (`Mod-b`, `Shift-Enter`). When several
     * definitions bind a key, their commands are tried in registration order.
     */
    readonly keymap?: Readonly<Record<string, Command>>;
};
/** A node type. `spec.toDOM` must return the array form, without style, handler or namespace. */
/**
 * An entry of the slash menu (ADR 0003, section 3). `id` is unique in the editor and becomes part
 * of a DOM id; `label` is a literal or is read from the strings port; `keywords` also match the
 * query; `icon` is an id that the renderer interprets; `command` runs once `/query` is removed.
 * `when`, if given, tells on the state where the menu opens whether the entry is listed; an entry
 * without it is listed except where nothing up to the caret's nearest isolating ancestor can take
 * one more block, such as a table cell that holds one paragraph (ADR 0010, section 2).
 */
export type SlashEntry = {
    readonly id: string;
    readonly label: string | ((strings: Readonly<Strings>) => string);
    readonly keywords?: readonly string[];
    readonly icon?: string;
    readonly command: Command;
    readonly when?: (state: EditorState) => boolean;
};
export type NodeDefinition = Common & {
    readonly kind: 'node';
    readonly spec: NodeSpec;
    readonly nodeView?: NodeViewFactory;
    /** Input rules, made from the node type of the editor's schema. */
    readonly inputRules?: (type: NodeType) => readonly InputRule[];
    /** Entries of the slash menu, in this order. */
    readonly slash?: readonly SlashEntry[];
    /**
     * Node attributes that hold a URL (ADR 0004, section 2), checked on every path: `'image'` for a
     * resource the node shows, by the image check (only such a definition may write `src`, on
     * `img`); `'link'` for a link target, by the link check, or `null` for none.
     */
    readonly resources?: Readonly<Record<string, 'image' | 'link'>>;
    /**
     * Checks the whole node, content included, wherever its attributes are validated (ADR 0010,
     * section 2): `false` or a throw refuses it, and paste and imports keep its text.
     */
    readonly check?: (node: Node) => boolean;
};
/** A mark type, with the same `toDOM` restriction as a node. */
export type MarkDefinition = Common & {
    readonly kind: 'mark';
    readonly spec: MarkSpec;
    /** Input rules, made from the mark type of the editor's schema. */
    readonly inputRules?: (type: MarkType) => readonly InputRule[];
};
export type Definition = NodeDefinition | MarkDefinition;
/** Defines a node type, frozen deeply; the definition is checked when an editor registers it. */
export declare function defineNode(definition: Omit<NodeDefinition, 'kind'>): NodeDefinition;
/** Defines a mark type, frozen deeply; the definition is checked when an editor registers it. */
export declare function defineMark(definition: Omit<MarkDefinition, 'kind'>): MarkDefinition;
/** What the registry attaches to each node or mark spec it builds. */
export type Meta = {
    readonly markdown: MarkdownMapping;
    readonly validate: Validator | undefined;
    readonly check?: ((node: Node) => boolean) | undefined;
    /** Renders the node or mark and checks the output; throws a configuration error naming the type. */
    readonly checkRender: (subject: Node | Mark) => void;
};
export declare const META: unique symbol;
export declare const metaOf: (spec: NodeSpec | MarkSpec) => Meta | undefined;
/**
 * The first reason why `node` or one of its marks fails its validator, named; else `null`. A
 * validator that throws counts as a failure. A refused render throws a configuration error.
 */
export declare function refusalOf(node: Node): string | null;
/** Why this node or mark alone fails its validator, named; else `null`. Its marks are not checked. */
export declare function ownRefusal(subject: Node | Mark): string | null;
/**
 * Why `setJSON` would refuse `node`: its content breaks the schema, or it or a node inside it
 * fails a resource check or a validator. `null` when it is valid (ADR 0004, section 3).
 */
export declare function nodeRefusal(node: Node): string | null;
/** The first refusal of `node` or of a node inside it; else `null`. */
export declare function refusalIn(node: Node): string | null;
/** A command that inserts a `name` node with `attrs` at the selection, refused if they are invalid. */
export declare function insertNode(name: string, attrs?: Attrs): Command;
/**
 * A command that inserts the node `build` makes from the schema at the selection, refused when it
 * makes none or `nodeRefusal` refuses it. From inside an isolating textblock such as a caption,
 * the node goes after it, or after the nearest ancestor that can be followed by it (ADR 0004,
 * sections 3 and 5). The caret goes after the node, or `inside` it, in its first text position.
 */
export declare function insertBlock(build: (schema: Schema) => Node | null, caret?: 'after' | 'inside'): Command;
export {};
// dictation.d.ts
import type { Outcome } from './composition.ts';
import type { Editor, Feature } from './editor.ts';
/** What a host does with dictated text; every call returns what the editor did. */
export type DictationController = {
    /**
     * Shows `text` (no line break) in a text widget at the insertion point, replacing the previous
     * interim text; the document does not change. Dropped (`refused`) during a composition, and
     * refused when the document has no textblock to show it in.
     */
    interim(text: string): Outcome;
    /**
     * Inserts `text` (not empty, no line break) at the bookmark in one transaction and one undo
     * step, and clears the interim text; queued during a composition.
     */
    commit(text: string): Outcome;
    /** Clears the interim text; `refused` when there is none. */
    cancel(): Outcome;
    /** Ends the dictation: clears the interim text; every later call is refused. */
    destroy(): Outcome;
};
/**
 * The dictation feature for `createEditor({ features })`: its plugin and the commands that
 * `dictation(editor)` runs. No key is bound.
 */
export declare function dictationFeature(): Feature;
/**
 * Starts a dictation in an editor created with `dictationFeature()`, with a bookmark taken from
 * the selection; a later controller of the same editor supersedes this one. Throws a
 * `ConfigurationError` without the feature.
 */
export declare function dictation(editor: Editor): DictationController;
// drop.d.ts
import type { EditorState } from 'prosemirror-state';
import { Decoration, type EditorView } from 'prosemirror-view';
export type Coords = {
    readonly left: number;
    readonly top: number;
};
/** The block next to the boundary of a drop, and its side; `null` when no drag is over it. */
export type Target = {
    readonly index: number;
    readonly after: boolean;
} | null;
export declare const posAt: (state: EditorState, index: number) => number;
export declare const coordsOf: (event: MouseEvent) => Coords;
export declare function blockDOM(view: EditorView, index: number): HTMLElement | null;
/** The top-level block under `coords` (by `posAtCoords`) and the half of it they are in. */
export declare function dropTarget(view: EditorView, coords: Coords): Target;
/**
 * The boundary where a block dropped at `coords` goes: before the top-level block there when
 * `coords` are in its upper half, after it otherwise; `null` outside the document.
 */
export declare function dropBoundary(view: EditorView, coords: Coords): number | null;
/** The drop indicator at `target`: a class on the block beside the boundary. */
export declare function indicator(state: EditorState, target: Target): Decoration[];
// editor.d.ts
import type { Schema } from 'prosemirror-model';
import { type Command, EditorState, Plugin } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { type Outcome } from './composition.ts';
import type { CommandFactory, Definition, NodeViewFactory } from './definitions.ts';
import { type NodeJSON } from './json.ts';
import { type MenuState } from './menu.ts';
import { type KeyBinding } from './plugins.ts';
import { type Strings } from './strings.ts';
/** What an editor gives a feature's plugins when it is created. */
export type FeatureContext = {
    readonly schema: Schema;
    readonly strings: Readonly<Strings>;
    /** The editor's id prefix, for the ids the feature creates. */
    readonly idPrefix: string;
    /** Announces a text through the editor's polite live region, or the host's `onAnnounce`. */
    readonly announce: (text: string) => void;
    /** The editor's `run` and `can`, for a feature that runs commands by name. */
    readonly run: (name: string, ...args: unknown[]) => Outcome;
    readonly can: (name: string, ...args: unknown[]) => boolean;
    /** Whether the host's `keymap` binds or frees a key, in prosemirror-keymap's notation. */
    readonly hostKey: (key: string) => boolean;
};
/**
 * What an entry point such as `@belisama/core/suggestions` adds to an editor: ProseMirror plugins,
 * made once when the editor is created and kept by `setJSON`, and commands run by `editor.run`.
 */
export type Feature = {
    /** Names the feature in configuration errors. */
    readonly name: string;
    readonly plugins?: (context: FeatureContext) => readonly Plugin[];
    /** Commands that `editor.run(name, ...args)` runs; names are unique in the editor. */
    readonly commands?: Readonly<Record<string, CommandFactory>>;
    /**
     * Called when `editor.run` queues one of these commands during a composition, with its
     * arguments and the state it was checked on, so that the feature can report that it waits.
     */
    readonly onQueued?: (name: string, args: readonly unknown[], state: EditorState) => void;
    /**
     * Keys bound to ProseMirror commands, in prosemirror-keymap's notation. They come after the
     * host's `keymap`, which rebinds or frees them, and before core's own keys; none runs during a
     * composition. When several features bind a key, their commands are tried in `features` order.
     */
    readonly keymap?: Readonly<Record<string, Command>>;
};
export type EditorOptions = {
    /** The element that receives the editable area. */
    mount: HTMLElement;
    /** Canonical JSON to start from; one empty paragraph when absent. */
    content?: unknown;
    /**
     * Whether the writer may change the document; `true` by default. While `false`, nothing that
     * the writer or a command does changes it (`setJSON` still loads a document), and the textbox
     * has `aria-readonly="true"` and stays reachable by Tab.
     */
    editable?: boolean;
    /** User-facing texts; English defaults for the missing ones. */
    strings?: Partial<Strings>;
    /** Prefix of every id the editor creates; defaults to the mount element's `id`. */
    idPrefix?: string;
    /** Called after each transaction that changes the document (not after `setJSON`). */
    onChange?: (editor: Editor) => void;
    /**
     * Called once for each state the view takes: after each dispatched transaction (after
     * `onChange`), and after `setJSON` sets its document (an open slash menu's closing is reported
     * first). Not for the initial state, nor after `destroy`. For reading the state (ADR 0008, section 4): a change requested from it is
     * guarded like any other and reported by a nested call.
     */
    onUpdate?: (editor: Editor) => void;
    /** Called with the final outcome of each change that was queued (during a composition or its replay). */
    onSettled?: (settled: {
        name: string;
        outcome: Outcome;
    }) => void;
    /** Node and mark definitions to add after the built-ins, in this order. */
    extensions?: readonly Definition[];
    /** Allowed heading levels: strictly increasing whole numbers from 1 to 6; default `[1, 2, 3]`. */
    headingLevels?: readonly number[];
    /** Schemes that links may use besides http, https and mailto, for example `['tel']`. */
    linkProtocols?: readonly string[];
    /** Schemes that images may use besides http, https and raster `data:`, for example `['blob']`. */
    imageProtocols?: readonly string[];
    /** Node views that replace the definitions' own, by node name. */
    nodeViews?: Readonly<Record<string, NodeViewFactory>>;
    /**
     * Called with the slash menu's state each time it changes, for the renderer. It runs while the
     * view updates its state and must not change the editor.
     */
    onMenu?: (state: MenuState) => void;
    /** Announces a text politely; without it, the editor creates its own live region. */
    onAnnounce?: (text: string) => void;
    /** Plugins and commands of entry points, such as `suggestions()`, in this order. */
    features?: readonly Feature[];
    /**
     * The host's keys, in prosemirror-keymap's notation (`Mod-u`): a command name, a name with its
     * arguments (`['setHeading', 2]`), or `false` to remove core's binding of that key and leave it
     * to the browser and the host. They run before core's keys, after an open slash menu's.
     */
    keymap?: Readonly<Record<string, KeyBinding>>;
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
     * Makes the document editable or read-only (see `EditorOptions.editable`); queued during a
     * composition. Throws a `ConfigurationError` for a value that is not a boolean.
     */
    setEditable(editable: boolean): Outcome;
    /**
     * Runs a definition's command with `args`. Refused at once when it does not apply now; queued
     * during a composition. Throws a `ConfigurationError` for an unknown command.
     */
    run(name: string, ...args: unknown[]): Outcome;
    /**
     * Whether `run(name, ...args)` would apply now, without changing anything: for the enabled
     * state of a toolbar button. Throws a `ConfigurationError` for an unknown command.
     */
    can(name: string, ...args: unknown[]): boolean;
    /**
     * Moves the caret to the start of the heading at `pos` (an `OutlineEntry`'s), focuses the
     * editor and announces the heading politely; also in read-only mode. `refused` when no heading
     * starts at `pos`; queued during a composition, then the same heading by its rank is chosen.
     */
    focusHeading(pos: number): Outcome;
    /** The headless slash menu. */
    readonly menu: {
        state(): MenuState;
        /** Runs a listed entry in place of `/query`; queued during a composition. */
        select(id: string): Outcome;
        /** Closes the menu and leaves the text as it is. */
        close(): void;
    };
    /**
     * Removes everything the editor added to the mount element. Afterwards `run`, `setJSON`,
     * `setEditable` and `menu.select` are `refused`, `can` is false and a transaction dispatched to the view is ignored.
     */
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
// files.d.ts
import type { Feature } from './editor.ts';
import { type NodeJSON } from './json.ts';
/** What the port receives besides the files. */
export type FilesContext = {
    readonly source: 'drop' | 'paste';
    /** Aborted when the editor is destroyed or its document replaced (`setJSON`). */
    readonly signal: AbortSignal;
};
export type FilesOptions = {
    /** MIME types or `type/*` patterns that reach the port; an empty list refuses every file. */
    readonly accept: readonly string[];
    /** The largest size in bytes that reaches the port; no limit by default. */
    readonly maxSize?: number;
    /** Whether files win over the HTML that a paste or a drop also carries; `false` by default. */
    readonly preferFiles?: boolean;
    /**
     * The host's port: uploads or reads the files and resolves to the blocks to insert, or to `[]`.
     * The blocks are untrusted: parsed through the schema, refused ones dropped and counted.
     */
    readonly onFiles: (files: readonly File[], context: FilesContext) => Promise<readonly NodeJSON[]>;
};
/**
 * The files feature for `createEditor({ features })`: hands the files dropped or pasted on the
 * editor to `onFiles` and inserts the blocks it resolves to. Throws a `ConfigurationError`
 * without `accept` or `onFiles`.
 */
export declare function filesFeature(options: FilesOptions): Feature;
// html-import.d.ts
import type { Editor } from './editor.ts';
import { type NodeJSON } from './json.ts';
/**
 * The document that `html` gives in `editor`'s schema, as canonical JSON for `setJSON`. Never
 * throws for markup: what the schema or a validator refuses keeps its text, or is dropped.
 */
export declare function parseHTML(editor: Editor, html: string): NodeJSON;
// html.d.ts
import type { SchemaOptions } from './builtins.ts';
import type { Definition } from './definitions.ts';
/** The options of `createEditor` that shape the schema. */
export type HTMLOptions = SchemaOptions & {
    /** Node and mark definitions to add after the built-ins, as given to `createEditor`. */
    readonly extensions?: readonly Definition[];
};
/** Turns canonical JSON into HTML; throws a `DocumentError` for a document `setJSON` would refuse. */
export type HTMLRenderer = (json: unknown) => string;
/** Builds an htmlRenderer for these options once, for many documents. */
export declare function htmlRenderer(options?: HTMLOptions): HTMLRenderer;
/** Renders canonical JSON as HTML with the schema options of `createEditor`. */
export declare const renderHTML: (json: unknown, options?: HTMLOptions) => string;
// index.d.ts
export { baseDefinitions, type SchemaOptions } from './builtins.ts';
export type { Outcome, Settled } from './composition.ts';
export { countText, type TextCount } from './count.ts';
export { type Attrs, type CommandFactory, type CustomMarkdown, type Definition, defineMark, defineNode, insertBlock, insertNode, type MarkDefinition, type MarkdownMapping, type MarkdownWriterState, type NodeDefinition, type NodeViewContext, type NodeViewFactory, nodeRefusal, type SlashEntry, type Validator, } from './definitions.ts';
export { createEditor, type Editor, type EditorOptions, type Feature, type FeatureContext, } from './editor.ts';
export { ConfigurationError, DocumentError } from './errors.ts';
export { parseHTML } from './html-import.ts';
export type { NodeJSON } from './json.ts';
export type { MenuItem, MenuState } from './menu.ts';
export { type OutlineEntry, outline } from './outline.ts';
export { isBlockMode, type KeyBinding } from './plugins.ts';
export type { EmbedChoice, EmbedPicker, EmbedPolicy, ImageChoice, ImagePicker, } from './ports.ts';
export { runCommand } from './runner.ts';
export { type SelectionInfo, type SelectionRect, selectionInfo } from './selection-info.ts';
export { defaultStrings, type Strings, type SuggestionText } from './strings.ts';
/** The npm name of this package. */
export declare const packageName = "@belisama/core";
// isolating.d.ts
import type { Command, EditorState } from 'prosemirror-state';
/** Whether the selection touches a textblock whose type is isolating. */
export declare function touchesIsolating(state: EditorState): boolean;
/** `command`, refused when the selection touches an isolating textblock. */
export declare const outsideIsolating: (command: Command) => Command;
/** A list key or command, refused where `outsideList` holds or the selection is isolating. */
export declare const inList: (command: Command) => Command;
// json.d.ts
import { Fragment, type Node, type Schema } from 'prosemirror-model';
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
/**
 * Builds checked nodes from a JSON list, with the checks of `documentFromJSON` (schema, validators,
 * resources, link protocols), or throws a `DocumentError`. Where they may go is the caller's check.
 */
export declare function fragmentFromJSON(schema: Schema, json: readonly unknown[]): Fragment;
/**
 * The canonical JSON of a node, a deep copy: ProseMirror's `toJSON` shares the attribute objects
 * of the live document.
 */
export declare const documentToJSON: (doc: Node) => NodeJSON;
// markdown.d.ts
import { type Node, type Schema } from 'prosemirror-model';
import type { Outcome } from './composition.ts';
import type { Editor } from './editor.ts';
/** Markdown import and export for one schema. */
export type MarkdownCodec = {
    /** A checked document; never throws for Markdown input: what the schema lacks keeps its text. */
    parse(markdown: string): Node;
    serialize(doc: Node): string;
};
export declare function markdownCodec(schema: Schema): MarkdownCodec;
/** The editor's document as CommonMark. */
export declare const getMarkdown: (editor: Editor) => string;
/**
 * Replaces the editor's document with Markdown, like `setJSON`: not an undoable step, queued
 * during a composition, validated like JSON.
 */
export declare const setMarkdown: (editor: Editor, markdown: string) => Outcome;
// menu.d.ts
import { Plugin } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type { Definition } from './definitions.ts';
import type { Strings } from './strings.ts';
export type MenuItem = {
    readonly id: string;
    readonly label: string;
    /** The entry's icon id, for the renderer. */
    readonly icon: string | undefined;
    readonly active: boolean;
    /** `id`, `class`, `role` and `aria-selected`, for the option element. */
    readonly attributes: Readonly<Record<string, string>>;
};
export type MenuState = {
    readonly open: boolean;
    /** The text typed after `/`. */
    readonly query: string;
    /** The document position of `/` while open, to place the listbox. */
    readonly from: number | null;
    /** The matching entries, in registration order. */
    readonly items: readonly MenuItem[];
    /** `id`, `class`, `role` and `aria-label`, for the listbox element. */
    readonly attributes: Readonly<Record<string, string>>;
};
export type MenuOptions = {
    readonly definitions: readonly Definition[];
    readonly strings: Readonly<Strings>;
    readonly idPrefix: string;
    readonly onMenu: ((state: MenuState) => void) | undefined;
    readonly announce: (text: string) => void;
};
export type Menu = {
    readonly plugin: Plugin;
    state(view: EditorView): MenuState;
    /** Removes `/query` and runs the entry, in one transaction that starts an undo step (FR-L4). */
    select(view: EditorView, id: string): boolean;
    close(view: EditorView): void;
};
export declare function slashMenu(options: MenuOptions): Menu;
// outline.d.ts
import type { EditorState } from 'prosemirror-state';
/** One heading of the outline. */
export type OutlineEntry = {
    readonly level: number;
    /** The heading's text, marks left out; `''` for an empty heading. */
    readonly text: string;
    /** The position just before the heading node, for `editor.focusHeading`. */
    readonly pos: number;
};
/** Every `heading` node of the document, nested ones included, in document order. */
export declare function outline(state: EditorState): readonly OutlineEntry[];
// paste.d.ts
import { Fragment, type Node, type Schema, Slice } from 'prosemirror-model';
import { Plugin } from 'prosemirror-state';
/** Drops what fails a validator or the render check, keeping its text (paste and Markdown import). */
export declare function clean(fragment: Fragment, schema: Schema): Fragment;
/** The inline content of a slice's blocks, joined by `separator` or spaces, as `parent` allows it. */
export declare function inlineFor(slice: Slice, parent: Node, schema: Schema, separator?: Node): Slice;
export declare function cleanPaste(schema: Schema): Plugin;
// placeholder.d.ts
import type { Node } from 'prosemirror-model';
import { Plugin } from 'prosemirror-state';
/** Whether the document is one empty paragraph: the only state the placeholder shows in. */
export declare function isEmptyDocument(doc: Node): boolean;
export declare function placeholderPlugin(text: string): Plugin;
// plugins.d.ts
import type { Schema } from 'prosemirror-model';
import { type Command, type EditorState, Plugin, PluginKey } from 'prosemirror-state';
import type { CommandFactory, Definition } from './definitions.ts';
/**
 * The key of block mode's state, owned by `./block-actions` (ADR 0009, section 3): its block's
 * position, or `null` when off. Here so that core's keys can read it (ADR 0010, section 2).
 */
export declare const BLOCK_MODE: PluginKey<number | null>;
/** Whether block mode (`./block-actions`) is on in `state`. */
export declare const isBlockMode: (state: EditorState) => boolean;
/** What a host binds a key to: a command name, a name with its arguments, or `false`. */
export type KeyBinding = string | readonly [string, ...unknown[]] | false;
/** The host's keymap, checked: commands made from their names, and the keys it frees. */
export type HostKeys = {
    readonly bindings: Readonly<Record<string, Command>>;
    readonly freed: readonly string[];
};
/**
 * Checks the features' keymaps (ADR 0009, section 3): key names as prosemirror-keymap reads them,
 * and commands; the errors name the feature.
 */
export declare function featureKeymaps(features: readonly {
    readonly name: string;
    readonly keymap?: Readonly<Record<string, Command>>;
}[]): readonly Readonly<Record<string, Command>>[];
/** Checks the `keymap` option against the editor's commands and prosemirror-keymap's key names. */
export declare function hostKeys(keymap: Readonly<Record<string, KeyBinding>> | undefined, commands: ReadonlyMap<string, CommandFactory>): HostKeys;
/**
 * Whether the host's keymap binds or frees a key given in prosemirror-keymap's notation, matched
 * as a key press would be: `Shift-Mod-d` is `Mod-Shift-d`.
 */
export declare function hostOwns(host: HostKeys): (key: string) => boolean;
/**
 * Input rules first, then the `inner` plugins (the slash menu, whose keys come before the others),
 * the host's keys, the features' keys (in their order), the frame's keys, the definitions' keys and
 * ProseMirror's base keys; a key the host binds or frees skips the last four, and a freed key goes
 * on to the browser, as Tab and Shift-Tab the host does not bind go in block mode.
 */
export declare function pluginsOf(schema: Schema, definitions: readonly Definition[], inner?: readonly Plugin[], host?: HostKeys, features?: readonly Readonly<Record<string, Command>>[]): Plugin[];
// ports.d.ts
/** An image the host chose: an address that passes the image check, and its alternative text. */
export type ImageChoice = {
    readonly src: string;
    readonly alt: string;
    /** Plain text for the caption. */
    readonly caption?: string;
    readonly credit?: string;
    /** Intrinsic size in pixels, to reserve the space before the image loads. */
    readonly width?: number;
    readonly height?: number;
};
/** Asks the host for one image, or several; an empty list when the user cancels. */
export type ImagePicker = (request: {
    readonly multiple: boolean;
}) => Promise<readonly ImageChoice[]>;
/** A page the host chose to embed: a link target and an optional title. */
export type EmbedChoice = {
    readonly url: string;
    readonly title?: string;
};
/** Asks the host for a page to embed; `null` when the user cancels. */
export type EmbedPicker = () => Promise<EmbedChoice | null>;
/**
 * Gives, for a checked address, an element the host created (a player, a card) for the editor to
 * show above the embed's link, with what to call when it goes; `null` to show the link alone.
 */
export type EmbedPolicy = (url: string) => {
    dom: HTMLElement;
    destroy?(): void;
} | null;
// registry.d.ts
import { Schema } from 'prosemirror-model';
import { type SchemaOptions } from './builtins.ts';
import { type CommandFactory, type Definition, type NodeViewFactory } from './definitions.ts';
export type Registry = {
    readonly schema: Schema;
    readonly commands: ReadonlyMap<string, CommandFactory>;
    readonly nodeViews: Readonly<Record<string, NodeViewFactory>>;
    /** Every definition, built-ins first, in registration order. */
    readonly definitions: readonly Definition[];
};
/** Checks the definitions and builds what the editor needs; throws a `ConfigurationError`. */
export declare function register(extensions: readonly Definition[], nodeViews?: Readonly<Record<string, NodeViewFactory>>, options?: SchemaOptions): Registry;
// runner.d.ts
import { type Command, Plugin } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type { Outcome } from './composition.ts';
/** What the editor puts in its runner plugin's state; `run` is gone once it is destroyed. */
export type Runner = {
    run?: ((name: string, command: Command) => Outcome) | undefined;
};
/** The plugin that carries `runner` through every state of the editor, replaced ones included. */
export declare const runnerPlugin: (runner: Runner) => Plugin;
/**
 * Runs `command` through the composition guard of the editor that owns `view`: `done` as its own
 * undo step, `queued` during a composition (then `onSettled` with `name`), `refused` when it does
 * not apply, or when no belisama editor owns the view or it was destroyed.
 */
export declare function runCommand(view: EditorView, name: string, command: Command): Outcome;
/** Runs `command` on the view as one undo step: the history group is closed before and after. */
export declare function runAlone(view: EditorView, command: Command): boolean;
// selection-info.d.ts
import type { Editor } from './editor.ts';
/** A rectangle in viewport coordinates, as `getBoundingClientRect` gives it, copied. */
export type SelectionRect = {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly width: number;
    readonly height: number;
};
/** What `selectionInfo` returns. */
export type SelectionInfo = {
    readonly empty: boolean;
    readonly from: number;
    readonly to: number;
    /** The selection's box; `null` for an empty selection or a destroyed editor. */
    readonly rect: SelectionRect | null;
    /** The names of the marks that are on (see `selectionInfo`), in the schema's order. */
    readonly marks: readonly string[];
    /** The `href` of the link that covers the whole selection, otherwise `null`. */
    readonly link: string | null;
};
/**
 * The state of a selection toolbar, read only: `empty`, `from`, `to`, `rect`, `marks` (for a
 * caret the stored marks or the marks at the caret; for a range the marks on all its text; none
 * for a node selection) and `link`. It never dispatches, also during a composition.
 */
export declare function selectionInfo(editor: Editor): SelectionInfo;
// strings.d.ts
/** What the announcement of a suggestion says; each text is cut to 80 characters. */
export type SuggestionText = {
    /** The host's label, or an empty string. */
    readonly label: string;
    /** The text it deletes and the text it inserts, either of them possibly empty. */
    readonly deletes: string;
    readonly inserts: string;
    /** Whether the text it was made for has changed since: it can no longer be applied. */
    readonly stale: boolean;
};
export type Strings = {
    /** Accessible name of the editable area. */
    editorLabel: string;
    /**
     * Shown in an empty document, and given to assistive technologies as `aria-placeholder`; empty
     * by default, so that nothing shows unless the host gives a text in its language.
     */
    placeholder: string;
    /** Accessible name of the slash menu's listbox. */
    menuLabel: string;
    /** Announced when the menu opens. */
    menuOpened: (count: number) => string;
    /** Announced when the number of results changes. */
    menuResults: (count: number) => string;
    /** Announced when the menu closes. */
    menuClosed: string;
    /** Announced when `editor.focusHeading` moves the caret to a heading. */
    headingFocused: (level: number, text: string) => string;
    /** Labels of the built-in slash entries. */
    slashParagraph: string;
    slashHeading: (level: number) => string;
    slashBlockquote: string;
    slashBulletList: string;
    slashOrderedList: string;
    slashHorizontalRule: string;
    /** Announced when the caret enters a suggestion (`@belisama/core/suggestions`). */
    suggestionEntered: (suggestion: SuggestionText) => string;
    /** Announced when suggestions are applied, ignored, or become stale. */
    suggestionsApplied: (count: number) => string;
    suggestionsIgnored: (count: number) => string;
    suggestionsStale: (count: number) => string;
    /** Announced by the block commands (`@belisama/core/block-actions`); positions count from 1. */
    blockMoved: (position: number, count: number) => string;
    /** Announced when a move is refused at the first (`up`) or the last (`down`) block. */
    blockNotMoved: (direction: 'up' | 'down') => string;
    /** Announced when a block key acts on a block that the host's `movable` protects. */
    blockProtected: () => string;
    blockDuplicated: (position: number, count: number) => string;
    /** `count`: the blocks left. */
    blockDeleted: (count: number) => string;
    blockSelected: (position: number, count: number) => string;
    /** Announced when block mode ends. */
    blockReleased: () => string;
    /** The name of a host's block handle (`@belisama/core/block-actions`): "Block 3 of 7: actions". */
    blockHandle: (position: number, count: number) => string;
    /** The block actions menu's name when no handle names it: "Actions for block 3 of 7". */
    blockActionsLabel: (position: number, count: number) => string;
    /** The labels of the block actions menu's items. */
    blockMoveUp: string;
    blockMoveDown: string;
    blockDuplicate: string;
    blockDelete: string;
    blockSelect: string;
    /** The placeholder of files handed to the host (`@belisama/core/files`), also announced. */
    filesPending: (count: number) => string;
    /** Announced when the blocks made from files are inserted. */
    filesInserted: (count: number) => string;
    /** Announced for files the feature refuses (type, size, read-only) and blocks the schema refuses. */
    filesRefused: (count: number) => string;
};
/** English defaults; the host supplies its own language. */
export declare const defaultStrings: Readonly<Strings>;
// suggestion-check.d.ts
import { Slice } from 'prosemirror-model';
import type { EditorState } from 'prosemirror-state';
import { type Piece } from './suggestion-show.ts';
export type RefusalReason = 'range' | 'mismatch' | 'shape' | 'schema' | 'duplicate' | 'unchanged';
/** A suggestion as the plugin holds it. */
export type Held = {
    readonly id: string;
    readonly label: string | undefined;
    readonly from: number;
    readonly to: number;
    /** The slice of the range when it was added: a different one makes the suggestion stale. */
    readonly kept: Slice;
    /** What applying it inserts in the range. */
    readonly slice: Slice;
    readonly stale: boolean;
    readonly deletes: string;
    readonly inserts: string;
    /** What shows it, relative to `from`, exact while it is pending. */
    readonly pieces: readonly Piece[];
    /** Where its pieces are in the document while it is stale, mapped from where they were. */
    readonly shown?: readonly Piece[] | undefined;
    /** For `from` and `to`: the changes made where they were since they were lost, the last on top. */
    readonly lost?: readonly [readonly Lost[], readonly Lost[]] | undefined;
};
/**
 * A change made where an edge was: what it deleted and inserted there, and where in the deleted
 * span the edge was. The edge waits at its start until an undo makes exactly the reverse change.
 */
export type Lost = {
    readonly deleted: Slice;
    readonly inserted: Slice;
    readonly offset: number;
};
export type Checked = {
    readonly held: Held;
} | {
    readonly id: string;
    readonly reason: RefusalReason;
};
/** Labels and announced texts are cut to 80 characters (code points). */
export declare const cut: (text: string) => string;
/**
 * Checks `payload` against `state`; `ids` holds the ids already taken and gains this one. A
 * `ConfigurationError` from a definition's render check is a defect of the host and is thrown.
 */
export declare function checkSuggestion(state: EditorState, payload: unknown, ids: Set<string>): Checked;
// suggestion-show.d.ts
import type { Node } from 'prosemirror-model';
import type { Mappable, Step } from 'prosemirror-transform';
import { Decoration } from 'prosemirror-view';
/** What shows a suggestion: deleted spans and leaf blocks, inserted text and blocks (widgets). */
export type Piece = {
    readonly kind: 'deleted' | 'node' | 'inserted' | 'block';
    readonly from: number;
    readonly to: number;
    /** The text of a widget: one line for inserted text, one per block for inserted blocks. */
    readonly lines?: readonly string[];
};
/** The text that stands for a leaf: its `leafText`, else its type name and `alt` attribute. */
export declare function placeholder(node: Node): string;
/**
 * The pieces that show `step` applied to `doc` (giving `after`), relative to `base`; `null` when the
 * change set is empty, so that nothing is applied that cannot be seen.
 */
export declare function piecesOf(doc: Node, after: Node, step: Step, base: number): Piece[] | null;
export declare const shift: (pieces: readonly Piece[], offset: number) => Piece[];
/** Maps pieces through a change; those whose content went are dropped. */
export declare function mapPieces(pieces: readonly Piece[], mapping: Mappable): Piece[];
/** The decorations of one suggestion's pieces, in document positions. */
export declare function decorationsOf(pieces: readonly Piece[], id: string, stale: boolean): Decoration[];
// suggestions.d.ts
import { type EditorState } from 'prosemirror-state';
import type { Feature } from './editor.ts';
import type { NodeJSON } from './json.ts';
import { type RefusalReason } from './suggestion-check.ts';
export type { RefusalReason } from './suggestion-check.ts';
/** A suggestion, as the host gives it; untrusted until checked. */
export type Suggestion = {
    /** Unique among the suggestions held; chosen by the host. */
    readonly id: string;
    readonly range: {
        readonly from: number;
        readonly to: number;
    };
    /** The text the host saw in the range: `doc.textBetween(from, to, '\n', '\uFFFC')`. */
    readonly expected: string;
    readonly replacement: {
        readonly text: string;
    } | {
        readonly inline: readonly NodeJSON[];
    } | {
        readonly blocks: readonly NodeJSON[];
    };
    /** Shown and announced as text, cut to 80 characters, for example "Shorter". */
    readonly label?: string;
};
export type SuggestionState = 'pending' | 'applied' | 'ignored' | 'stale';
/** An outcome, reported to the host's `onEvent` from the plugin view. */
export type SuggestionEvent = {
    readonly id: string;
    readonly state: 'refused';
    readonly reason: RefusalReason;
}
/** A queued apply refused when it ran, because the suggestion had become stale meanwhile. */
 | {
    readonly id: string;
    readonly state: 'refused';
    readonly reason: 'stale';
} | {
    readonly id: string;
    readonly state: 'queued' | 'applied' | 'ignored' | 'stale' | 'pending';
};
/** A held suggestion, as `suggestionsOf` describes it for controls. */
export type SuggestionInfo = {
    readonly id: string;
    readonly state: 'pending' | 'stale';
    readonly range: {
        readonly from: number;
        readonly to: number;
    };
    readonly label?: string;
    /** The text of the range when it was added, leaves as placeholders such as `[image: A cat]`. */
    readonly deletes: string;
    /** The text of the replacement, with the same placeholders. */
    readonly inserts: string;
    /**
     * Whether the commands act on it when they are given no id: the one last reached by
     * `nextSuggestion` or `previousSuggestion` while the caret is still in it, else the innermost one
     * holding the caret, else the first.
     */
    readonly current: boolean;
};
export type SuggestionsOptions = {
    /**
     * Receives each outcome once, after the view has been updated. It runs while the view updates
     * its plugin views and must not change the editor.
     */
    readonly onEvent?: (event: SuggestionEvent) => void;
};
/**
 * The suggestion feature for `createEditor({ features })`: its plugin, and the commands
 * `addSuggestions`, `applySuggestion`, `ignoreSuggestion`, `applyAll`, `ignoreAll`,
 * `nextSuggestion` and `previousSuggestion` for `editor.run`. No key is bound (ADR 0005, section 5).
 */
export declare function suggestions(options?: SuggestionsOptions): Feature;
/**
 * The held suggestions in document order (of two starting together, the wider first), with the
 * current one. Empty without the plugin.
 */
export declare function suggestionsOf(state: EditorState): SuggestionInfo[];
// tables.d.ts
import { type NodeDefinition } from './definitions.ts';
import type { Feature } from './editor.ts';
/** The texts of the entry; not part of core's `Strings` (ADR 0010, section 7). */
export type TableStrings = {
    /** The name of a read-only table's scrolling region. */
    readonly tableRegion: (rows: number, columns: number) => string;
    /** Announced when a row is added (its number, from 1, the header row included) or deleted. */
    readonly tableRowAdded: (row: number) => string;
    readonly tableRowDeleted: string;
    /** Announced when a column is added (its number, from 1) or deleted. */
    readonly tableColumnAdded: (column: number) => string;
    readonly tableColumnDeleted: string;
    /** Announced when a table command is refused. */
    readonly tableRefused: string;
    /** The labels of the slash entries: "Table" where a table may go, the others in a table. */
    readonly slashTable: string;
    readonly slashAddRowBefore: string;
    readonly slashAddRowAfter: string;
    readonly slashAddColumnBefore: string;
    readonly slashAddColumnAfter: string;
    readonly slashDeleteRow: string;
    readonly slashDeleteColumn: string;
    readonly slashDeleteTable: string;
    readonly slashAlignLeft: string;
    readonly slashAlignCenter: string;
    readonly slashAlignRight: string;
    readonly slashAlignNone: string;
};
export type TablesOptions = {
    /** The most rows a table may have, its header row included: 100 by default, at least 2. */
    readonly maxRows?: number;
    /** The most columns a table may have: 20 by default, at least 1. */
    readonly maxColumns?: number;
    /** Texts merged over `defaultTableStrings`. */
    readonly strings?: Partial<TableStrings>;
};
/** What `tables()` gives: the definitions for `extensions`, the feature for `features`. */
export type Tables = {
    readonly definitions: readonly NodeDefinition[];
    readonly feature: Feature;
};
export declare const defaultTableStrings: Readonly<TableStrings>;
/**
 * GFM tables for `createEditor({ extensions: definitions, features: [feature] })`. Throws a
 * `ConfigurationError` for bounds that are not whole numbers (at least 2 rows and 1 column) or
 * strings of the wrong kind.
 */
export declare function tables(options?: TablesOptions): Tables;
// tasks.d.ts
import type { Feature } from './editor.ts';
/** The texts of the entry; not part of core's `Strings` (ADR 0010, section 7). */
export type TaskStrings = {
    /** The accessible name of a task's checkbox, from the text of the task's first paragraph. */
    readonly taskCheckbox: (text: string) => string;
    /** Announced when a toggle checks a task, and when it unchecks one. */
    readonly taskDone: string;
    readonly taskNotDone: string;
};
export type TasksOptions = {
    /** Texts merged over `defaultTaskStrings`. */
    readonly strings?: Partial<TaskStrings>;
    /**
     * In read-only mode, makes the checkboxes enabled tab stops: a toggle calls this with the task's
     * index in document order (from 0) and the state asked for, and changes nothing. After the next
     * `setJSON`, focus returns to the checkbox of the same index, or to the editor.
     */
    readonly onReadOnlyToggle?: (index: number, checked: boolean) => void;
};
export declare const defaultTaskStrings: Readonly<TaskStrings>;
/**
 * The tasks feature for `createEditor({ features })`. Throws a `ConfigurationError` for strings
 * of the wrong kind or an `onReadOnlyToggle` that is not a function.
 */
export declare function tasksFeature(options?: TasksOptions): Feature;
// urls.d.ts
/** Whether a link may point to a URL. */
export type LinkCheck = (url: unknown) => url is string;
/** Whether an image may load from a URL. */
export type ImageCheck = (url: unknown) => url is string;
/** The link check for the default schemes plus `extra`; throws a `ConfigurationError` for a bad one. */
export declare const linkCheck: (extra?: readonly string[]) => LinkCheck;
/** The image check for the default sources plus the schemes of `extra` (`imageProtocols`). */
export declare const imageCheck: (extra?: readonly string[]) => ImageCheck;

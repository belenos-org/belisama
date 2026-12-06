// SPDX-License-Identifier: CECILL-C
// block-actions.d.ts
import { type Editor, type Feature } from '@belisama/core';
import { type BlockActionsController, type BlockActionsOptions, type BlockMenuItemState, type BlockMenuState, type HandleState } from '@belisama/core/block-actions';
import { type PropType, type ShallowRef, type SlotsType, type VNodeChild } from 'vue';
/** What `useBlockActions` takes: core's options, except the two callbacks it handles itself. */
export type UseBlockActionsOptions = Omit<BlockActionsOptions, 'onHandle' | 'onMenu'>;
/** The listeners `useBlockActions` needs on `BelisamaEditor`: spread them on the component. */
export type BlockActionsBinding = {
    readonly onReady: (editor: Editor) => void;
    readonly onDestroy: () => void;
};
/** What `useBlockActions` returns. */
export type BlockActionsHandle = {
    /** core's `blockActionsFeature`, for the editor's `options.features`; one editor only. */
    readonly feature: Feature;
    /** The handle's state (core's `onHandle`): `null` when there is no handle to show. */
    readonly handle: Readonly<ShallowRef<HandleState | null>>;
    /** The menu's state; `undefined` until the editor is ready and again once it is destroyed. */
    readonly menu: Readonly<ShallowRef<BlockMenuState | undefined>>;
    /** core's controller (`open`, `move`, `select`, `close`…), from ready until destroyed. */
    readonly actions: Readonly<ShallowRef<BlockActionsController | undefined>>;
    /** The editor, from ready until it is destroyed. */
    readonly editor: Readonly<ShallowRef<Editor | undefined>>;
    /** Spread on `BelisamaEditor`. */
    readonly bind: BlockActionsBinding;
    /** The handle's props: core's attributes, a button's role and focus, and its listeners. */
    handleProps(): Record<string, unknown>;
    /** The menu's props: core's attributes and the listener that forwards its keys. */
    menuProps(): Record<string, unknown>;
    /** An item's props: its attributes, unchanged, and the click that chooses it. */
    itemProps(item: BlockMenuItemState): Record<string, unknown>;
};
/**
 * The block handle's and the actions menu's logic without their look. Put `feature` in the
 * options of one `BelisamaEditor` and spread `bind` on it.
 */
export declare function useBlockActions(options?: UseBlockActionsOptions): BlockActionsHandle;
/**
 * The default block handle: unstyled, it renders the handle's props on a `div` while there is a
 * handle state, and its default slot (an icon) as its content. The host places it beside its
 * block, from `actions.handle.value.rect`, in the editor's inline-start gutter.
 */
export declare const BelisamaBlockHandle: import("vue").DefineComponent<import("vue").ExtractPropTypes<{
    actions: {
        type: PropType<BlockActionsHandle>;
        required: true;
    };
}>, () => VNodeChild, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<import("vue").ExtractPropTypes<{
    actions: {
        type: PropType<BlockActionsHandle>;
        required: true;
    };
}>> & Readonly<{}>, {}, SlotsType<{
    default: Record<string, never>;
}>, {}, {}, string, import("vue").ComponentProvideOptions, true, {}, any>;
/**
 * The default block actions menu: unstyled, it renders the open menu as a `div` of `div` items
 * keyed by id, focuses the active item after each state, and closes at a pointer press outside it
 * and its handle. Slot: `item` (`{ item }`) for an item's content, its label by default.
 */
export declare const BelisamaBlockMenu: import("vue").DefineComponent<import("vue").ExtractPropTypes<{
    actions: {
        type: PropType<BlockActionsHandle>;
        required: true;
    };
}>, () => VNodeChild, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<import("vue").ExtractPropTypes<{
    actions: {
        type: PropType<BlockActionsHandle>;
        required: true;
    };
}>> & Readonly<{}>, {}, SlotsType<{
    item: {
        item: BlockMenuItemState;
    };
}>, {}, {}, string, import("vue").ComponentProvideOptions, true, {}, any>;
// dictation.d.ts
import type { Editor, Outcome } from '@belisama/core';
import { type ShallowRef } from 'vue';
/** The listeners `useDictation` needs on `BelisamaEditor`: spread them on the component. */
export type DictationBinding = {
    readonly onReady: (editor: Editor) => void;
    readonly onDestroy: () => void;
};
/** What `useDictation` returns. Each call returns core's `Outcome`. */
export type DictationHandle = {
    /**
     * Whether a dictation started by `start` is held. It stays `true` when core ends the dictation
     * by itself (a new document, another dictation started on the editor): calls are then refused
     * until the next `start`.
     */
    readonly active: Readonly<ShallowRef<boolean>>;
    /** The editor, from ready until it is destroyed. */
    readonly editor: Readonly<ShallowRef<Editor | undefined>>;
    /** Spread on `BelisamaEditor`. */
    readonly bind: DictationBinding;
    /**
     * Starts a dictation at the selection of this moment, replacing the one held: `'refused'` before
     * ready and in a read-only editor, `'queued'` during a composition (it starts at its end).
     */
    start(): Outcome;
    /** Shows words not final yet at the insertion point; the document does not change. */
    interim(text: string): Outcome;
    /** Inserts a final phrase, as one undo step. */
    commit(text: string): Outcome;
    /** Hides the interim words. */
    cancel(): Outcome;
    /** Ends the dictation. */
    stop(): Outcome;
};
/**
 * Drives core's dictation from Vue. Spread `bind` on `BelisamaEditor`, whose options include
 * core's `dictationFeature()`. The dictation ends with the editor, and when the scope that called
 * `useDictation` (a component) is disposed.
 */
export declare function useDictation(): DictationHandle;
// editor.d.ts
import { type Editor, type EditorOptions, type MenuState, type NodeJSON, type NodeViewFactory } from '@belisama/core';
import { type PropType } from 'vue';
import { type VueNodeView } from './node-view.ts';
/**
 * What `BelisamaEditor` passes to `createEditor`: every option except `mount` (the component's
 * own element) and `content` (its `modelValue`). Only `editable` and the callbacks follow later
 * changes; the others are read once, when the editor is created.
 */
export type BelisamaEditorOptions = Omit<EditorOptions, 'mount' | 'content' | 'nodeViews'> & {
    /** Node views by node name: core's factories, or Vue components through `vueNodeView`. */
    readonly nodeViews?: Readonly<Record<string, NodeViewFactory | VueNodeView>>;
};
/**
 * Mounts a belisama editor in its own element, with the document as `v-model`.
 *
 * - `modelValue`: the document as canonical JSON; without it the editor starts empty.
 * - `update:modelValue`: the new JSON, once per change made in the editor; a value given by the
 *   host is never emitted back.
 * - `options`: `createEditor`'s options except `mount` and `content`.
 * - `ready`: the `Editor`, once, when it is mounted (in the browser only).
 * - `update`: the `Editor`, once for each state its view takes (core's `onUpdate`).
 * - `menu`: the slash menu's `MenuState`, each time it changes (core's `onMenu`).
 * - `destroy`: once, just before the editor is destroyed (when the component unmounts).
 */
export declare const BelisamaEditor: import("vue").DefineComponent<import("vue").ExtractPropTypes<{
    modelValue: {
        type: PropType<NodeJSON>;
        default: undefined;
    };
    options: {
        type: PropType<BelisamaEditorOptions>;
        default: undefined;
    };
}>, () => import("vue").VNode<import("vue").RendererNode, import("vue").RendererElement, {
    [key: string]: any;
}>[], {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {
    'update:modelValue': (value: NodeJSON) => boolean;
    ready: (editor: Editor) => boolean;
    update: (editor: Editor) => boolean;
    menu: (state: MenuState) => boolean;
    destroy: () => true;
}, string, import("vue").PublicProps, Readonly<import("vue").ExtractPropTypes<{
    modelValue: {
        type: PropType<NodeJSON>;
        default: undefined;
    };
    options: {
        type: PropType<BelisamaEditorOptions>;
        default: undefined;
    };
}>> & Readonly<{
    onDestroy?: () => any;
    onMenu?: (state: MenuState) => any;
    onReady?: (editor: Editor) => any;
    onUpdate?: (editor: Editor) => any;
    "onUpdate:modelValue"?: (value: NodeJSON) => any;
}>, {
    modelValue: NodeJSON;
    options: BelisamaEditorOptions;
}, {}, {}, {}, string, import("vue").ComponentProvideOptions, true, {}, any>;
// index.d.ts
export { BelisamaEditor, type BelisamaEditorOptions } from './editor.ts';
export { BelisamaSlashMenu, type MenuAnchor, type SlashMenuBinding, type SlashMenuHandle, useSlashMenu, } from './menu.ts';
export { NodeViewContent, type NodeViewProps, type VueNodeView, type VueNodeViewOptions, vueNodeView, } from './node-view.ts';
export { BelisamaSelectionToolbar, type SelectionToolbarHandle, type SelectionToolbarState, useSelectionToolbar, } from './selection-toolbar.ts';
export { type BlockState, type CommandCall, type EditorBinding, type EditorStateHandle, type ToolbarState, toolbarState, useEditorState, } from './state.ts';
// json.d.ts
/**
 * Whether two JSON values are equal: same keys and values, key order ignored. Any other object,
 * such as a Date, equals only itself.
 */
export declare function sameJSON(a: unknown, b: unknown): boolean;
// menu.d.ts
import type { Editor, MenuItem, MenuState, Outcome } from '@belisama/core';
import { type PropType, type ShallowRef, type SlotsType, type VNodeChild } from 'vue';
/** Where the `/` is, in viewport coordinates (`view.coordsAtPos`): where to place the listbox. */
export type MenuAnchor = {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
};
/** The listeners `useSlashMenu` needs on `BelisamaEditor`: spread them on the component. */
export type SlashMenuBinding = {
    readonly onReady: (editor: Editor) => void;
    readonly onMenu: (state: MenuState) => void;
    readonly onUpdate: (editor: Editor) => void;
    readonly onDestroy: () => void;
};
/** What `useSlashMenu` returns. */
export type SlashMenuHandle = {
    /** The menu's state; `undefined` until the editor is ready and again once it is destroyed. */
    readonly state: Readonly<ShallowRef<MenuState | undefined>>;
    /** Where the `/` is while the menu is open, otherwise `null`. */
    readonly anchor: Readonly<ShallowRef<MenuAnchor | null>>;
    /** The editor, from ready until it is destroyed. */
    readonly editor: Readonly<ShallowRef<Editor | undefined>>;
    /** Spread on `BelisamaEditor` (with other bindings, through Vue's `mergeProps`). */
    readonly bind: SlashMenuBinding;
    /** Chooses an entry through `editor.menu.select`; `'refused'` before the editor is ready. */
    select(id: string): Outcome;
    /** The listbox's props: `MenuState.attributes`, unchanged. */
    listProps(): Record<string, string>;
    /** An option's props: its attributes, unchanged, and the listeners that choose it. */
    optionProps(item: MenuItem): Record<string, unknown>;
};
/**
 * The slash menu's logic without its look: its state, where to place it, and the props that keep
 * core's ARIA mapping on a listbox of any markup.
 */
export declare function useSlashMenu(): SlashMenuHandle;
/**
 * The default slash menu: unstyled, it renders the handle's state while the menu is open, as a
 * `ul` listbox of `li` options keyed by item id, so that the same elements stay while it is open.
 * Slots: `option` (`{ item }`) for an option's content, `empty` after the listbox with no result.
 */
export declare const BelisamaSlashMenu: import("vue").DefineComponent<import("vue").ExtractPropTypes<{
    menu: {
        type: PropType<SlashMenuHandle>;
        required: true;
    };
}>, () => VNodeChild, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<import("vue").ExtractPropTypes<{
    menu: {
        type: PropType<SlashMenuHandle>;
        required: true;
    };
}>> & Readonly<{}>, {}, SlotsType<{
    option: {
        item: MenuItem;
    };
    empty: Record<string, never>;
}>, {}, {}, string, import("vue").ComponentProvideOptions, true, {}, any>;
// node-view.d.ts
import { type NodeViewContext, type NodeViewFactory, type Outcome } from '@belisama/core';
import { type Component, type PropType, type ShallowRef } from 'vue';
type Node = NodeViewContext['node'];
/** What a node view's component receives as props. */
export type NodeViewProps = {
    /** The ProseMirror node; a new one, of the same type, when it changes. Read it, never mutate. */
    readonly node: Node;
    /** Whether the node is selected as a whole. */
    readonly selected: boolean;
    /** The node's position in the document, or `undefined` once it is gone. */
    readonly getPos: () => number | undefined;
    /** Runs a ProseMirror command through core's composition guard. */
    readonly run: NodeViewContext['run'];
    /** Merges `attrs` into the node's attributes, as one change; `'refused'` once it is gone. */
    readonly setAttrs: (attrs: Readonly<Record<string, unknown>>) => Outcome;
};
/** The node view's element (`as`) and the element that holds its content (`contentAs`). */
export type VueNodeViewOptions = {
    readonly as?: string;
    readonly contentAs?: string;
};
declare const brand: unique symbol;
/** A Vue component registered as a node view, for `options.nodeViews`. */
export type VueNodeView = {
    readonly [brand]: true;
    readonly component: Component;
    readonly options: VueNodeViewOptions;
};
/** Registers `component` as a node view: give it in `options.nodeViews` by node name. */
export declare function vueNodeView(component: Component, options?: VueNodeViewOptions): VueNodeView;
/** What `BelisamaEditor` renders for one node view. */
export type NodeViewEntry = {
    readonly key: number;
    readonly target: HTMLElement;
    readonly component: Component;
    readonly content: {
        readonly element: HTMLElement;
        readonly as: string;
    } | undefined;
    readonly node: ShallowRef<Node>;
    readonly selected: ShallowRef<boolean>;
    readonly getPos: () => number | undefined;
    readonly run: NodeViewContext['run'];
    readonly setAttrs: NodeViewProps['setAttrs'];
};
/**
 * core's node-view factories for `nodeViews`: a `VueNodeView` becomes a factory that adds its
 * entry to `entries` while ProseMirror keeps the node view; a plain factory is kept as it is.
 */
export declare function nodeViewFactories(nodeViews: Readonly<Record<string, NodeViewFactory | VueNodeView>>, entries: ShallowRef<readonly NodeViewEntry[]>): Record<string, NodeViewFactory>;
/** Renders one node view's component with its props; it alone re-renders when they change. */
export declare const NodeViewHost: import("vue").DefineComponent<import("vue").ExtractPropTypes<{
    entry: {
        type: PropType<NodeViewEntry>;
        required: true;
    };
}>, () => import("vue").VNode<import("vue").RendererNode, import("vue").RendererElement, {
    [key: string]: any;
}>, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<import("vue").ExtractPropTypes<{
    entry: {
        type: PropType<NodeViewEntry>;
        required: true;
    };
}>> & Readonly<{}>, {}, {}, {}, {}, string, import("vue").ComponentProvideOptions, true, {}, any>;
/**
 * Where a node view's component puts the node's content: an element into which the content
 * element is moved when it mounts, for the node view's life. Vue renders no child in it.
 */
export declare const NodeViewContent: import("vue").DefineComponent<{}, () => import("vue").VNode<import("vue").RendererNode, import("vue").RendererElement, {
    [key: string]: any;
}>, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<{}> & Readonly<{}>, {}, {}, {}, {}, string, import("vue").ComponentProvideOptions, true, {}, any>;
export {};
// selection-toolbar.d.ts
import { type Editor, type Outcome, type SelectionInfo } from '@belisama/core';
import { type PropType, type ShallowRef, type SlotsType, type VNodeChild } from 'vue';
import type { CommandCall, EditorBinding } from './state.ts';
/** What a selection toolbar shows: core's `selectionInfo`, and what each of its commands can do. */
export type SelectionToolbarState<K extends string> = SelectionInfo & {
    /** For each key of `commands`, whether its call would apply now. */
    readonly can: Readonly<Record<K, boolean>>;
};
/** What `useSelectionToolbar` returns. */
export type SelectionToolbarHandle<K extends string> = {
    /**
     * The selection while the editor has the focus and the selection is not empty, replaced only
     * when it changes; otherwise `null`.
     */
    readonly state: Readonly<ShallowRef<SelectionToolbarState<K> | null>>;
    /** The editor, from ready until it is destroyed. */
    readonly editor: Readonly<ShallowRef<Editor | undefined>>;
    /** Spread on `BelisamaEditor`. */
    readonly bind: EditorBinding;
    /** Runs a command through `editor.run`; `'refused'` before the editor is ready. */
    run(name: string, ...args: unknown[]): Outcome;
    /**
     * A native `button`'s props for the command `key`: no tab stop, the editor's focus and
     * selection kept at a press, `aria-disabled` when it cannot run, and a click that runs it.
     */
    buttonProps(key: K): Record<string, unknown>;
};
/**
 * Follows the selection for a floating toolbar. `commands` names the calls its buttons offer, such
 * as `{ bold: ['toggleStrong'], link: ['setLink', href] }`. The host places it from `state.rect`.
 */
export declare function useSelectionToolbar<K extends string>(commands: Readonly<Record<K, CommandCall>>): SelectionToolbarHandle<K>;
/**
 * The default selection toolbar: an unstyled `div` with the role `toolbar` and the name `label`,
 * rendered while there is a selection to act on, with its buttons from the default slot
 * (`{ state }`). The host places it over the selection, from `state.rect`.
 */
export declare const BelisamaSelectionToolbar: import("vue").DefineComponent<import("vue").ExtractPropTypes<{
    toolbar: {
        type: PropType<SelectionToolbarHandle<string>>;
        required: true;
    };
    label: {
        type: StringConstructor;
        required: true;
    };
}>, () => VNodeChild, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<import("vue").ExtractPropTypes<{
    toolbar: {
        type: PropType<SelectionToolbarHandle<string>>;
        required: true;
    };
    label: {
        type: StringConstructor;
        required: true;
    };
}>> & Readonly<{}>, {}, SlotsType<{
    default: {
        state: SelectionToolbarState<string>;
    };
}>, {}, {}, string, import("vue").ComponentProvideOptions, true, {}, any>;
// state.d.ts
import { type Editor, type MenuState, type Outcome } from '@belisama/core';
import { type ShallowRef } from 'vue';
/** A command and its arguments, as `editor.run` and `editor.can` take them. */
export type CommandCall = readonly [name: string, ...args: unknown[]];
/** A node around the selection: its name and a copy of its attributes. */
export type BlockState = {
    readonly name: string;
    readonly attrs: Readonly<Record<string, unknown>>;
};
/** What `toolbarState` reads: plain values only. */
export type ToolbarState<K extends string> = {
    /** For each key of `commands`, whether its call would apply now. */
    readonly can: Readonly<Record<K, boolean>>;
    /** The marks on the selection (core's `selectionInfo`), in the schema's order. */
    readonly marks: readonly string[];
    /** The `href` of the link over the whole selection, otherwise `null`. */
    readonly link: string | null;
    /** The nodes around the selection's start, innermost first, the document excluded. */
    readonly blocks: readonly BlockState[];
    /** The node selected as a whole (a rule, an image), otherwise `null`. */
    readonly selected: BlockState | null;
    /** The slash menu's state. */
    readonly menu: MenuState;
};
/** The listeners `useEditorState` needs on `BelisamaEditor`: spread them on the component. */
export type EditorBinding = {
    readonly onReady: (editor: Editor) => void;
    readonly onUpdate: (editor: Editor) => void;
    readonly onDestroy: () => void;
};
/** What `useEditorState` returns. */
export type EditorStateHandle<T> = {
    /**
     * `read(editor)`, replaced only when it changes; `undefined` until the editor is ready and
     * again once it is destroyed.
     */
    readonly state: Readonly<ShallowRef<T | undefined>>;
    /** The editor, from ready until it is destroyed. */
    readonly editor: Readonly<ShallowRef<Editor | undefined>>;
    /** Spread on `BelisamaEditor`. */
    readonly bind: EditorBinding;
    /** Runs a command through `editor.run`; `'refused'` before the editor is ready. */
    run(name: string, ...args: unknown[]): Outcome;
};
/**
 * Follows an editor's state for Vue: `read` runs when the editor is ready and after each of its
 * states, and `state` holds its result, replaced only when it is not JSON-equal to the previous
 * one, so that what renders it re-renders only for a change. `read` must only read the editor.
 */
export declare function useEditorState<T>(read: (editor: Editor) => T): EditorStateHandle<T>;
/**
 * The state a toolbar shows, for `useEditorState`. `commands` names the calls it offers, such
 * as `{ bold: ['toggleStrong'], h1: ['setHeading', 1] }`.
 */
export declare function toolbarState<K extends string>(editor: Editor, commands: Readonly<Record<K, CommandCall>>): ToolbarState<K>;
// suggestions.d.ts
import type { Editor, Outcome } from '@belisama/core';
import { type SuggestionInfo } from '@belisama/core/suggestions';
import { type ShallowRef } from 'vue';
import type { EditorBinding } from './state.ts';
/** What a review control does, each through one of core's commands. */
export type SuggestionAction = 'next' | 'previous' | 'apply' | 'ignore' | 'applyAll' | 'ignoreAll';
/** A held suggestion (core's `SuggestionInfo`) and whether `applySuggestion` would run on it now. */
export type SuggestionRow = SuggestionInfo & {
    readonly applicable: boolean;
};
/** What `useSuggestions` reads: plain values only. */
export type SuggestionReview = {
    /** The held suggestions, in document order. */
    readonly suggestions: readonly SuggestionRow[];
    /** The id of the suggestion the actions take when given no id, otherwise `null`. */
    readonly current: string | null;
    /** For each action given no id, whether it would run now. */
    readonly can: Readonly<Record<SuggestionAction, boolean>>;
};
export type SuggestionsOptions = {
    /** Whether a button gives the focus back to the editor after its action; `true` by default. */
    readonly focusEditor?: boolean;
};
/** The props `buttonProps` gives a native `button`. */
export type SuggestionButtonProps = {
    readonly type: 'button';
    readonly 'aria-disabled': 'true' | 'false';
    readonly onMousedown: (event: MouseEvent) => void;
    readonly onClick: () => void;
};
/** What `useSuggestions` returns. */
export type SuggestionsHandle = {
    /** The review, replaced only when it changes; `undefined` before ready and after destroy. */
    readonly state: Readonly<ShallowRef<SuggestionReview | undefined>>;
    /** The editor, from ready until it is destroyed. */
    readonly editor: Readonly<ShallowRef<Editor | undefined>>;
    /** Spread on `BelisamaEditor`. */
    readonly bind: EditorBinding;
    /** Runs an action through `editor.run`; `'refused'` before the editor is ready. */
    run(action: SuggestionAction, id?: string): Outcome;
    /** The props of a button that runs `action`, on the suggestion `id` or on the current one. */
    buttonProps(action: SuggestionAction, id?: string): SuggestionButtonProps;
};
/**
 * Follows the suggestions an editor holds and runs core's review commands, for a Vue panel.
 * Spread `bind` on `BelisamaEditor`, whose options include core's `suggestions()` feature.
 */
export declare function useSuggestions(options?: SuggestionsOptions): SuggestionsHandle;

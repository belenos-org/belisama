// SPDX-License-Identifier: CECILL-C
// editor.d.ts
import { type Editor, type EditorOptions, type NodeJSON } from '@belisama/core';
import { type PropType } from 'vue';
/**
 * What `BelisamaEditor` passes to `createEditor`: every option except `mount` (the component's
 * own element) and `content` (its `modelValue`). Only `editable` and the callbacks follow later
 * changes; the others are read once, when the editor is created.
 */
export type BelisamaEditorOptions = Omit<EditorOptions, 'mount' | 'content'>;
/**
 * Mounts a belisama editor in its own element, with the document as `v-model`.
 *
 * - `modelValue`: the document as canonical JSON; without it the editor starts empty.
 * - `update:modelValue`: the new JSON, once per change made in the editor; a value given by the
 *   host is never emitted back.
 * - `options`: `createEditor`'s options except `mount` and `content`.
 * - `ready`: the `Editor`, once, when it is mounted (in the browser only).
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
}>, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {
    'update:modelValue': (value: NodeJSON) => boolean;
    ready: (editor: Editor) => boolean;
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
    onReady?: (editor: Editor) => any;
    "onUpdate:modelValue"?: (value: NodeJSON) => any;
}>, {
    modelValue: NodeJSON;
    options: BelisamaEditorOptions;
}, {}, {}, {}, string, import("vue").ComponentProvideOptions, true, {}, any>;
// index.d.ts
export { BelisamaEditor, type BelisamaEditorOptions } from './editor.ts';

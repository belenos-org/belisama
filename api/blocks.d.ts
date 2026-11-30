// SPDX-License-Identifier: CECILL-C
// figure.d.ts
import { type ImageChoice, type ImagePicker, type NodeDefinition, type Validator } from '@belisama/core';
import type { Node, Schema } from 'prosemirror-model';
import { type Command } from 'prosemirror-state';
import { type BlockStrings } from './strings.ts';
export type FigureOptions = {
    /** Texts of the node view and the slash entry; English defaults. */
    readonly strings?: Partial<BlockStrings>;
    /** The host's image picker; without it, the figure has no slash entry. */
    readonly pickImages?: ImagePicker;
    /** The host's rule, run after the figure's own checks: `null` when valid, else a reason. */
    readonly validate?: Validator;
};
/** A figure made from a host's image, or `null` when it cannot be made; not yet validated. */
export declare function figureNode(schema: Schema, image: unknown): Node | null;
/** Inserts the figure of a host's image at the selection, never inside a caption. */
export declare const insertFigure: (image: unknown) => Command;
/** Sets attributes of the selected figure, or of the figure holding the caret. */
export declare const setFigure: (attrs: Readonly<Record<string, unknown>>) => Command;
/**
 * Asks the host's picker for one image once `/query` is removed (the command dispatches at once),
 * then inserts it through the composition guard; focus returns to the editor in any case.
 */
export declare const pickInto: (pickImages: ImagePicker, multiple: boolean, insert: (images: readonly ImageChoice[]) => Command, name: string) => Command;
/** The figure's node definition (ADR 0004, section 6). */
export declare function figure(options?: FigureOptions): NodeDefinition;
// index.d.ts
/** The npm name of this package. */
export declare const packageName = "@belisama/blocks";
export { type FigureOptions, figure, figureNode, insertFigure, setFigure } from './figure.ts';
export { type BlockStrings, defaultBlockStrings } from './strings.ts';
// strings.d.ts
export type BlockStrings = {
    /** Label of the figure's alternative-text field. */
    figureAlt: string;
    /** Shown while the alternative text is blank. */
    figureAltRequired: string;
    /** Label of the figure's credit field. */
    figureCredit: string;
    /** Label of the slash entry that asks the image picker for one image. */
    slashImage: string;
};
export declare const defaultBlockStrings: Readonly<BlockStrings>;
/** The host's strings over the defaults. */
export declare const stringsOf: (strings?: Partial<BlockStrings>) => Readonly<BlockStrings>;

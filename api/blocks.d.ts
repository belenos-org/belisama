// SPDX-License-Identifier: CECILL-C
// all.d.ts
import type { EmbedPicker, EmbedPolicy, ImagePicker, NodeDefinition } from '@belisama/core';
import type { BlockStrings } from './strings.ts';
export type BlocksOptions = {
    readonly strings?: Partial<BlockStrings>;
    readonly pickImages?: ImagePicker;
    readonly pickEmbed?: EmbedPicker;
    readonly embedPolicy?: EmbedPolicy;
    /** Tab and Shift-Tab indent in code blocks (see `codeBlock`); off by default. */
    readonly indentWithTab?: boolean;
};
/** The definitions of the figure, the gallery, the quote with attribution, the embed and the code block. */
export declare function blocks(options?: BlocksOptions): NodeDefinition[];
// ask.d.ts
import type { Command } from 'prosemirror-state';
/**
 * A command that asks the host with `request`, then runs `insert(answer)` as the command `name`;
 * nothing is inserted when `insert` gives `null` (a cancel) or the request fails. Focus returns
 * to the editor in every case.
 */
export declare const askHost: <T>(request: () => T | Promise<T>, insert: (answer: T) => Command | null, name: string) => Command;
// code-block.d.ts
import { type NodeDefinition, type Validator } from '@belisama/core';
import { type Command } from 'prosemirror-state';
import { type BlockStrings } from './strings.ts';
export type CodeBlockOptions = {
    /** The slash entry's label and the group's name; English defaults. */
    readonly strings?: Partial<BlockStrings>;
    /**
     * The host's rule for the language, run after the block's own pattern: it receives
     * `{ language }`. JSON and suggestions it refuses are refused; foreign formats get `''`.
     */
    readonly validate?: Validator;
    /** Tab and Shift-Tab indent and outdent in a code block; off by default (WCAG 2.1.2). */
    readonly indentWithTab?: boolean;
};
/**
 * Turns the selected textblocks into one code block, their lines joined by newlines; the
 * language is checked and becomes `''` when invalid. Refused where a code block cannot go and in
 * isolating textblocks such as captions. One undo step.
 */
export declare const setCodeBlock: (language?: unknown) => Command;
/** Sets the language of the code block holding the selection; an invalid one becomes `''`. */
export declare const setCodeLanguage: (language: unknown) => Command;
/** Turns the code block holding the selection into paragraphs, one per line; one undo step. */
export declare const codeToParagraphs: () => Command;
/** The code block's node definition (ADR 0010, section 3). */
export declare function codeBlock(options?: CodeBlockOptions): NodeDefinition;
// code-highlight.d.ts
import type { Feature } from '@belisama/core';
/** A span of a code block's text, `from` and `to` relative to it, and the classes to give it. */
export type HighlightSpan = {
    readonly from: number;
    readonly to: number;
    readonly className: string;
};
/** The host's highlighter: synchronous, given a code block's text and language. */
export type Highlighter = (text: string, language: string) => ReadonlyArray<HighlightSpan>;
/**
 * The feature that highlights code blocks with the host's `highlighter`, for
 * `createEditor({ features })`. Command `refreshHighlight`.
 */
export declare function codeHighlight(highlighter: Highlighter): Feature;
// embed.d.ts
import { type EmbedPicker, type EmbedPolicy, type NodeDefinition, type Validator } from '@belisama/core';
import { type Command } from 'prosemirror-state';
import { type BlockStrings } from './strings.ts';
export type EmbedOptions = {
    /** The slash entry's label; English default. */
    readonly strings?: Partial<BlockStrings>;
    /** The host's picker of a page; without it, the embed has no slash entry. */
    readonly pickEmbed?: EmbedPicker;
    /** The host's element for a checked address, in the editor only; the link alone without it. */
    readonly embedPolicy?: EmbedPolicy;
    /** The host's rule, run after the link check and the embed's own: `null` when valid. */
    readonly validate?: Validator;
};
/** Inserts the embed of `{ url, title? }` at the selection, never inside a caption. */
export declare const insertEmbed: (choice: unknown) => Command;
/** Replaces the address and title of the selected embed; refused when the result is invalid. */
export declare const setEmbed: (choice: unknown) => Command;
/** The embed's node definition (ADR 0004, section 9). */
export declare function embed(options?: EmbedOptions): NodeDefinition;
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
/** Asks the host's picker for images, then inserts what `insert` makes of a non-empty answer. */
export declare const pickInto: (pickImages: ImagePicker, multiple: boolean, insert: (images: readonly ImageChoice[]) => Command, name: string) => Command;
/** The figure's node definition (ADR 0004, section 6). */
export declare function figure(options?: FigureOptions): NodeDefinition;
// gallery.d.ts
import { type ImagePicker, type NodeDefinition, type Validator } from '@belisama/core';
import { type Command } from 'prosemirror-state';
import { type BlockStrings } from './strings.ts';
export type GalleryOptions = {
    /** The group's name and the slash entry's label; English defaults. */
    readonly strings?: Partial<BlockStrings>;
    /** The host's image picker, asked for several images; without it, no slash entry. */
    readonly pickImages?: ImagePicker;
    /** The host's rule for galleries: `null` when valid, else a reason. */
    readonly validate?: Validator;
};
/**
 * Inserts a gallery of the valid images among `images` at the selection, never inside a caption;
 * refused when none is valid.
 */
export declare const insertGallery: (images: unknown) => Command;
/** The gallery's node definition; it needs the figure's. */
export declare function gallery(options?: GalleryOptions): NodeDefinition;
// index.d.ts
/** The npm name of this package. */
export declare const packageName = "@belisama/blocks";
export { type BlocksOptions, blocks } from './all.ts';
export { type CodeBlockOptions, codeBlock, codeToParagraphs, setCodeBlock, setCodeLanguage, } from './code-block.ts';
export { codeHighlight, type Highlighter, type HighlightSpan } from './code-highlight.ts';
export { type EmbedOptions, embed, insertEmbed, setEmbed } from './embed.ts';
export { type FigureOptions, figure, figureNode, insertFigure, setFigure } from './figure.ts';
export { type GalleryOptions, gallery, insertGallery } from './gallery.ts';
export { insertQuote, type QuoteOptions, quote, setQuoteSource } from './quote.ts';
export { type BlockStrings, defaultBlockStrings } from './strings.ts';
// quote.d.ts
import { type NodeDefinition, type Validator } from '@belisama/core';
import { type Command } from 'prosemirror-state';
import { type BlockStrings } from './strings.ts';
export type QuoteOptions = {
    /** The slash entry's label; English default. */
    readonly strings?: Partial<BlockStrings>;
    /** The host's rule for the source: it receives `{ cite }`, after the link check. */
    readonly validate?: Validator;
};
/** Inserts an empty quote at the selection, never inside a caption, with the caret in its body. */
export declare const insertQuote: () => Command;
/** Sets the source address of the quote around the selection; `null` removes it. */
export declare const setQuoteSource: (cite: unknown) => Command;
/** The three node definitions of the quote: `quote`, `quote_body` and `quote_attribution`. */
export declare function quote(options?: QuoteOptions): NodeDefinition[];
// strings.d.ts
export type BlockStrings = {
    /** Label of the figure's alternative-text field. */
    figureAlt: string;
    /** Shown after that label; hidden from screen readers, which hear `aria-required`. */
    figureRequired: string;
    /** Shown while the alternative text is blank. */
    figureAltRequired: string;
    /** Label of the figure's credit field. */
    figureCredit: string;
    /** Accessible name of a gallery (its `aria-label`). */
    galleryLabel: string;
    /** Label of the slash entry that asks the image picker for one image. */
    slashImage: string;
    /** Label of the slash entry that asks the image picker for several images. */
    slashGallery: string;
    /** Label of the slash entry that inserts a quote with attribution. */
    slashQuote: string;
    /** Label of the slash entry that asks the embed picker for a page. */
    slashEmbed: string;
    /** Label of the slash entry that turns the paragraph into a code block. */
    slashCodeBlock: string;
    /** Accessible name of a code block's group, from its language (`''` when it has none). */
    codeBlock: (language: string) => string;
};
export declare const defaultBlockStrings: Readonly<BlockStrings>;
/** The host's strings over the defaults. */
export declare const stringsOf: (strings?: Partial<BlockStrings>) => Readonly<BlockStrings>;

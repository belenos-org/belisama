// SPDX-License-Identifier: CECILL-C
// The typed errors of core (ADR 0003, section 5).

/** A document that the schema or a validator refuses: invalid JSON, or a non-document. */
export class DocumentError extends Error {
  override name = 'DocumentError'
}

/** Invalid options or definitions given to `createEditor`; no DOM was touched. */
export class ConfigurationError extends Error {
  override name = 'ConfigurationError'
}

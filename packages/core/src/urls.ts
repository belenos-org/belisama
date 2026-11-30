// SPDX-License-Identifier: CECILL-C
// The link allow-list (ADR 0003, section 2; AGENTS.md principle 11): http, https, mailto and
// relative URLs, plus the schemes a host adds with `linkProtocols`. A URL with a control
// character, U+FFFD, surrounding white space or another scheme is refused, and so is a URL whose
// percent-decoded form has a refused scheme.
import { ConfigurationError } from './errors.ts'

const SCHEME = /^([a-z][a-z0-9+.-]*):/i
const SCHEME_NAME = /^[a-z][a-z0-9+.-]*$/
const LINK_SCHEMES = ['http', 'https', 'mailto']
/** Schemes that run code or read files: never allowed, even when a host lists them. */
const REFUSED_SCHEMES = new Set(['javascript', 'vbscript', 'data', 'file'])

/** Whether a link may point to a URL. */
export type LinkCheck = (url: unknown) => url is string

/** The link check for the default schemes plus `extra`; throws a `ConfigurationError` for a bad one. */
export function linkCheck(extra: readonly string[] = []): LinkCheck {
  if (!Array.isArray(extra)) {
    throw new ConfigurationError(
      `linkProtocols: give an array of scheme names, not ${JSON.stringify(extra)}`,
    )
  }
  const schemes = new Set(LINK_SCHEMES)
  for (const scheme of extra) {
    const name = typeof scheme === 'string' ? scheme.toLowerCase() : ''
    if (!SCHEME_NAME.test(name)) {
      throw new ConfigurationError(
        `linkProtocols: ${JSON.stringify(scheme)} is not a scheme name; give one such as "tel", without a colon`,
      )
    }
    if (REFUSED_SCHEMES.has(name)) {
      throw new ConfigurationError(
        `linkProtocols: "${scheme}" runs code or reads files and is never allowed`,
      )
    }
    schemes.add(name)
  }
  const schemeAllowed = (url: string) => {
    const scheme = SCHEME.exec(url)?.[1]
    return scheme === undefined || schemes.has(scheme.toLowerCase())
  }
  // U+FFFD is what markdown-it puts in place of a NUL: the address was damaged. The scheme of the
  // percent-decoded form is checked too, once stripped of what URL parsers strip or skip:
  // markdown-it encodes a tab inside "java\tscript:" as %09, and a consumer that decodes the
  // address must not find a refused scheme in it.
  return (url): url is string =>
    typeof url === 'string' &&
    url !== '' &&
    url.trim() === url &&
    !/[\p{Cc}\uFFFD]/u.test(url) &&
    schemeAllowed(url) &&
    schemeAllowed(
      decoded(url)
        .replace(/[\p{Cc}\uFFFD]/gu, '')
        .trim(),
    )
}

/**
 * Each run of escapes decoded as UTF-8 on its own, byte by byte when malformed, so that one
 * malformed escape cannot hide the others.
 */
const decoded = (url: string): string =>
  url.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
    try {
      return decodeURIComponent(run)
    } catch {
      return run.replace(/%([0-9a-f]{2})/gi, (_, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      )
    }
  })

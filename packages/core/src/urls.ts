// SPDX-License-Identifier: CECILL-C
// The link allow-list (ADR 0003, section 2; AGENTS.md principle 11): http, https, mailto and
// relative URLs, plus the schemes a host adds with `linkProtocols`. A URL with a control
// character, U+FFFD, surrounding white space or another scheme is refused, and so is a URL whose
// percent-decoded form has a refused scheme. The image check (ADR 0004, section 2) follows the
// same rules with http, https, relative URLs, raster `data:` images and `imageProtocols`.
import { ConfigurationError } from './errors.ts'

const SCHEME = /^([a-z][a-z0-9+.-]*):/i
const SCHEME_NAME = /^[a-z][a-z0-9+.-]*$/
const LINK_SCHEMES = ['http', 'https', 'mailto']
/** Schemes that run code or read files: never allowed, even when a host lists them. */
const REFUSED_SCHEMES = new Set(['javascript', 'vbscript', 'data', 'file'])

const IMAGE_SCHEMES = ['http', 'https']
/** `data:` images that cannot run code: raster types, as markdown-it 15 accepts them. */
const RASTER_DATA = /^data:image\/(png|jpeg|gif|webp)[;,]/i

/** Whether a link may point to a URL. */
export type LinkCheck = (url: unknown) => url is string
/** Whether an image may load from a URL. */
export type ImageCheck = (url: unknown) => url is string

/** The link check for the default schemes plus `extra`; throws a `ConfigurationError` for a bad one. */
export const linkCheck = (extra: readonly string[] = []): LinkCheck =>
  urlCheck(schemesOf('linkProtocols', LINK_SCHEMES, extra, 'tel'), () => false)

/** The image check for the default sources plus the schemes of `extra` (`imageProtocols`). */
export const imageCheck = (extra: readonly string[] = []): ImageCheck =>
  urlCheck(schemesOf('imageProtocols', IMAGE_SCHEMES, extra, 'blob'), (url) =>
    RASTER_DATA.test(url),
  )

/** The default schemes plus a host's, checked; throws a `ConfigurationError` naming the option. */
function schemesOf(
  option: string,
  defaults: readonly string[],
  extra: readonly string[],
  example: string,
): Set<string> {
  if (!Array.isArray(extra)) {
    throw new ConfigurationError(
      `${option}: give an array of scheme names, not ${JSON.stringify(extra)}`,
    )
  }
  const schemes = new Set(defaults)
  for (const scheme of extra) {
    const name = typeof scheme === 'string' ? scheme.toLowerCase() : ''
    if (!SCHEME_NAME.test(name)) {
      throw new ConfigurationError(
        `${option}: ${JSON.stringify(scheme)} is not a scheme name; give one such as "${example}", without a colon`,
      )
    }
    if (REFUSED_SCHEMES.has(name)) {
      throw new ConfigurationError(
        `${option}: "${scheme}" runs code or reads files and is never allowed`,
      )
    }
    schemes.add(name)
  }
  return schemes
}

/** A URL check over `schemes`; a `data:` URL passes only if `data` says so. */
function urlCheck(
  schemes: ReadonlySet<string>,
  data: (url: string) => boolean,
): (url: unknown) => url is string {
  const schemeAllowed = (url: string) => {
    const scheme = SCHEME.exec(url)?.[1]?.toLowerCase()
    return scheme === undefined || schemes.has(scheme) || (scheme === 'data' && data(url))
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

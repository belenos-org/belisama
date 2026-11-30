// SPDX-License-Identifier: CECILL-C
// The link allow-list (ADR 0003, section 2; AGENTS.md principle 11): http, https, mailto and
// relative URLs, plus the schemes a host adds with `linkProtocols`. A URL with a control
// character, U+FFFD, surrounding white space or another scheme is refused, and so is a URL whose
// percent-decoded form would be.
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
  const allowed = (url: string) => {
    // U+FFFD is what markdown-it puts in place of a NUL: the address was damaged.
    if (url === '' || url.trim() !== url || /[\p{Cc}\uFFFD]/u.test(url)) return false
    const scheme = SCHEME.exec(url)?.[1]
    return scheme === undefined || schemes.has(scheme.toLowerCase())
  }
  // The percent-decoded form is checked too: markdown-it encodes a tab inside "java\tscript:",
  // and a consumer that decodes the address must not find a refused scheme in it.
  return (url): url is string => typeof url === 'string' && allowed(url) && allowed(decoded(url))
}

function decoded(url: string): string {
  try {
    return decodeURIComponent(url)
  } catch {
    return url // a malformed escape is left as it is, and checked as it is
  }
}

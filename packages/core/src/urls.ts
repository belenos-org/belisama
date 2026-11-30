// SPDX-License-Identifier: CECILL-C
// The link allow-list (ADR 0003, section 2; AGENTS.md principle 11): http, https, mailto and
// relative URLs. A URL with a control character, surrounding white space or another scheme is
// refused.

const SCHEME = /^([a-z][a-z0-9+.-]*):/i
const LINK_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'mailto'])

/** Whether `url` may be the address of a link. */
export function isSafeLinkHref(url: unknown): url is string {
  if (typeof url !== 'string' || url === '' || url.trim() !== url) return false
  if (/\p{Cc}/u.test(url)) return false
  const scheme = SCHEME.exec(url)?.[1]
  return scheme === undefined || LINK_SCHEMES.has(scheme.toLowerCase())
}

// SPDX-License-Identifier: CECILL-C
// URL allow-lists for links and image sources (AGENTS.md principle 11). A URL with a control
// character, surrounding white space or a scheme outside the list is refused; relative URLs pass.

// feature: inline
const SCHEME = /^([a-z][a-z0-9+.-]*):/i
const LINK_SCHEMES = new Set(['http', 'https', 'mailto'])
// feature: figure
const IMAGE_SCHEMES = new Set(['http', 'https'])
const RASTER_DATA_URL = /^data:image\/(?:png|gif|jpeg|webp)[;,]/i

// feature: inline
function isAllowed(url: unknown, schemes: ReadonlySet<string>): url is string {
  if (typeof url !== 'string' || url === '' || url.trim() !== url) return false
  if (/\p{Cc}/u.test(url)) return false
  const scheme = SCHEME.exec(url)?.[1]
  return scheme === undefined || schemes.has(scheme.toLowerCase())
}

export const isSafeLinkHref = (url: unknown): url is string => isAllowed(url, LINK_SCHEMES)

// feature: figure
export const isSafeImageSrc = (url: unknown): url is string =>
  isAllowed(url, IMAGE_SCHEMES) || (isAllowed(url, new Set(['data'])) && RASTER_DATA_URL.test(url))

export const isAltText = (alt: unknown): alt is string =>
  typeof alt === 'string' && alt.trim() !== ''

// SPDX-License-Identifier: CECILL-C
// The demo's host side of the blocks' ports (ADR 0004, section 1): a fake image picker and a fake
// embed picker, both native modal dialogs, and an embed policy that shows a placeholder. Images
// are drawn on a canvas and given as JPEG data: URLs; nothing is uploaded or fetched. Since
// M6-T16, a fake file port for core's files entry (ADR 0009, section 7), which reads each dropped or pasted
// picture into a data: URL in the page.
import type {
  EmbedChoice,
  EmbedPicker,
  EmbedPolicy,
  ImageChoice,
  ImagePicker,
  NodeJSON,
} from '@belisama/core'
import type { FilesContext } from '@belisama/core/files'
import { button } from './atoms.ts'

/**
 * The sample pictures' size and JPEG quality (beads belisama-i43, option 2 of
 * docs/reports/performance.md, "Attribution"). As 640 × 400 PNGs they weighed 360–400 kB each,
 * and every output of the document copied them; as 480 × 300 JPEGs at quality 0.7 they weigh
 * about 4–5 kB each and still survive JSON and Markdown export and import, which a `blob:` URL
 * would not (and the page's Content-Security-Policy allows only `data:` images).
 */
const WIDTH = 480
const HEIGHT = 300
const QUALITY = 0.7

/** A sample picture: a coloured panel with its name, as a JPEG data: URL. */
function picture(name: string, from: string, to: string): string {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')
  if (!context) return 'data:image/jpeg;base64,'
  const gradient = context.createLinearGradient(0, 0, WIDTH, HEIGHT)
  gradient.addColorStop(0, from)
  gradient.addColorStop(1, to)
  context.fillStyle = gradient
  context.fillRect(0, 0, WIDTH, HEIGHT)
  context.fillStyle = '#ffffff'
  context.font = 'bold 36px sans-serif'
  context.fillText(name, 30, HEIGHT - 30)
  return canvas.toDataURL('image/jpeg', QUALITY)
}

export type Sample = ImageChoice & { readonly name: string }

/** The pictures the fake picker offers, drawn once. */
export function samples(): Sample[] {
  return [
    { name: 'Sea', alt: 'A calm blue sea under a pale sky', from: '#1d4e89', to: '#7fb7e6' },
    { name: 'Forest', alt: 'A green forest in morning light', from: '#1f5130', to: '#8cc084' },
    { name: 'Dunes', alt: 'Orange sand dunes at sunset', from: '#8a3b12', to: '#f0a04b' },
  ].map(({ name, alt, from, to }) => ({
    name,
    src: picture(name, from, to),
    alt,
    caption: name,
    credit: 'Demo picture',
    width: WIDTH,
    height: HEIGHT,
  }))
}

/** A native modal dialog with a title, a body and Insert and Cancel buttons. */
function dialog(
  title: string,
  body: HTMLElement[],
): {
  element: HTMLDialogElement
  ask: () => Promise<boolean>
} {
  const element = document.createElement('dialog')
  element.className = 'picker'
  const heading = document.createElement('h2')
  heading.textContent = title
  heading.id = `picker-${title.toLowerCase().replace(/\W+/g, '-')}`
  element.setAttribute('aria-labelledby', heading.id)
  const form = document.createElement('form')
  form.method = 'dialog'
  const actions = document.createElement('div')
  actions.className = 'picker-actions'
  const insert = button({ label: 'Insert', variant: 'primary' })
  insert.type = 'submit'
  insert.value = 'insert'
  const cancel = button({ label: 'Cancel', variant: 'plain' })
  cancel.type = 'submit'
  cancel.value = 'cancel'
  cancel.formNoValidate = true // Cancel closes even when a field is invalid
  actions.append(insert, cancel) // Enter submits with the first: Insert
  form.append(heading, ...body, actions)
  element.append(form)
  document.body.append(element)
  const ask = () =>
    new Promise<boolean>((resolve) => {
      element.returnValue = ''
      element.addEventListener('close', () => resolve(element.returnValue === 'insert'), {
        once: true,
      })
      element.showModal()
    })
  return { element, ask }
}

/** The fake image picker: one radio or several checkboxes, one per sample picture. */
export function fakeImagePicker(pictures: readonly Sample[]): ImagePicker {
  return async ({ multiple }) => {
    const list = document.createElement('fieldset')
    list.className = 'picker-list'
    const legend = document.createElement('legend')
    legend.textContent = multiple ? 'Pictures' : 'Picture'
    list.append(legend)
    const inputs = pictures.map((sample, index) => {
      const label = document.createElement('label')
      label.className = 'picker-option'
      const input = document.createElement('input')
      input.type = multiple ? 'checkbox' : 'radio'
      input.name = 'picture'
      input.checked = index === 0
      const thumb = document.createElement('img')
      thumb.src = sample.src
      thumb.alt = ''
      label.append(input, thumb, sample.name)
      list.append(label)
      return input
    })
    const { element, ask } = dialog(multiple ? 'Choose pictures' : 'Choose a picture', [list])
    const inserted = await ask()
    element.remove()
    if (!inserted) return []
    return pictures.filter((_, index) => inputs[index]?.checked)
  }
}

/** The fake embed picker: an address and a title. */
export const fakeEmbedPicker: EmbedPicker = async () => {
  const field = (text: string, type: string, value: string) => {
    const label = document.createElement('label')
    label.className = 'picker-field'
    const input = document.createElement('input')
    input.type = type
    input.value = value
    label.append(text, input)
    return { label, input }
  }
  const url = field('Address', 'url', 'https://example.org/videos/belisama')
  const title = field('Title', 'text', 'A talk about free editors')
  const { element, ask } = dialog('Embed a page', [url.label, title.label])
  const inserted = await ask()
  element.remove()
  if (!inserted || url.input.value.trim() === '') return null
  const choice: EmbedChoice = { url: url.input.value.trim(), title: title.input.value.trim() }
  return choice
}

/** The demo's embed policy: a placeholder where a host would show its player; it loads nothing. */
export const placeholderPolicy: EmbedPolicy = (url) => {
  const dom = document.createElement('div')
  dom.className = 'player-placeholder'
  dom.textContent = `A host's player for ${new URL(url, document.baseURI).hostname} would show here.`
  return { dom }
}

/**
 * The picture types the fake file port takes: raster ones only, since core's image allow-list
 * refuses other `data:` images (SVG among them).
 */
export const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const

/** Reads a file into a `data:` URL in the page; aborted with the editor. */
function dataURL(file: File, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
    signal.addEventListener('abort', () => reader.abort(), { once: true })
    reader.readAsDataURL(file)
  })
}

/** A figure of the picture, or `null` when its bytes are not a picture the browser decodes. */
async function pictureFigure(file: File, signal: AbortSignal): Promise<NodeJSON | null> {
  const src = await dataURL(file, signal)
  // A file's type comes from its name: the bytes are checked by decoding them, never trusted.
  const image = new Image()
  image.src = src
  try {
    await image.decode()
  } catch {
    return null
  }
  return {
    type: 'figure',
    attrs: {
      src,
      alt: `A picture from the file ${file.name || 'without a name'}`,
      credit: '',
      width: image.naturalWidth || null,
      height: image.naturalHeight || null,
    },
  }
}

/**
 * The fake file port: no upload and no request; each picture becomes a figure whose source is
 * its own bytes as a `data:` URL. A real host uploads here and answers with the stored URL; a
 * `blob:` preview, if it shows one, is its own to revoke.
 */
export async function fakeFilePort(
  files: readonly File[],
  { signal }: FilesContext,
): Promise<readonly NodeJSON[]> {
  const figures = await Promise.all(files.map((file) => pictureFigure(file, signal)))
  return figures.filter((figure): figure is NodeJSON => figure !== null)
}

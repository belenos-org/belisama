# Ports and policies

belisama makes no network request and holds no business rule. Whatever it needs from outside — an image, a page to embed, a decision about what may load, the words it shows — it asks your application through a **port**: a function type that `@belisama/core` owns and that you supply. This guide lists them and shows a typical host.

## The ports

| Port | Type | Asked when | Your answer |
|---|---|---|---|
| Image picker | `ImagePicker` | The *Image* or *Gallery* slash entry is chosen | `Promise<ImageChoice[]>`: addresses you already host, with alternative text; `[]` on cancel |
| Embed picker | `EmbedPicker` | The *Embed* slash entry is chosen | `Promise<EmbedChoice \| null>`: `{ url, title? }`; `null` on cancel |
| Embed policy | `EmbedPolicy` | An embed is shown in the editor, or its address changes | An element of yours to show above the link, with an optional `destroy`; `null` for the link alone |
| Strings | `Partial<Strings>`, `Partial<BlockStrings>` | Always | Every user-facing text, in your language |
| Announcer | `onAnnounce(text)` | The slash menu opens, filters or closes | Optional: route announcements to your own polite live region |
| Validators | `validate(attrs)` on each block | Every path that creates or loads a node | `null`, or a reason to refuse |
| Schemes | `linkProtocols`, `imageProtocols` | Link and image checks | Extra schemes, such as `tel` or `blob` |

Uploads, storage, transcoding, players and permissions stay in your application. belisama receives their **results** as typed data.

## A typical host

<!-- example-prelude
declare const mount: HTMLElement
declare function openMediaLibrary(multiple: boolean): Promise<{ url: string; description: string }[]>
declare function askForAddress(): Promise<string | null>
declare function announce(text: string): void
-->
```ts
import { blocks, embed, figure } from '@belisama/blocks'
import { createEditor, type EmbedPolicy, type ImagePicker } from '@belisama/core'

const MEDIA = 'https://media.example.org/'

// Your media library: belisama never uploads or fetches anything.
const pickImages: ImagePicker = async ({ multiple }) =>
  (await openMediaLibrary(multiple)).map(({ url, description }) => ({ src: url, alt: description }))

// Show a player only for your own video host, and only after a click.
const embedPolicy: EmbedPolicy = (url) => {
  if (!url.startsWith('https://video.example.org/')) return null // the link alone
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Load the video'
  return { dom: button, destroy: () => button.remove() }
}

const editor = createEditor({
  mount,
  strings: { editorLabel: "Corps de l'article", menuLabel: 'Insérer' },
  onAnnounce: announce,
  extensions: [
    ...blocks({
      pickImages,
      pickEmbed: async () => {
        const url = await askForAddress()
        return url ? { url } : null
      },
      embedPolicy,
      strings: { figureAlt: 'Texte alternatif', figureCredit: 'Crédit' },
    }),
  ],
})

// A stricter figure, alone: only images from your media host.
const strictFigure = figure({
  pickImages,
  validate: ({ src }) =>
    typeof src === 'string' && src.startsWith(MEDIA) ? null : 'image outside the media library',
})
const strictEmbed = embed({ embedPolicy })
```

`blocks()` takes the ports for all four blocks at once; to add a validator to one block, use that block's own factory (`figure`, `gallery`, `quote`, `embed`) instead.

## Rules the ports follow

- **One question, one answer.** A picker is asked once per slash choice. Its answer is inserted at the selection of the moment it arrives, as one undo step, through the composition guard: if the writer is composing when your dialog closes, the insertion waits for the composition to end.
- **Answers are untrusted.** An image without alternative text, an address with a refused scheme or a value that fails your validator is refused like any other input; a failing or late picker (the editor destroyed meanwhile) changes nothing.
- **The policy owns its element.** It receives only addresses that passed the checks. Whatever the element loads is your decision; it must not trap the keyboard (WCAG 2.1.2). Its `destroy` is called whenever the element goes. The server renderer (`@belisama/core/html`) never calls the policy: published pages show the link, and your page decides what to enhance.
- **Mechanisms, not policies.** Who may publish, which hosts are trusted, whether a suggestion may be accepted: belisama offers the hook (`validate`, the policy, the commands) and never the rule.

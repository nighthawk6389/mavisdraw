# Embeds

Publish a map read-only — for docs, wikis, Notion, Confluence or a GitHub README — and it stays
current as the team edits it.

**Share → Embed → Publish an embed** (owners and admins). You get:

| Where              | What                                                                                                                                                                                                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Website / docs** | An `<iframe>` with the interactive viewer: click a nested system to look inside, breadcrumb to go back, drag to pan, Ctrl/⌘ + scroll or the buttons to zoom. Plain scrolling stays with the page around it. |
| **GitHub README**  | An image (`/api/embed/<token>/svg`) rendered from the live map, with a dark variant GitHub picks for dark-theme readers. Wrapped in a link to the viewer.                                                   |
| **Link**           | The viewer on its own (`/embed.html?t=<token>`).                                                                                                                                                            |

Anyone with the link can view **every level** of the map, without signing in. **New link** replaces
the token (old embeds and images stop working); **Unpublish** withdraws it everywhere.

## Options

- Viewer: `&d=<diagramId>` opens a nested diagram first; `&theme=light|dark` (default: the reader's
  system setting); `&style=sketchy` for the hand-drawn look (default: clean, as the editor shows a
  map); `&look=board` for white cards on a grey board (default: ink on paper).
- **Show the links in components' panels too** (in the dialog): a shape's badge also opens the links
  kept in its component's panel, a runbook or a dashboard, say; a shape with several lists them. On
  for what you publish from now on; an embed published before this was here shows only the shapes'
  own links until you tick it. Changing it keeps the address. View-only share links always show
  them.
- Image: `?d=<diagramId>`, `?theme=dark`, `?style=clean|sketchy` (default: clean),
  `?look=paper|board` (default: paper).

The dialog's **look** menu puts `look` in what you copy; it starts on the one you use yourself. A
view-only share link takes it too (`/share/<token>?look=board`).

## Details

- The image and the viewer share one renderer (`@mavisdraw/export/svg-markup`), which runs without a
  DOM. Every color, number and piece of text from the diagram is validated or escaped; the image is
  also served with `Content-Security-Policy: default-src 'none'` and `X-Content-Type-Options: nosniff`.
- Lines break where the editor breaks them: the viewer measures words in the fonts themselves. The
  image is drawn without any, from the letter widths of Arial and Helvetica; in the other fonts,
  which a README can't load either, it goes by estimates.
- Images are cacheable for 5 minutes and carry an ETag. The viewer refreshes every minute while
  visible.
- Public endpoints are rate-limited to 600 requests per minute per IP.

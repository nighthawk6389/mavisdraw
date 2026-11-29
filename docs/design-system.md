# Design system (web app)

The app's chrome — the editor's bars and panels, dialogs, menus, the dashboard and the sign-in
pages — is built from one set of tokens and a few component classes, so every surface looks and
moves the same, in light and dark.

## Tokens

Semantic colours are CSS variables (`apps/web/src/styles/globals.css`, `:root` and `:root.dark`),
exposed to Tailwind as `ui-*` colours (`apps/web/tailwind.config.ts`). Use these, not raw greys
or blues: dark mode then comes for free. The only other dark-theme rule is the canvas's: it's
drawn as stored and inverted for display (`globals.css`, `.dark .mavis-canvas-layer`).

| Token                                  | For                                               |
| -------------------------------------- | ------------------------------------------------- |
| `bg-ui-bg`                             | the page behind everything                        |
| `bg-ui-surface`                        | panels, cards, dialogs, menus                     |
| `bg-ui-sunken`                         | wells: inputs' backgrounds, thumbnails, kbd       |
| `bg-ui-hover`                          | a row or button under the pointer                 |
| `border-ui-border` (`-strong`)         | outlines (a bare `border` is already this colour) |
| `text-ui-fg` / `-muted` / `-subtle`    | text, from primary to hints                       |
| `ui-accent` (`-hover`, `-soft`, `-fg`) | primary actions, selection, links                 |
| `ui-danger` / `-success` / `-warning`  | states                                            |
| `ui-code` / `ui-code-fg`               | code and commands to copy (dark in both themes)   |

Shadows: `shadow-float` (islands over the canvas), `shadow-pop` (menus, popovers),
`shadow-dialog`. Motion: `animate-pop-in` (menus), `animate-dialog-in`, `animate-fade-in`
(backdrops), `animate-slide-in-right` (side panels), `animate-slide-up` (toasts). All motion is off
under `prefers-reduced-motion`.

The type is Inter (`@fontsource-variable/inter`); icons are Lucide (`lucide-react`, ISC).

## Component classes

| Class                                                                           | What                                                       |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `ui-btn` + `ui-btn-primary` / `-secondary` / `-ghost` / `-danger` (`ui-btn-sm`) | buttons                                                    |
| `ui-icon-btn`                                                                   | a square icon button (`aria-pressed` shows it on)          |
| `ui-input`                                                                      | text fields (and the `Select` button)                      |
| `ui-island`                                                                     | a floating island over the canvas (tools, zoom, inspector) |
| `ui-popover`, `ui-menu-item`, `ui-menu-separator`                               | menus                                                      |
| `ui-dialog`, `ui-backdrop`                                                      | modal dialogs                                              |
| `ui-card`, `ui-label`, `ui-kbd`, `ui-skeleton`                                  | cards, section labels, keys, loading placeholders          |

Tooltips are CSS: `data-tip="Export"` on a positioned element (`data-tip-side="right"` or
`"top"` to move it). Don't give an island a `backdrop-filter`: it would become the containing
block of its `position: fixed` children (tooltips, menus) and clip them.

## React pieces

`components/ui/IconButton.tsx` (an icon button with its name, tooltip, shortcut and a count
badge), `Menu.tsx` (a dropdown: focus, arrow keys, Escape back to its button), `Logo.tsx`
(the mark, the name, avatars), `AccountMenu.tsx`.

- **`Select.tsx`**: every dropdown. Its list is the menus' popover, drawn over everything (a dialog
  that scrolls can't clip it), with a native select's keys: arrows, Home/End, Page Up/Down,
  typing to jump, Enter or Space to pick, Escape to close (before a dialog hears it). Don't use a
  native `<select>`. In e2e tests, `choose(select, 'Option')` (`e2e/helpers/select.ts`) picks
  one.
- **`Panel.tsx`**: `PanelHeader` (a side panel's title, count, actions and close button),
  `CloseButton` (the ✕ every panel and dialog closes with, named for what it closes),
  `SectionTitle` (an inspector's or a section's title, with actions on the right) and `Field`
  (a control with its name above it).

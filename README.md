# Note Alignment

Choose how the text in a note aligns and how much of the pane it fills. For example, you can keep a journal at the usual reading width and let a project dashboard use the full pane.

## Set the layout

1. Right-click inside a Markdown note or on its file in the file explorer. Open **Page layout**.
2. Choose **Left**, **Center**, **Right** or **Justify**. To make the note wider, turn on **Full width**.
3. To follow the vault defaults again, choose **Use default alignment** and **Use default width**. Each setting can be reset independently.

You can also run the commands from the command palette. Under **Settings → Note Alignment**, turn on **Enable default alignment** or **Full width by default** to set defaults for notes without an override. Keep **Readable line length** enabled in the editor settings if you want to alternate between narrow and wide notes. **Use Obsidian width** follows the editor and theme even if the plugin defaults to full width.

## What changes in a note

Per-note choices are stored as properties. You can add these lines to existing frontmatter or use this example at the top of a new note.

```yaml
---
note-alignment: justify
note-width: full
---
```

| Property | Accepted values |
| --- | --- |
| `note-alignment` | `left`, `center`, `right`, `justify` |
| `note-width` | `default`, `full` |

Removing a property restores its default. Changing the vault defaults leaves note files untouched. The plugin styles prose and the inline title. Code blocks and table cells keep their own alignment.

## Installation

Requires Obsidian 1.5.0 or later.

- **BRAT** — Open BRAT's **Add beta plugin** dialog and enter `hnajafli/obsidian-note-alignment`. Choose the latest release.
- **Manual** — Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/hnajafli/obsidian-note-alignment/releases/latest). Place the three files in `.obsidian/plugins/note-alignment/` inside your vault. Restart Obsidian and enable **Note Alignment** under **Settings → Community plugins**.

## Privacy

The plugin works offline. It makes no network requests and collects no telemetry.

## Development

Use Node.js 24 and pnpm 10. Run these commands in the repository root.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm build
```

The build writes `main.js` to the repository root. The source under `src/` was reconstructed from the unminified 1.3.3 build and verified to reproduce the same JavaScript byte for byte.

## License

[MIT](LICENSE)

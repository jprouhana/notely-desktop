# notely (desktop)

A desktop **reader** for [`notely`](https://github.com/jprouhana/notely) docs — the
GUI companion to the terminal app. Renders your notebook markdown with **real
proportional fonts**, **KaTeX math**, switchable themes, find-in-page, and one-click
**PDF export**. Built with Electron.

> The `notely` CLI and its markdown store are unchanged — this is just a nicer window
> to read (and export) the same docs.

![notely desktop — an outline-method doc with serif typography, theme + font controls, and PDF export](assets/screenshot.png)

## Features
- **Real typography** — 31 bundled typefaces (serif, sans, and mono families), pick
  per-doc; proportional text instead of the terminal's monospace.
- **Outline + Markdown** — the outline method (Roman → letter → number → roman by
  indent) plus headers, tables, code fences, blockquotes, and a TOC sidebar.
- **KaTeX math** — inline `$...$` and display `$$...$$` rendered properly.
- **Themes** — `ivory`, `paper`, `latte`, `nord`, `mocha`, `gruvbox`, `solarized`,
  `dracula`, `dark`.
- **Find-in-page** and **PDF export** (`printToPDF`) for clean, shareable handouts.

## Install
```bash
git clone https://github.com/jprouhana/notely-desktop
cd notely-desktop
npm install
npm start
```
Requires Node.js. `npm start` launches the Electron reader.

## Usage
```bash
npm start -- --doc <name>     # open a specific notely doc
```
Docs are read from the notely markdown store (`~/.local/share/claude-notes/docs/*.md`),
so anything you write with the `notely` CLI shows up here.

## Stack
Electron · [KaTeX](https://katex.org) for math · self-contained (fonts bundled).
`main.js` (window + IPC), `render.js` (markdown → themed HTML), `styles.css`, `index.html`.

## Fonts
The `fonts/` directory bundles third-party open-source typefaces (via
[Fontsource](https://fontsource.org)) — e.g. IBM Plex, Inter, EB Garamond, Source
Serif, Literata, JetBrains Mono — each under its own license (mostly **SIL Open Font
License**), unmodified, © their respective authors. They are redistributed here solely
to make the reader self-contained.

## License
MIT (application code) — see [LICENSE](LICENSE). Bundled fonts retain their own licenses
(see **Fonts** above).

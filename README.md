# Marker Tracker

An Obsidian plugin that collects `TODO:` lines, and any other marker text you choose (like `SECRET:`), from
across your vault into one sidebar. See everything in the whole project, or just the note you are in. Markers
are also tinted right inside your notes, so they stand out where you wrote them.

## Quick start

1. Enable the plugin, then click the checklist icon in the left ribbon (or run the command
   **Marker Tracker: Open marker sidebar**). The sidebar opens in the right panel.
2. Switch between **This page** and **Whole project** at the top of the sidebar.
3. Click any item to open that note at that line. Hover an item to preview the lines around it.
4. Open **Settings > Marker Tracker** to add your own markers and exclude folders.

## What counts as a marker

A marker line is any line containing your marker text, such as `TODO:`. The item shown is the rest of that
line after the marker.

- Matching is **exact and case-sensitive**: `TODO:` matches, `todo:` and `TODO` (no colon) do not.
- The marker must not be glued to a word: `MYTODO:` does not match, `(TODO: x)` does.
- Only the **first marker on a line** is captured, and only that one line (not following lines).
- Works in list items and task lines: `- [ ] TODO: print the maps`.
- These are ignored: YAML frontmatter, fenced code blocks, inline code, HTML comments (`<!-- -->`) and
  Obsidian comments (`%% %%`), including ones that span several lines. Only Markdown notes (`.md`) are scanned.

An unclosed `<!--` or `%%` hides the rest of the note, the same way Obsidian treats it when rendering.

## The sidebar

- **This page / Whole project**: "This page" follows the last note you had open, so clicking into the sidebar
  or a non-note tab does not blank it.
- **Group by file or by marker**, collapsible groups, and a **text filter**.
- **Marker chips** with counts filter by marker type (shown when you have more than one enabled).
- **Click** to jump to the line. If the note has changed since it was scanned, the plugin re-finds the line
  (the nearest identical line, then the nearest line with the marker); if it cannot, it opens the note and says so.
  Hold Ctrl/Cmd to open in a new tab.
- **Hover** shows two lines of context above and below.
- The list updates a moment after you edit, create, rename or delete notes.

## Highlighting in your notes

Each marker is tinted with its color in the editor (Live Preview and source mode) and in Reading view, using the
same rules as the sidebar, so anything tinted is also in the list. It only changes how the note looks; it never
edits the file. Turn it off with **Highlight markers in notes**. In Reading view the first marker in each block of
text is tinted, which can differ from the sidebar on unusual lines (for example a second marker inside bold text).

## Settings

- **Markers**: marker text (up to 40 characters, one line), a label, a color (from a fixed palette), and an
  on/off switch. Up to 20 markers. `TODO:` is there by default.
- **Excluded folders**: pick folders that are never scanned (and neither are their subfolders). Paths start at the
  **vault root**, so excluding `CLI` skips the top-level `CLI/` folder but not `Notes/CLI/`. To skip a nested
  folder, exclude its full path, e.g. `Notes/CLI`. Excluded notes are not listed and not tinted.
- **Sidebar**: default scope and grouping.

## Install

Until it is in the community plugin list, install with [BRAT](https://github.com/TfTHacker/obsidian42-brat):
add the beta plugin `NamespaceNick/marker-tracker`.

Manual install: download `main.js`, `manifest.json` and `styles.css` from the
[latest release](https://github.com/NamespaceNick/marker-tracker/releases) into
`<your vault>/.obsidian/plugins/marker-tracker/` and enable it.

## Limits

- Markdown notes only; no PDFs, canvases or other file types.
- One line per marker; a TODO that wraps onto a second line shows only the first line.
- Each note is scanned up to about 2 million characters and up to 500 markers; text longer than 500 characters is shortened.
- On a very large vault the first scan reads every note once; the sidebar shows "Scanning your vault…" meanwhile.
- No "mark as done" button: the plugin never edits your notes.

## Privacy and security

No network access, no telemetry, no runtime dependencies, and it never writes to your notes. See
[SECURITY.md](SECURITY.md).

## Development

```
npm install
npm test          # unit tests (scanner, exclusions, settings, line re-finding)
npm run dev       # watch build; use with the Hot Reload plugin
npm run build     # typecheck + production bundle
```

Logic that does not need Obsidian lives in pure modules (`scanner`, `exclusions`, `settings-model`, `locate`) and
is unit-tested; only `main`, `index`, `view`, `settings` and the two highlighters touch the Obsidian API.

## License

MIT

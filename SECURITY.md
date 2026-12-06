# Security policy

## Reporting a vulnerability

Please report security issues privately using GitHub's
[private vulnerability reporting](https://github.com/NamespaceNick/marker-tracker/security/advisories/new)
rather than opening a public issue. I'll respond as soon as I can.

## What this plugin does and doesn't do

- Reads your Markdown notes to look for the marker text you configure (such as `TODO:`), and keeps the
  results **in memory only**. It never writes to, renames or deletes your notes or any other vault file.
- Makes **no network requests**, sends no telemetry, uses no `eval`, and loads no external code at runtime.
- Has **zero runtime dependencies**; development dependencies are used only to build and test.
- Stores only its own settings (your marker list, excluded folders and display options) in the plugin's
  `data.json`. It does not store the text of your notes.
- Marker text from your notes is shown using DOM text APIs only (no `innerHTML`). In your notes it only adds
  display styling: editor highlighting uses CodeMirror decorations, and Reading view wraps the marker text in a
  styled `span`; neither changes the file.
- Validates everything loaded from `data.json` (length limits, allowed values, an enum for colors) before using
  it, and caps how much of a note it will scan and how many markers it keeps per note.
- Matches markers as literal text, never as regular expressions, so there is no user-supplied pattern to abuse.

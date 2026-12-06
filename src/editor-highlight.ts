// Editor extension (Live Preview and source mode): tints each marker's text with its tag color.
// Uses the same scanner as the sidebar, so skipped regions (code, comments, frontmatter) and
// excluded folders behave identically.

import { RangeSetBuilder } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view";
import { editorInfoField } from "obsidian";
import { isExcluded } from "./exclusions";
import { scanText } from "./scanner";
import { MarkerTrackerSettings } from "./settings-model";

export function markerHighlighter(getSettings: () => MarkerTrackerSettings) {
  const build = (view: EditorView): DecorationSet => {
    const builder = new RangeSetBuilder<Decoration>();
    const s = getSettings();
    if (!s.highlightInNotes) return builder.finish();
    const path = view.state.field(editorInfoField, false)?.file?.path;
    if (path && isExcluded(path, s.excludedFolders)) return builder.finish();

    const tags = s.tags.filter((t) => t.enabled);
    if (tags.length === 0) return builder.finish();
    const byId = new Map(tags.map((t) => [t.id, t] as const));
    const doc = view.state.doc;
    for (const m of scanText(doc.toString(), tags)) {
      const tag = byId.get(m.tagId);
      if (!tag || m.line + 1 > doc.lines) continue;
      const from = doc.line(m.line + 1).from + m.col;
      const to = from + tag.marker.length;
      if (to > doc.length) continue;
      builder.add(from, to, Decoration.mark({ class: `mt-inline mt-color-${tag.color}` }));
    }
    return builder.finish();
  };

  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = build(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged) this.decorations = build(update.view);
      }
    },
    { decorations: (v) => v.decorations },
  );
}

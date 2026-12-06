// Folder exclusion matching, anchored at the vault root and segment-aware: "CLI" excludes
// "CLI/a.md" and "CLI/deep/a.md" but not "notes/CLI/a.md" or "CLIENTS/a.md". A multi-segment
// entry ("Imports/CLI") must also match from the root. No obsidian import.

import { normalizeFolder } from "./settings-model";

export function isExcluded(path: string, folders: string[], caseInsensitive = true): boolean {
  if (folders.length === 0) return false;
  const norm = (s: string) => (caseInsensitive ? s.toLowerCase() : s);
  // Only directory segments count; the final segment is the file name.
  const segs = normalizeFolder(path).split("/").map(norm);
  const dirs = segs.slice(0, -1);
  for (const folder of folders) {
    const f = normalizeFolder(folder);
    if (!f) continue;
    const fs = f.split("/").map(norm);
    if (fs.length > dirs.length) continue;
    if (fs.every((seg, j) => dirs[j] === seg)) return true;
  }
  return false;
}

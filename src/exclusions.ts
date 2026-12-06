// Folder exclusion matching, segment-aware: "CLI" excludes "CLI/a.md" and "x/CLI/a.md"
// but not "CLIENTS/a.md". A folder entry containing a slash (e.g. "Imports/CLI") matches
// that path sequence at any depth too. No obsidian import.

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
    for (let i = 0; i + fs.length <= dirs.length; i++) {
      let ok = true;
      for (let j = 0; j < fs.length; j++) {
        if (dirs[i + j] !== fs[j]) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
  }
  return false;
}

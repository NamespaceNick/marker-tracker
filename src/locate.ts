// Re-find a marker's line after the note may have been edited. Pure, no obsidian import.

import { MAX_CONTEXT_LINE_LENGTH, cap } from "./scanner";

export interface StoredPosition {
  line: number;
  lineText: string;
}

function nearest(lines: string[], from: number, pred: (l: string) => boolean): number | null {
  const n = lines.length;
  if (n === 0) return null;
  const start = Math.min(Math.max(from, 0), n - 1);
  for (let d = 0; d < n; d++) {
    const up = start - d;
    const down = start + d;
    if (up >= 0 && pred(lines[up])) return up;
    if (d > 0 && down < n && pred(lines[down])) return down;
  }
  return null;
}

/**
 * Returns the 0-based line to jump to: the stored line if it is unchanged, else the nearest line
 * with identical text, else the nearest line containing the marker, else null.
 */
export function locateLine(lines: string[], stored: StoredPosition, marker: string): number | null {
  const same = (l: string) => cap(l, MAX_CONTEXT_LINE_LENGTH) === stored.lineText;
  const exact = nearest(lines, stored.line, same);
  if (exact !== null) return exact;
  return nearest(lines, stored.line, (l) => l.includes(marker));
}

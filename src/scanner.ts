// Pure note scanner: finds marker lines in markdown text. No `obsidian` import.
//
// Rules (see plan):
//  - literal, case-sensitive match; if the marker starts with a word character it must not be
//    preceded by a letter, digit or underscore ("MYTODO:" does not match "TODO:")
//  - YAML frontmatter, fenced code blocks, inline code, HTML comments (<!-- -->) and
//    Obsidian comments (%% %%) are skipped; comments may span several lines
//  - only the first marker on a line is captured; the item is the rest of that line

export interface ScanTag {
  id: string;
  marker: string;
}

export interface Marker {
  tagId: string;
  /** 0-based line number. */
  line: number;
  /** 0-based column where the marker text starts on that line. */
  col: number;
  /** Text after the marker, cleaned for display. */
  text: string;
  /** The whole original line (capped), used to re-find the line after edits. */
  lineText: string;
  before: string[];
  after: string[];
}

export const MAX_SCAN_CHARS = 2_000_000;
export const MAX_MARKERS_PER_FILE = 500;
export const MAX_TEXT_LENGTH = 500;
export const MAX_CONTEXT_LINE_LENGTH = 200;
export const CONTEXT_LINES = 2;

const FENCE_OPEN = /^\s*(`{3,}|~{3,})(.*)$/;

function isWordChar(ch: string): boolean {
  return /[A-Za-z0-9_]/.test(ch);
}

/** Comment state carried from one line to the next. */
export interface CommentState {
  html: boolean;
  percent: boolean;
}

export function inComment(state: CommentState): boolean {
  return state.html || state.percent;
}

/**
 * Replace inline code spans and comment text with spaces, keeping columns, and update `state`
 * for comments that continue onto the next line. Code spans win over comment openers
 * (`<!--` inside backticks is just text), and comment text wins over backticks.
 */
export function maskLine(line: string, state: CommentState): string {
  if (!inComment(state) && !/[`]|<!--|%%/.test(line)) return line;
  const chars = line.split("");
  const blank = (from: number, to: number) => {
    for (let k = from; k < to; k++) chars[k] = " ";
  };
  let i = 0;
  while (i < line.length) {
    if (state.html) {
      const end = line.indexOf("-->", i);
      const stop = end === -1 ? line.length : end + 3;
      blank(i, stop);
      i = stop;
      if (end !== -1) state.html = false;
      continue;
    }
    if (state.percent) {
      const end = line.indexOf("%%", i);
      const stop = end === -1 ? line.length : end + 2;
      blank(i, stop);
      i = stop;
      if (end !== -1) state.percent = false;
      continue;
    }
    if (line.startsWith("<!--", i)) {
      state.html = true;
      blank(i, i + 4);
      i += 4;
      continue;
    }
    if (line.startsWith("%%", i)) {
      state.percent = true;
      blank(i, i + 2);
      i += 2;
      continue;
    }
    if (line[i] !== "`") {
      i++;
      continue;
    }
    let n = 0;
    while (line[i + n] === "`") n++;
    // Find a closing run of exactly n backticks.
    let j = i + n;
    let close = -1;
    while (j < line.length) {
      if (line[j] === "`") {
        let m = 0;
        while (line[j + m] === "`") m++;
        if (m === n) {
          close = j;
          break;
        }
        j += m;
      } else {
        j++;
      }
    }
    if (close === -1) {
      i += n; // unmatched backticks are literal
    } else {
      blank(i, close + n);
      i = close + n;
    }
  }
  return chars.join("");
}

/** Index of the first valid occurrence of `marker` in `masked`, or -1. */
function findMarker(masked: string, marker: string): number {
  const boundary = isWordChar(marker[0]);
  let from = 0;
  for (;;) {
    const idx = masked.indexOf(marker, from);
    if (idx === -1) return -1;
    if (!boundary || idx === 0 || !isWordChar(masked[idx - 1])) return idx;
    from = idx + 1;
  }
}

/**
 * The earliest marker in a piece of text (longest wins a tie), or null. Shared by the scanner,
 * the editor highlighter and the Reading view highlighter so they always agree.
 */
export function findFirstMarker(text: string, tags: ScanTag[]): { idx: number; tag: ScanTag } | null {
  let best: { idx: number; tag: ScanTag } | null = null;
  for (const tag of tags) {
    if (tag.marker.length === 0) continue;
    const idx = findMarker(text, tag.marker);
    if (idx === -1) continue;
    if (!best || idx < best.idx || (idx === best.idx && tag.marker.length > best.tag.marker.length)) {
      best = { idx, tag };
    }
  }
  return best;
}

function cleanText(line: string, afterIdx: number): string {
  let text = line.slice(afterIdx).trim();
  if (text.length > MAX_TEXT_LENGTH) text = text.slice(0, MAX_TEXT_LENGTH) + "…";
  return text;
}

export function cap(s: string, n: number): string {
  const t = s.trim();
  return t.length > n ? t.slice(0, n) + "…" : t;
}

export function scanText(input: string, tags: ScanTag[]): Marker[] {
  const active = tags.filter((t) => t.marker.length > 0);
  if (active.length === 0) return [];
  if (!active.some((t) => input.includes(t.marker))) return [];

  const text = input.length > MAX_SCAN_CHARS ? input.slice(0, MAX_SCAN_CHARS) : input;
  const lines = text.split(/\r\n|\r|\n/);
  const out: Marker[] = [];

  let i = 0;
  // YAML frontmatter: only if line 0 is exactly "---" and a closing "---"/"..." exists.
  if (lines[0] !== undefined && lines[0].trimEnd() === "---") {
    for (let k = 1; k < lines.length; k++) {
      const t = lines[k].trimEnd();
      if (t === "---" || t === "...") {
        i = k + 1;
        break;
      }
    }
  }

  let fenceChar = "";
  let fenceLen = 0;
  const comments: CommentState = { html: false, percent: false };

  for (; i < lines.length; i++) {
    const line = lines[i];

    if (fenceChar) {
      const m = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
      if (m && m[1][0] === fenceChar && m[1].length >= fenceLen) {
        fenceChar = "";
        fenceLen = 0;
      }
      continue;
    }
    // A fence-looking line inside a multi-line comment is just comment text.
    const open = inComment(comments) ? null : FENCE_OPEN.exec(line);
    if (open) {
      const run = open[1];
      // Backtick fences cannot have backticks in the info string (that would be inline code).
      if (!(run[0] === "`" && open[2].includes("`"))) {
        fenceChar = run[0];
        fenceLen = run.length;
        continue;
      }
    }

    // Always masked, so comment state stays in step; clean lines return immediately.
    const masked = maskLine(line, comments);
    if (!active.some((t) => masked.includes(t.marker))) continue;

    const best = findFirstMarker(masked, active);
    if (!best) continue;

    const before: string[] = [];
    for (let b = Math.max(0, i - CONTEXT_LINES); b < i; b++) before.push(cap(lines[b], MAX_CONTEXT_LINE_LENGTH));
    const after: string[] = [];
    for (let a = i + 1; a <= Math.min(lines.length - 1, i + CONTEXT_LINES); a++) after.push(cap(lines[a], MAX_CONTEXT_LINE_LENGTH));

    out.push({
      tagId: best.tag.id,
      line: i,
      col: best.idx,
      text: cleanText(line, best.idx + best.tag.marker.length),
      lineText: cap(line, MAX_CONTEXT_LINE_LENGTH),
      before,
      after,
    });
    if (out.length >= MAX_MARKERS_PER_FILE) break;
  }
  return out;
}

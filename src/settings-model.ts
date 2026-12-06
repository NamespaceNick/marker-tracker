// Pure settings model: defaults and sanitizing of whatever was loaded from data.json.
// No `obsidian` import, so it is unit-testable.

export const TAG_COLORS = ["red", "orange", "yellow", "green", "cyan", "blue", "purple", "pink", "gray"] as const;
export type TagColor = (typeof TAG_COLORS)[number];

export const MAX_TAGS = 20;
export const MAX_MARKER_LENGTH = 40;
export const MAX_LABEL_LENGTH = 40;
export const MAX_EXCLUDED_FOLDERS = 200;
export const MAX_FOLDER_LENGTH = 300;

export type Scope = "page" | "project";
export type Grouping = "file" | "tag";

export interface TagDef {
  id: string;
  marker: string;
  label: string;
  color: TagColor;
  enabled: boolean;
}

export interface MarkerTrackerSettings {
  tags: TagDef[];
  excludedFolders: string[];
  scope: Scope;
  grouping: Grouping;
  /** Tint markers inside the notes themselves (editor and Reading view). */
  highlightInNotes: boolean;
}

export function defaultSettings(): MarkerTrackerSettings {
  return {
    tags: [{ id: "todo", marker: "TODO:", label: "TODO", color: "orange", enabled: true }],
    excludedFolders: [],
    scope: "project",
    grouping: "file",
    highlightInNotes: true,
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** A marker is 1-40 chars, no line breaks, and not just whitespace. */
export function isValidMarker(marker: string): boolean {
  if (marker.length < 1 || marker.length > MAX_MARKER_LENGTH) return false;
  if (/[\r\n]/.test(marker)) return false;
  if (marker.trim().length === 0) return false;
  return true;
}

export function makeId(marker: string, taken: Set<string>): string {
  const base = marker.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "tag";
  let id = base;
  let n = 2;
  while (taken.has(id)) id = `${base}-${n++}`;
  return id;
}

export function sanitizeTags(raw: unknown): TagDef[] {
  if (!Array.isArray(raw)) return defaultSettings().tags;
  const out: TagDef[] = [];
  const markers = new Set<string>();
  const ids = new Set<string>();
  for (const item of raw) {
    if (out.length >= MAX_TAGS) break;
    if (!isRecord(item)) continue;
    const marker = typeof item.marker === "string" ? item.marker : "";
    if (!isValidMarker(marker) || markers.has(marker)) continue;
    const label = typeof item.label === "string" && item.label.trim() ? item.label.trim().slice(0, MAX_LABEL_LENGTH) : marker.replace(/[:\s]+$/, "").slice(0, MAX_LABEL_LENGTH) || marker;
    const color = (TAG_COLORS as readonly string[]).includes(item.color as string) ? (item.color as TagColor) : "gray";
    const enabled = typeof item.enabled === "boolean" ? item.enabled : true;
    const stored = typeof item.id === "string" && /^[a-z0-9-]{1,40}$/.test(item.id) && !ids.has(item.id) ? item.id : null;
    const id = stored ?? makeId(marker, ids);
    markers.add(marker);
    ids.add(id);
    out.push({ id, marker, label, color, enabled });
  }
  return out;
}

export function sanitizeFolders(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= MAX_EXCLUDED_FOLDERS) break;
    if (typeof item !== "string" || item.length > MAX_FOLDER_LENGTH) continue;
    const norm = normalizeFolder(item);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
  }
  return out;
}

/** Backslashes to slashes, trim, strip leading/trailing slashes. "" means invalid/root. */
export function normalizeFolder(input: string): string {
  return input.replace(/\\/g, "/").trim().replace(/^\/+|\/+$/g, "");
}

export function sanitizeSettings(raw: unknown): MarkerTrackerSettings {
  const d = defaultSettings();
  if (!isRecord(raw)) return d;
  return {
    tags: "tags" in raw ? sanitizeTags(raw.tags) : d.tags,
    excludedFolders: sanitizeFolders(raw.excludedFolders),
    scope: raw.scope === "page" || raw.scope === "project" ? raw.scope : d.scope,
    grouping: raw.grouping === "file" || raw.grouping === "tag" ? raw.grouping : d.grouping,
    highlightInNotes: typeof raw.highlightInNotes === "boolean" ? raw.highlightInNotes : d.highlightInNotes,
  };
}

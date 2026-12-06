import { App, Events, TFile } from "obsidian";
import { isExcluded } from "./exclusions";
import { Marker, ScanTag, scanText } from "./scanner";
import { MarkerTrackerSettings } from "./settings-model";

const BATCH_SIZE = 20;
const UPDATE_DELAY_MS = 800;

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

export function isMarkdown(f: unknown): f is TFile {
  return f instanceof TFile && f.extension === "md";
}

/** In-memory map of file path -> markers. Emits "changed" after every update. */
export class MarkerIndex extends Events {
  private files = new Map<string, Marker[]>();
  private building: Map<string, Marker[]> | null = null;
  private generation = 0;
  private timers = new Map<string, number>();
  private scanning = false;

  constructor(
    private app: App,
    private getSettings: () => MarkerTrackerSettings,
  ) {
    super();
  }

  isScanning(): boolean {
    return this.scanning;
  }

  markersFor(path: string): Marker[] {
    return this.files.get(path) ?? [];
  }

  entries(): IterableIterator<[string, Marker[]]> {
    return this.files.entries();
  }

  private scanTags(): ScanTag[] {
    return this.getSettings()
      .tags.filter((t) => t.enabled)
      .map((t) => ({ id: t.id, marker: t.marker }));
  }

  private excluded(path: string): boolean {
    return isExcluded(path, this.getSettings().excludedFolders);
  }

  private async scanFile(file: TFile, tags: ScanTag[]): Promise<Marker[]> {
    if (this.excluded(file.path)) return [];
    try {
      return scanText(await this.app.vault.cachedRead(file), tags);
    } catch {
      return [];
    }
  }

  private put(map: Map<string, Marker[]>, path: string, markers: Marker[]): void {
    if (markers.length > 0) map.set(path, markers);
    else map.delete(path);
  }

  /** Scan every markdown file. A newer call cancels an older one still running. */
  async rebuild(): Promise<void> {
    const gen = ++this.generation;
    const next = new Map<string, Marker[]>();
    this.building = next;
    this.scanning = true;
    this.trigger("changed");
    const tags = this.scanTags();
    const files = this.app.vault.getMarkdownFiles();
    for (let i = 0; i < files.length; i += BATCH_SIZE) {
      const batch = files.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(batch.map((f) => this.scanFile(f, tags)));
      if (gen !== this.generation) return;
      batch.forEach((f, k) => {
        // an incremental update may already have written fresher data for this path
        if (!next.has(f.path) || results[k].length > 0) this.put(next, f.path, results[k]);
      });
      await yieldToUi();
      if (gen !== this.generation) return;
    }
    this.files = next;
    this.building = null;
    this.scanning = false;
    this.trigger("changed");
  }

  /** Re-scan one file shortly after it changed. */
  scheduleUpdate(file: TFile): void {
    const existing = this.timers.get(file.path);
    if (existing !== undefined) window.clearTimeout(existing);
    this.timers.set(
      file.path,
      window.setTimeout(() => {
        this.timers.delete(file.path);
        void this.updateFile(file);
      }, UPDATE_DELAY_MS),
    );
  }

  async updateFile(file: TFile): Promise<void> {
    const markers = await this.scanFile(file, this.scanTags());
    this.put(this.files, file.path, markers);
    if (this.building) this.put(this.building, file.path, markers);
    this.trigger("changed");
  }

  remove(path: string): void {
    const t = this.timers.get(path);
    if (t !== undefined) {
      window.clearTimeout(t);
      this.timers.delete(path);
    }
    this.files.delete(path);
    this.building?.delete(path);
    this.trigger("changed");
  }

  dispose(): void {
    this.generation++;
    for (const t of this.timers.values()) window.clearTimeout(t);
    this.timers.clear();
    this.files.clear();
    this.building = null;
  }
}

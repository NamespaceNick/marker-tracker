import { ItemView, WorkspaceLeaf, setIcon } from "obsidian";
import { isExcluded } from "./exclusions";
import type MarkerTrackerPlugin from "./main";
import { Marker } from "./scanner";
import { Scope, TagDef } from "./settings-model";

export const VIEW_TYPE = "marker-tracker-view";
const MAX_RENDERED_ITEMS = 1500;
const HOVER_DELAY_MS = 350;

interface Row {
  path: string;
  marker: Marker;
  tag: TagDef;
}

function basename(path: string): string {
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.md$/i, "");
}

export class MarkerView extends ItemView {
  private search = "";
  private activeTags = new Set<string>();
  private collapsed = new Set<string>();
  private listEl!: HTMLElement;
  private chipsEl!: HTMLElement;
  private summaryEl!: HTMLElement;
  private scopeBtns = new Map<Scope, HTMLButtonElement>();
  private groupSelect!: HTMLSelectElement;
  private popover: HTMLElement | null = null;
  private hoverTimer: number | null = null;
  private searchTimer: number | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private plugin: MarkerTrackerPlugin,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE;
  }

  getDisplayText(): string {
    return "Markers";
  }

  getIcon(): string {
    return "list-checks";
  }

  async onOpen(): Promise<void> {
    const root = this.contentEl;
    root.empty();
    root.addClass("mt-root");

    const header = root.createDiv({ cls: "mt-header" });

    const scopeRow = header.createDiv({ cls: "mt-scope", attr: { role: "group", "aria-label": "Scope" } });
    const mk = (scope: Scope, label: string) => {
      const b = scopeRow.createEl("button", { text: label, cls: "mt-scope-btn" });
      b.addEventListener("click", () => {
        void this.plugin.setScope(scope);
      });
      this.scopeBtns.set(scope, b);
    };
    mk("page", "This page");
    mk("project", "Whole project");

    const controls = header.createDiv({ cls: "mt-controls" });
    const searchInput = controls.createEl("input", {
      type: "search",
      cls: "mt-search",
      attr: { placeholder: "Filter markers…", "aria-label": "Filter markers" },
    });
    searchInput.addEventListener("input", () => {
      if (this.searchTimer !== null) window.clearTimeout(this.searchTimer);
      this.searchTimer = window.setTimeout(() => {
        this.search = searchInput.value.trim().toLowerCase();
        this.render();
      }, 150);
    });

    this.groupSelect = controls.createEl("select", { cls: "dropdown mt-group", attr: { "aria-label": "Group by" } });
    this.groupSelect.createEl("option", { text: "By file", value: "file" });
    this.groupSelect.createEl("option", { text: "By tag", value: "tag" });
    this.groupSelect.addEventListener("change", () => {
      void this.plugin.setGrouping(this.groupSelect.value === "tag" ? "tag" : "file");
    });

    this.chipsEl = root.createDiv({ cls: "mt-chips" });
    this.summaryEl = root.createDiv({ cls: "mt-summary" });
    this.listEl = root.createDiv({ cls: "mt-list" });

    this.registerEvent(this.plugin.index.on("changed", () => this.render()));
    this.render();
  }

  async onClose(): Promise<void> {
    this.hidePopover();
    if (this.searchTimer !== null) window.clearTimeout(this.searchTimer);
  }

  /** Called by the plugin when settings, scope or the active note change. */
  refresh(): void {
    if (this.listEl) this.render();
  }

  private collectRows(): Row[] {
    const s = this.plugin.settings;
    const tagById = new Map(s.tags.map((t) => [t.id, t] as const));
    const rows: Row[] = [];
    const add = (path: string, markers: Marker[]) => {
      for (const marker of markers) {
        const tag = tagById.get(marker.tagId);
        if (tag && tag.enabled) rows.push({ path, marker, tag });
      }
    };
    if (s.scope === "page") {
      const p = this.plugin.currentPath;
      if (p) add(p, this.plugin.index.markersFor(p));
    } else {
      for (const [path, markers] of this.plugin.index.entries()) add(path, markers);
    }
    rows.sort((a, b) => (a.path === b.path ? a.marker.line - b.marker.line : a.path.localeCompare(b.path)));
    return rows;
  }

  private render(): void {
    const s = this.plugin.settings;
    this.hidePopover();
    for (const [scope, btn] of this.scopeBtns) {
      btn.toggleClass("is-active", scope === s.scope);
      btn.setAttr("aria-pressed", String(scope === s.scope));
    }
    this.groupSelect.value = s.grouping;

    const scoped = this.collectRows();
    const searched = this.search
      ? scoped.filter(
          (r) => r.marker.text.toLowerCase().includes(this.search) || r.path.toLowerCase().includes(this.search),
        )
      : scoped;

    this.renderChips(searched);

    const rows = this.activeTags.size > 0 ? searched.filter((r) => this.activeTags.has(r.tag.id)) : searched;

    const files = new Set(rows.map((r) => r.path)).size;
    this.summaryEl.setText(
      rows.length === 0 ? "" : `${rows.length} ${rows.length === 1 ? "marker" : "markers"} in ${files} ${files === 1 ? "note" : "notes"}`,
    );

    this.listEl.empty();
    if (rows.length === 0) {
      this.renderEmpty(scoped.length > 0);
      return;
    }

    const shown = rows.slice(0, MAX_RENDERED_ITEMS);
    const groups = new Map<string, Row[]>();
    for (const r of shown) {
      const key = s.grouping === "file" ? r.path : r.tag.id;
      const g = groups.get(key);
      if (g) g.push(r);
      else groups.set(key, [r]);
    }
    for (const [key, items] of groups) this.renderGroup(key, items);
    if (rows.length > shown.length) {
      this.listEl.createDiv({
        cls: "mt-more",
        text: `Showing the first ${shown.length} of ${rows.length}. Use the filter to narrow down.`,
      });
    }
  }

  private renderEmpty(filteredAway: boolean): void {
    const s = this.plugin.settings;
    let msg: string;
    if (this.plugin.index.isScanning() && s.scope === "project") msg = "Scanning your vault…";
    else if (filteredAway) msg = "No markers match your filter.";
    else if (s.tags.every((t) => !t.enabled)) msg = "All tags are turned off. Enable one in the plugin settings.";
    else if (s.scope === "page") {
      const p = this.plugin.currentPath;
      if (!p) msg = "Open a note to see its markers.";
      else if (isExcluded(p, s.excludedFolders)) msg = "This note is in an excluded folder.";
      else msg = "No markers in this note.";
    } else msg = "No markers found in your vault.";
    this.listEl.createDiv({ cls: "mt-empty", text: msg });
  }

  private renderChips(rows: Row[]): void {
    this.chipsEl.empty();
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.tag.id, (counts.get(r.tag.id) ?? 0) + 1);
    const tags = this.plugin.settings.tags.filter((t) => t.enabled);
    if (tags.length <= 1) return;
    for (const tag of tags) {
      const on = this.activeTags.has(tag.id);
      const chip = this.chipsEl.createEl("button", { cls: `mt-chip mt-color-${tag.color}` });
      chip.toggleClass("is-active", on);
      chip.setAttr("aria-pressed", String(on));
      chip.createSpan({ text: tag.label });
      chip.createSpan({ cls: "mt-chip-count", text: String(counts.get(tag.id) ?? 0) });
      chip.addEventListener("click", () => {
        if (on) this.activeTags.delete(tag.id);
        else this.activeTags.add(tag.id);
        this.render();
      });
    }
  }

  private renderGroup(key: string, items: Row[]): void {
    const byFile = this.plugin.settings.grouping === "file";
    const group = this.listEl.createDiv({ cls: "mt-group-block" });
    const isCollapsed = this.collapsed.has(key);

    const head = group.createEl("button", { cls: "mt-group-head", attr: { "aria-expanded": String(!isCollapsed) } });
    const chevron = head.createSpan({ cls: "mt-chevron" });
    setIcon(chevron, isCollapsed ? "chevron-right" : "chevron-down");
    if (byFile) {
      head.createSpan({ cls: "mt-group-title", text: basename(key) });
      const dir = key.includes("/") ? key.slice(0, key.lastIndexOf("/")) : "";
      if (dir) head.createSpan({ cls: "mt-group-dir", text: dir });
    } else {
      const tag = items[0].tag;
      head.createSpan({ cls: `mt-badge mt-color-${tag.color}`, text: tag.label });
    }
    head.createSpan({ cls: "mt-group-count", text: String(items.length) });
    head.addEventListener("click", () => {
      if (this.collapsed.has(key)) this.collapsed.delete(key);
      else this.collapsed.add(key);
      this.render();
    });
    if (isCollapsed) return;

    const body = group.createDiv({ cls: "mt-group-body" });
    for (const row of items) this.renderItem(body, row, byFile);
  }

  private renderItem(parent: HTMLElement, row: Row, byFile: boolean): void {
    const item = parent.createDiv({ cls: "mt-item", attr: { role: "button", tabindex: "0" } });
    if (byFile) item.createSpan({ cls: `mt-badge mt-color-${row.tag.color}`, text: row.tag.label });
    const main = item.createDiv({ cls: "mt-item-main" });
    main.createDiv({ cls: "mt-item-text", text: row.marker.text || `(empty ${row.tag.label})` });
    const meta = byFile ? `line ${row.marker.line + 1}` : `${basename(row.path)} · line ${row.marker.line + 1}`;
    main.createDiv({ cls: "mt-item-meta", text: meta });

    item.addEventListener("click", (evt) => {
      this.hidePopover();
      void this.plugin.jumpTo(row.path, row.marker, evt);
    });
    item.addEventListener("keydown", (evt) => {
      if (evt.key === "Enter" || evt.key === " ") {
        evt.preventDefault();
        void this.plugin.jumpTo(row.path, row.marker, evt);
      }
    });
    item.addEventListener("mouseenter", () => {
      this.clearHoverTimer();
      this.hoverTimer = window.setTimeout(() => this.showPopover(item, row), HOVER_DELAY_MS);
    });
    item.addEventListener("mouseleave", () => this.hidePopover());
  }

  private clearHoverTimer(): void {
    if (this.hoverTimer !== null) {
      window.clearTimeout(this.hoverTimer);
      this.hoverTimer = null;
    }
  }

  private showPopover(anchor: HTMLElement, row: Row): void {
    this.hidePopover();
    const doc = anchor.ownerDocument;
    const pop = doc.body.createDiv({ cls: "mt-popover" });
    pop.createDiv({ cls: "mt-popover-title", text: `${row.path} · line ${row.marker.line + 1}` });
    const code = pop.createDiv({ cls: "mt-popover-body" });
    for (const l of row.marker.before) code.createDiv({ cls: "mt-ctx", text: l || " " });
    code.createDiv({ cls: "mt-ctx mt-ctx-hit", text: row.marker.lineText || " " });
    for (const l of row.marker.after) code.createDiv({ cls: "mt-ctx", text: l || " " });
    this.popover = pop;

    const r = anchor.getBoundingClientRect();
    const win = doc.defaultView ?? window;
    const pr = pop.getBoundingClientRect();
    let left = r.left - pr.width - 8;
    if (left < 8) left = Math.min(r.left, win.innerWidth - pr.width - 8);
    let top = r.top;
    if (top + pr.height > win.innerHeight - 8) top = Math.max(8, win.innerHeight - pr.height - 8);
    pop.style.left = `${Math.max(8, left)}px`;
    pop.style.top = `${top}px`;
  }

  private hidePopover(): void {
    this.clearHoverTimer();
    this.popover?.remove();
    this.popover = null;
  }
}

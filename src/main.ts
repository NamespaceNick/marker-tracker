import { Keymap, MarkdownView, Notice, Plugin, TFile, UserEvent, WorkspaceLeaf } from "obsidian";
import { markerHighlighter } from "./editor-highlight";
import { MarkerIndex, isMarkdown } from "./index";
import { locateLine } from "./locate";
import { highlightMarkers } from "./reading-highlight";
import { Marker } from "./scanner";
import { MarkerTrackerSettingTab } from "./settings";
import { Grouping, MarkerTrackerSettings, Scope, defaultSettings, sanitizeSettings } from "./settings-model";
import { MarkerView, VIEW_TYPE } from "./view";

export default class MarkerTrackerPlugin extends Plugin {
  settings: MarkerTrackerSettings = defaultSettings();
  index!: MarkerIndex;
  /** Last markdown note the user had open; drives the "This page" scope. */
  currentPath: string | null = null;

  async onload(): Promise<void> {
    this.settings = sanitizeSettings(await this.loadData());
    this.index = new MarkerIndex(this.app, () => this.settings);

    // Tint markers inside the notes themselves: the editor (Live Preview + source) and Reading view.
    this.registerEditorExtension(markerHighlighter(() => this.settings));
    this.registerMarkdownPostProcessor((el, ctx) => highlightMarkers(el, ctx, this.settings));

    this.registerView(VIEW_TYPE, (leaf) => new MarkerView(leaf, this));
    this.addSettingTab(new MarkerTrackerSettingTab(this.app, this));

    this.addRibbonIcon("list-checks", "Open marker sidebar", () => void this.activateView());
    this.addCommand({ id: "open-sidebar", name: "Open marker sidebar", callback: () => void this.activateView() });
    this.addCommand({ id: "scope-page", name: "Show markers for this page", callback: () => void this.setScope("page") });
    this.addCommand({ id: "scope-project", name: "Show markers for the whole project", callback: () => void this.setScope("project") });
    this.addCommand({ id: "rescan", name: "Rescan vault for markers", callback: () => void this.index.rebuild() });

    this.app.workspace.onLayoutReady(() => {
      this.trackActiveFile(this.app.workspace.getActiveFile());
      void this.index.rebuild();
      void this.reviveOrphanedLeaves();

      // Registered after layout is ready so the startup flood of "create" events is ignored.
      this.registerEvent(this.app.vault.on("modify", (f) => isMarkdown(f) && this.index.scheduleUpdate(f)));
      this.registerEvent(this.app.vault.on("create", (f) => isMarkdown(f) && this.index.scheduleUpdate(f)));
      this.registerEvent(this.app.vault.on("delete", (f) => this.index.remove(f.path)));
      this.registerEvent(
        this.app.vault.on("rename", (f, oldPath) => {
          this.index.remove(oldPath);
          if (isMarkdown(f)) this.index.scheduleUpdate(f);
        }),
      );
      this.registerEvent(this.app.workspace.on("file-open", (f) => this.trackActiveFile(f)));
      this.registerEvent(
        this.app.workspace.on("active-leaf-change", (leaf) => {
          if (leaf?.view instanceof MarkdownView) this.trackActiveFile(leaf.view.file);
        }),
      );
    });
  }

  onunload(): void {
    this.index.dispose();
  }

  /**
   * After the plugin is reloaded in a running Obsidian (Hot Reload, or toggling it off and on),
   * a sidebar leaf that was open keeps our view type but holds a blank stand-in view. Re-create it.
   */
  private async reviveOrphanedLeaves(): Promise<void> {
    const orphans: WorkspaceLeaf[] = [];
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.getViewState().type === VIEW_TYPE && !(leaf.view instanceof MarkerView)) orphans.push(leaf);
    });
    for (const leaf of orphans) {
      await leaf.setViewState({ type: "empty" });
      await leaf.setViewState({ type: VIEW_TYPE, active: false });
    }
  }

  private trackActiveFile(file: TFile | null): void {
    if (!isMarkdown(file) || file.path === this.currentPath) return;
    this.currentPath = file.path;
    this.refreshViews();
  }

  private views(): MarkerView[] {
    return this.app.workspace
      .getLeavesOfType(VIEW_TYPE)
      .map((l) => l.view)
      .filter((v): v is MarkerView => v instanceof MarkerView);
  }

  refreshViews(): void {
    for (const v of this.views()) v.refresh();
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    void this.index.rebuild();
    this.refreshViews();
    this.refreshNoteHighlights();
  }

  /** Re-apply in-note tinting after a settings change: editors get new extensions, previews re-render. */
  refreshNoteHighlights(): void {
    this.app.workspace.updateOptions();
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      if (leaf.view instanceof MarkdownView) leaf.view.previewMode.rerender(true);
    }
  }

  async setScope(scope: Scope): Promise<void> {
    this.settings.scope = scope;
    await this.saveData(this.settings);
    this.refreshViews();
  }

  async setGrouping(grouping: Grouping): Promise<void> {
    this.settings.grouping = grouping;
    await this.saveData(this.settings);
    this.refreshViews();
  }

  async activateView(): Promise<void> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      if (!leaf) return;
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    await workspace.revealLeaf(leaf);
  }

  /** Open a note at a marker's line, re-finding the line if the note changed since the scan. */
  async jumpTo(path: string, marker: Marker, evt: UserEvent): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      new Notice("That note no longer exists.");
      return;
    }
    const tag = this.settings.tags.find((t) => t.id === marker.tagId);
    const lines = (await this.app.vault.read(file)).split(/\r\n|\r|\n/);
    const found = tag ? locateLine(lines, marker, tag.marker) : null;
    if (found === null) new Notice("That marker has moved or was removed. Opening the note instead.");
    const line = found ?? Math.min(marker.line, Math.max(0, lines.length - 1));

    const newTab = Keymap.isModEvent(evt);
    let leaf: WorkspaceLeaf | undefined;
    if (!newTab) {
      leaf = this.app.workspace
        .getLeavesOfType("markdown")
        .find((l) => l.view instanceof MarkdownView && l.view.file?.path === path);
    }
    leaf ??= this.app.workspace.getLeaf(newTab);
    await leaf.openFile(file, { eState: { line } });
    this.app.workspace.setActiveLeaf(leaf, { focus: true });

    const view = leaf.view;
    if (found !== null && view instanceof MarkdownView && view.getMode() === "source") {
      const ed = view.editor;
      ed.setSelection({ line, ch: 0 }, { line, ch: ed.getLine(line).length });
      ed.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
    }
  }
}

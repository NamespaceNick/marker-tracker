import { AbstractInputSuggest, App, PluginSettingTab, Setting, TFolder, debounce } from "obsidian";
import type MarkerTrackerPlugin from "./main";
import {
  MAX_EXCLUDED_FOLDERS,
  MAX_LABEL_LENGTH,
  MAX_MARKER_LENGTH,
  MAX_TAGS,
  TAG_COLORS,
  TagColor,
  isValidMarker,
  makeId,
  normalizeFolder,
} from "./settings-model";

class FolderSuggest extends AbstractInputSuggest<TFolder> {
  constructor(
    app: App,
    private inputEl: HTMLInputElement,
  ) {
    super(app, inputEl);
  }

  getSuggestions(query: string): TFolder[] {
    const q = query.toLowerCase();
    return this.app.vault
      .getAllLoadedFiles()
      .filter((f): f is TFolder => f instanceof TFolder && !f.isRoot() && f.path.toLowerCase().includes(q))
      .sort((a, b) => a.path.localeCompare(b.path))
      .slice(0, 50);
  }

  renderSuggestion(folder: TFolder, el: HTMLElement): void {
    el.setText(folder.path);
  }

  selectSuggestion(folder: TFolder): void {
    this.inputEl.value = folder.path;
    this.inputEl.dispatchEvent(new Event("input"));
    this.close();
  }
}

export class MarkerTrackerSettingTab extends PluginSettingTab {
  private save = debounce(() => void this.plugin.saveSettings(), 600, true);

  constructor(
    app: App,
    private plugin: MarkerTrackerPlugin,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("mt-settings");
    const s = this.plugin.settings;

    new Setting(containerEl).setName("Markers").setHeading();
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "Text that starts a marker line, for example TODO: or SECRET:. Matching is exact (case-sensitive). Markers inside code blocks, inline code and frontmatter are ignored.",
    });

    for (const tag of s.tags) {
      const row = new Setting(containerEl).setClass("mt-setting-row");
      row.addText((t) => {
        t.setPlaceholder("Marker, e.g. TODO:").setValue(tag.marker);
        t.inputEl.maxLength = MAX_MARKER_LENGTH;
        t.inputEl.setAttr("aria-label", "Marker text");
        t.onChange((value) => {
          const v = value.trim();
          const dup = s.tags.some((o) => o !== tag && o.marker === v);
          const ok = isValidMarker(v) && !dup;
          t.inputEl.toggleClass("mt-invalid", !ok);
          row.setDesc(ok ? "" : dup ? "Another marker already uses this text." : "Enter 1–40 characters on one line.");
          if (ok) {
            tag.marker = v;
            this.save();
          }
        });
      });
      row.addText((t) => {
        t.setPlaceholder("Label").setValue(tag.label);
        t.inputEl.maxLength = MAX_LABEL_LENGTH;
        t.inputEl.setAttr("aria-label", "Label");
        t.onChange((value) => {
          tag.label = value.trim().slice(0, MAX_LABEL_LENGTH) || tag.marker;
          this.save();
        });
      });
      row.addDropdown((d) => {
        for (const c of TAG_COLORS) d.addOption(c, c.charAt(0).toUpperCase() + c.slice(1));
        // Tint each option, and the closed dropdown, with the color it stands for.
        for (const o of Array.from(d.selectEl.options)) o.addClass(`mt-color-${o.value}`);
        d.selectEl.addClass("mt-tinted");
        const tint = (c: string) => {
          d.selectEl.removeClasses(TAG_COLORS.map((x) => `mt-color-${x}`));
          d.selectEl.addClass(`mt-color-${c}`);
        };
        tint(tag.color);
        d.setValue(tag.color).onChange((v) => {
          tag.color = v as TagColor;
          tint(v);
          this.save();
        });
        d.selectEl.setAttr("aria-label", "Color");
      });
      row.addToggle((t) =>
        t.setValue(tag.enabled).onChange((v) => {
          tag.enabled = v;
          this.save();
        }),
      );
      row.addExtraButton((b) =>
        b
          .setIcon("trash")
          .setTooltip("Remove marker")
          .onClick(() => {
            s.tags = s.tags.filter((o) => o !== tag);
            void this.plugin.saveSettings();
            this.display();
          }),
      );
    }

    new Setting(containerEl)
      .setName("Add a marker")
      .setDesc(s.tags.length >= MAX_TAGS ? `You can have up to ${MAX_TAGS} markers.` : "Adds a new marker you can then rename.")
      .addButton((b) =>
        b
          .setButtonText("Add marker")
          .setDisabled(s.tags.length >= MAX_TAGS)
          .onClick(() => {
            let n = 1;
            let marker = "NOTE:";
            while (s.tags.some((t) => t.marker === marker)) marker = `NOTE${++n}:`;
            const id = makeId(marker, new Set(s.tags.map((t) => t.id)));
            s.tags.push({ id, marker, label: marker.replace(/:$/, ""), color: "blue", enabled: true });
            void this.plugin.saveSettings();
            this.display();
          }),
      );

    new Setting(containerEl)
      .setName("Highlight markers in notes")
      .setDesc("Tint each marker with its color inside your notes, in the editor and in Reading view.")
      .addToggle((tg) =>
        tg.setValue(s.highlightInNotes).onChange((v) => {
          s.highlightInNotes = v;
          void this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl).setName("Excluded folders").setHeading();
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "Notes in these folders (and all their subfolders) are never scanned. Paths start at the vault root, so \"CLI\" excludes only the top-level CLI folder. Use this for imported data or generated files.",
    });

    for (const folder of s.excludedFolders) {
      new Setting(containerEl).setName(folder).addExtraButton((b) =>
        b
          .setIcon("trash")
          .setTooltip("Stop excluding this folder")
          .onClick(() => {
            s.excludedFolders = s.excludedFolders.filter((f) => f !== folder);
            void this.plugin.saveSettings();
            this.display();
          }),
      );
    }

    let input: HTMLInputElement;
    const add = () => {
      const f = normalizeFolder(input.value);
      if (!f || s.excludedFolders.includes(f) || s.excludedFolders.length >= MAX_EXCLUDED_FOLDERS) return;
      s.excludedFolders.push(f);
      void this.plugin.saveSettings();
      this.display();
    };
    new Setting(containerEl)
      .setName("Exclude a folder")
      .setDesc("Start typing to pick a folder from your vault.")
      .addText((t) => {
        input = t.inputEl;
        t.setPlaceholder("Folder name or path");
        new FolderSuggest(this.app, t.inputEl);
        t.inputEl.addEventListener("keydown", (e) => {
          if (e.key === "Enter") add();
        });
      })
      .addButton((b) => b.setButtonText("Exclude").onClick(add));

    new Setting(containerEl).setName("Sidebar").setHeading();
    new Setting(containerEl)
      .setName("Default scope")
      .setDesc("What the sidebar shows. You can also switch it from the sidebar itself.")
      .addDropdown((d) =>
        d
          .addOption("project", "Whole project")
          .addOption("page", "This page")
          .setValue(s.scope)
          .onChange((v) => {
            void this.plugin.setScope(v === "page" ? "page" : "project");
          }),
      );
    new Setting(containerEl)
      .setName("Group by")
      .addDropdown((d) =>
        d
          .addOption("file", "File")
          .addOption("tag", "Marker")
          .setValue(s.grouping)
          .onChange((v) => {
            void this.plugin.setGrouping(v === "tag" ? "tag" : "file");
          }),
      );
  }
}

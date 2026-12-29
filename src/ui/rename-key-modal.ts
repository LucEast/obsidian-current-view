import { Modal, Notice, Setting, type ButtonComponent, type TFile } from "obsidian";
import type CurrentViewSettingsPlugin from "../main";
import { DEFAULT_SETTINGS } from "../config/settings";
import { planKeyRename, renameKeyInNotes, type KeyRenamePlan } from "../lib/rename-key";

const MAX_LISTED_NOTES = 100;

const countNotes = (count: number) => `${count} ${count === 1 ? "note" : "notes"}`;

/** Asks for the old frontmatter key and replaces it with the current one in all notes. */
export class RenameKeyModal extends Modal {
  private readonly newKey: string;
  private oldKey: string;
  private plan: KeyRenamePlan = { files: [], conflicts: [] };
  private previewEl!: HTMLElement;
  private renameButton!: ButtonComponent;

  constructor(private readonly plugin: CurrentViewSettingsPlugin) {
    super(plugin.app);
    this.newKey = plugin.settings.customFrontmatterKey.trim();
    const defaultKey = DEFAULT_SETTINGS.customFrontmatterKey;
    this.oldKey = this.newKey.toLowerCase() === defaultKey ? "" : defaultKey;
  }

  onOpen() {
    const { contentEl } = this;
    this.setTitle("Rename key in notes");
    contentEl.createEl("p", {
      text: `Replaces an old frontmatter key with "${this.newKey}". The view modes stay the same.`,
    });

    new Setting(contentEl).setName("Old key").addText((text) =>
      text
        .setPlaceholder("Example: view-mode")
        .setValue(this.oldKey)
        .onChange((value) => {
          this.oldKey = value;
          this.updatePreview();
        })
    );

    this.previewEl = contentEl.createDiv({ cls: "current-view-rename-preview" });
    this.previewEl.setAttribute("aria-live", "polite");
    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: "This cannot be undone. It updates the modification date of the notes, and Obsidian may reformat their frontmatter, for example remove comments.",
    });

    new Setting(contentEl)
      .addButton((button) => button.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((button) => {
        this.renameButton = button.setCta().onClick(() => void this.rename());
      });
    this.updatePreview();
  }

  onClose() {
    this.contentEl.empty();
  }

  private updatePreview() {
    this.plan = planKeyRename(this.app, this.oldKey, this.newKey);
    const { files, conflicts } = this.plan;
    const { previewEl } = this;
    const oldKey = this.oldKey.trim();

    previewEl.empty();
    if (!oldKey) {
      previewEl.createEl("p", { text: "Enter the key your notes use now." });
    } else if (oldKey.toLowerCase() === this.newKey.toLowerCase()) {
      previewEl.createEl("p", { text: "This is already the current key." });
    } else {
      previewEl.createEl("p", {
        text: `${countNotes(files.length)} will be changed from "${oldKey}" to "${this.newKey}".`,
      });
      this.listNotes(files);
      if (conflicts.length > 0) {
        previewEl.createEl("p", {
          text: `${countNotes(conflicts.length)} with both keys will not be changed:`,
        });
        this.listNotes(conflicts);
      }
    }

    this.renameButton
      .setButtonText(files.length > 0 ? `Rename in ${countNotes(files.length)}` : "Rename")
      .setDisabled(files.length === 0);
  }

  private listNotes(files: TFile[]) {
    if (files.length === 0) return;
    const listEl = this.previewEl.createEl("ul");
    files.slice(0, MAX_LISTED_NOTES).forEach(({ path }) => listEl.createEl("li", { text: path }));
    const hidden = files.length - MAX_LISTED_NOTES;
    if (hidden > 0) listEl.createEl("li", { text: `… and ${hidden} more` });
  }

  private async rename() {
    const { files } = this.plan;
    this.renameButton.setDisabled(true).setButtonText("Renaming…");
    const failed = await renameKeyInNotes(this.app, files, this.oldKey, this.newKey);

    let message = `Renamed the key in ${countNotes(files.length - failed.length)}.`;
    if (failed.length > 0) {
      const paths = failed.slice(0, 5).map(({ path }) => path);
      if (failed.length > paths.length) paths.push("…");
      message += `\n${countNotes(failed.length)} could not be changed:\n${paths.join("\n")}`;
    }
    new Notice(message, failed.length > 0 ? 0 : undefined);
    this.close();
  }
}

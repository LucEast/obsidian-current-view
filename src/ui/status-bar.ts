import { Menu, Platform } from "obsidian";
import type CurrentViewSettingsPlugin from "../main";
import { describeMatchWithMode, describeStatus } from "../lib/describe";
import { hasFileLock } from "../lib/rules";
import { MODE_LABELS, VIEW_MODES } from "../lib/view-mode";
import {
  getActiveNote,
  getNoteViewStatus,
  lockNote,
  reapplyRules,
  unlockNote,
} from "../note-actions";

/** Shows the view mode of the active note and the rule behind it. Desktop only. */
export class ViewModeStatusBar {
  private el: HTMLElement | null = null;

  constructor(private plugin: CurrentViewSettingsPlugin) {}

  update() {
    if (!this.plugin.settings.showStatusBar || Platform.isMobile) {
      this.el?.remove();
      this.el = null;
      return;
    }

    this.el ??= this.create();
    const note = getActiveNote(this.plugin);
    this.el.toggleClass("current-view-hidden", !note);
    this.el.setText(note ? describeStatus(getNoteViewStatus(this.plugin, note)) : "");
  }

  private create(): HTMLElement {
    const el = this.plugin.addStatusBarItem();
    el.addClass("mod-clickable", "current-view-status");
    el.setAttribute("aria-label", "View mode and matching rules");
    el.setAttribute("data-tooltip-position", "top");
    el.addEventListener("click", (event) => this.showMenu(event));
    return el;
  }

  private showMenu(event: MouseEvent) {
    const { plugin } = this;
    const note = getActiveNote(plugin);
    if (!note) return;

    const { explanation } = getNoteViewStatus(plugin, note);
    const menu = new Menu();

    if (explanation.matches.length === 0) {
      menu.addItem((item) => item.setTitle("No matching rules").setDisabled(true));
    }
    explanation.matches.forEach((match) => {
      menu.addItem((item) =>
        item
          .setTitle(describeMatchWithMode(match, plugin.settings.customFrontmatterKey))
          .setChecked(match === explanation.winner)
          .setDisabled(true)
      );
    });

    menu.addSeparator();
    VIEW_MODES.forEach((mode) => {
      menu.addItem((item) =>
        item
          .setTitle(`Lock ${MODE_LABELS[mode]}`)
          .setIcon("lock")
          .onClick(() => lockNote(plugin, note, mode))
      );
    });
    if (hasFileLock(plugin.settings, note.file.path)) {
      menu.addItem((item) =>
        item
          .setTitle("Unlock")
          .setIcon("unlock")
          .onClick(() => unlockNote(plugin, note))
      );
    }
    menu.addItem((item) =>
      item
        .setTitle("Re-apply rules")
        .setIcon("refresh-cw")
        .onClick(() => reapplyRules(plugin, note))
    );

    menu.showAtMouseEvent(event);
  }
}

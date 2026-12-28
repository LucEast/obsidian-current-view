import { MarkdownView, Notice, type TFile } from "obsidian";
import type CurrentViewSettingsPlugin from "./main";
import { getDefaultViewMode } from "./lib/default-view-mode";
import type { NoteViewStatus } from "./lib/describe";
import { describeReason } from "./lib/describe";
import { explainViewMode } from "./lib/rules";
import { getLeafViewMode, MODE_LABELS, type ViewMode } from "./lib/view-mode";
import { removeLock, setLock } from "./ui/context-menu";
import { decorateNotebookNavigator } from "./ui/notebook-navigator";

export interface ActiveNote {
  view: MarkdownView;
  file: TFile;
}

export const getActiveNote = (plugin: CurrentViewSettingsPlugin): ActiveNote | null => {
  const view = plugin.app.workspace.getActiveViewOfType(MarkdownView);
  return view?.file ? { view, file: view.file } : null;
};

export const getNoteViewStatus = (
  plugin: CurrentViewSettingsPlugin,
  { view, file }: ActiveNote
): NoteViewStatus => ({
  current: getLeafViewMode(view.leaf.getViewState().state),
  explanation: explainViewMode(plugin.app, plugin.settings, file),
  defaultMode: plugin.settings.ignoreForceViewAll ? null : getDefaultViewMode(plugin.app),
});

export const reapplyRules = (plugin: CurrentViewSettingsPlugin, { view }: ActiveNote) =>
  plugin.applyRules(view.leaf, view);

export const lockNote = async (
  plugin: CurrentViewSettingsPlugin,
  note: ActiveNote,
  mode: ViewMode
) => {
  await setLock(plugin, "file", note.file.path, mode);
  decorateNotebookNavigator(plugin);
  await reapplyRules(plugin, note);

  const { mode: effectiveMode } = explainViewMode(plugin.app, plugin.settings, note.file);
  if (effectiveMode && effectiveMode !== mode) {
    new Notice(
      `The frontmatter of this note sets ${MODE_LABELS[effectiveMode]} and overrides the lock.`
    );
  }
};

export const unlockNote = async (plugin: CurrentViewSettingsPlugin, note: ActiveNote) => {
  await removeLock(plugin, "file", note.file.path);
  decorateNotebookNavigator(plugin);
  await reapplyRules(plugin, note);
};

export const showReason = (plugin: CurrentViewSettingsPlugin, note: ActiveNote) => {
  new Notice(describeReason(getNoteViewStatus(plugin, note)), 8000);
};

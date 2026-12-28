import type CurrentViewSettingsPlugin from "./main";
import { hasFileLock } from "./lib/rules";
import { MODE_LABELS, VIEW_MODES } from "./lib/view-mode";
import {
  getActiveNote,
  lockNote,
  reapplyRules,
  showReason,
  unlockNote,
  type ActiveNote,
} from "./note-actions";

export const registerCommands = (plugin: CurrentViewSettingsPlugin) => {
  const addNoteCommand = (
    id: string,
    name: string,
    run: (note: ActiveNote) => unknown,
    isAvailable: (note: ActiveNote) => boolean = () => true
  ) => {
    plugin.addCommand({
      id,
      name,
      checkCallback: (checking) => {
        const note = getActiveNote(plugin);
        if (!note || !isAvailable(note)) return false;
        if (!checking) void run(note);
        return true;
      },
    });
  };

  VIEW_MODES.forEach((mode) => {
    addNoteCommand(`lock-${mode}`, `Lock current note to ${MODE_LABELS[mode]}`, (note) =>
      lockNote(plugin, note, mode)
    );
  });
  addNoteCommand(
    "remove-lock",
    "Remove lock from current note",
    (note) => unlockNote(plugin, note),
    ({ file }) => hasFileLock(plugin.settings, file.path)
  );
  addNoteCommand("reapply-rules", "Re-apply view mode rules", (note) => reapplyRules(plugin, note));
  addNoteCommand("explain-view-mode", "Explain current view mode", (note) =>
    showReason(plugin, note)
  );
};

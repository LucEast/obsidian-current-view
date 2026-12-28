import { MODE_LABELS, parseRuleMode, type ViewMode } from "./view-mode";
import type { ViewModeExplanation } from "./rules";

type Match = ViewModeExplanation["matches"][number];

export interface NoteViewStatus {
  /** Mode the note is currently shown in. */
  current: ViewMode;
  explanation: ViewModeExplanation;
  /** Obsidian's default mode, or null if the plugin does not enforce it. */
  defaultMode: ViewMode | null;
}

/** Names a rule, e.g. "Folder: Docs". */
export const describeMatch = ({ kind, label }: Match): string => {
  switch (kind) {
    case "frontmatter":
      return "Frontmatter";
    case "file":
      return "File lock";
    case "pattern":
      return `Pattern: ${label}`;
    case "tag":
      return `Tag: ${label}`;
    case "folder":
      return `Folder: ${label}`;
  }
};

/** Names a rule and the mode it sets, e.g. "Folder: Docs → Reading". */
export const describeMatchWithMode = (match: Match, customFrontmatterKey: string): string => {
  const mode = parseRuleMode(match.mode, customFrontmatterKey);
  return `${describeMatch(match)} → ${mode ? MODE_LABELS[mode] : "Default"}`;
};

/** Short text for the status bar. */
export const describeStatus = ({ current, explanation, defaultMode }: NoteViewStatus): string => {
  const { mode, winner } = explanation;
  const label = MODE_LABELS[current];
  if (mode && winner) {
    return mode === current
      ? `${label} · ${describeMatch(winner)}`
      : `${label} · Rule: ${MODE_LABELS[mode]}`;
  }
  if (!defaultMode) return `${label} · No rule`;
  return defaultMode === current
    ? `${label} · Default`
    : `${label} · Default: ${MODE_LABELS[defaultMode]}`;
};

/** Full explanation for a notice. */
export const describeReason = ({ current, explanation, defaultMode }: NoteViewStatus): string => {
  const { mode, winner } = explanation;
  const lines = [`View mode: ${MODE_LABELS[current]}`];
  const expected = mode ?? defaultMode;

  if (mode && winner) {
    lines.push(`Reason: ${describeMatch(winner)} → ${MODE_LABELS[mode]}`);
  } else if (defaultMode) {
    lines.push(`No rule applies. Obsidian default: ${MODE_LABELS[defaultMode]}`);
  } else {
    lines.push("No rule applies.");
  }
  if (expected && expected !== current) {
    lines.push("The note is currently in a different mode, for example because it was switched manually.");
  }
  return lines.join("\n");
};

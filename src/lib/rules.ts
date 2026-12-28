import { parseRuleMode, resolveViewModeDecision, type ViewMode } from "./view-mode";
import type { CurrentViewSettings } from "../config/settings";
import { normalizePath, isPathWithin } from "../config/settings";
import { TFile, App } from "obsidian";

export const getFileTags = (app: App, file: TFile | null): string[] => {
  const cache = file ? app.metadataCache.getFileCache(file) : null;
  const raw = cache?.frontmatter?.["tags"];
  if (!raw) return [];
  const tags = Array.isArray(raw) ? raw : [raw];
  return tags
    .filter((t): t is string => typeof t === "string")
    .map((t) => t.replace(/^#/, "").toLowerCase().trim());
};

// File locks are stored as paths. They must not be interpreted as regex, because
// file names may contain special characters (e.g. "c++.md"). A "*" indicates a regex
// such as "Notes/.*.md".
const isMarkdownPath = (pattern: string): boolean => /^[^*]*[^\\*]\.md$/i.test(pattern.trim());

const parseRegex = (pattern: string): RegExp | null => {
  try {
    return new RegExp(pattern);
  } catch {
    return null;
  }
};

export const isValidFilePattern = (pattern: string): boolean =>
  isMarkdownPath(pattern) || parseRegex(pattern) !== null;

/**
 * Matches files by exact path or by a regex on their name without extension.
 * A regex containing a slash is also tested against the path, with and without extension.
 */
const createFileMatcher = (pattern: string): ((file: TFile) => boolean) => {
  const exactPath = normalizePath(pattern);
  const regex = isMarkdownPath(pattern) ? null : parseRegex(pattern);
  const matchesPath = pattern.includes("/");

  return (file) => {
    if (exactPath === normalizePath(file.path)) return true;
    // View modes only exist for notes, so patterns do not apply to other file types.
    if (!regex || file.extension !== "md") return false;
    if (regex.test(file.basename)) return true;
    return matchesPath && (regex.test(file.path) || regex.test(file.path.slice(0, -3)));
  };
};

export const matchesFilePattern = (pattern: string, file: TFile): boolean =>
  createFileMatcher(pattern)(file);

/** Tells how many of the given files a pattern matches, for display in the settings. */
export const describePatternMatches = (pattern: string, files: TFile[]): string => {
  if (!pattern) return "";
  if (!isValidFilePattern(pattern)) return "invalid regex";
  const count = files.filter(createFileMatcher(pattern)).length;
  return `matches ${count} ${count === 1 ? "file" : "files"}`;
};

export type ViewLockMode = "reading" | "source" | "live";

export type RuleKind = "folder" | "tag" | "pattern" | "file";

export interface MatchedRule {
  kind: RuleKind;
  /** Folder path, tag, regex or file path the rule was defined with. */
  label: string;
  /** Mode as stored in the settings, e.g. "current view: reading" or "default". */
  mode: string;
}

export interface ViewModeExplanation {
  mode: ViewMode | null;
  /** The rule or frontmatter value that decided the mode. */
  winner: MatchedRule | FrontmatterMatch | null;
  /** Everything that applies to the note, highest priority first. */
  matches: Array<MatchedRule | FrontmatterMatch>;
}

export interface FrontmatterMatch {
  kind: "frontmatter";
  label: string;
  mode: string;
}

const collectFolderRules = (settings: CurrentViewSettings, path: string): MatchedRule[] =>
  settings.folderRules
    .filter((rule) => rule.path !== "" && rule.mode && isPathWithin(path, rule.path))
    .sort((a, b) => a.path.length - b.path.length)
    .map(({ path: label, mode }) => ({ kind: "folder", label, mode }));

/** Collects all rules matching a file, lowest priority first. */
export const collectMatchedRules = (
  app: App,
  settings: CurrentViewSettings,
  file: TFile | null
): MatchedRule[] => {
  if (!file) return [];
  const matches = collectFolderRules(settings, file.path);

  const fileTags = getFileTags(app, file);
  for (const { tag, mode } of settings.tagRules) {
    if (!tag || !mode) continue;
    const normalizedTag = tag.replace(/^#/, "").toLowerCase().trim();
    if (fileTags.includes(normalizedTag)) {
      matches.push({ kind: "tag", label: `#${normalizedTag}`, mode });
    }
  }

  for (const { pattern, mode } of settings.filePatterns) {
    if (!pattern || !mode || !matchesFilePattern(pattern, file)) continue;
    const isExactPath = normalizePath(pattern) === normalizePath(file.path);
    matches.push({ kind: isExactPath ? "file" : "pattern", label: pattern, mode });
  }

  return matches;
};

const findWinner = (matches: MatchedRule[], customFrontmatterKey: string): MatchedRule | null =>
  matches.filter(({ mode }) => parseRuleMode(mode, customFrontmatterKey) !== null).pop() ?? null;

/** Resolves the view mode for a file together with the reason for it. */
export const explainViewMode = (
  app: App,
  settings: CurrentViewSettings,
  file: TFile | null
): ViewModeExplanation => {
  const key = settings.customFrontmatterKey;
  const rules = collectMatchedRules(app, settings, file);
  const frontmatterValue: unknown = file
    ? app.metadataCache.getFileCache(file)?.frontmatter?.[key]
    : null;

  const { mode, source } = resolveViewModeDecision({
    matchedRuleModes: rules.map((rule) => rule.mode),
    frontmatterValue,
    customFrontmatterKey: key,
  });

  const matches: ViewModeExplanation["matches"] = [...rules].reverse();
  if (source === "frontmatter") {
    const winner: FrontmatterMatch = { kind: "frontmatter", label: key, mode: `${key}: ${mode}` };
    return { mode, winner, matches: [winner, ...matches] };
  }
  return { mode, winner: source === "rule" ? findWinner(rules, key) : null, matches };
};

/** Returns the effective lock of a file or folder in the format used by the settings. */
export const resolveLockModeForPath = (
  app: App,
  settings: CurrentViewSettings,
  path: string
): string | null => {
  const file = app.vault.getAbstractFileByPath(path);
  if (file instanceof TFile) {
    return explainViewMode(app, settings, file).winner?.mode ?? null;
  }

  const { mode } = resolveViewModeDecision({
    matchedRuleModes: collectFolderRules(settings, path).map((rule) => rule.mode),
    frontmatterValue: null,
    customFrontmatterKey: settings.customFrontmatterKey,
  });
  return mode ? `${settings.customFrontmatterKey}: ${mode}` : null;
};

/** Whether the file itself is locked, as opposed to matching a broader rule. */
export const hasFileLock = (settings: CurrentViewSettings, path: string): boolean =>
  settings.filePatterns.some(
    ({ pattern, mode }) => pattern && mode && normalizePath(pattern) === normalizePath(path)
  );

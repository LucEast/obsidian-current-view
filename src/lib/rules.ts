import { normalizeFrontmatterMode } from "./view-mode";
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
// file names may contain special characters (e.g. "c++.md").
const isMarkdownPath = (pattern: string): boolean => /[^\\]\.md$/i.test(pattern.trim());

const parseRegex = (pattern: string): RegExp | null => {
  try {
    return new RegExp(pattern);
  } catch {
    return null;
  }
};

export const isValidFilePattern = (pattern: string): boolean =>
  isMarkdownPath(pattern) || parseRegex(pattern) !== null;

/** Matches a file by its exact path or by a regex on its name without extension. */
export const matchesFilePattern = (pattern: string, file: TFile): boolean => {
  if (normalizePath(pattern) === normalizePath(file.path)) return true;
  if (isMarkdownPath(pattern)) return false;
  return parseRegex(pattern)?.test(file.basename) ?? false;
};

export type ViewLockMode = "reading" | "source" | "live";

export const collectMatchedRules = (
  app: App,
  settings: CurrentViewSettings,
  file: TFile | null
): string[] => {
  const matchedRuleModes: string[] = [];

  // Folder rules (deepest wins because later entries override earlier ones)
  const matchedFolders = settings.folderRules
    .filter((folderMode) => folderMode.path !== "" && folderMode.mode)
    .filter((folderMode) =>
      file ? isPathWithin(normalizePath(file.path), normalizePath(folderMode.path)) : false
    )
    .sort((a, b) => a.path.length - b.path.length);

  for (const { mode } of matchedFolders) {
    matchedRuleModes.push(mode);
  }

  // Tag rules
  const fileTags = getFileTags(app, file);
  for (const { tag, mode } of settings.tagRules) {
    if (!tag || !mode) continue;
    const normalizedTag = tag.replace(/^#/, "").toLowerCase().trim();
    if (fileTags.includes(normalizedTag)) {
      matchedRuleModes.push(mode);
    }
  }

  // File patterns (exact path or basename regex)
  for (const { pattern, mode } of settings.filePatterns) {
    if (!pattern || !mode) continue;
    if (!file) continue;
    if (!matchesFilePattern(pattern, file)) continue;
    matchedRuleModes.push(mode);
  }

  return matchedRuleModes;
};

export const resolveFrontmatterMode = (
  app: App,
  file: TFile | null,
  customKey: string
): string | null => {
  const cache = file ? app.metadataCache.getFileCache(file) : null;
  const fmValue = cache?.frontmatter?.[customKey];
  const normalized = normalizeFrontmatterMode(fmValue);
  return normalized ? `${customKey}: ${normalized}` : null;
};

export const resolveLockModeForPath = (
  app: App,
  settings: CurrentViewSettings,
  path: string
): string | null => {
  const normalizedPath = normalizePath(path);
  const file = app.vault.getAbstractFileByPath(path);

  if (file instanceof TFile) {
    const fmMode = resolveFrontmatterMode(app, file, settings.customFrontmatterKey);
    if (fmMode) return fmMode;
  }

  const fileRule = settings.filePatterns.find(
    (r) => normalizePath(r.pattern) === normalizedPath && r.mode
  );
  if (fileRule) return fileRule.mode;

  if (file instanceof TFile) {
    const fileTags = getFileTags(app, file);
    for (const { tag, mode } of settings.tagRules) {
      if (!tag || !mode) continue;
      const normalizedTag = tag.replace(/^#/, "").toLowerCase().trim();
      if (fileTags.includes(normalizedTag)) return mode;
    }
  }

  const folderRule = settings.folderRules
    .filter((r) => r.path && r.mode && isPathWithin(normalizedPath, r.path))
    .sort((a, b) => a.path.length - b.path.length)
    .pop();
  if (folderRule) return folderRule.mode;

  return null;
};

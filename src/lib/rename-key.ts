import type { App, TFile } from "obsidian";
import { findFrontmatterKey, normalizeFrontmatterMode } from "./view-mode";

type Frontmatter = Record<string, unknown>;

export interface KeyRenamePlan {
  /** Notes whose key can be renamed. */
  files: TFile[];
  /** Notes that already have the new key, too. They are not changed. */
  conflicts: TFile[];
}

const isSameKey = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Name of the old key in the frontmatter. Other uses of the key, without a view mode, are ignored. */
const findOldKey = (frontmatter: Frontmatter | null | undefined, oldKey: string): string | null => {
  const name = findFrontmatterKey(frontmatter, oldKey);
  return name !== null && normalizeFrontmatterMode(frontmatter?.[name]) ? name : null;
};

/** Finds the notes that set their view mode with the old key. */
export const planKeyRename = (app: App, oldKey: string, newKey: string): KeyRenamePlan => {
  const plan: KeyRenamePlan = { files: [], conflicts: [] };
  if (!oldKey.trim() || isSameKey(oldKey, newKey)) return plan;

  for (const file of app.vault.getMarkdownFiles()) {
    const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
    if (findOldKey(frontmatter, oldKey) === null) continue;
    const hasNewKey = findFrontmatterKey(frontmatter, newKey) !== null;
    (hasNewKey ? plan.conflicts : plan.files).push(file);
  }
  return plan;
};

/** Renames the key in place and keeps the order of the properties. */
export const renameFrontmatterKey = (frontmatter: Frontmatter, oldKey: string, newKey: string) => {
  const name = findOldKey(frontmatter, oldKey);
  if (name === null || findFrontmatterKey(frontmatter, newKey) !== null) {
    // Obsidian does not write the note if the callback throws.
    throw new Error("The frontmatter was changed in the meantime.");
  }
  const entries = Object.entries(frontmatter);
  entries.forEach(([key]) => delete frontmatter[key]);
  entries.forEach(([key, value]) => {
    frontmatter[key === name ? newKey.trim() : key] = value;
  });
};

/** Renames the key in the given notes. Returns the notes that could not be changed. */
export const renameKeyInNotes = async (
  app: App,
  files: TFile[],
  oldKey: string,
  newKey: string
): Promise<TFile[]> => {
  const failed: TFile[] = [];
  for (const file of files) {
    try {
      await app.fileManager.processFrontMatter(file, (frontmatter: Frontmatter) =>
        renameFrontmatterKey(frontmatter, oldKey, newKey)
      );
    } catch (error) {
      console.error(`Current View: could not rename the key in ${file.path}`, error);
      failed.push(file);
    }
  }
  return failed;
};

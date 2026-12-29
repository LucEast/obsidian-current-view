export type ViewMode = "reading" | "source" | "live";

export type ModeSource = "rule" | "frontmatter";

export const VIEW_MODES: ViewMode[] = ["reading", "live", "source"];

const isValidMode = (value: string | null | undefined): value is ViewMode => {
  return !!value && (VIEW_MODES as string[]).includes(value);
};

export const normalizeFrontmatterMode = (value: unknown): ViewMode | null => {
  if (typeof value !== "string") return null;
  return isValidMode(value.trim()) ? (value.trim() as ViewMode) : null;
};

/**
 * Reads the mode of a rule, e.g. "current view: reading". The key in front of it is the
 * frontmatter key from when the rule was saved. It is ignored, so that rules still work
 * after the key was changed.
 */
export const parseRuleMode = (rawMode: string | null | undefined): ViewMode | null => {
  const value = rawMode?.slice(rawMode.lastIndexOf(":") + 1).trim();
  return isValidMode(value) ? value : null;
};

/** Finds a key in the frontmatter. An exact match wins over a different case. */
export const findFrontmatterKey = (
  frontmatter: Record<string, unknown> | null | undefined,
  key: string
): string | null => {
  const names = Object.keys(frontmatter ?? {});
  if (names.includes(key)) return key;
  const normalizedKey = key.trim().toLowerCase();
  return names.find((name) => name.trim().toLowerCase() === normalizedKey) ?? null;
};

/** Reads the view mode key from the frontmatter. */
export const getFrontmatterValue = (
  frontmatter: Record<string, unknown> | null | undefined,
  key: string
): unknown => {
  const name = findFrontmatterKey(frontmatter, key);
  return name === null ? null : frontmatter?.[name];
};

export const resolveViewModeDecision = ({
  matchedRuleModes,
  frontmatterValue,
}: {
  matchedRuleModes: Array<string>;
  frontmatterValue: unknown;
}): { mode: ViewMode | null; source: ModeSource | null } => {
  const normalizedFrontmatter = normalizeFrontmatterMode(frontmatterValue);
  if (normalizedFrontmatter) {
    return { mode: normalizedFrontmatter, source: "frontmatter" };
  }

  let resolvedMode: ViewMode | null = null;
  let source: ModeSource | null = null;

  for (const ruleMode of matchedRuleModes) {
    const parsed = parseRuleMode(ruleMode);
    if (parsed !== null) {
      resolvedMode = parsed;
      source = "rule";
      continue;
    }

    if (typeof ruleMode === "string" && ruleMode.trim().startsWith("default")) {
      resolvedMode = null;
      source = null;
    }
  }

  if (resolvedMode) {
    return { mode: resolvedMode, source };
  }

  return { mode: null, source: null };
};

export type LeafViewState = { mode?: unknown; source?: unknown };

export const MODE_LABELS: Record<ViewMode, string> = {
  reading: "Reading",
  live: "Live Preview",
  source: "Source",
};

/** Maps Obsidian's view state (`mode` and `source`) to a view mode. */
export const getLeafViewMode = (state: LeafViewState | undefined): ViewMode => {
  if (state?.mode === "preview") return "reading";
  return state?.source === true ? "source" : "live";
};

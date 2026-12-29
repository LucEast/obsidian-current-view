import {
  getFileTags,
  collectMatchedRules,
  describePatternMatches,
  explainViewMode,
  isValidFilePattern,
  matchesFilePattern,
  resolveLockModeForPath,
} from "../src/lib/rules";
import { App, TFile } from "obsidian";
import type { CurrentViewSettings } from "../src/config/settings";

const key = "current view";

const makeSettings = (
  overrides: Partial<CurrentViewSettings> = {}
): CurrentViewSettings => ({
  debounceTimeout: 0,
  customFrontmatterKey: key,
  ignoreAlreadyOpen: false,
  ignoreForceViewAll: false,
  folderRules: [],
  explicitFileRules: [],
  filePatterns: [],
  tagRules: [],
  showExplorerIcons: false,
  showLockNotifications: false,
  ...overrides,
});

const makeApp = (frontmatterOrTags: Record<string, unknown> | unknown): App => {
  const app = new App();
  const frontmatter =
    frontmatterOrTags && typeof frontmatterOrTags === "object" && !Array.isArray(frontmatterOrTags)
      ? (frontmatterOrTags as Record<string, unknown>)
      : { tags: frontmatterOrTags };

  app.metadataCache = {
    getFileCache: () => ({ frontmatter }),
  };
  return app;
};

describe("getFileTags", () => {
  test("returns empty array when file is null", () => {
    const app = new App();
    expect(getFileTags(app, null)).toEqual([]);
  });

  test("returns empty array when no tags in frontmatter", () => {
    const app = new App();
    const file = new TFile("note.md");
    expect(getFileTags(app, file)).toEqual([]);
  });

  test("handles tags as a string", () => {
    const app = makeApp("sent");
    const file = new TFile("note.md");
    expect(getFileTags(app, file)).toEqual(["sent"]);
  });

  test("handles tags as an array", () => {
    const app = makeApp(["sent", "published"]);
    const file = new TFile("note.md");
    expect(getFileTags(app, file)).toEqual(["sent", "published"]);
  });

  test("strips leading # from tags", () => {
    const app = makeApp(["#sent", "#Published"]);
    const file = new TFile("note.md");
    expect(getFileTags(app, file)).toEqual(["sent", "published"]);
  });

  test("normalizes tags to lowercase", () => {
    const app = makeApp(["Sent", "PUBLISHED"]);
    const file = new TFile("note.md");
    expect(getFileTags(app, file)).toEqual(["sent", "published"]);
  });

  test("ignores non-string tag entries", () => {
    const app = makeApp(["sent", 42, null]);
    const file = new TFile("note.md");
    expect(getFileTags(app, file)).toEqual(["sent"]);
  });
});

describe("collectMatchedRules – tag rules", () => {
  test("matches when file has the tag", () => {
    const app = makeApp(["sent"]);
    const file = new TFile("archive/note.md");
    const settings = makeSettings({
      tagRules: [{ tag: "sent", mode: `${key}: reading` }],
    });

    const result = collectMatchedRules(app, settings, file).map((rule) => rule.mode);
    expect(result).toEqual([`${key}: reading`]);
  });

  test("does not match when file lacks the tag", () => {
    const app = makeApp(["draft"]);
    const file = new TFile("note.md");
    const settings = makeSettings({
      tagRules: [{ tag: "sent", mode: `${key}: reading` }],
    });

    const result = collectMatchedRules(app, settings, file).map((rule) => rule.mode);
    expect(result).toEqual([]);
  });

  test("normalizes # prefix in rule tag", () => {
    const app = makeApp(["sent"]);
    const file = new TFile("note.md");
    const settings = makeSettings({
      tagRules: [{ tag: "#sent", mode: `${key}: reading` }],
    });

    const result = collectMatchedRules(app, settings, file).map((rule) => rule.mode);
    expect(result).toEqual([`${key}: reading`]);
  });

  test("skips tag rules with empty tag or mode", () => {
    const app = makeApp(["sent"]);
    const file = new TFile("note.md");
    const settings = makeSettings({
      tagRules: [{ tag: "", mode: `${key}: reading` }, { tag: "sent", mode: "" }],
    });

    const result = collectMatchedRules(app, settings, file).map((rule) => rule.mode);
    expect(result).toEqual([]);
  });

  test("tag rule priority: file patterns override tag rules", () => {
    const app = makeApp(["sent"]);
    const file = new TFile("note.md");
    const settings = makeSettings({
      tagRules: [{ tag: "sent", mode: `${key}: reading` }],
      filePatterns: [{ pattern: "note.md", mode: `${key}: source` }],
    });

    const result = collectMatchedRules(app, settings, file).map((rule) => rule.mode);
    // file pattern is pushed last → last wins in resolveViewModeDecision
    expect(result).toEqual([`${key}: reading`, `${key}: source`]);
  });

  test("tag rules override folder rules", () => {
    const app = makeApp(["sent"]);
    const file = new TFile("docs/note.md");
    const settings = makeSettings({
      folderRules: [{ path: "docs", mode: `${key}: live` }],
      tagRules: [{ tag: "sent", mode: `${key}: reading` }],
    });

    const result = collectMatchedRules(app, settings, file).map((rule) => rule.mode);
    // folder rule first, tag rule second → tag rule wins
    expect(result).toEqual([`${key}: live`, `${key}: reading`]);
  });
});

describe("matchesFilePattern", () => {
  test.each([
    ["^2024-", "daily/2024-01-15.md", true],
    [" - All$", "Tasks - All.md", true],
    ["^\\d{4}-\\d{2}-\\d{2}$", "2024-01-15.md", true],
    ["^2024-", "2023-01-15.md", false],
    ["code/c++.md", "Code/C++.md", true],
    ["c++.md", "note.md", false],
    ["a.md", "a-md-notes.md", false],
    ["[draft", "[draft.md", false],
    // Examples from the README
    ["^Notes/draft", "Notes/draft-1.md", true],
    ["^Notes/draft", "Archive/Notes/draft-1.md", false],
    ["Notes/todo.md", "notes/Todo.md", true],
    ["^draft", "Draft.md", false],
    // Patterns with a slash are also matched against the path
    ["Notes/regex-live.*", "Notes/regex-live-1.md", true],
    ["Notes/regex-read.*", "Notes/regex-live-1.md", false],
    ["Notes/regex-live.*", "Other/regex-live-1.md", false],
    ["^Notes/[^/]+$", "Notes/a.md", true],
    ["^Notes/[^/]+$", "Notes/sub/a.md", false],
    ["^Notes/.*\\.md$", "Notes/a.md", true],
    ["Notes/.*.md", "Notes/a.md", true],
    ["Notes", "Notes/a.md", false],
    ["Notes/.*", "Notes/image.png", false],
  ])("%s on %s is %s", (pattern, path, expected) => {
    expect(matchesFilePattern(pattern, new TFile(path))).toBe(expected);
  });
});

describe("describePatternMatches", () => {
  const files = ["Notes/regex-live-1.md", "Notes/regex-live-2.md", "Notes/c++.md", "other.md"].map(
    (path) => new TFile(path)
  );

  test.each([
    ["Notes/regex-live.*", "matches 2 files"],
    ["^other$", "matches 1 file"],
    ["notes/c++.md", "matches 1 file"],
    ["^nothing", "matches 0 files"],
    ["[draft", "invalid regex"],
    ["", ""],
  ])("%s: %s", (pattern, expected) => {
    expect(describePatternMatches(pattern, files)).toBe(expected);
  });
});

describe("isValidFilePattern", () => {
  test.each([
    ["^2024-", true],
    ["c++.md", true],
    ["", true],
    ["[draft", false],
  ])("%s is %s", (pattern, expected) => {
    expect(isValidFilePattern(pattern)).toBe(expected);
  });
});

describe("explainViewMode", () => {
  const file = new TFile("docs/drafts/note.md");
  const settings = makeSettings({
    folderRules: [
      { path: "docs/drafts", mode: `${key}: live` },
      { path: "docs", mode: `${key}: reading` },
    ],
    tagRules: [
      { tag: "a", mode: `${key}: reading` },
      { tag: "#B", mode: `${key}: source` },
    ],
    filePatterns: [
      { pattern: "^note$", mode: `${key}: live` },
      { pattern: "docs/drafts/note.md", mode: `${key}: reading` },
    ],
  });
  const explain = (overrides: Partial<CurrentViewSettings>, frontmatter = {}) =>
    explainViewMode(makeApp(frontmatter), { ...settings, ...overrides }, file);

  test("lists all matches, highest priority first", () => {
    const { mode, winner, matches } = explain({}, { [key]: "source", tags: ["a", "b"] });
    expect(mode).toBe("source");
    expect(winner).toBe(matches[0]);
    expect(matches.map(({ kind, label }) => `${kind} ${label}`)).toEqual([
      "frontmatter current view",
      "file docs/drafts/note.md",
      "pattern ^note$",
      "tag #b",
      "tag #a",
      "folder docs/drafts",
      "folder docs",
    ]);
  });

  test("names the winner for each rule type", () => {
    const tags = { tags: ["a", "b"] };
    expect(explain({}, tags).winner).toMatchObject({ kind: "file" });
    const noFile = { filePatterns: settings.filePatterns.slice(0, 1) };
    expect(explain(noFile, tags).winner).toMatchObject({ kind: "pattern", label: "^note$" });
    expect(explain({ filePatterns: [] }, tags).winner).toMatchObject({ kind: "tag", label: "#b" });
    expect(explain({ filePatterns: [] }).winner).toMatchObject({ label: "docs/drafts" });
  });

  test("a default rule leaves no winner", () => {
    const filePatterns = [{ pattern: "^note$", mode: "default" }];
    expect(explain({ filePatterns })).toMatchObject({ mode: null, winner: null });
  });
});

describe("resolveLockModeForPath", () => {
  test("frontmatter overrides file, tag, and folder rules for files", () => {
    const file = new TFile("templates/index.md");
    const app = makeApp({ [key]: "reading", tags: ["template"] });
    app.vault.getAbstractFileByPath = () => file;
    const settings = makeSettings({
      folderRules: [{ path: "templates", mode: `${key}: source` }],
      tagRules: [{ tag: "template", mode: `${key}: live` }],
      filePatterns: [{ pattern: "templates/index.md", mode: `${key}: source` }],
    });

    expect(resolveLockModeForPath(app, settings, file.path)).toBe("reading");
  });

  test.each([
    ["regex patterns", { filePatterns: [{ pattern: "^note", mode: `${key}: source` }] }],
    [
      "the last matching tag",
      {
        tagRules: [
          { tag: "a", mode: `${key}: reading` },
          { tag: "b", mode: `${key}: source` },
        ],
      },
    ],
  ])("agrees with the applied mode for %s", (_name, overrides) => {
    const file = new TFile("note.md");
    const app = makeApp(["a", "b"]);
    app.vault.getAbstractFileByPath = () => file;
    expect(resolveLockModeForPath(app, makeSettings(overrides), file.path)).toBe("source");
  });

  test("uses the deepest rule for folders", () => {
    const settings = makeSettings({
      folderRules: [
        { path: "docs/drafts", mode: `${key}: live` },
        { path: "docs", mode: `${key}: reading` },
      ],
    });
    const app = new App();
    expect(resolveLockModeForPath(app, settings, "docs/drafts/old")).toBe("live");
    expect(resolveLockModeForPath(app, settings, "docs")).toBe("reading");
    expect(resolveLockModeForPath(app, settings, "other")).toBeNull();
  });

  test("keeps rules and locks after the frontmatter key was changed", () => {
    const file = new TFile("docs/note.md");
    const app = makeApp({ tags: [] });
    const settings = makeSettings({
      customFrontmatterKey: "reading mode",
      folderRules: [{ path: "docs", mode: `${key}: source` }],
      filePatterns: [{ pattern: "docs/note.md", mode: `${key}: live` }],
    });
    app.vault.getAbstractFileByPath = (path: string) => (path === file.path ? file : null);

    expect(explainViewMode(app, settings, file).mode).toBe("live");
    expect(resolveLockModeForPath(app, settings, file.path)).toBe("live");
    expect(resolveLockModeForPath(app, settings, "docs")).toBe("source");
  });

  test("reads the frontmatter key in a different case", () => {
    const file = new TFile("note.md");
    const { mode, winner } = explainViewMode(makeApp({ "Current View": "live" }), makeSettings(), file);
    expect(mode).toBe("live");
    expect(winner?.kind).toBe("frontmatter");
  });
});

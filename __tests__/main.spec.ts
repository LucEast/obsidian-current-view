import { notices, restoreEnvironment, setupPlugin, stubEnvironment } from "./helpers/plugin";

vi.mock("../src/ui/notebook-navigator", () => ({
  initNotebookNavigatorIntegration: () => undefined,
  destroyNotebookNavigatorIntegration: () => undefined,
  decorateNotebookNavigator: () => undefined,
}));

const key = "current view";

beforeEach(stubEnvironment);
afterEach(restoreEnvironment);

describe("file patterns", () => {
  test.each(["c++.md", "[draft"])(
    "pattern %s does not break rules for other notes",
    async (pattern) => {
      const { createLeaf, open } = await setupPlugin({
        folderRules: [{ path: "docs", mode: `${key}: reading` }],
        filePatterns: [{ pattern, mode: `${key}: source` }],
      });
      const leaf = createLeaf("docs/note.md");

      await open(leaf);

      expect(leaf.getViewState().state?.mode).toBe("preview");
    }
  );
});

describe("frontmatter change notification", () => {
  const readingDocs = {
    folderRules: [{ path: "docs", mode: `${key}: reading` }],
    frontmatterChangeReload: "notify" as const,
  };

  test("is shown once per visit while unrelated frontmatter changes", async () => {
    const { createLeaf, open, switchTo, edit } = await setupPlugin(readingDocs);
    const leaf = createLeaf("docs/note.md");
    await open(leaf);
    await switchTo(leaf, "source");

    await edit(leaf, { updated: 1 });
    expect(notices()).toHaveLength(1);

    vi.advanceTimersByTime(10_000);
    await edit(leaf, { updated: 2 });
    expect(notices()).toHaveLength(1);
  });

  test("is shown again when the view mode key changes", async () => {
    const { createLeaf, open, switchTo, edit } = await setupPlugin(readingDocs);
    const leaf = createLeaf("docs/note.md");
    await open(leaf);
    await switchTo(leaf, "source");
    await edit(leaf, { updated: 1 });

    await edit(leaf, { [key]: "source" });

    expect(notices()).toHaveLength(2);
    expect(notices()[0].hidden).toBe(true);
    expect(notices()[1].hidden).toBe(false);
  });

  test("notices key changes made while the view mode already matched", async () => {
    const { createLeaf, open, switchTo, edit } = await setupPlugin(readingDocs);
    const leaf = createLeaf("docs/note.md");
    await open(leaf);
    await switchTo(leaf, "source");
    await edit(leaf, { [key]: "source" });
    await edit(leaf, { [key]: "live" });
    const before = notices().length;

    await edit(leaf, { [key]: "source" });

    expect(notices()).toHaveLength(before + 1);
  });

  test("is shown again after visiting another note", async () => {
    const { createLeaf, open, switchTo, edit } = await setupPlugin(readingDocs);
    const leaf = createLeaf("docs/note.md");
    await open(leaf);
    await switchTo(leaf, "source");
    await edit(leaf, { updated: 1 });
    vi.advanceTimersByTime(10_000);

    await open(createLeaf("other.md"));
    await open(leaf);
    await switchTo(leaf, "source");
    await edit(leaf, { updated: 2 });

    expect(notices()).toHaveLength(2);
  });
});

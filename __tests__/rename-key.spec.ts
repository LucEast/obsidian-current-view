import { App, TFile } from "obsidian";
import { planKeyRename, renameFrontmatterKey, renameKeyInNotes } from "../src/lib/rename-key";

const setup = (notes: Record<string, Record<string, unknown> | undefined>) => {
  const app = new App();
  const files = Object.keys(notes).map((path) => new TFile(path));
  Object.assign(app.vault, { getMarkdownFiles: () => files });
  app.metadataCache.getFileCache = (file: TFile) => ({ frontmatter: notes[file.path] });
  const processFrontMatter = vi.fn(
    async (file: TFile, change: (frontmatter: Record<string, unknown>) => void) => {
      const copy = { ...notes[file.path] };
      change(copy);
      notes[file.path] = copy;
    }
  );
  Object.assign(app, { fileManager: { processFrontMatter } });
  return { app, files, notes };
};

const paths = (files: TFile[]) => files.map(({ path }) => path);

describe("planKeyRename", () => {
  const notes = {
    "a.md": { "current view": "reading" },
    "b.md": { "Current View": "live" },
    "both.md": { "current view": "live", View: "source" },
    "other-use.md": { "current view": "Berlin" },
    "none.md": undefined,
  };

  test("finds notes with the old key and reports conflicts", () => {
    const plan = planKeyRename(setup(notes).app, "current view", "view");
    expect(paths(plan.files)).toEqual(["a.md", "b.md"]);
    expect(paths(plan.conflicts)).toEqual(["both.md"]);
  });

  test.each(["", "  ", "View"])("finds nothing for the old key '%s'", (oldKey) => {
    expect(planKeyRename(setup(notes).app, oldKey, "view")).toEqual({ files: [], conflicts: [] });
  });
});

describe("renameFrontmatterKey", () => {
  test("keeps the value and the order of the properties", () => {
    const frontmatter = { title: "x", "Current View": "live", tags: ["a"] };
    renameFrontmatterKey(frontmatter, "current view", "view");
    expect(Object.entries(frontmatter)).toEqual([["title", "x"], ["view", "live"], ["tags", ["a"]]]);
  });

  test("does not overwrite an existing key", () => {
    const frontmatter = { "current view": "live", view: "source" };
    expect(() => renameFrontmatterKey(frontmatter, "current view", "view")).toThrow();
    expect(frontmatter).toEqual({ "current view": "live", view: "source" });
  });
});

test("renameKeyInNotes continues after a note that cannot be changed", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { app, files, notes } = setup({
    "a.md": { "current view": "reading" },
    "changed.md": { title: "x" },
    "b.md": { "current view": "live" },
  });
  const failed = await renameKeyInNotes(app, files, "current view", "view");
  expect(paths(failed)).toEqual(["changed.md"]);
  expect(notes).toEqual({ "a.md": { view: "reading" }, "changed.md": { title: "x" }, "b.md": { view: "live" } });
  expect(error).toHaveBeenCalledTimes(1);
  error.mockRestore();
});

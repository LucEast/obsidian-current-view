import { App, MarkdownView, Notice, TFile, WorkspaceLeaf } from "obsidian";
import CurrentViewSettingsPlugin from "../src/main";
import type { CurrentViewSettings } from "../src/config/settings";

vi.mock("../src/ui/notebook-navigator", () => ({
  initNotebookNavigatorIntegration: () => undefined,
  destroyNotebookNavigatorIntegration: () => undefined,
  decorateNotebookNavigator: () => undefined,
}));

const key = "current view";
type Handler = (...args: unknown[]) => unknown;
type MockNotice = { hidden: boolean };

const notices = () => (Notice as unknown as { instances: MockNotice[] }).instances;

const setup = async (settings: Partial<CurrentViewSettings>) => {
  const handlers: Record<string, Handler[]> = {};
  const on = (name: string, handler: Handler) => {
    (handlers[name] ??= []).push(handler);
    return {};
  };
  const emit = async (name: string, ...args: unknown[]) => {
    for (const handler of handlers[name] ?? []) await handler(...args);
  };

  const frontmatter: Record<string, Record<string, unknown>> = {};
  let activeLeaf: WorkspaceLeaf | null = null;

  const app = {
    vault: { on, getConfig: () => undefined, getAbstractFileByPath: () => null },
    metadataCache: {
      on,
      getFileCache: (file: TFile) => ({ frontmatter: frontmatter[file.path] }),
    },
    workspace: {
      on,
      offref: () => undefined,
      iterateAllLeaves: () => undefined,
      getLeavesOfType: () => [],
      getActiveViewOfType: () => activeLeaf?.view ?? null,
    },
  } as unknown as App;

  const plugin = new CurrentViewSettingsPlugin(app, {} as never);
  plugin.loadData = async () => ({ debounceTimeout: 0, ...settings });
  await plugin.onload();

  const createLeaf = (path: string) => {
    const View = MarkdownView as unknown as new (file: TFile) => MarkdownView;
    const Leaf = WorkspaceLeaf as unknown as new (view: MarkdownView) => WorkspaceLeaf;
    const File = TFile as unknown as new (path: string) => TFile;
    const view = new View(new File(path));
    const leaf = new Leaf(view);
    (view as { leaf: WorkspaceLeaf }).leaf = leaf;
    return leaf;
  };

  return {
    createLeaf,
    open: async (leaf: WorkspaceLeaf) => {
      activeLeaf = leaf;
      await emit("active-leaf-change", leaf);
      await emit("file-open", (leaf.view as MarkdownView).file);
    },
    edit: async (leaf: WorkspaceLeaf, changes: Record<string, unknown>) => {
      const file = (leaf.view as MarkdownView).file as TFile;
      frontmatter[file.path] = { ...frontmatter[file.path], ...changes };
      await emit("changed", file);
    },
    switchTo: (leaf: WorkspaceLeaf, mode: "preview" | "source") =>
      leaf.setViewState({ type: "markdown", state: { mode, source: false } }),
  };
};

beforeEach(() => {
  vi.useFakeTimers();
  notices().length = 0;
  const createEl = () => ({ addEventListener: () => undefined });
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("activeDocument", { createDocumentFragment: () => ({ createEl }) });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("file patterns", () => {
  test.each(["c++.md", "[draft"])(
    "pattern %s does not break rules for other notes",
    async (pattern) => {
      const { createLeaf, open } = await setup({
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
    const { createLeaf, open, switchTo, edit } = await setup(readingDocs);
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
    const { createLeaf, open, switchTo, edit } = await setup(readingDocs);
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
    const { createLeaf, open, switchTo, edit } = await setup(readingDocs);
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
    const { createLeaf, open, switchTo, edit } = await setup(readingDocs);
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

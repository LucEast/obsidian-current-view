import { Menu, Platform } from "obsidian";
import { notices, restoreEnvironment, setupPlugin, stubEnvironment } from "./helpers/plugin";

vi.mock("../src/ui/notebook-navigator", () => ({
  initNotebookNavigatorIntegration: () => undefined,
  destroyNotebookNavigatorIntegration: () => undefined,
  decorateNotebookNavigator: () => undefined,
}));

const key = "current view";

beforeEach(stubEnvironment);
afterEach(restoreEnvironment);

const inDocs = { folderRules: [{ path: "docs", mode: `${key}: reading` }] };
type MockMenu = { items: { title: string; checked: boolean; callback: () => unknown }[] };
const lastMenu = () => (Menu as unknown as { last: MockMenu }).last;

describe("commands", () => {
  test("are only available for an open note", async () => {
    const { createLeaf, open, isCommandAvailable } = await setupPlugin({});
    expect(isCommandAvailable("lock-reading")).toBe(false);
    expect(isCommandAvailable("explain-view-mode")).toBe(false);

    await open(createLeaf("note.md"));

    expect(isCommandAvailable("lock-reading")).toBe(true);
    expect(isCommandAvailable("explain-view-mode")).toBe(true);
    expect(isCommandAvailable("remove-lock")).toBe(false);
  });

  test("lock and unlock the note and switch its mode right away", async () => {
    const { plugin, createLeaf, open, runCommand, isCommandAvailable, modeOf } =
      await setupPlugin(inDocs);
    const leaf = createLeaf("docs/c++.md");
    await open(leaf);

    await runCommand("lock-source");
    expect(modeOf(leaf)).toBe("source");
    expect(plugin.settings.filePatterns).toContainEqual({
      pattern: "docs/c++.md",
      mode: `${key}: source`,
    });

    expect(isCommandAvailable("remove-lock")).toBe(true);
    await runCommand("remove-lock");
    expect(modeOf(leaf)).toBe("reading");
    expect(isCommandAvailable("remove-lock")).toBe(false);
  });

  test("tell the user when frontmatter overrides a new lock", async () => {
    const { createLeaf, open, edit, runCommand, modeOf } = await setupPlugin({
      frontmatterChangeReload: "off",
      showLockNotifications: false,
    });
    const leaf = createLeaf("note.md");
    await edit(leaf, { [key]: "reading" });
    await open(leaf);

    await runCommand("lock-source");

    expect(modeOf(leaf)).toBe("reading");
    expect(notices()).toHaveLength(1);
    expect(notices()[0].message).toContain("sets Reading and overrides the lock");
  });

  test("re-apply rules even if already opened files are ignored", async () => {
    const { createLeaf, open, switchTo, runCommand, modeOf } = await setupPlugin({
      ...inDocs,
      ignoreAlreadyOpen: true,
    });
    const leaf = createLeaf("docs/note.md");
    await open(leaf);
    await switchTo(leaf, "source");

    await runCommand("reapply-rules");

    expect(modeOf(leaf)).toBe("reading");
  });

  test("explain the current mode", async () => {
    const { createLeaf, open, runCommand } = await setupPlugin(inDocs);
    await open(createLeaf("docs/note.md"));

    await runCommand("explain-view-mode");

    expect(notices()[0].message).toBe("View mode: Reading\nReason: Folder: docs → Reading");
  });
});

describe("status bar", () => {
  afterEach(() => {
    Platform.isMobile = false;
  });

  test("is hidden by default and on mobile", async () => {
    expect((await setupPlugin({})).statusBar.exists).toBe(false);
    Platform.isMobile = true;
    expect((await setupPlugin({ showStatusBar: true })).statusBar.exists).toBe(false);
  });

  test("can be toggled in the settings", async () => {
    const { plugin, statusBar } = await setupPlugin({});
    plugin.settings.showStatusBar = true;
    await plugin.saveSettings();
    expect(statusBar.exists).toBe(true);
    plugin.settings.showStatusBar = false;
    await plugin.saveSettings();
    expect(statusBar.exists).toBe(false);
  });

  test("follows the active note and manual changes", async () => {
    const { createLeaf, open, switchTo, statusBar } = await setupPlugin({
      ...inDocs,
      showStatusBar: true,
    });
    expect(statusBar.classes.has("current-view-hidden")).toBe(true);

    const leaf = createLeaf("docs/note.md");
    await open(leaf);
    expect(statusBar.text).toBe("Reading · Folder: docs");
    expect(statusBar.classes.has("current-view-hidden")).toBe(false);

    await switchTo(leaf, "source");
    expect(statusBar.text).toBe("Live Preview · Rule: Reading");
  });

  test("menu lists matching rules, marks the winner and can lock the note", async () => {
    const { createLeaf, open, statusBar, modeOf } = await setupPlugin({
      ...inDocs,
      filePatterns: [{ pattern: "^note", mode: `${key}: live` }],
      showStatusBar: true,
    });
    const leaf = createLeaf("docs/note.md");
    await open(leaf);

    statusBar.click();

    const { items } = lastMenu();
    expect(items.map(({ title, checked }) => [title, checked])).toEqual([
      ["Pattern: ^note → Live Preview", true],
      ["Folder: docs → Reading", false],
      ["Lock Reading", false],
      ["Lock Live Preview", false],
      ["Lock Source", false],
      ["Re-apply rules", false],
    ]);

    await items[4].callback();
    expect(modeOf(leaf)).toBe("source");
    expect(statusBar.text).toBe("Source · File lock");
  });
});

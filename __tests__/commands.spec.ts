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

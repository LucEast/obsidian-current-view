// @vitest-environment happy-dom
import { TFile, type MenuItem } from "obsidian";
import type CurrentViewSettingsPlugin from "../src/main";
import { DEFAULT_SETTINGS } from "../src/config/settings";
import {
  destroyNotebookNavigatorIntegration,
  initNotebookNavigatorIntegration,
  refreshNotebookNavigator,
} from "../src/ui/notebook-navigator";

const { setIcon } = vi.hoisted(() => ({
  setIcon: vi.fn((el: HTMLElement, icon: string) => {
    el.appendChild(el.ownerDocument.createElement("svg")).id = icon;
  }),
}));
vi.mock("obsidian", async (original) => ({ ...(await original<object>()), setIcon }));

const reading = "current view: reading";

const createRow = (type: "file" | "folder", path: string) => {
  const row = document.createElement("div");
  row.className = `nn-${type}`;
  row.setAttribute("data-path", path);
  row.innerHTML = `<span class="${type === "file" ? "nn-file-name" : "nn-navitem-name"}">x</span>`;
  return row;
};

const createApi = () => {
  const dispose = vi.fn();
  const menus = {
    registerFileMenu: vi.fn((_callback: (ctx: unknown) => void) => dispose),
    registerFolderMenu: vi.fn((_callback: (ctx: unknown) => void) => dispose),
  };
  return { menus, dispose };
};

const setup = (settings: object = {}) => {
  const viewEl = document.body.appendChild(document.createElement("div"));
  const leaves = [{ view: { containerEl: viewEl } }];
  const plugins: Record<string, { api: unknown }> = {};
  let onReady = () => undefined as void;
  const plugin = {
    settings: {
      ...DEFAULT_SETTINGS,
      folderRules: [{ path: "docs", mode: reading }],
      filePatterns: [],
      ...settings,
    },
    app: {
      plugins: { plugins },
      vault: {
        getAbstractFileByPath: (path: string) =>
          path.endsWith(".md") ? new (TFile as unknown as new (path: string) => TFile)(path) : null,
      },
      metadataCache: { getFileCache: () => null },
      workspace: {
        getLeavesOfType: (type: string) => (type === "notebook-navigator" ? leaves : []),
        onLayoutReady: (callback: () => void) => (onReady = callback),
      },
    },
  } as unknown as CurrentViewSettingsPlugin;
  initNotebookNavigatorIntegration(plugin);
  return { plugin, viewEl, leaves, plugins, layoutReady: () => onReady() };
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 200));
const badgeIn = (el: Element) => el.querySelector(".current-view-lock-nn");

beforeEach(() => {
  setIcon.mockClear();
  vi.stubGlobal("createSpan", ({ cls }: { cls: string }) => {
    const span = document.createElement("span");
    span.className = cls;
    return span;
  });
});

afterEach(() => {
  destroyNotebookNavigatorIntegration();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("lock icons", () => {
  test("mark locked files and folders only", async () => {
    const { viewEl, layoutReady } = setup();
    const locked = createRow("file", "docs/a.md");
    const folder = createRow("folder", "docs");
    const free = createRow("file", "a.md");
    viewEl.append(locked, folder, free);
    layoutReady();
    await settle();

    expect(badgeIn(locked)?.getAttribute("aria-label")).toBe(`Locked ${reading}`);
    expect(badgeIn(folder)).not.toBeNull();
    expect(badgeIn(free)).toBeNull();
  });

  test("are drawn once and do not trigger further updates", async () => {
    const { viewEl, layoutReady } = setup();
    viewEl.append(createRow("file", "docs/a.md"));
    layoutReady();
    await settle();
    let mutations = 0;
    const watcher = new MutationObserver((records) => (mutations += records.length));
    watcher.observe(viewEl, { childList: true, subtree: true, attributes: true });

    refreshNotebookNavigator();
    await settle();
    await settle();
    watcher.disconnect();

    expect(mutations).toBe(0);
    expect(setIcon).toHaveBeenCalledTimes(1);
  });

  test("follow new and reused rows", async () => {
    const { viewEl, layoutReady } = setup();
    layoutReady();
    await settle();

    const row = createRow("file", "docs/a.md");
    viewEl.append(row);
    await settle();
    expect(badgeIn(row)).not.toBeNull();

    row.setAttribute("data-path", "a.md");
    await settle();
    expect(badgeIn(row)).toBeNull();
  });

  test("ignore changes outside of Notebook Navigator", async () => {
    const { plugin, layoutReady } = setup();
    layoutReady();
    await settle();
    const getLeaves = vi.spyOn(plugin.app.workspace, "getLeavesOfType");

    document.body.append(document.createElement("p"));
    await settle();

    expect(getLeaves).not.toHaveBeenCalled();
  });

  test("follow changed settings", async () => {
    const { plugin, viewEl, layoutReady } = setup();
    const row = createRow("file", "docs/a.md");
    viewEl.append(row);
    layoutReady();
    await settle();

    plugin.settings.iconReading = "star";
    refreshNotebookNavigator();
    await settle();
    expect(row.querySelectorAll("svg")).toHaveLength(1);
    expect(row.querySelector("svg")?.id).toBe("star");

    plugin.settings.showExplorerIcons = false;
    refreshNotebookNavigator();
    await settle();
    expect(badgeIn(row)).toBeNull();
  });

  test("appear in a view opened later and disappear on unload", async () => {
    const { leaves, layoutReady } = setup();
    layoutReady();
    await settle();
    const viewEl = document.createElement("div");
    viewEl.append(createRow("file", "docs/a.md"));
    leaves.push({ view: { containerEl: viewEl } });

    refreshNotebookNavigator();
    await settle();
    expect(badgeIn(viewEl)).not.toBeNull();

    destroyNotebookNavigatorIntegration();
    expect(badgeIn(viewEl)).toBeNull();
  });
});

describe("context menus", () => {
  test("are registered once per API object", async () => {
    const { plugins, layoutReady } = setup();
    const first = createApi();
    plugins["notebook-navigator"] = { api: first };
    layoutReady();
    await settle();
    refreshNotebookNavigator();
    await settle();
    expect(first.menus.registerFileMenu).toHaveBeenCalledTimes(1);

    const second = createApi();
    plugins["notebook-navigator"] = { api: second };
    refreshNotebookNavigator();
    await settle();
    expect(first.dispose).toHaveBeenCalledTimes(2);
    expect(second.menus.registerFolderMenu).toHaveBeenCalledTimes(1);

    destroyNotebookNavigatorIntegration();
    expect(second.dispose).toHaveBeenCalledTimes(2);
  });

  test("offer the other modes and unlocking for a locked file", async () => {
    const { plugins, layoutReady } = setup();
    const api = createApi();
    plugins["notebook-navigator"] = { api };
    layoutReady();
    await settle();

    const titles: string[] = [];
    const item = {
      setTitle: (title: string) => (titles.push(title), item),
      setIcon: () => item,
      onClick: () => item,
    };
    const addItem = (cb: (item: MenuItem) => void) => cb(item as unknown as MenuItem);
    const [callback] = api.menus.registerFileMenu.mock.calls[0];
    callback({ addItem, file: { path: "docs/a.md" }, selection: { mode: "single" } });
    expect(titles).toEqual(["Lock Source", "Lock Live", "Unlock"]);
  });

  test("are not registered when the plugin is unloaded before the layout is ready", async () => {
    const { plugins, layoutReady } = setup();
    const api = createApi();
    plugins["notebook-navigator"] = { api };

    destroyNotebookNavigatorIntegration();
    layoutReady();
    await settle();

    expect(api.menus.registerFileMenu).not.toHaveBeenCalled();
  });
});

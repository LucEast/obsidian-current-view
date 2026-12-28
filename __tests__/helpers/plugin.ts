import { App, MarkdownView, Notice, TFile, WorkspaceLeaf, type Command } from "obsidian";
import CurrentViewSettingsPlugin from "../../src/main";
import type { CurrentViewSettings } from "../../src/config/settings";
import { getLeafViewMode } from "../../src/lib/view-mode";

type Handler = (...args: unknown[]) => unknown;
export type MockNotice = { hidden: boolean; message: unknown };

export const notices = () => (Notice as unknown as { instances: MockNotice[] }).instances;

const createStatusBarItem = () => {
  const classes = new Set<string>();
  let click: (event: unknown) => void = () => undefined;
  return {
    exists: false,
    text: "",
    classes,
    click: () => click({}),
    addClass: (...names: string[]) => names.forEach((name) => classes.add(name)),
    toggleClass: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)),
    setAttribute: () => undefined,
    addEventListener: (_name: string, handler: (event: unknown) => void) => (click = handler),
    setText(text: string) {
      this.text = text;
    },
    remove() {
      this.exists = false;
    },
  };
};

export const setupPlugin = async (settings: Partial<CurrentViewSettings>) => {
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
  const commands = new Map<string, Command>();
  plugin.addCommand = (command) => {
    commands.set(command.id, command);
    return command;
  };
  const statusBar = createStatusBarItem();
  plugin.addStatusBarItem = () => {
    statusBar.exists = true;
    return statusBar as unknown as HTMLElement;
  };
  plugin.loadData = async () => ({ debounceTimeout: 0, ...settings });
  await plugin.onload();

  const createLeaf = (path: string) => {
    const View = MarkdownView as unknown as new (file: TFile) => MarkdownView;
    const Leaf = WorkspaceLeaf as unknown as new (view: MarkdownView) => WorkspaceLeaf;
    const File = TFile as unknown as new (path: string) => TFile;
    const view = new View(new File(path));
    const leaf = new Leaf(view);
    (view as { leaf: WorkspaceLeaf }).leaf = leaf;
    // Obsidian fires layout-change whenever the mode of a markdown view changes.
    const setViewState = leaf.setViewState.bind(leaf);
    leaf.setViewState = async (state) => {
      await setViewState(state);
      await emit("layout-change");
    };
    return leaf;
  };

  return {
    plugin,
    statusBar,
    isCommandAvailable: (id: string) => commands.get(id)?.checkCallback?.(true) === true,
    runCommand: async (id: string) => {
      commands.get(id)?.checkCallback?.(false);
      await vi.advanceTimersByTimeAsync(0);
    },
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
    modeOf: (leaf: WorkspaceLeaf) => getLeafViewMode(leaf.getViewState().state),
  };
};

/** Fake timers and the browser globals used by the plugin. Call in beforeEach. */
export const stubEnvironment = () => {
  vi.useFakeTimers();
  notices().length = 0;
  const createEl = () => ({ addEventListener: () => undefined });
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("activeDocument", { createDocumentFragment: () => ({ createEl }) });
};

export const restoreEnvironment = () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
};

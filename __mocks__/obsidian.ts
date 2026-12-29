export type ViewState = { state?: Record<string, unknown> };

export class Plugin {
  app: App;
  constructor(app: App) {
    this.app = app;
  }
  addSettingTab() {}
  addCommand() {}
  addStatusBarItem() {}
  registerEvent() {}
  async loadData(): Promise<unknown> {
    return null;
  }
  async saveData() {}
}

export class Notice {
  static instances: Notice[] = [];
  hidden = false;
  constructor(
    public message: unknown,
    public duration?: number
  ) {
    Notice.instances.push(this);
  }
  hide() {
    this.hidden = true;
  }
}

export const Platform = { isMobile: false };

class MenuItem {
  title = "";
  checked = false;
  disabled = false;
  callback: () => unknown = () => undefined;
  setTitle(title: string) {
    this.title = title;
    return this;
  }
  setIcon() {
    return this;
  }
  setChecked(checked: boolean) {
    this.checked = checked;
    return this;
  }
  setDisabled(disabled: boolean) {
    this.disabled = disabled;
    return this;
  }
  onClick(callback: () => unknown) {
    this.callback = callback;
    return this;
  }
}

export class Menu {
  static last: Menu | null = null;
  items: MenuItem[] = [];
  addItem(configure: (item: MenuItem) => unknown) {
    const item = new MenuItem();
    configure(item);
    this.items.push(item);
    return this;
  }
  addSeparator() {
    return this;
  }
  showAtMouseEvent() {
    Menu.last = this;
    return this;
  }
}

export const setIcon = () => undefined;

export class AbstractInputSuggest {}

export class Modal {}

export class PluginSettingTab {
  app: App;
  plugin: Plugin;
  containerEl: HTMLElement | Record<string, unknown>;
  constructor(app: App, plugin: Plugin) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = { empty: () => {}, createEl: () => ({}) };
  }
}

export class Setting {
  containerEl: unknown;
  constructor(el: unknown) {
    this.containerEl = el;
  }
  setDesc() {
    return this;
  }
  setName() {
    return this;
  }
  addText() {
    return this;
  }
  addToggle() {
    return this;
  }
  addDropdown() {
    return this;
  }
  addExtraButton() {
    return this;
  }
  addButton() {
    return this;
  }
  setHeading() {
    return this;
  }
}

export class MarkdownView {
  file: TFile | null;
  leaf?: WorkspaceLeaf;
  private mode: "preview" | "source";
  constructor(file: TFile | null = null) {
    this.file = file;
    this.mode = "source";
  }
  getMode() {
    return this.mode;
  }
}

export class TFile {
  basename: string;
  extension: string;
  parent: TFolder | null;
  path: string;
  constructor(path: string) {
    this.path = path;
    const name = path.split("/").pop() || path;
    const dot = name.lastIndexOf(".");
    // Like in Obsidian, the basename does not contain the extension.
    this.basename = dot > 0 ? name.slice(0, dot) : name;
    this.extension = dot > 0 ? name.slice(dot + 1) : "";
    this.parent = null;
  }
}

export class TFolder {
  path: string;
  constructor(path: string) {
    this.path = path;
  }
}

export class WorkspaceLeaf {
  view: MarkdownView | null;
  private viewState: ViewState;
  constructor(view: MarkdownView | null = null) {
    this.view = view;
    this.viewState = { state: { mode: "source", source: true } };
  }
  async setViewState(state: ViewState) {
    this.viewState = state;
    return Promise.resolve();
  }
  getViewState(): ViewState {
    return this.viewState;
  }
}

export class App {
  vault: {
    getConfig: (key: string) => unknown;
    getAbstractFileByPath: (path: string) => TFolder | null;
  };
  workspace: {
    on: () => void;
    iterateAllLeaves: (_fn: (leaf: WorkspaceLeaf) => void) => void;
  };
  metadataCache: {
    getFileCache: (_file: TFile) => { frontmatter?: Record<string, unknown> } | null;
  };

  constructor() {
    this.vault = {
      getConfig: () => null,
      getAbstractFileByPath: () => null,
    };
    this.workspace = {
      on: () => undefined,
      iterateAllLeaves: () => undefined,
    };
    this.metadataCache = {
      getFileCache: () => null,
    };
  }
}

export const debounce = (fn: (...args: unknown[]) => unknown) => fn;

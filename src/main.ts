import {
  WorkspaceLeaf,
  Plugin,
  MarkdownView,
  App,
  TFile,
  TFolder,
  debounce,
  ViewState,
  Notice,
  EventRef,
} from "obsidian";
import { getFrontmatterValue, getLeafViewMode, MODE_LABELS, type ViewMode } from "./lib/view-mode";
import {
  CurrentViewSettings,
  DEFAULT_SETTINGS,
  migrateFolderRules,
  migrateFileLocks,
} from "./config/settings";
import { explainViewMode } from "./lib/rules";
import { getDefaultViewMode } from "./lib/default-view-mode";
import { registerCommands } from "./commands";
import { ViewModeStatusBar } from "./ui/status-bar";
import { ChangeNoticeGate } from "./lib/change-notice-gate";
import { addLockMenuItems, decorateFileExplorer, clearDecorations, LockTarget } from "./ui/context-menu";
import { initNotebookNavigatorIntegration, destroyNotebookNavigatorIntegration, refreshNotebookNavigator } from "./ui/notebook-navigator";
import { normalizePath } from "./config/settings";
import { CurrentViewSettingsTab } from "./ui/settings-tab";

type MarkdownViewState = {
  mode: "preview" | "source";
  source: boolean;
};

const TEMPLATER_FALLBACK_TIMEOUT_MS = 3000;

export default class CurrentViewSettingsPlugin extends Plugin {
  settings: CurrentViewSettings;
  openedFiles: string[];
  private activeNotice: Notice | undefined;
  private changeNoticeGate = new ChangeNoticeGate();
  private recentlyCreated = new Set<string>();
  private statusBar = new ViewModeStatusBar(this);

  async onload() {
    await this.loadSettings();
    await migrateFolderRules(this.app, this.settings, () => this.saveSettings());
    await migrateFileLocks(this.settings, () => this.saveSettings());

    this.addSettingTab(new CurrentViewSettingsTab(this.app, this));
    registerCommands(this);

    this.openedFiles = resetOpenedNotes(this.app);

    // Track newly created markdown files so the Templater integration below can
    // identify whether a file is being opened for the first time after creation.
    this.registerEvent(
      this.app.vault.on("create", (file) => {
        if (file instanceof TFile && file.extension === "md") {
          this.recentlyCreated.add(file.path);
          window.setTimeout(
            () => this.recentlyCreated.delete(file.path),
            TEMPLATER_FALLBACK_TIMEOUT_MS + 1000
          );
        }
      })
    );

    const getTemplaterPlugin = () =>
      // @ts-ignore - Obsidian does not type the internal community plugin registry.
      this.app.plugins?.plugins?.["templater-obsidian"] ?? null;

    const readViewModeFromFrontmatterAndToggle = async (leaf: WorkspaceLeaf) => {
      let view = leaf.view instanceof MarkdownView ? leaf.view : null;

      if (null === view) {
        if (true == this.settings.ignoreAlreadyOpen) {
          this.openedFiles = resetOpenedNotes(this.app);
        }
        return;
      }

      if (
        true == this.settings.ignoreAlreadyOpen &&
        view.file !== null &&
        alreadyOpen(view.file, this.openedFiles)
      ) {
        this.openedFiles = resetOpenedNotes(this.app);
        return;
      }

      if (view.file && this.recentlyCreated.has(view.file.path)) {
        this.recentlyCreated.delete(view.file.path);
        if (getTemplaterPlugin()) {
          let ref: EventRef | undefined;
          let timeout: number | undefined;
          let didApply = false;

          const applyDeferredViewMode = () => {
            if (didApply) return;
            didApply = true;
            if (ref) this.app.workspace.offref(ref);
            if (timeout) window.clearTimeout(timeout);
            void readViewModeFromFrontmatterAndToggle(leaf);
          };

          ref = this.app.workspace.on(
            "templater:all-templates-executed",
            applyDeferredViewMode
          );
          timeout = window.setTimeout(applyDeferredViewMode, TEMPLATER_FALLBACK_TIMEOUT_MS);
          return;
        }
      }

      await this.applyRules(leaf, view);
    };

    this.registerEvent(
      this.app.workspace.on(
        "active-leaf-change",
        this.settings.debounceTimeout === 0
          ? readViewModeFromFrontmatterAndToggle
          : debounce(readViewModeFromFrontmatterAndToggle, this.settings.debounceTimeout)
      )
    );

    this.registerEvent(
      this.app.workspace.on("file-open", (file) => this.changeNoticeGate.visit(file?.path ?? null))
    );

    this.registerEvent(
      this.app.metadataCache.on(
        "changed",
        debounce((file: TFile) => {
          if (this.settings.frontmatterChangeReload === "off") return;

          const view = this.app.workspace.getActiveViewOfType(MarkdownView);
          if (!view || view.file?.path !== file.path) return;
          const leaf = view.leaf;

          const fileCache = this.app.metadataCache.getFileCache(file);
          const newFrontmatterValue =
            getFrontmatterValue(fileCache?.frontmatter, this.settings.customFrontmatterKey) ?? null;
          this.changeNoticeGate.observe(file.path, newFrontmatterValue);

          const { mode: resolvedMode } = explainViewMode(this.app, this.settings, file);
          if (!resolvedMode || getLeafViewMode(leaf.getViewState().state) === resolvedMode) return;

          if (this.settings.frontmatterChangeReload === "auto") {
            void readViewModeFromFrontmatterAndToggle(leaf);
          } else if (this.changeNoticeGate.tryNotify()) {
            this.activeNotice?.hide();
            const modeLabel = MODE_LABELS[resolvedMode];
            const frag = activeDocument.createDocumentFragment();
            frag.createEl("span", {
              text: `Current View: view mode changed to ${modeLabel}. `,
            });
            const btn = frag.createEl("button", { text: "Apply now" });
            const notice = new Notice(frag, 8000);
            this.activeNotice = notice;
            btn.addEventListener("click", () => {
              notice.hide();
              void readViewModeFromFrontmatterAndToggle(leaf);
            });
          }
        }, 500)
      )
    );

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        const target: LockTarget = file instanceof TFolder ? "folder" : "file";
        addLockMenuItems(menu, file.path, target, this);
      })
    );

    this.registerEvent(
      this.app.workspace.on("folder-menu", (menu, folder) => {
        addLockMenuItems(menu, folder.path, "folder", this);
      })
    );

    // Obsidian fires layout-change whenever the view mode of a note changes.
    const updateStatusBar = () => this.statusBar.update();
    this.registerEvent(this.app.workspace.on("layout-change", updateStatusBar));
    this.registerEvent(this.app.workspace.on("active-leaf-change", updateStatusBar));
    this.registerEvent(this.app.workspace.on("file-open", updateStatusBar));
    this.registerEvent(this.app.metadataCache.on("changed", updateStatusBar));
    // Frontmatter and tags can lock a note, too.
    this.registerEvent(this.app.metadataCache.on("changed", refreshNotebookNavigator));
    updateStatusBar();

    const refreshDecorations = () => {
      decorateFileExplorer(this);
      refreshNotebookNavigator();
    };
    this.registerEvent(this.app.workspace.on("layout-change", refreshDecorations));
    this.registerEvent(
      this.app.vault.on("rename", async (file, oldPath) => {
        const newPath = file.path;
        let changed = false;
        this.settings.folderRules = this.settings.folderRules.map((r) => {
          if (normalizePath(r.path) === normalizePath(oldPath)) {
            changed = true;
            return { ...r, path: normalizePath(newPath) };
          }
          return r;
        });
        this.settings.filePatterns = this.settings.filePatterns.map((r) => {
          if (normalizePath(r.pattern) === normalizePath(oldPath)) {
            changed = true;
            return { ...r, pattern: normalizePath(newPath) };
          }
          return r;
        });
        if (changed) {
          await this.saveSettings();
          refreshDecorations();
        }
      })
    );

    refreshDecorations();

    // Initialize Notebook Navigator integration (if installed)
    initNotebookNavigatorIntegration(this);
  }

  /** Applies the matching rule, or Obsidian's default view mode, to the note in a leaf. */
  async applyRules(leaf: WorkspaceLeaf, view: MarkdownView) {
    const { mode, winner } = explainViewMode(this.app, this.settings, view.file);

    if (mode) {
      await setLeafViewMode(leaf, view, mode);
      if (winner?.kind === "frontmatter" && this.settings.ignoreAlreadyOpen) {
        this.openedFiles = resetOpenedNotes(this.app);
      }
      return;
    }

    if (!this.settings.ignoreForceViewAll) {
      await setLeafViewMode(leaf, view, getDefaultViewMode(this.app));
      this.openedFiles = resetOpenedNotes(this.app);
    }
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.statusBar.update();
    refreshNotebookNavigator();
  }

  onunload() {
    clearDecorations();
    destroyNotebookNavigatorIntegration();
    resetViewsToDefault(this);
    this.openedFiles = [];
  }
}

function alreadyOpen(currFile: TFile, openedFiles: string[]): boolean {
  const leavesWithSameNote: string[] = [];
  if (currFile == null) return false;
  openedFiles.forEach((openedFile: string) => {
    if (openedFile == currFile.basename) leavesWithSameNote.push(openedFile);
  });
  return leavesWithSameNote.length != 0;
}

function resetOpenedNotes(app: App): string[] {
  let openedFiles: string[] = [];
  app.workspace.iterateAllLeaves((leaf) => {
    let view = leaf.view instanceof MarkdownView ? leaf.view : null;
    if (null === view) return;
    if (leaf.view instanceof MarkdownView) {
      if (leaf.view.file?.basename !== undefined) {
        openedFiles.push(leaf.view.file.basename);
      }
    }
  });
  return openedFiles;
}

const setLeafViewMode = async (leaf: WorkspaceLeaf, view: MarkdownView, mode: ViewMode) => {
  const viewState = leaf.getViewState() as ViewState & { state?: MarkdownViewState };
  const isPreview = view.getMode() === "preview";
  viewState.state ??= { mode: isPreview ? "preview" : "source", source: !isPreview };
  if (getLeafViewMode(viewState.state) === mode) return;

  viewState.state.mode = mode === "reading" ? "preview" : "source";
  if (mode !== "reading") viewState.state.source = mode === "source";
  await leaf.setViewState(viewState);
};

const resetViewsToDefault = (plugin: CurrentViewSettingsPlugin) => {
  const leaves = plugin.app.workspace.getLeavesOfType("markdown");
  leaves.forEach((leaf) => {
    const view = leaf.view instanceof MarkdownView ? leaf.view : null;
    if (!view) return;
    const state = leaf.getViewState();
    if (!state.state) return;
    // @ts-ignore
    const defaultViewMode = plugin.app.vault.getConfig("defaultViewMode")
      ? // @ts-ignore
        plugin.app.vault.getConfig("defaultViewMode")
      : "source";
    // @ts-ignore
    const defaultEditingModeIsLivePreview =
      // @ts-ignore
      plugin.app.vault.getConfig("livePreview") === undefined
        ? true
        : // @ts-ignore
          plugin.app.vault.getConfig("livePreview");
    state.state.mode = defaultViewMode;
    state.state.source = defaultEditingModeIsLivePreview ? false : true;
    void leaf.setViewState(state);
  });
};

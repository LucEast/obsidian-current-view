import type { EventRef, Menu, TFolder, View } from "obsidian";

declare module "obsidian" {
  interface Workspace {
    /** Not part of Obsidian's public API. */
    on(name: "folder-menu", callback: (menu: Menu, folder: TFolder) => unknown, ctx?: unknown): EventRef;
    /** Triggered by the Templater community plugin. */
    on(name: "templater:all-templates-executed", callback: () => unknown, ctx?: unknown): EventRef;
  }
}

/** Entry of the file explorer's internal `fileItems` map. Not part of the public API. */
export interface FileExplorerItem {
  titleInnerEl?: HTMLElement;
  titleEl?: HTMLElement;
  selfEl?: HTMLElement;
}

/** File explorer view, reduced to the internals used by this plugin. */
export interface FileExplorerView extends View {
  fileItems?: Record<string, FileExplorerItem | undefined>;
}

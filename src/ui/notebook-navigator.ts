/**
 * Notebook Navigator Integration
 *
 * - Menu items use the official Notebook Navigator API (v1.2.0+).
 * - Lock icons are added to the DOM, because the API does not offer icons for
 *   files. Only the Notebook Navigator views are observed, and the DOM is only
 *   touched when an icon changes. Otherwise every update would trigger the next.
 */

import { setIcon, type MenuItem } from "obsidian";
import type CurrentViewSettingsPlugin from "../main";
import type { ViewLockMode } from "../lib/rules";
import { resolveLockModeForPath } from "../lib/rules";
import { setLock, removeLock, LockTarget } from "./context-menu";
import type { NotebookNavigatorAPI, MenuExtensionDispose } from "../types/notebook-navigator";
import { getModeIcon } from "../lib/icons";

const VIEW_LOCKS: ViewLockMode[] = ["reading", "source", "live"];
const VIEW_TYPE = "notebook-navigator";
const BADGE_CLASS = "current-view-lock-nn";
const REFRESH_DELAY_MS = 150;

let activePlugin: CurrentViewSettingsPlugin | null = null;
let registeredApi: NotebookNavigatorAPI | null = null;
let menuDisposers: MenuExtensionDispose[] = [];
let observer: MutationObserver | null = null;
let observedViews: HTMLElement[] = [];
let refreshTimer: number | null = null;

export const initNotebookNavigatorIntegration = (plugin: CurrentViewSettingsPlugin) => {
  activePlugin = plugin;
  observer = new MutationObserver(refreshNotebookNavigator);
  // All plugins are loaded once the layout is ready.
  plugin.app.workspace.onLayoutReady(refreshNotebookNavigator);
};

export const destroyNotebookNavigatorIntegration = () => {
  activePlugin = null;
  if (refreshTimer !== null) window.clearTimeout(refreshTimer);
  refreshTimer = null;

  disposeMenus();
  registeredApi = null;

  observer?.disconnect();
  observer = null;
  observedViews.forEach(clearBadges);
  observedViews = [];
};

/** Updates menus and lock icons. Calls in quick succession are combined. */
export const refreshNotebookNavigator = () => {
  if (!activePlugin) return;
  if (refreshTimer !== null) window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    refreshTimer = null;
    const plugin = activePlugin;
    if (!plugin) return;
    syncMenus(plugin);
    syncObservedViews(plugin);
    observedViews.forEach((viewEl) => decorateView(viewEl, plugin));
  }, REFRESH_DELAY_MS);
};

const getNotebookNavigatorAPI = (plugin: CurrentViewSettingsPlugin): NotebookNavigatorAPI | null => {
  // @ts-ignore - accessing plugin registry
  const api = plugin.app.plugins?.plugins?.["notebook-navigator"]?.api as NotebookNavigatorAPI | undefined;
  return api ?? null;
};

const disposeMenus = () => {
  menuDisposers.forEach((dispose) => dispose());
  menuDisposers = [];
};

/** Notebook Navigator creates a new API object whenever it is loaded, e.g. after an update. */
const syncMenus = (plugin: CurrentViewSettingsPlugin) => {
  const api = getNotebookNavigatorAPI(plugin);
  if (api === registeredApi) return;

  disposeMenus();
  registeredApi = api;
  if (!api?.menus) return;

  menuDisposers = [
    api.menus.registerFileMenu((ctx) => {
      if (ctx.selection.mode !== "single") return;
      addLockMenuItems((cb) => ctx.addItem(cb), ctx.file.path, "file", plugin);
    }),
    api.menus.registerFolderMenu((ctx) => {
      addLockMenuItems((cb) => ctx.addItem(cb), ctx.folder.path, "folder", plugin);
    }),
  ];
};

const addLockMenuItems = (
  addItem: (cb: (item: MenuItem) => void) => void,
  path: string,
  type: LockTarget,
  plugin: CurrentViewSettingsPlugin
) => {
  const existing = resolveLockModeForPath(plugin.app, plugin.settings, path);

  VIEW_LOCKS.filter((mode) => !existing || !existing.includes(mode)).forEach((mode) => {
    addItem((item) => {
      item
        .setTitle(`Lock ${mode.charAt(0).toUpperCase() + mode.slice(1)}`)
        .setIcon("lock")
        .onClick(() => setLock(plugin, type, path, mode));
    });
  });

  if (existing) {
    addItem((item) => {
      item
        .setTitle("Unlock")
        .setIcon("unlock")
        .onClick(() => removeLock(plugin, type, path));
    });
  }
};

const syncObservedViews = (plugin: CurrentViewSettingsPlugin) => {
  const views = plugin.app.workspace
    .getLeavesOfType(VIEW_TYPE)
    .map((leaf) => leaf.view.containerEl);
  const isUnchanged =
    views.length === observedViews.length && views.every((view, i) => view === observedViews[i]);
  if (isUnchanged) return;

  observer?.disconnect();
  observedViews = views;
  views.forEach((view) =>
    observer?.observe(view, {
      childList: true,
      subtree: true,
      // Set when a row is reused for another file, e.g. after renaming it.
      attributes: true,
      attributeFilter: ["data-path"],
    })
  );
};

const decorateView = (viewEl: HTMLElement, plugin: CurrentViewSettingsPlugin) => {
  if (!plugin.settings.showExplorerIcons) {
    clearBadges(viewEl);
    return;
  }

  viewEl
    .querySelectorAll<HTMLElement>(".nn-file[data-path], .nn-folder[data-path]")
    .forEach((rowEl) => {
      const titleEl = rowEl.querySelector<HTMLElement>(".nn-file-name, .nn-navitem-name");
      const path = rowEl.getAttribute("data-path");
      if (!titleEl || !path) return;
      updateBadge(titleEl, resolveLockModeForPath(plugin.app, plugin.settings, path), plugin);
    });
};

const updateBadge = (
  titleEl: HTMLElement,
  mode: string | null,
  plugin: CurrentViewSettingsPlugin
) => {
  const existing = titleEl.querySelector<HTMLElement>(`.${BADGE_CLASS}`);
  if (!mode) {
    existing?.remove();
    return;
  }

  const icon = getModeIcon(mode, plugin.settings);
  const label = `Locked ${mode}`;
  if (existing?.dataset.icon === icon && existing.getAttribute("aria-label") === label) return;

  const badge = existing ?? createSpan({ cls: BADGE_CLASS });
  badge.dataset.icon = icon;
  badge.setAttribute("aria-label", label);
  badge.replaceChildren();
  setIcon(badge, icon);
  if (!existing) titleEl.appendChild(badge);
};

const clearBadges = (viewEl: HTMLElement) =>
  viewEl.querySelectorAll(`.${BADGE_CLASS}`).forEach((el) => el.remove());

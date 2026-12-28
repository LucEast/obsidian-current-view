import type { App } from "obsidian";
import type { ViewMode } from "./view-mode";

/** Obsidian's default view mode for new tabs. */
export const getDefaultViewMode = (app: App): ViewMode => {
  // @ts-ignore - getConfig is not part of the public API.
  if (app.vault.getConfig("defaultViewMode") === "preview") return "reading";
  // @ts-ignore
  return app.vault.getConfig("livePreview") === false ? "source" : "live";
};

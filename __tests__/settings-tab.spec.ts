import type { App, SettingDefinitionItem, SettingDefinitionList } from "obsidian";
import { DEFAULT_SETTINGS, type CurrentViewSettings } from "../src/config/settings";
import type CurrentViewSettingsPlugin from "../src/main";
import { CurrentViewSettingsTab } from "../src/ui/settings-tab";

const key = "current view";

const setup = (settings: Partial<CurrentViewSettings> = {}) => {
  const plugin = {
    settings: { ...DEFAULT_SETTINGS, ...settings },
    saveSettings: vi.fn(async () => undefined),
    app: { workspace: { getLeavesOfType: () => [] } },
  };
  const tab = new CurrentViewSettingsTab(plugin.app as unknown as App, plugin as unknown as CurrentViewSettingsPlugin);
  tab.update = vi.fn();
  const list = (heading: string) =>
    tab
      .getSettingDefinitions()
      .find((item) => "heading" in item && item.heading === heading) as SettingDefinitionList;
  return { plugin, tab, list };
};

beforeEach(() => {
  vi.stubGlobal("createFragment", () => ({}));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const collectKeys = (items: SettingDefinitionItem[]): string[] =>
  items.flatMap((item) => {
    if ("items" in item) return collectKeys(item.items ?? []);
    return "control" in item && item.control ? [item.control.key] : [];
  });

describe("settings tab", () => {
  test("binds controls to existing settings", () => {
    const { tab } = setup();
    const keys = collectKeys(tab.getSettingDefinitions());
    expect(keys).toEqual([
      "customFrontmatterKey",
      "debounceTimeout",
      "ignoreAlreadyOpen",
      "ignoreForceViewAll",
      "showExplorerIcons",
      "showLockNotifications",
      "showStatusBar",
      "frontmatterChangeReload",
    ]);
    keys.forEach((name) => expect(DEFAULT_SETTINGS).toHaveProperty(name));
  });

  test("saves controls through the plugin", async () => {
    const { plugin, tab } = setup();
    await tab.setControlValue("showStatusBar", true);
    expect(plugin.settings.showStatusBar).toBe(true);
    expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
  });

  test("falls back to the default frontmatter key", async () => {
    const { plugin, tab } = setup();
    await tab.setControlValue("customFrontmatterKey", "view");
    expect(plugin.settings.customFrontmatterKey).toBe("view");
    await tab.setControlValue("customFrontmatterKey", "");
    expect(plugin.settings.customFrontmatterKey).toBe(key);
  });

  test("adds and deletes rules without changing the defaults", () => {
    const { plugin, list } = setup();
    list("Folder rules").addItem?.action({} as HTMLElement);
    expect(plugin.settings.folderRules).toEqual([{ path: "", mode: "" }]);
    expect(DEFAULT_SETTINGS.folderRules).toEqual([]);

    list("Folder rules").onDelete?.(0);
    expect(plugin.settings.folderRules).toEqual([]);
    expect(plugin.saveSettings).toHaveBeenCalledTimes(2);
  });

  test("moves rules whose order matters", () => {
    const [a, b, c] = ["a", "b", "c"].map((pattern) => ({ pattern, mode: `${key}: live` }));
    const { plugin, list } = setup({ filePatterns: [a, b, c] });
    list("File pattern rules").onReorder?.(0, 2);
    expect(plugin.settings.filePatterns).toEqual([b, c, a]);
    list("File pattern rules").onReorder?.(2, 1);
    expect(plugin.settings.filePatterns).toEqual([b, a, c]);
    expect(list("Folder rules").onReorder).toBeUndefined();
  });

  test("gives rules unique names that contain their value", () => {
    const { list } = setup({ tagRules: [{ tag: "sent", mode: "" }, { tag: "", mode: "" }, { tag: "", mode: "" }] });
    const names = list("Tag rules").items?.map((item) => item.name) ?? [];
    expect(names[0]).toContain("sent");
    expect(new Set(names).size).toBe(3);
  });
});

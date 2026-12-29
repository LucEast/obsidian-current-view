import {
  App,
  PluginSettingTab,
  setIcon,
  type SearchComponent,
  type Setting,
  type SettingDefinition,
  type SettingDefinitionItem,
  type SettingDefinitionList,
} from "obsidian";
import type CurrentViewSettingsPlugin from "../main";
import {
  DEFAULT_SETTINGS,
  normalizePath,
  type CurrentViewSettings,
  type PathRule,
  type PatternRule,
  type TagRule,
} from "../config/settings";
import { VIEW_MODE_ICON_DEFAULTS } from "../lib/icons";
import { describePatternMatches, isValidFilePattern } from "../lib/rules";
import { MODE_LABELS, parseRuleMode, VIEW_MODES } from "../lib/view-mode";
import { decorateFileExplorer } from "./context-menu";
import { FolderSuggest } from "./folder-suggest";
import { RenameKeyModal } from "./rename-key-modal";

type RuleListKey = "folderRules" | "tagRules" | "filePatterns";
type Rule = PathRule | TagRule | PatternRule;

interface RuleField {
  /** Label for screen readers. */
  label: string;
  placeholder: string;
  value: string;
  isDuplicate: (value: string) => boolean;
  save: (value: string) => void;
  /** Called with the initial and every changed value. Returns an error message, if any. */
  check?: (value: string) => string | null;
}

interface RuleListOptions<T extends Rule> {
  key: RuleListKey;
  heading: string;
  /** Singular name, e.g. "folder rule". */
  name: string;
  emptyState: string;
  rules: T[];
  create: () => T;
  /** Path, tag or pattern of a rule. Makes the rule searchable. */
  getValue: (rule: T) => string;
  render: (setting: Setting, rule: T) => void;
  /** Only useful for rules whose order matters. */
  sortable?: boolean;
}

const normalizeTag = (tag: string) => tag.trim().replace(/^#/, "").toLowerCase();

export class CurrentViewSettingsTab extends PluginSettingTab {
  plugin: CurrentViewSettingsPlugin;

  constructor(app: App, plugin: CurrentViewSettingsPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: "Frontmatter key",
        desc: "Custom frontmatter field to define view mode per note.",
        aliases: ["property"],
        control: {
          type: "text",
          key: "customFrontmatterKey",
          placeholder: DEFAULT_SETTINGS.customFrontmatterKey,
        },
      },
      {
        name: "Rename key in notes",
        desc: "Notes keep their old key when you change it here. Replace it with the current one in all notes. You see the affected notes first.",
        aliases: ["migrate", "property"],
        render: (setting) => {
          setting.addButton((button) =>
            button.setButtonText("Rename…").onClick(() => new RenameKeyModal(this.plugin).open())
          );
        },
      },
      {
        name: "Debounce timeout",
        desc: "Delay in milliseconds before applying view mode. Set to 0 to disable. Increase if experiencing issues.",
        control: {
          type: "number",
          key: "debounceTimeout",
          defaultValue: DEFAULT_SETTINGS.debounceTimeout,
          min: 0,
        },
      },
      {
        type: "group",
        heading: "Behavior",
        items: [
          {
            name: "Ignore already opened files",
            desc: "Don't change view mode for notes that are already open in the workspace.",
            control: { type: "toggle", key: "ignoreAlreadyOpen" },
          },
          {
            name: "Require frontmatter to force view",
            desc: "Only apply rules if the note has an explicit frontmatter view mode set.",
            control: { type: "toggle", key: "ignoreForceViewAll" },
          },
        ],
      },
      {
        type: "group",
        heading: "Visual feedback",
        items: [
          {
            name: "Show lock icons",
            desc: "Display lock status icons next to files and folders in file explorer and notebook navigator.",
            control: { type: "toggle", key: "showExplorerIcons" },
          },
          {
            name: "Show lock notifications",
            desc: "Display a notice when locking or unlocking files/folders via context menu or command.",
            control: { type: "toggle", key: "showLockNotifications" },
          },
          {
            name: "Show view mode in status bar",
            desc: "Display the view mode of the active note and the rule behind it. Click it to see all matching rules. Not available on mobile.",
            control: { type: "toggle", key: "showStatusBar" },
          },
          {
            name: "Frontmatter change detection",
            desc: "When the frontmatter view mode key of the active note changes, update the view without requiring a file switch.",
            control: {
              type: "dropdown",
              key: "frontmatterChangeReload",
              options: {
                off: "Off",
                notify: "Show notification with apply button",
                auto: "Apply automatically",
              },
            },
          },
        ],
      },
      {
        type: "group",
        heading: "View mode icons",
        items: [
          {
            name: "Icon names",
            desc: createFragment((frag) => {
              frag.appendText("Icon name from the Lucide icon set (up to v0.446.0). Browse available icons at ");
              frag.createEl("a", { text: "lucide.dev", href: "https://lucide.dev" });
              frag.appendText(".");
            }),
          },
          this.iconSetting("Reading mode", "iconReading", VIEW_MODE_ICON_DEFAULTS.reading),
          this.iconSetting("Live Preview mode", "iconLive", VIEW_MODE_ICON_DEFAULTS.live),
          this.iconSetting("Source mode", "iconSource", VIEW_MODE_ICON_DEFAULTS.source),
        ],
      },
      {
        type: "group",
        heading: "Rules",
        items: [
          {
            name: "Rule priority",
            desc: "File pattern rules override tag rules, and tag rules override folder rules. The frontmatter of a note overrides all of them. If several file patterns or tags match, the lowest rule in the list wins. For folders, the deepest matching folder wins.",
          },
          {
            name: "Lock from the context menu",
            desc: "Right-click a file or folder to lock it to a view mode. Folders are added to the folder rules and files to the file pattern rules.",
          },
          {
            name: "Writing file patterns",
            desc: "Use a regex or an exact path. Examples: \" - All$\" (files ending with \" - All\"), \"^2024-\" (files starting with \"2024-\"), \"^Notes/draft\" (files in \"Notes\" starting with \"draft\"). Patterns are matched against the file name without \".md\". Patterns containing \"/\" are also matched against the full path.",
          },
        ],
      },
      this.folderRules(),
      this.tagRules(),
      this.filePatterns(),
    ];
  }

  async setControlValue(key: string, value: unknown) {
    const settings = this.plugin.settings as unknown as Record<string, unknown>;
    settings[key] =
      key === "customFrontmatterKey" ? value || DEFAULT_SETTINGS.customFrontmatterKey : value;
    await this.plugin.saveSettings();

    if (key === "showExplorerIcons") decorateFileExplorer(this.plugin);
  }

  private folderRules() {
    const rules = this.plugin.settings.folderRules;
    return this.ruleList<PathRule>({
      key: "folderRules",
      heading: "Folder rules",
      name: "folder rule",
      emptyState: "No folder rules yet. They apply to all notes in a folder.",
      rules,
      create: () => ({ path: "", mode: "" }),
      getValue: (rule) => rule.path,
      render: (setting, rule) => {
        const save = (path: string) => this.updateRule(rule, { path });
        const { search, onInput } = this.addRuleField(setting, {
          label: "Folder",
          placeholder: "Example: folder1/templates",
          value: rule.path,
          isDuplicate: (path) =>
            rules.some((other) => other !== rule && normalizePath(other.path) === normalizePath(path)),
          save,
        });
        new FolderSuggest(this.app, search.inputEl, onInput);
      },
    });
  }

  private tagRules() {
    const rules = this.plugin.settings.tagRules;
    return this.ruleList<TagRule>({
      key: "tagRules",
      heading: "Tag rules",
      name: "tag rule",
      emptyState: "No tag rules yet. They apply to all notes with a tag in their frontmatter.",
      rules,
      create: () => ({ tag: "", mode: "" }),
      getValue: (rule) => rule.tag,
      sortable: true,
      render: (setting, rule) => {
        this.addRuleField(setting, {
          label: "Tag",
          placeholder: "Example: published",
          value: rule.tag,
          isDuplicate: (tag) =>
            rules.some((other) => other !== rule && normalizeTag(other.tag) === normalizeTag(tag)),
          save: (tag) => this.updateRule(rule, { tag }),
        });
      },
    });
  }

  private filePatterns() {
    const rules = this.plugin.settings.filePatterns;
    return this.ruleList<PatternRule>({
      key: "filePatterns",
      heading: "File pattern rules",
      name: "file pattern",
      emptyState: "No file patterns yet. They apply to notes with a matching name or path.",
      rules,
      create: () => ({ pattern: "", mode: "" }),
      getValue: (rule) => rule.pattern,
      sortable: true,
      render: (setting, rule) => {
        const matchCountEl = setting.controlEl.createSpan({ cls: "current-view-match-count" });
        matchCountEl.setAttribute("aria-live", "polite");
        this.addRuleField(setting, {
          label: "File pattern",
          placeholder: "Example: ^2024-",
          value: rule.pattern,
          isDuplicate: (pattern) =>
            rules.some((other) => other !== rule && other.pattern === pattern),
          save: (pattern) => this.updateRule(rule, { pattern }),
          check: (pattern) => {
            const isValid = isValidFilePattern(pattern);
            matchCountEl.setText(
              isValid ? describePatternMatches(pattern, this.app.vault.getMarkdownFiles()) : ""
            );
            return isValid ? null : "Invalid regular expression. This rule is ignored.";
          },
        });
      },
    });
  }

  private ruleList<T extends Rule>(options: RuleListOptions<T>): SettingDefinitionList {
    const { heading, name, emptyState, rules, getValue } = options;
    const save = (changed: T[]) => {
      (this.plugin.settings as unknown as Record<RuleListKey, T[]>)[options.key] = changed;
      void this.plugin.saveSettings();
      this.update();
    };

    return {
      type: "list",
      heading,
      emptyState,
      addItem: { name: `Add ${name}`, action: () => save([...rules, options.create()]) },
      onDelete: (index) => save(rules.filter((_, i) => i !== index)),
      onReorder: options.sortable
        ? (from, to) => {
            const reordered = rules.filter((_, i) => i !== from);
            reordered.splice(to, 0, rules[from]);
            save(reordered);
          }
        : undefined,
      items: rules.map((rule, index) => ({
        // Obsidian identifies rows by their name, so it has to be unique.
        name: `${name.charAt(0).toUpperCase()}${name.slice(1)} ${index + 1}: ${getValue(rule)}`,
        render: (setting: Setting) => {
          setting.setClass("current-view-rule");
          options.render(setting, rule);
          this.addModeDropdown(setting, rule);
        },
      })),
    };
  }

  private addRuleField(setting: Setting, field: RuleField) {
    let search!: SearchComponent;
    const onInput = (value: string) => {
      if (value && field.isDuplicate(value)) {
        setting.setErrorMessage("There is already a rule for this. The change is not saved.");
        return;
      }
      setting.setErrorMessage(field.check?.(value) ?? null);
      field.save(value);
    };

    setting.addSearch((component) => {
      search = component;
      component.setPlaceholder(field.placeholder).setValue(field.value).onChange(onInput);
      component.inputEl.setAttribute("aria-label", field.label);
    });
    setting.setErrorMessage(field.check?.(field.value) ?? null);
    return { search, onInput };
  }

  private addModeDropdown(setting: Setting, rule: Rule) {
    const { settings } = this.plugin;
    setting.addDropdown((dropdown) => {
      dropdown.addOption("default", "Default");
      for (const mode of VIEW_MODES) dropdown.addOption(mode, MODE_LABELS[mode]);
      dropdown.selectEl.setAttribute("aria-label", "View mode");
      dropdown
        .setValue(parseRuleMode(rule.mode) ?? "default")
        .onChange((mode) =>
          this.updateRule(rule, {
            mode: mode === "default" ? mode : `${settings.customFrontmatterKey}: ${mode}`,
          })
        );
    });
  }

  private updateRule<T extends Rule>(rule: T, changes: Partial<T>) {
    Object.assign(rule, changes);
    void this.plugin.saveSettings();
  }

  private iconSetting(
    name: string,
    key: keyof Pick<CurrentViewSettings, "iconReading" | "iconLive" | "iconSource">,
    defaultIcon: string
  ): SettingDefinition {
    const save = async (icon: string) => {
      this.plugin.settings[key] = icon;
      await this.plugin.saveSettings();
      decorateFileExplorer(this.plugin);
    };

    return {
      name,
      aliases: ["icon"],
      render: (setting) => {
        setting.addText((text) =>
          text
            .setPlaceholder(defaultIcon)
            .setValue(this.plugin.settings[key])
            .onChange((value) => {
              const icon = value.trim() || defaultIcon;
              setIcon(previewEl, icon);
              void save(icon);
            })
        );

        const previewEl = setting.controlEl.createSpan({ cls: "current-view-icon-preview" });
        setIcon(previewEl, this.plugin.settings[key]);

        setting.addExtraButton((button) =>
          button
            .setIcon("rotate-ccw")
            .setTooltip("Reset to default")
            .onClick(() => {
              void save(defaultIcon);
              this.update();
            })
        );
      },
    };
  }
}

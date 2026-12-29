import {
  getFrontmatterValue,
  normalizeFrontmatterMode,
  parseRuleMode,
  resolveViewModeDecision,
} from "../src/lib/view-mode";
import { normalizePath, isPathWithin } from "../src/config/settings";

const key = "current view";

describe("resolveViewModeDecision", () => {
  test("prefers last matching rule, giving file patterns higher priority than folders", () => {
    const result = resolveViewModeDecision({
      matchedRuleModes: [`${key}: reading`, `${key}: live`],
      frontmatterValue: null,
    });

    expect(result).toEqual({ mode: "live", source: "rule" });
  });

  test("uses frontmatter when no rule applies", () => {
    const result = resolveViewModeDecision({
      matchedRuleModes: [],
      frontmatterValue: "source",
    });

    expect(result).toEqual({ mode: "source", source: "frontmatter" });
  });

  test("frontmatter overrides matching rules", () => {
    const result = resolveViewModeDecision({
      matchedRuleModes: [`${key}: source`, `${key}: live`],
      frontmatterValue: "reading",
    });

    expect(result).toEqual({ mode: "reading", source: "frontmatter" });
  });

  test("default rule clears previous matches and defers to frontmatter", () => {
    const result = resolveViewModeDecision({
      matchedRuleModes: [`${key}: reading`, "default"],
      frontmatterValue: "live",
    });

    expect(result).toEqual({ mode: "live", source: "frontmatter" });
  });

  test("returns null when no valid source is available", () => {
    const result = resolveViewModeDecision({
      matchedRuleModes: [`${key}: invalid`],
      frontmatterValue: 42,
    });

    expect(result).toEqual({ mode: null, source: null });
  });

  test("last matching rule wins, allowing explicit file locks to override", () => {
    const result = resolveViewModeDecision({
      matchedRuleModes: [`${key}: reading`, `${key}: source`, `${key}: live`],
      frontmatterValue: null,
    });

    expect(result).toEqual({ mode: "live", source: "rule" });
  });
});

describe("parseRuleMode", () => {
  test.each([
    ["current view: reading", "reading"],
    ["an older key: live", "live"],
    ["my:view: source", "source"],
    ["default: live", "live"],
    ["default", null],
    ["current view: invalid", null],
    ["", null],
    [undefined, null],
  ])("reads %s as %s", (rawMode, expected) => {
    expect(parseRuleMode(rawMode)).toBe(expected);
  });
});

describe("getFrontmatterValue", () => {
  test("ignores the case of the key", () => {
    expect(getFrontmatterValue({ "Current View": "live" }, key)).toBe("live");
    expect(getFrontmatterValue({ "current view": "live" }, "Current View")).toBe("live");
  });

  test("prefers an exact match", () => {
    expect(getFrontmatterValue({ "Current View": "live", [key]: "source" }, key)).toBe("source");
  });

  test("returns null without the key", () => {
    expect(getFrontmatterValue({ other: "live" }, key)).toBeNull();
    expect(getFrontmatterValue(undefined, key)).toBeNull();
  });
});

describe("path helpers", () => {
  test("normalizePath strips slashes, lowercases, and normalizes separators", () => {
    expect(normalizePath(" /Guides/Note.md/ ")).toBe("guides/note.md");
    expect(normalizePath("\\Guides\\note.md")).toBe("guides/note.md");
  });

  test("isPathWithin matches child paths and self", () => {
    expect(isPathWithin("guides/note.md", "guides")).toBe(true);
    expect(isPathWithin("guides/sub/note.md", "guides")).toBe(true);
    expect(isPathWithin("guides", "guides")).toBe(true);
    expect(isPathWithin("other/note.md", "guides")).toBe(false);
  });
});

import { describeReason, describeStatus, type NoteViewStatus } from "../src/lib/describe";

const none: NoteViewStatus["explanation"] = { mode: null, winner: null, matches: [] };
const tag = { kind: "tag" as const, label: "#sent", mode: "current view: reading" };
const byTag: NoteViewStatus["explanation"] = { mode: "reading", winner: tag, matches: [tag] };

describe("describeStatus", () => {
  test.each<[string, NoteViewStatus]>([
    ["Reading · Tag: #sent", { current: "reading", explanation: byTag, defaultMode: "live" }],
    ["Source · Rule: Reading", { current: "source", explanation: byTag, defaultMode: "live" }],
    ["Live Preview · Default", { current: "live", explanation: none, defaultMode: "live" }],
    ["Reading · Default: Source", { current: "reading", explanation: none, defaultMode: "source" }],
    ["Reading · No rule", { current: "reading", explanation: none, defaultMode: null }],
  ])("%s", (expected, status) => {
    expect(describeStatus(status)).toBe(expected);
  });
});

describe("describeReason", () => {
  test("mentions that the note is in a different mode than its rule", () => {
    const text = describeReason({ current: "live", explanation: byTag, defaultMode: "live" });
    expect(text).toContain("Reason: Tag: #sent → Reading");
    expect(text).toContain("currently in a different mode");
  });

  test("mentions the default when no rule applies", () => {
    const text = describeReason({ current: "live", explanation: none, defaultMode: "live" });
    expect(text).toBe("View mode: Live Preview\nNo rule applies. Obsidian default: Live Preview");
  });
});

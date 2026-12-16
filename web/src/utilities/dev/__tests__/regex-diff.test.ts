import { describe, expect, it } from "vitest";
import { diffLines, diffSeq, diffSummary, splitLines, unifiedPatch, wordDiff } from "../diff";
import { REGEX_LIBRARY } from "../regex-library";
import { escapeRegex, runRegex } from "../regex-run";

describe("regex runner", () => {
  it("lists matches with index, groups and named groups, and previews the replacement", () => {
    const r = runRegex("(?<y>\\d{4})-(\\d{2})", "g", "a 2026-12 b 2027-01", "$2/$<y>");
    if ("error" in r) throw new Error(r.error);
    expect(r.matches.map((m) => [m.index, m.text, m.groups, m.named.y])).toEqual([
      [2, "2026-12", ["2026", "12"], "2026"],
      [12, "2027-01", ["2027", "01"], "2027"],
    ]);
    expect(r.replaced).toBe("a 12/2026 b 01/2027");
  });

  it("without g only the first match counts and only it is replaced", () => {
    const r = runRegex("a", "", "aaa", "b");
    expect("matches" in r && r.matches.length).toBe(1);
    expect("replaced" in r && r.replaced).toBe("baa");
  });

  it("reports a bad pattern instead of throwing, and survives empty matches", () => {
    expect(runRegex("(", "g", "x")).toHaveProperty("error");
    const r = runRegex("x*", "g", "ab");
    expect("matches" in r && r.matches.length).toBe(3);
  });

  it("escapes plain text for a literal search", () => {
    expect(new RegExp(escapeRegex("a.b*(c)")).test("a.b*(c)")).toBe(true);
    expect(new RegExp(escapeRegex("a.b")).test("axb")).toBe(false);
  });

  it("every library pattern compiles and matches its own sample", () => {
    for (const p of REGEX_LIBRARY) {
      const r = runRegex(p.pattern, p.flags, p.sample);
      if ("error" in r) throw new Error(`${p.id}: ${r.error}`);
      expect(r.matches.length, p.id).toBeGreaterThan(0);
    }
    const ip = runRegex(REGEX_LIBRARY.find((p) => p.id === "ipv4")!.pattern, "g", "192.168.1.1 256.1.1.1");
    expect("matches" in ip && ip.matches.map((m) => m.text)).toEqual(["192.168.1.1"]);
    const ar = runRegex(REGEX_LIBRARY.find((p) => p.id === "arabicLetters")!.pattern, "g", "Hello مرحبا world");
    expect("matches" in ar && ar.matches.map((m) => m.text)).toEqual(["مرحبا"]);
  });
});

describe("diff", () => {
  it("finds the shortest edit script on lines", () => {
    const ops = diffSeq(["a", "b", "c", "d"], ["a", "x", "c", "d", "e"]);
    expect(ops.map((o) => `${o.op}:${o.text}`)).toEqual(["eq:a", "del:b", "ins:x", "eq:c", "eq:d", "ins:e"]);
    expect(diffSummary(ops)).toEqual({ added: 2, removed: 1, same: 3 });
  });

  it("matches the classic Myers example (ABCABBA -> CBABAC, 5 edits)", () => {
    const ops = diffSeq([..."ABCABBA"], [..."CBABAC"]);
    expect(ops.filter((o) => o.op !== "eq").length).toBe(5);
    expect(ops.filter((o) => o.op !== "ins").map((o) => o.text).join("")).toBe("ABCABBA");
    expect(ops.filter((o) => o.op !== "del").map((o) => o.text).join("")).toBe("CBABAC");
  });

  it("can ignore spacing and case", () => {
    expect(diffLines("a  b\nC", "a b\nc", { ignoreSpace: true, ignoreCase: true }).every((o) => o.op === "eq")).toBe(true);
  });

  it("word diff marks only the changed words", () => {
    const w = wordDiff("the quick brown fox", "the slow brown fox");
    expect(w.old.filter((p) => p.changed).map((p) => p.text)).toEqual(["quick"]);
    expect(w.new.filter((p) => p.changed).map((p) => p.text)).toEqual(["slow"]);
    const ar = wordDiff("ملف كبير جدا", "ملف صغير جدا");
    expect(ar.new.filter((p) => p.changed).map((p) => p.text)).toEqual(["صغير"]);
  });

  it("writes a unified patch that patch(1) reads", () => {
    const a = "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n";
    const b = "1\n2\n3\n4\nfive\n6\n7\n8\n9\n10\n11\n";
    expect(unifiedPatch(a, b)).toBe(
      ["--- a/original.txt", "+++ b/changed.txt", "@@ -2,9 +2,10 @@", " 2", " 3", " 4", "-5", "+five", " 6", " 7", " 8", " 9", " 10", "+11", ""].join("\n"),
    );
    expect(unifiedPatch("a\n", "a\n")).toBe("");
    expect(unifiedPatch("", "x\n")).toBe("--- a/original.txt\n+++ b/changed.txt\n@@ -0,0 +1 @@\n+x\n");
  });

  it("marks a missing line break at the end", () => {
    expect(unifiedPatch("a\nb", "a\nb\n")).toBe("--- a/original.txt\n+++ b/changed.txt\n@@ -1,2 +1,2 @@\n a\n-b\n\\ No newline at end of file\n+b\n");
    expect(splitLines("a\r\nb\r\n")).toEqual(["a", "b"]);
  });
});

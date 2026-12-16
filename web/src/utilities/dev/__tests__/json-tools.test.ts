import { describe, expect, it } from "vitest";
import { parseJson, writeJson } from "@/engine/lib/data-tree";
import { csvToJson, formatJson, jsonStats, jsonToCsv, jsonToTypeScript, queryJsonPath, readJson, sortKeys } from "../json-tools";

const read = (s: string) => {
  const r = readJson(s);
  if ("problem" in r) throw new Error(JSON.stringify(r.problem));
  return r.node;
};

describe("JSON formatter", () => {
  it("formats with 2/4 spaces or tabs, minifies, keeps big numbers and key order", () => {
    const n = read('{"b":1,"a":[1,2.50,12345678901234567890],"ar":"مرحبا"}');
    expect(formatJson(n, "min")).toBe('{"b":1,"a":[1,2.50,12345678901234567890],"ar":"مرحبا"}');
    expect(formatJson(n, "2")).toBe('{\n  "b": 1,\n  "a": [\n    1,\n    2.50,\n    12345678901234567890\n  ],\n  "ar": "مرحبا"\n}\n');
    expect(formatJson(n, "tab").split("\n")[1]).toBe('\t"b": 1,');
    expect(formatJson(n, "4").split("\n")[1]).toBe('    "b": 1,');
  });

  it("sorts keys at every level", () => {
    expect(formatJson(sortKeys(read('{"z":{"y":1,"x":2},"a":0}')), "min")).toBe('{"a":0,"z":{"x":2,"y":1}}');
  });

  it("reports the line and column of the first error", () => {
    expect(readJson('{\n  "a": 1,\n  "b" 2\n}')).toEqual({ problem: { code: "colon", line: 3, column: 7, offset: 18 } });
    expect(readJson('[1, 2,]')).toMatchObject({ problem: { code: "char", line: 1, column: 7 } });
    expect(readJson('{"a": 1} x')).toMatchObject({ problem: { code: "trailing", line: 1, column: 10 } });
    expect(readJson('"abc')).toMatchObject({ problem: { code: "string" } });
    expect(readJson("   ")).toMatchObject({ problem: { code: "empty" } });
    expect(readJson("{'a': 1}")).toMatchObject({ problem: { code: "key", column: 2 } });
  });

  it("counts objects, arrays, values and depth", () => {
    expect(jsonStats(read('{"a":[{"b":1},2],"c":null}'))).toEqual({ objects: 2, arrays: 1, values: 3, depth: 3 });
  });
});

describe("JSON <-> CSV", () => {
  it("flattens nested records into dotted columns and back", () => {
    const csv = jsonToCsv(read('[{"name":"سامي","address":{"city":"Beirut"},"n":1},{"name":"Lina, M.","n":2}]'), ",");
    expect(csv).toBe('name,address.city,n\r\nسامي,Beirut,1\r\n"Lina, M.",,2\r\n');
    expect(csvToJson("a;b\n1;x\n2;\"y;z\"", null, "min")).toBe('[{"a":1,"b":"x"},{"a":2,"b":"y;z"}]');
    expect(jsonToCsv(read("42"), ",")).toBeNull();
  });
});

describe("JSON -> TypeScript", () => {
  it("merges array items, marks missing keys optional and unions types", () => {
    const ts = jsonToTypeScript(read('{"id":1,"tags":["a"],"owner":{"name":"x"},"items":[{"sku":"a","qty":1},{"sku":"b","note":null}],"weird key":true}'), "Root", { exported: true });
    expect(ts).toBe(
      [
        "export interface Root {",
        "  id: number;",
        "  tags: string[];",
        "  owner: Owner;",
        "  items: Item[];",
        '  "weird key": boolean;',
        "}",
        "",
        "export interface Owner {",
        "  name: string;",
        "}",
        "",
        "export interface Item {",
        "  sku: string;",
        "  qty?: number;",
        "  note?: null;",
        "}",
        "",
      ].join("\n"),
    );
  });

  it("handles a top-level array, empty arrays and mixed items", () => {
    expect(jsonToTypeScript(read('[1,"a",[]]'))).toBe("type Root = (number | string | unknown[])[];\n");
    expect(jsonToTypeScript(read("[]"))).toBe("type Root = unknown[];\n");
  });
});

describe("JSONPath subset", () => {
  const doc = read(`{"store":{"book":[
    {"title":"A","price":8.95,"isbn":"1"},
    {"title":"B","price":12.99},
    {"title":"C","price":22.99,"isbn":"3"}],
    "bicycle":{"color":"red","price":19.95}}}`);
  const q = (p: string) => queryJsonPath(doc, p).map((h) => [h.path, writeJson(h.value, 0)]);

  it("names, indexes, negative indexes, slices and unions", () => {
    expect(q("$.store.book[0].title")).toEqual([["$.store.book[0].title", '"A"']]);
    expect(q("$.store.book[-1].title")).toEqual([["$.store.book[2].title", '"C"']]);
    expect(q("$['store']['bicycle'].color")).toEqual([["$.store.bicycle.color", '"red"']]);
    expect(q("$.store.book[0:2].title").map((x) => x[1])).toEqual(['"A"', '"B"']);
    expect(q("$.store.book[::-1].title").map((x) => x[1])).toEqual(['"C"', '"B"', '"A"']);
    expect(q("$.store.book[0,2].title").map((x) => x[1])).toEqual(['"A"', '"C"']);
    expect(q("$.store.*").length).toBe(2);
  });

  it("recursive descent and filters", () => {
    expect(q("$..price").map((x) => x[1])).toEqual(["8.95", "12.99", "22.99", "19.95"]);
    expect(q("$..book[?(@.isbn)].title").map((x) => x[1])).toEqual(['"A"', '"C"']);
    expect(q("$..book[?(@.price < 10)].title").map((x) => x[1])).toEqual(['"A"']);
    expect(q("$.store.book[?(@.title == 'B')].price").map((x) => x[1])).toEqual(["12.99"]);
  });

  it("refuses what it does not support, with the position", () => {
    expect(() => queryJsonPath(doc, "store")).toThrow(/syntax:0/);
    expect(() => queryJsonPath(doc, "$.book[?(@.a && @.b)]")).toThrow(/syntax/);
    expect(() => queryJsonPath(parseJson("{}"), "$[")).toThrow(/syntax/);
  });
});

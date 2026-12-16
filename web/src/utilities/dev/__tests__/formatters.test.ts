import { describe, expect, it } from "vitest";
import { minifyCss } from "../css-minify";
import { formatSql } from "../sql-format";
import { formatXml } from "../xml-format";

const ok = (r: ReturnType<typeof formatXml>) => {
  if ("problem" in r) throw new Error(JSON.stringify(r.problem));
  return r.text;
};

describe("XML formatter", () => {
  it("indents, keeps short text inline, keeps comments, CDATA and attributes as written", () => {
    const src = `<?xml version="1.0"?><root a='1'   b="x &amp; y"><item>text</item><!-- note --><empty></empty><self/><data><![CDATA[ <raw> ]]></data></root>`;
    expect(ok(formatXml(src, "pretty"))).toBe(
      [
        '<?xml version="1.0"?>',
        `<root a='1' b="x &amp; y">`,
        "  <item>text</item>",
        "  <!-- note -->",
        "  <empty></empty>",
        "  <self/>",
        "  <data>",
        "    <![CDATA[ <raw> ]]>",
        "  </data>",
        "</root>",
        "",
      ].join("\n"),
    );
    expect(ok(formatXml("<a>\n  <b> x </b>\n</a>", "minify"))).toBe("<a><b> x </b></a>");
    expect(ok(formatXml("<ملف><اسم>تقرير</اسم></ملف>", "pretty"))).toBe("<ملف>\n  <اسم>تقرير</اسم>\n</ملف>\n");
  });

  it("finds well-formedness errors with line and column", () => {
    expect(formatXml("<a>\n<b></c>\n</a>", "pretty")).toEqual({ problem: { code: "mismatch", detail: "b/c", line: 2, column: 4 } });
    expect(formatXml("<a><b></b>", "pretty")).toMatchObject({ problem: { code: "unclosed", detail: "a" } });
    expect(formatXml("<a/><b/>", "pretty")).toMatchObject({ problem: { code: "roots" } });
    expect(formatXml('<a x="1" x="2"/>', "pretty")).toMatchObject({ problem: { code: "dupAttr", detail: "x" } });
    expect(formatXml("<a x=1/>", "pretty")).toMatchObject({ problem: { code: "quote" } });
    expect(formatXml("text", "pretty")).toMatchObject({ problem: { code: "outside" } });
  });

  it("does not expand entities (no billion laughs)", () => {
    const bomb = '<!DOCTYPE l [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]><l>&b;</l>';
    expect(ok(formatXml(bomb, "minify"))).toBe(bomb);
  });
});

describe("SQL formatter", () => {
  it("puts clauses on their own lines, list items and AND/OR indented, keywords in capitals", () => {
    expect(formatSql("select a, count(*) as n from t left join u on u.id = t.uid where x=1 and y between 1 and 5 or z <> 'a and b' group by a order by n desc limit 10")).toBe(
      [
        "SELECT",
        "  a,",
        "  COUNT(*) AS n",
        "FROM t",
        "LEFT JOIN u ON u.id = t.uid",
        "WHERE x = 1",
        "  AND y BETWEEN 1 AND 5",
        "  OR z <> 'a and b'",
        "GROUP BY",
        "  a",
        "ORDER BY",
        "  n DESC",
        "LIMIT 10",
        "",
      ].join("\n"),
    );
  });

  it("indents sub-queries, keeps comments and quoted names, separates statements", () => {
    expect(formatSql('select "Order", -1 from orders where id in (select id from x where a=-2) -- tail\n; delete from t where id=?')).toBe(
      [
        "SELECT",
        '  "Order",',
        "  -1",
        "FROM orders",
        "WHERE id IN (",
        "  SELECT",
        "    id",
        "  FROM x",
        "  WHERE a = -2",
        ") -- tail",
        ";",
        "",
        "DELETE FROM t",
        "WHERE id = ?",
        "",
      ].join("\n"),
    );
  });

  it("can keep the keyword case and is stable when run twice", () => {
    const once = formatSql("SELECT a FROM b WHERE c = 1");
    expect(formatSql(once)).toBe(once);
    expect(formatSql("select a from b", { upper: false })).toBe("select\n  a\nfrom b\n");
  });
});

describe("CSS minifier", () => {
  it("removes comments and spaces that never matter", () => {
    expect(minifyCss("/* c */\na > b ,  .c:hover {\n  color : red ;\n  margin: 0 auto;\n}\n")).toBe("a>b,.c:hover{color :red;margin:0 auto}");
  });
  it("keeps strings, url(), licence comments, calc() spaces and descendant/pseudo spaces", () => {
    expect(minifyCss('/*! MIT */ a :hover { content: "a  ;  b"; width: calc(100% - 2px); background: url(a b.png) }')).toBe(
      '/*! MIT */ a :hover{content:"a  ;  b";width:calc(100% - 2px);background:url(a b.png)}',
    );
    expect(minifyCss("@media (min-width: 600px) { .a { margin: 0/**/auto } }")).toBe("@media (min-width:600px){.a{margin:0 auto}}");
  });
});

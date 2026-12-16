// Deep merge of message trees. A key defined twice with two different plain values is a mistake in the files: the later one
// would silently win, so it throws instead (the build then names the key).
type Tree = { [key: string]: unknown };

export function mergeMessages(base: Tree, ...extra: Tree[]): Tree {
  const out: Tree = structuredClone(base);
  for (const tree of extra) merge(out, tree, "");
  return out;
}

function merge(target: Tree, source: Tree, path: string) {
  for (const [key, value] of Object.entries(source)) {
    const here = path ? `${path}.${key}` : key;
    const existing = target[key];
    if (isTree(value) && isTree(existing)) merge(existing, value, here);
    else if (existing === undefined) target[key] = structuredClone(value);
    else throw new Error(`messages: "${here}" is defined twice`);
  }
}

function isTree(v: unknown): v is Tree {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

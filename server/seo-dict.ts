/** English → Turkish pairs from TR_UI in index.html (including the generated FAQ strings). */
export function trDictionary(html: string): Map<string, string> {
  const out = new Map<string, string>();
  const un = (s: string) => s.replace(/\\(['"\\])/g, "$1").replace(/\\n/g, "\n");
  const blocks = [html.match(/const TR_UI=\{([\s\S]*?)\n\};/)?.[1] ?? "", html.match(/Object\.assign\(TR_UI,(\{[\s\S]*?\})\);/)?.[1] ?? "{}"];
  const re = /(['"])((?:\\.|(?!\1)[^\\\n])*)\1\s*:\s*(['"])((?:\\.|(?!\3)[^\\\n])*)\3/g;
  for (const m of blocks[0].matchAll(re)) out.set(un(m[2]), un(m[4]));
  try {
    for (const [k, v] of Object.entries(JSON.parse(blocks[1]) as Record<string, string>)) out.set(k, v);
  } catch {
    /* generated block missing: nothing to add */
  }
  return out;
}


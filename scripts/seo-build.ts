/**
 * Writes the generated SEO parts into index.html: the JSON-LD in <head>, the visible FAQ on the
 * home page and its Turkish strings (merged into TR_UI). Run after changing plans or shops:
 *   npm run seo:build
 * tests/seo-static.test.ts fails when index.html is out of date.
 */
import fs from "node:fs";
import { buildIndex } from "../server/seo-build.js";

const file = "index.html";
const before = fs.readFileSync(file, "utf8");
const after = buildIndex(before);
if (after === before) console.log("index.html is up to date");
else {
  fs.writeFileSync(file, after);
  console.log("index.html updated");
}

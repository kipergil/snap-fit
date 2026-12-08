/** Creates the catalogue tables if they're missing. `npm run catalogue:migrate` */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { catalogueDb } from "./db.js";

const sql = catalogueDb();
if (!sql) {
  console.log("CATALOGUE_DATABASE_URL is not set: nothing to do.");
} else {
  await sql.unsafe(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
  console.log("Catalogue schema is up to date.");
  await sql.end();
}

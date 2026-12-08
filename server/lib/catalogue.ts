import postgres from "postgres";
import { config } from "../config.js";

/** The affiliate catalogue's own Postgres (not Directus). Off when CATALOGUE_DATABASE_URL is unset. */
let client: ReturnType<typeof postgres> | null = null;

export const catalogueConfigured = () => Boolean(config().CATALOGUE_DATABASE_URL);

export function catalogue() {
  const url = config().CATALOGUE_DATABASE_URL;
  if (!url) return null;
  // One small pool per serverless instance; prepare:false keeps it working behind PgBouncer-style poolers.
  client ??= postgres(url, { max: 2, idle_timeout: 20, connect_timeout: 5, prepare: false, onnotice: () => {} });
  return client;
}

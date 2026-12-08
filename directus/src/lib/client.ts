import { authentication, createDirectus, customEndpoint, rest, type RestClient } from "@directus/sdk";
import { env } from "./env.js";

/**
 * Loosely-typed, admin-authenticated client used only by the schema and
 * permissions scripts (same pattern as pintogather). The app server uses
 * its own typed, token-scoped client — see server/lib/directus.ts.
 */
export type SchemaClient = ReturnType<typeof createDirectus<Record<string, unknown[]>>> &
  RestClient<Record<string, unknown[]>>;

let cachedSchemaClient: SchemaClient | null = null;

export async function getSchemaClient(): Promise<SchemaClient> {
  if (cachedSchemaClient) return cachedSchemaClient;
  const client = createDirectus<Record<string, unknown[]>>(env.DIRECTUS_URL)
    .with(authentication("json"))
    .with(rest());
  await client.login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  // Start from a clean cache: these scripts do read-then-write checks and
  // Directus's query cache can otherwise serve a stale "not found".
  await client.request(customEndpoint({ path: "/utils/cache/clear", method: "POST" }));
  cachedSchemaClient = client as SchemaClient;
  return cachedSchemaClient;
}

import { authentication, createDirectus, customEndpoint, rest, staticToken, type RestClient } from "@directus/sdk";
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
  // ADMIN_TOKEN (an admin's static token) instead of email + password, e.g. where a proxy adds the credential.
  const client = env.ADMIN_TOKEN
    ? createDirectus<Record<string, unknown[]>>(env.DIRECTUS_URL).with(staticToken(env.ADMIN_TOKEN)).with(rest())
    : createDirectus<Record<string, unknown[]>>(env.DIRECTUS_URL).with(authentication("json")).with(rest());
  if (!env.ADMIN_TOKEN) await (client as unknown as { login: (e: string, p: string) => Promise<unknown> }).login(env.ADMIN_EMAIL!, env.ADMIN_PASSWORD!);
  // Start from a clean cache: these scripts do read-then-write checks and
  // Directus's query cache can otherwise serve a stale "not found".
  await client.request(customEndpoint({ path: "/utils/cache/clear", method: "POST" }));
  cachedSchemaClient = client as SchemaClient;
  return cachedSchemaClient;
}

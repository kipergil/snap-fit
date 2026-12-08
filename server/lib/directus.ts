import { createDirectus, rest, staticToken, type DirectusClient, type RestClient } from "@directus/sdk";
import type { SnapStealSchema } from "../../shared/directus-schema.js";
import { config } from "../config.js";
import { HttpError } from "./http.js";

export type DirectusRestClient = DirectusClient<SnapStealSchema> & RestClient<SnapStealSchema>;

let serviceClient: DirectusRestClient | null = null;

/**
 * Server-only client authenticated as the "SnapSteal Service" role (see
 * directus/src/permissions/definitions.ts), which can only reach the
 * snapsteal_* collections. The browser never talks to Directus directly and
 * this token must never be sent to it. Same pattern as pintogather.
 */
export function getServiceDirectusClient(): DirectusRestClient {
  if (serviceClient) return serviceClient;
  const { DIRECTUS_URL, DIRECTUS_SERVICE_TOKEN } = config();
  if (!DIRECTUS_URL || !DIRECTUS_SERVICE_TOKEN) {
    throw new HttpError(503, "Accounts aren't configured yet: set DIRECTUS_URL and DIRECTUS_SERVICE_TOKEN.");
  }
  serviceClient = createDirectus<SnapStealSchema>(DIRECTUS_URL).with(rest()).with(staticToken(DIRECTUS_SERVICE_TOKEN));
  return serviceClient;
}

export function directusConfigured(): boolean {
  const { DIRECTUS_URL, DIRECTUS_SERVICE_TOKEN } = config();
  return Boolean(DIRECTUS_URL && DIRECTUS_SERVICE_TOKEN);
}

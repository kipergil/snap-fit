import { env } from "../lib/env.js";
import { allCollections } from "../schema/definitions.js";
import type { PermissionRule, PolicyDefinition } from "./types.js";

/**
 * The only access the app server has: full CRUD on SnapSteal's own
 * `snapsteal_*` collections and nothing else on this shared instance — no
 * directus_users, no files, no other project's data, no admin or app
 * (panel) access. Per-user ownership is enforced in the server before this
 * token is used (every query filters by the signed-in user's id).
 *
 * Named "<APP_NAME> Service" (not just "Service") because the instance
 * already has generically named policies belonging to other projects.
 */
const crud = (collection: string): PermissionRule[] =>
  (["create", "read", "update", "delete"] as const).map((action) => ({ collection, action }));

export const servicePolicy: PolicyDefinition = {
  name: `${env.APP_NAME} Service`,
  icon: "dns",
  description: `${env.APP_NAME}'s API server token. Never exposed to the browser.`,
  adminAccess: false,
  appAccess: false,
  role: { icon: "dns" },
  rules: allCollections.flatMap((c) => crud(c.collection)),
};

export const allPolicies: PolicyDefinition[] = [servicePolicy];

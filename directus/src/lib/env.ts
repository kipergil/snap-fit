import "dotenv/config";
import { z } from "zod";

/**
 * Settings for the schema/permissions tooling only (read from directus/.env,
 * never committed). The app server reads its own env — see server/config.ts.
 */
const envSchema = z
  .object({
  DIRECTUS_URL: z.string().url(),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(1).optional(),
  /** Alternative to email + password: an admin's static token. */
  ADMIN_TOKEN: z.string().min(1).optional(),
  /** Drives the "<APP_NAME> Service" policy/role name. Must stay distinct from other projects on this instance. */
  APP_NAME: z.string().min(1).default("SnapSteal"),
  /** Email for the non-human directus_users row that holds the app server's static DIRECTUS_SERVICE_TOKEN. */
  SERVICE_ACCOUNT_EMAIL: z.string().email().default("service@snapsteal.app"),
  /** "1" prints what schema:apply would change without changing anything. */
  DRY_RUN: z
    .string()
    .optional()
    .transform((v) => v === "1" || v === "true"),
  })
  .refine((v) => v.ADMIN_TOKEN || (v.ADMIN_EMAIL && v.ADMIN_PASSWORD), "Set ADMIN_TOKEN, or ADMIN_EMAIL and ADMIN_PASSWORD");

export const env = envSchema.parse({
  DIRECTUS_URL: process.env.DIRECTUS_URL,
  ADMIN_EMAIL: process.env.ADMIN_EMAIL,
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
  ADMIN_TOKEN: process.env.ADMIN_TOKEN || undefined,
  APP_NAME: process.env.APP_NAME || undefined,
  SERVICE_ACCOUNT_EMAIL: process.env.SERVICE_ACCOUNT_EMAIL || undefined,
  DRY_RUN: process.env.DRY_RUN,
});

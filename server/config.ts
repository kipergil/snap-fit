import { z } from "zod";
import type { Plan } from "../shared/enums.js";
import {
  DEFAULT_GUEST_IP_DAILY_LIMIT,
  DEFAULT_FREE_HISTORY_DAYS,
  DEFAULT_FREE_SAVED_LIMIT,
  DEFAULT_ITEM_CALLS_FREE,
  DEFAULT_ITEM_CALLS_PER_SCAN,
  DEFAULT_LIMITS,
  DEFAULT_PASS_DAYS,
  type PlanLimit,
} from "../shared/plans.js";

/**
 * Every setting the server reads, in one place. Credentials are optional at
 * startup so the app still boots before they're set: each feature returns a
 * clear "not configured" error instead (same approach as pintogather).
 * See .env.example for what each one is and where to get it.
 */
const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));
const int = (fallback: number) => z.coerce.number().int().min(0).default(fallback);

const envSchema = z.object({
  // Directus (data store)
  DIRECTUS_URL: optional,
  DIRECTUS_SERVICE_TOKEN: optional,

  // Clerk (sign-in). @clerk/express also reads these two directly.
  CLERK_PUBLISHABLE_KEY: optional,
  CLERK_SECRET_KEY: optional,
  CLERK_WEBHOOK_SIGNING_SECRET: optional,

  // Stripe (subscriptions). One recurring Price per plan and currency.
  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  STRIPE_PRICE_BASIC_GBP: optional,
  STRIPE_PRICE_BASIC_TRY: optional,
  STRIPE_PRICE_PREMIUM_GBP: optional,
  STRIPE_PRICE_PREMIUM_TRY: optional,
  // Plus yearly, and the one-off 7-day Pass.
  STRIPE_PRICE_BASIC_GBP_YEAR: optional,
  STRIPE_PRICE_BASIC_TRY_YEAR: optional,
  STRIPE_PRICE_PASS_GBP: optional,
  STRIPE_PRICE_PASS_TRY: optional,
  // Test billing: upgrades are approved at once with no payment (see server/lib/mock-billing.ts).
  BILLING_MOCK: z
    .string()
    .optional()
    .transform((v) => v === "true" || v === "1"),

  // Claude (outfit scanning)
  ANTHROPIC_API_KEY: optional,
  SNAPFIT_MODEL: z.string().default("claude-sonnet-5-5"),
  SNAPFIT_EFFORT: z.enum(["low", "medium", "high", "xhigh", "max"]).default("low"),
  SNAPFIT_MAX_TOKENS: int(8000),
  // Deep scan for Pass / Plus / Premium: more effort (which uses more of the token budget) and optionally another model.
  SNAPFIT_EFFORT_PAID: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
  SNAPFIT_MAX_TOKENS_PAID: int(12000),
  SNAPFIT_DEEP_MODEL: optional,

  // Affiliate product catalogue (own Postgres, see catalogue/). Unset: shop search links only.
  CATALOGUE_DATABASE_URL: optional,
  CATALOGUE_RESULTS: z.coerce.number().int().min(1).max(12).default(6),

  // App
  APP_BASE_URL: z.string().url().default("https://www.snapsteal.xyz"),
  GUEST_HASH_SALT: z.string().default("snapsteal-dev-salt"),
  ADMIN_EMAILS: z.string().default(""),

  // Plan limits (scans per window, see shared/plans.ts)
  GUEST_SCAN_LIMIT: int(DEFAULT_LIMITS.guest.scans),
  GUEST_IP_DAILY_LIMIT: int(DEFAULT_GUEST_IP_DAILY_LIMIT),
  FREE_SCANS_PER_DAY: int(DEFAULT_LIMITS.free.scans),
  BASIC_SCANS_PER_DAY: int(DEFAULT_LIMITS.basic.scans),
  PREMIUM_SCANS_PER_HOUR: int(DEFAULT_LIMITS.premium.scans),
  PASS_SCANS_PER_DAY: int(DEFAULT_LIMITS.pass.scans),
  // Plus free trial for a first subscription (0 turns it off).
  PLUS_TRIAL_DAYS: z.coerce.number().int().min(0).max(30).default(3),
  PASS_DAYS: z.coerce.number().int().min(1).max(365).default(DEFAULT_PASS_DAYS),
  ITEM_CALLS_PER_SCAN: int(DEFAULT_ITEM_CALLS_PER_SCAN),
  ITEM_CALLS_FREE: int(DEFAULT_ITEM_CALLS_FREE),
  FREE_HISTORY_DAYS: int(DEFAULT_FREE_HISTORY_DAYS),
  FREE_SAVED_LIMIT: int(DEFAULT_FREE_SAVED_LIMIT),
  FREE_LIST_LIMIT: int(1),
});

export type AppConfig = z.infer<typeof envSchema> & {
  limits: Record<Plan | "guest", PlanLimit>;
  clerkEnabled: boolean;
  adminEmails: string[];
};

let cached: AppConfig | null = null;

export function config(): AppConfig {
  if (cached) return cached;
  const env = envSchema.parse(process.env);
  cached = {
    ...env,
    limits: {
      guest: { scans: env.GUEST_SCAN_LIMIT, window: "total" },
      free: { scans: env.FREE_SCANS_PER_DAY, window: "day" },
      pass: { scans: env.PASS_SCANS_PER_DAY, window: "day" },
      basic: { scans: env.BASIC_SCANS_PER_DAY, window: "day" },
      premium: { scans: env.PREMIUM_SCANS_PER_HOUR, window: "hour" },
    },
    clerkEnabled: Boolean(env.CLERK_PUBLISHABLE_KEY && env.CLERK_SECRET_KEY),
    adminEmails: env.ADMIN_EMAILS.split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  };
  return cached;
}

/** Test helper: forget the parsed env so a test can change process.env. */
export function resetConfigForTests(): void {
  cached = null;
}

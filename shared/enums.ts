/**
 * Every fixed value list SnapSteal stores, in one place. The Directus schema
 * (directus/src/schema/definitions.ts) builds its select-dropdown choices
 * from these same arrays, so the database and the API can't drift apart.
 */

/**
 * "pass" is never stored as a user's subscription plan: it's what a user is on
 * while their 7-day Pass (snapsteal_users.pass_until) is running. It is logged
 * on AI calls so pass usage and cost can be reported.
 */
export const PLANS = ["free", "pass", "basic", "premium"] as const;
export type Plan = (typeof PLANS)[number];

/** Plans sold as a Stripe subscription ("basic" is shown as Plus). */
export const PAID_PLANS = ["basic", "premium"] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];

/** What /api/billing/checkout sells: the one-off Pass or a subscription. */
export const CHECKOUT_PLANS = ["pass", "basic", "premium"] as const;
export type CheckoutPlan = (typeof CHECKOUT_PLANS)[number];

export const BILLING_INTERVALS = ["month", "year"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export const COUNTRIES = ["uk", "tr"] as const;
export type Country = (typeof COUNTRIES)[number];

/** The client uses "" for "anyone"; Directus stores it as "any". */
export const DEPARTMENTS = ["any", "women", "men"] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const USER_STATUS = ["active", "suspended"] as const;
export type UserStatus = (typeof USER_STATUS)[number];

export const AI_CALL_KINDS = ["outfit", "item"] as const;
export type AiCallKind = (typeof AI_CALL_KINDS)[number];

/**
 * pending: reserved before Claude is called (counts, so two taps at once
 * can't both slip past the limit). ok/empty: finished and counted.
 * failed: our side or the model failed; not counted.
 */
export const AI_CALL_STATUS = ["pending", "ok", "empty", "failed"] as const;
export type AiCallStatus = (typeof AI_CALL_STATUS)[number];
export const COUNTED_AI_CALL_STATUS: readonly AiCallStatus[] = ["pending", "ok", "empty"];

export const ITEM_SOURCES = ["ai", "drawn", "sample"] as const;
export const ITEM_MATCH = ["common", "distinctive"] as const;
export const SHOP_TIERS = ["best", "less", "used"] as const;

/**
 * What a user is shopping for, asked once after their first scan. Used to
 * tune results (pre-loved first for thrift/resell) and to split KPIs.
 */
export const INTENTS = ["event", "thrift", "resell", "browse"] as const;
export type Intent = (typeof INTENTS)[number];
/** Paywall A/B test: which offer leads when the user hasn't told us their intent. */
export const PAYWALL_VARIANTS = ["pass", "plus"] as const;
export type PaywallVariant = (typeof PAYWALL_VARIANTS)[number];

/** Intents that put the pre-loved tier first. */
export const PRELOVED_FIRST_INTENTS: readonly Intent[] = ["thrift", "resell"];

/** KPI / usage events the client may record through POST /api/events. */
export const EVENT_TYPES = [
  "shop_click",
  "save",
  "unsave",
  "copy_list",
  "copy_query",
  "scan_open",
  "scan_delete",
  "plans_view",
  "checkout_start",
  "signin_prompt",
  "limit_hit",
  "intent_set",
  "paywall_view",
  "paywall_dismiss",
  "product_view",
  "product_click",
  "share_import",
  "share_link",
  "install_prompt",
  "app_install",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const TIMEZONES: Record<Country, string> = {
  uk: "Europe/London",
  tr: "Europe/Istanbul",
};

export const CURRENCIES: Record<Country, "gbp" | "try"> = {
  uk: "gbp",
  tr: "try",
};

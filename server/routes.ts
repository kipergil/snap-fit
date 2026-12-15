import { Router, type Request } from "express";
import { z } from "zod";
import { BILLING_INTERVALS, CHECKOUT_PLANS, COUNTRIES, INTENTS, type Country } from "../shared/enums.js";
import { effectivePlan, extendPass, isPaidPlan, planCatalog } from "../shared/plans.js";
import { withClickref } from "../shared/catalogue.js";
import { itemPrompt, parseModelJson, resultStatus, scanPrompt } from "../shared/prompts.js";
import { getCurrentUser, requireCurrentUser } from "./clerkAuth.js";
import { config } from "./config.js";
import { analyseImage } from "./lib/anthropic.js";
import { catalogueConfigured } from "./lib/catalogue.js";
import { directusConfigured } from "./lib/directus.js";
import { guestKeys } from "./lib/guest.js";
import { HttpError, route } from "./lib/http.js";
import { isMockSubscription, mockSubscriptionFields } from "./lib/mock-billing.js";
import { billingMode, billingOffers, getStripe, passPriceFor, priceFor } from "./lib/stripe.js";
import { eventsBody, recordEvents } from "./services/events.js";
import { goQuery, matchBody, matchProducts, recordClick } from "./services/catalogue.js";
import { deleteList, listInput, listLists, putList } from "./services/lists.js";
import { monthStats } from "./services/stats.js";
import {
  deleteAllScans,
  deleteSaved,
  deleteScan,
  getScan,
  listSaved,
  listScans,
  putSaved,
  putScan,
  savedInput,
  scanInput,
} from "./services/history.js";
import { getQuota, reserveCall, settleCall, type Caller } from "./services/usage.js";
import { deleteUser, publicUser, updateUser, type User } from "./services/users.js";

export const router = Router();

async function callerFor(req: Request): Promise<Caller> {
  const user = directusConfigured() ? await getCurrentUser(req) : null;
  return { user, guest: guestKeys(req) };
}

/** Plan limits are only enforced (and shown) when both Clerk and Directus are configured. */
const accountsOn = () => config().clerkEnabled && directusConfigured();

const regionParam = (value: unknown): Country =>
  typeof value === "string" && (COUNTRIES as readonly string[]).includes(value) ? (value as Country) : "uk";

/* ---------- public config ---------- */

router.get(
  "/config",
  route(async (_req, res) => {
    const c = config();
    res.json({
      clerkPublishableKey: c.clerkEnabled ? c.CLERK_PUBLISHABLE_KEY : null,
      accounts: accountsOn(),
      billing: billingMode() !== "off",
      billingMode: billingMode(),
      offers: billingOffers(),
      trialDays: c.PLUS_TRIAL_DAYS,
      plans: planCatalog(c.limits, c.PASS_DAYS),
      catalogue: catalogueConfigured(),
      itemCallsPerScan: c.ITEM_CALLS_PER_SCAN,
      perks: {
        itemCallsFree: c.ITEM_CALLS_FREE,
        itemCallsPaid: c.ITEM_CALLS_PER_SCAN,
        historyDays: c.FREE_HISTORY_DAYS,
        savedLimit: c.FREE_SAVED_LIMIT,
        listLimit: c.FREE_LIST_LIMIT,
      },
    });
  }),
);

/** Free's history window and saved-piece cap; null on paid plans (or before limits are switched on). */
function freeLimits(user: User): { historyDays: number; savedLimit: number; listLimit: number } | null {
  if (!accountsOn() || isPaidPlan(effectivePlan(user))) return null;
  return { historyDays: config().FREE_HISTORY_DAYS, savedLimit: config().FREE_SAVED_LIMIT, listLimit: config().FREE_LIST_LIMIT };
}

/* ---------- account / profile ---------- */

router.get(
  "/me",
  route(async (req, res) => {
    const caller = await callerFor(req);
    const region = regionParam(req.query.region);
    const quota = accountsOn() ? await getQuota(caller, caller.user?.country ?? region) : null;
    res.json({ user: caller.user ? publicUser(caller.user) : null, quota });
  }),
);

const utmValue = z
  .string()
  .max(64)
  .regex(/^[\w.\-+ ]*$/)
  .nullish();

router.get(
  "/me/stats",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    res.json({ stats: await monthStats(user) });
  }),
);

const profilePatch = z.object({
  country: z.enum(COUNTRIES).optional(),
  department: z.enum(["", "any", "women", "men"]).optional(),
  prefs: z
    .object({
      price: z.record(z.tuple([z.number(), z.number()])).optional(),
      shops: z.record(z.array(z.string().max(40)).max(60)).optional(),
    })
    .nullish(),
  intent: z.enum(INTENTS).nullish(),
  // First-touch attribution: only stored when the account has none yet.
  utm: z.object({ source: utmValue, campaign: utmValue }).nullish(),
});

router.patch(
  "/me",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    const body = profilePatch.parse(req.body);
    const updated = await updateUser(user.id, {
      ...(body.country && { country: body.country }),
      ...(body.department !== undefined && { department: body.department === "" ? "any" : body.department }),
      ...(body.prefs !== undefined && { prefs: body.prefs ?? null }),
      ...(body.intent !== undefined && { intent: body.intent ?? null }),
      ...(body.utm && !user.utm_source && !user.utm_campaign && {
        utm_source: body.utm.source || null,
        utm_campaign: body.utm.campaign || null,
      }),
    });
    res.json({ user: publicUser(updated) });
  }),
);

/** Deletes SnapSteal's data for this user (scans, items, saved looks cascade). The Clerk account is the user's to delete in Clerk's profile screen. */
router.delete(
  "/me",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    const stripe = getStripe();
    if (stripe && user.stripe_subscription_id && !isMockSubscription(user.stripe_subscription_id) && ["active", "trialing", "past_due"].includes(user.stripe_subscription_status ?? "")) {
      await stripe.subscriptions.cancel(user.stripe_subscription_id).catch((e) => console.warn("Cancel on delete failed", e));
    }
    await deleteUser(user.id);
    res.json({ deleted: true });
  }),
);

/* ---------- scanning ---------- */

const scanBody = z.object({
  kind: z.enum(["outfit", "item"]),
  region: z.enum(COUNTRIES),
  dept: z.enum(["", "women", "men"]).default(""),
  image: z.string().min(100).max(5_000_000),
  scanId: z.string().max(64).nullish(),
});

router.post(
  "/scan",
  route(async (req, res) => {
    const body = scanBody.parse(req.body);
    const image = body.image.replace(/^data:image\/\w+;base64,/, "");
    const prompt = body.kind === "outfit" ? scanPrompt(body.region, body.dept) : itemPrompt(body.region, body.dept);

    if (!directusConfigured()) {
      // Before accounts are set up the app still scans, unmetered, like before.
      const result = await analyseImage(prompt, image);
      res.json({ result: parseModelJson(result.text) ?? {}, quota: null });
      return;
    }

    const caller = await callerFor(req);
    const reservation = await reserveCall(caller, { kind: body.kind, region: body.region, scanClientId: body.scanId ?? null });
    try {
      const result = await analyseImage(prompt, image, { deep: reservation.deep });
      await settleCall(reservation, {
        status: resultStatus(body.kind, result.text),
        model: result.model,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      });
      const quota = accountsOn() ? await getQuota(caller, caller.user?.country ?? body.region) : null;
      res.json({ result: parseModelJson(result.text) ?? {}, quota, deep: reservation.deep });
    } catch (error) {
      await settleCall(reservation, { status: "failed", error: error instanceof Error ? error.message : String(error) }).catch(
        () => undefined,
      );
      throw error;
    }
  }),
);

/* ---------- history ---------- */

router.get(
  "/scans",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    res.json(await listScans(user.id, { sinceDays: freeLimits(user)?.historyDays }));
  }),
);

router.get(
  "/scans/:clientId",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    res.json({ scan: await getScan(user.id, req.params.clientId, { sinceDays: freeLimits(user)?.historyDays }) });
  }),
);

router.put(
  "/scans/:clientId",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    res.json(await putScan(user.id, req.params.clientId, scanInput.parse(req.body)));
  }),
);

router.delete(
  "/scans/:clientId",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    await deleteScan(user.id, req.params.clientId);
    res.json({ deleted: true });
  }),
);

router.delete(
  "/scans",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    await deleteAllScans(user.id);
    res.json({ deleted: true });
  }),
);

/* ---------- saved looks ---------- */

router.get(
  "/saved",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    res.json({ saved: await listSaved(user.id) });
  }),
);

router.put(
  "/saved/:clientId",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    res.json(await putSaved(user.id, req.params.clientId, savedInput.parse(req.body), freeLimits(user)?.savedLimit));
  }),
);

router.delete(
  "/saved/:clientId",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    await deleteSaved(user.id, req.params.clientId);
    res.json({ deleted: true });
  }),
);

/* ---------- occasion lists ---------- */

router.get(
  "/lists",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    res.json({ lists: await listLists(user.id) });
  }),
);

router.put(
  "/lists/:clientId",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    res.json(await putList(user.id, req.params.clientId, listInput.parse(req.body), freeLimits(user)?.listLimit));
  }),
);

router.delete(
  "/lists/:clientId",
  route(async (req, res) => {
    const user = await requireCurrentUser(req);
    await deleteList(user.id, req.params.clientId);
    res.json({ deleted: true });
  }),
);

/* ---------- affiliate products (roadmap #1, P0) ---------- */

// Real in-stock products for one scanned piece. Cheap (one indexed query), so no scan quota.
router.post(
  "/match",
  route(async (req, res) => {
    if (!catalogueConfigured()) {
      res.json({ off: true, best: [], less: [] });
      return;
    }
    res.set("Cache-Control", "private, max-age=600");
    res.json(await matchProducts(matchBody.parse(req.body)));
  }),
);

// Product link: logs the click, then sends the shopper on to the retailer through the affiliate network.
router.get(
  "/go/:productId",
  route(async (req, res) => {
    const id = Number(req.params.productId);
    if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(404, "Product not found");
    const caller = await callerFor(req).catch(() => null);
    const hit = await recordClick(id, goQuery.parse(req.query), caller?.user?.id ?? null);
    if (!hit) throw new HttpError(404, "Product not found");
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer-when-downgrade");
    res.redirect(302, withClickref(hit.link, hit.clickId));
  }),
);

/* ---------- KPI events ---------- */

router.post(
  "/events",
  route(async (req, res) => {
    if (!directusConfigured()) {
      res.status(204).end();
      return;
    }
    const body = eventsBody.parse(req.body);
    const events = "events" in body ? body.events : [body];
    await recordEvents(await callerFor(req), events);
    res.status(204).end();
  }),
);

/* ---------- billing ---------- */

const checkoutBody = z.object({
  plan: z.enum(CHECKOUT_PLANS),
  interval: z.enum(BILLING_INTERVALS).default("month"),
  lang: z.enum(["en", "tr"]).optional(),
});
// Stripe's hosted pages follow the app's UI language.
const stripeLocale = (lang?: string) => (lang === "tr" ? ("tr" as const) : ("en-GB" as const));
const mockCheckoutBody = z.object({
  plan: z.enum(["free", ...CHECKOUT_PLANS] as const),
  interval: z.enum(BILLING_INTERVALS).default("month"),
});
const hasLiveSubscription = (user: User) =>
  user.plan !== "free" && ["active", "trialing", "past_due"].includes(user.stripe_subscription_status ?? "");

router.post(
  "/billing/checkout",
  route(async (req, res) => {
    const mode = billingMode();
    if (mode === "off") throw new HttpError(503, "Upgrades aren't available yet.");
    const user = await requireCurrentUser(req);

    // Test billing: approve straight away. Any plan, including back to free, so switching can be tried too.
    if (mode === "mock") {
      const { plan, interval } = mockCheckoutBody.parse(req.body);
      const trial = plan !== "free" && plan !== "pass" && publicUser(user).trialAvailable;
      const updated =
        plan === "pass"
          ? await updateUser(user.id, { pass_until: extendPass(user.pass_until, config().PASS_DAYS) })
          : await updateUser(user.id, {
              ...mockSubscriptionFields(plan, user.id, new Date(), interval),
              ...(trial && {
                stripe_subscription_status: "trialing",
                current_period_end: extendPass(null, config().PLUS_TRIAL_DAYS),
                trial_used_at: new Date().toISOString(),
              }),
            });
      res.json({ mock: true, user: publicUser(updated) });
      return;
    }

    const stripe = getStripe()!;
    const { plan, interval, lang } = checkoutBody.parse(req.body);

    const price = plan === "pass" ? passPriceFor(user.country) : priceFor(plan, user.country, interval);
    if (!price) throw new HttpError(503, "That plan isn't available yet.");

    // One subscription per user: plan changes and cancellations go through the portal. A Pass can be bought on top.
    if (plan !== "pass" && hasLiveSubscription(user)) {
      throw new HttpError(409, "You already have a plan. Change it in Manage billing.", { needs: "portal" });
    }

    let customerId = user.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email ?? undefined,
        name: user.full_name ?? undefined,
        metadata: { snapsteal_user_id: user.id, clerk_user_id: user.clerk_user_id },
      });
      customerId = customer.id;
      await updateUser(user.id, { stripe_customer_id: customerId });
    }

    const base = config().APP_BASE_URL.replace(/\/$/, "");
    const session =
      plan === "pass"
        ? await stripe.checkout.sessions.create({
            mode: "payment",
            customer: customerId,
            client_reference_id: user.id,
            line_items: [{ price, quantity: 1 }],
            allow_promotion_codes: true,
            locale: stripeLocale(lang),
            metadata: { snapsteal_user_id: user.id, kind: "pass" },
            success_url: `${base}/?checkout=success&kind=pass`,
            cancel_url: `${base}/?checkout=cancel`,
          })
        : await stripe.checkout.sessions.create({
            mode: "subscription",
            customer: customerId,
            client_reference_id: user.id,
            line_items: [{ price, quantity: 1 }],
            allow_promotion_codes: true,
            locale: stripeLocale(lang),
            subscription_data: {
              metadata: { snapsteal_user_id: user.id, plan, interval },
              ...(publicUser(user).trialAvailable && { trial_period_days: config().PLUS_TRIAL_DAYS }),
            },
            success_url: `${base}/?checkout=success`,
            cancel_url: `${base}/?checkout=cancel`,
          });
    res.json({ url: session.url });
  }),
);

router.post(
  "/billing/portal",
  route(async (req, res) => {
    const stripe = getStripe();
    if (!stripe) throw new HttpError(503, "Billing isn't available yet.");
    const user = await requireCurrentUser(req);
    if (!user.stripe_customer_id) throw new HttpError(400, "You don't have a plan to manage yet.");
    const session = await stripe.billingPortal.sessions.create({
      customer: user.stripe_customer_id,
      locale: stripeLocale(typeof req.body?.lang === "string" ? req.body.lang : undefined),
      return_url: `${config().APP_BASE_URL.replace(/\/$/, "")}/?billing=return`,
    });
    res.json({ url: session.url });
  }),
);

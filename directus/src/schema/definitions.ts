import {
  AI_CALL_KINDS,
  AI_CALL_STATUS,
  COUNTRIES,
  DEPARTMENTS,
  EVENT_TYPES,
  INTENTS,
  PAYWALL_VARIANTS,
  ITEM_MATCH,
  ITEM_SOURCES,
  PLANS,
  SHOP_TIERS,
  USER_STATUS,
} from "../../../shared/enums.js";
import {
  booleanField,
  dateCreatedField,
  dateField,
  dateUpdatedField,
  idField,
  integerField,
  jsonField,
  longTextField,
  m2o,
  selectField,
  textField,
} from "./presets.js";
import type { CollectionDefinition } from "./types.js";

/**
 * SnapSteal's collections. Every name starts with `snapsteal_` because this
 * Directus instance is shared with other projects (PinGather, HRC,
 * LocalRater, ...). SnapSteal deliberately does NOT add fields to
 * directus_users: PinGather already keeps its own plan, Stripe and Clerk
 * fields there, and sharing them would let one app's subscription unlock the
 * other's.
 *
 * Linkage:
 *   snapsteal_users 1─* snapsteal_scans 1─* snapsteal_scan_items
 *   snapsteal_users 1─* snapsteal_saved_items *─1 snapsteal_scan_items / snapsteal_scans
 *   snapsteal_users 1─* snapsteal_ai_calls *─1 snapsteal_scans          (usage + quota)
 *   snapsteal_users 1─* snapsteal_events   *─1 scans / scan_items / saved_items (KPIs)
 *
 * Deleting a user removes their scans, items and saved pieces (CASCADE);
 * their AI calls and events stay as anonymous usage stats (SET NULL).
 */

export const usersCollection: CollectionDefinition = {
  collection: "snapsteal_users",
  icon: "person",
  note: "SnapSteal accounts, one per Clerk user: profile, defaults, plan and Stripe billing state.",
  displayTemplate: "{{email}} ({{plan}})",
  fields: [
    idField(),
    textField("clerk_user_id", { required: true, unique: true, note: "Clerk user id (external identity)." }),
    textField("email", { nullable: true }),
    textField("full_name", { nullable: true }),
    longTextField("avatar_url", { note: "Profile image URL from Clerk." }),
    selectField("country", COUNTRIES, { defaultValue: "uk", nullable: false, note: "Default shopping country." }),
    selectField("department", DEPARTMENTS, { defaultValue: "any", nullable: false, note: "Default department." }),
    jsonField("prefs", { note: "Price range and shop on/off choices per country." }),
    selectField("plan", PLANS, { defaultValue: "free", nullable: false, note: "The scan-limit gate. Set by the Stripe webhook." }),
    selectField("status", USER_STATUS, { defaultValue: "active", nullable: false }),
    booleanField("is_admin", false, "Granted to ADMIN_EMAILS on sign-in."),
    textField("stripe_customer_id", { unique: true, nullable: true, note: "Stripe Customer id, set at first checkout." }),
    textField("stripe_subscription_id", { nullable: true }),
    textField("stripe_subscription_status", { nullable: true, note: "active / past_due / canceled ... (plan is the real gate)." }),
    dateField("current_period_end", { note: "When the current paid period ends or renews." }),
    dateField("pass_until", { note: "When their 7-day Pass ends (one-off purchase; extends on repeat buys)." }),
    dateField("trial_used_at", { note: "When they started their one Plus free trial." }),
    textField("pass_session_id", { nullable: true, maxLength: 128, note: "Last Stripe Checkout session that granted a Pass (stops double grants)." }),
    selectField("intent", INTENTS, { nullable: true, note: "What they're shopping for (asked after the first scan)." }),
    textField("utm_source", { nullable: true, maxLength: 64, note: "First-touch utm_source." }),
    textField("utm_campaign", { nullable: true, maxLength: 64, note: "First-touch utm_campaign." }),
    dateCreatedField(),
    dateUpdatedField(),
  ],
  relationFields: [],
};

const scanUser = m2o("snapsteal_scans", "user", "snapsteal_users", {
  required: true,
  nullable: false,
  template: "{{email}}",
  oneField: "scans",
  onDelete: "CASCADE",
});

export const scansCollection: CollectionDefinition = {
  collection: "snapsteal_scans",
  icon: "photo_camera",
  note: "A user's scan history: the photo (faces pixelated before upload) and what was found.",
  displayTemplate: "{{item_count}} pieces · {{region}}",
  sortField: undefined,
  fields: [
    idField(),
    textField("client_id", { required: true, maxLength: 64, indexed: true, note: "Id the app gave this scan; unique per user." }),
    selectField("region", COUNTRIES, { defaultValue: "uk", nullable: false }),
    selectField("department", DEPARTMENTS, { nullable: true }),
    textField("lang", { nullable: true, maxLength: 32 }),
    integerField("width", { defaultValue: null }),
    integerField("height", { defaultValue: null }),
    longTextField("photo", { note: "JPEG data URL, faces pixelated, about 720px." }),
    longTextField("thumb", { note: "Small JPEG data URL for the history grid." }),
    jsonField("faces", { note: "Face boxes as fractions of the image." }),
    textField("quality", { nullable: true, maxLength: 32 }),
    integerField("item_count", { defaultValue: 0, nullable: false }),
    dateCreatedField(),
    dateUpdatedField(),
  ],
  relationFields: [scanUser],
};

export const scanItemsCollection: CollectionDefinition = {
  collection: "snapsteal_scan_items",
  icon: "checkroom",
  note: "Each garment found in a scan, with the attributes used to build shop searches.",
  displayTemplate: "{{name}}",
  sortField: "position",
  fields: [
    idField(),
    textField("client_id", { required: true, maxLength: 64, indexed: true, note: "Id the app gave this item; unique within its scan." }),
    integerField("position", { defaultValue: 0, nullable: false }),
    textField("name", { required: true }),
    textField("category", { nullable: true, maxLength: 32, indexed: true }),
    textField("noun", { nullable: true }),
    textField("colour", { nullable: true }),
    textField("material", { nullable: true }),
    textField("fit", { nullable: true }),
    textField("brand", { nullable: true }),
    selectField("match", ITEM_MATCH, { nullable: true }),
    textField("details", { nullable: true }),
    jsonField("keywords"),
    jsonField("box", { note: "[x, y, w, h] as fractions of the photo." }),
    jsonField("pt", { note: "Tag position [x, y], optional." }),
    textField("lang", { nullable: true, maxLength: 32 }),
    jsonField("tr", { note: "Turkish search words: {noun, colour, material, fit, keywords}." }),
    selectField("source", ITEM_SOURCES, { defaultValue: "ai", nullable: true }),
    dateCreatedField(),
  ],
  relationFields: [
    m2o("snapsteal_scan_items", "scan", "snapsteal_scans", {
      required: true,
      nullable: false,
      template: "{{client_id}}",
      oneField: "items",
      onDelete: "CASCADE",
    }),
    m2o("snapsteal_scan_items", "user", "snapsteal_users", {
      required: true,
      nullable: false,
      template: "{{email}}",
      onDelete: "CASCADE",
    }),
  ],
};

export const savedItemsCollection: CollectionDefinition = {
  collection: "snapsteal_saved_items",
  icon: "favorite",
  note: "Pieces a user hearted. Keeps a snapshot so it survives the scan being deleted.",
  displayTemplate: "{{item.name}}",
  fields: [
    idField(),
    textField("client_id", { required: true, maxLength: 160, indexed: true, note: "Id the app gave this saved piece; unique per user." }),
    selectField("region", COUNTRIES, { nullable: true }),
    longTextField("crop", { note: "Small JPEG data URL of the piece." }),
    jsonField("item", { note: "Snapshot of the item when it was saved." }),
    textField("list", { nullable: true, maxLength: 64, indexed: true, note: "client_id of the occasion list it's in (snapsteal_lists), if any." }),
    dateCreatedField(),
  ],
  relationFields: [
    m2o("snapsteal_saved_items", "user", "snapsteal_users", {
      required: true,
      nullable: false,
      template: "{{email}}",
      oneField: "saved_items",
      onDelete: "CASCADE",
    }),
    m2o("snapsteal_saved_items", "scan", "snapsteal_scans", {
      template: "{{client_id}}",
      oneField: "saved_items",
      onDelete: "SET NULL",
    }),
    m2o("snapsteal_saved_items", "scan_item", "snapsteal_scan_items", {
      template: "{{name}}",
      oneField: "saves",
      onDelete: "SET NULL",
    }),
  ],
};

export const aiCallsCollection: CollectionDefinition = {
  collection: "snapsteal_ai_calls",
  icon: "bolt",
  note: "One row per Claude call: the usage log behind the plan limits, and the real cost per scan. No photos or results.",
  displayTemplate: "{{kind}} · {{status}} · {{plan}}",
  fields: [
    idField(),
    textField("scan_client_id", { nullable: true, maxLength: 64, indexed: true }),
    textField("guest_device", { nullable: true, maxLength: 64, indexed: true, note: "Hashed device id, guests only." }),
    textField("guest_ip", { nullable: true, maxLength: 64, indexed: true, note: "Hashed IP, guests only." }),
    selectField("kind", AI_CALL_KINDS, { defaultValue: "outfit", nullable: false }),
    selectField("status", AI_CALL_STATUS, { defaultValue: "pending", nullable: false }),
    selectField("plan", ["guest", ...PLANS], { nullable: false, defaultValue: "guest" }),
    selectField("region", COUNTRIES, { defaultValue: "uk", nullable: false }),
    textField("day", { required: true, maxLength: 10, indexed: true, note: "Local date (YYYY-MM-DD) in the user's country." }),
    textField("model", { nullable: true, maxLength: 64 }),
    booleanField("deep", false, "Deep scan (paid plans: higher effort)."),
    integerField("input_tokens", { defaultValue: null }),
    integerField("output_tokens", { defaultValue: null }),
    integerField("duration_ms", { defaultValue: null }),
    textField("error", { nullable: true }),
    dateCreatedField({ indexed: true }),
    dateUpdatedField(),
  ],
  relationFields: [
    m2o("snapsteal_ai_calls", "user", "snapsteal_users", {
      template: "{{email}}",
      oneField: "ai_calls",
      onDelete: "SET NULL",
    }),
    m2o("snapsteal_ai_calls", "scan", "snapsteal_scans", {
      template: "{{client_id}}",
      oneField: "ai_calls",
      onDelete: "SET NULL",
    }),
  ],
};

export const eventsCollection: CollectionDefinition = {
  collection: "snapsteal_events",
  icon: "ads_click",
  note: "Usage and KPI events: shop clicks, saves, plan views, checkouts.",
  displayTemplate: "{{type}} · {{shop}}",
  fields: [
    idField(),
    selectField("type", EVENT_TYPES, { nullable: false, defaultValue: "shop_click" }),
    textField("guest_device", { nullable: true, maxLength: 64, indexed: true, note: "Hashed device id, guests only." }),
    textField("shop", { nullable: true, maxLength: 64, indexed: true }),
    selectField("tier", SHOP_TIERS, { nullable: true }),
    textField("query", { nullable: true, maxLength: 500, note: "The shop search text that was opened." }),
    selectField("region", COUNTRIES, { nullable: true }),
    selectField("intent", INTENTS, { nullable: true, note: "The user's shopping intent when this happened." }),
    textField("utm_source", { nullable: true, maxLength: 64, indexed: true, note: "First-touch utm_source." }),
    selectField("variant", PAYWALL_VARIANTS, { nullable: true, note: "Paywall A/B variant this device is in." }),
    dateCreatedField({ indexed: true }),
  ],
  relationFields: [
    m2o("snapsteal_events", "user", "snapsteal_users", { template: "{{email}}", oneField: "events", onDelete: "SET NULL" }),
    m2o("snapsteal_events", "scan", "snapsteal_scans", { template: "{{client_id}}", oneField: "events", onDelete: "SET NULL" }),
    m2o("snapsteal_events", "scan_item", "snapsteal_scan_items", { template: "{{name}}", oneField: "events", onDelete: "SET NULL" }),
    m2o("snapsteal_events", "saved_item", "snapsteal_saved_items", { template: "{{client_id}}", oneField: "events", onDelete: "SET NULL" }),
  ],
};

export const listsCollection: CollectionDefinition = {
  collection: "snapsteal_lists",
  icon: "checklist",
  note: "Occasion lists (\"Sarah's wedding\", \"Ibiza\") that saved pieces are grouped into.",
  displayTemplate: "{{emoji}} {{name}}",
  fields: [
    idField(),
    textField("client_id", { required: true, maxLength: 64, indexed: true, note: "Id the app gave this list; unique per user." }),
    textField("name", { required: true, maxLength: 60 }),
    textField("emoji", { nullable: true, maxLength: 16 }),
    dateCreatedField(),
  ],
  relationFields: [
    m2o("snapsteal_lists", "user", "snapsteal_users", {
      required: true,
      nullable: false,
      template: "{{email}}",
      oneField: "lists",
      onDelete: "CASCADE",
    }),
  ],
};

export const guidesCollection: CollectionDefinition = {
  collection: "snapsteal_guides",
  icon: "article",
  note: "Editorial guides for search (SEO). Written as drafts; the owner reviews and publishes. Not yet shown on the site.",
  displayTemplate: "{{lang}} · {{status}} · {{title}}",
  fields: [
    idField(),
    selectField("status", ["draft", "published", "archived"], { defaultValue: "draft", nullable: false }),
    selectField("lang", ["en", "tr"], { defaultValue: "en", nullable: false }),
    textField("slug", { required: true, maxLength: 120, indexed: true, note: "URL path it would be published at, e.g. /guides/find-clothes-from-instagram." }),
    textField("title", { required: true, maxLength: 120 }),
    textField("description", { nullable: true, maxLength: 200, note: "Meta description, 155 characters or fewer." }),
    textField("target_query", { nullable: true, maxLength: 160, note: "Main search it answers (docs/seo-audit.md cluster)." }),
    longTextField("body", { note: "Markdown. Links to landing pages; every factual claim has a source below." }),
    jsonField("sources", { note: "Public sources cited: [{title, url}]." }),
    dateCreatedField(),
    dateUpdatedField(),
  ],
  relationFields: [],
};

/** Order matters: collections are created before the relation pass, users first. */
export const allCollections: CollectionDefinition[] = [
  usersCollection,
  scansCollection,
  scanItemsCollection,
  savedItemsCollection,
  aiCallsCollection,
  eventsCollection,
  listsCollection,
  guidesCollection,
];

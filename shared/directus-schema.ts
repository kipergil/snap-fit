import type {
  AiCallKind,
  AiCallStatus,
  Country,
  Department,
  EventType,
  Intent,
  PaywallVariant,
  Plan,
  UserStatus,
} from "./enums.js";

/**
 * Typed shapes of SnapSteal's own Directus collections, as defined in
 * directus/src/schema/definitions.ts. Every collection is prefixed
 * `snapsteal_` because the Directus instance is shared with other projects;
 * SnapSteal never reads or writes directus_users or anyone else's data.
 */

export interface SnapStealUserRow {
  id: string;
  clerk_user_id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  country: Country;
  department: Department;
  prefs: { price?: Record<string, [number, number]>; shops?: Record<string, string[]> } | null;
  plan: Plan;
  status: UserStatus;
  is_admin: boolean;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  stripe_subscription_status: string | null;
  current_period_end: string | null;
  pass_until: string | null;
  pass_session_id: string | null;
  trial_used_at: string | null;
  intent: Intent | null;
  utm_source: string | null;
  utm_campaign: string | null;
  date_created: string | null;
  date_updated: string | null;
}

export interface SnapStealScanRow {
  id: string;
  user: string;
  client_id: string;
  region: Country;
  department: Department | null;
  lang: string | null;
  width: number | null;
  height: number | null;
  photo: string | null;
  thumb: string | null;
  faces: number[][] | null;
  quality: string | null;
  item_count: number;
  date_created: string | null;
  date_updated: string | null;
  items?: SnapStealScanItemRow[];
}

export interface SnapStealScanItemRow {
  id: string;
  scan: string;
  user: string;
  client_id: string;
  position: number;
  name: string;
  category: string | null;
  noun: string | null;
  colour: string | null;
  material: string | null;
  fit: string | null;
  brand: string | null;
  match: string | null;
  details: string | null;
  keywords: string[] | null;
  tr: { noun?: string | null; colour?: string | null; material?: string | null; fit?: string | null; keywords?: string[] | null } | null;
  box: number[] | null;
  pt: number[] | null;
  lang: string | null;
  source: string | null;
  date_created: string | null;
}

export interface SnapStealSavedItemRow {
  id: string;
  user: string;
  client_id: string;
  scan: string | null;
  scan_item: string | null;
  region: Country | null;
  crop: string | null;
  item: Record<string, unknown>;
  list: string | null;
  date_created: string | null;
}

export interface SnapStealListRow {
  id: string;
  user: string;
  client_id: string;
  name: string;
  emoji: string | null;
  date_created: string | null;
}

export interface SnapStealAiCallRow {
  id: string;
  user: string | null;
  scan: string | null;
  scan_client_id: string | null;
  guest_device: string | null;
  guest_ip: string | null;
  kind: AiCallKind;
  status: AiCallStatus;
  deep: boolean | null;
  plan: Plan | "guest";
  region: Country;
  day: string;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  duration_ms: number | null;
  error: string | null;
  date_created: string | null;
  date_updated: string | null;
}

export interface SnapStealEventRow {
  id: string;
  user: string | null;
  scan: string | null;
  scan_item: string | null;
  saved_item: string | null;
  guest_device: string | null;
  type: EventType;
  shop: string | null;
  tier: string | null;
  query: string | null;
  region: Country | null;
  intent: Intent | null;
  utm_source: string | null;
  variant: PaywallVariant | null;
  date_created: string | null;
}

export interface SnapStealSchema {
  snapsteal_users: SnapStealUserRow[];
  snapsteal_scans: SnapStealScanRow[];
  snapsteal_scan_items: SnapStealScanItemRow[];
  snapsteal_saved_items: SnapStealSavedItemRow[];
  snapsteal_ai_calls: SnapStealAiCallRow[];
  snapsteal_events: SnapStealEventRow[];
  snapsteal_lists: SnapStealListRow[];
}

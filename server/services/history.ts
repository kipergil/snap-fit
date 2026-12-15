import { aggregate, createItem, createItems, deleteItems, readItems, updateItem } from "@directus/sdk";
import { z } from "zod";
import { COUNTRIES } from "../../shared/enums.js";
import type { SnapStealSavedItemRow, SnapStealScanItemRow, SnapStealScanRow } from "../../shared/directus-schema.js";
import { getServiceDirectusClient } from "../lib/directus.js";
import { HttpError } from "../lib/http.js";
import { linkCallsToScan } from "./usage.js";

/**
 * Scan history and saved looks for signed-in users. The browser keeps its
 * own ids (client_id) so the same objects work offline in localStorage and
 * in Directus; rows are always looked up by (user, client_id).
 */

const SCANS = "snapsteal_scans" as const;
const ITEMS = "snapsteal_scan_items" as const;
const SAVED = "snapsteal_saved_items" as const;

const dataUrl = z
  .string()
  .max(400_000)
  .refine((v) => v.startsWith("data:image/jpeg;base64,") || v.startsWith("data:image/png;base64,"), "Expected a JPEG data URL");
const frac = z.coerce.number().min(0).max(1);
const box = z.array(frac).length(4);
const shortText = (max = 200) => z.string().max(max).nullish();

export const itemInput = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  category: shortText(40),
  noun: shortText(),
  colour: shortText(),
  material: shortText(),
  fit: shortText(),
  brand: shortText(),
  match: shortText(20),
  details: shortText(300),
  keywords: z.array(z.string().max(80)).max(5).nullish(),
  box: box.nullish(),
  pt: z.array(frac).length(2).nullish(),
  lang: shortText(40),
  // Turkish search words (noun, colour, material, fit, keywords) next to the English top-level ones.
  tr: z
    .object({
      name: shortText(),
      details: shortText(),
      noun: shortText(),
      colour: shortText(),
      material: shortText(),
      fit: shortText(),
      keywords: z.array(z.string().max(80)).max(5).nullish(),
    })
    .nullish(),
  source: z.enum(["ai", "drawn", "sample"]).nullish(),
});
export type ItemInput = z.infer<typeof itemInput>;

export const scanInput = z.object({
  region: z.enum(COUNTRIES),
  dept: z.enum(["", "women", "men"]).default(""),
  lang: shortText(40),
  w: z.coerce.number().int().min(0).max(20000).nullish(),
  h: z.coerce.number().int().min(0).max(20000).nullish(),
  img: dataUrl,
  thumb: dataUrl.nullish(),
  faces: z.array(box).max(20).default([]),
  quality: shortText(32),
  items: z.array(itemInput).max(20),
});
export type ScanInput = z.infer<typeof scanInput>;

export const savedInput = z.object({
  scanId: z.string().max(64).nullish(),
  itemId: z.string().max(64).nullish(),
  region: z.enum(COUNTRIES).nullish(),
  crop: dataUrl.nullish().or(z.literal("")),
  it: itemInput.passthrough(),
  list: z.string().max(64).nullish(),
});
export type SavedInput = z.infer<typeof savedInput>;

/* ---------- shapes the browser already understands ---------- */

function toClientItem(row: SnapStealScanItemRow) {
  return {
    id: row.client_id,
    name: row.name,
    category: row.category,
    noun: row.noun,
    colour: row.colour,
    material: row.material,
    fit: row.fit,
    brand: row.brand,
    match: row.match,
    details: row.details,
    keywords: row.keywords ?? [],
    box: row.box,
    pt: row.pt,
    lang: row.lang,
    tr: row.tr ?? null,
  };
}

function toClientScan(row: SnapStealScanRow, full: boolean) {
  const items = [...(row.items ?? [])].sort((a, b) => a.position - b.position).map(toClientItem);
  return {
    id: row.client_id,
    t: row.date_created ? new Date(row.date_created).getTime() : Date.now(),
    region: row.region,
    dept: row.department === "any" ? "" : row.department,
    lang: row.lang,
    w: row.width,
    h: row.height,
    img: full ? row.photo : row.thumb || row.photo,
    full,
    faces: row.faces ?? [],
    items,
  };
}

function toClientSaved(row: SnapStealSavedItemRow) {
  const it = row.item as Record<string, unknown>;
  return {
    id: row.client_id,
    src: it?.id ?? null,
    t: row.date_created ? new Date(row.date_created).getTime() : Date.now(),
    region: row.region,
    crop: row.crop ?? "",
    it,
    list: row.list ?? null,
  };
}

/* ---------- scans ---------- */

async function findScan(userId: string, clientId: string): Promise<SnapStealScanRow | null> {
  const rows = await getServiceDirectusClient().request(
    readItems(SCANS, {
      filter: { _and: [{ user: { _eq: userId } }, { client_id: { _eq: clientId } }] },
      fields: ["id", "client_id"],
      limit: 1,
    }),
  );
  return (rows[0] as SnapStealScanRow | undefined) ?? null;
}

const SCAN_LIST_FIELDS = [
  "id",
  "client_id",
  "region",
  "department",
  "lang",
  "width",
  "height",
  "thumb",
  "faces",
  "date_created",
  "items.*",
] as const;

const sinceFilter = (days: number | undefined) =>
  days ? [{ date_created: { _gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString() } }] : [];

/**
 * Recent scans. With `sinceDays` (Free) older scans are kept but not returned;
 * `hiddenCount` says how many, so the app can offer to unlock them.
 */
export async function listScans(userId: string, opts: { limit?: number; sinceDays?: number } = {}) {
  const client = getServiceDirectusClient();
  const rows = await client.request(
    readItems(SCANS, {
      filter: { _and: [{ user: { _eq: userId } }, ...sinceFilter(opts.sinceDays)] } as never,
      sort: ["-date_created"],
      limit: opts.limit ?? 24,
      fields: [...SCAN_LIST_FIELDS] as never,
    }),
  );
  let hiddenCount = 0;
  if (opts.sinceDays) {
    const cutoff = sinceFilter(opts.sinceDays)[0].date_created._gte;
    const result = await client.request(
      aggregate(SCANS, {
        aggregate: { count: "*" },
        query: { filter: { _and: [{ user: { _eq: userId } }, { date_created: { _lt: cutoff } }] } } as never,
      }),
    );
    hiddenCount = Number((result as unknown as { count: string | number }[])[0]?.count ?? 0);
  }
  return { scans: (rows as SnapStealScanRow[]).map((r) => toClientScan(r, false)), hiddenCount };
}

export async function getScan(userId: string, clientId: string, opts: { sinceDays?: number } = {}) {
  const rows = await getServiceDirectusClient().request(
    readItems(SCANS, {
      filter: { _and: [{ user: { _eq: userId } }, { client_id: { _eq: clientId } }, ...sinceFilter(opts.sinceDays)] } as never,
      fields: ["*", "items.*"] as never,
      limit: 1,
    }),
  );
  const row = rows[0] as SnapStealScanRow | undefined;
  if (!row) throw new HttpError(404, "Scan not found.");
  return toClientScan(row, true);
}

function itemRow(scanId: string, userId: string, item: ItemInput, position: number) {
  return {
    scan: scanId,
    user: userId,
    client_id: item.id,
    position,
    name: item.name,
    category: item.category ?? null,
    noun: item.noun ?? null,
    colour: item.colour ?? null,
    material: item.material ?? null,
    fit: item.fit ?? null,
    brand: item.brand ?? null,
    match: item.match ?? null,
    details: item.details ?? null,
    keywords: item.keywords ?? [],
    box: item.box ?? null,
    pt: item.pt ?? null,
    lang: item.lang ?? null,
    tr: item.tr ?? null,
    source: item.source ?? "ai",
  };
}

/**
 * Create or update a scan and its items. The app re-sends the full item
 * list after "add item" / "remove"; items missing from it are deleted, and
 * saved looks keep their own snapshot either way.
 */
export async function putScan(userId: string, clientId: string, input: ScanInput) {
  const client = getServiceDirectusClient();
  const data = {
    region: input.region,
    department: (input.dept || "any") as SnapStealScanRow["department"],
    lang: input.lang ?? null,
    width: input.w ?? null,
    height: input.h ?? null,
    photo: input.img,
    thumb: input.thumb ?? null,
    faces: input.faces,
    quality: input.quality ?? null,
    item_count: input.items.length,
  };
  const existing = await findScan(userId, clientId);
  let scanId: string;
  if (existing) {
    scanId = existing.id;
    await client.request(updateItem(SCANS, scanId, data));
  } else {
    const row = await client.request(createItem(SCANS, { user: userId, client_id: clientId, ...data }));
    scanId = (row as SnapStealScanRow).id;
  }

  // Upsert items by their client id so saved looks and events stay linked to the same rows.
  const old = existing
    ? await client.request(readItems(ITEMS, { filter: { scan: { _eq: scanId } }, fields: ["id", "client_id"], limit: -1 }))
    : [];
  const byClientId = new Map(old.map((r) => [r.client_id as string, r.id as string]));
  const fresh = [];
  for (const [i, it] of input.items.entries()) {
    const row = itemRow(scanId, userId, it, i);
    const id = byClientId.get(it.id);
    if (id) {
      await client.request(updateItem(ITEMS, id, row));
      byClientId.delete(it.id);
    } else fresh.push(row);
  }
  if (fresh.length) await client.request(createItems(ITEMS, fresh));
  if (byClientId.size) await client.request(deleteItems(ITEMS, [...byClientId.values()]));
  await linkCallsToScan(userId, clientId, scanId).catch((e) => console.warn("linkCallsToScan failed", e));
  return { id: clientId };
}

export async function deleteScan(userId: string, clientId: string): Promise<void> {
  const existing = await findScan(userId, clientId);
  if (existing) await getServiceDirectusClient().request(deleteItems(SCANS, [existing.id]));
}

export async function deleteAllScans(userId: string): Promise<void> {
  const client = getServiceDirectusClient();
  const rows = await client.request(readItems(SCANS, { filter: { user: { _eq: userId } }, fields: ["id"], limit: -1 }));
  if (rows.length) await client.request(deleteItems(SCANS, rows.map((r) => r.id as string)));
}

/* ---------- saved looks ---------- */

export async function listSaved(userId: string, limit = 300) {
  const rows = await getServiceDirectusClient().request(
    readItems(SAVED, { filter: { user: { _eq: userId } }, sort: ["-date_created"], limit }),
  );
  return (rows as SnapStealSavedItemRow[]).map(toClientSaved);
}

async function findSaved(userId: string, clientId: string): Promise<SnapStealSavedItemRow | null> {
  const rows = await getServiceDirectusClient().request(
    readItems(SAVED, {
      filter: { _and: [{ user: { _eq: userId } }, { client_id: { _eq: clientId } }] },
      fields: ["id"],
      limit: 1,
    }),
  );
  return (rows[0] as SnapStealSavedItemRow | undefined) ?? null;
}

/** Links the saved look to its scan and scan item when they're in history. */
async function resolveLinks(
  userId: string,
  scanClientId?: string | null,
  itemClientId?: string | null,
): Promise<{ scan: string | null; scan_item: string | null }> {
  if (!scanClientId) return { scan: null, scan_item: null };
  const scan = await findScan(userId, scanClientId);
  if (!scan) return { scan: null, scan_item: null };
  let scanItem: string | null = null;
  if (itemClientId) {
    const rows = await getServiceDirectusClient().request(
      readItems(ITEMS, {
        filter: { _and: [{ scan: { _eq: scan.id } }, { client_id: { _eq: itemClientId } }] },
        fields: ["id"],
        limit: 1,
      }),
    );
    scanItem = (rows[0]?.id as string | undefined) ?? null;
  }
  return { scan: scan.id, scan_item: scanItem };
}

/** Saves or updates a piece. `limit` (Free) caps how many pieces can be saved; updating one never counts. */
export async function putSaved(userId: string, clientId: string, input: SavedInput, limit?: number) {
  const client = getServiceDirectusClient();
  const links = await resolveLinks(userId, input.scanId, input.itemId ?? input.it.id);
  const data = {
    region: input.region ?? null,
    crop: input.crop || null,
    item: input.it,
    ...(input.list !== undefined && { list: input.list ?? null }),
    ...links,
  };
  const existing = await findSaved(userId, clientId);
  if (existing) await client.request(updateItem(SAVED, existing.id, data));
  else {
    if (limit !== undefined) {
      const result = await client.request(
        aggregate(SAVED, { aggregate: { count: "*" }, query: { filter: { user: { _eq: userId } } } as never }),
      );
      const count = Number((result as unknown as { count: string | number }[])[0]?.count ?? 0);
      if (count >= limit) {
        throw new HttpError(402, `Free keeps up to ${limit} saved pieces. Remove one, or upgrade for unlimited.`, {
          needs: "upgrade",
          perk: "saved",
        });
      }
    }
    await client.request(createItem(SAVED, { user: userId, client_id: clientId, ...data }));
  }
  return { id: clientId };
}

export async function deleteSaved(userId: string, clientId: string): Promise<void> {
  const existing = await findSaved(userId, clientId);
  if (existing) await getServiceDirectusClient().request(deleteItems(SAVED, [existing.id]));
}

/** Row ids for event linking; unknown ids resolve to null rather than failing. */
export async function resolveEventLinks(userId: string, ids: { scanId?: string | null; itemId?: string | null; savedId?: string | null }) {
  const links = await resolveLinks(userId, ids.scanId, ids.itemId);
  const saved = ids.savedId ? await findSaved(userId, ids.savedId) : null;
  return { ...links, saved_item: saved?.id ?? null };
}

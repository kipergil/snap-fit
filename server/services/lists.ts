import { aggregate, createItem, deleteItems, readItems, updateItem, updateItems } from "@directus/sdk";
import { z } from "zod";
import type { SnapStealListRow } from "../../shared/directus-schema.js";
import { getServiceDirectusClient } from "../lib/directus.js";
import { HttpError } from "../lib/http.js";

/**
 * Occasion lists ("Sarah's wedding", "Ibiza") that saved pieces are grouped
 * into. Keyed by the browser's client_id like scans and saved pieces; a saved
 * piece points at its list's client_id. Free gets FREE_LIST_LIMIT lists.
 */
const LISTS = "snapsteal_lists" as const;
const SAVED = "snapsteal_saved_items" as const;

export const listInput = z.object({
  name: z.string().trim().min(1).max(60),
  emoji: z.string().max(16).nullish(),
});
export type ListInput = z.infer<typeof listInput>;

const toClientList = (row: SnapStealListRow) => ({
  id: row.client_id,
  name: row.name,
  emoji: row.emoji ?? null,
  t: row.date_created ? new Date(row.date_created).getTime() : Date.now(),
});

export async function listLists(userId: string) {
  const rows = await getServiceDirectusClient().request(
    readItems(LISTS, { filter: { user: { _eq: userId } }, sort: ["date_created"], limit: 100 }),
  );
  return (rows as SnapStealListRow[]).map(toClientList);
}

async function findList(userId: string, clientId: string): Promise<SnapStealListRow | null> {
  const rows = await getServiceDirectusClient().request(
    readItems(LISTS, { filter: { _and: [{ user: { _eq: userId } }, { client_id: { _eq: clientId } }] }, limit: 1 }),
  );
  return (rows[0] as SnapStealListRow | undefined) ?? null;
}

/** Creates or renames a list. `limit` (Free) caps how many lists there can be; renaming never counts. */
export async function putList(userId: string, clientId: string, input: ListInput, limit?: number) {
  const client = getServiceDirectusClient();
  const data = { name: input.name, emoji: input.emoji ?? null };
  const existing = await findList(userId, clientId);
  if (existing) {
    await client.request(updateItem(LISTS, existing.id, data));
    return { id: clientId };
  }
  if (limit !== undefined) {
    const result = await client.request(
      aggregate(LISTS, { aggregate: { count: "*" }, query: { filter: { user: { _eq: userId } } } as never }),
    );
    const count = Number((result as unknown as { count: string | number }[])[0]?.count ?? 0);
    if (count >= limit) {
      throw new HttpError(402, `Free has ${limit === 1 ? "1 list" : `${limit} lists`}. Upgrade for as many as you like.`, {
        needs: "upgrade",
        perk: "lists",
      });
    }
  }
  await client.request(createItem(LISTS, { user: userId, client_id: clientId, ...data }));
  return { id: clientId };
}

/** Deletes a list; its pieces stay saved, just not in a list any more. */
export async function deleteList(userId: string, clientId: string): Promise<void> {
  const client = getServiceDirectusClient();
  const existing = await findList(userId, clientId);
  if (!existing) return;
  const inList = await client.request(
    readItems(SAVED, { filter: { _and: [{ user: { _eq: userId } }, { list: { _eq: clientId } }] }, fields: ["id"], limit: -1 }),
  );
  const ids = inList.map((r) => r.id as string);
  if (ids.length) await client.request(updateItems(SAVED, ids, { list: null }));
  await client.request(deleteItems(LISTS, [existing.id]));
}

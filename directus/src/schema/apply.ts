import {
  createCollection,
  createField,
  createRelation,
  readCollections,
  readFieldsByCollection,
  readRelation,
  updateField,
} from "@directus/sdk";
import { getSchemaClient } from "../lib/client.js";
import { env } from "../lib/env.js";
import { assertMinimumDirectusVersion } from "../lib/version.js";
import { allCollections } from "./definitions.js";
import type { CollectionDefinition, FieldDefinition } from "./types.js";

/**
 * Idempotent schema apply, adapted from pintogather's. It only ever CREATES
 * SnapSteal's own `snapsteal_*` collections, fields and relations that are
 * missing, plus one narrow edit: dropdown fields get any choices they're
 * missing appended (existing choices are kept, nothing is removed). It never
 * deletes anything and never touches collections it didn't define. Run with DRY_RUN=1 (`npm run schema:plan`)
 * to list what it would create.
 */

type Client = Awaited<ReturnType<typeof getSchemaClient>>;
type CreateFieldInput = Parameters<typeof createField>[1];

const dry = env.DRY_RUN;

for (const def of allCollections) {
  if (!def.collection.startsWith("snapsteal_")) {
    throw new Error(`Refusing to touch ${def.collection}: SnapSteal collections must be prefixed snapsteal_.`);
  }
}

function toDirectusField(def: FieldDefinition): CreateFieldInput {
  return {
    field: def.field,
    type: def.type,
    meta: def.meta ?? {},
    schema: def.schema === null ? null : (def.schema ?? {}),
  } as CreateFieldInput;
}

async function run(label: string, action: () => Promise<unknown>) {
  if (dry) {
    console.log(`  ~ would ${label}`);
    return;
  }
  await action();
  console.log(`  + ${label}`);
}

async function ensureCollection(client: Client, existing: Set<string>, def: CollectionDefinition) {
  if (existing.has(def.collection)) {
    console.log(`  = collection ${def.collection} already exists`);
    return;
  }
  await run(`create collection ${def.collection}`, () =>
    client.request(
      createCollection({
        collection: def.collection,
        meta: {
          icon: def.icon,
          note: def.note,
          singleton: def.singleton ?? false,
          display_template: def.displayTemplate ?? null,
          sort_field: def.sortField ?? null,
          // Every SnapSteal collection lives in the "snapsteal" folder of the shared instance.
          group: "snapsteal",
        },
        schema: {},
        fields: def.fields.map(toDirectusField),
      }),
    ),
  );
}

async function fieldNames(client: Client, collection: string, existing: Set<string>): Promise<Set<string>> {
  if (!existing.has(collection)) return new Set();
  const fields = await client.request(readFieldsByCollection(collection));
  return new Set(fields.map((f) => f.field));
}

async function ensureBaseFields(client: Client, existing: Set<string>, def: CollectionDefinition) {
  if (!existing.has(def.collection)) return; // created with all its base fields above
  const current = await fieldNames(client, def.collection, existing);
  for (const field of def.fields) {
    if (current.has(field.field)) continue;
    await run(`field ${def.collection}.${field.field}`, () =>
      client.request(createField(def.collection, toDirectusField(field))),
    );
  }
}

async function relationExists(client: Client, collection: string, field: string): Promise<boolean> {
  try {
    await client.request(readRelation(collection, field));
    return true;
  } catch {
    return false;
  }
}

async function ensureRelationFields(client: Client, existing: Set<string>, def: CollectionDefinition) {
  const current = await fieldNames(client, def.collection, existing);

  for (const { field, relation } of def.relationFields) {
    if (!current.has(field.field)) {
      await run(`relation field ${def.collection}.${field.field}`, () =>
        client.request(createField(def.collection, toDirectusField(field))),
      );
    }

    if (relation.oneField) {
      const related = await fieldNames(client, relation.related_collection, existing);
      if (!related.has(relation.oneField)) {
        await run(`o2m alias ${relation.related_collection}.${relation.oneField}`, () =>
          client.request(
            createField(
              relation.related_collection,
              toDirectusField({
                field: relation.oneField!,
                type: "alias",
                meta: { special: ["o2m"], interface: "list-o2m", options: { enableSelect: false } },
                schema: null,
              }),
            ),
          ),
        );
      }
    }

    if (!dry && (await relationExists(client, relation.collection, relation.field))) {
      console.log(`  = relation ${relation.collection}.${relation.field} already exists`);
      continue;
    }

    await run(`relation ${relation.collection}.${relation.field} -> ${relation.related_collection}`, () =>
      client.request(
        createRelation({
          collection: relation.collection,
          field: relation.field,
          related_collection: relation.related_collection,
          meta: {
            one_field: relation.oneField ?? null,
            one_deselect_action: relation.onDelete === "CASCADE" ? "delete" : "nullify",
          },
          // The DB-level foreign key: this is what makes deleting a user
          // remove their scans (CASCADE) or keep anonymous stats (SET NULL).
          schema: { on_delete: relation.onDelete ?? "SET NULL" },
        }),
      ),
    );
  }
}

type Choice = { text: string; value: string };

/** Append dropdown choices a select field is missing (e.g. a new event type). Never removes or renames one. */
async function ensureChoices(client: Client, existing: Set<string>, def: CollectionDefinition) {
  if (!existing.has(def.collection)) return;
  const wanted = def.fields.filter((f) => f.meta?.interface === "select-dropdown");
  if (!wanted.length) return;
  const current = new Map((await client.request(readFieldsByCollection(def.collection))).map((f) => [f.field, f]));
  for (const field of wanted) {
    const live = current.get(field.field);
    if (!live) continue; // created with its choices in pass 1
    const options = (live.meta?.options ?? {}) as { choices?: Choice[] };
    const have = options.choices ?? [];
    const want = ((field.meta?.options as { choices?: Choice[] } | undefined)?.choices ?? []).filter(
      (c) => !have.some((h) => h.value === c.value),
    );
    if (!want.length) continue;
    await run(`choices ${def.collection}.${field.field} += ${want.map((c) => c.value).join(", ")}`, () =>
      client.request(updateField(def.collection, field.field, { meta: { options: { ...options, choices: [...have, ...want] } } })),
    );
  }
}

async function main() {
  console.log(`${dry ? "Planning" : "Applying"} ${env.APP_NAME} schema on ${env.DIRECTUS_URL}...`);
  const client = await getSchemaClient();
  await assertMinimumDirectusVersion(client);

  const existing = new Set((await client.request(readCollections())).map((c) => c.collection));

  console.log("\nPass 1/3 — collections + base fields");
  for (const def of allCollections) {
    await ensureCollection(client, existing, def);
    await ensureBaseFields(client, existing, def);
  }

  // Collections created in pass 1 exist now (unless this is a dry run).
  const afterPass1 = dry
    ? existing
    : new Set((await client.request(readCollections())).map((c) => c.collection));

  console.log("\nPass 2/3 — relation fields + relations");
  for (const def of allCollections) {
    await ensureRelationFields(client, afterPass1, def);
  }

  console.log("\nPass 3/3 — dropdown choices");
  for (const def of allCollections) {
    await ensureChoices(client, afterPass1, def);
  }

  console.log(`\nSchema ${dry ? "plan" : "apply"} complete.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => process.exit(process.exitCode ?? 0));

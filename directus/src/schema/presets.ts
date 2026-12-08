import type { FieldDefinition, RelationDefinition } from "./types.js";

/** Field builders, adapted from pintogather's directus/src/schema/presets.ts. */

export function idField(): FieldDefinition {
  return {
    field: "id",
    type: "uuid",
    meta: { interface: "input", readonly: true, hidden: true, special: ["uuid"] },
    schema: { is_primary_key: true, has_auto_increment: false, is_nullable: false },
  };
}

export function dateCreatedField(opts: { indexed?: boolean } = {}): FieldDefinition {
  return {
    field: "date_created",
    type: "timestamp",
    meta: { special: ["date-created"], interface: "datetime", readonly: true, hidden: true, width: "half" },
    schema: { is_nullable: true, is_indexed: opts.indexed ?? false },
  };
}

export function dateUpdatedField(): FieldDefinition {
  return {
    field: "date_updated",
    type: "timestamp",
    meta: { special: ["date-updated"], interface: "datetime", readonly: true, hidden: true, width: "half" },
    schema: { is_nullable: true },
  };
}

export interface M2OOptions {
  required?: boolean;
  nullable?: boolean;
  note?: string;
  template?: string;
  /** Alias field name to create on the related collection for the reverse O2M list. */
  oneField?: string;
  onDelete?: RelationDefinition["onDelete"];
}

/** A many-to-one field + its relation, e.g. `snapsteal_scans.user -> snapsteal_users`. */
export function m2o(
  collection: string,
  field: string,
  relatedCollection: string,
  opts: M2OOptions = {},
): { field: FieldDefinition; relation: RelationDefinition } {
  return {
    field: {
      field,
      type: "uuid",
      meta: {
        interface: "select-dropdown-m2o",
        special: ["m2o"],
        required: opts.required ?? false,
        note: opts.note,
        width: "half",
        options: opts.template ? { template: opts.template } : undefined,
        display: "related-values",
        display_options: opts.template ? { template: opts.template } : undefined,
      },
      schema: { is_nullable: opts.nullable ?? true, is_indexed: true },
    },
    relation: {
      collection,
      field,
      related_collection: relatedCollection,
      oneField: opts.oneField,
      onDelete: opts.onDelete ?? "SET NULL",
    },
  };
}

export function textField(
  field: string,
  opts: {
    required?: boolean;
    nullable?: boolean;
    note?: string;
    maxLength?: number;
    unique?: boolean;
    indexed?: boolean;
    defaultValue?: string;
  } = {},
): FieldDefinition {
  return {
    field,
    type: "string",
    meta: { interface: "input", required: opts.required ?? false, note: opts.note, width: "full" },
    schema: {
      is_nullable: opts.nullable ?? !opts.required,
      max_length: opts.maxLength ?? 255,
      is_unique: opts.unique ?? false,
      is_indexed: opts.indexed ?? false,
      default_value: opts.defaultValue ?? null,
    },
  };
}

/** Unbounded text column (data URLs, long URLs). */
export function longTextField(field: string, opts: { note?: string } = {}): FieldDefinition {
  return {
    field,
    type: "text",
    meta: { interface: "input-multiline", note: opts.note },
    schema: { is_nullable: true },
  };
}

export function jsonField(field: string, opts: { note?: string } = {}): FieldDefinition {
  return {
    field,
    type: "json",
    meta: { interface: "input-code", options: { language: "JSON" }, special: ["cast-json"], note: opts.note },
    schema: { is_nullable: true },
  };
}

export function booleanField(field: string, defaultValue: boolean, note?: string): FieldDefinition {
  return {
    field,
    type: "boolean",
    meta: { interface: "boolean", special: ["cast-boolean"], note, width: "half" },
    schema: { default_value: defaultValue, is_nullable: false },
  };
}

export function dateField(field: string, opts: { nullable?: boolean; note?: string } = {}): FieldDefinition {
  return {
    field,
    type: "timestamp",
    meta: { interface: "datetime", note: opts.note, width: "half" },
    schema: { is_nullable: opts.nullable ?? true },
  };
}

export function integerField(
  field: string,
  opts: { defaultValue?: number | null; nullable?: boolean; note?: string } = {},
): FieldDefinition {
  return {
    field,
    type: "integer",
    meta: { interface: "input", note: opts.note, width: "half" },
    schema: {
      default_value: opts.defaultValue === undefined ? 0 : opts.defaultValue,
      is_nullable: opts.nullable ?? true,
    },
  };
}

export function selectField(
  field: string,
  choices: readonly string[],
  opts: { defaultValue?: string; nullable?: boolean; note?: string } = {},
): FieldDefinition {
  return {
    field,
    type: "string",
    meta: {
      interface: "select-dropdown",
      options: { choices: choices.map((value) => ({ text: value, value })) },
      display: "labels",
      note: opts.note,
      width: "half",
    },
    schema: { default_value: opts.defaultValue ?? null, is_nullable: opts.nullable ?? true, max_length: 32 },
  };
}

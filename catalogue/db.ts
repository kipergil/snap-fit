import postgres from "postgres";

/** Connection to the catalogue database (scripts only; the server has its own in server/lib/catalogue.ts). */
export function catalogueDb() {
  const url = process.env.CATALOGUE_DATABASE_URL?.trim();
  if (!url) return null;
  return postgres(url, { max: 4, onnotice: () => {}, prepare: false });
}

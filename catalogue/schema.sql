-- SnapSteal product catalogue (roadmap #1, P0). Its own Postgres database
-- (CATALOGUE_DATABASE_URL), not the shared Directus. Idempotent: safe to run
-- on every ingest. P1 adds pgvector embeddings next to these tables.

create table if not exists products (
  id          bigserial primary key,
  network     text not null,                 -- 'awin', later 'rakuten', 'ebay', …
  merchant_id text not null,
  merchant    text not null,
  sku         text not null,                 -- the network's product id
  country     text not null,                 -- 'uk' | 'tr'
  title       text not null,
  brand       text,
  category    text not null,                 -- outerwear|top|bottom|dress|shoes|bag|accessory
  gender      text,                          -- women|men|unisex|null
  colour      text,
  material    text,
  description text,
  price       numeric(10,2) not null,
  was_price   numeric(10,2),
  currency    text not null,
  sizes       text,
  image_url   text not null,
  deep_link   text not null,                 -- affiliate link
  in_stock    boolean not null default true,
  search      tsvector generated always as (
                setweight(to_tsvector('simple'::regconfig, coalesce(title, '')), 'A') ||
                setweight(to_tsvector('simple'::regconfig, coalesce(brand, '') || ' ' || coalesce(colour, '') || ' ' || coalesce(material, '')), 'B') ||
                setweight(to_tsvector('simple'::regconfig, coalesce(description, '')), 'C')
              ) stored,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  unique (network, merchant_id, sku)
);
create index if not exists products_search_idx on products using gin (search);
create index if not exists products_filter_idx on products (country, category, in_stock, price);

-- One row per price change; price-drop alerts (roadmap #2) read this.
create table if not exists price_history (
  product_id bigint not null references products (id) on delete cascade,
  price      numeric(10,2) not null,
  seen_at    timestamptz not null default now()
);
create index if not exists price_history_idx on price_history (product_id, seen_at desc);

-- Product clicks from /api/go. Its id is sent as the affiliate clickref, so a
-- network's sale report can be joined back to the scan.
create table if not exists clicks (
  id         uuid primary key default gen_random_uuid(),
  product_id bigint references products (id) on delete set null,
  scan_id    text,
  item_id    text,
  tier       text,
  user_id    text,
  at         timestamptz not null default now()
);
create index if not exists clicks_at_idx on clicks (at);

create table if not exists feed_runs (
  id           bigserial primary key,
  feed         text not null,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  rows_read    integer not null default 0,
  upserted     integer not null default 0,
  skipped      integer not null default 0,
  out_of_stock integer not null default 0,
  error        text
);

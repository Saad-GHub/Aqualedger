-- Multi-layer underground water channel (aquifer) profiles & crowdsourced lithology logs

create table if not exists public.aquifer_channel_profiles (
  id uuid primary key default gen_random_uuid(),
  district text not null,
  province text not null,
  layer_id text not null check (layer_id in ('shallow_unconfined', 'intermediate_semiconfined', 'deep_confined')),
  depth_min_ft numeric(8, 1) not null,
  depth_max_ft numeric(8, 1) not null,
  aquitard_below_ft numeric(8, 1) not null default 0,
  ecoli_risk numeric(5, 1) not null,
  arsenic_risk numeric(5, 1) not null,
  salinity_risk numeric(5, 1) not null,
  potability_score numeric(5, 1) not null,
  status text not null,
  recommended_treatment text not null,
  recharge_index numeric(5, 1) not null,
  depletion_pressure numeric(5, 1) not null,
  cross_contamination_risk numeric(5, 1) not null,
  updated_at timestamptz not null default now(),
  unique (district, layer_id)
);

create index if not exists idx_aquifer_channel_district
  on public.aquifer_channel_profiles (district);

-- Crowdsourced borewell / lithology observations to refine channel boundaries over time
create table if not exists public.borewell_lithology_logs (
  id uuid primary key default gen_random_uuid(),
  district text not null,
  latitude double precision,
  longitude double precision,
  drilled_depth_ft numeric(8, 1) not null,
  water_strike_depth_ft numeric(8, 1),
  strata_type text not null check (strata_type in ('Sand', 'Gravel', 'Clay', 'Silt', 'Bedrock', 'Mixed')),
  tds_mg_l numeric(8, 1),
  observed_quality text check (observed_quality in ('Sweet / Drinkable', 'Slightly Brackish', 'Saline / Unfit', 'Odor / Contaminated')),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_borewell_logs_district
  on public.borewell_lithology_logs (district, created_at desc);

alter table public.aquifer_channel_profiles enable row level security;
alter table public.borewell_lithology_logs enable row level security;

drop policy if exists "Public read aquifer channel profiles" on public.aquifer_channel_profiles;
create policy "Public read aquifer channel profiles"
  on public.aquifer_channel_profiles for select
  using (true);

drop policy if exists "Public read borewell lithology logs" on public.borewell_lithology_logs;
create policy "Public read borewell lithology logs"
  on public.borewell_lithology_logs for select
  using (true);

drop policy if exists "Public insert borewell lithology logs" on public.borewell_lithology_logs;
create policy "Public insert borewell lithology logs"
  on public.borewell_lithology_logs for insert
  with check (true);

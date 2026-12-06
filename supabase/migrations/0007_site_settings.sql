-- Public website settings the admin controls: which home-page sections show, and their text (English and Arabic).
-- One row per organisation; data holds only what the admin changed (empty fields fall back to the built-in text).

create table public.site_settings (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;

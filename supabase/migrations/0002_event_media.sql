-- Event images (poster, banner, film logo, sponsor logos, gallery). Public-read bucket; writes only via server (signed upload URLs).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-media', 'event-media', true, 10485760, array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do nothing;

create table public.event_media (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  kind text not null check (kind in ('poster','banner','logo','sponsor','gallery')),
  path text not null unique,
  width int,
  height int,
  caption text,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index event_media_event_idx on public.event_media(event_id, kind, sort);
alter table public.event_media enable row level security;

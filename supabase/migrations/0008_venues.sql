-- Cinemas (venues) and their halls, set up once and picked from drop-down lists everywhere else.
-- An event belongs to a cinema; each screening and each door gate can point at one of that cinema's halls.

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  address text,
  map_url text,
  created_at timestamptz not null default now(),
  unique (org_id, name)
);
alter table public.venues enable row level security;

create table public.venue_halls (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  venue_id uuid not null references public.venues(id) on delete cascade,
  name text not null,
  capacity int check (capacity is null or (capacity between 1 and 10000)),
  seating_mode text not null default 'free' check (seating_mode in ('seated', 'free')),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (venue_id, name)
);
create index venue_halls_venue on public.venue_halls(venue_id, sort);
alter table public.venue_halls enable row level security;

alter table public.events add column venue_id uuid references public.venues(id) on delete set null;
alter table public.screenings add column hall_id uuid references public.venue_halls(id) on delete set null;
alter table public.gates add column hall_id uuid references public.venue_halls(id) on delete set null;

-- Link what already exists: each distinct event venue becomes a cinema, each screening name one of its halls.
insert into public.venues (org_id, name, address, map_url)
select distinct on (org_id, venue) org_id, venue, address, map_url
from public.events where venue is not null and venue <> ''
order by org_id, venue, created_at;

update public.events e set venue_id = v.id from public.venues v where v.org_id = e.org_id and v.name = e.venue;

insert into public.venue_halls (org_id, venue_id, name, capacity, seating_mode, sort)
select distinct on (e.venue_id, s.name) s.org_id, e.venue_id, s.name, s.capacity, s.seating_mode, s.sort
from public.screenings s join public.events e on e.id = s.event_id
where e.venue_id is not null
order by e.venue_id, s.name, s.created_at;

update public.screenings s set hall_id = h.id
from public.events e, public.venue_halls h
where e.id = s.event_id and h.venue_id = e.venue_id and h.name = s.name;

update public.gates g set hall_id = h.id
from public.events e, public.venue_halls h
where e.id = g.event_id and h.venue_id = e.venue_id and h.name = g.name;

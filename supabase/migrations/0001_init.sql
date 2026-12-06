-- PassMaster schema v1 (premiere MVP).
-- All tables have RLS enabled with NO policies: browsers (anon/authenticated keys)
-- can read nothing. All data access goes through the Next.js server with the secret key,
-- which checks organization, role and event scope on every call.

create extension if not exists pgcrypto;

create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  time_zone text not null default 'Asia/Kuwait',
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now()
);

create table memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  role text not null check (role in ('org_admin','event_manager','viewer')),
  event_ids uuid[],            -- null = all events
  created_at timestamptz not null default now(),
  primary key (user_id, org_id)
);

create table events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  short_id bigint not null unique,           -- uint32 used inside the QR payload
  code text not null,                        -- ticket reference prefix, e.g. AB3
  name text not null,
  movie_title text,
  venue text,
  address text,
  map_url text,
  starts_at timestamptz,
  time_zone text not null default 'Asia/Kuwait',
  status text not null default 'active' check (status in ('active','closed')),
  notes text,
  notes_ar text,
  hosts_can_edit boolean not null default true,
  signing_public_key text not null,          -- base64 raw Ed25519 public key
  signing_private_key_enc text not null,     -- AES-256-GCM encrypted with PM_MASTER_KEY
  created_at timestamptz not null default now()
);

create table screenings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  event_id uuid not null references events(id) on delete cascade,
  name text not null,                        -- e.g. Hall 1
  starts_at timestamptz,
  doors_open timestamptz,
  doors_close timestamptz,
  seating_mode text not null default 'seated' check (seating_mode in ('seated','free')),
  row_priority text,                         -- comma list, best rows first
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table seats (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  screening_id uuid not null references screenings(id) on delete cascade,
  row text not null,
  number int not null,
  label text not null,
  zone text not null default 'General',
  status text not null default 'available' check (status in ('available','blocked','held')),
  unique (screening_id, label)
);
create index seats_screening on seats(screening_id);

create table hosts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  event_id uuid not null references events(id) on delete cascade,
  name text not null,
  contact text,
  quota int not null default 20 check (quota >= 0),
  category text not null default 'Sponsor',
  zone text,
  screening_id uuid references screenings(id),
  language text not null default 'en' check (language in ('en','ar')),
  link_version int not null default 1,
  link_token_hash text unique,
  created_at timestamptz not null default now()
);

create table guests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  event_id uuid not null references events(id) on delete cascade,
  screening_id uuid references screenings(id),
  host_id uuid references hosts(id),
  name text not null,
  phone text,
  email text,
  company text,
  category text not null default 'General',
  zone text,
  language text not null default 'en' check (language in ('en','ar')),
  quantity int not null default 1 check (quantity between 1 and 50),
  notes text,
  link_version int not null default 1,
  link_token_hash text unique,
  source text not null default 'admin',      -- admin, import, host
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index guests_event on guests(event_id) where deleted_at is null;
create index guests_host on guests(host_id) where deleted_at is null;

create table gates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  event_id uuid not null references events(id) on delete cascade,
  name text not null,
  join_code_hash text unique,
  join_code_enc text,
  join_code_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table devices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  event_id uuid not null references events(id) on delete cascade,
  gate_id uuid not null references gates(id) on delete cascade,
  staff_name text not null,
  user_id uuid references auth.users(id),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);

create table tickets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  event_id uuid not null references events(id) on delete cascade,
  screening_id uuid not null references screenings(id),
  guest_id uuid not null references guests(id),
  idx int not null default 1,                -- 1 = main guest, 2+ = plus-ones
  plus_one_name text,
  seat_id uuid references seats(id),
  reference text not null unique,
  token_version int not null default 1,
  status text not null default 'active' check (status in ('active','checked_in','cancelled')),
  checked_in_at timestamptz,
  checked_in_gate uuid references gates(id),
  checked_in_device uuid references devices(id),
  created_at timestamptz not null default now()
);
create unique index tickets_one_per_seat on tickets(seat_id)
  where seat_id is not null and status in ('active','checked_in');
create index tickets_event on tickets(event_id);
create index tickets_guest on tickets(guest_id);

create table scans (
  id uuid primary key,                       -- client-generated scan id (idempotent)
  org_id uuid not null references organizations(id),
  event_id uuid not null references events(id) on delete cascade,
  ticket_id uuid references tickets(id),
  device_id uuid references devices(id),
  gate_id uuid references gates(id),
  user_id uuid references auth.users(id),
  result text not null,
  source text not null default 'online' check (source in ('online','manual','reference')),
  reason text,
  local_time timestamptz,
  server_time timestamptz not null default now()
);
create index scans_event on scans(event_id, server_time desc);

create table audit_log (
  id bigint generated always as identity primary key,
  org_id uuid not null references organizations(id),
  event_id uuid,
  actor text not null,
  action text not null,
  entity text,
  entity_id uuid,
  details jsonb,
  reason text,
  at timestamptz not null default now()
);
create index audit_org on audit_log(org_id, at desc);

create table rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count int not null
);

-- Append-only tables
create or replace function pm_no_change() returns trigger language plpgsql as $$
begin
  raise exception 'append-only table';
end $$;
create trigger audit_append_only before update or delete on audit_log
  for each row execute function pm_no_change();
create trigger scans_append_only before update or delete on scans
  for each row execute function pm_no_change();

-- RLS on, no policies => no access through anon/authenticated keys
alter table organizations enable row level security;
alter table memberships enable row level security;
alter table events enable row level security;
alter table screenings enable row level security;
alter table seats enable row level security;
alter table hosts enable row level security;
alter table guests enable row level security;
alter table gates enable row level security;
alter table devices enable row level security;
alter table tickets enable row level security;
alter table scans enable row level security;
alter table audit_log enable row level security;
alter table rate_limits enable row level security;

-- Fixed-window rate limit. Returns true if the call is allowed.
create or replace function pm_rate_limit(p_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql set search_path = public as $$
declare c int;
begin
  insert into rate_limits(key, window_start, count) values (p_key, now(), 1)
  on conflict (key) do update set
    count = case when rate_limits.window_start < now() - make_interval(secs => p_window_seconds)
                 then 1 else rate_limits.count + 1 end,
    window_start = case when rate_limits.window_start < now() - make_interval(secs => p_window_seconds)
                 then now() else rate_limits.window_start end
  returning count into c;
  return c <= p_limit;
end $$;

-- Atomic check-in (spec 8.1). Idempotent by scan id.
create or replace function pm_check_in(
  p_scan_id uuid, p_ticket uuid, p_event uuid, p_ver int,
  p_gate uuid, p_device uuid, p_user uuid, p_source text, p_reason text, p_local timestamptz)
returns jsonb language plpgsql set search_path = public as $$
declare
  t tickets%rowtype; prev record; r record; v_result text; v_org uuid;
begin
  select result into v_result from scans where id = p_scan_id;
  if found then
    select tk.plus_one_name, tk.idx, tk.reference, g.name as guest_name, s.label as seat_label, g.category
      into r from tickets tk join guests g on g.id = tk.guest_id
      left join seats s on s.id = tk.seat_id where tk.id = p_ticket;
    if not found then
      return jsonb_build_object('result', v_result, 'repeat', true);
    end if;
    return jsonb_build_object('result', v_result, 'repeat', true,
      'guest_name', r.guest_name, 'plus_one_name', r.plus_one_name, 'idx', r.idx,
      'seat_label', r.seat_label, 'category', r.category, 'reference', r.reference);
  end if;

  update tickets set status = 'checked_in', checked_in_at = now(),
         checked_in_gate = p_gate, checked_in_device = p_device
   where id = p_ticket and event_id = p_event and token_version = p_ver and status = 'active'
  returning * into t;

  if found then
    v_result := 'admitted';
  else
    select * into t from tickets where id = p_ticket and event_id = p_event;
    if not found then v_result := 'invalid';
    elsif t.status = 'cancelled' then v_result := 'cancelled';
    elsif t.token_version <> p_ver then v_result := 'replaced';
    elsif t.status = 'checked_in' then v_result := 'already_used';
    else v_result := 'invalid';
    end if;
  end if;

  select org_id into v_org from events where id = p_event;
  insert into scans(id, org_id, event_id, ticket_id, device_id, gate_id, user_id, result, source, reason, local_time)
  values (p_scan_id, v_org, p_event, t.id,
          p_device, p_gate, p_user, v_result, p_source, p_reason, p_local);

  if t.id is null then
    return jsonb_build_object('result', v_result);
  end if;

  select g.name as guest_name, g.category, s.label as seat_label, gt.name as gate_name
    into prev from tickets tk join guests g on g.id = tk.guest_id
    left join seats s on s.id = tk.seat_id
    left join gates gt on gt.id = tk.checked_in_gate
   where tk.id = t.id;

  return jsonb_build_object('result', v_result,
    'guest_name', prev.guest_name, 'plus_one_name', t.plus_one_name, 'idx', t.idx,
    'seat_label', prev.seat_label, 'category', prev.category, 'reference', t.reference,
    'first_time', t.checked_in_at, 'first_gate', prev.gate_name);
end $$;

-- Host adds a guest within quota, atomically (row lock on host).
create or replace function pm_host_add_guest(
  p_host uuid, p_guest_id uuid, p_name text, p_phone text, p_qty int, p_lang text, p_link_hash text)
returns text language plpgsql set search_path = public as $$
declare h record; used int;
begin
  select * into h from hosts where id = p_host for update;
  if not found then return 'not_found'; end if;
  select coalesce(sum(quantity),0) into used from guests where host_id = p_host and deleted_at is null;
  if used + p_qty > h.quota then return 'over_quota'; end if;
  insert into guests(id, org_id, event_id, screening_id, host_id, name, phone, category, zone, language, quantity, source, link_token_hash)
  values (p_guest_id, h.org_id, h.event_id, h.screening_id, h.id, p_name, p_phone, h.category, h.zone,
          coalesce(p_lang, h.language), p_qty, 'host', p_link_hash);
  return 'ok';
end $$;

revoke execute on function pm_rate_limit(text,int,int) from public, anon, authenticated;
revoke execute on function pm_check_in(uuid,uuid,uuid,int,uuid,uuid,uuid,text,text,timestamptz) from public, anon, authenticated;
revoke execute on function pm_host_add_guest(uuid,uuid,text,text,int,text,text) from public, anon, authenticated;
revoke execute on function pm_no_change() from public, anon, authenticated;

insert into organizations(name) values ('Approval');

-- Public registration forms (e.g. a walkathon): people sign up through a link, get a number and a confirmation email.

create table public.registration_forms (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id),
  event_id uuid references public.events(id) on delete set null,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  title text not null,
  title_ar text,
  intro text,
  intro_ar text,
  event_date timestamptz,
  location text,
  civil_id text not null default 'optional' check (civil_id in ('off', 'optional', 'required')),
  capacity int check (capacity is null or capacity > 0),
  closes_at timestamptz,
  status text not null default 'open' check (status in ('open', 'closed')),
  time_zone text not null default 'Asia/Kuwait',
  created_by text,
  created_at timestamptz not null default now()
);
create index registration_forms_org on public.registration_forms(org_id);

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id),
  form_id uuid not null references public.registration_forms(id) on delete cascade,
  number int not null,
  name text not null,
  phone text not null,
  email text not null,
  civil_id text check (civil_id is null or civil_id ~ '^[0-9]{12}$'),
  language text not null default 'en' check (language in ('en', 'ar')),
  status text not null default 'registered' check (status in ('registered', 'cancelled')),
  email_status text not null default 'pending' check (email_status in ('pending', 'sent', 'failed', 'skipped')),
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (form_id, number)
);
create index registrations_form on public.registrations(form_id, number);
create unique index registrations_one_phone on public.registrations(form_id, phone) where status = 'registered';
create unique index registrations_one_civil_id on public.registrations(form_id, civil_id) where civil_id is not null and status = 'registered';

alter table public.registration_forms enable row level security;
alter table public.registrations enable row level security;

-- Register one person atomically: checks the form is open, not past its closing time and not full,
-- then gives the next number. Returns {ok, number, id} or {ok:false, error}.
create or replace function public.pm_register(
  p_form uuid, p_name text, p_phone text, p_email text, p_civil_id text, p_lang text)
returns jsonb language plpgsql set search_path = public as $$
declare
  f registration_forms%rowtype;
  n int;
  live int;
  r registrations%rowtype;
begin
  select * into f from registration_forms where id = p_form for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if f.status <> 'open' or (f.closes_at is not null and f.closes_at < now()) then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;
  if f.capacity is not null then
    select count(*) into live from registrations where form_id = f.id and status = 'registered';
    if live >= f.capacity then return jsonb_build_object('ok', false, 'error', 'full'); end if;
  end if;
  if exists (select 1 from registrations where form_id = f.id and status = 'registered' and phone = p_phone) then
    return jsonb_build_object('ok', false, 'error', 'duplicate_phone');
  end if;
  if p_civil_id is not null and exists (select 1 from registrations where form_id = f.id and status = 'registered' and civil_id = p_civil_id) then
    return jsonb_build_object('ok', false, 'error', 'duplicate_civil_id');
  end if;
  select coalesce(max(number), 0) + 1 into n from registrations where form_id = f.id;
  insert into registrations (org_id, form_id, number, name, phone, email, civil_id, language)
  values (f.org_id, f.id, n, p_name, p_phone, p_email, p_civil_id, case when p_lang = 'ar' then 'ar' else 'en' end)
  returning * into r;
  return jsonb_build_object('ok', true, 'number', r.number, 'id', r.id);
end $$;

revoke execute on function public.pm_register(uuid, text, text, text, text, text) from public, anon, authenticated;

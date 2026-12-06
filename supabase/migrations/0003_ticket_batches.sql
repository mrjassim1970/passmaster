-- Ticket batches: a run of serial numbers (and optionally seats) generated for one sponsor or guest.
create table public.ticket_batches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id),
  event_id uuid not null references public.events(id) on delete cascade,
  screening_id uuid not null references public.screenings(id),
  host_id uuid references public.hosts(id),
  guest_id uuid not null references public.guests(id),
  label text not null,
  serial_from int not null,
  serial_to int not null,
  seats_spec text,
  created_by text,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz
);
create index ticket_batches_event on public.ticket_batches(event_id);
alter table public.ticket_batches enable row level security;

alter table public.tickets add column serial int, add column batch_id uuid references public.ticket_batches(id);
create unique index tickets_event_serial on public.tickets(event_id, serial) where serial is not null and status in ('active','checked_in');
create index tickets_batch on public.tickets(batch_id) where batch_id is not null;

-- a batch guest holds the whole run of tickets
alter table public.guests drop constraint if exists guests_quantity_check;
alter table public.guests add constraint guests_quantity_check check (quantity between 1 and 1000);

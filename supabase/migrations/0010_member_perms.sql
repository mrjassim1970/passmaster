alter table public.memberships add column perms text[] not null default '{}'; -- Admin permission ticks: website, venues, events, privacy, team

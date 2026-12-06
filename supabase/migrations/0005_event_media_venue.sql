-- Cinema / host venue logo (e.g. Grand Cinemas), one per event.
alter table public.event_media drop constraint if exists event_media_kind_check;
alter table public.event_media add constraint event_media_kind_check check (kind in ('poster','banner','logo','venue','sponsor','gallery'));

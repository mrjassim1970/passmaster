-- Venues and events get a type. "Cinemas" become venues of any kind (cinema, theatre, concert hall, arena …),
-- and each event says what it is (concert, play, movie, other), so the event form can suggest the right venues.
-- Everything that exists today was a cinema premiere, so the defaults keep it that way.

alter table public.venues add column type text not null default 'cinema'
  check (type in ('cinema', 'theatre', 'concert_hall', 'arena', 'cultural_centre', 'outdoor'));

alter table public.events add column type text not null default 'movie'
  check (type in ('concert', 'play', 'movie', 'other'));

-- the ready-made venues, if they were already added
update public.venues set type = 'cultural_centre' where name = 'Sheikh Jaber Al-Ahmad Cultural Centre (JACC)';
update public.venues set type = 'arena' where name = 'The Arena Kuwait';

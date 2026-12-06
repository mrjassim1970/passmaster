-- Places in a hall; for open (free) seating this caps the tickets and the ticket numbers (1..capacity).
alter table public.screenings add column capacity int check (capacity is null or capacity between 1 and 10000);

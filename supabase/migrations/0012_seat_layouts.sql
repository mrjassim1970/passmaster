-- Seat layouts: a hall can carry a drawn seat plan (zones, rows, seats, aisles) as structured data.
-- When an event uses that hall, the plan is copied onto the screening and its seats are generated from it,
-- so later edits to the hall never change an event that already exists.
-- Shape (see src/lib/layout.ts):
--   { "version": 1, "zones": [ { "name": "Auditorium", "color": "#7F77DD", "kind": "seated",
--       "rows": [ { "row": "A", "seats": 24, "aisles": [12] } ] },
--     { "name": "Floor", "color": "#1D9E75", "kind": "standing", "capacity": 1500 } ] }

alter table public.venue_halls add column layout jsonb;
alter table public.screenings add column layout jsonb;

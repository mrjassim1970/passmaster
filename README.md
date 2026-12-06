# PassMaster

Guest tickets for film premieres — passmaster.me.

Premiere MVP (first target: The Angry Birds Movie 3, 23 Dec 2026):

- Staff sign-in (invite-only), English and Arabic (RTL)
- Events, halls (screenings), seat lists with auto-allocation (adjacent seats, best rows first, zones)
- Guest list: add, CSV import with duplicate check, plus-ones, cancel / reissue / change seat
- Sponsor links: each sponsor enters names up to their quota (`/h/<token>`)
- Signed QR tickets (Ed25519, `PM1.<payload>.<signature>`), guest ticket links (`/t/<token>`)
- Door scanner (`/scan`): join with a 6-digit gate PIN, camera scanning, atomic check-in
  (admits once, rejects the second scan), reference entry, name search with manual admit
- Live counters, recent scans, audit log, CSV export

## Stack

Next.js (App Router) on Vercel, Supabase Postgres + Auth (project `passmaster`).
All tables have row-level security on with no policies; only the server (secret key) reads data.

## Environment variables (Vercel)

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://ptfkxqntjxvnzsfblovg.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key from Supabase → Project Settings → API Keys |
| `SUPABASE_SECRET_KEY` | secret key from the same page (keep private) |
| `PM_MASTER_KEY` | random 32+ characters; encrypts event signing keys and derives link tokens. **Never change it after go-live** — old tickets and links would stop working. |
| `NEXT_PUBLIC_SITE_URL` | `https://passmaster.me` |

## Database

`supabase/migrations/0001_init.sql`.

## Local development

```
npm install
npm run dev
```
Put the variables above in `.env.local`.

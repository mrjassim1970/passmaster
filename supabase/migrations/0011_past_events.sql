-- Past events shown on the website (home + Events page), edited on Admin → Website.
-- poster / photos[].path: a path in the event-media bucket, or a site path starting with "/" (built-in images).
create table public.past_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  sort int not null default 0,
  title text not null,
  when_en text, when_ar text,
  venue_en text, venue_ar text,
  partner_en text, partner_ar text,
  text_en text, text_ar text,
  poster text,
  photos jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.past_events enable row level security;
create index past_events_org_sort on public.past_events (org_id, sort);

-- Start with the two past events that were written into the site.
insert into public.past_events (org_id, sort, title, when_en, when_ar, venue_en, venue_ar, partner_en, partner_ar, text_en, text_ar, poster, photos)
select o.id, 0, 'The Beast',
  '7 October 2026 · 8:00 pm', '٧ أكتوبر ٢٠٢٦ · ٨:٠٠ مساءً',
  'Grand Cinemas, Al Hamra Tower · Hall 6', 'جراند سينما، برج الحمراء · القاعة ٦',
  'With Cadillac (Al Ghanim) and Approval', 'بالتعاون مع كاديلاك (الغانم) وأبروفال',
  'The Kuwait VIP premiere of The Beast, starring Samuel L. Jackson and Joel Kinnaman. Guests walked a red carpet to a branded media wall and a Cadillac entrance arch, and every ticket came with a gift bag and themed treats.',
  'العرض الأول الخاص في الكويت لفيلم The Beast، بطولة صامويل إل. جاكسون وجويل كينامان. مشى الضيوف على السجادة الحمراء إلى جدار إعلامي وبوابة كاديلاك عند المدخل، وحصل كل صاحب تذكرة على حقيبة هدايا وحلويات بطابع الفيلم.',
  '/history/the-beast/poster.jpg',
  '[{"path":"/history/the-beast/media-wall.jpg"},{"path":"/history/the-beast/arch.jpg"},{"path":"/history/the-beast/concessions.jpg"},{"path":"/history/the-beast/gift-bags.jpg"}]'::jsonb
from public.organizations o
union all
select o.id, 1, 'The Angry Birds Movie 3', null, null,
  'Grand Cinemas, Al Hamra Tower', 'جراند سينما، برج الحمراء', null, null, null, null, null, '[]'::jsonb
from public.organizations o;

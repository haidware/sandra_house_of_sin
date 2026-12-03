alter table public.events
  add column if not exists location text not null default '',
  add column if not exists hotel_booking_url text not null default '';

update public.events as old_event
set
  slug = 'night-with-sandra-and-friends-dec-19',
  title = 'Night With Sandra and Friends',
  tagline = 'Hosted party · Live entertainment · Adults only',
  event_date = date '2026-12-19',
  location = 'Undisclosed',
  hotel_name = '',
  hotel_booking_url = '',
  summary = 'Join Sandra for a hosted adults-only party with music, live entertainment and time to meet and celebrate with other guests.',
  write_up = 'Arrive and settle in: Meet Sandra and the hosts, get familiar with the venue and enjoy a relaxed welcome before the evening gets underway.

The show: Enjoy a lively hosted night with music, entertainment and time to connect with other guests. The programme and atmosphere are designed to make it easy to join in or simply enjoy the show.

Make the night yours: Spend the evening dancing, socialising and enjoying the entertainment at your own pace. This event is for adults aged 18 and over. Respect, consent and personal boundaries are expected throughout.',
  is_featured = true,
  is_published = true,
  sort_order = 1
where old_event.slug = 'a-night-with-sandra'
  and not exists (
    select 1
    from public.events as replacement
    where replacement.slug = 'night-with-sandra-and-friends-dec-19'
      and replacement.id <> old_event.id
  );

update public.events
set is_published = false
where slug in ('a-night-with-sandra', 'the-social-edition', 'house-sessions');

insert into public.events
  (slug, title, tagline, event_date, location, hotel_name, hotel_booking_url,
   summary, write_up, image_url, image_path, is_featured, is_published, sort_order)
values
  (
    'night-with-sandra-and-friends-dec-19',
    'Night With Sandra and Friends',
    'Hosted party · Live entertainment · Adults only',
    date '2026-12-19',
    'Undisclosed',
    '',
    '',
    'Join Sandra for a hosted adults-only party with music, live entertainment and time to meet and celebrate with other guests.',
    'Arrive and settle in: Meet Sandra and the hosts, get familiar with the venue and enjoy a relaxed welcome before the evening gets underway.

The show: Enjoy a lively hosted night with music, entertainment and time to connect with other guests. The programme and atmosphere are designed to make it easy to join in or simply enjoy the show.

Make the night yours: Spend the evening dancing, socialising and enjoying the entertainment at your own pace. This event is for adults aged 18 and over. Respect, consent and personal boundaries are expected throughout.',
    'assets/a-night-with-sandra-poster.png',
    '',
    true,
    true,
    1
  ),
  (
    'strippers-night-with-sandra-and-friends-dec-27',
    'Strippers Night With Sandra and Friends',
    'Live show · White Rock Hotel · Adults only',
    date '2026-12-27',
    'White Rock Hotel',
    'White Rock Hotel',
    '',
    'Spend the evening with Sandra and friends at White Rock Hotel for an adults-only hosted night featuring a live show and entertainment.',
    'Arrive at White Rock Hotel and meet Sandra and the hosts. Enjoy the welcome, settle in and get ready for an evening centred around a live show.

Watch the show, enjoy the atmosphere and spend time with other adult guests. The hotel booking link will take you to the hotel booking page once it has been added by the event organiser.

This event is for adults aged 18 and over. Respect, consent and personal boundaries are expected throughout.',
    'assets/a-night-with-sandra-poster.png',
    '',
    false,
    true,
    2
  ),
  (
    'night-with-sandra-and-friends-dec-30',
    'Night With Sandra and Friends',
    'Hosted party · Live entertainment · Adults only',
    date '2026-12-30',
    'Undisclosed',
    '',
    '',
    'Celebrate with Sandra and friends at another adults-only hosted party with music, live entertainment and a welcoming social atmosphere.',
    'Arrive and settle in: Meet the hosts and enjoy a relaxed welcome as guests arrive.

The evening: Enjoy hosted entertainment, music, dancing and the chance to meet other guests in a comfortable, social setting.

At your own pace: Join in with the celebration or enjoy the show and company in your own way. This event is for adults aged 18 and over. Respect, consent and personal boundaries are expected throughout.',
    'assets/a-night-with-sandra-poster.png',
    '',
    false,
    true,
    3
  )
on conflict (slug) do update set
  title = excluded.title,
  tagline = excluded.tagline,
  event_date = excluded.event_date,
  location = excluded.location,
  hotel_name = excluded.hotel_name,
  hotel_booking_url = excluded.hotel_booking_url,
  summary = excluded.summary,
  write_up = excluded.write_up,
  image_url = excluded.image_url,
  is_featured = excluded.is_featured,
  is_published = excluded.is_published,
  sort_order = excluded.sort_order;

insert into public.event_packages
  (event_id, slug, name, price, description, inclusions, sort_order, is_active)
select events.id, packages.slug, packages.name, packages.price,
  packages.description, packages.inclusions, packages.sort_order, true
from public.events
cross join (
  values
    ('standard', 'Standard', 60000, 'Event gate fee and hotel accommodation', array['Event gate fee', 'Hotel accommodation', 'Admission to Night With Sandra and Friends']::text[], 1),
    ('premium', 'Premium', 100000, 'Premium event package', array['Event gate fee', 'Hotel accommodation', 'Admission to Night With Sandra and Friends']::text[], 2)
) as packages(slug, name, price, description, inclusions, sort_order)
where events.slug in (
  'night-with-sandra-and-friends-dec-19',
  'night-with-sandra-and-friends-dec-30'
)
on conflict (event_id, slug) do update set
  name = excluded.name,
  price = excluded.price,
  description = excluded.description,
  inclusions = excluded.inclusions,
  sort_order = excluded.sort_order,
  is_active = true;

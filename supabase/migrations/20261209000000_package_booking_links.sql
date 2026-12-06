alter table public.event_packages
  add column if not exists booking_url text not null default '';

update public.event_packages as packages
set booking_url = 'https://naijarooms.com/?hotel=white-rock-hotel-suites-667e2835&event=7ed36c7d-5ad8-4695-b645-c0af2e1eb523&package=7409a29f-765b-44c3-ac63-30a63896e202'
from public.events
where packages.event_id = events.id
  and events.slug = 'night-with-sandra-and-friends-dec-19'
  and packages.slug = 'premium';

notify pgrst, 'reload schema';

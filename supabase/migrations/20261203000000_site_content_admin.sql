create table if not exists public.site_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  tagline text not null default '',
  event_date date,
  summary text not null default '',
  write_up text not null default '',
  hotel_name text not null default '',
  image_url text not null default '',
  image_path text not null default '',
  is_featured boolean not null default false,
  is_published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.event_packages (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  slug text not null,
  name text not null,
  price integer not null check (price >= 0),
  description text not null default '',
  inclusions text[] not null default '{}',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  unique (event_id, slug)
);

create table if not exists public.gallery_images (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events (id) on delete set null,
  caption text not null default '',
  alt_text text not null default '',
  image_url text not null,
  image_path text not null default '',
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists events_published_order_idx
  on public.events (is_published, sort_order);
create index if not exists event_packages_event_order_idx
  on public.event_packages (event_id, is_active, sort_order);
create index if not exists gallery_images_published_order_idx
  on public.gallery_images (is_published, sort_order);

create or replace function public.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.site_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_site_admin() from public;
grant execute on function public.is_site_admin() to authenticated;

create or replace function public.set_event_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_events_updated_at on public.events;
create trigger set_events_updated_at
before update on public.events
for each row execute function public.set_event_updated_at();

alter table public.site_admins enable row level security;
alter table public.events enable row level security;
alter table public.event_packages enable row level security;
alter table public.gallery_images enable row level security;

drop policy if exists "Admins can read their own membership" on public.site_admins;
create policy "Admins can read their own membership"
  on public.site_admins for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Public can read published events" on public.events;
create policy "Public can read published events"
  on public.events for select to anon, authenticated
  using (is_published or (select public.is_site_admin()));
drop policy if exists "Admins can insert events" on public.events;
create policy "Admins can insert events"
  on public.events for insert to authenticated
  with check ((select public.is_site_admin()));
drop policy if exists "Admins can update events" on public.events;
create policy "Admins can update events"
  on public.events for update to authenticated
  using ((select public.is_site_admin()))
  with check ((select public.is_site_admin()));
drop policy if exists "Admins can delete events" on public.events;
create policy "Admins can delete events"
  on public.events for delete to authenticated
  using ((select public.is_site_admin()));

drop policy if exists "Public can read active packages for visible events" on public.event_packages;
create policy "Public can read active packages for visible events"
  on public.event_packages for select to anon, authenticated
  using (
    (is_active and exists (
      select 1 from public.events
      where events.id = event_packages.event_id and events.is_published
    ))
    or (select public.is_site_admin())
  );
drop policy if exists "Admins can insert event packages" on public.event_packages;
create policy "Admins can insert event packages"
  on public.event_packages for insert to authenticated
  with check ((select public.is_site_admin()));
drop policy if exists "Admins can update event packages" on public.event_packages;
create policy "Admins can update event packages"
  on public.event_packages for update to authenticated
  using ((select public.is_site_admin()))
  with check ((select public.is_site_admin()));
drop policy if exists "Admins can delete event packages" on public.event_packages;
create policy "Admins can delete event packages"
  on public.event_packages for delete to authenticated
  using ((select public.is_site_admin()));

drop policy if exists "Public can read published gallery images" on public.gallery_images;
create policy "Public can read published gallery images"
  on public.gallery_images for select to anon, authenticated
  using (is_published or (select public.is_site_admin()));
drop policy if exists "Admins can insert gallery images" on public.gallery_images;
create policy "Admins can insert gallery images"
  on public.gallery_images for insert to authenticated
  with check ((select public.is_site_admin()));
drop policy if exists "Admins can update gallery images" on public.gallery_images;
create policy "Admins can update gallery images"
  on public.gallery_images for update to authenticated
  using ((select public.is_site_admin()))
  with check ((select public.is_site_admin()));
drop policy if exists "Admins can delete gallery images" on public.gallery_images;
create policy "Admins can delete gallery images"
  on public.gallery_images for delete to authenticated
  using ((select public.is_site_admin()));

grant select on public.events, public.event_packages, public.gallery_images to anon, authenticated;
grant insert, update, delete on public.events, public.event_packages, public.gallery_images to authenticated;
grant select on public.site_admins to authenticated;

insert into storage.buckets (id, name, public)
values ('sandra-site-media', 'sandra-site-media', true)
on conflict (id) do nothing;

drop policy if exists "Public can view site media" on storage.objects;
create policy "Public can view site media"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'sandra-site-media');
drop policy if exists "Admins can upload site media" on storage.objects;
create policy "Admins can upload site media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'sandra-site-media' and (select public.is_site_admin()));
drop policy if exists "Admins can update site media" on storage.objects;
create policy "Admins can update site media"
  on storage.objects for update to authenticated
  using (bucket_id = 'sandra-site-media' and (select public.is_site_admin()))
  with check (bucket_id = 'sandra-site-media' and (select public.is_site_admin()));
drop policy if exists "Admins can delete site media" on storage.objects;
create policy "Admins can delete site media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'sandra-site-media' and (select public.is_site_admin()));

insert into public.events
  (slug, title, tagline, summary, write_up, image_url, is_featured, is_published, sort_order)
values
  (
    'a-night-with-sandra',
    'A Night With Sandra',
    'Sandra''s signature show · Adults only',
    'Arrive and connect, enjoy a private session with your chosen partner, then return for dancing, drinks, games and more fun.',
    'Connection build-up: Check in, meet the hosts and settle into the room. Get to know the other adult guests, enjoy the atmosphere and connect at your own pace. The host explains the evening and house etiquette so everyone can feel comfortable before the main event begins.

Private seduction session: Guests who have chosen their own partner can leave the event for private time together at their arranged hotel accommodation. For guests selecting Premium, partner arrangements and settlement are coordinated in advance. All participation is between consenting adults, and personal boundaries must be respected.

Dancing and more fun: Come back to the event for music, dancing, drinks, games and more social time with the group. Enjoy the rest of the night, meet other guests and take the evening at your own pace.',
    'assets/a-night-with-sandra-poster.png',
    true,
    true,
    1
  ),
  (
    'the-social-edition',
    'The Social Edition',
    'Music · Connection · Live show',
    'A lively hosted night to meet, enjoy live entertainment and dance. Come for the atmosphere, stay for the company and the show.',
    'Arrive, mingle and get comfortable. Enjoy a hosted live show, music and time to connect with other guests before dancing together through the evening.',
    'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=1000&q=85',
    false,
    true,
    2
  ),
  (
    'house-sessions',
    'House Sessions',
    'Intimate · Curated · Private',
    'A more intimate House of Sin event, carefully hosted for guests looking for a personal atmosphere, thoughtful entertainment and a night to remember.',
    'Enjoy a personal welcome, a carefully curated experience and a private event paced around the comfort and preferences of its guests.',
    'https://images.unsplash.com/photo-1524368535928-5b5e00ddc76b?auto=format&fit=crop&w=1000&q=85',
    false,
    true,
    3
  )
on conflict (slug) do nothing;

insert into public.event_packages
  (event_id, slug, name, price, description, inclusions, sort_order)
select events.id, packages.slug, packages.name, packages.price, packages.description, packages.inclusions, packages.sort_order
from public.events
cross join (
  values
    ('standard', 'Standard', 40000, 'Bring your chosen partner', array['Event gate fee', 'Hotel accommodation', 'Private time with your chosen partner', 'Full admission to A Night With Sandra']::text[], 1),
    ('premium', 'Premium', 80000, 'Partner arrangement', array['Event gate fee', 'Hotel accommodation', 'Partner arrangement and settlement coordinated in advance', 'Full admission to A Night With Sandra']::text[], 2)
) as packages(slug, name, price, description, inclusions, sort_order)
where events.slug = 'a-night-with-sandra'
on conflict (event_id, slug) do nothing;

insert into public.gallery_images (caption, alt_text, image_url, sort_order, is_published)
select gallery.caption, gallery.alt_text, gallery.image_url, gallery.sort_order, true
from (
  values
    ('A Night With Sandra', 'A Night with Sandra and Friends event poster', 'assets/a-night-with-sandra-poster.png', 1),
    ('The Social Edition', 'Crowd enjoying a live music event', 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=1000&q=85', 2),
    ('House Sessions', 'Private event with live music and lighting', 'https://images.unsplash.com/photo-1524368535928-5b5e00ddc76b?auto=format&fit=crop&w=1000&q=85', 3),
    ('A night to remember', 'Nighttime celebration', 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1000&q=85', 4)
) as gallery(caption, alt_text, image_url, sort_order)
where not exists (
  select 1 from public.gallery_images existing
  where existing.caption = gallery.caption
);

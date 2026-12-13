create table if not exists public.connect_listings (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 1 and 80),
  age smallint not null check (age between 18 and 120),
  location text not null default '' check (char_length(location) <= 120),
  biography text not null default '' check (char_length(biography) <= 1000),
  adult_verified boolean not null default false,
  adult_verified_at timestamptz,
  consent_confirmed boolean not null default false,
  consent_confirmed_at timestamptz,
  is_published boolean not null default false,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not is_published or (adult_verified and consent_confirmed))
);

create table if not exists public.connect_listing_interests (
  listing_id uuid not null references public.connect_listings (id) on delete cascade,
  interest_id uuid not null references public.connect_interests (id) on delete restrict,
  primary key (listing_id, interest_id)
);

create table if not exists public.connect_listing_media (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.connect_listings (id) on delete cascade,
  media_type text not null check (media_type in ('photo', 'intro_video')),
  object_path text not null unique,
  moderation_status text not null default 'pending'
    check (moderation_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  check (object_path like 'listings/' || listing_id::text || '/%')
);

create table if not exists public.connect_site_settings (
  id smallint primary key default 1 check (id = 1),
  admin_whatsapp_number text not null default ''
    check (admin_whatsapp_number = '' or admin_whatsapp_number ~ '^\+?[1-9][0-9]{7,14}$'),
  updated_at timestamptz not null default now()
);

insert into public.connect_site_settings (id)
values (1)
on conflict (id) do nothing;

create index if not exists connect_listings_public_idx
  on public.connect_listings (is_published, is_featured desc, updated_at desc);
create index if not exists connect_listing_media_review_idx
  on public.connect_listing_media (listing_id, moderation_status, created_at);

create or replace function public.connect_set_listing_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_connect_listing_updated_at on public.connect_listings;
create trigger set_connect_listing_updated_at
before update on public.connect_listings
for each row execute function public.connect_set_listing_updated_at();

alter table public.connect_listings enable row level security;
alter table public.connect_listing_interests enable row level security;
alter table public.connect_listing_media enable row level security;
alter table public.connect_site_settings enable row level security;

revoke all on public.connect_listings, public.connect_listing_interests,
  public.connect_listing_media, public.connect_site_settings
  from anon, authenticated;
grant all on public.connect_listings, public.connect_listing_interests,
  public.connect_listing_media, public.connect_site_settings
  to service_role;
revoke all on function public.connect_set_listing_updated_at() from public;

drop trigger if exists create_connect_member_after_signup on auth.users;
revoke all on public.connect_members, public.connect_profiles, public.connect_interests,
  public.connect_profile_interests, public.connect_contact_preferences, public.connect_media,
  public.connect_connections, public.connect_passes, public.connect_favorites,
  public.connect_profile_views, public.connect_messages, public.connect_blocks,
  public.connect_reports
  from anon, authenticated;
revoke all on function public.connect_is_verified_member() from authenticated;
revoke all on function public.connect_can_edit_profile(uuid) from authenticated;
drop function if exists public.connect_discover_profiles(text, uuid);
drop function if exists public.connect_discover_profiles(text, uuid, boolean);
revoke all on function public.connect_profile_media(uuid) from authenticated;
revoke all on function public.connect_record_profile_view(uuid) from authenticated;
revoke all on function public.connect_discovery_action(uuid, text) from authenticated;
revoke all on function public.connect_update_connection(uuid, text) from authenticated;
revoke all on function public.connect_block_member(uuid) from authenticated;
revoke all on function public.connect_my_connections() from authenticated;
revoke all on function public.connect_dashboard_stats() from authenticated;
revoke all on function public.connect_get_whatsapp(uuid) from authenticated;
revoke all on function public.connect_submit_report(uuid, text, text) from authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ladies-connect-media',
  'ladies-connect-media',
  false,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = excluded.allowed_mime_types;

notify pgrst, 'reload schema';

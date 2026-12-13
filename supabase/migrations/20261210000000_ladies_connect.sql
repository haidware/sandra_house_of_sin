create table if not exists public.connect_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  member_type text not null check (member_type in ('lady', 'guest')),
  date_of_birth date not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'suspended')),
  age_verified boolean not null default false,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists public.connect_profiles (
  user_id uuid primary key references public.connect_members (user_id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  location text not null default '' check (char_length(location) <= 120),
  biography text not null default '' check (char_length(biography) <= 1000),
  moderation_status text not null default 'pending'
    check (moderation_status in ('pending', 'approved', 'rejected')),
  is_visible boolean not null default false,
  is_featured boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.connect_interests (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 60),
  is_active boolean not null default true,
  sort_order integer not null default 0 check (sort_order between 0 and 10000),
  created_at timestamptz not null default now()
);

create table if not exists public.connect_profile_interests (
  user_id uuid not null references public.connect_profiles (user_id) on delete cascade,
  interest_id uuid not null references public.connect_interests (id) on delete restrict,
  primary key (user_id, interest_id)
);

create table if not exists public.connect_contact_preferences (
  user_id uuid primary key references public.connect_members (user_id) on delete cascade,
  whatsapp_enabled boolean not null default false,
  whatsapp_number text not null default ''
    check (whatsapp_number = '' or whatsapp_number ~ '^\+?[1-9][0-9]{7,14}$')
);

create table if not exists public.connect_media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.connect_profiles (user_id) on delete cascade,
  media_type text not null check (media_type in ('photo', 'intro_video')),
  object_path text not null unique,
  moderation_status text not null default 'pending'
    check (moderation_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  check (object_path like user_id::text || '/%')
);

create table if not exists public.connect_connections (
  id uuid primary key default gen_random_uuid(),
  member_a uuid not null references public.connect_members (user_id) on delete cascade,
  member_b uuid not null references public.connect_members (user_id) on delete cascade,
  requested_by uuid not null references public.connect_members (user_id) on delete cascade,
  recipient_id uuid not null references public.connect_members (user_id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'withdrawn', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (member_a < member_b),
  check (
    (requested_by = member_a and recipient_id = member_b)
    or (requested_by = member_b and recipient_id = member_a)
  ),
  unique (member_a, member_b)
);

create table if not exists public.connect_passes (
  viewer_id uuid not null references public.connect_members (user_id) on delete cascade,
  profile_id uuid not null references public.connect_profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (viewer_id, profile_id),
  check (viewer_id <> profile_id)
);

create table if not exists public.connect_favorites (
  viewer_id uuid not null references public.connect_members (user_id) on delete cascade,
  profile_id uuid not null references public.connect_profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (viewer_id, profile_id),
  check (viewer_id <> profile_id)
);

create table if not exists public.connect_profile_views (
  id bigint generated always as identity primary key,
  viewer_id uuid not null references public.connect_members (user_id) on delete cascade,
  profile_id uuid not null references public.connect_profiles (user_id) on delete cascade,
  viewed_at timestamptz not null default now(),
  check (viewer_id <> profile_id)
);

create table if not exists public.connect_messages (
  id bigint generated always as identity primary key,
  connection_id uuid not null references public.connect_connections (id) on delete cascade,
  sender_id uuid not null references public.connect_members (user_id) on delete cascade,
  recipient_id uuid not null references public.connect_members (user_id) on delete cascade,
  body text not null check (char_length(body) between 1 and 3000),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create table if not exists public.connect_blocks (
  blocker_id uuid not null references public.connect_members (user_id) on delete cascade,
  blocked_id uuid not null references public.connect_members (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.connect_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.connect_members (user_id) on delete cascade,
  reported_id uuid not null references public.connect_members (user_id) on delete cascade,
  reason text not null check (reason in ('harassment', 'underage', 'fake_profile', 'inappropriate_media', 'other')),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open'
    check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  check (reporter_id <> reported_id)
);

create index if not exists connect_members_review_idx
  on public.connect_members (status, created_at desc);
create index if not exists connect_profiles_discovery_idx
  on public.connect_profiles (is_visible, is_featured desc, location);
create index if not exists connect_media_review_idx
  on public.connect_media (moderation_status, created_at desc);
create index if not exists connect_connections_inbox_idx
  on public.connect_connections (recipient_id, status, created_at desc);
create index if not exists connect_messages_thread_idx
  on public.connect_messages (connection_id, created_at);
create index if not exists connect_reports_queue_idx
  on public.connect_reports (status, created_at desc);
create index if not exists connect_profile_views_owner_idx
  on public.connect_profile_views (profile_id, viewed_at desc);

create or replace function public.connect_is_verified_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.connect_members m
    where m.user_id = (select auth.uid())
      and m.status = 'approved'
      and m.age_verified
      and m.date_of_birth <= current_date - interval '18 years'
  );
$$;

create or replace function public.connect_can_edit_profile(profile_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select profile_user_id = (select auth.uid())
    and exists (
      select 1
      from public.connect_members m
      where m.user_id = profile_user_id
        and m.member_type = 'lady'
        and m.status in ('pending', 'approved')
    );
$$;

create or replace function public.connect_create_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  member_kind text;
  birth_date date;
  display_label text;
begin
  member_kind := new.raw_user_meta_data ->> 'connect_member_type';
  if member_kind is null or member_kind not in ('lady', 'guest') then
    return new;
  end if;

  begin
    birth_date := (new.raw_user_meta_data ->> 'connect_date_of_birth')::date;
  exception when others then
    raise exception 'Enter a valid date of birth to create a Ladies Connect account.';
  end;
  if birth_date is null or birth_date > current_date - interval '18 years' then
    raise exception 'Ladies Connect is only available to adults aged 18 and over.';
  end if;

  display_label := left(
    btrim(coalesce(new.raw_user_meta_data ->> 'connect_display_name', '')),
    80
  );
  insert into public.connect_members (user_id, member_type, date_of_birth)
  values (new.id, member_kind, birth_date);
  insert into public.connect_profiles (user_id, display_name)
  values (new.id, display_label);
  return new;
end;
$$;

drop trigger if exists create_connect_member_after_signup on auth.users;
create trigger create_connect_member_after_signup
after insert on auth.users
for each row execute function public.connect_create_member();

create or replace function public.connect_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_connect_profile_updated_at on public.connect_profiles;
create trigger set_connect_profile_updated_at
before update on public.connect_profiles
for each row execute function public.connect_set_updated_at();

create or replace function public.connect_review_profile_edits()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.display_name is distinct from old.display_name
    or new.location is distinct from old.location
    or new.biography is distinct from old.biography then
    new.moderation_status := 'pending';
    new.is_visible := false;
  end if;
  return new;
end;
$$;

drop trigger if exists review_connect_profile_edits on public.connect_profiles;
create trigger review_connect_profile_edits
before update on public.connect_profiles
for each row execute function public.connect_review_profile_edits();

drop trigger if exists set_connect_connection_updated_at on public.connect_connections;
create trigger set_connect_connection_updated_at
before update on public.connect_connections
for each row execute function public.connect_set_updated_at();

create or replace function public.connect_restrict_unapproved_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'approved'
    or not new.age_verified
    or new.date_of_birth > current_date - interval '18 years' then
    update public.connect_profiles
    set is_visible = false
    where user_id = new.user_id;
    update public.connect_connections
    set status = 'blocked'
    where (member_a = new.user_id or member_b = new.user_id)
      and status in ('pending', 'accepted');
    update public.connect_contact_preferences
    set whatsapp_enabled = false
    where user_id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists restrict_unapproved_connect_member on public.connect_members;
create trigger restrict_unapproved_connect_member
after update of status, age_verified, date_of_birth on public.connect_members
for each row execute function public.connect_restrict_unapproved_member();

create or replace function public.connect_limit_member_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  select count(*) into existing_count
  from public.connect_media media
  where media.user_id = new.user_id
    and media.media_type = new.media_type
    and media.moderation_status <> 'rejected';

  if new.media_type = 'photo' and existing_count >= 5 then
    raise exception 'A profile can have up to five photos.';
  end if;
  if new.media_type = 'intro_video' and existing_count >= 1 then
    raise exception 'A profile can have one introduction video.';
  end if;
  return new;
end;
$$;

drop trigger if exists limit_connect_member_media on public.connect_media;
create trigger limit_connect_member_media
before insert on public.connect_media
for each row execute function public.connect_limit_member_media();

drop function if exists public.connect_discover_profiles(text, uuid);
create or replace function public.connect_discover_profiles(
  p_location text default '',
  p_interest uuid default null,
  p_saved_only boolean default false
)
returns table (
  user_id uuid,
  display_name text,
  age integer,
  location text,
  biography text,
  is_featured boolean,
  interests text[],
  photo_path text,
  intro_video_path text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.connect_is_verified_member() then
    raise exception 'An approved 18+ account is required to discover members.';
  end if;

  return query
  select
    p.user_id,
    p.display_name,
    extract(year from age(current_date, m.date_of_birth))::integer,
    p.location,
    p.biography,
    p.is_featured,
    coalesce((
      select array_agg(i.name order by i.sort_order, i.name)
      from public.connect_profile_interests pi
      join public.connect_interests i on i.id = pi.interest_id and i.is_active
      where pi.user_id = p.user_id
    ), array[]::text[]),
    (
      select media.object_path from public.connect_media media
      where media.user_id = p.user_id
        and media.media_type = 'photo'
        and media.moderation_status = 'approved'
      order by media.created_at
      limit 1
    ),
    (
      select media.object_path from public.connect_media media
      where media.user_id = p.user_id
        and media.media_type = 'intro_video'
        and media.moderation_status = 'approved'
      order by media.created_at
      limit 1
    )
  from public.connect_profiles p
  join public.connect_members m on m.user_id = p.user_id
  where p.user_id <> (select auth.uid())
    and m.member_type = 'lady'
    and m.status = 'approved'
    and m.age_verified
    and m.date_of_birth <= current_date - interval '18 years'
    and p.moderation_status = 'approved'
    and p.is_visible
    and (nullif(btrim(p_location), '') is null or p.location ilike '%' || btrim(p_location) || '%')
    and (
      p_interest is null
      or exists (
        select 1 from public.connect_profile_interests pi
        where pi.user_id = p.user_id and pi.interest_id = p_interest
      )
    )
    and (
      not p_saved_only
      or exists (
        select 1 from public.connect_favorites favorite
        where favorite.viewer_id = (select auth.uid())
          and favorite.profile_id = p.user_id
      )
    )
    and (
      p_saved_only
      or not exists (
        select 1 from public.connect_passes pass
        where pass.viewer_id = (select auth.uid()) and pass.profile_id = p.user_id
      )
    )
    and not exists (
      select 1 from public.connect_blocks b
      where (b.blocker_id = (select auth.uid()) and b.blocked_id = p.user_id)
        or (b.blocker_id = p.user_id and b.blocked_id = (select auth.uid()))
    )
    and (
      p_saved_only
      or not exists (
        select 1 from public.connect_connections c
        where c.member_a = least((select auth.uid()), p.user_id)
          and c.member_b = greatest((select auth.uid()), p.user_id)
          and c.status in ('pending', 'accepted', 'blocked')
      )
    )
  order by p.is_featured desc, p.updated_at desc
  limit 100;
end;
$$;

create or replace function public.connect_profile_media(profile_user_id uuid)
returns table (id uuid, media_type text, object_path text, moderation_status text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if profile_user_id <> (select auth.uid())
    and not public.connect_is_verified_member() then
    raise exception 'An approved 18+ account is required to view member media.';
  end if;
  if profile_user_id <> (select auth.uid()) and not exists (
    select 1
    from public.connect_profiles p
    join public.connect_members m on m.user_id = p.user_id
    where p.user_id = profile_user_id
      and p.is_visible
      and m.member_type = 'lady'
      and m.status = 'approved'
      and m.age_verified
      and m.date_of_birth <= current_date - interval '18 years'
      and p.moderation_status = 'approved'
  ) then
    raise exception 'This profile is not available.';
  end if;
  return query
  select media.id, media.media_type, media.object_path,
    media.moderation_status, media.created_at
  from public.connect_media media
  where media.user_id = profile_user_id
    and (
      media.user_id = (select auth.uid())
      or media.moderation_status = 'approved'
    )
  order by media.created_at;
end;
$$;

create or replace function public.connect_record_profile_view(profile_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.connect_is_verified_member()
    or profile_user_id = (select auth.uid())
    or not exists (
      select 1
      from public.connect_profiles p
      join public.connect_members m on m.user_id = p.user_id
      where p.user_id = profile_user_id
        and p.is_visible
        and m.member_type = 'lady'
        and m.status = 'approved'
        and m.age_verified
        and m.date_of_birth <= current_date - interval '18 years'
        and p.moderation_status = 'approved'
    )
    or exists (
      select 1 from public.connect_blocks b
      where (b.blocker_id = (select auth.uid()) and b.blocked_id = profile_user_id)
        or (b.blocker_id = profile_user_id and b.blocked_id = (select auth.uid()))
    ) then
    raise exception 'This profile cannot be viewed.';
  end if;
  insert into public.connect_profile_views (viewer_id, profile_id)
  values ((select auth.uid()), profile_user_id);
end;
$$;

create or replace function public.connect_discovery_action(
  profile_user_id uuid,
  action text
)
returns table (connection_id uuid, connection_status text, matched boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  existing public.connect_connections%rowtype;
begin
  if not public.connect_is_verified_member() or caller_id = profile_user_id then
    raise exception 'An approved 18+ account is required.';
  end if;
  if action not in ('like', 'pass') then
    raise exception 'Choose like or pass.';
  end if;
  if not exists (
    select 1
    from public.connect_profiles p
    join public.connect_members m on m.user_id = p.user_id
    where p.user_id = profile_user_id
      and p.is_visible
      and m.member_type = 'lady'
      and m.status = 'approved'
      and m.age_verified
      and m.date_of_birth <= current_date - interval '18 years'
      and p.moderation_status = 'approved'
  ) then
    raise exception 'This profile is not available.';
  end if;
  if exists (
    select 1 from public.connect_blocks b
    where (b.blocker_id = caller_id and b.blocked_id = profile_user_id)
      or (b.blocker_id = profile_user_id and b.blocked_id = caller_id)
  ) then
    raise exception 'This profile is not available.';
  end if;

  if action = 'pass' then
    insert into public.connect_passes (viewer_id, profile_id)
    values (caller_id, profile_user_id)
    on conflict (viewer_id, profile_id) do nothing;
    return query select null::uuid, 'passed'::text, false;
    return;
  end if;

  select * into existing
  from public.connect_connections c
  where c.member_a = least(caller_id, profile_user_id)
    and c.member_b = greatest(caller_id, profile_user_id)
  for update;

  if found then
    if existing.status = 'blocked' then
      raise exception 'This profile is not available.';
    elsif existing.status = 'pending' and existing.requested_by = profile_user_id then
      update public.connect_connections
      set status = 'accepted'
      where id = existing.id;
      return query select existing.id, 'accepted'::text, true;
      return;
    elsif existing.status = 'declined' then
      raise exception 'This member declined the connection request.';
    elsif existing.status = 'withdrawn' then
      update public.connect_connections
      set requested_by = caller_id,
          recipient_id = profile_user_id,
          status = 'pending'
      where id = existing.id;
      return query select existing.id, 'pending'::text, false;
      return;
    else
      return query select existing.id, existing.status, existing.status = 'accepted';
      return;
    end if;
  end if;

  insert into public.connect_connections
    (member_a, member_b, requested_by, recipient_id, status)
  values (
    least(caller_id, profile_user_id),
    greatest(caller_id, profile_user_id),
    caller_id,
    profile_user_id,
    'pending'
  )
  returning id into connection_id;
  return query select connection_id, 'pending'::text, false;
end;
$$;

create or replace function public.connect_update_connection(
  connection_id uuid,
  action text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_connection public.connect_connections%rowtype;
  caller_id uuid := (select auth.uid());
begin
  if not public.connect_is_verified_member() then
    raise exception 'An approved 18+ account is required.';
  end if;
  select * into current_connection
  from public.connect_connections c
  where c.id = connection_id
    and caller_id in (c.member_a, c.member_b)
  for update;
  if not found then
    raise exception 'Connection not found.';
  end if;

  if action = 'accept'
    and current_connection.status = 'pending'
    and current_connection.recipient_id = caller_id then
    update public.connect_connections set status = 'accepted' where id = connection_id;
  elsif action = 'decline'
    and current_connection.status = 'pending'
    and current_connection.recipient_id = caller_id then
    update public.connect_connections set status = 'declined' where id = connection_id;
  elsif action = 'withdraw'
    and current_connection.status = 'pending'
    and current_connection.requested_by = caller_id then
    update public.connect_connections set status = 'withdrawn' where id = connection_id;
  elsif action = 'block' then
    insert into public.connect_blocks (blocker_id, blocked_id)
    values (
      caller_id,
      case when current_connection.member_a = caller_id
        then current_connection.member_b else current_connection.member_a end
    )
    on conflict do nothing;
    update public.connect_connections set status = 'blocked' where id = connection_id;
  else
    raise exception 'That connection action is not available.';
  end if;

  return (select c.status from public.connect_connections c where c.id = connection_id);
end;
$$;

create or replace function public.connect_block_member(blocked_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
begin
  if not public.connect_is_verified_member()
    or blocked_user_id = caller_id
    or not exists (
      select 1 from public.connect_members m
      where m.user_id = blocked_user_id
        and m.status = 'approved'
        and m.age_verified
        and m.date_of_birth <= current_date - interval '18 years'
    ) then
    raise exception 'This member cannot be blocked.';
  end if;
  insert into public.connect_blocks (blocker_id, blocked_id)
  values (caller_id, blocked_user_id)
  on conflict do nothing;
  update public.connect_connections
  set status = 'blocked'
  where member_a = least(caller_id, blocked_user_id)
    and member_b = greatest(caller_id, blocked_user_id)
    and status in ('pending', 'accepted');
end;
$$;

create or replace function public.connect_my_connections()
returns table (
  id uuid,
  other_user_id uuid,
  other_display_name text,
  other_member_type text,
  status text,
  requested_by uuid,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.connect_is_verified_member() then
    raise exception 'An approved 18+ account is required.';
  end if;
  return query
  select c.id, other_member.user_id, other_profile.display_name,
    other_member.member_type, c.status, c.requested_by, c.created_at
  from public.connect_connections c
  join public.connect_members other_member
    on other_member.user_id = case when c.member_a = auth.uid() then c.member_b else c.member_a end
  join public.connect_profiles other_profile on other_profile.user_id = other_member.user_id
  where auth.uid() in (c.member_a, c.member_b)
    and c.status <> 'blocked'
    and other_member.status = 'approved'
    and other_member.age_verified
    and other_member.date_of_birth <= current_date - interval '18 years'
    and not exists (
      select 1 from public.connect_blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id = other_member.user_id)
        or (b.blocker_id = other_member.user_id and b.blocked_id = auth.uid())
    )
  order by c.created_at desc;
end;
$$;

create or replace function public.connect_dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
begin
  if not public.connect_is_verified_member() then
    raise exception 'An approved 18+ account is required.';
  end if;
  return jsonb_build_object(
    'profile_views', (
      select count(*) from public.connect_profile_views v where v.profile_id = caller_id
    ),
    'likes_received', (
      select count(*) from public.connect_connections c
      where c.recipient_id = caller_id and c.status = 'pending'
    ),
    'accepted_connections', (
      select count(*) from public.connect_connections c
      where caller_id in (c.member_a, c.member_b) and c.status = 'accepted'
    ),
    'messages', (
      select count(*) from public.connect_messages m
      where m.recipient_id = caller_id
        and exists (
          select 1 from public.connect_connections c
          where c.id = m.connection_id and c.status = 'accepted'
        )
    )
  );
end;
$$;

create or replace function public.connect_get_whatsapp(target_user_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  contact_number text;
begin
  if not public.connect_is_verified_member()
    or not exists (
      select 1 from public.connect_connections c
      where c.status = 'accepted'
        and c.member_a = least(caller_id, target_user_id)
        and c.member_b = greatest(caller_id, target_user_id)
    )
    or exists (
      select 1 from public.connect_blocks b
      where (b.blocker_id = caller_id and b.blocked_id = target_user_id)
        or (b.blocker_id = target_user_id and b.blocked_id = caller_id)
    ) then
    raise exception 'WhatsApp is available only for an accepted, unblocked connection.';
  end if;

  select cp.whatsapp_number into contact_number
  from public.connect_contact_preferences cp
  where cp.user_id = target_user_id and cp.whatsapp_enabled;
  if contact_number is null or contact_number = '' then
    raise exception 'This member has not enabled WhatsApp contact.';
  end if;
  return contact_number;
end;
$$;

create or replace function public.connect_submit_report(
  reported_user_id uuid,
  report_reason text,
  report_details text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_report uuid;
begin
  if not public.connect_is_verified_member() then
    raise exception 'An approved 18+ account is required.';
  end if;
  if reported_user_id = (select auth.uid())
    or report_reason not in ('harassment', 'underage', 'fake_profile', 'inappropriate_media', 'other')
    or char_length(coalesce(report_details, '')) > 1000
    or not exists (
      select 1 from public.connect_members m
      where m.user_id = reported_user_id and m.status <> 'rejected'
    ) then
    raise exception 'Enter a valid report.';
  end if;
  insert into public.connect_reports (reporter_id, reported_id, reason, details)
  values ((select auth.uid()), reported_user_id, report_reason, coalesce(report_details, ''))
  returning id into created_report;
  return created_report;
end;
$$;

alter table public.connect_members enable row level security;
alter table public.connect_profiles enable row level security;
alter table public.connect_interests enable row level security;
alter table public.connect_profile_interests enable row level security;
alter table public.connect_contact_preferences enable row level security;
alter table public.connect_media enable row level security;
alter table public.connect_connections enable row level security;
alter table public.connect_passes enable row level security;
alter table public.connect_favorites enable row level security;
alter table public.connect_profile_views enable row level security;
alter table public.connect_messages enable row level security;
alter table public.connect_blocks enable row level security;
alter table public.connect_reports enable row level security;

drop policy if exists "Members can read their own private account" on public.connect_members;
create policy "Members can read their own private account"
  on public.connect_members for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_site_admin()));

drop policy if exists "Members can read their own profile or visible approved profiles" on public.connect_profiles;
create policy "Members can read their own profile or visible approved profiles"
  on public.connect_profiles for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      (select public.connect_is_verified_member())
      and is_visible
      and exists (
        select 1 from public.connect_members m
        where m.user_id = connect_profiles.user_id
          and m.member_type = 'lady'
          and m.status = 'approved'
          and m.age_verified
          and m.date_of_birth <= current_date - interval '18 years'
          and connect_profiles.moderation_status = 'approved'
      )
    )
  );
drop policy if exists "Ladies can update their own profile" on public.connect_profiles;
create policy "Ladies can update their own profile"
  on public.connect_profiles for update to authenticated
  using ((select public.connect_can_edit_profile(user_id)))
  with check ((select public.connect_can_edit_profile(user_id)));

drop policy if exists "Approved members can read active interests" on public.connect_interests;
create policy "Approved members can read active interests"
  on public.connect_interests for select to authenticated
  using (
    is_active
    and (
      (select public.connect_is_verified_member())
      or exists (
        select 1 from public.connect_members m
        where m.user_id = (select auth.uid())
          and m.member_type = 'lady'
          and m.status = 'pending'
      )
    )
  );

drop policy if exists "Members can manage their interests" on public.connect_profile_interests;
create policy "Members can manage their interests"
  on public.connect_profile_interests for all to authenticated
  using ((select public.connect_can_edit_profile(user_id)))
  with check (
    (select public.connect_can_edit_profile(user_id))
    and exists (
      select 1 from public.connect_interests i
      where i.id = interest_id and i.is_active
    )
  );
drop policy if exists "Approved members can read visible profile interests" on public.connect_profile_interests;
create policy "Approved members can read visible profile interests"
  on public.connect_profile_interests for select to authenticated
  using (
    (select public.connect_is_verified_member())
    and exists (
      select 1 from public.connect_profiles p
      join public.connect_members m on m.user_id = p.user_id
      where p.user_id = connect_profile_interests.user_id
        and p.is_visible
        and m.member_type = 'lady'
        and m.status = 'approved'
        and m.age_verified
        and m.date_of_birth <= current_date - interval '18 years'
        and p.moderation_status = 'approved'
    )
  );

drop policy if exists "Members manage their private contact preference" on public.connect_contact_preferences;
create policy "Members manage their private contact preference"
  on public.connect_contact_preferences for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.connect_members m
      where m.user_id = (select auth.uid()) and m.member_type = 'lady'
        and m.status in ('pending', 'approved')
    )
  );

drop policy if exists "Members can read their own media and approved visible media" on public.connect_media;
create policy "Members can read their own media and approved visible media"
  on public.connect_media for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      moderation_status = 'approved'
      and (select public.connect_is_verified_member())
      and exists (
        select 1
        from public.connect_profiles p
        join public.connect_members m on m.user_id = p.user_id
        where p.user_id = connect_media.user_id
          and p.is_visible
          and m.member_type = 'lady'
          and m.status = 'approved'
          and m.age_verified
          and m.date_of_birth <= current_date - interval '18 years'
          and p.moderation_status = 'approved'
      )
    )
  );
drop policy if exists "Ladies can upload their own media for review" on public.connect_media;
create policy "Ladies can upload their own media for review"
  on public.connect_media for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and moderation_status = 'pending'
    and object_path like (select auth.uid())::text || '/%'
    and (select public.connect_can_edit_profile(user_id))
  );
drop policy if exists "Ladies can remove their own unapproved media" on public.connect_media;
create policy "Ladies can remove their own unapproved media"
  on public.connect_media for delete to authenticated
  using (
    user_id = (select auth.uid())
  );

drop policy if exists "Members can read their own connections" on public.connect_connections;
create policy "Members can read their own connections"
  on public.connect_connections for select to authenticated
  using (
    (select public.connect_is_verified_member())
    and (select auth.uid()) in (member_a, member_b)
  );

drop policy if exists "Members can read their own passes" on public.connect_passes;
create policy "Members can read their own passes"
  on public.connect_passes for select to authenticated
  using (viewer_id = (select auth.uid()));

drop policy if exists "Members can manage their own favourites" on public.connect_favorites;
create policy "Members can manage their own favourites"
  on public.connect_favorites for all to authenticated
  using (viewer_id = (select auth.uid()) and (select public.connect_is_verified_member()))
  with check (
    viewer_id = (select auth.uid())
    and (select public.connect_is_verified_member())
    and exists (
      select 1 from public.connect_profiles p
      join public.connect_members m on m.user_id = p.user_id
      where p.user_id = profile_id
        and p.is_visible
        and m.member_type = 'lady'
        and m.status = 'approved'
        and m.age_verified
        and m.date_of_birth <= current_date - interval '18 years'
        and p.moderation_status = 'approved'
    )
  );

drop policy if exists "Ladies can read their own profile views" on public.connect_profile_views;
create policy "Ladies can read their own profile views"
  on public.connect_profile_views for select to authenticated
  using (
    profile_id = (select auth.uid())
    and (select public.connect_can_edit_profile(profile_id))
  );

drop policy if exists "Members can read messages in accepted connections" on public.connect_messages;
create policy "Members can read messages in accepted connections"
  on public.connect_messages for select to authenticated
  using (
    (select public.connect_is_verified_member())
    and (select auth.uid()) in (sender_id, recipient_id)
    and exists (
      select 1 from public.connect_connections c
      where c.id = connection_id
        and c.status = 'accepted'
        and (select auth.uid()) in (c.member_a, c.member_b)
    )
    and not exists (
      select 1 from public.connect_blocks b
      where (b.blocker_id = sender_id and b.blocked_id = recipient_id)
        or (b.blocker_id = recipient_id and b.blocked_id = sender_id)
    )
  );
drop policy if exists "Members can message an accepted connection" on public.connect_messages;
create policy "Members can message an accepted connection"
  on public.connect_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and (select public.connect_is_verified_member())
    and exists (
      select 1 from public.connect_connections c
      where c.id = connection_id
        and c.status = 'accepted'
        and (select auth.uid()) in (c.member_a, c.member_b)
        and recipient_id = case when c.member_a = (select auth.uid())
          then c.member_b else c.member_a end
    )
    and not exists (
      select 1 from public.connect_blocks b
      where (b.blocker_id = sender_id and b.blocked_id = recipient_id)
        or (b.blocker_id = recipient_id and b.blocked_id = sender_id)
    )
  );

drop policy if exists "Members can read their own blocks" on public.connect_blocks;
create policy "Members can read their own blocks"
  on public.connect_blocks for select to authenticated
  using (blocker_id = (select auth.uid()));

drop policy if exists "Members can submit reports" on public.connect_reports;
create policy "Members can submit reports"
  on public.connect_reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and (select public.connect_is_verified_member())
    and reporter_id <> reported_id
  );

grant select on public.connect_members, public.connect_profiles,
  public.connect_interests, public.connect_profile_interests,
  public.connect_contact_preferences, public.connect_media,
  public.connect_connections, public.connect_passes, public.connect_favorites,
  public.connect_profile_views, public.connect_messages, public.connect_blocks
  to authenticated;
grant update (display_name, location, biography, is_visible)
  on public.connect_profiles to authenticated;
grant select, insert, delete on public.connect_profile_interests to authenticated;
grant select, insert, update on public.connect_contact_preferences to authenticated;
grant select, insert, delete on public.connect_media to authenticated;
grant select, insert, delete on public.connect_favorites to authenticated;
grant insert on public.connect_messages to authenticated;
grant insert on public.connect_reports to authenticated;

revoke all on function public.connect_is_verified_member() from public;
revoke all on function public.connect_can_edit_profile(uuid) from public;
revoke all on function public.connect_create_member() from public;
revoke all on function public.connect_set_updated_at() from public;
revoke all on function public.connect_review_profile_edits() from public;
revoke all on function public.connect_restrict_unapproved_member() from public;
revoke all on function public.connect_limit_member_media() from public;
revoke all on function public.connect_discover_profiles(text, uuid, boolean) from public;
revoke all on function public.connect_profile_media(uuid) from public;
revoke all on function public.connect_record_profile_view(uuid) from public;
revoke all on function public.connect_discovery_action(uuid, text) from public;
revoke all on function public.connect_update_connection(uuid, text) from public;
revoke all on function public.connect_block_member(uuid) from public;
revoke all on function public.connect_my_connections() from public;
revoke all on function public.connect_dashboard_stats() from public;
revoke all on function public.connect_get_whatsapp(uuid) from public;
revoke all on function public.connect_submit_report(uuid, text, text) from public;
grant execute on function public.connect_is_verified_member() to authenticated;
grant execute on function public.connect_can_edit_profile(uuid) to authenticated;
grant execute on function public.connect_discover_profiles(text, uuid, boolean) to authenticated;
grant execute on function public.connect_profile_media(uuid) to authenticated;
grant execute on function public.connect_record_profile_view(uuid) to authenticated;
grant execute on function public.connect_discovery_action(uuid, text) to authenticated;
grant execute on function public.connect_update_connection(uuid, text) to authenticated;
grant execute on function public.connect_block_member(uuid) to authenticated;
grant execute on function public.connect_my_connections() to authenticated;
grant execute on function public.connect_dashboard_stats() to authenticated;
grant execute on function public.connect_get_whatsapp(uuid) to authenticated;
grant execute on function public.connect_submit_report(uuid, text, text) to authenticated;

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

drop policy if exists "Members can read approved Ladies Connect media" on storage.objects;
create policy "Members can read approved Ladies Connect media"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'ladies-connect-media'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (
        (select public.connect_is_verified_member())
        and exists (
          select 1
          from public.connect_media media
          join public.connect_profiles p on p.user_id = media.user_id
          join public.connect_members m on m.user_id = media.user_id
          where media.object_path = storage.objects.name
            and media.moderation_status = 'approved'
            and p.is_visible
            and p.moderation_status = 'approved'
            and m.member_type = 'lady'
            and m.status = 'approved'
            and m.age_verified
            and m.date_of_birth <= current_date - interval '18 years'
        )
      )
    )
  );
drop policy if exists "Members can upload their own Ladies Connect media" on storage.objects;
create policy "Members can upload their own Ladies Connect media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'ladies-connect-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.connect_can_edit_profile((select auth.uid())))
  );
drop policy if exists "Members can replace their own unreviewed Ladies Connect media" on storage.objects;
drop policy if exists "Members can delete their own Ladies Connect media" on storage.objects;
create policy "Members can delete their own Ladies Connect media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'ladies-connect-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

insert into public.connect_interests (name, sort_order)
values
  ('Art & culture', 10),
  ('Conversation', 20),
  ('Dining', 30),
  ('Fashion', 40),
  ('Fitness', 50),
  ('Live music', 60),
  ('Nightlife', 70),
  ('Photography', 80),
  ('Travel', 90),
  ('Wellness', 100)
on conflict (name) do nothing;

notify pgrst, 'reload schema';

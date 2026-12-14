create table if not exists public.connect_signup_codes (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null
);

alter table public.connect_signup_codes enable row level security;
revoke all on public.connect_signup_codes from anon, authenticated;
grant all on public.connect_signup_codes to service_role;

drop function if exists public.connect_get_whatsapp(uuid);
drop table if exists public.connect_site_settings;

drop trigger if exists review_connect_profile_edits on public.connect_profiles;
drop function if exists public.connect_review_profile_edits();

update public.connect_members
set status = 'approved',
    age_verified = true
where status = 'pending'
  and date_of_birth <= current_date - interval '18 years';

update public.connect_profiles
set moderation_status = 'approved'
where moderation_status = 'pending';

update public.connect_media
set moderation_status = 'approved'
where moderation_status = 'pending';

update public.connect_posts
set moderation_status = 'approved'
where moderation_status = 'pending';

update public.connect_post_comments
set moderation_status = 'approved'
where moderation_status = 'pending';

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
  invite_code_hash text;
begin
  member_kind := new.raw_user_meta_data ->> 'connect_member_type';
  if member_kind is null or member_kind not in ('lady', 'guest') then
    return new;
  end if;

  if new.raw_user_meta_data ->> 'connect_adult_confirmed' is distinct from 'true' then
    raise exception 'Confirm that you are at least 18 years old to create a Ladies Connect account.';
  end if;

  begin
    birth_date := (new.raw_user_meta_data ->> 'connect_date_of_birth')::date;
  exception when others then
    raise exception 'Enter a valid date of birth to create a Ladies Connect account.';
  end;
  if birth_date is null or birth_date > current_date - interval '18 years' then
    raise exception 'Ladies Connect is only available to adults aged 18 and over.';
  end if;

  display_label := left(btrim(coalesce(new.raw_user_meta_data ->> 'connect_display_name', '')), 80);
  if char_length(display_label) < 2 then
    raise exception 'Enter a public alias with at least two characters.';
  end if;

  if member_kind = 'lady' then
    invite_code_hash := new.raw_user_meta_data ->> 'connect_signup_code_hash';
    if invite_code_hash is null or invite_code_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'A valid one-time lady signup code is required.';
    end if;
    update public.connect_signup_codes
    set used_at = now(), used_by = new.id
    where code_hash = invite_code_hash and used_at is null;
    if not found then
      raise exception 'This lady signup code is invalid or has already been used.';
    end if;
  end if;

  insert into public.connect_members (user_id, member_type, date_of_birth, status, age_verified)
  values (new.id, member_kind, birth_date, 'approved', true);
  insert into public.connect_profiles (user_id, display_name, moderation_status)
  values (new.id, display_label, 'approved');
  return new;
end;
$$;

notify pgrst, 'reload schema';

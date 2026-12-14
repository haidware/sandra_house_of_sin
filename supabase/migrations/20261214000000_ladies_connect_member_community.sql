create table if not exists public.connect_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.connect_members (user_id) on delete cascade,
  topic text not null check (char_length(topic) between 3 and 120),
  body text not null check (char_length(body) between 1 and 5000),
  moderation_status text not null default 'pending'
    check (moderation_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.connect_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.connect_posts (id) on delete cascade,
  author_id uuid not null references public.connect_members (user_id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2500),
  moderation_status text not null default 'approved'
    check (moderation_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

alter table public.connect_profiles
  add column if not exists consent_confirmed boolean not null default false;

create index if not exists connect_posts_public_idx
  on public.connect_posts (moderation_status, created_at desc);
create index if not exists connect_posts_author_idx
  on public.connect_posts (author_id, created_at desc);
create index if not exists connect_post_comments_post_idx
  on public.connect_post_comments (post_id, moderation_status, created_at);
create index if not exists connect_post_comments_author_idx
  on public.connect_post_comments (author_id, created_at desc);

alter table public.connect_posts enable row level security;
alter table public.connect_post_comments enable row level security;
revoke all on public.connect_posts, public.connect_post_comments from anon, authenticated;
grant all on public.connect_posts, public.connect_post_comments to service_role;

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

  insert into public.connect_members (user_id, member_type, date_of_birth, status, age_verified)
  values (
    new.id,
    member_kind,
    birth_date,
    case when member_kind = 'guest' then 'approved' else 'pending' end,
    true
  );
  insert into public.connect_profiles (user_id, display_name)
  values (new.id, display_label);
  return new;
end;
$$;

drop trigger if exists create_connect_member_after_signup on auth.users;
create trigger create_connect_member_after_signup
after insert on auth.users
for each row execute function public.connect_create_member();

revoke all on function public.connect_create_member() from public, anon, authenticated;

notify pgrst, 'reload schema';

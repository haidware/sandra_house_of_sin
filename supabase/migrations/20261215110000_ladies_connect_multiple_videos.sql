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
  if new.media_type = 'intro_video' and existing_count >= 5 then
    raise exception 'A profile can have up to five videos.';
  end if;
  return new;
end;
$$;

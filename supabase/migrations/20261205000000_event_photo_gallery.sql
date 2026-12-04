insert into public.gallery_images
  (event_id, caption, alt_text, image_url, image_path, sort_order, is_published)
select
  events.id,
  'The Night with Sandra — Premium encounter',
  'The Night with Sandra and friends event poster',
  'assets/strippers-night-with-sandra.png',
  '',
  1,
  true
from public.events
where events.slug = 'strippers-night-with-sandra-and-friends-dec-27'
  and not exists (
    select 1
    from public.gallery_images
    where gallery_images.event_id = events.id
      and gallery_images.image_url = 'assets/strippers-night-with-sandra.png'
  );

update public.connect_interests
set is_active = false
where name in (
  'Art & culture',
  'Conversation',
  'Dining',
  'Fashion',
  'Fitness',
  'Live music',
  'Nightlife',
  'Photography',
  'Travel',
  'Wellness'
)
and is_active;

update public.connect_listings
set is_published = false,
    is_featured = false,
    location = '',
    updated_at = now()
where is_published or is_featured or location <> '';

update public.connect_listing_media
set moderation_status = 'pending',
    reviewed_at = null
where moderation_status = 'approved';

notify pgrst, 'reload schema';

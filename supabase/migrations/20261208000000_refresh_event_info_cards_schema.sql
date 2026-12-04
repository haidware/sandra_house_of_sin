alter table public.events
  add column if not exists info_cards jsonb not null default '[]'::jsonb;

notify pgrst, 'reload schema';

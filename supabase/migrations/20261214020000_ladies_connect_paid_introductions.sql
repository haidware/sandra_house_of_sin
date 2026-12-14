create table if not exists public.connect_site_settings (
  id smallint primary key default 1 check (id = 1),
  admin_whatsapp_number text not null default ''
    check (admin_whatsapp_number = '' or admin_whatsapp_number ~ '^\+?[1-9][0-9]{7,14}$'),
  updated_at timestamptz not null default now()
);

insert into public.connect_site_settings (id)
values (1)
on conflict (id) do nothing;

create table if not exists public.connect_contact_requests (
  id uuid primary key default gen_random_uuid(),
  payment_reference text not null unique
    check (char_length(payment_reference) between 1 and 100),
  profile_id uuid not null,
  profile_alias text not null check (char_length(profile_alias) between 2 and 80),
  request_token_hash text not null check (request_token_hash ~ '^[0-9a-f]{64}$'),
  amount integer not null check (amount = 5000),
  currency text not null check (currency = 'NGN'),
  status text not null default 'pending' check (status in ('pending', 'paid')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists connect_contact_requests_profile_idx
  on public.connect_contact_requests (profile_id, created_at desc);

alter table public.connect_site_settings enable row level security;
alter table public.connect_contact_requests enable row level security;

revoke all on public.connect_site_settings, public.connect_contact_requests
  from anon, authenticated;
grant all on public.connect_site_settings, public.connect_contact_requests
  to service_role;

notify pgrst, 'reload schema';

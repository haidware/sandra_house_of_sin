create table if not exists public.event_tickets (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete restrict,
  package_id uuid not null references public.event_packages (id) on delete restrict,
  payment_reference text not null unique,
  ticket_token text not null unique,
  buyer_email text not null,
  amount integer not null check (amount > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'used')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  redeemed_at timestamptz
);

create index if not exists event_tickets_event_status_idx
  on public.event_tickets (event_id, status);

alter table public.event_tickets enable row level security;
revoke all on public.event_tickets from anon, authenticated;
grant all on public.event_tickets to service_role;

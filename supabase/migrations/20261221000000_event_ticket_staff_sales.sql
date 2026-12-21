alter table public.event_tickets
  alter column buyer_email drop not null;

alter table public.event_tickets
  add column if not exists checkout_url text;

alter table public.event_tickets
  add column if not exists payment_method text;

update public.event_tickets
set payment_method = 'paystack'
where payment_method is null
  and payment_reference not like 'BATCH-%';

alter table public.event_tickets
  alter column payment_method drop default,
  alter column payment_method drop not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'event_tickets_payment_method_check'
      and conrelid = 'public.event_tickets'::regclass
  ) then
    alter table public.event_tickets
      add constraint event_tickets_payment_method_check
      check (payment_method is null or payment_method in ('paystack', 'cash'));
  end if;
end
$$;

create table if not exists public.event_ticket_settings (
  id smallint primary key default 1 check (id = 1),
  staff_access_code_hash text,
  updated_at timestamptz not null default now()
);

insert into public.event_ticket_settings (id)
values (1)
on conflict (id) do nothing;

alter table public.event_ticket_settings enable row level security;
revoke all on public.event_ticket_settings from anon, authenticated;
grant all on public.event_ticket_settings to service_role;

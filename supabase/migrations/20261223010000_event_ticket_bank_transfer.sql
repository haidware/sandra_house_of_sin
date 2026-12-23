alter table public.event_tickets
  drop constraint if exists event_tickets_payment_method_check;

alter table public.event_tickets
  add constraint event_tickets_payment_method_check
  check (payment_method is null or payment_method in ('paystack', 'cash', 'bank_transfer'));

create or replace function public.event_ticket_confirm_sale(
  p_ticket_token text,
  p_payment_method text,
  p_payment_reference text default null,
  p_buyer_email text default null
)
returns setof public.event_tickets
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_ticket public.event_tickets%rowtype;
begin
  if p_payment_method is null
    or p_payment_method not in ('cash', 'bank_transfer', 'paystack') then
    return;
  end if;

  select * into selected_ticket
  from public.event_tickets
  where ticket_token = p_ticket_token;

  if not found then
    return;
  end if;

  if selected_ticket.ticket_group_id is null then
    select * into selected_ticket
    from public.event_tickets
    where id = selected_ticket.id
    for update;
  else
    perform id
    from public.event_tickets
    where ticket_group_id = selected_ticket.ticket_group_id
    order by id
    for update;

    select * into selected_ticket
    from public.event_tickets
    where ticket_token = p_ticket_token;
  end if;

  if not found or selected_ticket.status <> 'pending' then
    return;
  end if;

  if p_payment_method in ('cash', 'bank_transfer')
    and selected_ticket.payment_method is not null then
    return;
  end if;

  if p_payment_method = 'paystack'
    and (selected_ticket.payment_method <> 'paystack'
      or selected_ticket.payment_reference <> p_payment_reference) then
    return;
  end if;

  if selected_ticket.ticket_group_id is not null
    and exists (
      select 1
      from public.event_tickets sibling
      where sibling.ticket_group_id = selected_ticket.ticket_group_id
        and sibling.id <> selected_ticket.id
        and sibling.status in ('paid', 'used')
    ) then
    return;
  end if;

  update public.event_tickets
  set status = 'paid',
      payment_method = p_payment_method,
      buyer_email = coalesce(p_buyer_email, buyer_email),
      paid_at = now(),
      checkout_url = null
  where id = selected_ticket.id
  returning * into selected_ticket;

  if selected_ticket.ticket_group_id is not null then
    update public.event_tickets
    set status = 'void'
    where ticket_group_id = selected_ticket.ticket_group_id
      and id <> selected_ticket.id
      and status in ('pending', 'void');
  end if;

  return next selected_ticket;
end;
$$;

revoke all on function public.event_ticket_confirm_sale(text, text, text, text) from public, anon, authenticated;
grant execute on function public.event_ticket_confirm_sale(text, text, text, text) to service_role;

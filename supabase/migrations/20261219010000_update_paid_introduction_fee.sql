alter table public.connect_contact_requests
  drop constraint if exists connect_contact_requests_amount_check;

alter table public.connect_contact_requests
  add constraint connect_contact_requests_amount_check
  check (amount in (5000, 10000));

notify pgrst, 'reload schema';

alter table public.connect_profiles
  add column if not exists fixed_charge_ngn integer;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'connect_profiles_fixed_charge_ngn_check'
      and conrelid = 'public.connect_profiles'::regclass
  ) then
    alter table public.connect_profiles
      add constraint connect_profiles_fixed_charge_ngn_check
      check (fixed_charge_ngn is null or fixed_charge_ngn between 1 and 100000000);
  end if;
end;
$$;

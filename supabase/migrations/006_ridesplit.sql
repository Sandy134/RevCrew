-- RideSplit: shared expenses. Only for projects created before this was in schema.sql.
-- Safe to run more than once.
begin;

-- Expenses have a text that riders write themselves, so they can be reported.
alter type public.report_target add value if not exists 'expense';

create or replace function private.keep_evidence()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.evidence := case new.target_type
    when 'ride_message' then (select to_jsonb(m) from public.ride_messages m where m.id = new.target_id)
    when 'expense' then (select to_jsonb(e) from public.expenses e where e.id = new.target_id)
    when 'ride' then (
      select jsonb_build_object('host_id', r.host_id, 'title', r.title, 'description', r.description)
      from public.rides r where r.id = new.target_id
    )
    when 'user' then (
      select jsonb_build_object('nickname', p.nickname, 'full_name', p.full_name, 'avatar_url', p.avatar_url)
      from public.profiles p where p.id = new.target_id
    )
  end;
  return new;
end;
$$;

-- The crew hears about new and deleted expenses and payments the same way as about riders leaving: the ride changes.
create or replace function private.touch_ride()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.rides set updated_at = now() where id = coalesce(new.ride_id, old.ride_id);
  return null;
end;
$$;
drop trigger if exists expenses_touch_ride on public.expenses;
create trigger expenses_touch_ride after insert or delete on public.expenses
  for each row execute function private.touch_ride();
drop trigger if exists settlements_touch_ride on public.settlements;
create trigger settlements_touch_ride after insert or delete on public.settlements
  for each row execute function private.touch_ride();

-- What a rider is owed in a ride. Negative = they owe money.
create or replace function private.ride_net(p_ride_id uuid, p_user_id uuid)
returns numeric language sql stable set search_path = '' as $$
  select coalesce((select sum(e.amount) from public.expenses e where e.ride_id = p_ride_id and e.paid_by = p_user_id), 0)
    - coalesce((
        select sum(s.share) from public.expense_splits s join public.expenses e on e.id = s.expense_id
        where e.ride_id = p_ride_id and s.user_id = p_user_id
      ), 0)
    + coalesce((select sum(t.amount) from public.settlements t where t.ride_id = p_ride_id and t.from_user = p_user_id), 0)
    - coalesce((select sum(t.amount) from public.settlements t where t.ride_id = p_ride_id and t.to_user = p_user_id), 0);
$$;
revoke execute on function private.ride_net(uuid, uuid) from public;

-- Saves an expense and its splits together. The app works out the shares, also for an equal split, so that
-- riders get exactly what they saw. It picks the id too: sending again after a lost answer can't add it twice.
drop function if exists public.add_expense(uuid, uuid, public.expense_category, numeric, uuid[], text, numeric[]);
create or replace function public.add_expense(
  p_id           uuid,
  p_ride_id      uuid,
  p_paid_by      uuid,
  p_category     public.expense_category,
  p_amount       numeric,
  p_riders       uuid[],
  p_shares       numeric[],
  p_description  text default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_ride_member(p_ride_id) then
    raise exception 'You are not in this ride' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.expenses where id = p_id and created_by = auth.uid()) then
    return;
  end if;
  if not private.user_in_ride(p_ride_id, p_paid_by)
     or exists (select 1 from unnest(p_riders) u where not private.user_in_ride(p_ride_id, u)) then
    raise exception 'Someone in this split has left the ride' using errcode = 'P0001';
  end if;
  if cardinality(p_shares) is distinct from cardinality(p_riders)
     or (select sum(round(s, 2)) from unnest(p_shares) s) is distinct from round(p_amount, 2) then
    raise exception 'The shares have to add up to the total' using errcode = 'P0001';
  end if;

  insert into public.expenses (id, ride_id, paid_by, created_by, category, description, amount)
  values (p_id, p_ride_id, p_paid_by, auth.uid(), p_category, nullif(btrim(p_description), ''), round(p_amount, 2));
  insert into public.expense_splits (expense_id, user_id, share)
  select p_id, s.rider, round(s.share, 2) from unnest(p_riders, p_shares) as s (rider, share);
end;
$$;

-- Records that one rider paid another back. Only for one of the two, and never more than is owed, so that both
-- of them marking the same payment can't count it twice.
create or replace function public.settle_up(p_id uuid, p_ride_id uuid, p_from uuid, p_to uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_ride_member(p_ride_id) or auth.uid() not in (p_from, p_to) then
    raise exception 'Only the two riders involved can mark this as paid' using errcode = 'P0001';
  end if;
  perform 1 from public.rides where id = p_ride_id for update; -- one at a time
  if exists (select 1 from public.settlements where id = p_id and created_by = auth.uid()) then
    return;
  end if;
  if private.ride_net(p_ride_id, p_from) > -p_amount or private.ride_net(p_ride_id, p_to) < p_amount then
    raise exception 'The balances just changed. Take another look' using errcode = 'P0001';
  end if;
  insert into public.settlements (id, ride_id, from_user, to_user, amount) values (p_id, p_ride_id, p_from, p_to, p_amount);
end;
$$;

-- What the rider is owed (or owes, if negative) in each of their rides.
drop function if exists public.ride_balances(uuid);
create or replace function public.my_balances()
returns table (ride_id uuid, net numeric)
language sql stable security definer set search_path = '' as $$
  select m.ride_id, private.ride_net(m.ride_id, m.user_id)
  from public.ride_members m where m.user_id = (select auth.uid());
$$;

revoke execute on function
  public.add_expense(uuid, uuid, uuid, public.expense_category, numeric, uuid[], numeric[], text),
  public.settle_up(uuid, uuid, uuid, uuid, numeric),
  public.my_balances()
from public, anon;
grant execute on function
  public.add_expense(uuid, uuid, uuid, public.expense_category, numeric, uuid[], numeric[], text),
  public.settle_up(uuid, uuid, uuid, uuid, numeric),
  public.my_balances()
to authenticated, service_role;

-- Payments go through settle_up. Both riders can undo one, so nobody is stuck with a payment that never came.
revoke insert on public.settlements from authenticated;
revoke insert (ride_id, from_user, to_user, amount) on public.settlements from authenticated;
drop policy if exists "payer or payee records settlement" on public.settlements;
drop policy if exists "creator deletes settlement" on public.settlements;
drop policy if exists "payer or payee deletes settlement" on public.settlements;
create policy "payer or payee deletes settlement" on public.settlements for delete to authenticated
  using ((select auth.uid()) in (from_user, to_user) and private.is_ride_member(ride_id));

commit;
notify pgrst, 'reload schema';

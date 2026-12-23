-- Purpose: the "What I pay" database for the public site, on a free Supabase project
-- How to use: in Supabase open SQL Editor, paste this file and run it once
-- Nobody can read single rows. The page only receives totals for districts with three or more entries

create table if not exists public.pays (
  id uuid primary key,
  added_on date not null default current_date,
  sector text not null check (sector ~ '^[A-Z]{1,2}[0-9][A-Z0-9]? [0-9]$'),
  district text generated always as (split_part(sector, ' ', 1)) stored,
  rent integer not null check (rent between 200 and 5000),
  kind text not null check (kind in ('single', 'double', 'ensuite', 'studio')),
  bills boolean not null,
  since integer not null check (since between 2015 and 2100)
);
create index if not exists pays_district on public.pays (district);

alter table public.pays enable row level security;
revoke all on public.pays from anon, authenticated;

-- Adding an entry. The random id is kept by the visitor's browser and works as the key to delete it
create or replace function public.add_pay(p_id uuid, p_sector text, p_rent integer, p_kind text, p_bills boolean, p_since integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- A simple brake against floods of false entries
  if (select count(*) from public.pays where added_on = current_date) >= 500 then
    raise exception 'Too many entries today';
  end if;
  if p_since > extract(year from current_date) then
    raise exception 'The year is in the future';
  end if;
  insert into public.pays (id, sector, rent, kind, bills, since)
  values (p_id, p_sector, p_rent, p_kind, p_bills, p_since);
end $$;

create or replace function public.remove_pay(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.pays where id = p_id;
$$;

-- What the page shows. Studios are kept apart from rooms, and recent entries only
create or replace function public.pay_summary()
returns table (district text, "group" text, n bigint, low integer, median integer, high integer)
language sql stable security definer set search_path = '' as $$
  select
    p.district,
    case when p.kind = 'studio' then 'studio' else 'room' end,
    count(*),
    round(percentile_cont(0.25) within group (order by p.rent))::integer,
    round(percentile_cont(0.5) within group (order by p.rent))::integer,
    round(percentile_cont(0.75) within group (order by p.rent))::integer
  from public.pays p
  where p.added_on > current_date - 730
  group by 1, 2
  having count(*) >= 3
  order by 1, 2;
$$;

revoke execute on function public.add_pay(uuid, text, integer, text, boolean, integer) from public;
revoke execute on function public.remove_pay(uuid) from public;
revoke execute on function public.pay_summary() from public;
grant execute on function public.add_pay(uuid, text, integer, text, boolean, integer) to anon, authenticated;
grant execute on function public.remove_pay(uuid) to anon, authenticated;
grant execute on function public.pay_summary() to anon, authenticated;

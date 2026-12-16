-- Tighter limits on "Worth it?" votes (follows 20261216160000_place_ratings.sql).
--
-- The first version counted vote rows, so flipping one vote back and forth was never
-- limited, and a script inventing a new device token per call could pile votes onto one
-- place. Now every accepted call is logged and four limits apply:
--   per device  30 calls an hour
--   per network 60 calls an hour   (salted hash of the caller's IP, see below)
--   per place   60 calls an hour   (caps how fast any one place's score can move)
--   overall     2000 calls in 10 minutes, to keep the free database within bounds
-- Refused calls are not logged, so hammering the function costs the caller, not the log.
--
-- What the log holds: the voter hash (as in place_ratings), the place, the time, and
-- `src`, the sha256 of a secret salt joined to the caller's IP. The salt is made in the
-- database and never leaves it, so `src` cannot be turned back into an IP. Log rows are
-- deleted after one day. Nobody can read either table through the public API.

create table if not exists public.place_rating_salt (
  one boolean primary key default true check (one),
  salt text not null
);
insert into public.place_rating_salt (salt)
values (encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex'))
on conflict (one) do nothing;

create table if not exists public.place_rating_calls (
  voter text not null,
  src text,
  place text not null,
  at timestamptz not null default now()
);

alter table public.place_rating_salt enable row level security;
alter table public.place_rating_calls enable row level security;
revoke all on table public.place_rating_salt from anon, authenticated, public;
revoke all on table public.place_rating_calls from anon, authenticated, public;

create index if not exists place_rating_calls_voter_at on public.place_rating_calls (voter, at);
create index if not exists place_rating_calls_src_at on public.place_rating_calls (src, at);
create index if not exists place_rating_calls_place_at on public.place_rating_calls (place, at);
create index if not exists place_rating_calls_at on public.place_rating_calls (at);

create or replace function public.rate_place(p_place text, p_token text, p_worth boolean)
returns table (yes integer, total integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v text;
  h json;
  ip text;
  s text;
begin
  if p_place is null or p_place !~ '^[a-z0-9:_-]{3,80}$'
     or p_token is null or p_token !~ '^[0-9a-f]{32}$' then
    raise exception 'bad rating' using errcode = '22023';
  end if;
  v := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');

  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    h := null;
  end;
  ip := nullif(trim(coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1))), '');
  if ip is not null then
    s := encode(sha256(convert_to((select salt from public.place_rating_salt) || ip, 'UTF8')), 'hex');
  end if;

  delete from public.place_rating_calls c where c.at < now() - interval '1 day';

  if (select count(*) from public.place_rating_calls c
        where c.voter = v and c.at > now() - interval '1 hour') >= 30 then
    raise exception 'too many ratings from this device' using errcode = 'P0001';
  end if;
  if s is not null and (select count(*) from public.place_rating_calls c
        where c.src = s and c.at > now() - interval '1 hour') >= 60 then
    raise exception 'too many ratings from this network' using errcode = 'P0001';
  end if;
  if (select count(*) from public.place_rating_calls c
        where c.place = p_place and c.at > now() - interval '1 hour') >= 60 then
    raise exception 'too many ratings for this place right now' using errcode = 'P0001';
  end if;
  if (select count(*) from public.place_rating_calls c
        where c.at > now() - interval '10 minutes') >= 2000 then
    raise exception 'too many ratings right now' using errcode = 'P0001';
  end if;

  insert into public.place_rating_calls (voter, src, place) values (v, s, p_place);

  if p_worth is null then
    delete from public.place_ratings r where r.place = p_place and r.voter = v;
  else
    insert into public.place_ratings (place, voter, worth)
    values (p_place, v, p_worth)
    on conflict (place, voter) do update set worth = excluded.worth, at = now();
  end if;

  return query
    select (count(*) filter (where r.worth))::integer, count(*)::integer
    from public.place_ratings r where r.place = p_place;
end;
$$;

revoke all on function public.rate_place(text, text, boolean) from public, anon, authenticated;
grant execute on function public.rate_place(text, text, boolean) to anon, authenticated;

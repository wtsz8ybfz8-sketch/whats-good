-- "Worth it?" — one shared thumbs up or down per device per place, no account needed.
--
-- What is stored, and nothing else:
--   place  the place's id on What's Good (e.g. cape-town:1a2b3c4d, or osm-node-123).
--   voter  sha256 of a random token made on the device. The token itself never leaves
--          the device except inside the rate_place call, and is not stored here, so a
--          leaked row cannot be used to change someone's vote.
--   worth  true = worth it, false = not for me.
--   at     when the vote was last set.
-- No email, account, IP, location or browser string.
--
-- Nobody can read or write the table through the public API (RLS on, no policies, no
-- grants). The site uses two functions: rate_place to set or clear its own vote, and
-- place_rating_counts to read totals. Votes are rate-limited per device and in total so
-- the free database cannot be flooded.

create table if not exists public.place_ratings (
  place text not null check (place ~ '^[a-z0-9:_-]{3,80}$'),
  voter text not null check (voter ~ '^[0-9a-f]{64}$'),
  worth boolean not null,
  at timestamptz not null default now(),
  primary key (place, voter)
);

alter table public.place_ratings enable row level security;
revoke all on table public.place_ratings from anon, authenticated, public;

create index if not exists place_ratings_voter_at on public.place_ratings (voter, at);
create index if not exists place_ratings_at on public.place_ratings (at);

create or replace function public.rate_place(p_place text, p_token text, p_worth boolean)
returns table (yes integer, total integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v text;
begin
  if p_place is null or p_place !~ '^[a-z0-9:_-]{3,80}$'
     or p_token is null or p_token !~ '^[0-9a-f]{32}$' then
    raise exception 'bad rating' using errcode = '22023';
  end if;
  v := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');

  if (select count(*) from public.place_ratings r
        where r.voter = v and r.at > now() - interval '1 hour') >= 30 then
    raise exception 'too many ratings from this device' using errcode = 'P0001';
  end if;
  if (select count(*) from public.place_ratings r
        where r.at > now() - interval '10 minutes') >= 500 then
    raise exception 'too many ratings right now' using errcode = 'P0001';
  end if;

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

create or replace function public.place_rating_counts(p_places text[])
returns table (place text, yes integer, total integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.place, (count(*) filter (where r.worth))::integer, count(*)::integer
  from public.place_ratings r
  where r.place = any (p_places[1:100])
  group by r.place;
$$;

revoke all on function public.rate_place(text, text, boolean) from public, anon, authenticated;
revoke all on function public.place_rating_counts(text[]) from public, anon, authenticated;
grant execute on function public.rate_place(text, text, boolean) to anon, authenticated;
grant execute on function public.place_rating_counts(text[]) to anon, authenticated;

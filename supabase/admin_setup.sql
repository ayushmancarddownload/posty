-- POSTY ADMIN SETUP
-- Supabase Dashboard > SQL Editor > New query > ye pura code paste karke RUN karein (sirf ek baar).
--
-- ADMIN KAISE BANAYEIN:
-- Supabase > Table Editor > "admins" table > Insert row > email me apna Google email likh kar Save.
-- Jitne chahe utne admin add/remove kar sakte ho. Code badalne ki zaroorat nahi.

create table if not exists public.admins (
  email      text primary key,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
-- (koi policy nahi = site se koi is table ko padh/badal nahi sakta, sirf aap dashboard se)

insert into public.admins (email) values
  ('nirajsidar97@gmail.com')
on conflict (email) do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.admin_get_users()
returns json
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  result json;
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  if not public.is_admin() then
    raise exception 'Admin access nahi hai';
  end if;

  select json_build_object(
    'users', coalesce(json_agg(u order by u."isPro" desc, u.created_at desc), '[]'::json),
    'stats', json_build_object(
      'totalUsers', count(*),
      'activePro', count(*) filter (where u."isPro")
    )
  )
  into result
  from (
    select
      au.id,
      au.email,
      au.created_at,
      coalesce(au.raw_user_meta_data ->> 'custom_name', au.raw_user_meta_data ->> 'full_name',
               au.raw_user_meta_data ->> 'name', split_part(au.email, '@', 1)) as name,
      coalesce(au.raw_user_meta_data ->> 'custom_pic', au.raw_user_meta_data ->> 'avatar_url',
               au.raw_user_meta_data ->> 'picture', '') as avatar,
      coalesce(s.plan, 'free') as plan,
      coalesce(s.pro_until::bigint, 0) > now_ms as "isPro",
      greatest(0, ceil((coalesce(s.pro_until::bigint, 0) - now_ms) / 86400000.0))::int as "daysLeft"
    from auth.users au
    left join public.subscriptions s on s.user_id = au.id
  ) u;

  return result;
end;
$$;

create or replace function public.admin_set_pro(target_user uuid, days int, plan_name text)
returns json
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  cur bigint;
  new_until bigint;
  new_plan text;
begin
  if not public.is_admin() then
    raise exception 'Admin access nahi hai';
  end if;

  select coalesce(pro_until::bigint, 0) into cur
  from public.subscriptions where user_id = target_user limit 1;

  if days > 0 then
    new_until := greatest(now_ms, coalesce(cur, 0)) + days::bigint * 86400000;
    new_plan := plan_name;
  else
    new_until := 0;
    new_plan := 'free';
  end if;

  update public.subscriptions set plan = new_plan, pro_until = new_until where user_id = target_user;
  if not found then
    insert into public.subscriptions (user_id, plan, pro_until) values (target_user, new_plan, new_until);
  end if;

  return json_build_object('success', true, 'proUntil', new_until);
end;
$$;

revoke all on function public.admin_get_users() from public, anon;
revoke all on function public.admin_set_pro(uuid, int, text) from public, anon;
grant execute on function public.admin_get_users() to authenticated;
grant execute on function public.admin_set_pro(uuid, int, text) to authenticated;

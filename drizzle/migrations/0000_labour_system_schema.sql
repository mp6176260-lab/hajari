create type public.app_role as enum ('contractor', 'worker');
create type public.attendance_status as enum ('PRESENT', 'ABSENT', 'HALF_DAY');
create type public.transaction_type as enum ('PAYMENT', 'ADVANCE', 'BONUS', 'DEDUCTION');

-- Roles
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users read own roles" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

-- Contractors
create table public.contractors (
  id uuid primary key,
  full_name text not null,
  business_name text not null,
  phone text,
  created_at timestamptz not null default now()
);

-- Workers
create table public.workers (
  id uuid primary key default gen_random_uuid(),
  contractor_id uuid not null references public.contractors(id) on delete cascade,
  user_id uuid unique,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,30}$'),
  full_name text not null check (length(trim(full_name)) > 0),
  phone text,
  daily_wage numeric(12,2) not null default 0 check (daily_wage >= 0),
  opening_balance numeric(14,2) not null default 0,
  carried_balance numeric(14,2) not null default 0,
  is_active boolean not null default true,
  joined_on date not null default current_date,
  created_at timestamptz not null default now(),
  unique (id, contractor_id)
);
create index workers_contractor_idx on public.workers (contractor_id, full_name);

grant select, update (full_name, phone) on public.contractors to authenticated;
grant all on public.contractors to service_role;
alter table public.contractors enable row level security;
create policy "Contractor or own worker reads contractor" on public.contractors for select to authenticated
  using (id = (select auth.uid())
    or id in (select contractor_id from public.workers where user_id = (select auth.uid())));
create policy "Contractor updates own record" on public.contractors for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select, update (full_name, phone, daily_wage, opening_balance, is_active, joined_on) on public.workers to authenticated;
grant all on public.workers to service_role;
alter table public.workers enable row level security;
create policy "Contractor reads own workers, worker reads self" on public.workers for select to authenticated
  using (contractor_id = (select auth.uid()) or user_id = (select auth.uid()));
create policy "Contractor updates own workers" on public.workers for update to authenticated
  using (contractor_id = (select auth.uid())) with check (contractor_id = (select auth.uid()));

-- Locations
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  contractor_id uuid not null references public.contractors(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, contractor_id),
  unique (contractor_id, name)
);
grant select, insert, update, delete on public.locations to authenticated;
grant all on public.locations to service_role;
alter table public.locations enable row level security;
create policy "Read own locations" on public.locations for select to authenticated
  using (contractor_id = (select auth.uid())
    or contractor_id in (select contractor_id from public.workers where user_id = (select auth.uid())));
create policy "Contractor adds locations" on public.locations for insert to authenticated
  with check (contractor_id = (select auth.uid()));
create policy "Contractor updates locations" on public.locations for update to authenticated
  using (contractor_id = (select auth.uid())) with check (contractor_id = (select auth.uid()));
create policy "Contractor deletes locations" on public.locations for delete to authenticated
  using (contractor_id = (select auth.uid()));

-- Attendance
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  contractor_id uuid not null,
  worker_id uuid not null,
  work_date date not null,
  status public.attendance_status not null,
  location_id uuid,
  daily_wage numeric(12,2) not null default 0,
  wage_amount numeric(12,2) generated always as (
    case status when 'PRESENT' then daily_wage when 'HALF_DAY' then round(daily_wage / 2, 2) else 0 end
  ) stored,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (worker_id, work_date),
  foreign key (worker_id, contractor_id) references public.workers (id, contractor_id) on delete cascade,
  foreign key (location_id, contractor_id) references public.locations (id, contractor_id) on delete set null (location_id)
);
create index attendance_contractor_date_idx on public.attendance (contractor_id, work_date);
create index attendance_location_idx on public.attendance (location_id);

create or replace function public.attendance_set_wage()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.worker_id <> old.worker_id then
    select w.daily_wage into new.daily_wage from public.workers w where w.id = new.worker_id;
    new.daily_wage := coalesce(new.daily_wage, 0);
  else
    new.daily_wage := old.daily_wage;
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.attendance_set_wage() from public, anon, authenticated;
create trigger attendance_set_wage before insert or update on public.attendance
  for each row execute function public.attendance_set_wage();

grant select, insert, update, delete on public.attendance to authenticated;
grant all on public.attendance to service_role;
alter table public.attendance enable row level security;
create policy "Read own attendance" on public.attendance for select to authenticated
  using (contractor_id = (select auth.uid())
    or worker_id in (select id from public.workers where user_id = (select auth.uid())));
create policy "Contractor adds attendance" on public.attendance for insert to authenticated
  with check (contractor_id = (select auth.uid()));
create policy "Contractor updates attendance" on public.attendance for update to authenticated
  using (contractor_id = (select auth.uid())) with check (contractor_id = (select auth.uid()));
create policy "Contractor deletes attendance" on public.attendance for delete to authenticated
  using (contractor_id = (select auth.uid()));

-- Transactions (insert and delete only, never edited)
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  contractor_id uuid not null,
  worker_id uuid not null,
  type public.transaction_type not null,
  amount numeric(12,2) not null check (amount > 0),
  txn_date date not null default current_date,
  note text,
  created_at timestamptz not null default now(),
  foreign key (worker_id, contractor_id) references public.workers (id, contractor_id) on delete cascade
);
create index transactions_worker_date_idx on public.transactions (worker_id, txn_date desc, id);
create index transactions_contractor_date_idx on public.transactions (contractor_id, txn_date desc, id);
grant select, insert, delete on public.transactions to authenticated;
grant all on public.transactions to service_role;
alter table public.transactions enable row level security;
create policy "Read own transactions" on public.transactions for select to authenticated
  using (contractor_id = (select auth.uid())
    or worker_id in (select id from public.workers where user_id = (select auth.uid())));
create policy "Contractor adds transactions" on public.transactions for insert to authenticated
  with check (contractor_id = (select auth.uid()));
create policy "Contractor deletes transactions" on public.transactions for delete to authenticated
  using (contractor_id = (select auth.uid()));

-- Work assignments
create table public.work_assignments (
  id uuid primary key default gen_random_uuid(),
  contractor_id uuid not null,
  worker_id uuid not null,
  location_id uuid not null,
  start_date date not null default current_date,
  end_date date,
  note text,
  created_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  foreign key (worker_id, contractor_id) references public.workers (id, contractor_id) on delete cascade,
  foreign key (location_id, contractor_id) references public.locations (id, contractor_id) on delete cascade
);
create index work_assignments_worker_idx on public.work_assignments (worker_id, start_date desc);
create index work_assignments_location_idx on public.work_assignments (location_id);
create index work_assignments_contractor_idx on public.work_assignments (contractor_id, start_date desc);
grant select, insert, update, delete on public.work_assignments to authenticated;
grant all on public.work_assignments to service_role;
alter table public.work_assignments enable row level security;
create policy "Read own assignments" on public.work_assignments for select to authenticated
  using (contractor_id = (select auth.uid())
    or worker_id in (select id from public.workers where user_id = (select auth.uid())));
create policy "Contractor adds assignments" on public.work_assignments for insert to authenticated
  with check (contractor_id = (select auth.uid()));
create policy "Contractor updates assignments" on public.work_assignments for update to authenticated
  using (contractor_id = (select auth.uid())) with check (contractor_id = (select auth.uid()));
create policy "Contractor deletes assignments" on public.work_assignments for delete to authenticated
  using (contractor_id = (select auth.uid()));

-- Balances (runs with the caller's access)
create view public.worker_balances with (security_invoker = on) as
select
  w.id as worker_id,
  w.contractor_id,
  w.opening_balance,
  w.carried_balance,
  coalesce(a.earned, 0) as earned,
  coalesce(t.bonus, 0) as bonus,
  coalesce(t.payment, 0) as payment,
  coalesce(t.advance, 0) as advance,
  coalesce(t.deduction, 0) as deduction,
  w.opening_balance + w.carried_balance + coalesce(a.earned, 0) + coalesce(t.bonus, 0)
    - coalesce(t.payment, 0) - coalesce(t.advance, 0) - coalesce(t.deduction, 0) as balance
from public.workers w
left join (
  select worker_id, sum(wage_amount) as earned from public.attendance group by worker_id
) a on a.worker_id = w.id
left join (
  select worker_id,
    sum(amount) filter (where type = 'BONUS') as bonus,
    sum(amount) filter (where type = 'PAYMENT') as payment,
    sum(amount) filter (where type = 'ADVANCE') as advance,
    sum(amount) filter (where type = 'DEDUCTION') as deduction
  from public.transactions group by worker_id
) t on t.worker_id = w.id;
grant select on public.worker_balances to authenticated;
grant select on public.worker_balances to service_role;

-- Attendance report for a date range (runs with the caller's access)
create or replace function public.attendance_summary(_from date, _to date)
returns table (worker_id uuid, present_days bigint, half_days bigint, absent_days bigint, earned numeric)
language sql stable set search_path = public as $$
  select a.worker_id,
    count(*) filter (where a.status = 'PRESENT'),
    count(*) filter (where a.status = 'HALF_DAY'),
    count(*) filter (where a.status = 'ABSENT'),
    coalesce(sum(a.wage_amount), 0)
  from public.attendance a
  where a.work_date between _from and _to
  group by a.worker_id
$$;
revoke execute on function public.attendance_summary(date, date) from public, anon;
grant execute on function public.attendance_summary(date, date) to authenticated, service_role;

-- Signup: public sign-ups become contractors; accounts the server creates for workers get the worker role
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_app_meta_data ->> 'role', '') = 'worker' then
    insert into public.user_roles (user_id, role) values (new.id, 'worker');
  else
    insert into public.contractors (id, full_name, business_name)
    values (
      new.id,
      coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Contractor'),
      coalesce(nullif(trim(new.raw_user_meta_data ->> 'business_name'), ''), 'My business')
    );
    insert into public.user_roles (user_id, role) values (new.id, 'contractor');
  end if;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 8-month cleanup: folds removed records into carried_balance, never touches accounts
create or replace function public.cleanup_expired_records()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cutoff date := (current_date - interval '8 months')::date;
  n_att integer; n_txn integer; n_asg integer;
begin
  with del as (
    delete from public.attendance where work_date < cutoff returning worker_id, wage_amount
  ), agg as (
    select worker_id, sum(wage_amount) as s, count(*) as c from del group by worker_id
  ), upd as (
    update public.workers w set carried_balance = w.carried_balance + agg.s
    from agg where w.id = agg.worker_id returning agg.c
  )
  select coalesce(sum(c), 0) into n_att from upd;

  with del as (
    delete from public.transactions where txn_date < cutoff returning worker_id, type, amount
  ), agg as (
    select worker_id,
      sum(case when type = 'BONUS' then amount else -amount end) as s, count(*) as c
    from del group by worker_id
  ), upd as (
    update public.workers w set carried_balance = w.carried_balance + agg.s
    from agg where w.id = agg.worker_id returning agg.c
  )
  select coalesce(sum(c), 0) into n_txn from upd;

  with del as (
    delete from public.work_assignments where end_date is not null and end_date < cutoff returning 1
  )
  select count(*) into n_asg from del;

  return jsonb_build_object('cutoff', cutoff, 'attendance', n_att, 'transactions', n_txn, 'assignments', n_asg);
end $$;
revoke execute on function public.cleanup_expired_records() from public, anon, authenticated;
grant execute on function public.cleanup_expired_records() to service_role;
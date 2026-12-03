-- Installments, fee reminders, per-school fee settings and notification on/off switches.

-- ---- per-school fee settings ----
create table if not exists fee_settings (
  school_id                  uuid primary key references schools(id),
  reminders_enabled          boolean not null default true,
  reminder_gap_days          int not null default 7 check (reminder_gap_days between 1 and 60),
  hold_results_until_cleared boolean not null default false   -- optional rule from the plan: off unless the school chooses
);
alter table fee_settings enable row level security;
create policy tenant_isolation on fee_settings using (school_id = app_school_id()) with check (school_id = app_school_id());
revoke all on fee_settings from app_user;
grant select, insert, update on fee_settings to app_user;

-- ---- which message types a school has switched off (no row = on) ----
create table if not exists notification_settings (
  school_id uuid not null references schools(id),
  kind      text not null,
  enabled   boolean not null default true,
  primary key (school_id, kind)
);
alter table notification_settings enable row level security;
create policy tenant_isolation on notification_settings using (school_id = app_school_id()) with check (school_id = app_school_id());
revoke all on notification_settings from app_user;
grant select, insert, update on notification_settings to app_user;

-- ---- installment plan per term: e.g. 40% at resumption, 30% midterm, 30% later (percents add up to 100) ----
create table if not exists fee_installments (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools(id),
  term_id    uuid not null,
  seq        int not null,
  label      text not null,
  percent    numeric(5,2) not null check (percent > 0 and percent <= 100),
  due_on     date not null,
  unique (term_id, seq),
  foreign key (term_id, school_id) references terms (id, school_id)
);
alter table fee_installments enable row level security;
create policy tenant_isolation on fee_installments using (school_id = app_school_id()) with check (school_id = app_school_id());
revoke all on fee_installments from app_user;
grant select, insert, delete on fee_installments to app_user;

-- ---- reminder log: one per student per term per day at most, and the basis for the minimum gap ----
create table if not exists fee_reminders (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  student_id  uuid not null,
  term_id     uuid not null,
  sent_on     date not null,
  overdue     numeric(12,2) not null,
  created_at  timestamptz not null default now(),
  unique (student_id, term_id, sent_on),
  foreign key (student_id, school_id) references students (id, school_id),
  foreign key (term_id, school_id) references terms (id, school_id)
);
create index if not exists fee_reminders_lookup on fee_reminders (school_id, student_id, term_id, sent_on desc);
alter table fee_reminders enable row level security;
create policy tenant_isolation on fee_reminders using (school_id = app_school_id()) with check (school_id = app_school_id());
revoke all on fee_reminders from app_user;
grant select, insert on fee_reminders to app_user;

-- ---- what should have been paid by today, and how much of that is still unpaid (computed, never stored) ----
-- Only terms that have an installment plan appear here. cum_percent = share of the term fee due by today (Lagos date).
create or replace view fee_due with (security_invoker = true) as
select q.*, greatest(q.due_now - q.paid, 0)::numeric(12,2) as overdue from (
  select b.school_id, b.student_id, b.term_id,
         (b.charged + b.surcharges - b.discounts)::numeric(12,2) as net,
         b.paid,
         p.cum_percent,
         round((b.charged + b.surcharges - b.discounts) * p.cum_percent / 100.0, 2)::numeric(12,2) as due_now
  from fee_balances b
  join lateral (
    select coalesce(least(sum(i.percent) filter (where i.due_on <= (now() at time zone 'Africa/Lagos')::date), 100), 0) as cum_percent
    from fee_installments i where i.term_id = b.term_id and i.school_id = b.school_id
    having count(*) > 0
  ) p on true
) q;
grant select on fee_due to app_user;

-- ---- cross-tenant helper for the scheduled job (it has no logged-in school) ----
create or replace function list_school_ids() returns setof uuid
language sql stable security definer set search_path = public as $$ select id from schools $$;
revoke all on function list_school_ids() from public;
grant execute on function list_school_ids() to app_user;

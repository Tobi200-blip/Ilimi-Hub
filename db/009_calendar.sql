-- School calendar: days the school is closed (public holidays, closures) or has events.
-- A "school day" is any Monday to Friday that is not a holiday or closure. Weekends are never school days.
-- Each school owns its calendar; one entry per date.
create table if not exists school_calendar_days (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools(id),
  on_date    date not null,
  kind       text not null check (kind in ('holiday', 'closure', 'event')),
  label      text not null check (length(label) between 1 and 100),
  created_at timestamptz not null default now(),
  unique (school_id, on_date)
);
create index if not exists school_calendar_days_idx on school_calendar_days (school_id, on_date);
alter table school_calendar_days enable row level security;
create policy tenant_isolation on school_calendar_days using (school_id = app_school_id()) with check (school_id = app_school_id());
revoke all on school_calendar_days from app_user;
grant select, insert, update, delete on school_calendar_days to app_user;

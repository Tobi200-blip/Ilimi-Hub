-- Per-school admission number format and sequence.
create table if not exists school_admission_settings (
  school_id uuid primary key references schools(id) on delete cascade,
  prefix text not null default 'ADM' check (length(prefix) between 1 and 12),
  separator text not null default '-' check (separator in ('-', '/', '')),
  include_year boolean not null default true,
  padding integer not null default 4 check (padding between 2 and 8),
  next_number bigint not null default 1 check (next_number > 0),
  sequence_year integer not null default extract(year from current_date)::integer,
  updated_at timestamptz not null default now()
);
insert into school_admission_settings (school_id)
select id from schools
on conflict (school_id) do nothing;

alter table school_admission_settings enable row level security;
create policy tenant_isolation on school_admission_settings
  using (school_id = app_school_id())
  with check (school_id = app_school_id());
grant select, insert, update on school_admission_settings to app_user;

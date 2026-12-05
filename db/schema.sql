-- =====================================================================
-- OmoweX: multi-tenant school SaaS schema (PostgreSQL / Neon)
-- Run as the owner role (the default neon role) in Neon's SQL Editor.
-- Fresh database only. Better Auth creates its own tables later
-- ("user", "session", "account", "verification"), so don't name anything
-- here "user" or "session".
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- TENANTS & USERS
-- ---------------------------------------------------------------------
create table schools (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text unique not null,
  logo_url    text,
  created_at  timestamptz not null default now()
);

create table school_admission_settings (
  school_id uuid primary key references schools(id) on delete cascade,
  prefix text not null default 'ADM' check (length(prefix) between 1 and 12),
  separator text not null default '-' check (separator in ('-', '/', '')),
  include_year boolean not null default true,
  padding integer not null default 4 check (padding between 2 and 8),
  next_number bigint not null default 1 check (next_number > 0),
  sequence_year integer not null default extract(year from current_date)::integer,
  updated_at timestamptz not null default now()
);

create table users (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id),
  auth_user_id  text unique,   -- Better Auth "user".id (text). Password lives in Better Auth's "account" table
  role          text not null check (role in ('proprietor','admin','teacher','parent')),
  full_name     text not null,
  email         text,
  phone         text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (id, school_id),
  unique (school_id, email)
);
create unique index users_school_phone_uq on users (school_id, phone) where phone is not null;
create index users_school_role_idx on users (school_id, role);

-- ---------------------------------------------------------------------
-- ACADEMIC STRUCTURE
-- ---------------------------------------------------------------------
create table academic_sessions (          -- e.g. 2026/2027
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  name        text not null,
  is_current  boolean not null default false,
  unique (id, school_id),
  unique (school_id, name)
);
create unique index one_current_session on academic_sessions (school_id) where is_current;

create table terms (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  session_id  uuid not null,
  name        text not null,              -- First Term
  starts_on   date,
  ends_on     date,
  is_current  boolean not null default false,
  foreign key (session_id, school_id) references academic_sessions(id, school_id),
  unique (id, school_id),
  unique (session_id, name),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create unique index one_current_term on terms (school_id) where is_current;

create table classes (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  name        text not null,              -- JSS 1A
  teacher_id  uuid,                       -- form teacher
  foreign key (teacher_id, school_id) references users(id, school_id),
  unique (id, school_id),
  unique (school_id, name)
);

create table subjects (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  name        text not null,
  unique (id, school_id),
  unique (school_id, name)
);

create table class_subjects (
  school_id   uuid not null references schools(id),
  class_id    uuid not null,
  subject_id  uuid not null,
  teacher_id  uuid,
  foreign key (class_id, school_id)   references classes(id, school_id),
  foreign key (subject_id, school_id) references subjects(id, school_id),
  foreign key (teacher_id, school_id) references users(id, school_id),
  primary key (class_id, subject_id)
);
create index class_subjects_teacher_idx on class_subjects (school_id, teacher_id);

-- ---------------------------------------------------------------------
-- PEOPLE
-- ---------------------------------------------------------------------
create table students (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references schools(id),
  admission_no   text not null,
  full_name      text not null,
  gender         text check (gender in ('male','female')),
  date_of_birth  date,
  class_id       uuid,                    -- CURRENT class only (convenience). History lives in enrollments
  photo_url      text,
  status         text not null default 'active'
                   check (status in ('active','graduated','withdrawn','suspended')),
  created_at     timestamptz not null default now(),
  foreign key (class_id, school_id) references classes(id, school_id),
  unique (id, school_id),
  unique (school_id, admission_no)
);
create index students_school_class_idx on students (school_id, class_id);

create table student_guardians (
  school_id     uuid not null references schools(id),
  student_id    uuid not null,
  parent_id     uuid not null,
  relationship  text,
  is_primary    boolean not null default false,
  foreign key (student_id, school_id) references students(id, school_id) on delete cascade,
  foreign key (parent_id, school_id)  references users(id, school_id)    on delete cascade,
  primary key (student_id, parent_id)
);
create index student_guardians_parent_idx on student_guardians (school_id, parent_id);

create table staff_profiles (
  user_id      uuid primary key,
  school_id    uuid not null references schools(id),
  staff_no     text,
  position     text,
  date_joined  date,
  foreign key (user_id, school_id) references users(id, school_id)
);

-- Which class a student was in, per term. Source of truth for results & fees.
create table enrollments (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  student_id  uuid not null,
  term_id     uuid not null,
  class_id    uuid not null,
  foreign key (student_id, school_id) references students(id, school_id),
  foreign key (term_id, school_id)    references terms(id, school_id),
  foreign key (class_id, school_id)   references classes(id, school_id),
  unique (student_id, term_id)
);
create index enrollments_term_class_idx on enrollments (school_id, term_id, class_id);

-- ---------------------------------------------------------------------
-- ATTENDANCE
-- ---------------------------------------------------------------------
create table staff_attendance (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references schools(id),
  user_id      uuid not null,
  date         date not null,
  sign_in_at   timestamptz,
  sign_out_at  timestamptz,
  foreign key (user_id, school_id) references users(id, school_id),
  unique (user_id, date),
  check (sign_out_at is null or sign_in_at is null or sign_out_at >= sign_in_at)
);
create index staff_attendance_school_date_idx on staff_attendance (school_id, date);

create table student_attendance (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  student_id  uuid not null,
  date        date not null,
  status      text not null check (status in ('present','absent','late')),
  marked_by   uuid,
  foreign key (student_id, school_id) references students(id, school_id),
  foreign key (marked_by, school_id)  references users(id, school_id),
  unique (student_id, date)
);
create index student_attendance_school_date_idx on student_attendance (school_id, date);

-- ---------------------------------------------------------------------
-- RESULTS
-- ---------------------------------------------------------------------
create table assessment_components (      -- CA1 (20), CA2 (20), Exam (60)
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  name        text not null,
  max_score   numeric not null check (max_score > 0),
  sort_order  int not null default 0,
  unique (id, school_id),
  unique (school_id, name)
);

create table scores (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id),
  student_id    uuid not null,
  subject_id    uuid not null,
  term_id       uuid not null,
  component_id  uuid not null,
  score         numeric not null check (score >= 0),
  entered_by    uuid,
  foreign key (student_id, school_id)   references students(id, school_id),
  foreign key (subject_id, school_id)   references subjects(id, school_id),
  foreign key (term_id, school_id)      references terms(id, school_id),
  foreign key (component_id, school_id) references assessment_components(id, school_id),
  foreign key (entered_by, school_id)   references users(id, school_id),
  unique (student_id, subject_id, term_id, component_id)
);
create index scores_term_student_idx on scores (term_id, student_id);
create index scores_school_term_subject_idx on scores (school_id, term_id, subject_id);

-- score <= component max_score (a CHECK can't read another table)
create function check_score_within_max() returns trigger
language plpgsql as $$
declare m numeric;
begin
  select max_score into m from assessment_components where id = new.component_id;
  if new.score > m then
    raise exception 'Score % exceeds component max of %', new.score, m;
  end if;
  return new;
end $$;

create trigger scores_max_check
  before insert or update of score, component_id on scores
  for each row execute function check_score_within_max();

create table grade_scale (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools(id),
  min_score  numeric not null,
  max_score  numeric not null,
  grade      text not null,
  remark     text,
  check (min_score <= max_score)
);
create index grade_scale_school_idx on grade_scale (school_id, min_score);

create table report_remarks (
  school_id         uuid not null references schools(id),
  student_id        uuid not null,
  term_id           uuid not null,
  teacher_remark    text,
  principal_remark  text,
  is_published      boolean not null default false,
  foreign key (student_id, school_id) references students(id, school_id),
  foreign key (term_id, school_id)    references terms(id, school_id),
  primary key (student_id, term_id)
);

-- ---------------------------------------------------------------------
-- FEES  (balances are computed at query time, never stored)
-- ---------------------------------------------------------------------
create table fee_items (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  class_id    uuid,                       -- null = applies to all classes
  term_id     uuid not null,
  name        text not null,              -- Tuition, Uniform
  amount      numeric(12,2) not null check (amount >= 0),
  foreign key (class_id, school_id) references classes(id, school_id),
  foreign key (term_id, school_id)  references terms(id, school_id)
);
create index fee_items_term_class_idx on fee_items (school_id, term_id, class_id);

create table payments (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references schools(id),
  student_id       uuid not null,
  term_id          uuid not null,
  amount           numeric(12,2) not null check (amount > 0),   -- naira. Convert to kobo only at the gateway boundary
  method           text check (method in ('paystack','flutterwave','transfer','cash')),
  reference        text unique,
  status           text not null default 'pending'
                     check (status in ('pending','success','failed','refunded')),
  gateway_payload  jsonb,
  recorded_by      uuid,                  -- staff who logged a cash/transfer payment
  paid_at          timestamptz not null default now(),
  foreign key (student_id, school_id)  references students(id, school_id),
  foreign key (term_id, school_id)     references terms(id, school_id),
  foreign key (recorded_by, school_id) references users(id, school_id)
);
create index payments_student_term_idx on payments (student_id, term_id);
create index payments_school_status_idx on payments (school_id, status);

-- ---------------------------------------------------------------------
-- COMMUNICATION
-- ---------------------------------------------------------------------
create table announcements (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  title       text not null,
  body        text not null,
  class_id    uuid,                       -- null = whole school
  created_by  uuid,
  created_at  timestamptz not null default now(),
  foreign key (class_id, school_id)   references classes(id, school_id),
  foreign key (created_by, school_id) references users(id, school_id)
);
create index announcements_school_created_idx on announcements (school_id, created_at desc);

create table notifications (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  user_id     uuid not null,
  channel     text not null check (channel in ('push','sms','whatsapp','email')),
  message     text not null,
  status      text not null default 'pending'
                check (status in ('pending','sent','failed')),
  error       text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  foreign key (user_id, school_id) references users(id, school_id)
);
create index notifications_pending_idx on notifications (created_at) where status = 'pending';
create index notifications_user_idx on notifications (school_id, user_id, created_at desc);

-- =====================================================================
-- ROW LEVEL SECURITY
-- The app connects as app_user (NOT the owner). The owner bypasses RLS,
-- so keep the owner connection string for migrations and onboarding only.
-- In every request, inside a transaction, run:
--   select set_config('app.school_id', '<school uuid>', true);
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_user') then
    create role app_user login password 'CHANGE_ME_BEFORE_RUNNING';
  end if;
end $$;

create function app_school_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.school_id', true), '')::uuid
$$;

-- Every table with a school_id column gets the same tenant policy
do $$
declare t text;
begin
  for t in
    select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'school_id' and table_name <> 'schools'
  loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy tenant_isolation on %I using (school_id = app_school_id()) with check (school_id = app_school_id())',
      t);
  end loop;
end $$;

-- schools: name/slug/logo are public (needed to resolve a subdomain before login).
-- Only the current tenant's row can be changed. New schools are created
-- via the owner connection during onboarding.
alter table schools enable row level security;
create policy schools_read   on schools for select using (true);
create policy schools_update on schools for update using (id = app_school_id()) with check (id = app_school_id());

-- Lookups that must work BEFORE a tenant is known (security definer = runs as owner)
create function resolve_auth_user(p_auth_user_id text)
returns table (u_id uuid, u_school_id uuid, u_role text)
language sql stable security definer set search_path = public as $$
  select id, school_id, role from users where auth_user_id = p_auth_user_id and is_active
$$;

create function resolve_payment_by_reference(p_reference text)
returns table (p_id uuid, p_school_id uuid, p_status text)
language sql stable security definer set search_path = public as $$
  select id, school_id, status from payments where reference = p_reference
$$;

revoke all on function resolve_auth_user(text) from public;
revoke all on function resolve_payment_by_reference(text) from public;
grant execute on function resolve_auth_user(text) to app_user;
grant execute on function resolve_payment_by_reference(text) to app_user;

-- Privileges for app_user
grant usage on schema public to app_user;
grant select, insert, update, delete on all tables in schema public to app_user;
alter default privileges in schema public
  grant select, insert, update, delete on tables to app_user;

-- Audit log: who did what, when, and what changed. Append-only for the app (no update or delete).
create table if not exists audit_log (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id),
  actor_id    uuid,                         -- users.id; null when a script or the system did it
  actor_name  text not null,                -- copied, so the record survives if the user is deleted
  action      text not null,                -- e.g. 'scores.edit_published', 'results.publish'
  entity      text,                         -- e.g. 'student', 'class'
  entity_id   uuid,
  summary     text not null,                -- one readable line
  before      jsonb,
  after       jsonb,
  created_at  timestamptz not null default now(),
  foreign key (actor_id, school_id) references users (id, school_id)
);
create index if not exists audit_log_school_idx on audit_log (school_id, created_at desc);
create index if not exists audit_log_entity_idx on audit_log (school_id, entity, entity_id);

alter table audit_log enable row level security;
create policy tenant_isolation on audit_log
  using (school_id = app_school_id())
  with check (school_id = app_school_id());

revoke all on audit_log from app_user;
grant select, insert on audit_log to app_user;

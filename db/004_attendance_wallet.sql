-- Student attendance alerts and per-school message balance.
-- Run once as the OWNER role in Neon's SQL Editor (after 003).

-- ---------------------------------------------------------------------
-- Notifications: add the in-app channel and the fields alerts need
-- ---------------------------------------------------------------------
alter table notifications drop constraint if exists notifications_channel_check;
alter table notifications add constraint notifications_channel_check
  check (channel in ('in_app', 'push', 'sms', 'whatsapp', 'email'));

alter table notifications
  add column if not exists title      text,
  add column if not exists kind       text not null default 'general',   -- e.g. attendance_absent, attendance_late
  add column if not exists student_id uuid,
  add column if not exists event_date date,
  add column if not exists read_at    timestamptz,
  add column if not exists cost       numeric(12,2) not null default 0 check (cost >= 0);

alter table notifications
  add constraint notifications_student_fk foreign key (student_id, school_id) references students (id, school_id);

-- The same alert for the same person, child, kind, day and channel can only exist once (re-saving a register is safe).
create unique index if not exists notifications_once_per_event
  on notifications (user_id, student_id, kind, event_date, channel)
  where student_id is not null and event_date is not null;

create index if not exists notifications_unread_idx
  on notifications (user_id, created_at desc) where read_at is null and channel = 'in_app';

alter table student_attendance add column if not exists marked_at timestamptz not null default now();

-- ---------------------------------------------------------------------
-- Message balance (ledger). Balance = sum of rows. Never stored, never edited.
-- amount is in naira: positive adds balance (top-up, refund), negative spends it (charge).
-- ---------------------------------------------------------------------
create table message_ledger (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools (id),
  kind        text not null check (kind in ('topup', 'charge', 'refund', 'adjustment')),
  amount      numeric(12,2) not null check (amount <> 0),
  channel     text check (channel in ('in_app', 'push', 'sms', 'whatsapp', 'email')),
  note        text,
  reference   text unique,                                -- e.g. a Paystack reference, so a top-up can't be applied twice
  refund_of   uuid unique references message_ledger (id), -- a charge can be refunded only once
  created_at  timestamptz not null default now(),
  check (
    (kind in ('topup', 'refund') and amount > 0) or
    (kind = 'charge' and amount < 0) or
    kind = 'adjustment'
  )
);
create index message_ledger_school_idx on message_ledger (school_id, created_at desc);

alter table message_ledger enable row level security;
create policy tenant_isolation on message_ledger
  using (school_id = app_school_id()) with check (school_id = app_school_id());

-- The app can READ its own school's ledger but can never write to it directly.
-- Charges and refunds go through the functions below; top-ups come only from the owner connection
-- (scripts/add-credit.ts now, the Paystack webhook later). A bug in the app can't mint credit.
revoke all on message_ledger from app_user;
grant select on message_ledger to app_user;

create function wallet_balance() returns numeric
language sql stable as $$
  select coalesce(sum(amount), 0) from message_ledger   -- RLS limits this to the current school
$$;

-- Spends p_amount (naira, positive) from the current school's balance. Raises 'insufficient_balance' if it can't.
create function wallet_charge(p_amount numeric, p_channel text, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_school uuid := app_school_id();
  v_balance numeric;
  v_id uuid;
begin
  if v_school is null then raise exception 'no tenant set'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid amount'; end if;

  -- One charge at a time per school, so two requests can't both spend the same naira.
  perform pg_advisory_xact_lock(hashtextextended(v_school::text, 0));

  select coalesce(sum(amount), 0) into v_balance from message_ledger where school_id = v_school;
  if v_balance < p_amount then raise exception 'insufficient_balance'; end if;

  insert into message_ledger (school_id, kind, amount, channel, note)
  values (v_school, 'charge', -p_amount, p_channel, p_note)
  returning id into v_id;
  return v_id;
end $$;

-- Gives back a charge (e.g. the message failed to send). Returns null if it was already refunded.
create function wallet_refund(p_charge_id uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_school uuid := app_school_id();
  v_charge message_ledger%rowtype;
  v_id uuid;
begin
  if v_school is null then raise exception 'no tenant set'; end if;
  select * into v_charge from message_ledger where id = p_charge_id and school_id = v_school and kind = 'charge';
  if not found then raise exception 'charge not found'; end if;

  insert into message_ledger (school_id, kind, amount, channel, note, refund_of)
  values (v_school, 'refund', -v_charge.amount, v_charge.channel, p_note, v_charge.id)
  on conflict (refund_of) do nothing
  returning id into v_id;
  return v_id;
end $$;

revoke all on function wallet_charge(numeric, text, text) from public;
revoke all on function wallet_refund(uuid, text) from public;
grant execute on function wallet_charge(numeric, text, text) to app_user;
grant execute on function wallet_refund(uuid, text) to app_user;
grant execute on function wallet_balance() to app_user;

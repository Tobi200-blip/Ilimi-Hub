-- Fees: receipts, discounts/surcharges, tamper-resistant payments, and computed balances.

-- ---- payments: extra columns for manual entry, receipts and reversals ----
alter table payments
  add column if not exists receipt_no     text,
  add column if not exists manual_ref     text,         -- bank transfer reference typed by staff (the gateway reference lives in 'reference')
  add column if not exists note           text,
  add column if not exists reversed_at    timestamptz,
  add column if not exists reversed_by    uuid,
  add column if not exists reverse_reason text;
alter table payments add constraint payments_reversed_by_fk
  foreign key (reversed_by, school_id) references users (id, school_id);
create unique index if not exists payments_receipt_idx on payments (school_id, receipt_no) where receipt_no is not null;

-- Payments can be added, but never edited or deleted by the app. Mistakes are reversed (kept, marked refunded)
-- through reverse_payment(), so the money trail can't be rewritten.
revoke update, delete on payments from app_user;

-- ---- receipt numbers: RCP-000001, RCP-000002 ... per school, with no gaps or repeats ----
create table receipt_counters (
  school_id uuid primary key references schools(id),
  last_no   int not null default 0
);
alter table receipt_counters enable row level security;
create policy tenant_isolation on receipt_counters
  using (school_id = app_school_id()) with check (school_id = app_school_id());
revoke all on receipt_counters from app_user;

create function next_receipt_no() returns text
language plpgsql security definer set search_path = public as $$
declare
  v_school uuid := app_school_id();
  v_n int;
begin
  if v_school is null then raise exception 'no tenant set'; end if;
  insert into receipt_counters (school_id, last_no) values (v_school, 1)
  on conflict (school_id) do update set last_no = receipt_counters.last_no + 1
  returning last_no into v_n;
  return 'RCP-' || lpad(v_n::text, 6, '0');
end $$;

create function reverse_payment(p_payment_id uuid, p_by uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_school uuid := app_school_id(); v_rows int;
begin
  if v_school is null then raise exception 'no tenant set'; end if;
  update payments set status = 'refunded', reversed_at = now(), reversed_by = p_by, reverse_reason = p_reason
  where id = p_payment_id and school_id = v_school and status = 'success';
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;

-- ---- discounts, scholarships and extra charges (never edited; a mistake is voided) ----
create table fee_adjustments (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references schools(id),
  student_id   uuid not null,
  term_id      uuid not null,
  kind         text not null check (kind in ('discount', 'surcharge')),
  amount       numeric(12,2) not null check (amount > 0),
  reason       text not null,
  created_by   uuid,
  created_at   timestamptz not null default now(),
  voided_at    timestamptz,
  voided_by    uuid,
  void_reason  text,
  foreign key (student_id, school_id) references students (id, school_id),
  foreign key (term_id, school_id)    references terms (id, school_id),
  foreign key (created_by, school_id) references users (id, school_id),
  foreign key (voided_by, school_id)  references users (id, school_id)
);
create index fee_adjustments_student_term_idx on fee_adjustments (student_id, term_id);
alter table fee_adjustments enable row level security;
create policy tenant_isolation on fee_adjustments
  using (school_id = app_school_id()) with check (school_id = app_school_id());
revoke all on fee_adjustments from app_user;
grant select, insert on fee_adjustments to app_user;

create function void_fee_adjustment(p_id uuid, p_by uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_school uuid := app_school_id(); v_rows int;
begin
  if v_school is null then raise exception 'no tenant set'; end if;
  update fee_adjustments set voided_at = now(), voided_by = p_by, void_reason = p_reason
  where id = p_id and school_id = v_school and voided_at is null;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;

-- ---- balances, always computed from the source rows (never stored) ----
-- A fee item applies to every student in its class (or everyone when class_id is null).
create view fee_balances with (security_invoker = true) as
select s.school_id, s.id as student_id, t.id as term_id,
       coalesce(i.total, 0)::numeric(12,2)     as charged,
       coalesce(a.surcharge, 0)::numeric(12,2) as surcharges,
       coalesce(a.discount, 0)::numeric(12,2)  as discounts,
       coalesce(p.paid, 0)::numeric(12,2)      as paid,
       (coalesce(i.total, 0) + coalesce(a.surcharge, 0) - coalesce(a.discount, 0) - coalesce(p.paid, 0))::numeric(12,2) as balance
from students s
join terms t on t.school_id = s.school_id
left join lateral (
  select sum(f.amount) as total from fee_items f
  where f.school_id = s.school_id and f.term_id = t.id and (f.class_id is null or f.class_id = s.class_id)
) i on true
left join lateral (
  select sum(x.amount) filter (where x.kind = 'surcharge') as surcharge,
         sum(x.amount) filter (where x.kind = 'discount')  as discount
  from fee_adjustments x where x.student_id = s.id and x.term_id = t.id and x.voided_at is null
) a on true
left join lateral (
  select sum(y.amount) as paid from payments y
  where y.student_id = s.id and y.term_id = t.id and y.status = 'success'
) p on true
where i.total is not null or a.surcharge is not null or a.discount is not null or p.paid is not null;
grant select on fee_balances to app_user;

revoke all on function next_receipt_no() from public;
revoke all on function reverse_payment(uuid, uuid, text) from public;
revoke all on function void_fee_adjustment(uuid, uuid, text) from public;
grant execute on function next_receipt_no() to app_user;
grant execute on function reverse_payment(uuid, uuid, text) to app_user;
grant execute on function void_fee_adjustment(uuid, uuid, text) to app_user;

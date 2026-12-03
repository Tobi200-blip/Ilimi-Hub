-- Online payments (Paystack). The app creates a 'pending' payment, the parent pays on Paystack,
-- and only confirm_online_payment() can turn it into 'success' (the app role cannot update payments).

-- Raw record of everything Paystack sends us, kept for disputes and debugging. Written only by the function below.
create table if not exists payment_events (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid references schools(id),
  provider    text not null default 'paystack',
  event_type  text not null,
  reference   text,
  payload     jsonb,
  outcome     text not null,     -- confirmed | duplicate | unknown_reference | amount_mismatch | not_pending
  received_at timestamptz not null default now()
);
create index if not exists payment_events_ref_idx on payment_events (reference);
create index if not exists payment_events_school_idx on payment_events (school_id, received_at desc);
alter table payment_events enable row level security;
create policy tenant_isolation on payment_events using (school_id = app_school_id());
revoke all on payment_events from app_user;
grant select on payment_events to app_user;

-- Confirms a pending online payment. Safe to call many times for the same reference (webhook retries, the
-- parent's browser coming back, or both at once): only the first call changes anything.
create or replace function confirm_online_payment(p_reference text, p_amount_kobo bigint, p_currency text, p_payload jsonb)
returns table (result text, p_school_id uuid, p_payment_id uuid, p_student_id uuid, p_term_id uuid, p_amount numeric, p_receipt text)
language plpgsql security definer set search_path = public as $$
declare
  v payments%rowtype;
  v_receipt text;
begin
  select * into v from payments where reference = p_reference for update;
  if not found then
    insert into payment_events (event_type, reference, payload, outcome) values ('charge.success', p_reference, p_payload, 'unknown_reference');
    return query select 'unknown_reference'::text, null::uuid, null::uuid, null::uuid, null::uuid, null::numeric, null::text;
    return;
  end if;

  if v.status = 'success' then
    insert into payment_events (school_id, event_type, reference, payload, outcome) values (v.school_id, 'charge.success', p_reference, p_payload, 'duplicate');
    return query select 'duplicate'::text, v.school_id, v.id, v.student_id, v.term_id, v.amount, v.receipt_no;
    return;
  end if;

  if v.status <> 'pending' then
    insert into payment_events (school_id, event_type, reference, payload, outcome) values (v.school_id, 'charge.success', p_reference, p_payload, 'not_pending');
    return query select 'not_pending'::text, v.school_id, v.id, v.student_id, v.term_id, v.amount, v.receipt_no;
    return;
  end if;

  -- The amount and currency Paystack says were paid must match what we asked for.
  if p_currency is distinct from 'NGN' or p_amount_kobo is distinct from round(v.amount * 100)::bigint then
    insert into payment_events (school_id, event_type, reference, payload, outcome) values (v.school_id, 'charge.success', p_reference, p_payload, 'amount_mismatch');
    return query select 'amount_mismatch'::text, v.school_id, v.id, v.student_id, v.term_id, v.amount, null::text;
    return;
  end if;

  perform set_config('app.school_id', v.school_id::text, true);
  v_receipt := next_receipt_no();
  update payments set status = 'success', receipt_no = v_receipt, gateway_payload = p_payload, paid_at = now() where id = v.id;
  insert into payment_events (school_id, event_type, reference, payload, outcome) values (v.school_id, 'charge.success', p_reference, p_payload, 'confirmed');
  return query select 'confirmed'::text, v.school_id, v.id, v.student_id, v.term_id, v.amount, v_receipt;
end $$;

revoke all on function confirm_online_payment(text, bigint, text, jsonb) from public;
grant execute on function confirm_online_payment(text, bigint, text, jsonb) to app_user;

"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { audit } from "@/lib/audit";
import { dbError, str, UUID_RE, type FormState } from "@/lib/form";
import { MAX_MONEY, parseMoney } from "@/lib/fees";
import { naira } from "@/lib/dates";

type Bal = { balance: number };

/**
 * Records a cash or bank-transfer payment, issues a receipt number and alerts parents with a login.
 * A payment can't be more than what is still owed this term, and two admins recording at once can't overpay.
 */
export async function recordPayment(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const studentId = str(fd, "student_id");
  const termId = str(fd, "term_id");
  const method = str(fd, "method");
  const amount = parseMoney(str(fd, "amount"));
  const ref = str(fd, "manual_ref");
  const note = str(fd, "note");
  if (!UUID_RE.test(studentId) || !UUID_RE.test(termId)) return { error: "Student or term not found." };
  if (method !== "cash" && method !== "transfer") return { error: "Choose cash or bank transfer." };
  if (!(amount > 0 && amount <= MAX_MONEY)) return { error: "Enter the amount in naira, for example 50000." };
  if (ref.length > 60 || note.length > 200) return { error: "Keep the reference under 60 characters and the note under 200." };

  try {
    const res = await withTenant(user.schoolId, async (c) => {
      const st = (await c.query<{ full_name: string }>("select full_name from students where id = $1", [studentId])).rows[0];
      const term = (await c.query<{ name: string }>("select name from terms where id = $1", [termId])).rows[0];
      if (!st || !term) return { error: "Student or term not found." };

      await c.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [studentId]);
      const bal = (await c.query<Bal>("select balance::float8 as balance from fee_balances where student_id = $1 and term_id = $2", [studentId, termId])).rows[0];
      if (!bal) return { error: "No fees have been set for this student this term." };
      if (amount > bal.balance + 0.004) {
        return { error: bal.balance <= 0 ? "This student has nothing left to pay this term." : `That is more than the ${naira(bal.balance)} still owed this term.` };
      }

      const receipt = (await c.query<{ r: string }>("select next_receipt_no() as r")).rows[0].r;
      const id = (
        await c.query<{ id: string }>(
          `insert into payments (school_id, student_id, term_id, amount, method, status, recorded_by, manual_ref, note, receipt_no)
           values ($1,$2,$3,$4,$5,'success',$6,$7,$8,$9) returning id`,
          [user.schoolId, studentId, termId, amount, method, user.userId, ref || null, note || null, receipt]
        )
      ).rows[0].id;
      const left = Math.round((bal.balance - amount) * 100) / 100;

      await audit(c, user, {
        action: "fees.payment_recorded",
        entity: "student",
        entityId: studentId,
        summary: `Recorded ${naira(amount)} ${method} payment for ${st.full_name} (${term.name}), receipt ${receipt}`,
        after: { paymentId: id, amount, method, reference: ref || null, receipt },
      });

      const sent = await c.query(
        `insert into notifications (school_id, user_id, channel, title, message, kind, student_id, status, sent_at)
         select $1, g.parent_id, 'in_app', 'Payment received for ' || s.full_name,
                $2 || ' received for ' || s.full_name || ' (' || $3 || '). Receipt ' || $4 || '. Balance: ' || $5 || '.',
                'payment_received', s.id, 'sent', now()
         from students s
         join student_guardians g on g.student_id = s.id and g.school_id = s.school_id
         join users u on u.id = g.parent_id and u.school_id = g.school_id
         where s.id = $6 and u.auth_user_id is not null and u.is_active`,
        [user.schoolId, naira(amount), term.name, receipt, naira(left), studentId]
      );
      return { receipt, id, left, alerted: sent.rowCount ?? 0 };
    });
    if ("error" in res) return { error: res.error };
    revalidatePath("/fees", "layout");
    return {
      message: `Recorded. Receipt ${res.receipt}. ${res.left > 0 ? `${naira(res.left)} still owed.` : "Fully paid for this term."}${res.alerted > 0 ? `\n${res.alerted} parent${res.alerted === 1 ? "" : "s"} alerted in the app.` : ""}`,
    };
  } catch (e) {
    return { error: dbError(e) };
  }
}

/** A discount, scholarship (kind=discount) or extra charge (kind=surcharge), always with a reason. */
export async function addAdjustment(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const studentId = str(fd, "student_id");
  const termId = str(fd, "term_id");
  const kind = str(fd, "kind");
  const amount = parseMoney(str(fd, "amount"));
  const reason = str(fd, "reason");
  if (!UUID_RE.test(studentId) || !UUID_RE.test(termId)) return { error: "Student or term not found." };
  if (kind !== "discount" && kind !== "surcharge") return { error: "Choose a discount or an extra charge." };
  if (!(amount > 0 && amount <= MAX_MONEY)) return { error: "Enter the amount in naira, for example 20000." };
  if (reason.length < 3 || reason.length > 200) return { error: "Give a reason (3 to 200 characters), for example Sibling discount." };

  try {
    const res = await withTenant(user.schoolId, async (c) => {
      const st = (await c.query<{ full_name: string }>("select full_name from students where id = $1", [studentId])).rows[0];
      const term = (await c.query<{ name: string }>("select name from terms where id = $1", [termId])).rows[0];
      if (!st || !term) return { error: "Student or term not found." };
      await c.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [studentId]);
      const bal = (await c.query<Bal>("select balance::float8 as balance from fee_balances where student_id = $1 and term_id = $2", [studentId, termId])).rows[0];
      if (kind === "discount" && (!bal || amount > bal.balance + 0.004)) {
        return { error: bal ? `A discount can't be more than the ${naira(Math.max(bal.balance, 0))} still owed.` : "No fees have been set for this student this term." };
      }
      const id = (
        await c.query<{ id: string }>(
          "insert into fee_adjustments (school_id, student_id, term_id, kind, amount, reason, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id",
          [user.schoolId, studentId, termId, kind, amount, reason, user.userId]
        )
      ).rows[0].id;
      await audit(c, user, {
        action: kind === "discount" ? "fees.discount_added" : "fees.surcharge_added",
        entity: "student",
        entityId: studentId,
        summary: `${kind === "discount" ? "Discount" : "Extra charge"} of ${naira(amount)} for ${st.full_name} (${term.name}): ${reason}`,
        after: { adjustmentId: id, kind, amount, reason },
      });
      return {};
    });
    if ("error" in res) return { error: res.error };
    revalidatePath("/fees", "layout");
    return { message: kind === "discount" ? "Discount added." : "Extra charge added." };
  } catch (e) {
    return { error: dbError(e) };
  }
}

export async function voidAdjustment(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const id = str(fd, "id");
  const reason = str(fd, "reason");
  if (!UUID_RE.test(id)) return { error: "Not found." };
  if (reason.length < 3 || reason.length > 200) return { error: "Give a reason (3 to 200 characters)." };
  try {
    const res = await withTenant(user.schoolId, async (c) => {
      const a = (
        await c.query<{ kind: string; amount: string; reason: string; student_id: string; name: string }>(
          "select x.kind, x.amount::text, x.reason, x.student_id, s.full_name as name from fee_adjustments x join students s on s.id = x.student_id and s.school_id = x.school_id where x.id = $1",
          [id]
        )
      ).rows[0];
      if (!a) return { error: "Not found." };
      const done = (await c.query<{ ok: boolean }>("select void_fee_adjustment($1, $2, $3) as ok", [id, user.userId, reason])).rows[0].ok;
      if (!done) return { error: "That was already cancelled." };
      await audit(c, user, {
        action: "fees.adjustment_voided",
        entity: "student",
        entityId: a.student_id,
        summary: `Cancelled ${a.kind} of ${naira(a.amount)} for ${a.name} (${a.reason}). Reason: ${reason}`,
        before: { kind: a.kind, amount: Number(a.amount), reason: a.reason },
      });
      return {};
    });
    if ("error" in res) return { error: res.error };
    revalidatePath("/fees", "layout");
    return { message: "Cancelled." };
  } catch (e) {
    return { error: dbError(e) };
  }
}

/** Reverses a payment entered by mistake. The payment stays on record, marked reversed, and the balance goes back up. */
export async function reversePayment(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const id = str(fd, "id");
  const reason = str(fd, "reason");
  if (!UUID_RE.test(id)) return { error: "Not found." };
  if (reason.length < 3 || reason.length > 200) return { error: "Give a reason (3 to 200 characters)." };
  try {
    const res = await withTenant(user.schoolId, async (c) => {
      const p = (
        await c.query<{ amount: string; receipt_no: string | null; student_id: string; name: string }>(
          "select p.amount::text, p.receipt_no, p.student_id, s.full_name as name from payments p join students s on s.id = p.student_id and s.school_id = p.school_id where p.id = $1",
          [id]
        )
      ).rows[0];
      if (!p) return { error: "Not found." };
      const done = (await c.query<{ ok: boolean }>("select reverse_payment($1, $2, $3) as ok", [id, user.userId, reason])).rows[0].ok;
      if (!done) return { error: "That payment was already reversed." };
      await audit(c, user, {
        action: "fees.payment_reversed",
        entity: "student",
        entityId: p.student_id,
        summary: `Reversed ${naira(p.amount)} payment for ${p.name}, receipt ${p.receipt_no ?? "n/a"}. Reason: ${reason}`,
        before: { paymentId: id, amount: Number(p.amount), receipt: p.receipt_no },
      });
      return {};
    });
    if ("error" in res) return { error: res.error };
    revalidatePath("/fees", "layout");
    return { message: "Payment reversed." };
  } catch (e) {
    return { error: dbError(e) };
  }
}

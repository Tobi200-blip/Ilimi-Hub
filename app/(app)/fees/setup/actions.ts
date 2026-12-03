"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { audit } from "@/lib/audit";
import { dbError, isValidDate, str, UUID_RE, type FormState } from "@/lib/form";
import { MAX_MONEY, parseMoney } from "@/lib/fees";
import { naira } from "@/lib/dates";

export async function addFeeItem(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const termId = str(fd, "term_id");
  const classId = str(fd, "class_id"); // "" = all classes
  const name = str(fd, "name");
  const amount = parseMoney(str(fd, "amount"));
  if (!UUID_RE.test(termId)) return { error: "Choose a term." };
  if (classId && !UUID_RE.test(classId)) return { error: "Choose a class from the list." };
  if (!name || name.length > 60) return { error: "Give the fee a name under 60 characters, like Tuition." };
  if (!(amount > 0 && amount <= MAX_MONEY)) return { error: "Enter the amount in naira, for example 150000." };

  try {
    const res = await withTenant(user.schoolId, async (c) => {
      const t = (await c.query<{ name: string }>("select name from terms where id = $1", [termId])).rows[0];
      const cl = classId ? (await c.query<{ name: string }>("select name from classes where id = $1", [classId])).rows[0] : null;
      if (!t || (classId && !cl)) return { error: "Term or class not found." };
      const dup = await c.query("select 1 from fee_items where term_id = $1 and lower(name) = lower($2) and class_id is not distinct from $3", [termId, name, classId || null]);
      if ((dup.rowCount ?? 0) > 0) return { error: "That fee is already listed for this term and class." };
      const id = (
        await c.query<{ id: string }>(
          "insert into fee_items (school_id, term_id, class_id, name, amount) values ($1,$2,$3,$4,$5) returning id",
          [user.schoolId, termId, classId || null, name, amount]
        )
      ).rows[0].id;
      await audit(c, user, {
        action: "fees.item_added",
        entity: "fee_item",
        entityId: id,
        summary: `Added fee ${name} ${naira(amount)} for ${cl?.name ?? "all classes"} (${t.name})`,
        after: { name, amount, class: cl?.name ?? null },
      });
      return { name };
    });
    if ("error" in res) return { error: res.error };
    revalidatePath("/fees", "layout");
    return { message: `Added ${res.name}.` };
  } catch (e) {
    return { error: dbError(e) };
  }
}

export async function deleteFeeItem(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const id = str(fd, "id");
  if (!UUID_RE.test(id)) return { error: "Not found." };
  try {
    await withTenant(user.schoolId, async (c) => {
      const row = (
        await c.query<{ name: string; amount: string; class_name: string | null; term: string }>(
          `select f.name, f.amount::text, cl.name as class_name, t.name as term
           from fee_items f join terms t on t.id = f.term_id and t.school_id = f.school_id
           left join classes cl on cl.id = f.class_id and cl.school_id = f.school_id where f.id = $1`,
          [id]
        )
      ).rows[0];
      if (!row) return;
      await c.query("delete from fee_items where id = $1", [id]);
      await audit(c, user, {
        action: "fees.item_deleted",
        entity: "fee_item",
        entityId: id,
        summary: `Removed fee ${row.name} ${naira(row.amount)} for ${row.class_name ?? "all classes"} (${row.term}). Balances changed.`,
        before: { name: row.name, amount: Number(row.amount), class: row.class_name },
      });
    });
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/fees", "layout");
  return {};
}

/** Copies every fee from another term into this one (skipping any that already exist). */
export async function copyFees(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const toTerm = str(fd, "term_id");
  const fromTerm = str(fd, "from_term_id");
  if (!UUID_RE.test(toTerm) || !UUID_RE.test(fromTerm)) return { error: "Choose a term to copy from." };
  if (toTerm === fromTerm) return { error: "Choose a different term to copy from." };
  try {
    const res = await withTenant(user.schoolId, async (c) => {
      const terms = await c.query<{ id: string; name: string }>("select id, name from terms where id = any($1::uuid[])", [[toTerm, fromTerm]]);
      if (terms.rowCount !== 2) return { error: "Term not found." };
      const ins = await c.query(
        `insert into fee_items (school_id, term_id, class_id, name, amount)
         select f.school_id, $1, f.class_id, f.name, f.amount from fee_items f
         where f.term_id = $2
           and not exists (select 1 from fee_items g where g.term_id = $1 and lower(g.name) = lower(f.name) and g.class_id is not distinct from f.class_id)`,
        [toTerm, fromTerm]
      );
      const n = ins.rowCount ?? 0;
      if (n > 0) {
        await audit(c, user, {
          action: "fees.items_copied",
          entity: "term",
          entityId: toTerm,
          summary: `Copied ${n} fee${n === 1 ? "" : "s"} from ${terms.rows.find((t) => t.id === fromTerm)?.name} to ${terms.rows.find((t) => t.id === toTerm)?.name}`,
        });
      }
      return { n };
    });
    if ("error" in res) return { error: res.error };
    revalidatePath("/fees", "layout");
    return { message: res.n === 0 ? "Nothing new to copy." : `Copied ${res.n} fee${res.n === 1 ? "" : "s"}.` };
  } catch (e) {
    return { error: dbError(e) };
  }
}

const MAX_INSTALLMENTS = 6;

/**
 * Saves the installment plan for a term (replacing the old one). Percentages must add up to 100, and the due dates
 * must be in order. Leaving every row empty removes the plan. Changing the plan changes what counts as overdue, so it is logged.
 */
export async function saveInstallments(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const termId = str(fd, "term_id");
  if (!UUID_RE.test(termId)) return { error: "Choose a term." };

  const rows: { label: string; percent: number; due: string }[] = [];
  for (let n = 1; n <= MAX_INSTALLMENTS; n++) {
    const label = str(fd, `label_${n}`);
    const pct = str(fd, `percent_${n}`);
    const due = str(fd, `due_${n}`);
    if (!label && !pct && !due) continue;
    const percent = /^\d+(\.\d{1,2})?$/.test(pct.replace(/%/g, "")) ? Number(pct.replace(/%/g, "")) : NaN;
    if (!label || label.length > 40) return { error: `Row ${n}: give it a name under 40 characters, like Resumption.` };
    if (!(percent > 0 && percent <= 100)) return { error: `Row ${n}: enter a percentage between 1 and 100.` };
    if (!isValidDate(due)) return { error: `Row ${n}: choose a due date.` };
    rows.push({ label, percent, due });
  }
  if (rows.length > 0) {
    const total = Math.round(rows.reduce((a, r) => a + r.percent, 0) * 100) / 100;
    if (total !== 100) return { error: `The percentages add up to ${total}. They must add up to exactly 100.` };
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].due < rows[i - 1].due) return { error: "Put the due dates in order, earliest first." };
    }
  }

  try {
    const res = await withTenant(user.schoolId, async (c) => {
      const t = (await c.query<{ name: string }>("select name from terms where id = $1", [termId])).rows[0];
      if (!t) return { error: "Term not found." };
      const before = (await c.query("select label, percent::float8 as percent, due_on::text as due from fee_installments where term_id = $1 order by seq", [termId])).rows;
      await c.query("delete from fee_installments where term_id = $1", [termId]);
      for (const [i, r] of rows.entries()) {
        await c.query("insert into fee_installments (school_id, term_id, seq, label, percent, due_on) values ($1,$2,$3,$4,$5,$6)", [user.schoolId, termId, i + 1, r.label, r.percent, r.due]);
      }
      await audit(c, user, {
        action: "fees.installments_saved",
        entity: "term",
        entityId: termId,
        summary: rows.length === 0 ? `Removed the installment plan for ${t.name}` : `Saved a ${rows.length}-part installment plan for ${t.name}`,
        before,
        after: rows,
      });
      return { removed: rows.length === 0 };
    });
    if ("error" in res) return { error: res.error };
    revalidatePath("/fees", "layout");
    return { message: res.removed ? "Installment plan removed." : "Installment plan saved." };
  } catch (e) {
    return { error: dbError(e) };
  }
}

/** School-wide fee rules: reminders on/off, how many days between reminders, and holding results until fees are cleared. */
export async function saveFeeSettings(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("proprietor", "admin");
  const reminders = fd.get("reminders_enabled") === "on";
  const hold = fd.get("hold_results") === "on";
  const gap = Number(str(fd, "gap_days"));
  if (!Number.isInteger(gap) || gap < 1 || gap > 60) return { error: "Days between reminders must be a whole number from 1 to 60." };
  try {
    await withTenant(user.schoolId, async (c) => {
      const before = (await c.query("select reminders_enabled, reminder_gap_days, hold_results_until_cleared from fee_settings")).rows[0] ?? null;
      await c.query(
        `insert into fee_settings (school_id, reminders_enabled, reminder_gap_days, hold_results_until_cleared) values ($1,$2,$3,$4)
         on conflict (school_id) do update set reminders_enabled = $2, reminder_gap_days = $3, hold_results_until_cleared = $4`,
        [user.schoolId, reminders, gap, hold]
      );
      await c.query(
        `insert into notification_settings (school_id, kind, enabled) values ($1, 'fee_reminder', $2)
         on conflict (school_id, kind) do update set enabled = $2`,
        [user.schoolId, reminders]
      );
      await audit(c, user, {
        action: "fees.settings_saved",
        summary: `Fee rules: reminders ${reminders ? "on" : "off"} every ${gap} days; results ${hold ? "held until fees are cleared" : "not held for fees"}`,
        before,
        after: { reminders_enabled: reminders, reminder_gap_days: gap, hold_results_until_cleared: hold },
      });
    });
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/fees", "layout");
  return { message: "Saved." };
}

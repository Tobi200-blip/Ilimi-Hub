"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { audit } from "@/lib/audit";
import { dbError, str, UUID_RE, type FormState } from "@/lib/form";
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

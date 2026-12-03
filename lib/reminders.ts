import { pool, withTenant } from "@/lib/db";
import { notifyGuardians } from "@/lib/notify";
import { naira } from "@/lib/dates";

/**
 * Sends fee reminders for one school: a student whose paid amount is behind what the installment plan says should be paid by today
 * gets one reminder to their parents, then none for at least `reminder_gap_days`. Safe to run twice: the same student
 * and term can't be reminded twice on one day, even if two runs overlap.
 */
export async function remindSchool(schoolId: string) {
  return withTenant(schoolId, async (c) => {
    await c.query("select pg_advisory_xact_lock(hashtextextended($1, 1))", [schoolId]);
    const s = (await c.query<{ reminders_enabled: boolean; reminder_gap_days: number }>("select reminders_enabled, reminder_gap_days from fee_settings")).rows[0];
    const enabled = s?.reminders_enabled ?? true;
    const gap = s?.reminder_gap_days ?? 7;
    const off = (await c.query("select 1 from notification_settings where kind = 'fee_reminder' and not enabled")).rowCount ?? 0;
    if (!enabled || off > 0) return { checked: 0, reminded: 0, parents: 0, skipped: "off" as const };

    const today = (await c.query<{ d: string }>("select (now() at time zone 'Africa/Lagos')::date::text as d")).rows[0].d;
    const due = await c.query<{ student_id: string; term_id: string; full_name: string; term: string; overdue: string; label: string }>(
      `select d.student_id, d.term_id, s.full_name, t.name as term, d.overdue::text,
              (select i.label from fee_installments i where i.term_id = d.term_id and i.due_on <= $1::date order by i.due_on desc, i.seq desc limit 1) as label
       from fee_due d
       join students s on s.id = d.student_id and s.school_id = d.school_id and s.status = 'active'
       join terms t on t.id = d.term_id and t.school_id = d.school_id and t.is_current
       where d.overdue > 0
         and exists (select 1 from student_guardians g join users u on u.id = g.parent_id and u.school_id = g.school_id
                     where g.student_id = d.student_id and u.auth_user_id is not null and u.is_active)
         and not exists (select 1 from fee_reminders r where r.student_id = d.student_id and r.term_id = d.term_id and r.sent_on > $1::date - $2::int)
       order by s.full_name`,
      [today, gap]
    );

    const items = [];
    for (const r of due.rows) {
      const ins = await c.query(
        "insert into fee_reminders (school_id, student_id, term_id, sent_on, overdue) values ($1,$2,$3,$4,$5) on conflict do nothing",
        [schoolId, r.student_id, r.term_id, today, r.overdue]
      );
      if ((ins.rowCount ?? 0) === 0) continue;
      items.push({
        studentId: r.student_id,
        kind: "fee_reminder",
        title: `Fee reminder for ${r.full_name}`,
        message: `${naira(r.overdue)} is overdue for ${r.full_name}${r.label ? ` (${r.label} instalment)` : ""}, ${r.term}. Open Fees to pay online or see the school office.`,
      });
    }
    const sent = await notifyGuardians(c, { schoolId, items });
    return { checked: due.rowCount ?? 0, reminded: items.length, parents: sent.recipients, skipped: null };
  });
}

/** Runs reminders for every school. One school failing doesn't stop the others. */
export async function remindAllSchools() {
  const ids = (await pool.query<{ id: string }>("select list_school_ids() as id")).rows.map((r) => r.id);
  const out = { schools: ids.length, reminded: 0, failed: 0 };
  for (const id of ids) {
    try {
      out.reminded += (await remindSchool(id)).reminded;
    } catch (e) {
      out.failed++;
      console.error("fee reminders failed for a school", e);
    }
  }
  return out;
}

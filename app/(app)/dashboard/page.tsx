import Link from "next/link";
import { requireUser } from "@/lib/session";
import InstallPrompt from "@/components/InstallPrompt";
import Progress from "@/components/Progress";
import { withTenant } from "@/lib/db";
import { addDays, lagosToday, naira, prettyDate, weekday } from "@/lib/dates";
import { nairaClean, nairaShort } from "@/lib/fees";
import { first, UUID_RE } from "@/lib/form";
import { badge, btnSecondary, card, hero, tile } from "@/lib/ui";

type ClassRow = { id: string; name: string; total: number; marked: number };
type Child = { id: string; full_name: string; class_name: string | null; present: number; absent: number; late: number };
type Installment = { label: string; percent: number; due_on: string };

const greeting = () => {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Africa/Lagos" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const user = await requireUser();
  const today = lagosToday();
  const isAdmin = user.role === "proprietor" || user.role === "admin";
  const isTeacher = user.role === "teacher";
  const isParent = user.role === "parent";
  const askedChild = first((await searchParams).child);

  const data = await withTenant(user.schoolId, async (c) => {
    const term = (
      await c.query<{ id: string; term: string; session: string }>(
        `select t.id, t.name as term, s.name as session
         from terms t join academic_sessions s on s.id = t.session_id and s.school_id = t.school_id
         where t.is_current`
      )
    ).rows[0];

    // Registers: every class for admins, only the teacher's own classes for teachers.
    let classes: ClassRow[] = [];
    if (isAdmin || isTeacher) {
      classes = (
        await c.query<ClassRow>(
          `select c.id, c.name,
                  (select count(*) from students s where s.class_id = c.id and s.status = 'active')::int as total,
                  (select count(*) from student_attendance a join students s on s.id = a.student_id
                    where s.class_id = c.id and a.date = $1)::int as marked
           from classes c
           where ($2::uuid is null or c.teacher_id = $2 or exists (select 1 from class_subjects cs where cs.class_id = c.id and cs.teacher_id = $2))
           order by c.name`,
          [today, isTeacher ? user.userId : null]
        )
      ).rows;
    }

    let totals = { students: 0, present: 0, absent: 0, late: 0 };
    let balance = 0;
    let fees: null | { expected: number; received: number; billed: number; cleared: number; overdueStudents: number; overdueAmount: number } = null;
    let byClass: { name: string; net: number; paid: number }[] = [];
    let recent: { id: string; student: string; class_name: string | null; amount: number }[] = [];
    if (isAdmin) {
      const t = await c.query(
        `select (select count(*) from students where status = 'active')::int as students,
                count(*) filter (where status = 'present')::int as present,
                count(*) filter (where status = 'absent')::int as absent,
                count(*) filter (where status = 'late')::int as late
         from student_attendance where date = $1`,
        [today]
      );
      totals = t.rows[0];
      balance = Number((await c.query<{ b: string }>("select wallet_balance() as b")).rows[0].b);

      if (term) {
        const f = (
          await c.query(
            `select coalesce(sum(b.charged + b.surcharges - b.discounts), 0)::float8 as expected,
                    coalesce(sum(b.paid), 0)::float8 as received,
                    count(*) filter (where b.charged + b.surcharges - b.discounts > 0)::int as billed,
                    count(*) filter (where b.charged + b.surcharges - b.discounts > 0 and b.balance <= 0.004)::int as cleared
             from fee_balances b join students s on s.id = b.student_id and s.school_id = b.school_id and s.status = 'active'
             where b.term_id = $1`,
            [term.id]
          )
        ).rows[0];
        const o = (
          await c.query(
            `select count(*) filter (where d.overdue > 0)::int as n, coalesce(sum(d.overdue), 0)::float8 as amt
             from fee_due d join students s on s.id = d.student_id and s.school_id = d.school_id and s.status = 'active'
             where d.term_id = $1`,
            [term.id]
          )
        ).rows[0];
        fees = { ...f, overdueStudents: o.n, overdueAmount: o.amt };
        byClass = (
          await c.query<{ name: string; net: number; paid: number }>(
            `select cl.name, sum(b.charged + b.surcharges - b.discounts)::float8 as net, sum(b.paid)::float8 as paid
             from fee_balances b
             join students s on s.id = b.student_id and s.school_id = b.school_id and s.status = 'active'
             join classes cl on cl.id = s.class_id and cl.school_id = s.school_id
             where b.term_id = $1 group by cl.name having sum(b.charged + b.surcharges - b.discounts) > 0 order by cl.name`,
            [term.id]
          )
        ).rows;
        recent = (
          await c.query<{ id: string; student: string; class_name: string | null; amount: number }>(
            `select p.id, s.full_name as student, cl.name as class_name, p.amount::float8 as amount
             from payments p join students s on s.id = p.student_id and s.school_id = p.school_id
             left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id
             where p.term_id = $1 and p.status = 'success' order by p.paid_at desc limit 3`,
            [term.id]
          )
        ).rows;
      }
    }

    let children: Child[] = [];
    let kid: null | {
      id: string;
      today: string | null;
      fee: null | { net: number; paid: number; balance: number };
      plan: Installment[];
      resultsReady: boolean;
    } = null;
    let alerts: { id: string; title: string; message: string }[] = [];
    if (isParent) {
      children = (
        await c.query<Child>(
          `select s.id, s.full_name, cl.name as class_name,
                  coalesce(att.present, 0) as present, coalesce(att.absent, 0) as absent, coalesce(att.late, 0) as late
           from student_guardians g
           join students s on s.id = g.student_id and s.school_id = g.school_id
           left join classes cl on cl.id = s.class_id and cl.school_id = s.school_id
           left join lateral (
             select count(*) filter (where status = 'present')::int as present,
                    count(*) filter (where status = 'absent')::int as absent,
                    count(*) filter (where status = 'late')::int as late
             from student_attendance where student_id = s.id and date > $2
           ) att on true
           where g.parent_id = $1
           order by s.full_name`,
          [user.userId, addDays(today, -30)]
        )
      ).rows;
      const pick = children.find((k) => UUID_RE.test(askedChild) && k.id === askedChild) ?? children[0];
      if (pick) {
        const att = (await c.query<{ status: string }>("select status from student_attendance where student_id = $1 and date = $2", [pick.id, today])).rows[0];
        let fee = null;
        let plan: Installment[] = [];
        let resultsReady = false;
        if (term) {
          const b = (
            await c.query<{ net: number; paid: number; balance: number }>(
              "select (charged + surcharges - discounts)::float8 as net, paid::float8 as paid, balance::float8 as balance from fee_balances where student_id = $1 and term_id = $2",
              [pick.id, term.id]
            )
          ).rows[0];
          if (b && b.net > 0) fee = b;
          plan = (await c.query<Installment>("select label, percent::float8 as percent, due_on::text from fee_installments where term_id = $1 order by seq", [term.id])).rows;
          resultsReady = ((await c.query("select 1 from report_remarks where student_id = $1 and term_id = $2 and is_published", [pick.id, term.id])).rowCount ?? 0) > 0;
        }
        kid = { id: pick.id, today: att?.status ?? null, fee, plan, resultsReady };
      }
      alerts = (
        await c.query<{ id: string; title: string; message: string }>(
          "select id, title, message from notifications where user_id = $1 and channel = 'in_app' order by created_at desc limit 3",
          [user.userId]
        )
      ).rows;
    }

    return { term, classes, totals, balance, fees, byClass, recent, children, kid, alerts };
  });

  const sessionsMissing = isAdmin && (!data.term || data.classes.length === 0);
  const isSchoolDay = ![0, 6].includes(weekday(today));
  const unmarked = data.classes.filter((c) => c.total > 0 && c.marked === 0);
  const marked = data.totals.present + data.totals.absent + data.totals.late;
  const attendancePct = marked > 0 ? Math.round(((data.totals.present + data.totals.late) / marked) * 100) : null;
  const termLine = data.term ? `${data.term.term}, ${data.term.session}` : "No current term set";

  // Parent: what to pay next, from the installment plan (or the whole fee when there is no plan).
  let next: string | null = null;
  const sel = data.children.find((k) => k.id === data.kid?.id);
  if (isParent && data.kid?.fee && data.kid.fee.balance > 0.004) {
    const { net, paid } = data.kid.fee;
    let cum = 0;
    for (const i of data.kid.plan) {
      cum += i.percent;
      const target = (net * Math.min(cum, 100)) / 100;
      if (target - paid > 0.004) {
        next = `Next: ${i.label} ${nairaClean(Math.round((target - paid) * 100) / 100)} · ${i.due_on < today ? "was due" : "due"} ${prettyDate(i.due_on)}`;
        break;
      }
    }
    if (!next && data.kid.plan.length === 0) next = "The full amount is due this term.";
  }

  return (
    <>
      {!isAdmin && (
        <div>
          {isParent ? (
            <>
              <p className="text-sm text-neutral-500">{greeting()},</p>
              <h1 className="text-3xl font-semibold leading-tight">{user.fullName}</h1>
            </>
          ) : (
            <>
              <p className="text-sm text-neutral-500">{termLine}</p>
              <h1 className="text-3xl font-semibold leading-tight">{`${greeting()}, ${user.fullName}`}</h1>
            </>
          )}
        </div>
      )}

      <InstallPrompt />

      {sessionsMissing && (
        <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          Finish setting up your school: add a session and term, then your classes.{" "}
          <Link href="/setup" className="font-medium underline">
            Go to Setup
          </Link>
        </div>
      )}

      {isAdmin && (
        <section className="space-y-5">
          <div className="space-y-1">
            <h1 className="text-[26px] font-bold leading-tight tracking-[-.6px] text-[#17243b] sm:text-[29px]">{greeting()}, {user.fullName.split(" ")[0]} 👋</h1>
            <p className="text-[12px] text-[#718096]">Here’s what’s happening at your school today.</p>
          </div>

          {data.fees && data.fees.expected > 0 ? (
            <section aria-label="Term fee collection" className="grid gap-5 rounded-[16px] bg-[#14284b] px-5 py-5 text-white md:min-h-[144px] md:grid-cols-[minmax(240px,360px)_1fr] md:items-center md:gap-10 md:px-[26px]">
              <div className="space-y-1">
                <p className="text-[10px] font-bold tracking-wide text-[#e9dcae]">TERM FEE COLLECTION</p>
                <p className="text-[29px] font-bold leading-tight sm:text-[32px]">{nairaClean(data.fees.received)}</p>
                <p className="text-[12px] text-[#e3e9f2]">of {nairaClean(data.fees.expected)} expected</p>
              </div>
              <div className="space-y-2">
                <p className="text-[21px] font-bold">{Math.round((data.fees.received / data.fees.expected) * 100)}%</p>
                <div className="h-[10px] overflow-hidden rounded-full bg-[#496080]">
                  <div className="h-full rounded-full bg-[#c9a227]" style={{ width: `${Math.min(100, (data.fees.received / data.fees.expected) * 100)}%` }} />
                </div>
                <p className="text-[11px] text-[#e3e9f2]">{data.fees.billed.toLocaleString()} students billed · {data.fees.cleared.toLocaleString()} fully paid</p>
              </div>
            </section>
          ) : (
            <Link href="/fees/setup" className="block rounded-[16px] bg-[#14284b] px-6 py-5 text-white">
              <p className="text-[10px] font-bold tracking-wide text-[#e9dcae]">TERM FEE COLLECTION</p>
              <p className="mt-2 text-xl font-bold">Set up this term’s fees</p>
              <p className="mt-1 text-xs text-[#e3e9f2]">Add fee items to see collection progress here.</p>
            </Link>
          )}

          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="School metrics">
            <Link href="/students" className="min-h-[124px] rounded-[14px] border border-[#e5e9f0] bg-white px-4 py-4 transition hover:shadow-sm">
              <p className="text-[10px] font-semibold tracking-wide text-[#718096]">ENROLLED STUDENTS</p>
              <p className="mt-2 text-[27px] font-bold text-[#17243b]">{data.totals.students.toLocaleString()}</p>
              <p className="mt-2 text-[11px] font-medium text-[#2e7d62]">↑ Student records</p>
            </Link>
            <Link href="/attendance" className="min-h-[124px] rounded-[14px] border border-[#e5e9f0] bg-[#e8f4ee] px-4 py-4 transition hover:shadow-sm">
              <p className="text-[10px] font-semibold tracking-wide text-[#718096]">ATTENDANCE RATE</p>
              <p className="mt-2 text-[27px] font-bold text-[#17243b]">{attendancePct === null ? "—" : `${attendancePct}%`}</p>
              <p className="mt-2 text-[11px] font-medium text-[#2e7d62]">{marked ? "Today’s recorded attendance" : "No register submitted yet"}</p>
            </Link>
            <Link href="/fees" className="min-h-[124px] rounded-[14px] border border-[#e5e9f0] bg-[#f7eed6] px-4 py-4 transition hover:shadow-sm">
              <p className="text-[10px] font-semibold tracking-wide text-[#718096]">FEES OVERDUE</p>
              <p className="mt-2 text-[27px] font-bold text-[#17243b]">{data.fees ? nairaShort(data.fees.overdueAmount) : "—"}</p>
              <p className="mt-2 text-[11px] font-medium text-[#b94a48]">{data.fees ? `${data.fees.overdueStudents} students need attention` : "Set up term fees"}</p>
            </Link>
            <Link href="/fees" className="min-h-[124px] rounded-[14px] border border-[#e5e9f0] bg-[#eaf2fb] px-4 py-4 transition hover:shadow-sm">
              <p className="text-[10px] font-semibold tracking-wide text-[#718096]">FEES COLLECTED</p>
              <p className="mt-2 text-[27px] font-bold text-[#17243b]">{data.fees ? nairaShort(data.fees.received) : "—"}</p>
              <p className="mt-2 text-[11px] font-medium text-[#315b94]">{data.fees && data.fees.expected > 0 ? `${Math.round((data.fees.received / data.fees.expected) * 100)}% of target` : "No collection data yet"}</p>
            </Link>
          </section>

          <section className="grid gap-4 xl:grid-cols-2">
            <div className="min-h-[205px] rounded-[14px] border border-[#e5e9f0] bg-white p-4">
              <h2 className="text-[17px] font-bold text-[#17243b]">Attendance overview</h2>
              <p className="mt-1 text-[11px] text-[#718096]">Today’s register across all classes</p>
              <p className="mt-4 text-[23px] font-bold text-[#2e7d62]">{attendancePct === null ? "Not recorded" : `${attendancePct}%  Present`}</p>
              <div className="mt-3 flex h-[12px] overflow-hidden rounded-full bg-[#e8f4ee]" aria-label="Attendance distribution">
                {marked > 0 ? <>
                  <span className="bg-[#2e7d62]" style={{ width: `${(data.totals.present / marked) * 100}%` }} />
                  <span className="bg-[#d8b34c]" style={{ width: `${(data.totals.late / marked) * 100}%` }} />
                  <span className="bg-[#c96a63]" style={{ width: `${(data.totals.absent / marked) * 100}%` }} />
                </> : null}
              </div>
              <p className="mt-3 text-[11px] text-[#718096]">{data.totals.present.toLocaleString()} present · {data.totals.absent.toLocaleString()} absent · {data.totals.late.toLocaleString()} late</p>
              {isSchoolDay && unmarked.length > 0 && (
                <div className="mt-4 border-t border-[#e5e9f0] pt-3">
                  <p className="text-[10px] font-bold text-[#b94a48]">REGISTERS NOT TAKEN</p>
                  <p className="mt-1 text-[11px] text-[#718096]">{unmarked.map((item) => item.name).join(" · ")}</p>
                </div>
              )}
            </div>

            <div className="min-h-[205px] rounded-[14px] border border-[#e5e9f0] bg-white p-4">
              <h2 className="mb-3 text-[10px] font-bold tracking-wide text-[#718096]">QUICK ACTIONS</h2>
              <div className="divide-y divide-[#e5e9f0]">
                <Link href="/students" className="flex items-center gap-3 py-3 text-[13px] font-semibold text-[#14284b] hover:text-[#9a7920]"><span className="text-[16px]">＋</span>Add new student <span className="ml-auto">→</span></Link>
                <Link href="/attendance" className="flex items-center gap-3 py-3 text-[13px] font-semibold text-[#14284b] hover:text-[#9a7920]"><span className="text-[16px]">◷</span>Take attendance <span className="ml-auto">→</span></Link>
                <Link href="/results" className="flex items-center gap-3 py-3 text-[13px] font-semibold text-[#14284b] hover:text-[#9a7920]"><span className="text-[16px]">▤</span>Enter examination scores <span className="ml-auto">→</span></Link>
                <Link href="/fees" className="flex items-center gap-3 py-3 text-[13px] font-semibold text-[#14284b] hover:text-[#9a7920]"><span className="text-[16px]">₦</span>Record a payment <span className="ml-auto">→</span></Link>
              </div>
            </div>
          </section>

          {data.recent.length > 0 && (
            <section className="rounded-[14px] border border-[#e5e9f0] bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[15px] font-bold text-[#17243b]">Recent payments</h2>
                <Link href="/fees" className="text-xs font-semibold text-[#315b94]">View all →</Link>
              </div>
              <ul className="divide-y divide-[#e5e9f0]">
                {data.recent.map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-3 py-2.5 text-[12px]">
                    <span className="min-w-0 truncate text-[#34445d]">{payment.student}{payment.class_name ? ` · ${payment.class_name}` : ""}</span>
                    <span className="shrink-0 font-bold text-[#14284b]">{nairaShort(payment.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>
      )}

      {isTeacher && (
        <section className={`${card} space-y-3`}>
          <h2 className="text-base font-semibold">Your classes</h2>
          {data.classes.length === 0 ? (
            <p className="text-sm text-neutral-500">
              You aren&apos;t the form teacher of a class yet. Your admin can assign you under Setup.
            </p>
          ) : (
            <ul className="space-y-2">
              {data.classes.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{c.name}</span>
                    <span className="text-sm text-neutral-500">{c.total} {c.total === 1 ? "student" : "students"}</span>
                  </span>
                  {c.marked > 0 ? (
                    <span className={`${badge} bg-green-50 text-green-700`}>Register taken</span>
                  ) : (
                    <Link href={`/attendance?class=${c.id}`} className={btnSecondary}>
                      Take register
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {isParent && (
        <>
          {data.children.length === 0 ? (
            <div className={`${card} text-sm text-neutral-600`}>
              No child is linked to your account yet. Please ask the school office to link your children.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2" aria-label="Your children">
                {data.children.map((k) => (
                  <Link
                    key={k.id}
                    href={`/dashboard?child=${k.id}`}
                    aria-current={k.id === data.kid?.id ? "true" : undefined}
                    className={`rounded-full border px-3.5 py-2 text-sm font-medium ${k.id === data.kid?.id ? "border-brand-700 bg-brand-50 text-brand-700" : "border-neutral-200 bg-white text-neutral-700"}`}
                  >
                    {k.full_name}
                    {k.class_name ? ` · ${k.class_name}` : ""}
                  </Link>
                ))}
              </div>

              {data.kid?.fee ? (
                <section className={`${hero} space-y-3`} aria-label="Fees">
                  <p className="text-sm font-medium text-white/85">Fees balance · {data.term?.term}</p>
                  <p className="text-4xl font-semibold leading-tight">{nairaClean(Math.max(data.kid.fee.balance, 0))}</p>
                  <Progress onDark percent={(data.kid.fee.paid / data.kid.fee.net) * 100} label="Fees paid" />
                  <p className="text-xs leading-5 text-white/85">
                    {nairaClean(data.kid.fee.paid)} paid of {nairaClean(data.kid.fee.net)}
                    {next ? ` · ${next}` : data.kid.fee.balance <= 0.004 ? " · Fully paid" : ""}
                  </p>
                  <Link href={`/fees/student/${data.kid.id}`} className="block rounded-md bg-accent py-3 text-center text-sm font-semibold text-brand-700 hover:brightness-95">
                    {data.kid.fee.balance > 0.004 ? "Pay online" : "View receipts"}
                  </Link>
                </section>
              ) : (
                <section className={`${hero} space-y-1`}>
                  <p className="text-sm font-medium text-white/85">Fees</p>
                  <p className="text-lg font-semibold">No fees set for this term yet</p>
                </section>
              )}

              <section className="grid grid-cols-2 gap-3">
                <div className={`${tile} space-y-1`}>
                  <p className="text-xs text-neutral-500">Attendance today</p>
                  <p
                    className={`text-base font-semibold capitalize ${data.kid?.today === "present" ? "text-green-700" : data.kid?.today === "absent" ? "text-red-700" : data.kid?.today === "late" ? "text-amber-700" : "text-neutral-600"}`}
                  >
                    {data.kid?.today ?? "Not marked yet"}
                  </p>
                  {sel && (
                    <p className="text-xs text-neutral-500">
                      30 days: {sel.present} present · {sel.absent} absent · {sel.late} late
                    </p>
                  )}
                </div>
                <Link href="/results" className={`${tile} space-y-1`}>
                  <p className="text-xs text-neutral-500">Results</p>
                  <p className={`text-base font-semibold ${data.kid?.resultsReady ? "text-brand-700" : "text-neutral-600"}`}>{data.kid?.resultsReady ? "Ready to view" : "Not ready yet"}</p>
                </Link>
              </section>
            </>
          )}

          <section className={`${card} space-y-3`}>
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-semibold">Latest alerts</h2>
              <Link href="/notifications" className="text-xs font-medium text-brand-700 underline">
                See all
              </Link>
            </div>
            {data.alerts.length === 0 ? (
              <p className="text-sm text-neutral-500">No alerts yet.</p>
            ) : (
              <ul className="space-y-3">
                {data.alerts.map((a) => (
                  <li key={a.id}>
                    <p className="text-sm font-medium">{a.title}</p>
                    <p className="text-xs text-neutral-500">{a.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}

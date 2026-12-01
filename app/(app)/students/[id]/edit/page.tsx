import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { todayIso, UUID_RE } from "@/lib/form";
import { card } from "@/lib/ui";
import StudentForm from "../../StudentForm";
import { updateStudent } from "../../actions";

export default async function EditStudentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("proprietor", "admin");
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const { student, classes } = await withTenant(user.schoolId, async (c) => {
    const s = await c.query(
      `select id, admission_no, full_name, gender, to_char(date_of_birth, 'YYYY-MM-DD') as date_of_birth,
              class_id, status
       from students where id = $1`,
      [id]
    );
    const cl = await c.query<{ id: string; name: string }>("select id, name from classes order by name");
    return { student: s.rows[0], classes: cl.rows };
  });
  if (!student) notFound();

  return (
    <>
      <h1 className="text-xl font-semibold">Edit student</h1>
      <div className={card}>
        <StudentForm action={updateStudent} classes={classes} initial={student} submitLabel="Save changes" showStatus maxDob={todayIso()} />
      </div>
    </>
  );
}

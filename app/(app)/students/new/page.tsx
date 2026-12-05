import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { todayIso } from "@/lib/form";
import StudentForm from "../StudentForm";
import { createStudent } from "../actions";

export default async function NewStudentPage() {
  const user = await requireUser("proprietor", "admin");
  const classes = await withTenant(user.schoolId, async (c) =>
    (await c.query<{ id: string; name: string }>("select id, name from classes order by name")).rows
  );

  return (
    <>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#b18a28]">School operations</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#14284b]">Add student / enrolment</h1>
        <p className="mt-1 text-sm text-[#718096]">Complete the student details and academic placement below.</p>
      </div>
      <StudentForm action={createStudent} classes={classes} submitLabel="Add student" maxDob={todayIso()} />
    </>
  );
}

import { requireUser } from "@/lib/session";
import { withTenant } from "@/lib/db";
import { card } from "@/lib/ui";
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
      <h1 className="text-2xl font-semibold tracking-tight">Add student</h1>
      <div className={card}>
        <StudentForm action={createStudent} classes={classes} submitLabel="Add student" maxDob={todayIso()} />
      </div>
    </>
  );
}

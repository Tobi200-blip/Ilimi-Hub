import Link from "next/link";
import { requireUser } from "@/lib/session";
import ActionForm from "@/components/ActionForm";
import { btnPrimary, btnSecondary, card, input, label } from "@/lib/ui";
import { importStudents } from "../actions";

export default async function ImportStudentsPage() {
  await requireUser("proprietor", "admin");

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Import students</h1>

      <div className={`${card} space-y-2 text-sm`}>
        <p>
          Upload a CSV file (save your Excel sheet as <em>CSV</em>) or paste the rows below. The first row must be headings:
        </p>
        <pre className="overflow-x-auto rounded-lg bg-neutral-100 p-3 text-xs">
{`admission_no,full_name,gender,date_of_birth,class
ADM001,Ada Obi,female,14/03/2014,JSS 1A
ADM002,Tunde Bello,male,02/11/2013,JSS 1B`}
        </pre>
        <ul className="list-disc space-y-1 pl-5 text-neutral-600">
          <li>
            <strong>admission_no</strong> and <strong>full_name</strong> are required. The rest are optional.
          </li>
          <li>Classes must already exist under Setup, spelled the same way.</li>
          <li>If any row has a problem, nothing is imported, so you can fix the list and try again.</li>
        </ul>
      </div>

      <div className={card}>
        <ActionForm action={importStudents} resetOnSuccess className="space-y-4">
          <label className={label}>
            CSV file
            <input type="file" name="file" accept=".csv,text/csv" className={`${input} mt-1`} />
          </label>
          <label className={label}>
            …or paste rows here
            <textarea name="csv" rows={6} className={`${input} mt-1 font-mono text-sm`} />
          </label>
          <div className="flex gap-2">
            <button className={btnPrimary}>Import</button>
            <Link href="/students" className={btnSecondary}>
              Back to students
            </Link>
          </div>
        </ActionForm>
      </div>
    </>
  );
}

import Link from "next/link";
import { requireUser } from "@/lib/session";
import ActionForm from "@/components/ActionForm";
import { addStaff } from "../actions";
import { btnPrimary, btnSecondary, card, input, label } from "@/lib/ui";

export default async function NewStaffPage() {
  const user = await requireUser("proprietor", "admin");
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#b18a28]">School operations</p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#14284b]">Add staff member</h1>
          <p className="mt-1 text-sm text-[#718096]">Create a staff record and optionally set up their sign-in.</p>
        </div>
        <Link href="/staff" className={btnSecondary}>Back to staff</Link>
      </div>

      <ActionForm action={addStaff} resetOnSuccess className="space-y-5">
        <section className={`${card} space-y-4 border-[#e5e9f0] p-5`}>
          <div>
            <h2 className="font-semibold text-[#14284b]">Personal information</h2>
            <p className="mt-1 text-xs text-[#718096]">Basic details for the staff record.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Full name <span className="text-red-600">*</span>
              <input name="full_name" required maxLength={120} autoComplete="name" className={`${input} mt-1`} placeholder="Enter full name" />
            </label>
            <label className={label}>Phone number
              <input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0801 234 5678" className={`${input} mt-1`} />
            </label>
            <label className={label}>Email address
              <input name="email" type="email" autoComplete="email" placeholder="name@school.com" className={`${input} mt-1`} />
              <span className="mt-1 block text-xs font-normal text-[#718096]">Adding an email creates their login and a temporary password.</span>
            </label>
            <label className={label}>Staff number
              <input name="staff_no" maxLength={40} className={`${input} mt-1`} placeholder="e.g. OWX-001" />
            </label>
          </div>
        </section>

        <section className={`${card} space-y-4 border-[#e5e9f0] p-5`}>
          <div>
            <h2 className="font-semibold text-[#14284b]">Role and position</h2>
            <p className="mt-1 text-xs text-[#718096]">Set the staff member's access level and job title.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>System role <span className="text-red-600">*</span>
              <select name="role" defaultValue="teacher" className={`${input} mt-1`}>
                <option value="teacher">Teacher</option>
                {user.role === "proprietor" && <option value="admin">Administrator</option>}
              </select>
            </label>
            <label className={label}>Position / job title
              <input name="position" maxLength={80} placeholder="e.g. Mathematics teacher" className={`${input} mt-1`} />
            </label>
          </div>
          {user.role === "admin" && <p className="rounded-lg bg-[#f6f5f0] p-3 text-xs text-[#718096]">Administrator accounts can only be created by the school proprietor.</p>}
        </section>

        <section className={`${card} space-y-2 border-[#e5e9f0] p-5`}>
          <h2 className="font-semibold text-[#14284b]">Account setup</h2>
          <p className="text-sm text-[#718096]">If an email address is provided, OmoweX creates a sign-in account and displays a temporary password once. Share it privately; the staff member must change it at first sign-in.</p>
        </section>
        <div className="flex flex-wrap gap-2">
          <button className={btnPrimary}>Save staff member</button>
          <Link href="/staff" className={btnSecondary}>Cancel</Link>
        </div>
      </ActionForm>
    </>
  );
}

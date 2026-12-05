"use client";
import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { MIN_DOB, type FormState } from "@/lib/form";
import { btnPrimary, btnSecondary, input, label } from "@/lib/ui";

type Initial = {
  id?: string;
  admission_no?: string;
  full_name?: string;
  gender?: string | null;
  date_of_birth?: string | null;
  class_id?: string | null;
  status?: string;
};

export default function StudentForm({
  action, classes, initial = {}, submitLabel, showStatus, maxDob,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  classes: { id: string; name: string }[];
  initial?: Initial;
  submitLabel: string;
  showStatus?: boolean;
  maxDob: string;
}) {
  return (
    <ActionForm action={action} className="space-y-5">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}

      <section className="rounded-xl border border-[#e5e9f0] bg-white p-5 shadow-sm">
        <div className="mb-4">
          <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#b18a28]">01 / Student information</p>
          <h2 className="mt-1 text-base font-semibold text-[#14284b]">Student details</h2>
          <p className="mt-1 text-sm text-[#718096]">Enter the student's identity and personal information.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Admission number <span className="text-red-600">*</span>
            <input name="admission_no" maxLength={40} defaultValue={initial.admission_no} placeholder="Leave blank to generate automatically" className={`${input} mt-1`} />
            {!initial.id && <span className="mt-1 block text-xs font-normal text-neutral-500">Leave blank and OmoweX will generate the next number using your school format.</span>}
          </label>
          <label className={label}>Full name <span className="text-red-600">*</span>
            <input name="full_name" required maxLength={120} defaultValue={initial.full_name} placeholder="Enter student's full name" className={`${input} mt-1`} />
          </label>
          <label className={label}>Gender
            <select name="gender" defaultValue={initial.gender ?? ""} className={`${input} mt-1`}>
              <option value="">Not set</option><option value="male">Male</option><option value="female">Female</option>
            </select>
          </label>
          <label className={label}>Date of birth
            <input type="date" name="date_of_birth" min={MIN_DOB} max={maxDob} defaultValue={initial.date_of_birth ?? ""} className={`${input} mt-1`} />
          </label>
        </div>
        {showStatus && (
          <label className={`${label} mt-4`}>Student status
            <select name="status" defaultValue={initial.status ?? "active"} className={`${input} mt-1`}>
              <option value="active">Active</option><option value="suspended">Suspended</option><option value="withdrawn">Withdrawn</option><option value="graduated">Graduated</option>
            </select>
          </label>
        )}
      </section>

      <section className="rounded-xl border border-[#e5e9f0] bg-white p-5 shadow-sm">
        <div className="mb-4">
          <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#b18a28]">02 / Academic placement</p>
          <h2 className="mt-1 text-base font-semibold text-[#14284b]">Class allocation</h2>
          <p className="mt-1 text-sm text-[#718096]">Choose the class for the student's current enrolment.</p>
        </div>
        <label className={label}>Class
          <select name="class_id" defaultValue={initial.class_id ?? ""} className={`${input} mt-1`}>
            <option value="">No class yet</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <p className="mt-2 text-xs text-[#718096]">If a current academic term is active, the student will be enrolled in the selected class for that term.</p>
      </section>

      <section className="rounded-xl border border-[#e5e9f0] bg-white p-5 shadow-sm">
        <div className="mb-2">
          <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#b18a28]">03 / Parent or guardian</p>
          <h2 className="mt-1 text-base font-semibold text-[#14284b]">Guardian contact details</h2>
        </div>
        <p className="text-sm leading-6 text-[#718096]">Guardian records are linked to the student after the student profile is created. Open the student's profile to add a parent or guardian, their relationship and phone number. This keeps guardian contact records connected to the existing parent portal and notification workflow.</p>
      </section>

      <div className="flex flex-wrap gap-2">
        <button className={btnPrimary}>{submitLabel}</button>
        <Link href="/students" className={btnSecondary}>Cancel</Link>
      </div>
    </ActionForm>
  );
}

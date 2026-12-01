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
  action,
  classes,
  initial = {},
  submitLabel,
  showStatus,
  maxDob,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  classes: { id: string; name: string }[];
  initial?: Initial;
  submitLabel: string;
  showStatus?: boolean;
  maxDob: string; // today, so future dates can't be picked
}) {
  return (
    <ActionForm action={action} className="space-y-4">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}

      <label className={label}>
        Admission number
        <input name="admission_no" required maxLength={40} defaultValue={initial.admission_no} className={`${input} mt-1`} />
      </label>
      <label className={label}>
        Full name
        <input name="full_name" required maxLength={120} defaultValue={initial.full_name} className={`${input} mt-1`} />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Gender
          <select name="gender" defaultValue={initial.gender ?? ""} className={`${input} mt-1`}>
            <option value="">Not set</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </label>
        <label className={label}>
          Date of birth
          <input type="date" name="date_of_birth" min={MIN_DOB} max={maxDob} defaultValue={initial.date_of_birth ?? ""} className={`${input} mt-1`} />
        </label>
      </div>

      <label className={label}>
        Class
        <select name="class_id" defaultValue={initial.class_id ?? ""} className={`${input} mt-1`}>
          <option value="">No class yet</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>

      {showStatus && (
        <label className={label}>
          Status
          <select name="status" defaultValue={initial.status ?? "active"} className={`${input} mt-1`}>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="withdrawn">Withdrawn</option>
            <option value="graduated">Graduated</option>
          </select>
        </label>
      )}

      <div className="flex gap-2">
        <button className={btnPrimary}>{submitLabel}</button>
        <Link href="/students" className={btnSecondary}>
          Cancel
        </Link>
      </div>
    </ActionForm>
  );
}

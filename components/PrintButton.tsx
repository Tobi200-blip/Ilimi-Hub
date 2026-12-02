"use client";
import { btnSecondary } from "@/lib/ui";

export default function PrintButton() {
  return (
    <button type="button" className={btnSecondary} onClick={() => window.print()}>
      Print or save as PDF
    </button>
  );
}

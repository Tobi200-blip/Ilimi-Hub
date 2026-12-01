// TEMPORARY: proves tenant isolation (RLS) works. Delete before going live.
import { NextResponse } from "next/server";
import { pool, withTenant } from "@/lib/db";

export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("school") ?? "school-a";

  const { rows } = await pool.query("select id, name from schools where slug = $1", [slug]);
  const school = rows[0];
  if (!school) return NextResponse.json({ error: "school not found" }, { status: 404 });

  const students = await withTenant(school.id, async (c) =>
    (await c.query("select admission_no, full_name from students")).rows
  );

  // No tenant set, so RLS should hide every row.
  const leak = await pool.query("select count(*)::int as n from students");

  return NextResponse.json({
    school: school.name,
    students,
    withoutTenant: leak.rows[0].n,
  });
}

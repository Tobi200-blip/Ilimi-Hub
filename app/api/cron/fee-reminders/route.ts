import { timingSafeEqual } from "node:crypto";
import { remindAllSchools } from "@/lib/reminders";

export const runtime = "nodejs";
export const maxDuration = 60;

// Vercel Cron calls this daily (see vercel.json) and sends "Authorization: Bearer <CRON_SECRET>".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    return Response.json(await remindAllSchools());
  } catch (e) {
    console.error("fee reminder job failed", e);
    return new Response("error", { status: 500 });
  }
}

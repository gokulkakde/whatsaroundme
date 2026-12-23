import { db } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute(
      sql`select a."passCode",a.seats,a."testPayment",p.transfer_status from actions a cross join payments p limit 0`,
    );
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}

import { command, feed, Problem } from "@/features/service";
import { discover } from "@/features/search";
import { after } from "next/server";
import { pool } from "@/db";
import { ZodError } from "zod";
async function respond(fn: () => Promise<unknown>) {
  const started = Date.now();
  let failed = 0;
  after(async () => {
    try {
      await pool.query(
        "insert into metrics(key,requests,errors,elapsed) values(current_date::text,1,$1,$2) on conflict(key) do update set requests=metrics.requests+1,errors=metrics.errors+excluded.errors,elapsed=metrics.elapsed+excluded.elapsed",
        [failed, Date.now() - started],
      );
    } catch {
      /* Health checks must also work during outages. */
    }
  });
  const requestId = crypto.randomUUID();
  try {
    return Response.json(
      { success: true, data: (await fn()) ?? null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    const error =
      e instanceof Problem
        ? e
        : e instanceof ZodError
          ? new Problem(
              e.issues[0]?.path.length
                ? "Check your " + e.issues[0].path.join(".") + " field."
                : "Invalid or missing request data.",
            )
          : new Problem("Unable to process request. Please retry.", 500);
    if (error.status >= 500) failed = 1;
    if (error.status === 500)
      console.error(
        "Request failed",
        requestId,
        e instanceof Error ? e.name : "Unknown",
      );
    return Response.json(
      {
        success: false,
        message: error.message,
        requestId,
        fields: e instanceof ZodError ? e.flatten().fieldErrors : undefined,
      },
      { status: error.status },
    );
  }
}
export function GET() {
  return respond(() => feed());
}
export function POST(req: Request) {
  return respond(async () => {
    if (
      !req.headers.get("content-type")?.startsWith("application/json") ||
      req.headers.get("sec-fetch-site") === "cross-site"
    )
      throw new Problem("Invalid request.", 403);
    if (Number(req.headers.get("content-length")) > 65536)
      throw new Problem("Request too large.", 413);
    const payload = await req.json().catch(() => null);
    if (payload?.op === "browse") return discover(payload);
    if (payload?.op === "context")
      return feed(
        true,
        Number.isSafeInteger(payload.id) &&
          payload.id > 0 &&
          payload.id <= 2147483647
          ? payload.id
          : 0,
      );
    const result = await command(payload);
    if (["cancel", "leave"].includes(payload.op))
      after(async () => {
        const { refundNext } = await import("@/features/payments");
        try {
          await refundNext();
        } catch {
          console.error("Refund requires reconciliation");
        }
      });
    if (
      payload.op !== "pushStatus" &&
      (process.env.SMTP_URL || process.env.VAPID_PRIVATE_KEY)
    )
      after(async () => {
        try {
          const { deliver } = await import("@/features/delivery");
          await deliver();
        } catch {
          console.error("Alert dispatch unavailable");
        }
      });
    return result;
  });
}

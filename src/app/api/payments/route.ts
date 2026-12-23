import { after } from "next/server";
import { z } from "zod";
import { current, throttle, Problem } from "@/features/service";
import {
  startOrder,
  verify,
  CheckoutError,
  reconcile,
  refundNext,
} from "@/features/payments";
const order = z.string().regex(/^order_[A-Za-z0-9]+$/);
const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("create"), event: z.number().int().positive() }),
  z.object({ op: z.literal("status"), order }),
  z.object({
    op: z.literal("verify"),
    razorpay_order_id: order,
    razorpay_payment_id: z.string().regex(/^pay_[A-Za-z0-9]+$/),
    razorpay_signature: z.string().max(128),
  }),
]);
export async function POST(req: Request) {
  try {
    if (
      !req.headers.get("content-type")?.startsWith("application/json") ||
      req.headers.get("sec-fetch-site") === "cross-site"
    )
      return Response.json({ message: "Invalid request." }, { status: 403 });
    const u = await current();
    if (!u)
      return Response.json({ message: "Please sign in." }, { status: 401 });
    const b = schema.safeParse(await req.json().catch(() => null));
    if (!b.success)
      return Response.json(
        { message: "Invalid checkout data." },
        { status: 400 },
      );
    const d = b.data;
    await throttle(
      "checkout:" + d.op + ":" + u.id,
      d.op === "create" ? 20 : 80,
    );
    if (d.op === "create")
      return Response.json(await startOrder(u.id, d.event));
    const state =
      d.op === "verify"
        ? await verify(
            u.id,
            d.razorpay_order_id,
            d.razorpay_payment_id,
            d.razorpay_signature,
          )
        : await reconcile(d.order, undefined, u.id);
    if (state === "refund_due")
      after(async () => {
        await refundNext();
      });
    return Response.json({ state });
  } catch (e) {
    if (e instanceof Problem || e instanceof CheckoutError)
      return Response.json(
        { message: e.message },
        { status: e instanceof Problem ? e.status : 409 },
      );
    console.error(
      "Payment API unavailable",
      e instanceof Error ? e.name : "unknown",
    );
    return Response.json(
      {
        message:
          "Payment status unavailable. Check My Activity before retrying.",
      },
      { status: 503 },
    );
  }
}

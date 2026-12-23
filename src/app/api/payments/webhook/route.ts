import { after } from "next/server";
import { handleWebhook, CheckoutError, refundNext } from "@/features/payments";
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length")) > 524288)
    return new Response(null, { status: 413 });
  try {
    await handleWebhook(
      Buffer.from(await req.arrayBuffer()),
      req.headers.get("x-razorpay-signature") || "",
    );
    after(async () => {
      await refundNext();
    });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json(
      { ok: false },
      { status: e instanceof CheckoutError ? 400 : 503 },
    );
  }
}

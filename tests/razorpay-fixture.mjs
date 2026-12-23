// Loaded only in the test child server. No gateway requests leave this process.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
const original = globalThis.fetch;
const db = new Map();
globalThis.fetch = async (input, options) => {
  const url = new URL(input.url ?? input);
  if (url.hostname !== "api.razorpay.com") return original(input, options);
  const request = new Request(input, options);
  const path = url.pathname.slice(4);
  const parts = path.split("/");
  if (path === "orders") {
    const order = await request.json();
    assert.equal(order.currency, "INR");
    assert.equal(order.amount, 50000);
    assert.deepEqual(order.transfers, [
      {
        account: "acc_OrganizerFixture",
        amount: 47500,
        currency: "INR",
        on_hold: false,
      },
    ]);
    const id = "order_" + randomBytes(7).toString("hex");
    const payment = {
      id: id.replace("order_", "pay_"),
      order_id: id,
      amount: order.amount,
      currency: "INR",
      status: "captured",
      captured: true,
      amount_refunded: 0,
    };
    db.set(id, payment);
    db.set(payment.id, payment);
    return Response.json({ id, ...order });
  }
  const p = db.get(parts[1]);
  if (!p) return Response.json({}, { status: 404 });
  if (parts[2] === "transfers")
    return Response.json({
      items: [
        {
          id: "trf_test",
          recipient: "acc_OrganizerFixture",
          amount: 47500,
          currency: "INR",
          status: "processed",
        },
      ],
    });
  if (parts[2] === "refund") {
    assert.deepEqual(await request.json(), {
      amount: 50000,
      reverse_all: true,
    });
    assert.equal(p.status, "captured");
    p.amount_refunded = 50000;
    p.status = "refunded";
    return Response.json({
      payment_id: p.id,
      id: "rfnd_Fixture" + p.id.slice(4),
      amount: p.amount,
      status: "processed",
    });
  }
  if (parts[0] === "orders") return Response.json({ items: [p] });
  if (parts[1].startsWith("pay_wrong"))
    return Response.json({ ...p, amount: 1 });
  return Response.json(p);
};

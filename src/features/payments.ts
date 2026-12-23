import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../db";

export class CheckoutError extends Error {}
export function gateway() {
  const key = process.env.RAZORPAY_KEY_ID || "",
    secret = process.env.RAZORPAY_KEY_SECRET,
    webhook = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (
    !/^rzp_(test|live)_[a-zA-Z0-9]+$/.test(key) ||
    !secret ||
    !webhook ||
    webhook === secret
  )
    return null;
  const mode = key.startsWith("rzp_live_") ? "live" : "test";
  if (mode === "live" && process.env.RAZORPAY_LIVE !== "enabled") return null;
  return { key, secret, webhook, mode };
}
export function destination(owner: number | null) {
  if (!owner || !gateway()) return null;
  try {
    const id = JSON.parse(process.env.RAZORPAY_ROUTE_ACCOUNTS || "{}")[owner];
    return typeof id === "string" && /^acc_[A-Za-z0-9]+$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
function config() {
  const g = gateway();
  if (!g) throw new CheckoutError("Online payments are unavailable.");
  return g;
}
export function signed(body: string | Buffer, signature: string, key: string) {
  return (
    /^[a-f0-9]{64}$/i.test(signature) &&
    timingSafeEqual(
      createHmac("sha256", key).update(body).digest(),
      Buffer.from(signature, "hex"),
    )
  );
}
async function api(path: string, body?: object) {
  const g = config();
  const r = await fetch("https://api.razorpay.com/v1/" + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      Authorization:
        "Basic " + Buffer.from(g.key + ":" + g.secret).toString("base64"),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw Error("Razorpay HTTP " + r.status);
  return r.json();
}
async function locked<T>(id: number, fn: (c: PoolClient) => Promise<T>) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("select id from events where id=$1 for update", [id]);
    const value = await fn(c);
    await c.query("commit");
    return value;
  } catch (error) {
    await c.query("rollback");
    throw error;
  } finally {
    c.release();
  }
}
export async function startOrder(uid: number, event: number) {
  const g = config();
  return locked(event, async (c) => {
    const [e] = (
      await c.query(
        `select e.*,a.party,least(e.start,coalesce(e.deadline,e.start),now()+interval '10 minutes') expiry
 from events e join actions a on a.event=e.id join users u on u.id=e.owner join categories k on k.name=e.category
 where e.id=$1 and a.uid=$2 and a.kind='pending' and e.price>0 and e.status='published' and not u.suspended and k.enabled
 and least(e.start,coalesce(e.deadline,e.start))>now()`,
        [event, uid],
      )
    ).rows;
    const account = destination(e?.owner);
    if (!e || !account)
      throw new CheckoutError("This booking cannot accept payments right now.");
    const amount = e.price * e.party * 100,
      commission = amount / 20;
    const [prior] = (
      await c.query(
        "select * from payments where uid=$1 and event=$2 and state='created' for update",
        [uid, event],
      )
    ).rows;
    const checkout = (id: string, expires: Date) => ({
      key: g.key,
      order_id: id,
      amount,
      currency: "INR",
      expires,
      description: e.title,
      mode: g.mode,
    });
    if (prior && +prior.expires > Date.now()) {
      if (
        prior.mode !== g.mode ||
        prior.account !== account ||
        prior.amount !== amount
      )
        throw new CheckoutError(
          "Booking details changed. Withdraw the request and retry.",
        );
      return checkout(prior.order_id, prior.expires);
    }
    const count = (
      await c.query(
        `select coalesce(sum(party),0)::int n from actions where event=$1 and (kind='join' or (kind='pending' and uid<>$2 and "holdUntil">now()))`,
        [event, uid],
      )
    ).rows[0].n;
    if (count + e.party > e.capacity)
      throw new CheckoutError("No seats available. Please try again later.");
    if (prior)
      await c.query("update payments set state='expired' where order_id=$1", [
        prior.order_id,
      ]);
    const order = await api("orders", {
      amount,
      currency: "INR",
      receipt: randomUUID(),
      partial_payment: false,
      transfers: [
        {
          account,
          amount: amount - commission,
          currency: "INR",
          on_hold: false,
        },
      ],
    });
    if (
      !/^order_[a-zA-Z0-9]+$/.test(order.id) ||
      order.amount !== amount ||
      order.currency !== "INR"
    )
      throw Error("Unexpected order");
    await c.query(
      "insert into payments(order_id,uid,event,amount,commission,account,party,state,expires,mode) values($1,$2,$3,$4,$5,$6,$7,'created',$8,$9)",
      [
        order.id,
        uid,
        event,
        amount,
        commission,
        account,
        e.party,
        e.expiry,
        g.mode,
      ],
    );
    await c.query(
      "update actions set \"holdUntil\"=$3 where uid=$1 and event=$2 and kind='pending'",
      [uid, event, e.expiry],
    );
    return checkout(order.id, e.expiry);
  });
}
async function getOrder(id: string, uid?: number) {
  const [o] = (
    await pool.query("select * from payments where order_id=$1 and mode=$2", [
      id,
      config().mode,
    ])
  ).rows;
  if (!o || (uid !== undefined && o.uid !== uid))
    throw new CheckoutError("Unknown payment order.");
  return o;
}
export async function verify(
  uid: number,
  order: string,
  payment: string,
  signature: string,
) {
  const o = await getOrder(order, uid);
  if (!signed(o.order_id + "|" + payment, signature, config().secret))
    throw new CheckoutError("Payment signature did not match.");
  return reconcile(order, payment);
}
export async function reconcile(order: string, payment?: string, uid?: number) {
  const original = await getOrder(order, uid);
  const id = payment || original.payment_id;
  if (id && !/^pay_[a-zA-Z0-9]+$/.test(id))
    throw new CheckoutError("Invalid payment ID.");
  const p = id
    ? await api("payments/" + id)
    : (await api("orders/" + order + "/payments")).items.find(
        (x: { status: string }) => ["captured", "refunded"].includes(x.status),
      );
  if (
    p &&
    (p.order_id !== order ||
      (id && p.id !== id) ||
      !/^pay_[a-zA-Z0-9]+$/.test(p.id) ||
      p.amount !== original.amount ||
      p.currency !== "INR")
  )
    throw new CheckoutError("Payment details did not match.");
  return locked(original.event, async (c) => {
    const [o] = (
      await c.query("select * from payments where order_id=$1 for update", [
        order,
      ])
    ).rows;
    await c.query("update payments set checked=now() where order_id=$1", [
      order,
    ]);
    if (!p || !["refunded", "captured"].includes(p.status)) {
      if (o.state === "created" && +o.expires <= Date.now()) {
        await c.query("update payments set state='expired' where order_id=$1", [
          order,
        ]);
        return "expired";
      }
      return o.state;
    }
    if (o.payment_id && o.payment_id !== p.id)
      throw new CheckoutError("Payment conflict.");
    async function mark(state: string, message: string) {
      await c.query(
        "update payments set state=$2,payment_id=$3 where order_id=$1",
        [order, state, p.id],
      );
      await c.query(
        "insert into messages(uid,event,body) select $1,id,title||' · '||$3::text from events where id=$2",
        [o.uid, o.event, message],
      );
      return state;
    }
    if (o.state === "refunded") return o.state;
    if (p.status === "refunded" || p.amount_refunded > 0) {
      if (p.amount_refunded !== o.amount || p.status !== "refunded") {
        if (["refunding", "review"].includes(o.state)) return o.state;
        return mark("review", "Partial refund needs review");
      }
      await c.query(
        `delete from actions where uid=$1 and event=$2 and kind='cancelled' and exists(select 1 from actions where "transactionId"=$3)`,
        [o.uid, o.event, p.id],
      );
      await c.query(
        `update actions set kind='cancelled',"passCode"=null where "transactionId"=$1 and kind='join'`,
        [p.id],
      );
      return mark("refunded", "Refunded · " + p.id);
    }
    if (!p.captured || !["created", "expired", "void"].includes(o.state))
      return o.state;
    const result =
      o.state === "created" &&
      +o.expires > Date.now() &&
      (await c.query(
        `
 update actions a set kind='join',"testPayment"=$7,"passCode"=$3,"transactionId"=$4,"holdUntil"=null,created=now()
 from events e join users u on u.id=e.owner join categories k on k.name=e.category
 where a.uid=$1 and a.event=$2 and a.kind='pending' and a.party=$5 and a."holdUntil">now()
 and e.id=a.event and e.status='published' and e.price*a.party*100=$6 and not u.suspended and k.enabled
 and least(e.start,coalesce(e.deadline,e.start))>now()
 and a.party+(select coalesce(sum(party),0) from actions where event=e.id and kind='join')<=e.capacity
 `,
        [
          o.uid,
          o.event,
          "LC-" + randomBytes(16).toString("hex").toUpperCase(),
          p.id,
          o.party,
          o.amount,
          o.mode === "test",
        ],
      ));
    if (result && result.rowCount)
      return mark("paid", "Payment confirmed · View your entry pass");
    return mark("refund_due", "Booking unavailable · Full refund requested");
  });
}
export async function refundNext() {
  const g = gateway();
  if (!g) return false;
  // Claim before network I/O. An ambiguous timeout stays in review, never automatically double-submit.
  const [o] = (
    await pool.query(
      `update payments set state='review',checked=now() where order_id=(select order_id from payments where state='refund_due' and mode=$1 order by created limit 1 for update skip locked) returning *`,
      [g.mode],
    )
  ).rows;
  if (!o) return false;
  const r = await api("payments/" + o.payment_id + "/refund", {
    amount: o.amount,
    reverse_all: true,
  });
  if (
    !r.id ||
    r.payment_id !== o.payment_id ||
    r.amount !== o.amount ||
    r.status === "failed"
  )
    throw Error("Refund needs review");
  await pool.query(
    "update payments set state=case when state='review' then 'refunding' else state end,refund_id=$2 where order_id=$1",
    [o.order_id, r.id],
  );
  return true;
}
async function checkTransfer(paymentId: string) {
  const [order] = (
    await pool.query("select * from payments where payment_id=$1 and mode=$2", [
      paymentId,
      config().mode,
    ])
  ).rows;
  if (!order) return;
  const transfers = await api("payments/" + paymentId + "/transfers");
  const entry = transfers.items.find(
    (x: { recipient: string; amount: number; currency: string }) =>
      x.recipient === order.account &&
      x.amount === order.amount - order.commission &&
      x.currency === "INR",
  );
  const state =
    entry?.status || (transfers.items.length ? "review" : "pending");
  await pool.query(
    "update payments set transfer_id=$2,transfer_status=$3,checked=now() where payment_id=$1",
    [paymentId, entry?.id || null, state],
  );
}
export async function handleWebhook(raw: Buffer, signature: string) {
  if (!signed(raw, signature, config().webhook))
    throw new CheckoutError("Invalid webhook.");
  const body = JSON.parse(raw.toString());
  const transfer = body.payload?.transfer?.entity;
  if (transfer && /^pay_[a-zA-Z0-9]+$/.test(transfer.source)) {
    await checkTransfer(transfer.source);
    return;
  }
  const entity = body.payload?.payment?.entity;
  const id = entity?.id || body.payload?.refund?.entity?.payment_id;
  if (!id || !/^pay_[a-zA-Z0-9]+$/.test(id)) return;
  const order =
    entity?.order_id ||
    (
      await pool.query("select order_id from payments where payment_id=$1", [
        id,
      ])
    ).rows[0]?.order_id;
  if (
    !order ||
    !(
      await pool.query("select 1 from payments where order_id=$1 and mode=$2", [
        order,
        config().mode,
      ])
    ).rowCount
  )
    return;
  if (body.event === "refund.failed") {
    await pool.query(
      "update payments set state='review' where order_id=$1 and state='refunding'",
      [order],
    );
    return;
  }
  await reconcile(order, id);
}
export async function sweep() {
  const g = config();
  const rows = await pool.query(
    `select order_id from payments where mode=$1 and (state in ('created','refunding','review') or (state in ('void','expired') and created>now()-interval '1 day')) order by checked nulls first limit 40`,
    [g.mode],
  );
  for (const o of rows.rows)
    try {
      await reconcile(o.order_id);
    } catch {
      console.error("Reconciliation required", o.order_id);
      process.exitCode = 1;
    }
  const transfers = await pool.query(
    "select payment_id from payments where mode=$1 and ((state='paid' and transfer_status in ('pending','created','processing')) or (state='refunded' and transfer_status<>'reversed' and created>now()-interval '30 days')) order by checked nulls first limit 40",
    [g.mode],
  );
  for (const p of transfers.rows)
    try {
      await checkTransfer(p.payment_id);
    } catch {
      console.error("Route transfer check failed", p.payment_id);
      process.exitCode = 1;
    }
  for (let i = 0; i < 40; i++) if (!(await refundNext())) break;
}

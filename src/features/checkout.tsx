import type { State } from "./local";
import { download } from "./management";
type Completion = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}
async function post(data: object) {
  const response = await fetch("/api/payments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(18000),
  });
  const result = await response.json();
  if (!response.ok)
    throw Error(result.message || "Cannot verify payment. Check My Activity.");
  return result;
}
async function load() {
  if (window.Razorpay) return;
  await new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    const timer = setTimeout(
      () => reject(Error("Checkout timed out. Please retry.")),
      15000,
    );
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    s.onerror = () => {
      clearTimeout(timer);
      reject(Error("Could not load Razorpay. Check your connection."));
    };
    document.head.appendChild(s);
  });
}
export async function pay(event: number, user: NonNullable<State["user"]>) {
  await load();
  if (!window.Razorpay) throw Error("Checkout is unavailable.");
  const order = await post({ op: "create", event });
  const timeout = Math.floor((Date.parse(order.expires) - Date.now()) / 1000);
  if (timeout <= 0) throw Error("Checkout expired. Please retry.");
  const result = await new Promise<Completion | null>((resolve) => {
    const checkout = new window.Razorpay!({
      key: order.key,
      order_id: order.order_id,
      amount: order.amount,
      currency: "INR",
      name: "Localo",
      description: order.description,
      timeout,
      prefill: { name: user.name, email: user.email },
      theme: { color: "#5636ca" },
      handler: (r: Completion) => resolve(r),
      modal: { ondismiss: () => resolve(null) },
    });
    checkout.open();
  });
  if (result && result.razorpay_order_id !== order.order_id)
    throw Error("Order mismatch. Check My Activity.");
  return result
    ? (await post({ ...result, op: "verify" })).state
    : await checkOrder(order.order_id);
}
export async function checkOrder(order: string): Promise<string> {
  return (await post({ op: "status", order })).state;
}
const money = (amount: number) =>
  "₹" + (amount / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 });
const labels: Record<string, string> = {
  paid: "Paid",
  created: "Pending",
  refund_due: "Refund requested",
  refunding: "Refund processing",
  refunded: "Refunded",
  review: "Needs review",
  expired: "Expired",
  void: "Cancelled",
};
export function Ledger({
  state,
  page,
  refresh,
}: {
  state: State;
  page: number;
  refresh: (order: string) => void;
}) {
  const entries = state.transactions?.filter((p) =>
    page === 3
      ? p.mine
      : page === 4
        ? p.managed
        : page === 5 && state.user?.admin,
  );
  if (!entries?.length) return null;
  const total = entries
    .filter((p) => p.state === "paid" && p.mode === "live")
    .reduce(
      (n, p) =>
        n +
        (page === 5
          ? p.commission
          : page === 4
            ? p.amount - p.commission
            : p.amount),
      0,
    );
  return (
    <details className="info">
      <summary>
        Payments · {entries.length} recent orders · {money(total)}{" "}
        {page === 5
          ? "live gross commission"
          : page === 4
            ? "live organizer share"
            : "live paid"}
      </summary>
      {entries.map((p) => (
        <div className="info" key={p.order_id}>
          <strong>
            {p.title} · {money(p.amount)} · {labels[p.state]}{" "}
            {p.mode === "test" ? "(test)" : ""}
          </strong>
          <p>
            {new Date(p.created).toLocaleDateString("en-IN")} · {p.order_id}{" "}
            {p.payment_id} {p.refund_id}
          </p>
          {page !== 3 && (
            <p>
              Organizer 95% · {money(p.amount - p.commission)} / Localo 5% ·{" "}
              {money(p.commission)} before fees · Route transfer{" "}
              {p.transfer_status} {p.transfer_id}
            </p>
          )}
          {page === 3 && p.state === "created" && (
            <button className="link" onClick={() => refresh(p.order_id)}>
              Check payment status
            </button>
          )}
          {p.payment_id && ["paid", "refunded"].includes(p.state) && (
            <button
              className="link"
              onClick={() =>
                download(
                  p.payment_id + ".txt",
                  [
                    "Localo · " + p.mode + " payment receipt",
                    p.title,
                    p.created,
                    labels[p.state],
                    money(p.amount),
                    p.order_id,
                    p.payment_id,
                    p.refund_id,
                  ]
                    .filter(Boolean)
                    .join("\n"),
                  "text/plain",
                )
              }
            >
              Download receipt
            </button>
          )}
        </div>
      ))}
    </details>
  );
}

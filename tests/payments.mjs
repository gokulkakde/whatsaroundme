import "dotenv/config";
import { spawn } from "node:child_process";
import { randomUUID, createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import pg from "pg";
import { launchBrowser } from "./launch.mjs";
import QRCode from "qrcode";
import sharp from "sharp";
import decode from "jsqr";

if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw Error("Local test database required");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const url = "http://localhost:3035";
const secret = randomUUID(),
  webhook = randomUUID();
const mac = (s, k) => createHmac("sha256", k).update(s).digest("hex");
const email = randomUUID() + "@example.org";
const organizer = randomUUID() + "@example.org";
const browser = await launchBrowser();
let child;
try {
  const owner = (
    await db.query(
      "insert into users(name,email,hash,area) values('Local host',$1,'fixture','Nagpur') returning id",
      [organizer],
    )
  ).rows[0].id;
  const event = (
    await db.query(
      `insert into events(owner,title,organizer,venue,area,category,price,capacity,"groupMax",lat,lng,description,start,"end",image,students,status)
 values($1,'Nagpur spring concert','Local host','Town hall','Nagpur','Music',250,2,2,21.145,79.08,'An evening of acoustic music with local artists.',now()+interval '1 day',now()+interval '2 days','/0.jpg',false,'published') returning id`,
      [owner],
    )
  ).rows[0].id;
  child = spawn(
    process.execPath,
    [
      "--import",
      "./tests/razorpay-fixture.mjs",
      "node_modules/next/dist/bin/next",
      "start",
      "-p",
      "3035",
      "-H",
      "127.0.0.1",
    ],
    {
      windowsHide: true,
      stdio: "inherit",
      env: {
        ...process.env,
        RAZORPAY_KEY_ID: "rzp_test_Fixture",
        RAZORPAY_KEY_SECRET: secret,
        RAZORPAY_WEBHOOK_SECRET: webhook,
        RAZORPAY_ROUTE_ACCOUNTS: JSON.stringify({
          [owner]: "acc_OrganizerFixture",
        }),
        VAPID_PRIVATE_KEY: "",
        SMTP_URL: "",
      },
    },
  );
  for (let i = 0; i < 50; i++) {
    if (
      await fetch(url + "/api/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(200);
  }
  assert.equal(child.exitCode, null);
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(10000);
  const api = url + "/api/v1",
    base = url + "/api/payments";
  const post = async (path, data, status = 200) => {
    const r = await page.request.post(path, { data });
    assert.equal(r.status(), status, await r.text());
    return r.json();
  };
  await post(api, {
    op: "signup",
    name: "Aarav Deshmukh",
    area: "Nagpur",
    email,
    password: randomUUID(),
  });
  const history = async () =>
    (await (await page.request.get(api)).json()).data.history.find(
      (a) => a.event === event,
    );
  await page.route("https://checkout.razorpay.com/**", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: "window.Razorpay=class{constructor(o){window.testOrder=o}open(){window.opened=true}}",
    }),
  );
  await page.goto(url + "/events/" + event);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("Register now");
  await page.locator('input[name="party"]').fill("2");
  await page.locator("dialog input[type=checkbox]").check();
  await click("Pay ₹500 with Razorpay");
  await page.waitForFunction(() => window.opened);
  const order = await page.evaluate(() => window.testOrder.order_id);
  assert.equal((await post(base, { op: "create", event })).order_id, order);
  assert.equal((await history()).kind, "pending");
  const heldEvent = (
    await (await page.request.get(api)).json()
  ).data.items.find((e) => e.id === event);
  assert.equal(heldEvent.held, 2);
  assert.equal(heldEvent.count, 0);
  const payment = order.replace("order_", "pay_");
  const fields = {
    razorpay_order_id: order,
    razorpay_payment_id: payment,
    razorpay_signature: mac(order + "|" + payment, secret),
  };
  await post(
    base,
    { op: "verify", ...fields, razorpay_signature: "0".repeat(64) },
    409,
  );
  const hook = async (id, wrong = false) => {
    const data = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: { entity: { id: id.replace("order_", "pay_"), order_id: id } },
      },
    });
    const r = await page.request.post(base + "/webhook", {
      data,
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": wrong ? "fake" : mac(data, webhook),
      },
    });
    assert.equal(r.status(), wrong ? 400 : 200);
  };
  await hook(order, true);
  assert.equal((await history()).passCode, null);
  await page.evaluate((f) => window.testOrder.handler(f), fields);
  await page.locator(".admission").waitFor();
  const code = (await history()).passCode;
  assert.match(code, /^LC-/);
  const paidEvent = (
    await (await page.request.get(api)).json()
  ).data.items.find((e) => e.id === event);
  assert.equal(paidEvent.held, 0);
  assert.equal(paidEvent.count, 2);
  await hook(order);
  await hook(order);
  const transfer = JSON.stringify({
    event: "transfer.processed",
    payload: { transfer: { entity: { source: payment } } },
  });
  assert.equal(
    (
      await page.request.post(base + "/webhook", {
        data: transfer,
        headers: { "x-razorpay-signature": mac(transfer, webhook) },
      })
    ).status(),
    200,
  );
  assert.equal(
    (
      await db.query("select transfer_status from payments where order_id=$1", [
        order,
      ])
    ).rows[0].transfer_status,
    "processed",
  );
  assert.equal((await history()).testPayment, true);
  assert.equal((await history()).passCode, code);
  const download = page.waitForEvent("download");
  await click("Download PNG");
  const png = await download;
  const result = await sharp(await png.path())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(
    decode(
      new Uint8ClampedArray(result.data),
      result.info.width,
      result.info.height,
    )?.data,
    code,
  );
  if (process.env.PASS_PREVIEW) await png.saveAs(process.env.PASS_PREVIEW);
  await page.setViewportSize({ width: 320, height: 860 });
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 320);
  await post(api, { op: "leave", id: event });
  const expectRefund = async (id) => {
    for (let i = 0; i < 50; i++) {
      const x = await post(base, { op: "status", order: id });
      if (x.state === "refunded") return;
      await wait(120);
    }
    throw Error("Refund missing");
  };
  await expectRefund(order);
  assert.equal((await history()).kind, "cancelled");
  const join = async () => {
    await post(api, { op: "join", id: event, party: 2, consent: true });
    return (await post(base, { op: "create", event })).order_id;
  };
  const late = await join();
  await db.query(
    "update payments set expires=now()-interval '1 second' where order_id=$1",
    [late],
  );
  await hook(late);
  await expectRefund(late);
  assert.equal((await history()).kind, "pending");
  const retry = await join();
  await hook(retry);
  assert.equal((await history()).kind, "join");
  assert.notEqual((await history()).passCode, code);
  const newCode = (await history()).passCode;
  await db.query("update users set admin=true where email=$1", [email]);
  await db.query(
    "update events set start=now()-interval '1 minute' where id=$1",
    [event],
  );
  await page.goto(url + "/events/" + event);
  await click("Participants (2)");
  await page.evaluate(
    async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const frame = document.createElement("canvas");
      frame.width = frame.height = 420;
      navigator.mediaDevices.getUserMedia = async () => {
        const stream = frame.captureStream(10);
        const timer = setInterval(() => {
          if (stream.active) frame.getContext("2d").drawImage(image, 0, 0);
          else clearInterval(timer);
        }, 100);
        return stream;
      };
    },
    await QRCode.toDataURL(newCode, { width: 420, margin: 4 }),
  );
  await click("Scan entry QR");
  await page.getByText(/Match found/).waitFor();
  await click("Check in");
  await page.getByText("Checked in", { exact: true }).first().waitFor();
  assert.equal((await history()).attended, true);
  await post(api, { op: "checkin", id: event, passCode: newCode }, 409);
  console.log(
    "95/5 Route split, Checkout UI, signatures, webhook replay, QR, refunds, late capture and recovery passed",
  );
} finally {
  child?.kill();
  await browser.close();
  const ids = (
    await db.query("select id from users where email in ($1,$2)", [
      email,
      organizer,
    ])
  ).rows.map((u) => u.id);
  for (const t of ["payments", "messages", "actions", "sessions", "audit"])
    await db.query("delete from " + t + " where uid=any($1)", [ids]);
  await db.query("delete from events where owner=any($1)", [ids]);
  await db.query("delete from users where id=any($1)", [ids]);
  await db.end();
}

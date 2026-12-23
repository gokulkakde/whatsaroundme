import assert from "node:assert/strict";
import { createServer } from "node:http";
import net from "node:net";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw Error("Requires a dedicated local test database");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const messages = [];
const mail = net.createServer((s) => {
  s.write("220 localhost ESMTP\r\n");
  let body = "",
    reading = false,
    text = "";
  s.on("data", (data) => {
    text += data;
    while (text.includes("\r\n")) {
      const pos = text.indexOf("\r\n"),
        line = text.slice(0, pos);
      text = text.slice(pos + 2);
      if (reading && line !== ".") {
        body += line + "\r\n";
        continue;
      }
      if (reading) {
        messages.push(body);
        reading = false;
        body = "";
      }
      if (line === "QUIT") {
        s.end("221 Bye\r\n");
        return;
      }
      if (line === "DATA") {
        reading = true;
        s.write("354 Send\r\n");
      } else s.write("250 OK\r\n");
    }
  });
});
const store = new Map();
const provider = createServer(async (req, res) => {
  const path = new URL(req.url, "http://127.0.0.1").pathname;
  if (path === "/search" || path === "/reverse") {
    const venue = {
      display_name: "Nagpur Test Hall",
      lat: "21.145",
      lon: "79.08",
    };
    return res.end(JSON.stringify(path === "/search" ? [venue] : venue));
  }
  if (req.method === "PUT") {
    const parts = [];
    for await (const b of req) parts.push(b);
    store.set(path, Buffer.concat(parts));
    res.end();
  } else if (store.has(path)) res.end(store.get(path));
  else {
    res.statusCode = 404;
    res.end();
  }
});
for (const srv of [provider, mail])
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + provider.address().port;
const env = {
  ...process.env,
  SMTP_URL: "smtp://127.0.0.1:" + mail.address().port + "?ignoreTLS=true",
  MAIL_FROM: "sender@example.org",
  COVER_BUCKET: "test",
  COVER_ENDPOINT: base,
  AWS_ACCESS_KEY_ID: "test",
  AWS_SECRET_ACCESS_KEY: "test",
  GEOCODER_URL: base,
  VAPID_PRIVATE_KEY: "",
};
const child = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-p", "3034", "-H", "127.0.0.1"],
  { env, windowsHide: true, stdio: "inherit" },
);
const url = "http://127.0.0.1:3034";
const email = randomUUID() + "@example.org";
let cookie = "";
async function api(op, fields = {}) {
  const r = await fetch(url + "/api/v1", {
    method: "POST",
    headers: { cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ op, ...fields }),
  });
  cookie = r.headers.get("set-cookie")?.split(";")[0] || cookie;
  assert.equal(r.status, 200, op);
  return (await r.json()).data;
}
try {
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
  await api("signup", {
    name: "Service Test",
    area: "Nagpur",
    email,
    password: randomUUID(),
  });
  await api("sendVerification");
  const code = messages[0].replaceAll("=\r\n", "").match(/[a-f0-9]{36}/)?.[0];
  assert.ok(code);
  await api("verify", { token: code });
  assert.equal((await api("context")).user.emailVerified, true);
  await api("profile", {
    name: "Service Test",
    area: "Nagpur",
    emailUpdates: true,
  });
  await db.query(
    "INSERT INTO messages(uid,event,body) SELECT u.id,e.id,'Local delivery fixture' FROM users u CROSS JOIN events e WHERE u.email=$1 LIMIT 1",
    [email],
  );
  await api("read");
  for (let attempt = 0; attempt < 50 && messages.length < 2; attempt++)
    await wait(100);
  assert.match(messages[1], /Local delivery fixture/);
  for (const fields of [{ address: "Nagpur" }, { lat: 21.145, lng: 79.08 }]) {
    const geo = await fetch(url + "/api/geocode", {
      method: "POST",
      headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify(fields),
    });
    assert.equal((await geo.json()).matches[0].address, "Nagpur Test Hall");
  }
  const photo = await fetch(url + "/api/photos", {
    method: "POST",
    headers: { cookie, "Content-Type": "image/jpeg" },
    body: await readFile("public/0.jpg"),
  });
  const result = await photo.json();
  assert.equal(photo.status, 200, result.message);
  assert.equal(store.size, 1);
  const image = await fetch(url + result.url);
  assert.equal(
    Buffer.from(await image.arrayBuffer()).toString("ascii", 8, 12),
    "WEBP",
  );
  await api("forgot", { email });
  const reset = messages
    .at(-1)
    .replaceAll("=\r\n", "")
    .match(/[a-f0-9]{36}/)?.[0];
  const password = randomUUID();
  await api("reset", { token: reset, password });
  await api("login", { email, password });
  console.log(
    "Local SMTP verification, event alert and reset, address and reverse lookup, and S3-compatible cover round trip passed",
  );
} finally {
  child.kill();
  provider.close();
  mail.close();
  for (const table of ["photos", "sessions", "codes", "messages"])
    await db.query(
      "delete from " +
        table +
        " where uid in (select id from users where email=$1)",
      [email],
    );
  await db.query("delete from users where email=$1", [email]);
  await db.end();
}

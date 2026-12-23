import "dotenv/config";
import { db, pool } from "../src/db";
import {
  users,
  events,
  actions,
  sessions,
  messages,
  audit,
  reports,
  photos,
  categories,
} from "../src/db/schema";
import { eq, inArray } from "drizzle-orm";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
const endpoint = "http://localhost:3030/api/v1";
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL!).hostname,
  )
)
  throw Error("Use a dedicated local test database");
function client() {
  let cookie = "";
  return async (
    op?: string,
    data: Record<string, unknown> = {},
    status = 200,
  ) => {
    const r = await fetch(endpoint, {
      headers: { "Content-Type": "application/json", cookie },
      ...(op ? { method: "POST", body: JSON.stringify({ op, ...data }) } : {}),
    });
    cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    const body = await r.json();
    assert.equal(r.status, status, op + ": " + body.message);
    return body.data;
  };
}
test("moderation and atomic participation on local test DB", async () => {
  const owner = client(),
    member = client(),
    admin = client(),
    guest = client(),
    ids: number[] = [];
  try {
    for (const c of [owner, member, admin]) {
      const password = randomUUID();
      await c("signup", {
        name: "Pilot tester",
        email: randomUUID() + "@example.org",
        password,
        area: "Nagpur",
        admin: true,
      });
      const { user } = await c();
      assert.equal(user.admin, false);
      ids.push(user.id);
      if (c === member) {
        const otherDevice = client();
        await otherDevice("login", { email: user.email, password });
        const device = () => ({
          endpoint: "https://fcm.googleapis.com/fcm/send/" + randomUUID(),
          keys: { auth: randomUUID(), p256dh: randomUUID() },
        });
        const first = device(),
          second = device();
        await member("push", { subscription: first, disable: false });
        await otherDevice("push", { subscription: second, disable: false });
        assert.equal(
          (await member("pushStatus", { endpoint: second.endpoint })).active,
          false,
        );
        await otherDevice("logout");
        assert.equal(
          (await member("pushStatus", { endpoint: first.endpoint })).active,
          true,
        );
        assert.equal(
          (
            await pool.query(
              "select count(*)::int as n from devices where uid=$1",
              [user.id],
            )
          ).rows[0].n,
          1,
        );
        await member("push", { subscription: first, disable: true });
        assert.equal(
          (await member("pushStatus", { endpoint: first.endpoint })).active,
          false,
        );
      }
    }
    await db.update(users).set({ admin: true }).where(eq(users.id, ids[2]));
    const listing = {
      requestId: randomUUID(),
      title: "Pilot Test",
      description: "Trial event",
      venue: "Hall",
      organizer: "Test",
      area: "Nagpur",
      lat: 21.14,
      lng: 79.08,
      start: new Date(Date.now() + 3600000),
      end: new Date(Date.now() + 7200000),
      category: "Music",
      price: 0,
      capacity: 1,
      students: false,
      image: "",
    };
    await owner("create", listing);
    await owner("create", listing);
    assert.equal(
      (await owner()).items.filter((e: { owner: number }) => e.owner === ids[0])
        .length,
      1,
    );
    await owner(
      "create",
      { ...listing, deadline: new Date(Date.now() + 4000000) },
      400,
    );

    const { id } = (await owner()).items.find(
      (e: { owner: number }) => e.owner === ids[0],
    );
    assert.ok(!(await guest()).items.some((e: { id: number }) => e.id === id));
    await guest("save", { id }, 401);
    await owner("publish", { id }, 403);
    await admin("reject", { id }, 400);
    await admin("reject", { id, reason: "Include landmark" });
    await member("create", { ...listing, edit: id }, 403);
    await owner("create", { ...listing, edit: id, venue: "Hall near park" });
    await admin("changes", { id, reason: "Add a room number" });
    await owner("create", { ...listing, edit: id, venue: "Hall 7 near park" });
    assert.ok(
      (await owner()).revisions.some((v: { event: number }) => v.event === id),
    );
    await admin("publish", { id });

    await member("save", { id });
    assert.ok((await member()).saved.includes(id));
    await member("participants", { id }, 403);
    await member("join", { id }, 400);
    await member("join", { id, consent: true, party: 2 }, 400);
    const seats = await Promise.allSettled([
      member("join", { id, consent: true }),
      admin("join", { id, consent: true }),
    ]);
    assert.equal(seats.filter((e) => e.status === "fulfilled").length, 1);
    assert.equal((await owner("participants", { id })).length, 1);
    await owner("join", { id, consent: true }, 400);
    await owner("announce", { id, body: "See you soon" });
    await owner("create", { ...listing, edit: id }, 400);
    const winner = seats[0].status === "fulfilled" ? member : admin;
    const other = winner === member ? admin : member;
    await other("waitlist", { id });
    await winner("leave", { id });
    assert.ok(
      (await winner()).history.some(
        (x: { kind: string }) => x.kind === "cancelled",
      ),
    );
    assert.ok((await other()).inbox.length);
    await other("join", { id, consent: true });
    await winner("waitlist", { id });
    assert.deepEqual(
      (await winner()).history
        .filter(
          (a: { event: number; kind: string }) =>
            a.event === id && a.kind !== "save",
        )
        .map((a: { kind: string }) => a.kind),
      ["waitlist"],
    );
    await member("report", { id, reason: "Test" });
    await member("report", { id, reason: "Test" }, 400);
    const flag = (await admin()).flags.find(
      (x: { event: number }) => x.event === id,
    );
    await admin("resolve", { id: flag.id, reason: "Reviewed" });
    await owner("cancel", { id });
    assert.ok(
      (await other()).items.some(
        (e: { id: number; status: string }) =>
          e.id === id && e.status === "cancelled",
      ),
    );
    assert.equal(
      (await guest()).items.some((e: { id: number }) => e.id === id),
      false,
    );
    const cat = {
      name: "Test-" + ids[0],
      label: "Temporary " + ids[0],
      enabled: true,
      position: 1,
      symbol: "🎵",
      cover: "",
    };
    await member("category", cat, 403);
    await admin("category", cat);
    assert.ok(
      (await guest()).cats.some((x: { name: string }) => x.name === cat.name),
    );
    await admin("category", { ...cat, enabled: false });

    const series = {
      ...listing,
      requestId: randomUUID(),
      title: "Group series",
      capacity: 3,
      groupMax: 3,
      weeks: 2,
      question: "Team name",
    };
    await owner("create", series);
    const group = (await owner()).items.filter(
      (e: { title: string; owner: number }) =>
        e.title === series.title && e.owner === ids[0],
    );
    assert.equal(group.length, 2);
    const first = { id: group[0].id };
    await admin("publish", first);
    await member("join", { ...first, party: 2, consent: true }, 400);
    await member("join", {
      ...first,
      party: 2,
      consent: true,
      answer: "Team A",
    });
    await admin(
      "join",
      { ...first, party: 2, consent: true, answer: "Team B" },
      409,
    );
    assert.equal((await owner("participants", first))[0].party, 2);
    const paid = {
      ...listing,
      price: 250,
      title: "Deferred payment",
      requestId: randomUUID(),
    };
    await owner("create", paid);
    const paidId = (await owner()).items.find(
      (e: { title: string; owner: number }) =>
        e.title === paid.title && e.owner === ids[0],
    ).id;
    await admin("publish", { id: paidId });
    await member(
      "join",
      { id: paidId, consent: true, transactionId: "fake" },
      409,
    );
    assert.equal((await owner("participants", { id: paidId })).length, 0);
    const booking = (await member()).history.find(
      (a: { event: number }) => a.event === first.id,
    );
    assert.equal(booking.passCode, null);
    assert.deepEqual(booking.seats, [1, 2]);
    await member("leave", first);
    await member("join", { ...first, consent: true, answer: "New" });
    assert.deepEqual((await owner("participants", first))[0].seats, [1]);
    await db
      .update(events)
      .set({ start: new Date(Date.now() - 30000) })
      .where(eq(events.id, first.id));
    await member("checkin", { ...first, member: ids[1] }, 403);
    await owner("checkin", { ...first, passCode: "fake" }, 409);
    await owner("checkin", { ...first, member: ids[1] });
    await owner("checkin", { ...first, member: ids[1] }, 409);
    const walk = {
      ...listing,
      capacity: 0,
      title: "Queue sample",
      requestId: randomUUID(),
    };
    await owner("create", walk);
    const qid = (await owner()).items.find(
      (e: { title: string; owner: number }) =>
        e.title === walk.title && e.owner === ids[0],
    ).id;
    await admin("publish", { id: qid });
    await db
      .update(events)
      .set({ start: new Date(Date.now() - 10000) })
      .where(eq(events.id, qid));
    const q = (action: string, ticket?: number) => ({
      id: qid,
      action,
      ticket,
    });
    await owner("queue", q("open"));
    const { ticket } = await member("queue", q("join"));
    await member("queue", q("join"), 400);
    await owner("queue", q("walkin"));
    await member("queue", q("call", ticket), 403);
    await owner("queue", q("call", ticket));
    assert.equal((await member()).queues[qid].mine.status, "called");
    await owner("queue", q("done", ticket));
    assert.equal((await member()).queues[qid].served, 1);
    const search = {
      point: [21.14, 79.08],
      category: "All Events",
      filter: { radius: "10 km", sort: "Recommended" },
      query: "Queue sample",
      meal: "All meals",
      offset: 0,
    };
    assert.ok(
      (await member("browse", search)).items.some(
        (e: { id: number }) => e.id === qid,
      ),
    );
    const seriesName = "Browse " + randomUUID();
    const copy = { ...listing, requestId: null };
    await db.insert(events).values(
      Array.from({ length: 27 }, (_, i) => ({
        ...copy,
        title: seriesName + " " + i,
        owner: ids[0],
        status: "published",
      })),
    );
    const criteria = { ...search, query: seriesName };
    const edge = {
      ...criteria,
      point: [21.149, 79.08],
      filter: { radius: "1 km" },
    };
    assert.equal((await guest("browse", edge)).items.length, 0);
    assert.ok(
      (await guest("browse", { ...edge, roundedOrigin: true })).items.length >
        0,
    );
    const firstPage = await guest("browse", criteria);
    const secondPage = await guest("browse", { ...criteria, offset: 24 });
    assert.ok(firstPage.more);
    assert.equal(firstPage.items.length, 24);
    assert.equal(secondPage.items.length, 3);
    assert.equal(
      new Set([...firstPage.items, ...secondPage.items].map((e) => e.id)).size,
      27,
    );
    assert.equal(
      (await guest("browse", { ...criteria, point: [21.39, 79.33] })).items
        .length,
      0,
    );
    assert.ok((await owner()).stats[first.id].attended > 0);
    await owner("logout");
    assert.equal((await owner()).user, null);
  } finally {
    if (ids.length) {
      await db.delete(categories).where(eq(categories.name, "Test-" + ids[0]));
      for (const table of [messages, audit, reports, photos])
        await db.delete(table).where(inArray(table.uid, ids));
      await db.delete(actions).where(inArray(actions.uid, ids));
      await db.delete(events).where(inArray(events.owner, ids));
      await db.delete(sessions).where(inArray(sessions.uid, ids));
      await db.delete(users).where(inArray(users.id, ids));
    }
    await pool.end();
  }
});

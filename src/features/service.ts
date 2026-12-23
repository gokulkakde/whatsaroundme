import { destination, gateway } from "./payments";
import { insights } from "./insights";
import { db } from "@/db";
import {
  users,
  queue,
  versions,
  devices,
  sessions,
  events,
  categories,
  actions,
  reports,
  localities,
  limits,
  codes,
  audit,
  messages,
} from "@/db/schema";
import {
  isNull,
  sql,
  lt,
  inArray,
  ne,
  and,
  eq,
  gt,
  or,
  asc,
  desc,
} from "drizzle-orm";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { z } from "zod";
import { areas, categoryPhoto } from "./local";
const derive = promisify(scrypt);
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export async function current() {
  const token = (await cookies()).get("session")?.value;
  if (!token) return null;
  const [row] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      area: users.area,
      admin: users.admin,
      emailVerified: users.emailVerified,
      emailUpdates: users.emailUpdates,
      reminders: users.reminders,
    })
    .from(users)
    .innerJoin(sessions, eq(users.id, sessions.uid))
    .where(
      and(
        eq(users.suspended, false),
        eq(sessions.token, digest(token)),
        gt(sessions.expires, new Date()),
      ),
    );
  return row ?? null;
}
const live = () =>
  and(
    ne(events.meal, "Completed"),
    eq(events.status, "published"),
    gt(events.end, new Date()),
  );
export async function feed(personal = false, selected = 0) {
  const user = await current();
  const extras = await db.select().from(localities);
  const mine = user
    ? await db.select().from(actions).where(eq(actions.uid, user.id))
    : [];
  const available = () =>
    and(
      live(),
      eq(categories.enabled, true),
      or(isNull(events.owner), eq(users.suspended, false)),
    );
  const publicSelection = personal
    ? and(available(), eq(events.id, selected))
    : available();
  const activeQueue = user
    ? await db
        .select({ event: queue.event })
        .from(queue)
        .where(
          and(
            eq(queue.uid, user.id),
            inArray(queue.status, ["waiting", "called"]),
          ),
        )
    : [];
  const history = [...mine, ...activeQueue].map((a) => a.event);
  const [cats, items, inbox, flags, log, accounts] = await Promise.all([
    db
      .select()
      .from(categories)
      .orderBy(categories.position, categories.icon, categories.name),
    db
      .select({
        ...getTableColumns(events),
        verified: users.verified,
        held: sql<number>`(select coalesce(sum(a.party),0) from actions a where a.event=${events.id} and a.kind='pending' and a."holdUntil">now())`.mapWith(
          Number,
        ),
        count: sql<number>`coalesce(sum(${actions.party}),0)`.mapWith(Number),
      })
      .from(events)
      .innerJoin(categories, eq(events.category, categories.name))
      .leftJoin(users, eq(users.id, events.owner))
      .leftJoin(
        actions,
        and(eq(actions.event, events.id), eq(actions.kind, "join")),
      )
      .where(
        user?.admin
          ? undefined
          : user
            ? or(
                publicSelection,
                eq(events.owner, user.id),
                and(
                  inArray(events.id, history),
                  inArray(events.status, ["published", "cancelled"]),
                ),
              )
            : publicSelection,
      )
      .groupBy(events.id, users.verified)
      .orderBy(asc(events.start)),
    user
      ? db
          .select()
          .from(messages)
          .where(eq(messages.uid, user.id))
          .orderBy(desc(messages.id))
          .limit(50)
      : [],
    user?.admin
      ? db
          .select()
          .from(reports)
          .where(isNull(reports.resolution))
          .orderBy(desc(reports.id))
      : [],
    user?.admin
      ? db.select().from(audit).orderBy(desc(audit.id)).limit(100)
      : [],
    user?.admin
      ? db
          .select({
            id: users.id,
            name: users.name,
            verified: users.verified,
            suspended: users.suspended,
          })
          .from(users)
          .where(eq(users.admin, false))
      : [],
  ]);
  const transactions = user
    ? (
        await db.execute(
          sql`select p.order_id,p.payment_id,p.transfer_status,p.transfer_id,p.event,p.amount,p.commission,p.state,p.refund_id,p.mode,p.created,e.title,p.uid=${user.id} as mine,e.owner=${user.id} as managed from payments p join events e on e.id=p.event where (p.uid=${user.id} or e.owner=${user.id} or ${user.admin}) and (payment_id is not null or state='created') order by p.created desc limit 250`,
        )
      ).rows
    : [];
  return {
    transactions,
    paymentMode: gateway()?.mode,
    areas: {
      ...areas,
      ...Object.fromEntries(extras.map((a) => [a.name, [a.lat, a.lng]])),
    },
    mail: !!(process.env.SMTP_URL && process.env.MAIL_FROM),
    ...(await insights(items, user)),
    pushKey:
      process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT
        ? process.env.VAPID_PUBLIC_KEY
        : "",
    history: mine,
    inbox,
    log,
    accounts,
    user,
    cats,
    items: items.map(({ requestId, feedback, ...e }) => ({
      ...e,
      payable: !!destination(e.owner),
      feedback: user && (user.admin || user.id === e.owner) ? feedback : "",
    })),
    flags,
    saved: mine.filter((a) => a.kind === "save").map((a) => a.event),
    joined: mine.filter((a) => a.kind === "join").map((a) => a.event),
  };
}
import { getTableColumns } from "drizzle-orm";
const line = z.string().trim().min(1).max(120),
  area = line,
  num = z.coerce.number().int().min(0).max(100000),
  id = z.number().int().positive();
const auth = {
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(8).max(128),
};
const photo = z
  .string()
  .max(500)
  .regex(/^https:\/\//)
  .url()
  .or(z.string().regex(/^\/api\/photos\/[a-f0-9-]{36}$/))
  .or(z.string().regex(/^\/[0-7]\.(jpg|svg)$/))
  .or(z.literal(""));
const input = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("locality"),
    name: line,
    lat: z.coerce.number().min(20.9).max(21.4),
    lng: z.coerce.number().min(78.8).max(79.35),
  }),
  z.object({ op: z.literal("forgot"), email: auth.email }),
  z.object({ op: z.literal("reset"), token: line, password: auth.password }),
  z.object({ op: z.literal("verify"), token: line }),
  z.object({ op: z.literal("sendVerification") }),
  z.object({ op: z.literal("pushStatus"), endpoint: z.url().max(2048) }),
  z.object({
    op: z.literal("push"),
    disable: z.boolean(),
    subscription: z.object({
      endpoint: z.url().max(2048),
      keys: z.object({ auth: line, p256dh: line }),
    }),
  }),
  z.object({
    op: z.literal("announce"),
    id,
    body: z.string().trim().min(1).max(500),
  }),
  z.object({ op: z.literal("deleteAccount"), password: auth.password }),
  z.object({ op: z.literal("login"), ...auth }),
  z.object({ op: z.literal("signup"), ...auth, name: line, area }),
  z.object({
    op: z.literal("category"),
    creating: z.boolean().optional(),
    name: line,
    label: line,
    position: num,
    enabled: z.boolean(),
    symbol: z.string().trim().max(8),
    cover: photo,
  }),
  z.object({
    op: z.literal("account"),
    id,
    verified: z.boolean(),
    suspended: z.boolean(),
  }),
  z.object({ op: z.literal("read") }),
  z.object({
    op: z.literal("password"),
    old: auth.password,
    password: auth.password,
  }),
  z.object({ op: z.literal("logoutAll") }),
  z.object({
    op: z.literal("queue"),
    id,
    action: z.enum([
      "open",
      "close",
      "join",
      "leave",
      "walkin",
      "call",
      "done",
      "skip",
    ]),
    ticket: id.optional(),
  }),
  z.object({ op: z.literal("changes"), id, reason: line }),
  z.object({
    op: z.literal("checkin"),
    id,
    passCode: line.optional(),
    member: id.optional(),
  }),
  z.object({ op: z.literal("logout") }),
  z.object({
    op: z.literal("profile"),
    name: line,
    area,
    reminders: z.boolean().optional(),
    emailUpdates: z.boolean().optional(),
  }),
  z.object({
    op: z.literal("create"),
    title: line,
    venue: line,
    area,
    organizer: line,
    description: z.string().trim().min(5).max(3000),
    price: num,
    capacity: num,
    question: z.string().trim().max(120).default(""),
    groupMax: z.coerce.number().int().min(1).max(20).default(1),
    weeks: z.coerce.number().int().min(1).max(12).default(1),
    start: z.coerce.date(),
    end: z.coerce.date(),
    category: line,
    students: z.boolean(),
    image: photo,
    edit: id.optional(),
    requestId: z.uuid().optional(),
    notes: z.string().trim().max(1000).default(""),
    contact: z.string().trim().max(120).default(""),
    deadline: z.coerce.date().nullable().default(null),
    lat: z.coerce.number().min(20.9).max(21.4),
    lng: z.coerce.number().min(78.8).max(79.35),
  }),
  z.object({
    op: z.enum([
      "waitlist",
      "unwait",
      "save",
      "join",
      "leave",
      "unsave",
      "publish",
      "reject",
      "cancel",
      "participants",
      "resolve",
    ]),
    id,
    reason: line.optional(),
    consent: z.boolean().optional(),
    student: z.boolean().optional(),
    answer: z.string().trim().max(300).default(""),
    party: z.coerce.number().int().min(1).max(20).default(1),
  }),
  z.object({
    op: z.literal("meal"),
    id,
    meal: z.enum(["Serving now", "Almost finished", "Completed"]),
  }),
  z.object({ op: z.literal("report"), id, reason: line }),
]);
export async function throttle(key: string, max: number) {
  const until = Math.floor(Date.now() / 600000) + 1;
  const [row] = await db
    .insert(limits)
    .values({
      key: digest(key + ":" + until),
      expires: new Date(until * 600000),
    })
    .onConflictDoUpdate({
      target: limits.key,
      set: { hits: sql`${limits.hits}+1` },
    })
    .returning();
  if (row.hits > max)
    throw new Problem("Too many requests. Try again in ten minutes.", 429);
}
async function sendCode(email: string, purpose: string) {
  if (!process.env.SMTP_URL || !process.env.MAIL_FROM)
    throw new Problem("Email delivery is not configured.", 503);
  await throttle("code:" + email, 3);
  const [account] = await db.select().from(users).where(eq(users.email, email));
  if (!account || account.suspended) return;
  const token = randomBytes(18).toString("hex");
  await db
    .delete(codes)
    .where(and(eq(codes.uid, account.id), eq(codes.purpose, purpose)));
  await db.insert(codes).values({
    uid: account.id,
    purpose,
    token: digest(token),
    expires: new Date(Date.now() + 900000),
  });
  const mail = await import("nodemailer");
  await mail.createTransport(process.env.SMTP_URL).sendMail({
    from: process.env.MAIL_FROM,
    to: email,
    subject:
      purpose === "verify"
        ? "Verify your Localo email"
        : "Reset your Localo password",
    text:
      "Your one-time Localo code expires in 15 minutes. Never share it. " +
      token,
  });
}
async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return (
    salt + ":" + ((await derive(password, salt, 64)) as Buffer).toString("hex")
  );
}
export async function command(raw: unknown) {
  const b = input.parse(raw),
    jar = await cookies();
  if ("area" in b && !Object.hasOwn(areas, b.area)) {
    const [found] = await db
      .select()
      .from(localities)
      .where(eq(localities.name, b.area));
    if (!found) throw new Problem("Choose a supported locality.");
  }
  if (b.op === "forgot") return sendCode(b.email, "reset");
  if (b.op === "verify" || b.op === "reset") {
    await db.transaction(async (t) => {
      const [code] = await t
        .delete(codes)
        .where(
          and(
            eq(codes.token, digest(b.token)),
            eq(codes.purpose, b.op),
            gt(codes.expires, new Date()),
          ),
        )
        .returning();
      if (!code) throw new Problem("Code invalid or expired.");
      if (b.op === "reset") {
        await t
          .update(users)
          .set({ hash: await hashPassword(b.password) })
          .where(eq(users.id, code.uid));
        await t.delete(sessions).where(eq(sessions.uid, code.uid));
      } else
        await t
          .update(users)
          .set({ emailVerified: true })
          .where(eq(users.id, code.uid));
    });
    return;
  }
  if (b.op === "logout") {
    await db
      .delete(sessions)
      .where(eq(sessions.token, digest(jar.get("session")?.value ?? "")));
    jar.delete("session");
    return;
  }
  if (b.op === "login" || b.op === "signup") {
    await throttle("login:" + b.email, 15);
    await Promise.all([
      db.delete(limits).where(lt(limits.expires, new Date())),
      db.delete(sessions).where(lt(sessions.expires, new Date())),
      db.delete(codes).where(lt(codes.expires, new Date())),
    ]);
    let uid: number;
    if (b.op === "signup") {
      const hash = await hashPassword(b.password);
      const [u] = await db
        .insert(users)
        .values({ name: b.name, area: b.area, email: b.email, hash })
        .onConflictDoNothing()
        .returning();
      if (!u) throw new Problem("Email already in use.", 409);
      uid = u.id;
    } else {
      const [u] = await db.select().from(users).where(eq(users.email, b.email));
      const [salt, h] = u?.hash.split(":") ?? ["unknown", ""];
      const test = (await derive(b.password, salt, 64)) as Buffer;
      if (!u || u.suspended || !timingSafeEqual(test, Buffer.from(h, "hex")))
        throw new Problem("Incorrect email or password.", 401);
      uid = u.id;
    }
    const token = randomBytes(32).toString("hex"),
      expires = new Date(Date.now() + 14 * 86400000);
    await db.insert(sessions).values({ uid, token: digest(token), expires });
    jar.set("session", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      expires,
      path: "/",
    });
    return;
  }
  const u = await current();
  if (!u) throw new Problem("Please sign in again.", 401);
  const denied = new Problem("Not permitted.", 403);
  const sessionToken = digest(jar.get("session")!.value);
  if (b.op === "pushStatus") {
    const [device] = await db
      .select({ uid: devices.uid })
      .from(devices)
      .where(
        and(
          eq(devices.uid, u.id),
          eq(devices.sessionToken, sessionToken),
          eq(devices.endpoint, b.endpoint),
        ),
      );
    return { active: !!device };
  }
  if (b.op === "push") {
    const { endpoint, keys } = b.subscription;
    const url = new URL(endpoint);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      !/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/i.test(
        url.hostname,
      )
    )
      throw new Problem("Unsupported push provider.");
    if (b.disable) {
      await db
        .delete(devices)
        .where(
          and(
            eq(devices.uid, u.id),
            eq(devices.sessionToken, sessionToken),
            eq(devices.endpoint, endpoint),
          ),
        );
      return;
    }
    await throttle("device:" + u.id, 10);
    const fields = {
      uid: u.id,
      sessionToken,
      key: keys.p256dh,
      auth: keys.auth,
    };
    await db
      .insert(devices)
      .values({ endpoint, ...fields })
      .onConflictDoUpdate({ target: devices.endpoint, set: fields });
    return;
  }
  if (b.op === "sendVerification") return sendCode(u.email, "verify");
  if (b.op === "locality") {
    if (!u.admin) throw denied;
    if (
      Object.hasOwn(areas, b.name) ||
      b.name === "Current location" ||
      b.name in Object.prototype
    )
      throw new Problem("Reserved locality name.");
    await db
      .insert(localities)
      .values(b)
      .onConflictDoUpdate({
        target: localities.name,
        set: { lat: b.lat, lng: b.lng },
      });
    return;
  }
  if (b.op === "deleteAccount") {
    if (u.admin) throw new Problem("Transfer administrative access first.");
    const [account] = await db.select().from(users).where(eq(users.id, u.id));
    const [salt, h] = account.hash.split(":");
    if (
      !timingSafeEqual(
        (await derive(b.password, salt, 64)) as Buffer,
        Buffer.from(h, "hex"),
      )
    )
      throw new Problem("Incorrect password.");
    await db.transaction(async (t) => {
      const [open] = await t
        .select()
        .from(events)
        .where(
          and(
            eq(events.owner, u.id),
            inArray(events.status, ["published", "pending"]),
            gt(events.end, new Date()),
          ),
        );
      if (open) throw new Problem("Cancel your active listings first.");
      if (
        (
          await t.execute(
            sql`select 1 from payments p join events e on p.event=e.id where p.uid=${u.id} and (p.state in ('review','refunding','refund_due') or (p.state in ('paid','created') and e."end">now())) limit 1`,
          )
        ).rowCount
      )
        throw new Problem(
          "Resolve active orders and refunds before closing your account.",
        );
      await t.delete(devices).where(eq(devices.uid, u.id));
      await t.delete(queue).where(eq(queue.uid, u.id));
      await t.delete(actions).where(eq(actions.uid, u.id));
      await t.delete(messages).where(eq(messages.uid, u.id));
      await t.delete(codes).where(eq(codes.uid, u.id));
      await t.delete(sessions).where(eq(sessions.uid, u.id));
      await t
        .update(users)
        .set({
          name: "Deleted account",
          email: randomBytes(24).toString("hex") + "@deleted.invalid",
          hash: await hashPassword(randomBytes(32).toString("hex")),
          suspended: true,
          verified: false,
          emailVerified: false,
          area: "Nagpur",
        })
        .where(eq(users.id, u.id));
    });
    jar.delete("session");
    return;
  }
  if (b.op === "create" || b.op === "report" || b.op === "announce")
    await throttle(b.op + ":" + u.id, 10);
  if (b.op === "read") {
    await db.update(messages).set({ seen: true }).where(eq(messages.uid, u.id));
    return;
  }
  if (b.op === "password" || b.op === "logoutAll") {
    if (b.op === "password") {
      const [row] = await db.select().from(users).where(eq(users.id, u.id));
      const [salt, h] = row.hash.split(":");
      if (
        !timingSafeEqual(
          (await derive(b.old, salt, 64)) as Buffer,
          Buffer.from(h, "hex"),
        )
      )
        throw new Problem("Current password is incorrect.");
      const next = randomBytes(16).toString("hex");
      await db
        .update(users)
        .set({
          hash:
            next +
            ":" +
            ((await derive(b.password, next, 64)) as Buffer).toString("hex"),
        })
        .where(eq(users.id, u.id));
    }
    await db.delete(devices).where(eq(devices.uid, u.id));
    await db.delete(sessions).where(eq(sessions.uid, u.id));
    jar.delete("session");
    return;
  }
  if (b.op === "account") {
    if (!u.admin) throw denied;
    await db.transaction(async (t) => {
      const [target] = await t
        .update(users)
        .set({ verified: b.verified, suspended: b.suspended })
        .where(and(eq(users.id, b.id), eq(users.admin, false)))
        .returning({ id: users.id });
      if (!target) throw denied;
      if (b.suspended) await t.delete(sessions).where(eq(sessions.uid, b.id));
    });
    return;
  }
  if (b.op === "category") {
    if (!u.admin) throw denied;
    if ([b.label, b.name].some((v) => v.toLowerCase() === "all events"))
      throw new Problem("Reserved category.");
    const [duplicate] = await db
      .select()
      .from(categories)
      .where(
        and(
          b.creating ? undefined : ne(categories.name, b.name),
          sql`lower(coalesce(nullif(${categories.label},''),${categories.name}))=lower(${b.label})`,
        ),
      );
    if (duplicate) throw new Problem("Category name already used.", 409);
    const fields = {
      label: b.label,
      position: b.position,
      symbol: b.symbol,
      cover: b.cover,
      enabled: b.enabled,
    };
    if (b.creating) {
      const [row] = await db
        .insert(categories)
        .values({ ...fields, name: b.name, icon: -1, photo: 7 })
        .onConflictDoNothing()
        .returning();
      if (!row) throw new Problem("Category already exists.", 409);
      return;
    }
    await db
      .insert(categories)
      .values({ ...fields, name: b.name, icon: -1, photo: 7 })
      .onConflictDoUpdate({ target: categories.name, set: fields });
    return;
  }
  if (b.op === "profile") {
    await db
      .update(users)
      .set({
        name: b.name,
        area: b.area,
        reminders: b.reminders,
        emailUpdates: b.emailUpdates,
      })
      .where(eq(users.id, u.id));
    return;
  }
  if (b.op === "create") {
    if (+b.start <= Date.now() || b.end <= b.start)
      throw new Problem("Choose a future start and a later end time.");
    const [cat] = await db
      .select()
      .from(categories)
      .where(eq(categories.name, b.category));
    if (!cat) throw new Problem("Invalid category");
    if (b.category === "Bhandara" && (b.price || b.students || b.capacity))
      throw new Problem("Community meals must be free walk-ins open to all.");
    if (!cat.enabled) throw new Problem("Choose an active category.");
    if (
      b.deadline &&
      (!b.capacity || b.deadline > b.start || +b.deadline <= Date.now())
    )
      throw new Problem(
        "Registration must close in the future by the start time.",
      );
    if (b.groupMax > Math.max(1, b.capacity))
      throw new Problem("Group limit exceeds capacity.");
    if (b.weeks > 1 && (b.edit || +b.end - +b.start > 604800000))
      throw new Problem("Weekly listings must not overlap.");
    const { edit, requestId, weeks, ...fields } = b;
    const values = {
      ...fields,
      image: b.image || cat.cover || categoryPhoto(cat.photo),
    };
    if (edit) {
      await db.transaction(async (t) => {
        const [previous] = await t
          .select()
          .from(events)
          .where(eq(events.id, edit))
          .for("update");
        if (
          !previous ||
          previous.owner !== u.id ||
          previous.status === "cancelled" ||
          +previous.start <= Date.now()
        )
          throw denied;
        const [existing] = await t
          .select()
          .from(actions)
          .where(
            and(
              eq(actions.event, edit),
              inArray(actions.kind, ["join", "pending", "waitlist"]),
            ),
          )
          .limit(1);
        if (existing)
          throw new Problem(
            "Registrations exist. Cancel with a reason before replacing this listing.",
          );
        await t
          .insert(versions)
          .values({ event: edit, snapshot: JSON.stringify(previous) });
        await t
          .update(events)
          .set({
            ...values,
            status: "pending",
            feedback: "",
            updated: new Date(),
          })
          .where(eq(events.id, edit));
        await t
          .insert(audit)
          .values({ uid: u.id, event: edit, body: "Edited and resubmitted" });
      });
      return;
    }
    await db
      .insert(events)
      .values(
        Array.from({ length: weeks }, (_, i) => {
          const shift = (when: Date) => new Date(+when + i * 604800000);
          return {
            ...values,
            requestId: requestId && i ? requestId + "-" + i : requestId,
            owner: u.id,
            start: shift(b.start),
            end: shift(b.end),
            deadline: b.deadline ? shift(b.deadline) : null,
          };
        }),
      )
      .onConflictDoNothing();
    return;
  }
  if (b.op === "resolve") {
    if (!u.admin) throw denied;
    if (!b.reason) throw new Problem("Give a resolution.");
    await db.transaction(async (t) => {
      const [r] = await t
        .update(reports)
        .set({ resolution: b.reason })
        .where(and(eq(reports.id, b.id), isNull(reports.resolution)))
        .returning();
      if (!r) throw denied;
      await t
        .insert(audit)
        .values({ uid: u.id, event: r.event, body: "Resolved: " + b.reason });
      await t.insert(messages).values({
        uid: r.uid,
        event: r.event,
        body: "Report resolved: " + b.reason,
      });
    });
    return;
  }
  return db.transaction(async (t) => {
    const [e] = await t
      .select()
      .from(events)
      .where(eq(events.id, b.id))
      .for("update");
    if (!e) throw new Problem("Event not found.", 404);
    const update = async (fields: Partial<typeof events.$inferInsert>) => {
      await t
        .update(events)
        .set({ ...fields, updated: new Date() })
        .where(eq(events.id, b.id));
    };
    const manager = u.admin || u.id === e.owner;
    const notify = async (uid: number, body: string) => {
      await t
        .insert(messages)
        .values({ uid, event: e.id, body: e.title + " · " + body });
    };
    const log = async (body: string) => {
      await t.insert(audit).values({ uid: u.id, event: e.id, body });
    };
    if (b.op === "changes") {
      if (!u.admin || e.owner === u.id || !e.owner || e.status !== "pending")
        throw denied;
      await log("Changes requested: " + b.reason);
      await notify(e.owner, "Changes requested: " + b.reason);
      return update({ status: "changes", feedback: b.reason });
    }
    if (b.op === "queue") {
      if (
        e.status !== "published" ||
        e.capacity ||
        +e.start > Date.now() ||
        +e.end <= Date.now() ||
        e.meal === "Completed"
      )
        throw new Problem("Queue unavailable.");
      if (b.action !== "join" && b.action !== "leave" && !manager) throw denied;
      if (b.action === "open") {
        if (!e.queueOpen)
          await t
            .update(events)
            .set({ queueOpen: true })
            .where(eq(events.id, e.id));
        return;
      }
      if (!e.queueOpen) throw new Problem("Queue closed.");
      const live = await t
        .select()
        .from(queue)
        .where(
          and(
            eq(queue.event, e.id),
            inArray(queue.status, ["called", "waiting"]),
          ),
        )
        .orderBy(queue.id);
      const serving = live.find((a) => a.status === "called"),
        next = live.find((a) => a.status === "waiting");
      if (b.action === "close") {
        if (live.length)
          throw new Problem(
            "Finish serving or skip outstanding entries first.",
          );
        await t
          .update(events)
          .set({ queueOpen: false })
          .where(eq(events.id, e.id));
        return;
      }
      if (b.action === "leave") {
        await t
          .delete(queue)
          .where(
            and(
              eq(queue.event, e.id),
              eq(queue.uid, u.id),
              eq(queue.status, "waiting"),
            ),
          );
        return;
      }
      if (b.action === "join" || b.action === "walkin") {
        if (b.action === "join" && live.some((a) => a.uid === u.id))
          throw new Problem("You already have a number.");
        const [entry] = await t
          .insert(queue)
          .values({ event: e.id, uid: b.action === "join" ? u.id : null })
          .returning();
        return { ticket: entry.id };
      }
      const target = b.action === "call" ? next : serving;
      if (!target || target.id !== b.ticket || (b.action === "call" && serving))
        throw new Problem("The queue changed. Refresh and retry.", 409);
      if (b.action === "call" && target.uid)
        await notify(target.uid, "Now serving your queue number #" + target.id);
      await t
        .update(queue)
        .set(
          b.action === "call"
            ? { status: "called", called: new Date() }
            : { status: b.action, finished: new Date() },
        )
        .where(eq(queue.id, target.id));
      return;
    }
    if (b.op === "announce") {
      if (!manager || e.status !== "published" || +e.end <= Date.now())
        throw denied;
      const recipients = await t
        .select()
        .from(actions)
        .where(and(eq(actions.event, e.id), eq(actions.kind, "join")));
      if (recipients.length)
        await t.insert(messages).values(
          recipients.map((a) => ({
            event: e.id,
            uid: a.uid,
            body: e.title + " · " + b.body,
          })),
        );
      await log("Announcement: " + b.body);
      return;
    }
    if (b.op === "checkin") {
      if (
        !manager ||
        e.status !== "published" ||
        e.meal === "Completed" ||
        +e.start > Date.now() ||
        +e.end <= Date.now()
      )
        throw denied;
      const [checked] = await t
        .update(actions)
        .set({ attended: true })
        .where(
          and(
            eq(actions.event, e.id),
            e.price
              ? eq(actions.passCode, b.passCode || "")
              : eq(actions.uid, b.member || -1),
            eq(actions.kind, "join"),
            eq(actions.attended, false),
            e.price
              ? sql`${actions.transactionId} IS NOT NULL and (not ${actions.testPayment} or ${gateway()?.mode === "test"})`
              : undefined,
          ),
        )
        .returning({ party: actions.party });
      if (!checked)
        throw new Problem("Pass invalid, cancelled or already used.", 409);
      await log("Checked in " + checked.party + " attendee(s)");
      return;
    }
    if (b.op === "participants") {
      if (!manager) throw denied;
      return t
        .select({
          uid: users.id,
          passCode: actions.passCode,
          seats: actions.seats,
          holder: actions.holder,
          attended: actions.attended,
          party: actions.party,
          answer: actions.answer,
          name: users.name,
          email: users.email,
        })
        .from(actions)
        .innerJoin(users, eq(users.id, actions.uid))
        .where(and(eq(actions.event, e.id), eq(actions.kind, "join")));
    }
    if (b.op === "publish" || b.op === "reject") {
      if (
        !u.admin ||
        e.owner === u.id ||
        e.status !== "pending" ||
        (b.op === "publish" && +e.end <= Date.now())
      )
        throw denied;
      if (b.op === "reject" && !b.reason)
        throw new Problem("Give a rejection reason.");
      const feedback = b.reason || "";
      await log(b.op + " " + feedback);
      if (e.owner)
        await notify(
          e.owner,
          b.op === "publish" ? "Approved" : "Rejected: " + feedback,
        );
      return update({
        feedback,
        status: b.op === "publish" ? "published" : "rejected",
      });
    }
    if (b.op === "cancel") {
      if (
        +e.end <= Date.now() ||
        !manager ||
        !["pending", "published"].includes(e.status)
      )
        throw denied;
      const feedback = b.reason || "Cancelled by organizer";
      await log("Cancelled: " + feedback);
      const watchers = await t
        .selectDistinct({ uid: actions.uid })
        .from(actions)
        .where(eq(actions.event, e.id));
      if (watchers.length)
        await t.insert(messages).values(
          watchers.map(({ uid }) => ({
            uid,
            event: e.id,
            body: e.title + " · Cancelled: " + feedback,
          })),
        );
      await t
        .update(queue)
        .set({ status: "closed", finished: new Date() })
        .where(
          and(
            eq(queue.event, e.id),
            inArray(queue.status, ["waiting", "called"]),
          ),
        );
      await t.execute(
        sql`update payments set state=case when state='paid' then 'refund_due' else 'void' end where event=${e.id} and state in ('paid','created')`,
      );
      return update({ feedback, status: "cancelled", queueOpen: false });
    }
    if (b.op === "leave") {
      const [left] = await t
        .delete(actions)
        .where(
          and(
            eq(actions.uid, u.id),
            eq(actions.event, e.id),
            inArray(actions.kind, ["join", "pending"]),
          ),
        )
        .returning();
      if (left) {
        if (+e.start <= Date.now() || e.status !== "published") throw denied;
        await t
          .insert(actions)
          .values({ uid: u.id, event: e.id, kind: "cancelled" })
          .onConflictDoNothing();
        await t.execute(
          sql`update payments set state=case when state='paid' then 'refund_due' else 'void' end where uid=${u.id} and event=${e.id} and state in ('paid','created')`,
        );
        await notify(
          u.id,
          left.transactionId
            ? "Cancelled · Full refund requested"
            : "Registration cancelled",
        );
        if (left.kind === "pending") return;
        const queue = await t
          .select()
          .from(actions)
          .where(and(eq(actions.event, e.id), eq(actions.kind, "waitlist")));
        if (queue.length && +(e.deadline || e.start) > Date.now())
          await t.insert(messages).values(
            queue.map((a) => ({
              uid: a.uid,
              event: e.id,
              body: e.title + " · A seat opened. Register while available.",
            })),
          );
      }
      return;
    }
    if (b.op === "unsave" || b.op === "unwait") {
      await t
        .delete(actions)
        .where(
          and(
            eq(actions.uid, u.id),
            eq(actions.event, e.id),
            eq(actions.kind, b.op === "unwait" ? "waitlist" : "save"),
          ),
        );
      return;
    }
    if (
      e.meal === "Completed" ||
      e.status !== "published" ||
      +e.end <= Date.now()
    )
      throw new Problem("Event unavailable.");
    if (b.op === "meal") {
      if (!manager || e.category !== "Bhandara" || +e.start > Date.now())
        throw denied;
      if (e.meal === "Almost finished" && b.meal === "Serving now")
        throw denied;
      await log(b.meal);
      if (b.meal === "Completed")
        await t
          .update(queue)
          .set({ status: "closed", finished: new Date() })
          .where(
            and(
              eq(queue.event, e.id),
              inArray(queue.status, ["waiting", "called"]),
            ),
          );
      return update({
        meal: b.meal,
        queueOpen: b.meal === "Completed" ? false : e.queueOpen,
      });
    }
    if (b.op === "report") {
      const [pending] = await t
        .select()
        .from(reports)
        .where(
          and(
            eq(reports.uid, u.id),
            eq(reports.event, e.id),
            isNull(reports.resolution),
          ),
        );
      if (pending) throw new Problem("Your report is already under review.");
      await t
        .insert(reports)
        .values({ event: e.id, uid: u.id, reason: b.reason });
      return;
    }
    if (b.op === "join" || b.op === "waitlist") {
      const [cat] = await t
        .select()
        .from(categories)
        .where(eq(categories.name, e.category));
      if (!cat?.enabled) throw new Problem("This category is archived.");
      if (e.owner) {
        const [owner] = await t
          .select({ suspended: users.suspended })
          .from(users)
          .where(eq(users.id, e.owner));
        if (owner?.suspended) throw new Problem("Listing unavailable.");
      }

      if (
        !e.capacity ||
        e.owner === u.id ||
        +(e.deadline || e.start) <= Date.now()
      )
        throw new Problem("Registration unavailable.");
      const [existing] = await t
        .select()
        .from(actions)
        .where(
          and(
            eq(actions.event, e.id),
            eq(actions.uid, u.id),
            inArray(actions.kind, ["join", "pending"]),
          ),
        );
      if (existing) return;
      if (e.price && !destination(e.owner))
        throw new Problem(
          "Online payments are unavailable for this event.",
          409,
        );
      if (b.op === "join") {
        if (!b.consent || (e.students && !b.student))
          throw new Problem("Confirm consent and event eligibility.");
        if (e.question && !b.answer)
          throw new Problem("Answer the organizer’s question.");
        if (b.party > e.groupMax)
          throw new Problem("Group exceeds the registration limit.");
      }

      const [row] = await t
        .select({
          n: sql<number>`coalesce(sum(${actions.party}),0)`.mapWith(Number),
        })
        .from(actions)
        .where(and(eq(actions.event, e.id), eq(actions.kind, "join")));
      if (b.op === "waitlist") {
        if (row.n < e.capacity)
          throw new Problem("Seats available. Register directly.");
        await t
          .delete(actions)
          .where(
            and(
              eq(actions.event, e.id),
              eq(actions.uid, u.id),
              eq(actions.kind, "cancelled"),
            ),
          );
        await t
          .insert(actions)
          .values({ event: e.id, uid: u.id, kind: "waitlist" })
          .onConflictDoNothing();
        return;
      }
      await t
        .delete(actions)
        .where(
          and(
            eq(actions.event, e.id),
            eq(actions.uid, u.id),
            inArray(actions.kind, ["cancelled", "waitlist"]),
          ),
        );
      if (e.price) {
        const [held] = await t
          .select({
            n: sql<number>`coalesce(sum(${actions.party}),0)`.mapWith(Number),
          })
          .from(actions)
          .where(
            and(
              eq(actions.event, e.id),
              eq(actions.kind, "pending"),
              gt(actions.holdUntil, new Date()),
            ),
          );
        if (row.n + held.n + b.party > e.capacity)
          throw new Problem(
            "Other guests are checking out. Try again shortly.",
            409,
          );
      }
      if (row.n + b.party > e.capacity)
        throw new Problem("No places available.", 409);
      const seats = e.price
        ? null
        : (
            await t.execute(
              sql`select s from generate_series(1,${e.capacity}::int) s where s not in (select unnest(seats) from actions where event=${e.id} and kind='join') order by s limit ${b.party}`,
            )
          ).rows.map((x) => Number(x.s));
      if (seats && seats.length !== b.party)
        throw new Problem("Insufficient seats.", 409);
      await t.insert(actions).values({
        uid: u.id,
        event: e.id,
        party: b.party,
        answer: b.answer,
        holder: u.name,
        kind: e.price ? "pending" : "join",
        seats,
      });
      await notify(
        u.id,
        e.price
          ? "Payment pending · No seat reserved"
          : "Seat numbers: " + seats?.join(", ") + " · View in My Activity",
      );
      return;
    }
    if (b.op === "save")
      await t
        .insert(actions)
        .values({ uid: u.id, kind: "save", event: e.id })
        .onConflictDoNothing();
  });
}

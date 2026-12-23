import {
  pgTable,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  primaryKey,
  index,
} from "drizzle-orm/pg-core";
const id = () => integer().primaryKey().generatedAlwaysAsIdentity();
const date = () => timestamp({ withTimezone: true }).notNull();
export const users = pgTable("users", {
  id: id(),
  name: text().notNull(),
  email: text().unique().notNull(),
  hash: text().notNull(),
  area: text().notNull(),
  emailUpdates: boolean().default(false).notNull(),
  emailVerified: boolean().default(false).notNull(),
  reminders: boolean().default(true).notNull(),
  suspended: boolean().default(false).notNull(),
  verified: boolean().default(false).notNull(),
  admin: boolean().default(false).notNull(),
});
const uid = () =>
  integer()
    .notNull()
    .references(() => users.id);
export const sessions = pgTable("sessions", {
  token: text().primaryKey(),
  uid: uid(),
  expires: date(),
});
export const categories = pgTable("categories", {
  name: text().primaryKey(),
  label: text(),
  enabled: boolean().default(true).notNull(),
  position: integer().default(0).notNull(),
  symbol: text(),
  cover: text(),
  icon: integer().notNull(),
  photo: integer().notNull(),
});
export const events = pgTable(
  "events",
  {
    id: id(),
    created: date().defaultNow(),
    deadline: timestamp({ withTimezone: true }),
    contact: text().default("").notNull(),
    notes: text().default("").notNull(),
    feedback: text().default("").notNull(),
    requestId: text().unique(),
    owner: integer().references(() => users.id),
    title: text().notNull(),
    description: text().notNull(),
    organizer: text().notNull(),
    category: text()
      .notNull()
      .references(() => categories.name),
    venue: text().notNull(),
    area: text().notNull(),
    lat: doublePrecision().notNull(),
    lng: doublePrecision().notNull(),
    start: date(),
    end: date(),
    price: integer().notNull(),
    queueOpen: boolean().notNull().default(false),
    question: text().default("").notNull(),
    groupMax: integer().default(1).notNull(),
    capacity: integer().notNull(),
    students: boolean().notNull(),
    image: text().notNull(),
    status: text().default("pending").notNull(),
    meal: text().default("").notNull(),
    updated: date().defaultNow(),
  },
  (t) => [index("feed").on(t.status, t.end), index("mine").on(t.owner)],
);
const eventId = () =>
  integer()
    .notNull()
    .references(() => events.id);
export const actions = pgTable(
  "actions",
  {
    created: date().defaultNow(),
    answer: text().default("").notNull(),
    party: integer().default(1).notNull(),
    testPayment: boolean().default(false).notNull(),
    seats: integer().array(),
    holdUntil: timestamp({ withTimezone: true }),
    passCode: text().unique(),
    transactionId: text().unique(),
    holder: text(),
    attended: boolean().default(false).notNull(),
    uid: uid(),
    event: eventId(),
    kind: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.uid, t.event, t.kind] }),
    index("participants").on(t.event, t.kind),
  ],
);
export const payments = pgTable("payments", {
  transferStatus: text("transfer_status").default("pending").notNull(),
  transferId: text("transfer_id"),
  orderId: text("order_id").primaryKey(),
  paymentId: text("payment_id").unique(),
  uid: uid(),
  event: eventId(),
  amount: integer().notNull(),
  commission: integer().notNull(),
  account: text().notNull(),
  party: integer().notNull(),
  state: text().notNull(),
  expires: date(),
  created: date().defaultNow(),
  refundId: text("refund_id"),
  checked: timestamp({ withTimezone: true }),
  mode: text().notNull(),
});
export const reports = pgTable("reports", {
  id: id(),
  uid: uid(),
  event: eventId(),
  created: date().defaultNow(),
  resolution: text(),
  reason: text().notNull(),
});

export const messages = pgTable("messages", {
  id: id(),
  uid: uid(),
  event: eventId(),
  body: text().notNull(),
  created: date().defaultNow(),
  delivery: text().notNull().default("new"),
  reminderKey: text().unique(),
  seen: boolean().default(false).notNull(),
});
export const audit = pgTable("audit", {
  id: id(),
  uid: uid(),
  event: eventId(),
  body: text().notNull(),
  created: date().defaultNow(),
});
export const photos = pgTable("photos", {
  key: text().primaryKey(),
  uid: uid(),
  data: text().notNull(),
  storage: text().notNull().default("db"),
  created: date().defaultNow(),
});

export const localities = pgTable("localities", {
  name: text().primaryKey(),
  lat: doublePrecision().notNull(),
  lng: doublePrecision().notNull(),
});
export const limits = pgTable("limits", {
  key: text().primaryKey(),
  hits: integer().default(1).notNull(),
  expires: date(),
});
export const codes = pgTable("codes", {
  token: text().primaryKey(),
  uid: uid(),
  purpose: text().notNull(),
  expires: date(),
});

export const queue = pgTable(
  "queue",
  {
    id: id(),
    event: integer()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    uid: integer().references(() => users.id, { onDelete: "cascade" }),
    status: text().default("waiting").notNull(),
    created: date().defaultNow(),
    called: timestamp({ withTimezone: true }),
    finished: timestamp({ withTimezone: true }),
  },
  (t) => [index("queue_order").on(t.event, t.status, t.id)],
);
export const devices = pgTable("devices", {
  endpoint: text().primaryKey(),
  sessionToken: text().references(() => sessions.token, {
    onDelete: "cascade",
  }),
  uid: integer()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  auth: text().notNull(),
  key: text().notNull(),
});
export const versions = pgTable("versions", {
  id: id(),
  event: integer()
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  created: date().defaultNow(),
  snapshot: text().notNull(),
});
export const metrics = pgTable("metrics", {
  key: text().primaryKey(),
  requests: integer().notNull().default(0),
  errors: integer().notNull().default(0),
  elapsed: integer().notNull().default(0),
});

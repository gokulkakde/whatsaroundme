import { db } from "@/db";
import { actions, queue, metrics, versions } from "@/db/schema";
import { desc, inArray, sql } from "drizzle-orm";
import type { State } from "./local";

export async function insights(
  items: {
    id: number;
    owner: number | null;
    queueOpen: boolean;
    status: string;
    start: Date;
    deadline: Date | null;
  }[],
  user: State["user"],
) {
  const managed = items
    .filter((e) => user && (user.admin || user.id === e.owner))
    .map((e) => e.id);
  const open = items.filter((e) => e.queueOpen).map((e) => e.id);
  const acceptingRequests = new Set(
    items
      .filter(
        (e) =>
          e.status === "published" && +(e.deadline ?? e.start) > Date.now(),
      )
      .map((e) => e.id),
  );
  const [counts, entries, edits, monitor] = await Promise.all([
    managed.length
      ? db
          .select({
            event: actions.event,
            kind: actions.kind,
            attended: actions.attended,
            party: actions.party,
            created: actions.created,
          })
          .from(actions)
          .where(inArray(actions.event, managed))
      : [],
    open.length
      ? db
          .select()
          .from(queue)
          .where(inArray(queue.event, open))
          .orderBy(queue.id)
      : [],
    managed.length
      ? db
          .select()
          .from(versions)
          .where(inArray(versions.event, managed))
          .orderBy(desc(versions.id))
          .limit(50)
      : [],
    user?.admin
      ? db
          .select()
          .from(metrics)
          .where(sql`${metrics.key}=current_date::text`)
      : [],
  ]);
  const stats: NonNullable<State["stats"]> = {};
  for (const a of counts) {
    const x = (stats[a.event] ??= {
      saved: 0,
      waiting: 0,
      attended: 0,
      cancelled: 0,
      pending: 0,
      trend: Array(7).fill(0),
    });
    if (a.kind === "save") x.saved++;
    if (a.kind === "cancelled") x.cancelled++;
    if (a.kind === "pending" && acceptingRequests.has(a.event))
      x.pending += a.party;
    if (a.kind === "waitlist") x.waiting++;
    if (a.kind === "join") {
      if (a.attended) x.attended += a.party;
      const age = Math.floor((Date.now() - +a.created) / 86400000);
      if (age >= 0 && age < 7) x.trend[6 - age] += a.party;
    }
  }
  const queues: NonNullable<State["queues"]> = {};
  for (const a of entries) {
    const q = (queues[a.event] ??= {
      waiting: 0,
      called: 0,
      served: 0,
      minutes: 0,
    });
    if (a.status === "done" && a.finished && a.called) {
      q.served++;
      q.minutes += (+a.finished - +a.called) / 60000;
    }
    if (a.status === "waiting" || a.status === "called") {
      if (user && a.uid === user.id)
        q.mine = {
          id: a.id,
          status: a.status,
          ahead: a.status === "called" ? 0 : q.waiting + q.called,
        };
      if (a.status === "waiting") {
        q.waiting++;
        if (managed.includes(a.event)) q.next ??= a.id;
      } else {
        q.called++;
        q.serving = a.id;
      }
    }
  }
  for (const q of Object.values(queues))
    q.minutes = q.served ? Math.max(1, Math.round(q.minutes / q.served)) : 0;
  const m = monitor[0];
  return {
    stats,
    queues,
    revisions: edits.map((v) => {
      const { title, venue, start, description } = JSON.parse(v.snapshot);
      return {
        event: v.event,
        created: v.created,
        title,
        venue,
        start,
        description,
      };
    }),
    operations: m
      ? {
          requests: m.requests,
          errors: m.errors,
          ms: Math.round(m.elapsed / m.requests),
        }
      : undefined,
  };
}

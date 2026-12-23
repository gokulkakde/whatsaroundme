import { useState } from "react";
import { time, when, type State, type Listing } from "./local";
type Run = (
  op: string,
  data: Record<string, unknown>,
  after?: string,
  msg?: string,
) => void;
export function Line({
  e,
  state,
  run,
  manager,
}: {
  e: Listing;
  state: State;
  run: Run;
  manager: boolean;
}) {
  const q = state.queues?.[e.id];
  const action = (action: string, ticket?: number) =>
    run("queue", { id: e.id, action, ticket });
  if (!e.queueOpen)
    return manager ? (
      <button className="outlineBtn" onClick={() => action("open")}>
        Open walk-in queue
      </button>
    ) : null;
  return (
    <section className="info">
      <h3>Live queue</h3>
      <p role="status">
        {q?.serving ? "Now serving #" + q.serving + " · " : ""}
        {q?.waiting || 0} waiting · {q?.served || 0} served
      </p>
      {manager ? (
        <div className="tools">
          {q?.serving ? (
            <>
              <button onClick={() => action("done", q.serving)}>
                Finish #{q.serving}
              </button>
              <button onClick={() => action("skip", q.serving)}>Skip</button>
            </>
          ) : q?.next ? (
            <button onClick={() => action("call", q.next)}>
              Call #{q.next}
            </button>
          ) : (
            <button onClick={() => action("close")}>Close queue</button>
          )}
          <button onClick={() => action("walkin")}>Add walk-in</button>
        </div>
      ) : q?.mine ? (
        <>
          <strong>
            Number #{q.mine.id} ·{" "}
            {q.mine.status === "called"
              ? "It’s your turn"
              : q.mine.ahead + " ahead"}
          </strong>
          {q.mine.status === "waiting" && (
            <>
              {!!q.minutes && (
                <span>
                  About {q.mine.ahead * q.minutes} min based on service so far
                </span>
              )}
              <button onClick={() => action("leave")}>Leave queue</button>
            </>
          )}
        </>
      ) : (
        <button className="primary" onClick={() => action("join")}>
          {state.user ? "Join queue" : "Sign in to join"}
        </button>
      )}
    </section>
  );
}
export function Analytics({ state, admin }: { state: State; admin: boolean }) {
  const [expanded, toggle] = useState(false);
  const mine = state.items.filter((e) => admin || e.owner === state.user?.id);
  const rows = mine.map((e) => ({ e, s: state.stats?.[e.id] }));
  const seats = mine.reduce((sum, e) => sum + e.count, 0);
  const total = (
    k: "saved" | "waiting" | "attended" | "pending" | "cancelled",
  ) => rows.reduce((n, r) => n + (r.s?.[k] || 0), 0);
  const trend = Array.from({ length: 7 }, (_, i) =>
    rows.reduce((sum, r) => sum + (r.s?.trend[i] || 0), 0),
  );
  return (
    <section className="analytics">
      <button
        className="link"
        aria-expanded={expanded}
        onClick={() => toggle(!expanded)}
      >
        {expanded ? "Hide" : "Show"} attendance & analytics{" "}
        {expanded ? "−" : "+"}
      </button>
      {expanded && (
        <>
          <div className="metrics">
            {[
              [seats, "Booked seats"],
              [total("saved"), "Bookmarks"],
              [total("attended"), "Checked in"],
              [total("waiting"), "Waitlisted"],
              [total("pending"), "Awaiting payment"],
              [total("cancelled"), "Cancellations"],
            ].map(([n, k]) => (
              <span key={k}>
                <b>{n}</b>
                {k}
              </span>
            ))}
          </div>
          <h3>Current bookings made in the last 7 days</h3>
          <div className="trend">
            {trend.map((count, i) => (
              <div key={i}>
                {count}
                <b
                  style={{
                    height: 5 + (65 * count) / Math.max(1, ...trend) + "px",
                  }}
                />
                {i === 6 ? "24h" : 6 - i + "d ago"}
              </div>
            ))}
          </div>
          <div className="reportTable">
            <table>
              <caption>Event breakdown</caption>
              <thead>
                <tr>
                  {[
                    "Event",
                    "Booked",
                    "Fill",
                    "Checked in",
                    "Saved",
                    "Waiting",
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ e, s }) => (
                  <tr key={e.id}>
                    <td>
                      {e.title} · {when(e.start)}
                    </td>
                    <td>{e.count}</td>
                    <td>
                      {e.capacity
                        ? Math.round((e.count / e.capacity) * 100) + "%"
                        : "Walk-in"}
                    </td>
                    <td>{s?.attended || 0}</td>
                    <td>{s?.saved || 0}</td>
                    <td>{s?.waiting || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {admin && state.operations && (
            <p>
              API today · {state.operations.requests} requests ·{" "}
              {state.operations.ms} ms average · {state.operations.errors}{" "}
              server errors
            </p>
          )}
        </>
      )}
    </section>
  );
}
export function History({ state, e }: { state: State; e: Listing }) {
  const rows = state.revisions?.filter((r) => r.event === e.id);
  if (!rows?.length) return null;
  return (
    <details>
      <summary>Earlier versions ({rows.length})</summary>
      {rows.map((r) => (
        <div className="info" key={r.created}>
          <small>
            Replaced {when(r.created)} · {time(r.created)}
          </small>
          <strong>{r.title}</strong>
          {r.venue} · {when(r.start)} {time(r.start)}
          <p>{r.description}</p>
        </div>
      ))}
    </details>
  );
}

import { useEffect, useState, useRef } from "react";
import {
  Download,
  Navigation,
  Printer,
  TicketCheck,
  MapPin,
  Clock,
  CalendarDays,
  CheckCircle2,
} from "lucide-react";
import { type State, type Listing, time, directions, day } from "./local";
import { useWords } from "./language";
type Booking = State["history"][number];
const date = (date: string) =>
  new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
export function validPass(e: Listing, a: Booking, now: number) {
  return (
    a.kind === "join" &&
    !!a.passCode &&
    e.price > 0 &&
    !!a.transactionId &&
    !a.attended &&
    e.status === "published" &&
    e.meal !== "Completed" &&
    Date.parse(e.end) > now
  );
}
function QR({ code, ready }: { code: string; ready: (ok: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    import("qrcode")
      .then((q) => {
        if (canvas.current && live)
          return q.toCanvas(canvas.current, code, {
            errorCorrectionLevel: "M",
            width: 296,
            margin: 4,
            color: { dark: "#171433", light: "#ffffff" },
          });
      })
      .then(() => {
        if (live) ready(true);
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [code, ready]);
  return error ? (
    <p role="alert">QR unavailable. Show your pass ID.</p>
  ) : (
    <canvas ref={canvas} aria-label="Entry QR code" role="img" />
  );
}
function Ticket({
  e,
  a,
  name,
  details,
}: {
  e: Listing;
  a: Booking;
  name: string;
  details: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false),
    [failed, error] = useState(false),
    [working, wait] = useState(false);
  const t = useWords();
  const code = a.passCode!;
  async function save() {
    if (!ref.current) return;
    wait(true);
    error(false);
    try {
      const { toPng } = await import("html-to-image");
      const href = await toPng(ref.current, {
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        cacheBust: false,
      });
      const link = document.createElement("a");
      link.href = href;
      link.download = "Localo-" + code.slice(0, 11) + ".png";
      link.click();
    } catch {
      error(true);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="passFrame">
      <div className="admission" ref={ref}>
        <div className="passMain">
          <div className="passTop">
            <svg
              className="contours"
              viewBox="0 0 340 200"
              fill="none"
              aria-hidden="true"
            >
              {Array.from({ length: 26 }, (_, i) => (
                <path
                  key={i}
                  stroke="currentColor"
                  d={
                    "M " +
                    (40 + i * 7) +
                    " 235 C " +
                    (60 + i * 7) +
                    " 30, " +
                    (300 + i * 5) +
                    " 240, " +
                    (250 + i * 5) +
                    " -45"
                  }
                />
              ))}
            </svg>
            <div className="passRow">
              <b>
                <TicketCheck />
                Localo
              </b>
              <span>
                <CheckCircle2 />
                {t("Confirmed")}
              </span>
            </div>
            <small>
              {a.testPayment ? "TEST PAYMENT" : e.category} /{" "}
              {t("Registration pass")}
            </small>
            <h2>{e.title}</h2>
            <div className="byline">{e.organizer}</div>
          </div>
          <div className="passBody">
            <div className="passFields">
              <div>
                <small>{t("Pass holder")}</small>
                {a.holder || name}
              </div>
              <div>
                <small>{t("Admit")}</small>
                {String(a.party).padStart(2, "0")}{" "}
                {a.party === 1 ? t("guest") : t("guests")}
              </div>
              <div>
                <small>
                  <CalendarDays />
                  {t("Date")}
                </small>
                {date(e.start)}
              </div>
              <div>
                <small>
                  <Clock />
                  {t("Time")} · IST
                </small>
                {time(e.start)} –{" "}
                {day(e.start) !== day(e.end) && date(e.end) + " "}
                {time(e.end)}
              </div>
            </div>
            <div>
              <small>
                <MapPin />
                {t("Venue")}
              </small>
              {e.venue}, {e.area}
            </div>
            <p>
              {e.description.length > 240
                ? e.description.slice(0, 237) + "…"
                : e.description}
            </p>
            <div className="passFields">
              <div>
                <small>{t("Transaction ID")}</small>
                {a.transactionId || "N/A · " + t("Free entry")}
              </div>
              <div>
                <small>{t("Total")}</small>₹
                {(e.price * a.party).toLocaleString("en-IN")}
              </div>
            </div>
          </div>
        </div>
        <div className="stub">
          <strong>{t("ENTRY ONLY")}</strong>
          <QR code={code} ready={setReady} />
          <small>{t("Pass ID")}</small>
          <code>{code}</code>
          <p>
            {!a.testPayment
              ? e.students
                ? t("Bring your student ID")
                : t("Present at the entrance")
              : t("Demo · Not valid for entry")}
          </p>
        </div>
      </div>
      <div className="passActions">
        <button className="primary" disabled={!ready || working} onClick={save}>
          <Download />
          {working ? "Saving…" : t("Download PNG")}
        </button>
        <button
          onClick={() => {
            ref.current?.classList.add("printing");
            try {
              window.print();
            } finally {
              ref.current?.classList.remove("printing");
            }
          }}
        >
          <Printer />
          {t("Print")}
        </button>
        <a href={directions(e)} target="_blank">
          <Navigation />
          {t("Get directions")}
        </a>
        <button onClick={details}>{t("View details")}</button>
      </div>
      {failed && (
        <p role="alert">Couldn’t save this pass. Choose Print to save a PDF.</p>
      )}
    </section>
  );
}
export function Wallet({
  state,
  now,
  focus,
  details,
  login,
  discover,
}: {
  state: State;
  now: number;
  focus: number;
  details: (id: number) => void;
  login: () => void;
  discover: () => void;
}) {
  const t = useWords();
  const bookings = state.history
    .filter((a) => ["join", "pending", "cancelled"].includes(a.kind))
    .flatMap((a) => {
      const e = state.items.find((x) => x.id === a.event);
      if (!e || !e.price) return [];
      const group = validPass(e, a, now)
        ? "Upcoming"
        : a.kind === "pending" &&
            e.status === "published" &&
            Date.parse(e.deadline || e.start) > now
          ? "Pending"
          : "Past";
      return [{ e, a, group }];
    })
    .sort(
      (a, b) =>
        Number(b.e.id === focus) - Number(a.e.id === focus) ||
        a.e.start.localeCompare(b.e.start),
    );
  const [section, pick] = useState(
    bookings.find((b) => b.e.id === focus)?.group || "Upcoming",
  );
  return (
    <div className="wallet">
      <h1>{t("My passes")}</h1>
      {!state.user ? (
        <div className="empty">
          <p>{t("Sign in to access your event passes.")}</p>
          <button className="primary" onClick={login}>
            {t("Sign in")}
          </button>
        </div>
      ) : (
        <>
          <div className="tools">
            {["Upcoming", "Pending", "Past"].map((s) => (
              <button
                key={s}
                className={s === section ? "picked" : ""}
                aria-pressed={section === s}
                onClick={() => pick(s)}
              >
                {t(s)} · {bookings.filter((b) => b.group === s).length}
              </button>
            ))}
          </div>
          {!bookings.some((b) => b.group === section) && (
            <div className="empty">
              <TicketCheck />
              <h2>
                {section === "Upcoming"
                  ? t("No active passes")
                  : section === "Pending"
                    ? t("No pending bookings")
                    : t("No past passes")}
              </h2>
              <p>{t("Confirmed event passes appear here.")}</p>
              <button className="primary" onClick={discover}>
                {t("Discover")}
              </button>
            </div>
          )}
          {bookings
            .filter((b) => b.group === section)
            .map(({ e, a, group }) =>
              group === "Upcoming" ? (
                <Ticket
                  key={a.passCode}
                  a={a}
                  e={e}
                  name={state.user!.name}
                  details={() => details(e.id)}
                />
              ) : (
                <div className="info" key={e.id}>
                  <strong>{e.title}</strong>
                  <p>
                    {date(e.start)} · {e.venue}
                  </p>
                  <p>
                    {group === "Pending"
                      ? t("Payment pending") +
                        " · ₹" +
                        e.price * a.party +
                        " · " +
                        (a.holdUntil && Date.parse(a.holdUntil) > now
                          ? "Seats temporarily held"
                          : "No seat reserved")
                      : a.kind === "cancelled" || e.status === "cancelled"
                        ? t("Cancelled")
                        : a.attended
                          ? t("Checked in")
                          : a.kind === "pending"
                            ? t("Payment window closed")
                            : t("Expired")}
                  </p>
                  <button className="link" onClick={() => details(e.id)}>
                    {t("View details")}
                  </button>
                </div>
              ),
            )}
        </>
      )}
    </div>
  );
}

"use client";
import { Categories, CategoryEditor } from "@/features/categories";
import { directions, calendar, registrationClosed } from "@/features/local";
import { PushButton } from "@/features/push";
import "./pass.css";
import { Language, translate, type Locale } from "@/features/language";
import { pay, checkOrder, Ledger } from "@/features/checkout";
import { Wallet, validPass } from "@/features/wallet";
import { Analytics, Line, History } from "@/features/operations";
import { AccountForm, Roster, download } from "@/features/management";
import { defaults, dates, results } from "@/features/discovery";
import { useMemo } from "react";
import Image from "next/image";
import { useState, useEffect, useCallback, useRef, ReactNode } from "react";
import {
  MapPin,
  Compass,
  Bookmark,
  Ticket,
  WalletCards,
  Plus,
  ChevronDown,
  Search,
  SlidersHorizontal,
  CalendarDays,
  X,
  LocateFixed,
  Share2,
  Navigation,
  ArrowUpRight,
  UserRound,
  Check,
  Map as MapIcon,
  Flag,
  Sun,
  Moon,
  LogOut,
  ChevronRight,
} from "lucide-react";
import {
  areas,
  day,
  distance,
  Listing,
  State,
  time,
  when,
} from "@/features/local";
import { Submission } from "@/features/submit";
import { useLiveLocation } from "@/features/location";
import { nearbyArea, formatDistance, inNagpur } from "@/features/local";
import MapView from "@/features/map";
function readPreference(name: string) {
  try {
    return localStorage.getItem(name) || "";
  } catch {
    return "";
  }
}
function writePreference(name: string, value: string) {
  try {
    localStorage.setItem(name, value);
  } catch {
    /* Browsing remains available without persistence. */
  }
}
function eventFromUrl() {
  return Number(
    new URLSearchParams(location.search).get("event") ||
      location.pathname.match(/^\/events\/(\d+)/)?.[1] ||
      0,
  );
}
const routes = [
  "discover",
  "map",
  "saved",
  "activity",
  "organizer",
  "admin",
  "passes",
];
const tabs = ["Discover", "Map View", "Saved", "My Activity", "Passes"],
  icons = [Compass, MapIcon, Bookmark, Ticket, WalletCards];
const sign = ["Sign in", "Create account"];
const active = (e: Listing) =>
  e.meal !== "Completed" &&
  e.status === "published" &&
  +new Date(e.end) > Date.now();
const ongoing = (e: Listing) => active(e) && +new Date(e.start) <= Date.now();
const remaining = (e: Listing) =>
  Math.max(0, e.capacity - e.count - (e.held || 0));
const fee = (e: Listing) => (e.price ? "₹" + e.price : "Free");
const options = (a: string[]) =>
  a.map((x) => (
    <option key={x} value={x}>
      {x}
    </option>
  ));
function Dialog({
  children,
  close,
}: {
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="Localo"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="inside">
        <button className="round close" aria-label="Close" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}
export default function Home() {
  const [locale, setLocale] = useState<Locale>("en");
  const t = (name: string) => translate(locale, name);
  const [batch, setBatch] = useState<{
    key: string;
    items: Listing[];
    more: boolean;
  } | null>(null);
  const [cursor, seek] = useState({ key: "", offset: 0 });
  const [searchError, searchFailed] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [focus, prioritize] = useState(0);
  const [state, set] = useState<State>({
      areas,
      mail: false,
      history: [],
      accounts: [],
      inbox: [],
      log: [],
      items: [],
      cats: [],
      saved: [],
      joined: [],
      flags: [],
      user: null,
    }),
    [loaded, load] = useState(false),
    [page, go] = useState(0),
    [category, cat] = useState("All Events"),
    [search, type] = useState(""),
    [query, find] = useState(""),
    [filter, apply] = useState(defaults),
    [area, locate] = useState("Nagpur"),
    [modal, show] = useState(""),
    [selected, select] = useState(0),
    [error, err] = useState(""),
    [busy, wait] = useState(false),
    [notice, tell] = useState(""),
    [people, list] = useState<
      {
        uid: number;
        passCode: string | null;
        seats: number[] | null;
        holder: string | null;
        party: number;
        answer: string;
        attended: boolean;
        name: string;
        email: string;
      }[]
    >([]),
    [dark, theme] = useState(false),
    [next, resume] = useState(""),
    [meal, choose] = useState("All meals");
  const [segment, segmentTo] = useState("All"),
    [stale, mark] = useState(false),
    [bounds, setBounds] = useState<number[] | null>(null),
    [undo, remember] = useState(0),
    [edit, editing] = useState(0),
    [limit, more] = useState(24);
  const [navigation] = useState(() => {
    let seq = 0;
    const scroll = new Map<number, number>();
    return { scroll, begin: () => ++seq, current: () => seq };
  });
  const label = (name: string) =>
    state.cats.find((c) => c.name === name)?.label || name;
  const [now, tick] = useState(0);
  const paymentStatus = (e: Listing) =>
    t(registrationClosed(e, now) ? "Payment window closed" : "Payment pending");
  const gps = useLiveLocation();
  const user = state.user,
    point = gps.fix?.point ?? state.areas[area] ?? areas.Nagpur;
  const nearby = gps.fix ? nearbyArea(point, state.areas) : "";
  const locationLabel = gps.fix
    ? nearby
      ? "Near " + nearby
      : point.map((n) => n.toFixed(4)).join(", ")
    : area;
  const popup = (s = "") => {
    if (s === "Register") setQuantity(1);
    err("");
    if (!s && eventFromUrl())
      history.replaceState(null, "", "/?view=" + routes[page]);
    show(s);
  };
  const details = (i: number) => {
    history.pushState(null, "", "/?view=" + routes[page] + "&event=" + i);
    select(i);
    popup("Details");
  };
  const reload = useCallback(
    async (initial = false, restore = false) => {
      const seq = navigation.begin();
      const r = await fetch("/api/v1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "context", id: eventFromUrl() }),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      const body = await r.json();
      if (!body.success) throw Error(body.message);
      const data: State = body.data;
      if (seq !== navigation.current()) return;
      mark(false);
      set(data);
      cat((prev) =>
        prev === "All Events" ||
        data.cats.some((c) => c.enabled && c.name === prev)
          ? prev
          : "All Events",
      );
      if (!data.user) {
        list([]);
        show((previous) =>
          [
            "Participants",
            "Profile",
            "List",
            "Register",
            "Accounts",
            "Categories",
            "Password",
            "Announce",
            "Log",
            "Inbox",
          ].includes(previous)
            ? "Sign in"
            : previous,
        );
      }

      load(true);
      tick(Date.now());
      if (!initial && data.user && restore) {
        locate(data.user.area);
      }
      if (initial) {
        locate(
          data.user?.area ||
            (Object.hasOwn(data.areas, readPreference("area"))
              ? readPreference("area")
              : "Nagpur"),
        );
        const lang = readPreference("language");
        if (lang === "mr" || lang === "hi") setLocale(lang);
        theme(readPreference("theme") === "dark");
        go(
          Math.max(
            0,
            routes.indexOf(
              new URLSearchParams(location.search).get("view") || "",
            ),
          ),
        );
        const id = eventFromUrl();
        if (id && !data.items.some((e) => e.id === id))
          err("This event is unavailable or has ended.");
        if (id && data.items.some((e) => e.id === id)) {
          select(id);
          show("Details");
        }
      }
    },
    [navigation],
  );
  useEffect(() => {
    const timer = setTimeout(
      () =>
        reload(true).catch(() =>
          err("Could not load events. Check your connection."),
        ),
      0,
    );
    const restore = () => {
      const params = new URLSearchParams(location.search);
      go(Math.max(0, routes.indexOf(params.get("view") || "")));
      const id = eventFromUrl();
      select(id);
      show(id ? "Details" : "");
      segmentTo("All");
    };
    const offline = () => mark(true);
    window.addEventListener("offline", offline);
    const sync = () => {
      if (!document.hidden) reload().catch(() => mark(true));
    };
    window.addEventListener("popstate", restore);
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", sync);
    const refresh = setInterval(() => {
      tick(Date.now());
      sync();
    }, 60000);
    return () => {
      window.removeEventListener("popstate", restore);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", sync);
      clearTimeout(timer);
      clearInterval(refresh);
    };
  }, [reload]);
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => tell(""), 3200);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  useEffect(() => {
    const t = setTimeout(() => find(search.trim()), 220);
    return () => clearTimeout(t);
  }, [search]);
  function reset() {
    cat("All Events");
    type("");
    find("");
    apply(defaults);
    choose("All meals");
  }
  function navigate(i: number) {
    navigation.scroll.set(page, window.scrollY);
    if (i === 6) navigation.scroll.set(i, 0);
    popup();
    history.pushState(null, "", "/?view=" + routes[i]);
    segmentTo("All");
    setBounds(null);
    more(24);
    go(i);
    requestAnimationFrame(() =>
      window.scrollTo(0, navigation.scroll.get(i) || 0),
    );
  }
  function gate(dest: string) {
    resume(dest);
    popup("Sign in");
  }
  async function payment(id: number, order?: string) {
    if (!user) return;
    wait(true);
    popup();
    try {
      const status = order ? await checkOrder(order) : await pay(id, user);
      await reload();
      if (status === "paid") {
        const event = order
          ? state.transactions?.find((p) => p.order_id === order)?.event
          : id;
        prioritize(event || 0);
        navigate(6);
        tell("Payment confirmed");
      } else {
        if (id) details(id);
        tell(
          status === "created"
            ? "Payment pending. Check My Activity before retrying."
            : status === "expired"
              ? "Checkout expired."
              : "Payment status: " + status.replaceAll("_", " "),
        );
      }
    } catch (e) {
      await reload().catch(() => mark(true));
      err(
        e instanceof Error
          ? e.message
          : "Check My Activity before trying again.",
      );
    } finally {
      wait(false);
    }
  }
  async function run(
    op: string,
    data: Record<string, unknown> = {},
    after?: string,
    msg?: string,
  ) {
    if (busy) {
      tell("Please wait for the current action to finish.");
      return;
    }
    if (
      !user &&
      !["login", "signup", "forgot", "reset", "verify"].includes(op)
    ) {
      gate(modal || "");
      return;
    }
    wait(true);
    err("");
    try {
      const result = await (
        await fetch("/api/v1", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify({ ...data, op }),
        })
      ).json();
      if (!result.success) {
        if (result.message === "Please sign in again.") {
          await reload();
          gate("");
        }
        throw Error(result.message);
      }
      if (["logout", "logoutAll", "password", "deleteAccount"].includes(op)) {
        gps.stop();
        list([]);
        setBatch(null);
        set((prev) => ({
          ...prev,
          user: null,
          items: [],
          inbox: [],
          history: [],
          flags: [],
          accounts: [],
          log: [],
          saved: [],
          joined: [],
        }));
      }
      if (op === "participants") list(result.data);
      else
        await reload(false, op === "login").catch(() => {
          mark(true);
          err("Change saved. Refresh to see updated data.");
        });
      if (["profile", "signup"].includes(op)) {
        locate(String(data.area));
        writePreference("area", String(data.area));
      }
      if (["logout", "logoutAll", "password", "deleteAccount"].includes(op))
        navigate(0);
      if (op === "create") {
        try {
          sessionStorage.removeItem("draft-" + user?.id + "-" + edit);
        } catch {}
        navigate(4);
      }
      if (after === "Save") {
        const saved = await fetch("/api/v1", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op: "save", id: selected }),
        });
        if (!saved.ok) throw Error("Could not save this event.");
        await reload();
        popup();
        tell("Added to Saved");
        return;
      }
      if (op === "join" && item?.price) {
        await payment(item.id);
        return;
      }
      if (after !== undefined && op !== "create") popup(after);
      if (op === "unsave") remember(Number(data.id));
      if (op === "queue" && result.data?.ticket)
        tell("Queue number #" + result.data.ticket);
      if (msg) tell(msg);
    } catch (e) {
      err(e instanceof Error ? e.message : "Please retry.");
    } finally {
      wait(false);
    }
  }
  const discovery = page <= 1;
  const key = JSON.stringify({
    op: "browse",
    point: point.map((n) => Number(n.toFixed(3))),
    roundedOrigin: true,
    query: query.slice(0, 160),
    filter,
    category,
    meal,
  });
  const offset = cursor.key === key ? cursor.offset : 0;
  const batchId = key + ":" + offset;
  useEffect(() => {
    if (!loaded || !discovery) return;
    const abort = new AbortController();
    fetch("/api/v1", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
      body: JSON.stringify({ ...JSON.parse(key), offset }),
    })
      .then((r) => r.json())
      .then((response) => {
        if (!response.success) throw Error();
        if (!abort.signal.aborted) {
          setBatch({ ...response.data, key: batchId });
          searchFailed(false);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) searchFailed(true);
      });
    return () => abort.abort();
  }, [key, batchId, offset, loaded, discovery, state]);
  const items = useMemo(() => {
    const all = new Map<number, Listing>();
    for (const e of batch?.items || []) all.set(e.id, e);
    for (const e of state.items) all.set(e.id, e);
    return Array.from(all.values()).map((e) => ({
      ...e,
      km: distance(point, e.lat, e.lng),
    }));
  }, [batch, state.items, point]);
  const item = items.find((e) => e.id === selected);
  const showLine =
    modal === "Details" && !!item && !item.capacity && ongoing(item);
  useEffect(() => {
    if (!showLine) return;
    const sync = () => {
      if (!document.hidden) reload().catch(() => mark(true));
    };
    const first = setTimeout(sync, 0),
      timer = setInterval(sync, 10000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [showLine, selected, reload]);
  const visible = useMemo(
    () =>
      discovery && batch?.key === batchId
        ? batch.items
            .map((e) => ({ ...e, km: distance(point, e.lat, e.lng) }))
            .filter((e) => !filter.radius || e.km <= parseInt(filter.radius))
            .sort((a, b) => (filter.sort === "Nearest first" ? a.km - b.km : 0))
        : results({
            items,
            state,
            now,
            page,
            category,
            filter,
            meal,
            segment,
            query,
          }),
    [
      items,
      state,
      now,
      page,
      category,
      filter,
      meal,
      segment,
      query,
      discovery,
      batch,
      batchId,
      point,
    ],
  );
  const cards =
    page === 1 && bounds
      ? visible.filter((e) => bounds.includes(e.id))
      : visible;
  function bookmark(e: Listing) {
    const saved = state.saved.includes(e.id);
    return (
      <button
        className={"round save " + (saved ? "marked" : "")}
        aria-label={saved ? "Remove bookmark" : "Save event"}
        onClick={() =>
          !user
            ? (select(e.id), gate("Save"))
            : run(
                saved ? "unsave" : "save",
                { id: e.id },
                undefined,
                saved ? "Removed from Saved" : "Added to Saved",
              )
        }
      >
        <Bookmark fill={saved ? "currentColor" : "none"} />
      </button>
    );
  }
  function photo(e: Listing) {
    return (
      <div className="photo">
        <Image
          width={634}
          height={354}
          unoptimized
          loading="lazy"
          alt={e.title + " cover"}
          referrerPolicy="no-referrer"
          src={e.image}
          onError={(ev) => {
            ev.currentTarget.onerror = null;
            ev.currentTarget.src = "/7.svg";
          }}
        />
        <span className={"price " + (!e.price ? "free" : "")}>{fee(e)}</span>
        {(active(e) || state.saved.includes(e.id)) && bookmark(e)}
      </div>
    );
  }
  function meta(e: Listing) {
    return (
      <>
        <div className="date">
          <CalendarDays />
          {when(e.start)} <b>·</b> {time(e.start)}
        </div>
        <h3>{e.title}</h3>
        <div className="venue">
          <MapPin />
          <span>{e.venue}</span>
          <em>·</em>
          <b className="eventDistance" title="Straight-line distance">
            {formatDistance(e.km)}
          </b>
        </div>
      </>
    );
  }
  const chosen = Object.values(filter).some((v) => v && v !== "Recommended"),
    title =
      page >= 2
        ? [
            "Saved events",
            "My registrations",
            "My listings",
            "Review submissions & reports",
          ][page - 2]
        : query
          ? `Results for “${query}”`
          : category === "All Events"
            ? "Happening near you"
            : label(category) + " near you";
  const nav = tabs.map((name, index) => {
    const Icon = icons[index];
    const i = index === 4 ? 6 : index;
    return (
      <button
        key={name}
        aria-current={page === i ? "page" : undefined}
        className={page === i ? "on" : ""}
        onClick={() => navigate(i)}
      >
        <Icon />
        {t(name)}
      </button>
    );
  });
  const locateButton = (
    <button className="location" onClick={() => popup("Location")}>
      <MapPin />
      <span>{locationLabel}</span>
      <ChevronDown />
    </button>
  );
  const listEvent = () => {
    editing(0);
    if (user) popup("List");
    else gate("List");
  };
  function changeArea(a: string) {
    gps.stop();
    setBounds(null);
    locate(a);
    writePreference("area", a);
    popup();
  }
  const changeTheme = () => {
    theme(!dark);
    writePreference("theme", dark ? "light" : "dark");
  };
  function changeMeal(id: number, meal: string) {
    void run("meal", { id, meal });
  }
  function renderDetails(e: Listing) {
    const booking = state.history.find(
      (a) => a.event === e.id && ["pending", "join"].includes(a.kind),
    );
    const joined = state.joined.includes(e.id),
      waiting = state.history.some(
        (a) => a.kind === "waitlist" && a.event === e.id,
      ),
      manager = user && (user.admin || user.id === e.owner);
    return (
      <>
        <div className="cover">{photo(e)}</div>
        <div className="row between">
          <strong className="tag">{label(e.category)}</strong>
          <button
            className="row"
            onClick={async () => {
              const url = location.origin + "/events/" + e.id;
              try {
                await navigator.clipboard.writeText(url);
                tell("Event link copied");
              } catch {
                prompt("Copy event link", url);
              }
            }}
          >
            <Share2 />
            {t("Share")}
          </button>
        </div>
        <h2>{e.title}</h2>
        <p>
          {e.owner
            ? e.verified
              ? "Verified organizer"
              : "Community submitted"
            : "Demo listing • Not a verified event"}{" "}
          · {e.organizer}
        </p>
        <div className="info">
          <strong>
            <CalendarDays />
            {new Date(e.start).toLocaleDateString("en-IN", {
              dateStyle: "medium",
              timeZone: "Asia/Kolkata",
            })}{" "}
            · {time(e.start)} –{" "}
            {day(e.start) !== day(e.end) ? day(e.end) + " " : ""}
            {time(e.end)} IST
          </strong>
          {active(e) ? (
            <a href={directions(e)} target="_blank">
              <MapPin />
              {e.venue}, {e.area} · {formatDistance(e.km)} away <ArrowUpRight />
            </a>
          ) : (
            <p>
              {e.venue}, {e.area}
            </p>
          )}
          <strong>
            <Ticket />
            {fee(e)}
            {e.price ? (e.capacity ? " per person" : " at venue") : ""} ·{" "}
            {e.students ? "Student ID required" : "Everyone"} ·{" "}
            {e.capacity ? `${remaining(e)} spots left` : "Walk-in"}
          </strong>
        </div>
        <p>{e.description}</p>
        {e.notes && <p>{e.notes}</p>}
        {e.contact && <p>Contact · {e.contact}</p>}
        {manager && <History state={state} e={e} />}
        {ongoing(e) && !e.capacity && (
          <Line e={e} state={state} run={run} manager={!!manager} />
        )}
        {manager && e.feedback && <p role="alert">{e.feedback}</p>}
        {e.category === "Bhandara" && (
          <div className="info">
            {e.meal
              ? `Organizer update: ${e.meal} · ${when(e.updated)}, ${time(e.updated)}. Availability may change.`
              : ongoing(e)
                ? "Scheduled now • Serving status unconfirmed"
                : "No serving confirmation yet"}
            {e.meal && now - Date.parse(e.updated) > 1800000 && ongoing(e) && (
              <strong>
                Last update over 30 minutes ago. Check before travelling.
              </strong>
            )}
            {manager && ongoing(e) && (
              <select
                value={e.meal}
                onChange={(x) => changeMeal(e.id, x.target.value)}
              >
                <option disabled value="">
                  Update status
                </option>
                {options(["Serving now", "Almost finished", "Completed"])}
              </select>
            )}
          </div>
        )}
        {active(e) ? (
          <>
            {!e.owner && (
              <p role="alert">Sample only. Do not travel to this listing.</p>
            )}
            {!!e.capacity && (
              <>
                <small>
                  Registration closes {when(e.deadline || e.start)} ·{" "}
                  {time(e.deadline || e.start)} IST
                </small>
                {booking?.kind === "pending" ? (
                  <div className="info">
                    <strong>
                      {paymentStatus(e)} · ₹{e.price * booking.party}
                    </strong>
                    {booking.holdUntil &&
                    Date.parse(booking.holdUntil) > now ? (
                      <p>Seats held until {time(booking.holdUntil)} IST</p>
                    ) : (
                      <p>No seat reserved.</p>
                    )}
                    {e.payable && !registrationClosed(e, now) && (
                      <button
                        disabled={busy}
                        className="primary"
                        onClick={() => payment(e.id)}
                      >
                        Resume checkout
                      </button>
                    )}
                    {state.transactions
                      ?.filter(
                        (p) =>
                          p.mine && p.event === e.id && p.state === "created",
                      )
                      .map((p) => (
                        <button
                          className="link"
                          disabled={busy}
                          key={p.order_id}
                          onClick={() => payment(e.id, p.order_id)}
                        >
                          Check payment status
                        </button>
                      ))}
                    {!ongoing(e) && (
                      <button
                        className="link"
                        onClick={() =>
                          run(
                            "leave",
                            { id: e.id },
                            "Details",
                            "Request withdrawn",
                          )
                        }
                      >
                        {t("Withdraw request")}
                      </button>
                    )}
                  </div>
                ) : joined ? (
                  <>
                    <h3>
                      {booking?.attended ? t("Checked in") : t("Confirmed")} ·{" "}
                      {booking?.party} guest(s)
                    </h3>
                    {booking?.seats?.length && (
                      <p className="info">
                        Seat numbers · {booking.seats.join(", ")} · Free entry,
                        no pass required
                      </p>
                    )}
                    {booking && validPass(e, booking, now) && (
                      <button
                        className="primary wide"
                        onClick={() => {
                          prioritize(e.id);
                          navigate(6);
                        }}
                      >
                        <Ticket />
                        {t("View pass")}
                      </button>
                    )}
                    {!ongoing(e) && (
                      <button
                        className="outlineBtn"
                        onClick={() => {
                          if (
                            confirm(
                              "Cancel your registration for " + e.title + "?",
                            )
                          )
                            run(
                              "leave",
                              { id: e.id },
                              "Details",
                              "Registration cancelled",
                            );
                        }}
                      >
                        {t("Cancel registration")}
                      </button>
                    )}
                  </>
                ) : user?.id === e.owner ? (
                  <p>You organize this event.</p>
                ) : registrationClosed(e, now) ? (
                  <p>Registration closed</p>
                ) : e.price && !e.payable ? (
                  <p>
                    Online booking unavailable · Payments are not enabled for
                    this event.
                  </p>
                ) : remaining(e) === 0 && e.count < e.capacity ? (
                  <p>
                    All remaining seats are temporarily held at checkout. Try
                    again shortly.
                  </p>
                ) : e.count >= e.capacity ? (
                  <button
                    className="primary wide"
                    onClick={() =>
                      run(
                        waiting ? "unwait" : "waitlist",
                        { id: e.id },
                        "Details",
                        waiting
                          ? "Removed"
                          : "Waitlisted · Check notifications for openings",
                      )
                    }
                  >
                    {waiting ? "Leave waitlist" : "Sold out · Join waitlist"}
                  </button>
                ) : (
                  <button
                    className="primary wide"
                    onClick={() =>
                      user ? popup("Register") : gate("Register")
                    }
                  >
                    {user ? t("Register now") : t("Sign in to register")}
                  </button>
                )}
              </>
            )}
            <div className="tools">
              <a className="primary" target="_blank" href={directions(e)}>
                <Navigation />
                {t("Get directions")}
              </a>
              <a
                target="_blank"
                href={
                  "https://wa.me/?text=" +
                  encodeURIComponent(
                    e.title + " " + location.origin + "/events/" + e.id,
                  )
                }
              >
                Share on WhatsApp
              </a>
              <a target="_blank" href={calendar(e)}>
                Add to calendar ↗
              </a>
            </div>
          </>
        ) : (
          <p>
            Status ·{" "}
            {e.meal === "Completed"
              ? "Meal completed"
              : e.status === "published"
                ? "Ended"
                : e.status}
          </p>
        )}
        {user && user.id === e.owner && (
          <button
            className="outlineBtn"
            onClick={() => {
              editing(-e.id);
              popup("List");
            }}
          >
            Duplicate event
          </button>
        )}
        {user?.id === e.owner &&
          e.status !== "cancelled" &&
          Date.parse(e.start) > now && (
            <button
              className="outlineBtn"
              onClick={() => {
                editing(e.id);
                popup("List");
              }}
            >
              Edit and resubmit
            </button>
          )}
        {manager && active(e) && !!e.capacity && (
          <button className="outlineBtn" onClick={() => popup("Announce")}>
            Message participants
          </button>
        )}
        {manager && (
          <div className="tools">
            {e.status === "pending" &&
              Date.parse(e.end) > now &&
              user?.admin &&
              e.owner !== user.id && (
                <>
                  <button
                    onClick={() =>
                      run("publish", { id: e.id }, "", "Published")
                    }
                  >
                    Approve
                  </button>
                  <button
                    onClick={() => {
                      const reason = prompt("Reason for rejection");
                      if (reason)
                        run("reject", { id: e.id, reason }, "", "Rejected");
                    }}
                  >
                    Reject
                  </button>
                  <button
                    onClick={() => {
                      const reason = prompt(
                        "What should the organizer change?",
                      );
                      if (reason)
                        run(
                          "changes",
                          { id: e.id, reason },
                          "",
                          "Revision requested",
                        );
                    }}
                  >
                    Request changes
                  </button>
                </>
              )}
            {!!e.capacity && (
              <button
                onClick={() =>
                  run("participants", { id: e.id }, "Participants")
                }
              >
                Participants ({e.count})
              </button>
            )}
            {Date.parse(e.end) > now &&
              ["pending", "published"].includes(e.status) && (
                <button
                  onClick={() => {
                    const reason = prompt(
                      "Why is this event being cancelled? Participants will be notified.",
                    );
                    if (reason)
                      run("cancel", { id: e.id, reason }, "", "Cancelled");
                  }}
                >
                  Cancel event
                </button>
              )}
          </div>
        )}
        {state.flags
          .filter((f) => f.event === e.id)
          .map((f) => (
            <p key={f.id}>
              {f.reason}{" "}
              <button
                onClick={() => {
                  const reason = prompt("How was this resolved?");
                  if (reason) run("resolve", { id: f.id, reason });
                }}
              >
                Resolve report
              </button>
            </p>
          ))}
        {active(e) && (
          <button
            className="muted row"
            onClick={() => (user ? popup("Report") : gate("Report"))}
          >
            <Flag />
            Report inaccurate information
          </button>
        )}
      </>
    );
  }
  return (
    <Language.Provider value={locale}>
      <div lang={locale} className={"app " + (dark ? "dark" : "")}>
        <header>
          <div className="wrap bar">
            <button className="brand" onClick={() => navigate(0)}>
              <svg viewBox="0 0 38 42" width="38" height="42">
                <path
                  fill="currentColor"
                  d="M19 1C8 1 1 9 1 19c0 9 9 17 16 22q2 1 4 0c7-5 16-13 16-22C37 9 30 1 19 1"
                />
                <circle cx="19" cy="18" r="10" fill="white" />
                <path fill="currentColor" d="m26 11-4 10-10 4 4-10Z" />
              </svg>
              Localo
            </button>
            {locateButton}
            <nav>{nav}</nav>
            <div className="actions">
              <button
                className="outlineBtn"
                aria-label={t("List event")}
                onClick={listEvent}
              >
                <Plus />
                {t("List event")}
              </button>
              <button
                aria-label={
                  user ? user.name + " · " + t("Profile") : t("Sign in")
                }
                className="primary"
                onClick={() => (user ? popup("Profile") : gate(""))}
              >
                {user ? (
                  <>
                    <UserRound />
                    <span>{user.name.split(" ")[0]}</span>
                  </>
                ) : (
                  t("Sign in")
                )}
              </button>
            </div>
          </div>
        </header>
        <main className="wrap">
          {(gps.active || gps.warning) && (
            <div className="liveLocation">
              <LocateFixed aria-hidden="true" />
              <div>
                <strong>
                  {gps.fix
                    ? locationLabel
                    : gps.active
                      ? "Finding your location…"
                      : "Using " + area}
                </strong>
                {gps.fix && (
                  <span>
                    {" "}
                    · ±{gps.fix.accuracy} m · Straight-line distances
                    {!inNagpur(point) ? " · Events in Nagpur only" : ""}
                  </span>
                )}
                {gps.warning && <p role="status">{gps.warning}</p>}
              </div>
              <button className="link" onClick={() => popup("Location")}>
                Change
              </button>
              <button
                className="link"
                onClick={() => {
                  gps.stop();
                  setBounds(null);
                }}
              >
                {gps.active ? "Stop" : "Dismiss"}
              </button>
            </div>
          )}
          {stale && (
            <div role="alert">
              Updates unavailable. Results may be out of date.{" "}
              <button onClick={() => reload().catch(() => mark(true))}>
                Retry
              </button>
            </div>
          )}
          <div className="personal">
            <select
              aria-label="Language"
              value={locale}
              onChange={(ev) => {
                setLocale(ev.target.value as Locale);
                writePreference("language", ev.target.value);
              }}
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
              <option value="mr">मराठी</option>
            </select>
            {user && (
              <>
                <button onClick={() => popup("Inbox")}>
                  {t("Notifications")} (
                  {state.inbox.filter((x) => !x.seen).length})
                </button>
                <button onClick={() => navigate(4)}>{t("My listings")}</button>
                {user.admin && (
                  <button onClick={() => navigate(5)}>Admin</button>
                )}
              </>
            )}
          </div>
          {user &&
            items
              .filter(
                (e) => active(e) && e.queueOpen && state.queues?.[e.id]?.mine,
              )
              .map((e) => (
                <button
                  key={e.id}
                  className="info"
                  onClick={() => details(e.id)}
                >
                  Queue #{state.queues?.[e.id]?.mine?.id} · {e.title} ·{" "}
                  {state.queues?.[e.id]?.mine?.status === "called"
                    ? "Your turn"
                    : "Check position"}
                </button>
              ))}
          {page === 6 && loaded ? (
            <Wallet
              key={focus}
              state={state}
              now={now}
              focus={focus}
              details={details}
              login={() => gate("")}
              discover={() => navigate(0)}
            />
          ) : (
            <>
              {page <= 1 && (
                <>
                  <section className={page === 1 ? "hero compact" : "hero"}>
                    {page === 0 && <div className="art" />}
                    <div className="intro">
                      <h1>
                        {page === 1
                          ? t("Map View") + " · "
                          : t("Discover") + " "}
                        <span>
                          Nagpur
                          <svg viewBox="0 0 39 39">
                            <path d="M4 17 11 3M14 23 31 11M19 34 36 32" />
                          </svg>
                        </span>
                      </h1>
                      <p>
                        {t(
                          "Find events, free meals, student opportunities & more near you.",
                        )}
                      </p>
                      <form
                        className="search"
                        onSubmit={(ev) => {
                          ev.preventDefault();
                          find(search.trim());
                          document
                            .getElementById("feed")
                            ?.scrollIntoView({ behavior: "smooth" });
                        }}
                      >
                        <Search />
                        <input
                          list="suggestions"
                          aria-label="Search events"
                          placeholder={t("Search events, meals, hackathons…")}
                          value={search}
                          onChange={(e) => type(e.target.value)}
                        />
                        <datalist id="suggestions">
                          {Array.from(
                            new Set([
                              ...state.cats
                                .filter((c) => c.enabled)
                                .map((c) => c.label || c.name),
                              ...items
                                .filter((e) => active(e))
                                .map((e) => e.title),
                            ]),
                          )
                            .slice(0, 100)
                            .map((t) => (
                              <option key={t} value={t} />
                            ))}
                        </datalist>
                        {search && (
                          <button
                            type="button"
                            aria-label="Clear search"
                            onClick={() => type("")}
                          >
                            <X />
                          </button>
                        )}
                        <button className="primary">{t("Search")}</button>
                      </form>
                    </div>
                  </section>
                  <Categories
                    cats={state.cats}
                    value={category}
                    onChange={(name) => {
                      cat(name);
                      choose("All meals");
                      more(24);
                    }}
                  />
                </>
              )}
              {page >= 2 && (
                <section className="shelf">
                  <small>LOCALO · {locationLabel}</small>
                  <h1>
                    {t(
                      [
                        "Saved events",
                        "My activity",
                        "Organizer dashboard",
                        "Admin dashboard",
                      ][page - 2] || "",
                    )}
                  </h1>
                  <p>
                    {
                      [
                        "Your bookmarks, most recently saved first.",
                        "Manage registrations, waitlists and past events.",
                        "Track submissions, participants and approval feedback.",
                        "Review listings, manage categories and resolve community reports.",
                      ][page - 2]
                    }
                  </p>
                  {user && (
                    <Ledger
                      state={state}
                      page={page}
                      refresh={(order) => payment(0, order)}
                    />
                  )}
                  {user && (
                    <div className="metrics">
                      {(page === 2
                        ? [
                            [state.saved.length, "Bookmarks"],
                            [
                              items.filter(
                                (e) => state.saved.includes(e.id) && active(e),
                              ).length,
                              "Available",
                            ],
                          ]
                        : page === 3
                          ? [
                              [
                                items.filter(
                                  (e) =>
                                    state.joined.includes(e.id) && active(e),
                                ).length,
                                "Confirmed",
                              ],
                              [
                                state.history.filter((a) => a.attended).length,
                                "Attended",
                              ],
                            ]
                          : page === 4
                            ? [
                                [
                                  items.filter((e) => e.owner === user.id)
                                    .length,
                                  "Listings",
                                ],
                                [
                                  items
                                    .filter(
                                      (e) => e.owner === user.id && active(e),
                                    )
                                    .reduce((n, e) => n + e.count, 0),
                                  "Active registrations",
                                ],
                              ]
                            : user.admin
                              ? [
                                  [
                                    items.filter((e) => e.status === "pending")
                                      .length,
                                    "Pending",
                                  ],
                                  [state.flags.length, "Open reports"],
                                ]
                              : []
                      ).map(([value, name]) => (
                        <span key={name}>
                          <b>{value}</b> {name}
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              )}
              {user && (page === 4 || (page === 5 && user.admin)) && (
                <Analytics state={state} admin={page === 5} />
              )}
              <div id="feed" className="heading">
                <h2>
                  {page >= 2
                    ? visible.length +
                      " " +
                      (visible.length === 1 ? "event" : "events")
                    : t(title)}
                </h2>
                {page <= 1 ? (
                  <div className="quick">
                    {["Today", "This weekend", "Free"].map((a) => {
                      const key = a === "Free" ? "price" : "date",
                        on = filter[key] === a;
                      return (
                        <button
                          className={on ? "picked" : ""}
                          key={a}
                          onClick={() =>
                            apply({ ...filter, [key]: on ? "" : a })
                          }
                        >
                          {on && <Check />}
                          {t(a)}
                        </button>
                      );
                    })}
                    <button
                      className={chosen ? "picked" : ""}
                      onClick={() => popup("Filters")}
                    >
                      <SlidersHorizontal />
                      {t("Filters")}
                    </button>
                  </div>
                ) : (
                  page === 4 && (
                    <button className="primary" onClick={listEvent}>
                      {t("List event")}
                    </button>
                  )
                )}
              </div>
              {page <= 1 && category === "Bhandara" && (
                <div className="tools">
                  {[
                    "All meals",
                    "Serving now",
                    "Almost finished",
                    "Upcoming",
                  ].map((m) => (
                    <button
                      key={m}
                      className={meal === m ? "picked" : ""}
                      onClick={() => choose(m)}
                    >
                      {m}
                    </button>
                  ))}
                  <p>
                    Serving status comes from organizers. Availability may
                    change.
                  </p>
                </div>
              )}
              {user &&
                discovery &&
                filter.sort === "Recommended" &&
                state.history.some(
                  (a) => a.kind === "join" || a.kind === "save",
                ) && (
                  <p className="muted">
                    Recommended using your saved events and registrations.
                    Choose a different sort in Filters for an unpersonalized
                    list.
                  </p>
                )}
              {page <= 1 && chosen && (
                <button className="row muted" onClick={() => apply(defaults)}>
                  {Object.values(filter)
                    .filter((x) => x && x !== "Recommended")
                    .join(" · ")}{" "}
                  <X />
                </button>
              )}
              {page >= 2 && user && (
                <div className="tools segments">
                  {(page === 2
                    ? ["All", "Available", "Unavailable"]
                    : page === 3
                      ? [
                          "All",
                          "Confirmed",
                          "Payment pending",
                          "Waitlist",
                          "Completed",
                          "Cancelled",
                        ]
                      : page === 4
                        ? [
                            "All",
                            "pending",
                            "published",
                            "rejected",
                            "changes",
                            "cancelled",
                            "ended",
                          ]
                        : [
                            "All",
                            "Reports",
                            "Everything",
                            "pending",
                            "published",
                            "rejected",
                            "changes",
                            "cancelled",
                            "ended",
                          ]
                  ).map((x) => (
                    <button
                      key={x}
                      aria-pressed={segment === x}
                      className={segment === x ? "picked" : ""}
                      onClick={() => {
                        segmentTo(x);
                        more(24);
                      }}
                    >
                      {x === "All" && page === 5 ? "Needs review" : t(x)}
                    </button>
                  ))}
                  {page === 5 && user.admin && (
                    <>
                      <button onClick={() => popup("Categories")}>
                        Manage categories
                      </button>
                      <button onClick={() => popup("Locality")}>
                        Add locality
                      </button>
                      <button onClick={() => popup("Accounts")}>
                        Accounts
                      </button>
                      <button onClick={() => popup("Log")}>Audit log</button>
                    </>
                  )}
                </div>
              )}
              {!loaded ? (
                <div className="empty">
                  {error ? (
                    <button onClick={() => location.reload()}>
                      Retry loading
                    </button>
                  ) : (
                    "Finding events…"
                  )}
                </div>
              ) : page >= 2 && !user ? (
                <div className="empty">
                  <h3>
                    Sign in to see your{" "}
                    {page === 2 ? "saved events" : "activity"}
                  </h3>
                  <button className="primary" onClick={() => gate("")}>
                    {t("Sign in")}
                  </button>
                </div>
              ) : discovery && searchError ? (
                <div role="alert">
                  Search unavailable.{" "}
                  <button onClick={() => reload().catch(() => mark(true))}>
                    Retry
                  </button>
                </div>
              ) : discovery && batch?.key !== batchId && !visible.length ? (
                <div role="status" className="empty">
                  Searching…
                </div>
              ) : !visible.length && discovery && batch?.more ? (
                <button
                  className="primary"
                  onClick={() => seek({ key, offset: offset + 24 })}
                >
                  Check more nearby events
                </button>
              ) : !visible.length && discovery && offset > 0 ? (
                <button
                  className="primary"
                  onClick={() => seek({ key, offset: 0 })}
                >
                  Return to first page
                </button>
              ) : !visible.length ? (
                <div className="empty">
                  <h3>
                    {segment !== "All"
                      ? "No events in this section"
                      : page === 2
                        ? "No saved events yet"
                        : page === 3
                          ? "No upcoming registrations"
                          : page === 4
                            ? "No listings yet"
                            : page === 5
                              ? "Nothing awaiting review"
                              : "No matching events"}
                  </h3>
                  <button
                    className="primary"
                    onClick={() => {
                      reset();
                      navigate(0);
                    }}
                  >
                    Explore all events
                  </button>
                </div>
              ) : (
                <>
                  {page === 1 && (
                    <>
                      <MapView
                        key={gps.fix ? "live" : area}
                        accuracy={gps.fix?.accuracy}
                        point={point}
                        items={visible}
                        open={details}
                        onBounds={(ids) => {
                          setBounds(ids);
                          more(24);
                        }}
                      />
                      {bounds && (
                        <p className="muted">
                          {cards.length} events in selected area
                        </p>
                      )}
                    </>
                  )}
                  {page === 3 ? (
                    <div className="itinerary">
                      {cards.slice(0, limit).map((e) => {
                        const a = state.history.find(
                          (x) => x.event === e.id && x.kind !== "save",
                        )!;
                        const cancelled =
                          a.kind === "cancelled" || e.status === "cancelled";
                        return (
                          <article key={e.id}>
                            <div className="daybox">
                              {when(e.start)}
                              <strong>{time(e.start)}</strong>
                            </div>
                            <div>
                              <small>
                                {cancelled
                                  ? "Cancelled"
                                  : a.attended
                                    ? "Attended"
                                    : !active(e)
                                      ? "Ended"
                                      : a.kind === "waitlist"
                                        ? t("Waitlisted")
                                        : a.kind === "pending"
                                          ? paymentStatus(e)
                                          : t("Confirmed")}
                              </small>
                              <h3>{e.title}</h3>
                              <p>
                                {e.venue} · {e.area} · {formatDistance(e.km)}{" "}
                                away
                              </p>
                              <p>
                                {a.seats?.length &&
                                  "Seat numbers · " +
                                    a.seats.join(", ") +
                                    " · "}
                                {a.passCode && a.passCode.slice(0, 11) + " · "}
                                {when(a.created)}
                              </p>
                            </div>
                            <div className="tools">
                              {validPass(e, a, now) && (
                                <button
                                  className="primary"
                                  onClick={() => {
                                    prioritize(e.id);
                                    navigate(6);
                                  }}
                                >
                                  {t("View pass")}
                                </button>
                              )}
                              <button onClick={() => details(e.id)}>
                                {t("View details")}
                              </button>
                              {active(e) && !cancelled && (
                                <a href={directions(e)} target="_blank">
                                  Directions ↗
                                </a>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className={page === 2 ? "cards savedGrid" : "cards"}>
                      {cards.slice(0, limit).map((e) => (
                        <article key={e.id}>
                          {photo(e)}
                          <button
                            className="cardbody"
                            onClick={() => details(e.id)}
                          >
                            {meta(e)}
                            {page === 2 && (
                              <small>
                                Saved{" "}
                                {when(
                                  state.history.find(
                                    (a) =>
                                      a.event === e.id && a.kind === "save",
                                  )?.created || e.created,
                                )}
                              </small>
                            )}
                            <small>
                              {!e.owner
                                ? "Demo listing"
                                : e.verified
                                  ? "Verified organizer"
                                  : ""}
                            </small>
                            <div className="foot">
                              <span>{label(e.category)}</span>
                              {page >= 4
                                ? e.status === "published" && !active(e)
                                  ? "Ended"
                                  : e.status
                                : !active(e)
                                  ? "Unavailable"
                                  : state.history.some(
                                        (a) =>
                                          a.kind === "pending" &&
                                          a.event === e.id,
                                      )
                                    ? paymentStatus(e)
                                    : state.joined.includes(e.id)
                                      ? t("Registered")
                                      : e.meal ||
                                        (ongoing(e)
                                          ? "Happening now"
                                          : e.capacity
                                            ? e.count >= e.capacity
                                              ? t("Sold out")
                                              : registrationClosed(e, now)
                                                ? "Closed"
                                                : remaining(e) + " seats left"
                                            : "Walk-in")}
                            </div>
                          </button>
                        </article>
                      ))}
                    </div>
                  )}
                  {discovery && (offset > 0 || batch?.more) && (
                    <div className="tools">
                      <button
                        disabled={!offset}
                        onClick={() => {
                          seek({ key, offset: offset - 24 });
                          setBounds(null);
                        }}
                      >
                        Previous
                      </button>
                      Page {1 + offset / 24}
                      <button
                        disabled={!batch?.more}
                        onClick={() => {
                          seek({ key, offset: offset + 24 });
                          setBounds(null);
                          document.getElementById("feed")?.scrollIntoView();
                        }}
                      >
                        Next
                      </button>
                    </div>
                  )}
                  {cards.length > limit && (
                    <button
                      className="outlineBtn"
                      onClick={() => more(limit + 24)}
                    >
                      Show more ({cards.length - limit})
                    </button>
                  )}
                </>
              )}
            </>
          )}
          <footer>
            <span>Nagpur pilot · Includes sample listings</span>
            <button onClick={() => popup("Privacy")}>
              Privacy & guidelines
            </button>
            <button className="row" onClick={changeTheme}>
              {dark ? <Sun /> : <Moon />}
              {dark ? "Light" : "Dark"} mode
            </button>
          </footer>
        </main>
        {modal && (
          <Dialog key={modal} close={() => popup()}>
            {modal === "Details" &&
              (item ? (
                renderDetails(item)
              ) : (
                <p>This listing is no longer available.</p>
              ))}
            {modal === "Register" &&
              (item && user ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(
                      "join",
                      {
                        id: item.id,
                        ...Object.fromEntries(new FormData(e.currentTarget)),
                        consent: true,
                        student: item.students,
                      },
                      "Details",
                      item.price ? undefined : "Registration confirmed",
                    );
                  }}
                >
                  <h2>{t("Confirm registration")}</h2>
                  <h3>{item.title}</h3>
                  <p>
                    {when(item.start)} · {time(item.start)} IST · {item.venue}
                  </p>
                  <p>
                    {fee(item)}
                    {item.price
                      ? " · Razorpay " +
                        (state.paymentMode === "test"
                          ? "TEST · No real charge"
                          : "") +
                        " · Seats held for up to 10 minutes. Cancel before the event for a full refund."
                      : ""}
                  </p>
                  <div className="info">
                    {user.name} · {user.email}
                  </div>
                  {item.groupMax > 1 && (
                    <label>
                      People including you (fee per person)
                      <input
                        onChange={(ev) =>
                          setQuantity(ev.currentTarget.valueAsNumber || 1)
                        }
                        name="party"
                        type="number"
                        min={1}
                        max={Math.min(item.groupMax, remaining(item))}
                        defaultValue={1}
                        required
                      />
                    </label>
                  )}
                  {!!item.price && (
                    <p>
                      <strong>
                        {t("Total")} · ₹
                        {(item.price * quantity).toLocaleString("en-IN")}
                      </strong>
                    </p>
                  )}
                  {item.question && (
                    <label>
                      {item.question}
                      <input name="answer" maxLength={300} required />
                    </label>
                  )}
                  {item.students && (
                    <label className="row">
                      <input required type="checkbox" />I will bring valid
                      student ID.
                    </label>
                  )}
                  <label className="row">
                    <input type="checkbox" required />
                    Share my name and email with the organizer for
                    participation.
                  </label>
                  <button disabled={busy} className="primary wide">
                    {item.price
                      ? "Pay ₹" +
                        (item.price * quantity).toLocaleString("en-IN") +
                        " with Razorpay"
                      : t("Confirm registration")}
                  </button>
                  <button type="button" onClick={() => popup("Details")}>
                    {t("Back to event")}
                  </button>
                </form>
              ) : (
                <p>Registration unavailable. Please sign in again.</p>
              ))}
            {modal === "Categories" && user?.admin && (
              <CategoryEditor
                cats={state.cats}
                save={(fields) => run("category", fields, "", "Category saved")}
              />
            )}
            {modal === "Accounts" && user?.admin && (
              <>
                <h2>Community accounts</h2>
                {state.accounts.map((a) => (
                  <div key={a.id} className="tools">
                    {a.name} · #{a.id}
                    <button
                      onClick={() =>
                        run("account", { ...a, verified: !a.verified })
                      }
                    >
                      {a.verified ? "Remove verification" : "Verify organizer"}
                    </button>
                    <button
                      onClick={() => {
                        if (confirm("Change access for " + a.name + "?"))
                          run("account", { ...a, suspended: !a.suspended });
                      }}
                    >
                      {a.suspended ? "Restore" : "Suspend"}
                    </button>
                  </div>
                ))}
              </>
            )}
            {modal === "Log" && user?.admin && (
              <>
                <h2>Recent moderation</h2>
                {state.log.map((x) => (
                  <p key={x.id}>
                    {when(x.created)} · #{x.uid} · Event {x.event} · {x.body}
                  </p>
                ))}
              </>
            )}
            {modal === "Inbox" && user && (
              <>
                <h2>{t("Notifications")}</h2>
                {state.pushKey && <PushButton publicKey={state.pushKey} />}
                {user.reminders &&
                  items
                    .filter(
                      (e) =>
                        active(e) &&
                        Date.parse(e.start) > now &&
                        Date.parse(e.start) - now < 86400000 &&
                        (state.joined.includes(e.id) ||
                          state.saved.includes(e.id)),
                    )
                    .map((e) => (
                      <p key={e.id}>
                        Starting soon ·{" "}
                        <button className="link" onClick={() => details(e.id)}>
                          {e.title} · {when(e.start)} {time(e.start)}
                        </button>
                      </p>
                    ))}
                {state.inbox.length ? (
                  <button className="link" onClick={() => run("read")}>
                    Mark all read
                  </button>
                ) : (
                  <p>No updates yet.</p>
                )}
                {state.inbox.map((x) => (
                  <p key={x.id}>
                    {!x.seen && "● "}
                    {x.body} · {when(x.created)}{" "}
                    {items.some((e) => e.id === x.event) && (
                      <button className="link" onClick={() => details(x.event)}>
                        View
                      </button>
                    )}
                  </p>
                ))}
              </>
            )}
            {modal === "Password" && user && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run(
                    "password",
                    Object.fromEntries(new FormData(e.currentTarget)),
                    "",
                    "Sign in with your new password",
                  );
                }}
              >
                <h2>Change password</h2>
                <label>
                  Current password
                  <input required name="old" type="password" />
                </label>
                <label>
                  New password
                  <input
                    required
                    name="password"
                    minLength={8}
                    maxLength={128}
                    type="password"
                  />
                </label>
                <button className="primary">
                  Change and sign out everywhere
                </button>
              </form>
            )}

            {modal === "Participants" &&
              user &&
              item &&
              (user.admin || user.id === item.owner) && (
                <Roster
                  people={people}
                  event={item}
                  check={
                    ongoing(item)
                      ? (passCode) =>
                          run(
                            "checkin",
                            {
                              ...(typeof passCode === "number"
                                ? { member: passCode }
                                : { passCode }),
                              id: item.id,
                            },
                            "Details",
                            "Checked in",
                          )
                      : undefined
                  }
                />
              )}
            {modal === "Announce" && item && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run(
                    "announce",
                    {
                      id: item.id,
                      body: new FormData(e.currentTarget).get("body"),
                    },
                    "Details",
                    "Announcement sent",
                  );
                }}
              >
                <h2>Message registered participants</h2>
                <label>
                  In-app notification
                  <textarea name="body" maxLength={500} required />
                </label>
                <button className="primary">Send announcement</button>
              </form>
            )}
            {modal === "Locality" && user?.admin && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run(
                    "locality",
                    Object.fromEntries(new FormData(e.currentTarget)),
                    "",
                    "Locality saved",
                  );
                }}
              >
                <h2>Add or update locality</h2>
                <label>
                  Name
                  <input name="name" required maxLength={60} />
                </label>
                <label>
                  Latitude
                  <input
                    type="number"
                    step="any"
                    min={20.9}
                    max={21.4}
                    name="lat"
                    required
                  />
                </label>
                <label>
                  Longitude
                  <input
                    type="number"
                    step="any"
                    min={78.8}
                    max={79.35}
                    name="lng"
                    required
                  />
                </label>
                <button className="primary">Save locality</button>
              </form>
            )}
            {["forgot", "reset", "verify", "deleteAccount"].includes(modal) && (
              <AccountForm mode={modal} run={run} />
            )}
            {modal === "Privacy" && (
              <>
                <h2>Privacy & community guidelines</h2>
                <p>
                  Post accurate venues, use covers you have permission to share
                  and report misleading content. Demo listings are examples
                  only. Check availability with organizers before travelling.
                </p>
                <p>
                  Your profile, bookmarks and registrations are stored on the
                  server. Organizers and administrators can see participant
                  names and email addresses. Listing descriptions, images and
                  contact details are public when approved.
                </p>
                <p>
                  GPS is optional. Search uses coordinates rounded to three
                  decimal places. Map tiles, external covers and directions open
                  third-party services. Drafts stay in this browser tab. Use
                  Profile to export your data or close your account.
                </p>
              </>
            )}
            {modal === "Report" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run(
                    "report",
                    {
                      id: selected,
                      reason: new FormData(e.currentTarget).get("reason"),
                    },
                    "Details",
                    "Report sent for review",
                  );
                }}
              >
                <h2>Report listing</h2>
                <label>
                  What’s incorrect?
                  <textarea required name="reason" maxLength={120} />
                </label>
                <button className="primary wide">Send report</button>
              </form>
            )}
            {modal === "List" && user && (
              <Submission
                initial={items.find((x) => x.id === Math.abs(edit))}
                duplicate={edit < 0}
                busy={busy}
                state={state}
                submit={(v) => run("create", v, "", "Submitted for review")}
              />
            )}
            {modal === "Location" && (
              <>
                <h2>Choose your locality</h2>
                <p>Search around Nagpur, Maharashtra</p>
                {gps.fix && (
                  <div className="info">
                    <strong>{locationLabel}</strong>
                    <p>
                      {point[0].toFixed(5)}, {point[1].toFixed(5)} · Accuracy ±
                      {gps.fix.accuracy} m
                    </p>
                    <p>
                      Updated {new Date(gps.fix.timestamp).toLocaleTimeString()}
                      . Distances are straight-line estimates from your device.
                    </p>
                  </div>
                )}
                <button
                  className="row link"
                  onClick={() => {
                    if (gps.active) gps.stop();
                    else gps.start();
                    setBounds(null);
                    popup();
                  }}
                >
                  <LocateFixed />
                  {gps.active ? "Stop live location" : "Use current location"}
                </button>
                <p className="muted">
                  Live location updates while this tab is visible. Only rounded
                  coordinates are sent for search. Selecting a locality stops
                  tracking.
                </p>
                <div className="tools">
                  {Object.keys(state.areas).map((a) => (
                    <button
                      key={a}
                      className={!gps.active && area === a ? "picked" : ""}
                      onClick={() => changeArea(a)}
                    >
                      {t(a)}
                    </button>
                  ))}
                </div>
              </>
            )}
            {modal === "Filters" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const { custom, ...values } = Object.fromEntries(
                    new FormData(e.currentTarget),
                  ) as Record<string, string>;
                  apply({
                    ...defaults,
                    ...values,
                    date: values.date === "Custom" ? custom : values.date,
                  });
                  popup();
                }}
              >
                <h2>{t("Filter events")}</h2>
                {(
                  [
                    [
                      "sort",
                      "Sort by",
                      [
                        "Recommended",
                        "Nearest first",
                        "Soonest first",
                        "Lowest price",
                      ],
                    ],
                    ["date", "Date", [...dates, "Custom"]],
                    ["price", "Entry fee", ["Free", "Paid", "Under ₹100"]],
                    [
                      "radius",
                      "Distance",
                      ["1 km", "2 km", "5 km", "10 km", "20 km"],
                    ],
                    ["audience", "Audience", ["Everyone", "Students"]],
                    ["entry", "Participation", ["Walk-in", "Registration"]],
                    ["status", "Status", ["Happening now", "Upcoming"]],
                    [
                      "trust",
                      "Listing source",
                      ["Community only", "Verified organizers"],
                    ],
                    [
                      "availability",
                      "Availability",
                      ["Open for registration", "Walk-ins or open seats"],
                    ],
                  ] as [keyof typeof defaults, string, string[]][]
                ).map(([k, l, a]) => (
                  <label key={k}>
                    {t(l)}
                    <select
                      name={k}
                      defaultValue={
                        k === "date" && filter.date && !a.includes(filter.date)
                          ? "Custom"
                          : filter[k]
                      }
                      onChange={(ev) => {
                        if (k === "date") {
                          const input =
                            ev.currentTarget.form!.querySelector("input")!;
                          input.hidden = ev.target.value !== "Custom";
                          input.required = !input.hidden;
                        }
                      }}
                    >
                      {k !== "sort" && <option value="">{t("Any")}</option>}
                      {a.map((value) => (
                        <option key={value} value={value}>
                          {t(value)}
                        </option>
                      ))}
                    </select>
                    {k === "date" && (
                      <input
                        type="date"
                        name="custom"
                        defaultValue={filter.date}
                        hidden={!filter.date || a.includes(filter.date)}
                      />
                    )}
                  </label>
                ))}
                <div className="row">
                  <button
                    type="button"
                    onClick={() => {
                      apply(defaults);
                      popup();
                    }}
                  >
                    Reset
                  </button>
                  <button className="primary grow">{t("Show events")}</button>
                </div>
              </form>
            )}
            {(sign.includes(modal) || modal === "Profile") && (
              <form
                onSubmit={(ev) => {
                  ev.preventDefault();
                  const f = Object.fromEntries(new FormData(ev.currentTarget));
                  run(
                    user ? "profile" : modal === sign[0] ? "login" : "signup",
                    user
                      ? {
                          ...f,
                          reminders: !!f.reminders,
                          emailUpdates: !!f.emailUpdates,
                        }
                      : f,
                    user ? "" : next,
                    user ? "Profile updated" : "Signed in",
                  );
                }}
              >
                <h2>{t(modal)}</h2>
                {modal === "Sign in" && state.mail && (
                  <button
                    className="link"
                    type="button"
                    onClick={() => popup("forgot")}
                  >
                    Forgot password?
                  </button>
                )}
                {user && (
                  <>
                    <p>
                      Account #{user.id} · {user.email}{" "}
                      {user.emailVerified ? "· Verified" : ""}
                    </p>
                    {state.pushKey && (
                      <PushButton key={user.id} publicKey={state.pushKey} />
                    )}
                    {user.emailVerified && state.mail && (
                      <label className="row">
                        <input
                          type="checkbox"
                          name="emailUpdates"
                          defaultChecked={user.emailUpdates}
                        />
                        Email me my event notifications
                      </label>
                    )}
                    {!user.emailVerified && state.mail && (
                      <button
                        type="button"
                        className="link"
                        onClick={() =>
                          run(
                            "sendVerification",
                            {},
                            "verify",
                            "Enter the code sent to your email",
                          )
                        }
                      >
                        Verify email
                      </button>
                    )}
                    <label className="row">
                      <input
                        name="reminders"
                        type="checkbox"
                        defaultChecked={user.reminders}
                      />
                      Show saved and registered events starting within 24 hours
                      in Notifications
                    </label>
                  </>
                )}
                {modal !== sign[0] && (
                  <>
                    <label>
                      {t("Full name")}
                      <input
                        name="name"
                        defaultValue={user?.name}
                        required
                        maxLength={120}
                      />
                    </label>
                    <label>
                      {t("Locality")}
                      <select name="area" defaultValue={user?.area || area}>
                        {options(Object.keys(state.areas))}
                      </select>
                    </label>
                  </>
                )}
                {!user && (
                  <>
                    <label>
                      {t("Email")}
                      <input name="email" required type="email" />
                    </label>
                    <label>
                      {t("Password")}
                      <input
                        type="password"
                        name="password"
                        required
                        minLength={8}
                        maxLength={128}
                        placeholder="At least 8 characters"
                      />
                    </label>
                  </>
                )}
                <button className="primary wide">
                  {user ? t("Save profile") : t(modal)}
                </button>
                {!user ? (
                  <button
                    type="button"
                    className="wide link"
                    onClick={() => popup(sign[1 - sign.indexOf(modal)])}
                  >
                    {modal === sign[0]
                      ? "New to Localo? Create account"
                      : "Have an account? Sign in"}
                  </button>
                ) : (
                  <div className="tools">
                    <button type="button" onClick={() => navigate(4)}>
                      My listings <ChevronRight />
                    </button>
                    {user.admin && (
                      <button type="button" onClick={() => navigate(5)}>
                        Admin review
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        download(
                          "localo-data.json",
                          JSON.stringify(
                            {
                              user,
                              history: state.history,
                              inbox: state.inbox,
                              listings: items.filter(
                                (e) => e.owner === user.id,
                              ),
                            },
                            null,
                            2,
                          ),
                        )
                      }
                    >
                      Export my data
                    </button>
                    {!user.admin && (
                      <button
                        type="button"
                        onClick={() => popup("deleteAccount")}
                      >
                        Close account
                      </button>
                    )}
                    <button type="button" onClick={() => popup("Password")}>
                      Change password
                    </button>
                    <button
                      type="button"
                      onClick={() => run("logoutAll", {}, "")}
                    >
                      Sign out everywhere
                    </button>
                    <button type="button" onClick={() => run("logout")}>
                      <LogOut />
                      {t("Sign out")}
                    </button>
                  </div>
                )}
              </form>
            )}
            {(busy || notice) && (
              <div role="status" className="feedback">
                {busy ? "Working…" : notice}
              </div>
            )}
            {error && <div role="alert">{error}</div>}
          </Dialog>
        )}
        {(notice || busy || (error && !modal)) && !modal && (
          <div
            role="status"
            className="toast"
            onClick={() => {
              err("");
              tell("");
            }}
          >
            {busy ? "Working…" : error || notice}
            {!busy && !error && notice === "Removed from Saved" && undo > 0 && (
              <button
                onClick={(ev) => {
                  ev.stopPropagation();
                  run("save", { id: undo }, undefined, "Added to Saved");
                }}
              >
                {" "}
                · Undo
              </button>
            )}
          </div>
        )}
        {modal && (busy || notice) && (
          <span className="sr-only" role="status">
            {busy ? "Working…" : notice}
          </span>
        )}
      </div>
    </Language.Provider>
  );
}

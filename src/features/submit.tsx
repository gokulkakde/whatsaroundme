import { Address } from "./address";
import { useState, useRef } from "react";
import Image from "next/image";
import { State, Listing, categoryPhoto } from "./local";
import MapView from "./map";

function ist(s?: string | null) {
  return s ? new Date(Date.parse(s) + 19800000).toISOString().slice(0, 16) : "";
}
const stages = ["Basics", "Venue", "Entry", "Cover", "Review"];
export function Submission({
  state,
  initial,
  duplicate,
  busy,
  submit,
}: {
  state: State;
  initial?: Listing;
  duplicate?: boolean;
  busy: boolean;
  submit: (v: Record<string, unknown>) => void;
}) {
  const areas = state.areas;
  const user = state.user!;
  const key =
    "draft-" +
    user.id +
    "-" +
    (duplicate && initial ? -initial.id : initial?.id || 0);
  const [draft, set] = useState(() => {
    const base = {
      requestId: crypto.randomUUID(),
      title: initial?.title || "",
      organizer: initial?.organizer || user.name,
      category: initial?.category || "",
      description: initial?.description || "",
      contact: initial?.contact || "",
      notes: initial?.notes || "",
      start: duplicate ? "" : ist(initial?.start),
      end: duplicate ? "" : ist(initial?.end),
      deadline: duplicate ? "" : ist(initial?.deadline),
      venue: initial?.venue || "",
      area: initial?.area || user.area,
      lat: initial?.lat ?? areas[user.area][0],
      lng: initial?.lng ?? areas[user.area][1],
      pinned: !!initial,
      weeks: "1",
      question: initial?.question || "",
      groupMax: String(initial?.groupMax || 1),
      registration: !!initial?.capacity,
      price: String(initial?.price || 0),
      capacity: String(initial?.capacity || 1),
      students: !!initial?.students,
      image: initial?.image || "",
    };
    try {
      return {
        ...base,
        ...JSON.parse(sessionStorage.getItem(key) || "{}"),
      } as typeof base;
    } catch {
      return base;
    }
  });
  const [stage, go] = useState(0),
    [warning, warn] = useState(""),
    [uploading, upload] = useState(false),
    [crop, position] = useState("centre");
  const top = useRef<HTMLDivElement>(null);
  function change(fields: Partial<typeof draft>) {
    const next = { ...draft, ...fields };
    set(next);
    warn("");
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {
      warn("Draft storage unavailable. Keep this form open.");
    }
  }
  function step(i: number) {
    warn("");
    go(i);
    top.current?.closest("dialog")?.scrollTo(0, 0);
  }
  const cat = state.cats.find((c) => c.name === draft.category && c.enabled);
  const meal = draft.category === "Bhandara";
  const seats = !meal && draft.registration;
  const point = [draft.lat, draft.lng];
  async function file(f?: File) {
    if (!f) return;
    if (f.size > 5242880) return warn("File exceeds 5 MB.");
    upload(true);
    try {
      const r = await fetch("/api/photos", {
        method: "POST",
        body: f,
        headers: { "x-crop": crop },
        signal: AbortSignal.timeout(30000),
      });
      const body = await r.json();
      if (!r.ok) throw Error(body.message);
      change({ image: body.url });
    } catch (e) {
      warn(e instanceof Error ? e.message : "Upload failed. Please retry.");
    } finally {
      upload(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (uploading || busy) return;
        if (!cat) return warn("Choose an active category.");
        const start = Date.parse(draft.start + ":00+05:30"),
          end = Date.parse(draft.end + ":00+05:30");
        if (stage >= 1) {
          if (!draft.pinned)
            return warn("Confirm your venue pin before continuing.");
          if (!Number.isFinite(start) || start <= Date.now() || !(end > start))
            return warn("Choose a future start and a later end time.");
        }
        const deadline =
          seats && draft.deadline ? draft.deadline + ":00+05:30" : null;
        if (
          stage >= 2 &&
          deadline &&
          (Date.parse(deadline) > start || Date.parse(deadline) <= Date.now())
        )
          return warn("Choose a future deadline no later than the start.");
        if (stage < 4) return step(stage + 1);
        submit({
          ...draft,
          edit: duplicate ? undefined : initial?.id,
          start: new Date(start).toISOString(),
          end: new Date(end).toISOString(),
          deadline,
          weeks: initial && !duplicate ? 1 : Number(draft.weeks),
          question: seats ? draft.question : "",
          groupMax: seats ? Number(draft.groupMax) : 1,
          capacity: seats ? Number(draft.capacity) : 0,
          price: meal ? 0 : Number(draft.price),
          students: !meal && draft.students,
        });
      }}
    >
      <div ref={top}>
        <h2>
          {duplicate
            ? "Duplicate event"
            : initial
              ? "Edit event"
              : "List an event"}
        </h2>
        <p>
          Step {stage + 1} of 5 · {stages[stage]} · Draft saved in this tab
        </p>
        <progress max="5" value={stage + 1} />
      </div>
      <fieldset disabled={uploading || busy}>
        {stage === 0 && (
          <>
            <label>
              Event title
              <input
                required
                maxLength={120}
                value={draft.title}
                onChange={(e) => change({ title: e.target.value })}
              />
            </label>
            <label>
              Organizer
              <input
                required
                maxLength={120}
                value={draft.organizer}
                onChange={(e) => change({ organizer: e.target.value })}
              />
            </label>
            <label>
              Category
              <select
                value={cat?.name || ""}
                required
                onChange={(e) => change({ category: e.target.value })}
              >
                <option value="">Choose category</option>
                {state.cats
                  .filter((c) => c.enabled)
                  .map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.label || c.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Description
              <textarea
                required
                minLength={5}
                maxLength={3000}
                value={draft.description}
                onChange={(e) => change({ description: e.target.value })}
              />
            </label>
            <label>
              Public contact (optional)
              <input
                value={draft.contact}
                maxLength={120}
                onChange={(e) => change({ contact: e.target.value })}
              />
            </label>
            <label>
              {meal
                ? "Menu, servings and distribution"
                : draft.category === "Students"
                  ? "Eligibility, team size and certificates"
                  : draft.category === "Welfare"
                    ? "Eligibility, required documents and official source"
                    : "Participation instructions"}
              <textarea
                maxLength={1000}
                value={draft.notes}
                onChange={(e) => change({ notes: e.target.value })}
              />
            </label>
          </>
        )}
        {stage === 1 && (
          <>
            <label>
              Starts (IST)
              <input
                type="datetime-local"
                required
                value={draft.start}
                onChange={(e) => change({ start: e.target.value })}
              />
            </label>
            <label>
              Ends (IST)
              <input
                type="datetime-local"
                required
                value={draft.end}
                onChange={(e) => change({ end: e.target.value })}
              />
            </label>
            {(!initial || duplicate) && (
              <label>
                Weekly occurrences (1 for a single event)
                <input
                  type="number"
                  min={1}
                  max={12}
                  required
                  value={draft.weeks}
                  onChange={(e) => change({ weeks: e.target.value })}
                />
              </label>
            )}
            <label>
              Venue and address
              <input
                required
                maxLength={120}
                list="venues"
                value={draft.venue}
                onChange={(e) =>
                  change({ venue: e.target.value, pinned: false })
                }
              />
            </label>
            <label>
              Locality
              <select
                value={draft.area}
                onChange={(e) => {
                  const area = e.target.value;
                  change({
                    area,
                    lat: areas[area][0],
                    lng: areas[area][1],
                    pinned: false,
                  });
                }}
              >
                {Object.keys(areas).map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            <Address
              venue={draft.venue}
              lat={draft.lat}
              lng={draft.lng}
              pick={(p) =>
                change({
                  venue: p.address,
                  lat: p.lat,
                  lng: p.lng,
                  pinned: false,
                })
              }
            />
            <datalist id="venues">
              {Array.from(
                new Set(
                  state.items
                    .filter((e) => e.owner && e.status === "published")
                    .map((e) => e.venue),
                ),
              ).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            {state.items
              .filter(
                (e) =>
                  e.owner &&
                  e.status === "published" &&
                  e.venue === draft.venue,
              )
              .slice(0, 3)
              .map((e) => (
                <button
                  className="link"
                  type="button"
                  key={e.id}
                  onClick={() =>
                    change({
                      area: e.area,
                      lat: e.lat,
                      lng: e.lng,
                      pinned: false,
                    })
                  }
                >
                  Use venue pin · {e.area} ({e.lat.toFixed(4)},{" "}
                  {e.lng.toFixed(4)})
                </button>
              ))}
            <p>
              Drag to pan. Scroll or pinch to zoom. Tap the entrance or drag the
              pin to move it.
            </p>
            <MapView
              point={point}
              pick={([lat, lng]) => change({ lat, lng, pinned: false })}
            />
            <div className="pair">
              {(["lat", "lng"] as const).map((k) => (
                <label key={k}>
                  {k === "lat" ? "Latitude" : "Longitude"}
                  <input
                    required
                    type="number"
                    step="any"
                    min={k === "lat" ? 20.9 : 78.8}
                    max={k === "lat" ? 21.4 : 79.35}
                    value={draft[k] || ""}
                    onChange={(e) =>
                      change({ [k]: Number(e.target.value), pinned: false })
                    }
                  />
                </label>
              ))}
            </div>
            <label className="row">
              <input
                required
                type="checkbox"
                checked={draft.pinned}
                onChange={(e) => change({ pinned: e.target.checked })}
              />
              I confirm the pin matches the venue entrance.
            </label>
          </>
        )}
        {stage === 2 &&
          (meal ? (
            <p>Free walk-in meal · Open to everyone</p>
          ) : (
            <>
              <label>
                Entry
                <select
                  value={draft.registration ? "registration" : "walk"}
                  onChange={(e) =>
                    change({ registration: e.target.value === "registration" })
                  }
                >
                  <option value="walk">Walk-in</option>
                  <option value="registration">Registration required</option>
                </select>
              </label>
              <label>
                Fee per person (₹, 0 for free)
                <input
                  type="number"
                  min={0}
                  max={100000}
                  required
                  value={draft.price}
                  onChange={(e) => change({ price: e.target.value })}
                />
              </label>
              {!seats && Number(draft.price) > 0 && (
                <p className="info">
                  Walk-in fees are collected at the venue. Select Registration
                  required for online payment and passes.
                </p>
              )}
              {seats && !Number(draft.price) && (
                <p className="info">
                  Guests get numbered seats in My Activity. Free events do not
                  require entry passes.
                </p>
              )}
              {seats && Number(draft.price) > 0 && (
                <p className="info" role="status">
                  Paid bookings require an activated Razorpay Route account. You
                  receive 95% of the ticket price. Localo retains 5% before
                  provider fees.
                </p>
              )}
              {seats && (
                <>
                  <label>
                    Maximum people per booking
                    <input
                      type="number"
                      min={1}
                      max={Math.min(20, Number(draft.capacity) || 1)}
                      required
                      value={draft.groupMax}
                      onChange={(e) => change({ groupMax: e.target.value })}
                    />
                  </label>
                  <label>
                    Registration question (optional, avoid sensitive
                    information)
                    <input
                      maxLength={120}
                      value={draft.question}
                      onChange={(e) => change({ question: e.target.value })}
                    />
                  </label>
                  <label>
                    Seats
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      required
                      value={draft.capacity}
                      onChange={(e) => change({ capacity: e.target.value })}
                    />
                  </label>
                  <label>
                    Registration closes (IST, defaults to event start)
                    <input
                      type="datetime-local"
                      value={draft.deadline}
                      onChange={(e) => change({ deadline: e.target.value })}
                    />
                  </label>
                </>
              )}
              <label className="row">
                <input
                  type="checkbox"
                  checked={draft.students}
                  onChange={(e) => change({ students: e.target.checked })}
                />
                Student ID required
              </label>
            </>
          ))}
        {stage === 3 && (
          <>
            <label>
              Crop alignment
              <select value={crop} onChange={(e) => position(e.target.value)}>
                <option value="centre">Center</option>
                <option value="top">Top</option>
              </select>
            </label>
            <label>
              Upload cover · JPG, PNG or WebP up to 5 MB
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => file(e.target.files?.[0])}
              />
            </label>
            <label>
              Or paste an HTTPS image URL
              <input
                type="url"
                pattern="https://.*"
                maxLength={500}
                value={draft.image.startsWith("/") ? "" : draft.image}
                onChange={(e) => change({ image: e.target.value })}
              />
            </label>
            <button
              type="button"
              className="link"
              onClick={() => change({ image: "" })}
            >
              Use category cover
            </button>
          </>
        )}
        {stage >= 3 && (
          <Image
            className="preview"
            width={640}
            height={360}
            unoptimized
            alt="Cover preview"
            src={
              draft.image.startsWith("/") ||
              (draft.image.startsWith("https://") && URL.canParse(draft.image))
                ? draft.image
                : cat?.cover || categoryPhoto(cat?.photo || 0)
            }
            onError={() => warn("Cover could not load. Check your image.")}
          />
        )}
        {stage === 4 && (
          <>
            <h3>{draft.title}</h3>
            <p>
              {cat?.label || draft.category} · {draft.organizer}
            </p>
            <p>
              {draft.start.replace("T", " ")} – {draft.end.replace("T", " ")}{" "}
              IST
            </p>
            <p>
              {draft.venue}, {draft.area}
            </p>
            {Number(draft.weeks) > 1 && (
              <p>{draft.weeks} weekly listings, reviewed individually</p>
            )}
            <p>{draft.description}</p>
            <p>
              {draft.notes} {draft.contact}
            </p>
            <p>
              {seats ? draft.capacity + " seats" : "Walk-in"} · ₹
              {meal ? 0 : draft.price}
            </p>
            <p>Submitted listings need approval before publication.</p>
          </>
        )}
      </fieldset>
      {warning && <p role="alert">{warning}</p>}
      <div className="tools">
        {stage > 0 && (
          <button
            type="button"
            disabled={uploading || busy}
            onClick={() => step(stage - 1)}
          >
            Back
          </button>
        )}
        <button className="primary" disabled={uploading || busy}>
          {uploading
            ? "Uploading…"
            : stage === 4
              ? "Submit for approval"
              : "Continue"}
        </button>
      </div>
      <button
        type="button"
        className="link"
        onClick={() => {
          if (confirm("Discard draft and close?")) {
            sessionStorage.removeItem(key);
            top.current
              ?.closest("dialog")
              ?.querySelector<HTMLButtonElement>(".close")
              ?.click();
          }
        }}
      >
        Discard draft
      </button>
    </form>
  );
}

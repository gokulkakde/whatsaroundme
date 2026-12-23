import { useWords } from "./language";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { State } from "./local";
type Category = State["cats"][number];
export function Categories({
  cats,
  value,
  onChange,
}: {
  cats: Category[];
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useWords();
  const ref = useRef<HTMLDivElement>(null);
  const [edges, set] = useState([false, false]);
  useEffect(() => {
    const el = ref.current!;
    const update = () =>
      set([
        el.scrollLeft > 4,
        el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
      ]);
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update);
    update();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [cats]);
  return (
    <div className="rail">
      {edges.map(
        (visible, i) =>
          visible && (
            <button
              key={i}
              className={"round railArrow " + (i ? "right" : "left")}
              aria-label={i ? "More categories" : "Previous categories"}
              onClick={() =>
                ref.current?.scrollBy({
                  left: (i ? 1 : -1) * ref.current.clientWidth * 0.75,
                })
              }
            >
              {i ? <ChevronRight /> : <ChevronLeft />}
            </button>
          ),
      )}
      <div className="categories" ref={ref}>
        {[
          { name: "All Events", icon: 0, label: null, symbol: null },
          ...cats.filter((c) => c.enabled),
        ].map(({ name, label, icon, symbol }) => (
          <button
            key={name}
            aria-pressed={value === name}
            className={value === name ? "picked" : ""}
            onClick={(e) => {
              onChange(name);
              e.currentTarget.scrollIntoView({
                inline: "nearest",
                block: "nearest",
              });
            }}
          >
            {symbol || icon < 0 ? (
              <b aria-hidden>{symbol || "✦"}</b>
            ) : (
              <span
                style={{
                  backgroundPosition:
                    (icon % 3) * 50 + "% " + Math.floor(icon / 3) * 50 + "%",
                }}
              />
            )}
            {t(label || name)}
          </button>
        ))}
      </div>
    </div>
  );
}
export function CategoryEditor({
  cats,
  save,
}: {
  cats: Category[];
  save: (fields: Record<string, unknown>) => void;
}) {
  const [key, select] = useState("");
  const c = cats.find((x) => x.name === key);
  return (
    <>
      <h2>Manage categories</h2>
      <label>
        Category
        <select value={key} onChange={(e) => select(e.target.value)}>
          <option value="">Create a category</option>
          {cats.map((x) => (
            <option key={x.name} value={x.name}>
              {x.label || x.name}
              {!x.enabled ? " · Archived" : ""}
            </option>
          ))}
        </select>
      </label>
      <form
        key={key}
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          save({
            ...f,
            name: key || String(f.label).trim(),
            creating: !key,
            enabled: !!f.enabled,
          });
        }}
      >
        <label>
          Display name
          <input
            required
            maxLength={40}
            name="label"
            defaultValue={c?.label || key}
          />
        </label>
        <div className="pair">
          <label>
            Icon or emoji
            <input name="symbol" maxLength={8} defaultValue={c?.symbol || ""} />
          </label>
          <label>
            Sort order
            <input
              name="position"
              type="number"
              min={0}
              max={100000}
              required
              defaultValue={c?.position || 0}
            />
          </label>
        </div>
        <label>
          Default cover URL
          <input
            name="cover"
            type="url"
            pattern="https://.*"
            defaultValue={c?.cover || ""}
          />
        </label>
        <label className="row">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={c?.enabled ?? true}
          />{" "}
          Show in discovery and submission
        </label>
        <button className="primary wide">
          {c ? "Save changes" : "Create category"}
        </button>
      </form>
    </>
  );
}

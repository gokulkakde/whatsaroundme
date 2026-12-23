import { Scanner } from "./scanner";
import { useState } from "react";
import { type Listing } from "./local";

export function download(
  name: string,
  data: string,
  type = "application/json",
) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type Person = {
  passCode: string | null;
  seats: number[] | null;
  holder: string | null;
  party: number;
  answer: string;
  name: string;
  email: string;
  uid: number;
  attended: boolean;
};
export function Roster({
  people,
  event,
  check,
}: {
  people: Person[];
  event: Listing;
  check?: (code: string | number) => void;
}) {
  const [query, search] = useState("");
  const ref = (p: Person) => p.passCode || "Seat " + p.seats?.join(", ");
  const filtered = people.filter((p) =>
    [p.name, p.holder, p.email, ref(p)]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <>
      <h2>Participants · {event.count} seats</h2>
      {check && !!event.price && (
        <Scanner
          match={(code) => {
            const found = people.find(
              (p) => p.passCode === code && !p.attended,
            );
            search(found ? code : "");
            return !!found;
          }}
        />
      )}
      <label>
        Search by name, email, seat or pass
        <input
          type="search"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <button
        className="link"
        onClick={() =>
          download(
            "participants.csv",
            [
              "Reference,Name,Email,Group size,Answer,Attended",
              ...filtered.map((p) =>
                [
                  ref(p),
                  p.name,
                  p.email,
                  String(p.party),
                  p.answer,
                  p.attended ? "Yes" : "No",
                ]
                  .map(
                    (value) =>
                      '"' +
                      value.replace(/^[=+@\-\s]/, "'$&").replaceAll('"', '""') +
                      '"',
                  )
                  .join(","),
              ),
            ].join("\r\n"),
            "text/csv",
          )
        }
      >
        Export filtered CSV
      </button>
      {filtered.length ? (
        filtered.map((p) => (
          <p key={p.uid}>
            {ref(p)} · {p.holder || p.name} · {p.email} · {p.party} seat(s) ·{" "}
            {p.answer}{" "}
            {p.attended
              ? "Checked in"
              : check &&
                (p.passCode || p.seats?.length) && (
                  <button
                    className="link"
                    onClick={() => check(p.passCode || p.uid)}
                  >
                    Check in
                  </button>
                )}
          </p>
        ))
      ) : (
        <p>No matching participants.</p>
      )}
    </>
  );
}

type Run = (
  op: string,
  data: Record<string, unknown>,
  after?: string,
  msg?: string,
) => void;
export function AccountForm({ mode, run }: { mode: string; run: Run }) {
  const forgot = mode === "forgot",
    verify = mode === "verify",
    remove = mode === "deleteAccount";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (
          remove &&
          !confirm(
            "Remove your account and registrations? This cannot be undone.",
          )
        )
          return;
        run(
          mode,
          Object.fromEntries(new FormData(e.currentTarget)),
          forgot ? "reset" : mode === "reset" ? "Sign in" : "",
          forgot
            ? "If eligible, a code has been sent."
            : verify
              ? "Email verified"
              : remove
                ? "Account closed"
                : "Password reset",
        );
      }}
    >
      <h2>
        {forgot
          ? "Recover password"
          : verify
            ? "Verify email"
            : remove
              ? "Close account"
              : "Reset password"}
      </h2>
      {forgot ? (
        <label>
          Account email
          <input type="email" name="email" required />
        </label>
      ) : remove ? (
        <p>
          Profile data will be anonymized and registrations cleared. Past
          listings, uploaded covers and moderation records remain.
        </p>
      ) : (
        <label>
          One-time code
          <input required name="token" autoComplete="one-time-code" />
        </label>
      )}
      {!forgot && !verify && (
        <label>
          {remove ? "Current" : "New"} password
          <input
            type="password"
            minLength={8}
            maxLength={128}
            name="password"
            required
          />
        </label>
      )}
      <button className="primary wide">
        {forgot ? "Send recovery code" : verify ? "Verify" : "Confirm"}
      </button>
    </form>
  );
}

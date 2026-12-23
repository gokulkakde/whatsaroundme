import Link from "next/link";
export default function Missing() {
  return (
    <main className="app">
      <div className="wrap empty">
        <h1>Listing unavailable</h1>
        <p>
          This link may have expired or the organizer may have cancelled the
          event.
        </p>
        <Link className="link" href="/">
          Explore current events
        </Link>
      </div>
    </main>
  );
}

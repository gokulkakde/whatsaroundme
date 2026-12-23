"use client";
import Link from "next/link";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="app">
      <div className="wrap empty" role="alert">
        <h1>We couldn’t display this page</h1>
        <p>Try again or return to Discover. Event drafts stay in this tab.</p>
        <div className="tools">
          <button onClick={reset}>Try again</button>
          <Link href="/">Discover</Link>
        </div>
      </div>
    </main>
  );
}

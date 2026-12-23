import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
const times = [];
const url = "http://127.0.0.1:3030/api/v1";
await Promise.all(
  Array.from({ length: 8 }, async (_, index) => {
    for (let i = 0; i < 10; i++) {
      const start = performance.now();
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "browse",
          point: [21.145, 79.088],
          category: "All Events",
          filter: { radius: i % 2 ? "10 km" : "", sort: "Recommended" },
          meal: "All meals",
          query: index % 2 ? "Nagpur" : "",
          offset: 0,
        }),
      });
      assert.equal(r.status, 200);
      const body = await r.json();
      assert.ok(body.success && body.data.items.length <= 24);
      times.push(performance.now() - start);
    }
  }),
);
times.sort((a, b) => a - b);
console.log(
  "Searches",
  times.length,
  "p50 ms",
  Math.round(times[39]),
  "p95 ms",
  Math.round(times[75]),
);

import "dotenv/config";
import { Client } from "pg";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
if (
  !["127.0.0.1", "localhost"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw Error("Use a dedicated local test database");
const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query("begin isolation level repeatable read");
  await client.query("create schema localo_drill");
  const tables = [
    "payments",
    "users",
    "categories",
    "events",
    "actions",
    "audit",
    "localities",
    "messages",
    "queue",
    "versions",
    "photos",
    "reports",
    "sessions",
    "devices",
    "limits",
    "codes",
    "metrics",
  ];
  for (const table of tables) {
    await client.query(
      "create table localo_drill." +
        table +
        " (like public." +
        table +
        " including all)",
    );
    const { rows } = await client.query(
      "select row_to_json(t)::text as data from public." + table + " t",
    );
    for (let i = 0; i < rows.length; i += 250) {
      const json =
        "[" +
        rows
          .slice(i, i + 250)
          .map((r) => r.data)
          .join(",") +
        "]";
      await client.query(
        "insert into localo_drill." +
          table +
          " overriding system value select * from json_populate_recordset(null::localo_drill." +
          table +
          ",$1::json)",
        [json],
      );
    }
    const diff = await client.query(
      "select * from public." +
        table +
        " except all select * from localo_drill." +
        table,
    );
    assert.equal(diff.rowCount, 0, table);
  }
  await client.query(
    "create schema localo_before; set local search_path=localo_before; create table users(id integer primary key,name text);create table sessions(token text primary key);create table events(id integer primary key,capacity integer default 5,owner integer,title text,description text,venue text,area text,organizer text,category text,lat float8,lng float8,price int,status text,start timestamptz,\"end\" timestamptz);create table actions(uid integer,event integer,kind text);create table categories(name text); create table reports(id integer);insert into users values(5,'Demo');insert into events(id,price,\"end\") values(8,0,now()+interval '2 days'),(9,100,now()+interval '2 days');insert into actions values(5,8,'join'),(5,9,'join')",
  );
  for (let i = 0; i < 2; i++) {
    for (const file of ["001_community", "002_access", "003_payments"]) {
      const sql = (
        await readFile("migrations/" + file + ".sql", "utf8")
      ).replaceAll('"public".', '"localo_before".');
      await client.query(sql);
    }
    const rows = (await client.query("select * from actions order by event"))
      .rows;
    assert.equal(rows[0].passCode, null);
    assert.deepEqual(rows[0].seats, [1]);
    assert.equal(rows[0].holder, "Demo");
    assert.equal(rows[1].kind, "pending");
    assert.equal(rows[1].passCode, null);
  }
  console.log(
    "Logical restore comparison and repeated legacy upgrades passed in rollback-only schemas",
  );
} finally {
  await client.query("rollback");
  await client.end();
}

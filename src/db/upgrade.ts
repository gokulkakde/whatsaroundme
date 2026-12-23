import "dotenv/config";
import { readFile } from "node:fs/promises";
import { pool } from "./index";
async function upgrade() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(await readFile("migrations/001_community.sql", "utf8"));
    await client.query(await readFile("migrations/002_access.sql", "utf8"));
    await client.query(await readFile("migrations/003_payments.sql", "utf8"));
    await client.query("COMMIT");
    console.log("Community schema upgrade complete");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
upgrade().finally(() => pool.end());

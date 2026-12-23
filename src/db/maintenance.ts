import "dotenv/config";
import { pool } from "./index";
import { deliver, reminders } from "../features/delivery";
import { deleteCover, putCover } from "../features/storage";
async function run() {
  const mode = process.argv[2];
  if (mode === "alerts") {
    await reminders();
    for (let i = 0; i < 20; i++) if ((await deliver()) < 25) break;
    return;
  }
  if (mode === "migrate") {
    if (!process.env.COVER_BUCKET) throw Error("Set COVER_BUCKET first");
    const rows = await pool.query("select key from photos where storage='db'");
    for (const { key } of rows.rows) {
      const [image] = (
        await pool.query(
          "select data from photos where key=$1 and storage='db'",
          [key],
        )
      ).rows;
      if (!image) continue;
      await putCover(key, image.data);
      await pool.query("update photos set storage='s3', data='' where key=$1", [
        key,
      ]);
    }
    console.log("Migrated", rows.rowCount, "covers");
    return;
  }
  if (mode !== "cleanup") throw Error("Choose a maintenance action");
  const query = `from photos p where created<now()-interval '30 days'
 and not exists(select 1 from events where image='/api/photos/'||p.key)
 and not exists(select 1 from categories where cover='/api/photos/'||p.key)
 and not exists(select 1 from versions where strpos(snapshot,p.key)>0)`;
  const rows = await pool.query("select key,storage " + query);
  console.log(rows.rowCount, "unreferenced covers older than 30 days");
  if (!process.argv.includes("--apply")) return;
  for (const { key, storage } of rows.rows) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("lock table events,categories,versions in share mode");
      const deleted = await client.query("delete " + query + " and p.key=$1", [
        key,
      ]);
      if (deleted.rowCount && storage === "s3") await deleteCover(key);
      await client.query("commit");
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
  }
}
run().finally(() => pool.end());

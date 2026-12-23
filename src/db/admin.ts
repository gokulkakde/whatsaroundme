import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, pool } from "./index";
import { users } from "./schema";
const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw Error("Supply a registered email address");
db.update(users)
  .set({ admin: process.argv[3] !== "revoke" })
  .where(eq(users.email, email))
  .returning({ id: users.id })
  .then((rows) => {
    if (!rows.length) throw Error("No account found");
    console.log("Updated account", rows[0].id);
  })
  .finally(() => pool.end());

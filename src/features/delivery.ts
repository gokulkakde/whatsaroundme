import { pool } from "../db";
import * as webpush from "web-push";
import nodemailer from "nodemailer";
export async function deliver() {
  const {
    SMTP_URL,
    MAIL_FROM,
    VAPID_SUBJECT,
    VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY,
  } = process.env;
  const mail =
    SMTP_URL && MAIL_FROM ? nodemailer.createTransport(SMTP_URL) : null;
  const vapid =
    VAPID_SUBJECT && VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY
      ? {
          subject: VAPID_SUBJECT,
          publicKey: VAPID_PUBLIC_KEY,
          privateKey: VAPID_PRIVATE_KEY,
        }
      : null;
  if (!mail && !vapid) return 0;
  const { rows } =
    await pool.query(`update messages m set delivery='processing' where id in
 (select id from messages where delivery='new' and created>now()-interval '24 hours' order by id limit 25 for update skip locked) returning id,uid,event,body`);
  for (const message of rows) {
    let state = "skipped";
    try {
      const account = (
        await pool.query(
          'select email,"emailVerified","emailUpdates" from users where id=$1 and not suspended',
          [message.uid],
        )
      ).rows[0];
      if (account) {
        if (vapid) {
          const devices = await pool.query(
            'select d.endpoint,d.key,d.auth from devices d join sessions s on d."sessionToken"=s.token and d.uid=s.uid where d.uid=$1 and s.expires>now()',
            [message.uid],
          );
          for (const d of devices.rows) {
            try {
              await webpush.sendNotification(
                { endpoint: d.endpoint, keys: { p256dh: d.key, auth: d.auth } },
                JSON.stringify({ body: message.body, id: message.event }),
                { vapidDetails: vapid, TTL: 1800, timeout: 8000 },
              );
              state = "sent";
            } catch (e) {
              state = "failed";
              if ([404, 410].includes((e as { statusCode: number }).statusCode))
                await pool.query("delete from devices where endpoint=$1", [
                  d.endpoint,
                ]);
            }
          }
        }
        if (mail && account.emailVerified && account.emailUpdates) {
          await mail.sendMail({
            to: account.email,
            from: MAIL_FROM,
            subject: "Localo event update",
            text: message.body + "\n\nManage alerts in Localo → Profile.",
          });
          state = "sent";
        }
      }
    } catch {
      state = "failed";
    }
    await pool.query("update messages set delivery=$1 where id=$2", [
      state,
      message.id,
    ]);
  }
  return rows.length;
}
export async function reminders() {
  await pool.query(`insert into messages(uid,event,body,"reminderKey")
 select distinct a.uid,e.id,e.title||' · Starts in the next 24 hours at '||to_char(e.start at time zone 'Asia/Kolkata','HH24:MI')||' IST', a.uid||':'||e.id||':'||extract(epoch from e.start)
 from actions a join events e on a.event=e.id join users u on u.id=a.uid where u.reminders and not u.suspended and e.status='published' and e.start between now() and now()+interval '24 hours' and a.kind in ('join','save') on conflict do nothing`);
}

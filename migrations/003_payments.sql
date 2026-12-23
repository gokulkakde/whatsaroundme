ALTER TABLE actions ADD COLUMN IF NOT EXISTS seats integer[];
ALTER TABLE actions ADD COLUMN IF NOT EXISTS "holdUntil" timestamptz;
-- Allocate missing seats in registration order, preserving numbers across upgrades.
WITH numbered AS (
 SELECT a.uid,a.event,a.party,sum(a.party) over(partition by a.event order by a.created,a.uid)::int AS last
 FROM actions a JOIN events e ON e.id=a.event WHERE a.kind='join' AND e.price=0 AND e.capacity>0
)
UPDATE actions a SET seats=ARRAY(SELECT generate_series(n.last-n.party+1,n.last))
FROM numbered n WHERE a.uid=n.uid AND a.event=n.event AND a.kind='join' AND a.seats IS NULL;
UPDATE actions a SET "passCode"=NULL FROM events e WHERE e.id=a.event AND e.price=0 AND a."passCode" IS NOT NULL;
CREATE TABLE IF NOT EXISTS payments(
  order_id text PRIMARY KEY, payment_id text UNIQUE, uid integer NOT NULL REFERENCES users(id),
  event integer NOT NULL REFERENCES events(id), amount integer NOT NULL, commission integer NOT NULL,
  account text NOT NULL, party integer NOT NULL, state text NOT NULL, expires timestamptz NOT NULL,
  created timestamptz NOT NULL DEFAULT now(), refund_id text, checked timestamptz, mode text NOT NULL
);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS transfer_status text NOT NULL DEFAULT 'pending', ADD COLUMN IF NOT EXISTS transfer_id text;
ALTER TABLE actions ADD COLUMN IF NOT EXISTS "testPayment" boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS open_checkout ON payments(uid,event) WHERE state='created';
CREATE INDEX IF NOT EXISTS payment_queue ON payments(state,checked);

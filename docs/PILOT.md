# Localo pilot operations

Localo runs on a Next.js Node server with PostgreSQL and Drizzle. Members can discover Nagpur events, save them, register, retrieve passes and submit listings. Administrators moderate listings and manage categories, localities, reports and accounts. Schedules use Asia/Kolkata. Listings in the sample dataset are fictional.

## Discovery and privacy

Discover and Map share filters and a paged search. Saved contains bookmarks and Activity tracks registrations and waitlists. Each section has its own URL. Use `/?view=passes` for the wallet and `/events/123` for a shareable listing. Legacy `/?event=123` links still open.

- The client sends `browse` and `context` commands to `POST /api/v1`. Public search returns up to 24 listings per page with a flag for more matches. It uses indexed PostgreSQL text and point expressions, substring matching and a distance check. The legacy `GET /api/v1` feed, private histories and admin listings can still return entire sets.
- Recommended uses a local term profile built from the member's own bookmarks and registrations. Joined events carry more weight. New accounts and guests use schedule and proximity. No external model receives the data.
- GPS is optional. Use current location starts a high-accuracy watch while the tab is visible. Stop, choose a locality or sign out to end the watch. Live distances use the browser coordinates. The label uses the nearest configured locality within 3 km, with coordinates as a fallback. The client sends search coordinates rounded to three decimal places. Searches outside Nagpur still show Nagpur listings. OpenStreetMap tile requests reveal the viewed area. Google directions use the exact event pin. The address tool can send organizer-entered addresses and exact venue coordinates to a configured geocoder.
- English, Hindi and Marathi are available for core navigation, discovery controls and passes. Some forms, system messages and staff screens remain in English. Organizers provide listing text.
- `GET /api/health` checks the database and pass column. The admin dashboard reports daily request counts, mean elapsed time and server errors for `/api/v1`. These counters are best effort. Use an independent uptime check to detect database or server outages.

## Registration and entry

Free walk-ins require no registration or pass. Free events with capacity limits allocate numbered seats inside a transaction. Members see them in My Activity. Organizers can check in the group by name or seat. Cancelled seats become available again.

Paid registrations hold capacity at checkout for up to ten minutes. Confirmed bookings count toward attendance and receive a single entry QR per party. The wallet has Upcoming, Pending and Past sections. The server verifies the payment before issuing a pass. See the [payment setup and operations guide](PAYMENTS.md) for the 95/5 split, provider configuration and refund rules.

Organizers and admins can search the roster or scan a paid pass, verify identity and check the party in together during the event. The server rejects expired, cancelled or reused codes. The QR only contains a booking reference. Keep references and exports private.

## Publishing and queues

Organizers can keep a draft in the browser tab, pin the venue, upload a cover or use an HTTPS image URL, set group limits, ask one question and create up to 12 weekly occurrences. Each occurrence requires approval. Reviewers can request changes with a reason. Resubmission saves a revision and resets review. Existing registrations, pending requests and waitlists block edits. Organizers can export rosters, send announcements and inspect booking trends, fill rates, cancellations and attendance.

Admins can create, label, archive and order categories. Stable keys preserve existing relationships and Bhandara behavior when a label changes. Completed meals leave discovery and stale updates show a warning. Organizer verification is manual.

For a live walk-in event the organizer can open a first-in, first-out queue. Guests can join on their phone or staff can issue a walk-in number. Staff call one number at a time, then finish or skip it. The estimate uses observed service times. The active detail screen refreshes every ten seconds. Queue numbers and registration passes serve different purposes.

## Configuration and maintenance

- Back up PostgreSQL and any object storage before upgrades. Run `npm run db:upgrade` on an existing installation or `npm run db:push` on a fresh database. Read the [registration migration notice](../README.md#upgrading-an-existing-pilot) first. The SQL upgrades run together in a transaction.
- Keep credentials on the server. Set `PUBLIC_SITE_URL` for public share metadata. Use HTTPS in deployment.
- Configure `SMTP_URL` and `MAIL_FROM` for email verification, recovery and opted-in updates. Event email requires a verified address. For Web Push, supply a matching `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` pair and a contact URI in `VAPID_SUBJECT`. Enable notifications from Profile on a supported browser. Push subscriptions follow the current session. Signing out stops alerts for that session. After session expiry, sign back in and enable alerts again.
- The inbox works without external providers. Configured delivery runs in batches after commands. Schedule `npm run alerts` on the server, for example every five minutes, to create reminders for saved and confirmed events in the next 24 hours and drain queued alerts. Inspect failed and interrupted deliveries before retrying to avoid duplicates.
- `POST /api/geocode` accepts a venue query or a pin from a signed-in user. Set `GEOCODER_URL` to an approved Nominatim-compatible base URL for search and reverse lookup. Without it, or when it fails, results come from published community venues. Always confirm the pin.
- `POST /api/photos` accepts JPG, PNG or WebP up to 5 MB and 25 megapixels. Sharp produces a 1280 by 720 WebP. `GET /api/photos/[key]` serves the cover publicly. Keep confidential content out of uploads.
- Covers default to PostgreSQL. For object storage configure `COVER_BUCKET`, `AWS_REGION` and server credentials with object access under `localo/covers/`. Use `COVER_ENDPOINT` for a custom S3-compatible endpoint. After a backup and upload test, `npm run covers:migrate` transfers existing covers and clears the database payload after each successful upload. Keep the bucket available after migration. `npm run covers:cleanup` previews unreferenced covers older than 30 days. Add `-- --apply` only after reviewing the count and backups.

## Verification and rollout

Use a dedicated seeded local database. See the [test commands](../README.md#test-isolation). The provider suite starts a second local server on port 3034 and uses simulated SMTP, geocoding and S3 services. The browser suite decodes a downloaded ticket and tests check-in with a simulated camera. The recovery suite compares table copies and repeats legacy upgrades inside a rolled-back transaction. The load suite runs 80 searches with eight workers. Automated accessibility checks cover selected guest and member screens.

Before public launch, remove demo listings, verify partners and sensitive listings, test real backups and external providers, validate phone cameras and push delivery, schedule reminders, set up outage alerts and run production-scale load and manual assistive-technology checks. Local tests do not certify accessibility or production capacity.

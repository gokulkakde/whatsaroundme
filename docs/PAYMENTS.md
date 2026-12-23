# Localo payments

## Choose the right event

| Event | Member experience | Door check |
|---|---|---|
| Free walk-in | Open to all eligible guests, no booking | No pass |
| Free with limited seats | Register and see seat numbers in My Activity | Organizer finds the name or seat |
| Paid with registration | Pay in INR through Razorpay Standard Checkout | One QR admits the whole party once |
| Walk-in with a venue fee | Pay the organizer in person | Outside online checkout and commission |

A seat number identifies a place on the list. There is no physical seating chart. Groups may get separate numbers if earlier reservations were cancelled.

## Configure test mode first

1. Back up PostgreSQL before upgrading an existing site. Stop the old server, run `npm ci` and `npm run db:upgrade`, then restart. Use `npm run db:push` only for a fresh database. See [migration effects](../README.md#upgrading-an-existing-pilot). Use different databases for test and production.
2. Register your business at the [Razorpay Dashboard](https://dashboard.razorpay.com/), complete activation and bank verification, and request [Route](https://razorpay.com/docs/payments/route/) for your marketplace. Confirm the fee schedule, UPI support and automatic payment capture. Localo only confirms captured payments.
3. Create a Linked Account in Route for each organizer. Complete the provider's onboarding and verify the organizer and beneficiary before enabling the mapping. Use the organizer's Localo account number shown in Profile. The primary merchant account retains the platform share. A Localo admin login alone does not receive money.
4. Generate the [test API key pair](https://razorpay.com/docs/payments/dashboard/account-settings/api-keys/) and set the following server variables. Replace the example values, preserving the JSON keys as strings. Use raw JSON without the surrounding single quotes in a hosting dashboard.

```dotenv
RAZORPAY_KEY_ID=rzp_test_REPLACE
RAZORPAY_KEY_SECRET=replace_with_api_secret
RAZORPAY_WEBHOOK_SECRET=choose_a_different_random_secret
RAZORPAY_ROUTE_ACCOUNTS='{"42":"acc_REPLACE","57":"acc_SECOND"}'
```

5. In the Razorpay webhook settings use `https://YOUR-DOMAIN/api/payments/webhook`. Use the same separate webhook secret as the server. Subscribe to `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed` and Route transfer events `transfer.processed` and `transfer.failed` where available. Use a public HTTPS staging address for provider testing. The raw request body must reach Next.js unchanged for [signature validation](https://razorpay.com/docs/webhooks/validate-test/).
6. Restart the Node app after configuring the environment. On a persistent worker, schedule `npm run payments:sync` every minute with the same database and payment environment. Avoid overlapping runs. The job checks missed callbacks, Route transfers and queued refunds. Monitor failures and the admin Payments section. The app attempts one refund after a cancellation so a worker is particularly important for event-wide cancellations.
7. Have a mapped organizer submit a new listing with **Registration required**, a fee, capacity and future deadline. Approve from a separate reviewer account. Use a separate attendee account. Seeded examples cannot collect payments. Test UPI, cancellation, delayed confirmation and refund on staging and confirm the transfer amount in the Dashboard. [Mobile UPI intent and desktop QR](https://razorpay.com/docs/payments/payment-methods/upi/upi-intent) depend on supported devices and account settings.
8. For real money use production HTTPS, live keys, live linked accounts, a live webhook and its separate secret. Set `RAZORPAY_LIVE=enabled` in the production environment. Keep API and webhook secrets out of browser code, chat and version control. The public key ID is sent to Checkout. Recheck your cancellation policy and refund funding before opening sales. Confirm a small authorized live transaction, transfer and refund in the Dashboard.

## Money and reconciliation

The server prices the party using the event fee in whole rupees and sends integer paise to the [Route Orders API](https://razorpay.com/docs/api/payments/route/create-transfers-orders/). A ₹500 booking creates one transfer of ₹475. Localo retains ₹25 gross. Gateway fees, Route fees and tax reduce that share. Check your contract against [gateway pricing](https://razorpay.com/pricing/) and [Route fee examples](https://razorpay.com/docs/payments/route/transfer-fees-example). A processed transfer and settlement into a bank account are different stages.

- The server locks the event for checkout, recalculates capacity, reuses an active order and holds the party's places for up to ten minutes or until registration closes. The browser cannot specify the amount, recipient or confirmation status.
- Checkout signatures and webhook signatures are verified separately. The server also retrieves the payment from Razorpay and matches the order, amount, currency and capture status. Replayed callbacks cannot create another pass. An unconfirmed attempt can be checked from My Activity. For a closed checkout, use Check payment status before paying again.
- A member cancellation before the start, organizer cancellation or capture verified after the hold expired triggers a full refund request with [Route reversal](https://razorpay.com/docs/api/payments/route/refund-payments-and-reverse-transfer). This releases admission immediately. A requested refund is not a bank credit. There are no automatic partial refunds.
- My Activity, organizer and admin screens show the latest matching transactions from a shared recent window of 250 orders. The cards are operational summaries. Use Razorpay for complete settlement statements. For a failed transfer, partial refund or ambiguous refund timeout, review the order, payment, refund and transfer IDs in the Dashboard. Confirm the actual outcome before any manual retry. If a refund is missing, resolve it with the provider and reverse the transfer. Keep sufficient funds available. The worker does not blindly repeat an ambiguous refund.
- Test passes are marked as demos and blocked from live check-in. Free reservations never issue a payment or entry QR. Existing free QR codes stop working after upgrade.

## Local verification

`npm run test:payments` needs a production build, a seeded isolated PostgreSQL database and Chromium. It starts a temporary server on port 3035 with a simulated gateway. The fixture exercises checkout, holds, the split, signatures, QR export and scan, transfer reporting, late payment, cancellation and duplicate delivery. It does not contact a live merchant account. Provider test mode and real-device checks are separate launch steps.
